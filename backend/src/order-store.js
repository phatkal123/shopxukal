import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';

export function paymentStateFor(db, userId) {
  if (db.prepare('SELECT 1 FROM payment_sessions WHERE user_id = ?').get(userId)) return 'active';
  if (db.prepare("SELECT 1 FROM orders WHERE user_id = ? AND payment_state IN ('held', 'uncertain')").get(userId)) return 'pending';
  return 'idle';
}

export function createOrderStore(db, legacyPath) {
  const select = db.prepare('SELECT * FROM orders');
  const find = db.prepare('SELECT * FROM orders WHERE id = ?');
  const role = (userId) => db.prepare('SELECT role FROM users WHERE id = ?').get(userId ?? null)?.role;
  const walletFor = (userId) => db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  const allocatedBalance = () => db.prepare("SELECT COALESCE(SUM(wallets.balance_vnd), 0) AS total FROM wallets JOIN users ON users.id = wallets.user_id WHERE users.role = 'CTV'").get().total;
  const queuedOrders = () => db.prepare(`SELECT o.cost_vnd, o.sale_vnd, u.role,
    COALESCE(json_extract(h.snapshot_json, '$.payment_state'), json_extract(o.upstream_json, '$.payment_state')) AS parent_state
    FROM orders o JOIN users u ON u.id = o.user_id
    LEFT JOIN shipxu_order_history h ON h.order_id = o.id
    WHERE o.payment_state = 'paid' AND json_extract(o.upstream_json, '$.payment_state') IN ('held', 'released')
      AND (parent_state = 'held' OR (u.role = 'CTV' AND parent_state = 'released'
        AND COALESCE((SELECT SUM(amount_vnd) FROM wallet_transactions WHERE order_id = o.id AND type = 'REFUND'), 0) < o.sale_vnd))`).all();
  const beginPayment = db.transaction((userId, key, retrying) => {
    const user = db.prepare('SELECT role, status, deleted_at FROM users WHERE id = ?').get(userId);
    if (!user || user.status !== 'ACTIVE' || user.deleted_at) return 'disabled';
    if (user.role !== 'CTV') return 'started';
    const paymentState = paymentStateFor(db, userId);
    if (paymentState === 'active' || (paymentState === 'pending' && !retrying)) return paymentState;
    db.prepare('INSERT INTO payment_sessions (user_id, request_key) VALUES (?, ?)').run(userId, key);
    return 'started';
  });
  const endPayment = (userId, key) => db.prepare('DELETE FROM payment_sessions WHERE user_id = ? AND request_key = ?').run(userId, key);
  const insert = db.prepare(`
    INSERT INTO orders (id, user_id, idempotency_key, request_key, external_order_code,
      cost_vnd, sale_vnd, payment_state, payment_json, display_json, upstream_json,
      credential_fingerprint, error, revision, created_at)
    VALUES (@id, @userId, @id, @requestKey, @orderCode,
      @cost, @total, @state, @payment, @display, @upstream,
      @fingerprint, @error, @revision, @date)
    ON CONFLICT(id) DO UPDATE SET external_order_code = excluded.external_order_code,
      payment_state = excluded.payment_state, upstream_json = excluded.upstream_json,
      error = excluded.error, revision = excluded.revision
    WHERE orders.user_id = excluded.user_id AND orders.payment_json = excluded.payment_json
      AND orders.payment_state IN ('held', 'uncertain')
  `);

  const save = db.transaction((record, revision, performedBy = record.userId) => {
    const previous = find.get(record.key);
    const saved = insert.run({
      id: record.key,
      userId: record.userId,
      requestKey: record.key.replaceAll('-', ''),
      orderCode: record.upstream?.order_code ?? null,
      total: record.payment.total_vnd,
      cost: record.cost ?? record.payment.total_vnd,
      state: record.state,
      payment: JSON.stringify(record.payment),
      display: JSON.stringify(record.display),
      upstream: record.upstream ? JSON.stringify(record.upstream) : null,
      fingerprint: record.credentialFingerprint ?? '',
      error: record.error ?? null,
      revision,
      date: record.date,
    });
    if (!saved.changes) throw new Error('Không thể ghi nhận thay đổi cho giao dịch đã kết thúc.');
    if (record.state === 'paid' && ['held', 'released'].includes(record.upstream?.payment_state)) {
      const snapshot = {
        ...record.upstream,
        server_id: record.payment.server_id,
        server_name: record.display.server,
        amount_millions: record.payment.amount_millions,
        delivered_millions: 0,
        total_vnd: record.cost,
        created_at: record.date,
        refunded_vnd: 0,
        refund_pending: record.upstream.payment_state === 'released',
      };
      db.prepare(`INSERT INTO shipxu_order_history (order_id, snapshot_json, checked_at) VALUES (?, ?, ?)
        ON CONFLICT(order_id) DO UPDATE SET snapshot_json = excluded.snapshot_json, checked_at = excluded.checked_at`)
        .run(record.key, JSON.stringify(snapshot), record.upstream.payment_state === 'released' || record.upstream.cancel_after_timeout ? 0 : Date.now());
    }
    if (role(record.userId) !== 'CTV') return;
    const wallet = walletFor(record.userId);
    const amount = record.payment.total_vnd;
    let balance = wallet.balance_vnd;
    let held = wallet.held_vnd;
    let type;
    if (!previous) {
      if (record.state !== 'held' || balance - held < amount) throw new Error('Số dư CTV không đủ.');
      held += amount;
      type = 'HOLD';
    } else if (record.state === 'paid' || record.state === 'failed') {
      held -= amount;
      if (record.state === 'paid') balance -= amount;
      type = record.state === 'paid' ? 'PURCHASE' : 'RELEASE';
    }
    if (!type) return;
    db.prepare('UPDATE wallets SET balance_vnd = ?, held_vnd = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(balance, held, wallet.id);
    db.prepare(`INSERT INTO wallet_transactions (id, wallet_id, order_id, performed_by, operation_key, type, amount_vnd,
      balance_before, balance_after, held_before, held_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(randomUUID(), wallet.id, record.key, performedBy, `${record.key}:${type}`, type, amount, wallet.balance_vnd, balance, wallet.held_vnd, held);
  });

  if (legacyPath && existsSync(legacyPath)) {
    const legacy = JSON.parse(readFileSync(legacyPath, 'utf8'));
    const records = Object.values(legacy.orders ?? {});
    if (records.length) {
      const admin = db.prepare("SELECT id FROM users WHERE role = 'ADMIN' ORDER BY created_at LIMIT 1").get();
      if (!admin) throw new Error('Khởi tạo tài khoản Admin trước khi chuyển lịch sử đơn sang SQLite.');
      db.transaction(() => {
        let revision = select.all().reduce((latest, row) => Math.max(latest, row.revision), legacy.revision ?? 0);
        for (const record of records) {
          if (find.get(record.key)) continue;
          save({ ...record, userId: record.userId ?? admin.id }, ++revision);
        }
      })();
    }
  }

  function load() {
    const rows = select.all();
    return {
      revision: rows.reduce((revision, row) => Math.max(revision, row.revision), 0),
      orders: Object.fromEntries(rows.map((row) => [row.id, {
        key: row.id,
        userId: row.user_id,
        payment: JSON.parse(row.payment_json),
        cost: row.cost_vnd,
        display: JSON.parse(row.display_json),
        date: row.created_at,
        state: row.payment_state,
        credentialFingerprint: row.credential_fingerprint,
        upstream: row.upstream_json ? JSON.parse(row.upstream_json) : undefined,
        error: row.error ?? undefined,
      }])),
    };
  }

  return { load, save, role, walletFor, allocatedBalance, queuedOrders, beginPayment, endPayment };
}
