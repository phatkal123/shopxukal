const operationNames = {
  catalog: 'danh mục máy chủ và gói',
  quote: 'báo giá',
  profile: 'số dư tài khoản',
  create: 'tạo đơn',
  cancel: 'hủy đơn',
  history: 'lịch sử đơn hàng',
  capacity: 'năng lực máy chủ',
  public_capacity: 'số luồng trống',
};

function shipXuError(status, code, message, upstreamStatus) {
  return Object.assign(new Error(message), { status, code, upstreamStatus });
}

export function shipXuHttpError(status, operation) {
  const name = operationNames[operation] ?? 'dữ liệu';
  const mutation = ['create', 'cancel'].includes(operation);
  const activity = mutation ? `khi ${name}` : `khi tải ${name}`;
  const advice = mutation ? '' : operation === 'profile'
    ? ' Vui lòng liên hệ Admin.' : operation === 'history'
      ? ' Vui lòng kiểm tra bộ lọc và thử lại.' : ' Vui lòng tải lại danh mục và thử lại.';
  const retry = mutation ? '' : ' Vui lòng thử lại sau.';
  const wait = mutation ? '' : ' Vui lòng chờ một lúc rồi thử lại.';
  switch (status) {
    case 400:
    case 422:
      return shipXuError(status, 'SHIPXU_INVALID_REQUEST', `ShipXu từ chối yêu cầu ${name} vì thông tin không hợp lệ.${advice}`, status);
    case 401:
    case 403:
      return shipXuError(502, 'SHIPXU_AUTH', 'ShipXu từ chối xác thực hệ thống. Vui lòng liên hệ Admin để kiểm tra API Key.', status);
    case 404:
      return shipXuError(404, 'SHIPXU_NOT_FOUND', `ShipXu không tìm thấy ${name} được yêu cầu.${advice}`, status);
    case 409:
      return shipXuError(409, 'SHIPXU_CONFLICT', `ShipXu thông báo ${name} đã thay đổi hoặc tạm thời không khả dụng.${retry}`, status);
    case 429:
      return shipXuError(429, 'SHIPXU_RATE_LIMIT', `ShipXu đang giới hạn số lần yêu cầu ${name}.${wait}`, status);
    case 503:
      return shipXuError(503, 'SHIPXU_UNAVAILABLE', `ShipXu tạm thời không khả dụng ${activity}.${retry}`, status);
    case 504:
      return shipXuError(504, 'SHIPXU_UPSTREAM_TIMEOUT', `Máy chủ ShipXu phản hồi quá lâu ${activity}.${retry}`, status);
    default:
      if (status >= 500) return shipXuError(502, 'SHIPXU_SERVER_ERROR', `Máy chủ ShipXu gặp lỗi ${activity}.${retry}`, status);
      return shipXuError(502, 'SHIPXU_HTTP_ERROR', `ShipXu từ chối yêu cầu ${name} (HTTP ${status}). Vui lòng liên hệ Admin nếu lỗi tiếp tục.`, status);
  }
}

export function shipXuConnectionError(error, operation, signal) {
  const name = operationNames[operation] ?? 'dữ liệu';
  const mutation = ['create', 'cancel'].includes(operation);
  const activity = mutation ? name : `tải ${name}`;
  const retry = mutation ? '' : ' Vui lòng thử lại sau.';
  if (signal?.aborted || error?.name === 'TimeoutError' || error?.name === 'AbortError') {
    return shipXuError(504, 'SHIPXU_TIMEOUT', `ShipXu phản hồi quá lâu khi ${activity}.${retry}`);
  }
  return shipXuError(502, 'SHIPXU_CONNECTION', `Không thể kết nối đến ShipXu để ${activity}.${retry}`);
}

export function logShipXuFailure(operation, error, startedAt) {
  console.warn('[ShipXu]', {
    operation,
    code: error.code,
    upstreamStatus: error.upstreamStatus,
    durationMs: Date.now() - startedAt,
  });
}

export async function readShipXu(url, operation, apiKey, fetchImpl = fetch, request = {}) {
  const startedAt = Date.now();
  const signal = AbortSignal.timeout(10000);
  try {
    if (!apiKey) throw shipXuError(503, 'SHIPXU_NOT_CONFIGURED', 'Hệ thống chưa cấu hình API Key ShipXu. Vui lòng liên hệ Admin.');
    let response;
    try {
      response = await fetchImpl(url, {
        ...request,
        headers: { ...request.headers, Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
        signal, redirect: 'error',
      });
    } catch (error) {
      throw shipXuConnectionError(error, operation, signal);
    }
    if (!response.ok) throw shipXuHttpError(response.status, operation);
    try {
      return await response.json();
    } catch (error) {
      if (error instanceof SyntaxError) {
        throw shipXuError(502, 'SHIPXU_INVALID_RESPONSE', `ShipXu trả về ${operationNames[operation] ?? 'dữ liệu'} không hợp lệ. Vui lòng thử lại sau.`, response.status);
      }
      throw shipXuConnectionError(error, operation, signal);
    }
  } catch (error) {
    logShipXuFailure(operation, error, startedAt);
    throw error;
  }
}

export function cancelShipXuOrder(orderCode, apiKey, fetchImpl = fetch) {
  return readShipXu('https://shipxu.com/api/ship-xu.php?action=cancel', 'cancel', apiKey, fetchImpl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ order_code: orderCode }),
  });
}

export function historyQuery({ limit = '10', status, code, before }) {
  if (!['5', '10', '50', '100'].includes(limit) ||
      (status !== undefined && !['pending', 'processing', 'completed', 'failed', 'refunded'].includes(status)) ||
      (code !== undefined && typeof code !== 'string') ||
      (before !== undefined && (typeof before !== 'string' || !/^[1-9]\d*$/.test(before) || !Number.isSafeInteger(Number(before))))) {
    return null;
  }
  const query = new URLSearchParams({ action: 'history', limit });
  if (status) query.set('status', status);
  if (code?.trim()) query.set('code', code.trim());
  if (before) query.set('before', before);
  return query;
}

export function capacityQuery({ server_id = '1' }) {
  if (typeof server_id !== 'string' || !/^[1-9]\d*$/.test(server_id) || !Number.isSafeInteger(Number(server_id))) return null;
  return new URLSearchParams({ action: 'capacity', server_id });
}

export async function getShipXuCapacity(query, apiKey = process.env.SHIPXU_API_KEY?.trim(), fetchImpl = fetch) {
  const serverId = query.get('server_id');
  let data;
  let operation = 'capacity';
  const startedAt = Date.now();
  try {
    data = await fetchShipXu(query, apiKey, fetchImpl);
  } catch (error) {
    if (error.code !== 'SHIPXU_AUTH' || !['1', '2'].includes(serverId)) throw error;
    operation = 'public_capacity';
    data = await fetchShipXu(new URLSearchParams({ action: operation, server_id: serverId }), apiKey, fetchImpl);
  }

  const telemetry = data?.capacity ?? data;
  const count = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
  const remainingThreads = count(telemetry?.Remaining_threads ?? telemetry?.remaining_threads);
  if (remainingThreads === null || (data.stale !== undefined && typeof data.stale !== 'boolean') ||
      (data.server_id !== undefined && Number(data.server_id) !== Number(serverId))) {
    const error = shipXuError(502, 'SHIPXU_INVALID_RESPONSE', 'ShipXu trả về năng lực máy chủ không hợp lệ. Vui lòng thử lại sau.', 200);
    logShipXuFailure(operation, error, startedAt);
    throw error;
  }
  return {
    server_id: Number(serverId),
    remaining_threads: remainingThreads,
    remaining_devices: count(telemetry.Remaining_devices ?? telemetry.remaining_devices),
    running_count: count(telemetry.running_count ?? telemetry.running),
    queue_count: count(data.queue_count ?? telemetry.queue_count),
    queue_max: count(data.queue_max ?? telemetry.queue_max),
    updated_at: typeof data.updated_at === 'string' ? data.updated_at : null,
    stale: data.stale ?? false,
  };
}

export async function fetchShipXu(query, apiKey = process.env.SHIPXU_API_KEY?.trim(), fetchImpl = fetch) {
  const action = new URLSearchParams(query).get('action');
  const operation = Object.hasOwn(operationNames, action) ? action : 'unknown';
  const startedAt = Date.now();
  const data = await readShipXu(`https://shipxu.com/api/ship-xu.php?${query}`, operation, apiKey, fetchImpl);
  const invalidCatalog = operation === 'catalog' && (
    !Array.isArray(data?.servers) || !Array.isArray(data?.packages) ||
    typeof data.ordering_available !== 'boolean' || data.servers.some((server) =>
      !server || typeof server !== 'object' || (server.packages !== undefined && !Array.isArray(server.packages)))
  );
  const invalidQuote = operation === 'quote' && (
    !data?.quote || typeof data.quote !== 'object' || Array.isArray(data.quote) ||
    typeof data.ordering_available !== 'boolean' || typeof data.quote.server_accepts_orders !== 'boolean'
  );
  const validAmount = (value) => Number.isFinite(value) && value >= 0;
  const invalidHistory = operation === 'history' && (
    !Array.isArray(data?.orders) || data.orders.some((order) =>
      !Number.isSafeInteger(order?.id) || typeof order.order_code !== 'string' ||
      typeof order.server_name !== 'string' || typeof order.status !== 'string' ||
      typeof order.payment_state !== 'string' || typeof order.created_at !== 'string' ||
      !validAmount(order.amount_millions) || !validAmount(order.delivered_millions) || !validAmount(order.total_vnd)) ||
    (data.next_cursor !== null && (!Number.isSafeInteger(data.next_cursor) || data.next_cursor <= 0)) ||
    !validAmount(data.wallet?.balance) || !validAmount(data.wallet?.held_balance) || !validAmount(data.wallet?.available_balance)
  );
  if (invalidCatalog || invalidQuote || invalidHistory) {
    const error = shipXuError(502, 'SHIPXU_INVALID_RESPONSE', `ShipXu trả về ${operationNames[operation]} không hợp lệ. Vui lòng thử lại sau.`, 200);
    logShipXuFailure(operation, error, startedAt);
    throw error;
  }
  return data;
}
