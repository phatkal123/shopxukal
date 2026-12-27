import { createHash } from 'node:crypto';
import { getShipXuProfile } from './profile.js';
import { fetchShipXu, shipXuHttpError, shipXuConnectionError, logShipXuFailure } from './shipxu.js';

const endpoint = 'https://shipxu.com/api/ship-xu.php';
const createTimeout = 20000;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function validPaymentKey(key) {
  return typeof key === 'string' && uuidPattern.test(key);
}

function validPositiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function normalizePayment(body) {
  if (!body || !validPositiveInteger(body.server_id) || !validPositiveInteger(body.amount_millions) ||
      !validPositiveInteger(body.total_vnd) || !['standard', 'login_run'].includes(body.mode) ||
      body.guide_acknowledged !== '1') {
    return null;
  }

  const payment = {
    server_id: body.server_id,
    amount_millions: body.amount_millions,
    total_vnd: body.total_vnd,
    mode: body.mode,
    guide_acknowledged: '1',
  };

  if (payment.mode === 'login_run') {
    if (typeof body.player_id !== 'string' || !/^\d{4,32}$/.test(body.player_id) ||
        !['garena', 'google'].includes(body.login_provider) || typeof body.character_name !== 'string' ||
        !body.character_name.trim() || body.character_name.trim().length > 32) {
      return null;
    }
    payment.player_id = body.player_id;
    payment.login_provider = body.login_provider;
    payment.character_name = body.character_name.trim();
  }

  return payment;
}

function displayText(value, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 100) : fallback;
}

function isHeld(record) {
  return record.state === 'held' || record.state === 'uncertain';
}

function displayOrder(record, userId) {
  const paid = record.state === 'paid';
  const queued = paid && record.upstream?.payment_state === 'held';
  const released = paid && record.upstream?.payment_state === 'released';
  return {
    id: record.upstream?.order_code ?? record.key,
    idempotencyKey: record.key,
    date: record.date,
    type: record.display.type,
    server: record.display.server,
    quantity: record.payment.amount_millions,
    unit: record.display.unit,
    total: record.payment.total_vnd,
    status: paid
      ? (queued ? 'Hàng chờ' : released ? 'Chờ hoàn tiền' : ['completed', 'success'].includes(record.upstream.status) ? 'Hoàn tất' : 'Đang xử lý')
      : record.state === 'failed' ? 'Thất bại' : 'Chờ đối soát',
    paymentState: paid ? record.upstream.payment_state ?? 'paid' : record.state,
    orderStatus: record.upstream?.status,
    queuePosition: record.upstream?.queue_position,
    roomId: record.upstream?.room_id,
    retryable: isHeld(record) && (!userId || record.userId === userId),
  };
}

export function createOrderService({ orderStore, userService, fetchImpl = fetch, getApiKey = () => process.env.SHIPXU_API_KEY?.trim() }) {
  let state = orderStore.load();
  const inFlight = new Map();
  let profile = null;
  let profileFetchedAt = 0;
  let profileError = '';
  let profileErrorStatus = null;
  let walletQueue = Promise.resolve();

  function queueWalletOperation(operation) {
    const pending = walletQueue.then(operation);
    walletQueue = pending.catch(() => {});
    return pending;
  }

  async function refreshProfile(apiKey = getApiKey()) {
    try {
      profile = await getShipXuProfile(apiKey, fetchImpl);
      if (orderStore.queuedOrders().length) {
        const { wallet } = await fetchShipXu('action=history&limit=5', apiKey, fetchImpl);
        profile = { ...profile, balance: wallet.balance, availableBalance: wallet.available_balance, heldBalance: wallet.held_balance };
      }
      profileError = '';
      profileErrorStatus = null;
    } catch (error) {
      profile = null;
      profileError = error.status ? error.message : 'Không thể lấy số dư tài khoản ShipXu. Vui lòng thử lại.';
      profileErrorStatus = error.status || 502;
    }
    profileFetchedAt = Math.max(Date.now(), profileFetchedAt + 1);
    return profile;
  }

  function wallet(userId) {
    const records = Object.values(state.orders);
    if (userId && orderStore.role(userId) === 'CTV') {
      const own = orderStore.walletFor(userId);
      return {
        balance: own.balance_vnd - own.held_vnd, accountBalance: own.balance_vnd, heldBalance: own.held_vnd,
        priceVersion: JSON.stringify(userService.pricingFor(userId)),
        profileFetchedAt: Date.now(), profileError: '', revision: state.revision,
        transactions: records.filter((record) => record.userId === userId).map((record) => displayOrder(record, userId)).sort((a, b) => b.date.localeCompare(a.date)),
      };
    }
    const heldRecords = records.filter(isHeld);
    const unresolvedBalance = heldRecords.reduce((sum, record) => sum + (record.cost ?? record.payment.total_vnd), 0);
    const adminUnresolvedBalance = heldRecords.filter((record) => orderStore.role(record.userId) !== 'CTV')
      .reduce((sum, record) => sum + (record.cost ?? record.payment.total_vnd), 0);
    const queued = orderStore.queuedOrders();
    const parentHeldOrders = queued.filter((order) => order.parent_state === 'held');
    const adminQueuedBalance = parentHeldOrders.filter((order) => order.role !== 'CTV').reduce((sum, order) => sum + order.cost_vnd, 0);
    const queuedRefundReserve = queued.filter((order) => order.role === 'CTV').reduce((sum, order) => sum + order.sale_vnd - (order.parent_state === 'held' ? order.cost_vnd : 0), 0);
    const queuedSaleReserve = queued.filter((order) => order.role === 'CTV').reduce((sum, order) => sum + order.sale_vnd, 0);
    const heldBalance = unresolvedBalance + (profile?.heldBalance ?? parentHeldOrders.reduce((sum, order) => sum + order.cost_vnd, 0));
    const adminHeldBalance = adminUnresolvedBalance + adminQueuedBalance;
    const allocatedBalance = orderStore.allocatedBalance();
    const remoteAvailable = profile ? profile.availableBalance ?? profile.balance - (heldBalance - unresolvedBalance) : null;
    const parentAvailableBalance = profile ? Math.max(0, remoteAvailable - unresolvedBalance) : null;
    return {
      balance: profile ? Math.max(0, Math.min(parentAvailableBalance,
        remoteAvailable - allocatedBalance - adminUnresolvedBalance - queuedRefundReserve,
        profile.balance - allocatedBalance - adminHeldBalance - queuedSaleReserve)) : null,
      allocatedBalance,
      adminHeldBalance,
      parentAvailableBalance,
      accountBalance: profile?.balance ?? null,
      username: profile?.username,
      heldBalance,
      profileFetchedAt,
      profileError,
      profileErrorStatus,
      revision: state.revision,
      transactions: records.filter((record) => !userId || record.userId === userId)
        .map((record) => displayOrder(record, userId)).sort((a, b) => b.date.localeCompare(a.date)),
    };
  }

  function refreshWallet(userId) {
    if (orderStore.role(userId) === 'CTV') return Promise.resolve(wallet(userId));
    return queueWalletOperation(async () => {
      await refreshProfile();
      return wallet(userId);
    });
  }

  function allocateBalance(amount, createAccount, check = () => undefined) {
    return queueWalletOperation(async () => {
      const existing = check();
      if (existing !== undefined) return existing;
      if (amount > 0) {
        if (!await refreshProfile()) throw Object.assign(new Error(profileError), { status: profileErrorStatus });
        const replay = check();
        if (replay !== undefined) return replay;
        if (wallet().balance < amount) {
          throw Object.assign(new Error('Số dư Admin khả dụng không đủ để phân bổ.'), { status: 409 });
        }
      }
      return createAccount();
    });
  }

  function commit(record, performedBy) {
    const next = {
      revision: state.revision + 1,
      orders: { ...state.orders, [record.key]: record },
    };
    orderStore.save(record, next.revision, performedBy);
    state = next;
  }

  function result(userId, status, outcome, error, record) {
    return {
      status,
      body: { outcome, error, order: record ? displayOrder(record, userId) : null, wallet: wallet(userId) },
    };
  }

  function completedResult(record) {
    if (record.state === 'paid') return result(record.userId, 200, 'paid', undefined, record);
    return result(record.userId, 409, 'rejected', record.error || 'Giao dịch đã thất bại.', record);
  }

  function acceptOrder(record, order, data, overdue) {
    const matches = (order?.server_id === record.payment.server_id || (overdue && order?.server_id == null)) &&
      order.amount_millions === record.payment.amount_millions && order.total_vnd === record.cost;
    const queued = matches && order.status === 'pending' && order.payment_state === 'held';
    const released = matches && ['failed', 'refunded', 'cancelled', 'canceled'].includes(order.status) && order.payment_state === 'released';
    if (typeof order?.order_code !== 'string' || !order.order_code || typeof order.status !== 'string' ||
        !(order.payment_state === 'paid' || queued || released)) return false;

    commit({
      ...record,
      state: 'paid',
      upstream: {
        order_code: order.order_code,
        status: order.status,
        payment_state: order.payment_state,
        room_id: typeof order.room_id === 'string' ? order.room_id : undefined,
        radar_dispatch: data.radar_dispatch,
        replayed: data.replayed === true,
        queue_position: order.queue_position,
        can_cancel: order.can_cancel,
        cancel_ready_in: order.cancel_ready_in,
        cancel_after_timeout: queued && overdue,
      },
    });
    return true;
  }

  async function reconcileOverdue(request, apiKey, now) {
    const fingerprint = createHash('sha256').update(apiKey).digest('hex');
    const overdue = Object.values(state.orders).filter((record) =>
      isHeld(record) && !inFlight.has(record.key) && record.credentialFingerprint === fingerprint &&
      now - Date.parse(record.date) >= createTimeout);
    if (!overdue.length) return;

    // History is read-only. Replaying create could place a new order after a lost request.
    const { orders } = await request(new URLSearchParams({ action: 'history', limit: '100' }), apiKey);
    for (const record of overdue) {
      const matches = orders.filter((order) => order.request_key === record.key.replaceAll('-', ''));
      if (matches.length !== 1) continue;
      const [order] = matches;
      if (order.amount_millions !== record.payment.amount_millions || order.total_vnd !== record.cost ||
          (order.server_id != null && order.server_id !== record.payment.server_id)) continue;

      await queueWalletOperation(async () => {
        if (state.orders[record.key] !== record || inFlight.has(record.key) || getApiKey() !== apiKey ||
            Object.values(state.orders).some((other) => other.upstream?.order_code === order.order_code)) return;
        if (acceptOrder(record, order, {}, true)) await refreshProfile(apiKey);
      });
    }
  }

  async function rejectPayment(record, error) {
    const failed = { ...record, state: 'failed', error };
    commit(failed);
    await refreshProfile();
    return completedResult(failed);
  }

  async function dispatch(key, payment, display, previous, userId) {
    const apiKey = getApiKey();
    if (!apiKey) {
      return previous
        ? result(userId, 202, 'pending', 'Chưa cấu hình API Key. Giao dịch vẫn đang chờ đối soát.', previous)
        : result(userId, 503, 'rejected', 'Chưa cấu hình SHIPXU_API_KEY trong backend/.env.');
    }

    const credentialFingerprint = createHash('sha256').update(apiKey).digest('hex');
    if (previous && previous.credentialFingerprint !== credentialFingerprint) {
      return result(userId, 202, 'pending', 'API Key đã thay đổi. Cần đối soát giao dịch bằng tài khoản ShipXu ban đầu.', previous);
    }

    const headers = { Accept: 'application/json', Authorization: `Bearer ${apiKey}` };
    let record = previous;

    if (!record) {
      try {
        const query = new URLSearchParams({
          action: 'quote', server_id: payment.server_id, amount_millions: payment.amount_millions, mode: payment.mode,
        });
        const data = await fetchShipXu(query, apiKey, fetchImpl);
        const quote = data?.quote;
        if (!quote || quote.server_id !== payment.server_id ||
            quote.amount_millions !== payment.amount_millions || quote.mode !== payment.mode ||
            (quote.service_type !== undefined && quote.service_type !== 'standard') ||
            quote.server_accepts_orders !== true || data.ordering_available !== true) {
          return result(userId, 409, 'rejected', 'Máy chủ chưa nhận đơn hoặc chưa lấy được báo giá hợp lệ.');
        }
        if (!validPositiveInteger(quote.total_vnd)) return result(userId, 409, 'rejected', 'Báo giá gốc không hợp lệ.');
        const isCtv = orderStore.role(userId) === 'CTV';
        let expectedTotal = quote.total_vnd;
        if (isCtv) {
          try {
            expectedTotal = (await userService.salePrice(userId, quote)).total_vnd;
          } catch (error) {
            return result(userId, error.status || 502, 'rejected', error.status ? error.message : 'Không thể kiểm tra giá bán. Vui lòng thử lại.');
          }
          if (wallet(userId).balance < payment.total_vnd) return result(userId, 409, 'rejected', 'Số dư ví CTV không đủ để thanh toán.');
        }
        if (expectedTotal !== payment.total_vnd) {
          return result(userId, 409, 'rejected', 'Giá đã thay đổi. Vui lòng lấy báo giá và xác nhận lại.');
        }
        if (!await refreshProfile(apiKey)) {
          return result(userId, profileErrorStatus, 'rejected', profileError);
        }
        const adminWallet = wallet();
        const available = isCtv ? adminWallet.parentAvailableBalance : adminWallet.balance;
        if (available < quote.total_vnd) {
          return result(userId, 409, 'rejected', 'Số dư khả dụng không đủ để thanh toán.');
        }

        record = {
          key, userId, payment, cost: quote.total_vnd, display: { ...display, server: displayText(quote.server_name, display.server) },
          date: new Date().toISOString(), state: 'held', credentialFingerprint,
        };
        commit(record);
      } catch (error) {
        return result(userId, error.status || 502, 'rejected', error.status ? error.message : 'Không thể kiểm tra báo giá hoặc lưu khoản giữ. Vui lòng thử lại.');
      }
    }

    let pendingReason = 'ShipXu chưa trả về kết quả tạo đơn hợp lệ.';
    const startedAt = Date.now();
    const signal = AbortSignal.timeout(createTimeout);
    try {
      // The payment total is the customer's confirmed sale price. ShipXu must receive the original quote total.
      const form = new URLSearchParams({
        server_id: record.payment.server_id,
        amount_millions: record.payment.amount_millions,
        mode: record.payment.mode,
        guide_acknowledged: record.payment.guide_acknowledged,
        total_vnd: record.cost,
        request_key: key.replaceAll('-', ''),
      });
      if (record.payment.mode === 'login_run') {
        form.set('player_id', record.payment.player_id);
        form.set('login_provider', record.payment.login_provider);
        form.set('character_name', record.payment.character_name);
      }
      let response;
      try {
        response = await fetchImpl(`${endpoint}?action=create`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded', 'Idempotency-Key': key },
          body: form,
          signal,
          redirect: 'error',
        });
      } catch (error) {
        const failure = shipXuConnectionError(error, 'create', signal);
        logShipXuFailure('create', failure, startedAt);
        const connectionCode = error.cause?.code;
        if (!previous && ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT'].includes(connectionCode)) {
          return rejectPayment(record, 'Không thể kết nối tới ShipXu để gửi đơn. Đã giải phóng khoản tạm giữ.');
        }
        pendingReason = failure.message;
        throw failure;
      }
      if (!response.ok) {
        const failure = shipXuHttpError(response.status, 'create');
        logShipXuFailure('create', failure, startedAt);
        pendingReason = failure.message;
      }
      let data;
      try {
        data = await response.json();
      } catch (error) {
        if (response.ok) {
          if (error instanceof SyntaxError) {
            logShipXuFailure('create', { code: 'SHIPXU_INVALID_RESPONSE', upstreamStatus: response.status }, startedAt);
          } else {
            const failure = shipXuConnectionError(error, 'create', signal);
            logShipXuFailure('create', failure, startedAt);
            pendingReason = failure.message;
          }
        }
      }
      const overdue = Date.now() - Date.parse(record.date) >= createTimeout;
      if (response.ok && acceptOrder(record, data?.order, data, overdue)) {
        const paidRecord = state.orders[key];
        await refreshProfile(apiKey);
        return completedResult(paidRecord);
      }

      // A rejection on a retry cannot establish the outcome of the original request.
      if (!previous && !data?.order && [400, 401, 403, 422].includes(response.status)) {
        return rejectPayment(record, `${pendingReason} Đã giải phóng khoản tạm giữ.`);
      }
      if (response.ok && data !== undefined) logShipXuFailure('create', { code: 'SHIPXU_UNCONFIRMED_RESPONSE', upstreamStatus: response.status }, startedAt);
    } catch {
      // The initial hold was committed before the network request. A missing response cannot release it.
    }

    if (!isHeld(state.orders[key])) return completedResult(state.orders[key]);

    const pendingRecord = { ...record, state: 'uncertain' };
    try {
      commit(pendingRecord);
    } catch {
      // The durable hold remains available for the next retry if saving the response fails.
    }
    await refreshProfile(apiKey);
    return result(userId, 202, 'pending', `${pendingReason} Kết quả thanh toán chưa được xác định, số tiền đang được giữ. Hệ thống sẽ kiểm tra lịch sử ShipXu. Nếu cần, hãy thử lại cùng giao dịch.`, state.orders[key]);
  }

  async function pay(key, body, userId) {
    if (!validPaymentKey(key)) return result(userId, 400, 'rejected', 'Idempotency-Key phải là UUID v4 hợp lệ.');
    key = key.toLowerCase();
    const payment = normalizePayment(body);
    if (!payment) return result(userId, 400, 'rejected', 'Thông tin thanh toán không hợp lệ.');

    const previous = state.orders[key];
    if (previous && (previous.userId !== userId || JSON.stringify(previous.payment) !== JSON.stringify(payment))) {
      return result(userId, 409, 'conflict', 'Idempotency-Key đã được dùng cho một giao dịch khác.');
    }
    if (inFlight.has(key)) {
      const active = inFlight.get(key);
      if (active.userId !== userId || active.fingerprint !== JSON.stringify(payment)) {
        return result(userId, 409, 'conflict', 'Idempotency-Key đang được dùng cho một giao dịch khác.');
      }
      return active.promise;
    }
    if (previous && !isHeld(previous)) {
      return queueWalletOperation(async () => {
        await refreshProfile();
        return completedResult(previous);
      });
    }
    if (!previous && payment.mode !== 'standard') {
      return result(userId, 409, 'rejected', 'Hình thức này tạm ngừng. Hiện chỉ hỗ trợ Đơn Thường.');
    }

    const display = previous?.display ?? {
      type: displayText(body.orderType, payment.mode === 'standard' ? 'Đơn Thường' : 'Ship Hộ / Login'),
      server: displayText(body.serverName, `Server ${payment.server_id}`),
      unit: displayText(body.unit, 'M'),
    };
    const session = orderStore.beginPayment(userId, key, Boolean(previous));
    if (session !== 'started') {
      return result(userId, 409, 'rejected', session === 'disabled'
        ? 'Tài khoản đã ngừng hoạt động.'
        : 'Tài khoản đang có giao dịch thanh toán hoặc chờ đối soát. Vui lòng hoàn tất giao dịch trước.');
    }
    const promise = queueWalletOperation(() => dispatch(key, payment, display, previous, userId)).finally(() => {
      orderStore.endPayment(userId, key);
      inFlight.delete(key);
    });
    inFlight.set(key, { userId, fingerprint: JSON.stringify(payment), promise });
    return promise;
  }

  async function retry(key, userId) {
    if (!validPaymentKey(key)) return result(userId, 400, 'rejected', 'Idempotency-Key không hợp lệ.');
    const record = state.orders[key.toLowerCase()];
    if (!record) return result(userId, 404, 'rejected', 'Không tìm thấy giao dịch.');
    if (record.userId !== userId) return result(userId, 403, 'rejected', 'Bạn không có quyền thử lại giao dịch này.');
    return pay(key, record.payment, userId);
  }

  function paymentStatus(key, userId) {
    if (!validPaymentKey(key)) return;
    const record = state.orders[key.toLowerCase()];
    if (record?.userId === userId) return { key: record.key, state: record.state, error: record.error };
  }

  function releaseUnreceived(key, userId, adminId) {
    return queueWalletOperation(() => {
      const record = validPaymentKey(key) && state.orders[key.toLowerCase()];
      const ownPayment = userId === adminId;
      if (!record || record.userId !== userId || orderStore.role(adminId) !== 'ADMIN' ||
          (!ownPayment && orderStore.role(userId) !== 'CTV') ||
          !isHeld(record) || record.upstream || inFlight.has(record.key)) {
        throw Object.assign(new Error('Giao dịch không còn đủ điều kiện giải phóng tiền. Hãy kiểm tra lại trạng thái.'), { status: 409 });
      }
      commit({ ...record, state: 'failed', error: 'Admin đã xác nhận ShipXu không nhận đơn và giải phóng khoản tạm giữ.' }, adminId);
    });
  }

  return { wallet, refreshWallet, allocateBalance, pay, retry, queueWalletOperation, reconcileOverdue, paymentStatus, releaseUnreceived };
}
