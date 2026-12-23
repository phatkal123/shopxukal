import { createHash, randomUUID } from 'node:crypto';
import { fetchShipXu, historyQuery } from './shipxu.js';

const activeInterval = 30000;
const settledInterval = 300000;
const terminalStatuses = ['completed', 'failed', 'refunded'];

const historyRows = `SELECT o.*, h.snapshot_json, h.checked_at,
  COALESCE((SELECT SUM(amount_vnd) FROM wallet_transactions WHERE order_id = o.id AND type = 'REFUND'), 0) AS credited_vnd
  FROM orders o JOIN users u ON u.id = o.user_id
  LEFT JOIN shipxu_order_history h ON h.order_id = o.id
  WHERE u.role = 'CTV' AND o.payment_state = 'paid'`;

function refundTarget(row, snapshot) {
  if (snapshot?.refund_pending !== false || !Number.isSafeInteger(row.cost_vnd) || row.cost_vnd <= 0 ||
      !Number.isSafeInteger(row.sale_vnd) || row.sale_vnd <= 0) return null;
  // A released, failed payment has no remaining charge at ShipXu.
  if (snapshot.status === 'failed' && snapshot.payment_state === 'released') return row.sale_vnd;
  const refund = snapshot.refunded_vnd;
  if (snapshot.payment_state !== 'paid' || !Number.isSafeInteger(refund) || refund < 0 || refund > row.cost_vnd) return null;
  const cost = BigInt(row.cost_vnd);
  return Number((BigInt(refund) * BigInt(row.sale_vnd) + cost / 2n) / cost);
}

function isSettled(row) {
  if (!row.snapshot_json) return false;
  const snapshot = JSON.parse(row.snapshot_json);
  const target = refundTarget(row, snapshot);
  return terminalStatuses.includes(snapshot.status) && target !== null && row.credited_vnd >= target &&
    (snapshot.status !== 'refunded' || target > 0);
}

export function hasUnsettledOrders(db, userId) {
  return db.prepare(`${historyRows} AND o.user_id = ?`).all(userId).some((row) => !isSettled(row));
}

function displayHistory(row) {
  const snapshot = JSON.parse(row.snapshot_json);
  const display = JSON.parse(row.display_json);
  const statusLabels = { pending: 'Đang chờ', processing: 'Đang xử lý', completed: 'Hoàn tất', failed: 'Thất bại', refunded: 'Đã hoàn tiền' };
  let status = statusLabels[snapshot.status] ?? snapshot.status;
  const refundPending = snapshot.refund_pending === true || (refundTarget(row, snapshot) ?? 0) > row.credited_vnd;
  if (snapshot.status === 'refunded' || (terminalStatuses.includes(snapshot.status) && row.credited_vnd > 0)) {
    status = row.credited_vnd >= row.sale_vnd ? 'Đã hoàn tiền' : row.credited_vnd > 0 ? 'Đã hoàn một phần' : 'Chờ hoàn tiền';
  }
  return {
    id: snapshot.order_code,
    date: snapshot.created_at,
    type: display.type,
    server: snapshot.server_name,
    serverId: snapshot.server_id ?? JSON.parse(row.payment_json).server_id,
    quantity: snapshot.amount_millions,
    delivered: snapshot.delivered_millions,
    unit: snapshot.unit_label || display.unit,
    total: row.sale_vnd,
    refunded: row.credited_vnd,
    refundPending,
    netTotal: row.sale_vnd - row.credited_vnd,
    status,
    orderStatus: snapshot.status,
    paymentState: snapshot.payment_state,
    roomId: snapshot.room_id,
    vnmodMatch: snapshot.vnmod_match ?? null,
    retryable: false,
  };
}

export function createShipXuHistoryService(db, {
  getApiKey = () => process.env.SHIPXU_API_KEY?.trim(),
  request = fetchShipXu,
  now = Date.now,
  queueWalletOperation = (operation) => Promise.resolve().then(operation),
} = {}) {
  let syncing = null;
  let syncError = '';
  let nextAttemptAt = 0;
  const find = db.prepare(`${historyRows} AND o.id = ?`);
  const touch = db.prepare(`INSERT INTO shipxu_order_history (order_id, checked_at) VALUES (?, ?)
    ON CONFLICT(order_id) DO UPDATE SET checked_at = excluded.checked_at`);
  const saveSnapshot = db.prepare(`INSERT INTO shipxu_order_history (order_id, snapshot_json, checked_at) VALUES (?, ?, ?)
    ON CONFLICT(order_id) DO UPDATE SET snapshot_json = excluded.snapshot_json, checked_at = excluded.checked_at`);

  const save = db.transaction((id, snapshot, fingerprint) => {
    const row = find.get(id);
    if (!row || row.credential_fingerprint !== fingerprint || row.external_order_code !== snapshot.order_code) return;
    const payment = JSON.parse(row.payment_json);
    if (snapshot.total_vnd !== row.cost_vnd || snapshot.amount_millions !== payment.amount_millions ||
        (snapshot.server_id != null && snapshot.server_id !== payment.server_id)) {
      throw new Error('Thông tin đơn ShipXu không khớp với giao dịch đã lưu.');
    }

    const target = refundTarget(row, snapshot);
    if (target !== null && target > row.credited_vnd) {
      const purchase = db.prepare("SELECT 1 FROM wallet_transactions WHERE order_id = ? AND type = 'PURCHASE' AND amount_vnd = ?").get(id, row.sale_vnd);
      const wallet = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(row.user_id);
      if (!purchase || !wallet) throw new Error('Không tìm thấy thanh toán gốc của CTV.');
      const amount = target - row.credited_vnd;
      const balance = wallet.balance_vnd + amount;
      if (!Number.isSafeInteger(balance)) throw new Error('Số dư ví vượt giới hạn.');
      db.prepare('UPDATE wallets SET balance_vnd = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(balance, wallet.id);
      db.prepare(`INSERT INTO wallet_transactions (id, wallet_id, order_id, performed_by, operation_key, type, amount_vnd,
        balance_before, balance_after, held_before, held_after) VALUES (?, ?, ?, ?, ?, 'REFUND', ?, ?, ?, ?, ?)`)
        .run(randomUUID(), wallet.id, id, row.user_id, `${id}:REFUND:${target}`, amount, wallet.balance_vnd, balance, wallet.held_vnd, wallet.held_vnd);
    }
    saveSnapshot.run(id, JSON.stringify(snapshot), now());
  });

  async function findRemoteOrder(code, apiKey) {
    let before;
    const seenCursors = new Set();
    do {
      const query = historyQuery({ limit: '10', code, before });
      const result = await request(query, apiKey);
      const exact = result.orders.find((order) => order.order_code === code);
      if (exact) return exact;
      if (result.next_cursor === null) return null;
      before = String(result.next_cursor);
      if (seenCursors.has(before)) throw new Error('ShipXu trả về con trỏ phân trang trùng lặp.');
      seenCursors.add(before);
    } while (before);
    return null;
  }

  async function synchronize() {
    const apiKey = getApiKey();
    if (!apiKey) return;
    const fingerprint = createHash('sha256').update(apiKey).digest('hex');
    const time = now();
    if (time < nextAttemptAt) return;
    const rows = db.prepare(`${historyRows} AND o.credential_fingerprint = ? AND o.external_order_code IS NOT NULL
      AND (h.checked_at IS NULL OR h.checked_at <= ?)
      ORDER BY COALESCE(h.checked_at, 0), o.created_at DESC`).all(fingerprint, time - activeInterval)
      .filter((row) => !isSettled(row) || time - row.checked_at >= settledInterval)
      .slice(0, 20);
    if (!rows.length) return;
    syncError = '';
    for (const row of rows) {
      let snapshot;
      try {
        snapshot = await findRemoteOrder(row.external_order_code, apiKey);
      } catch (error) {
        syncError = error.status ? error.message : 'Không thể đồng bộ lịch sử ShipXu. Vui lòng thử lại sau.';
        if (error.status === 404) {
          touch.run(row.id, now());
          continue;
        }
        nextAttemptAt = now() + activeInterval;
        break;
      }
      try {
        if (snapshot) await queueWalletOperation(() => save(row.id, snapshot, fingerprint));
        else touch.run(row.id, now());
      } catch (error) {
        syncError = 'Có giao dịch chưa thể đối soát với ShipXu. Hệ thống sẽ tự động thử lại.';
        console.warn('[ShipXu history]', { orderId: row.id, error: error.message });
        touch.run(row.id, now());
      }
    }
  }

  function sync() {
    if (!syncing) syncing = synchronize().catch((error) => {
      syncError = 'Không thể đồng bộ lịch sử ShipXu. Vui lòng thử lại sau.';
      console.warn('[ShipXu history]', { error: error.message });
    }).finally(() => { syncing = null; });
    return syncing;
  }

  function historyFor(userId) {
    const rows = db.prepare(`${historyRows} AND o.user_id = ? ORDER BY o.created_at DESC`).all(userId);
    return {
      transactions: rows.filter((row) => row.snapshot_json).map(displayHistory),
      pendingCount: rows.filter((row) => !row.snapshot_json).length,
      error: rows.length ? syncError : '',
    };
  }

  return { sync, historyFor };
}
