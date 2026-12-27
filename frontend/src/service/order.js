import { apiFetch } from './http.js';

export async function getOrderHistory({ limit = 10, status, code, before, signal } = {}) {
  const query = new URLSearchParams({ limit });
  if (status) query.set('status', status);
  if (code) query.set('code', code);
  if (before != null) query.set('before', before);
  const response = await apiFetch(`/api/orders/history?${query}`, { signal, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Không thể tải lịch sử đơn hàng ShipXu. Vui lòng thử lại.');
  if (!Array.isArray(data?.orders)) throw new Error('Lịch sử đơn hàng ShipXu không hợp lệ. Vui lòng thử lại.');
  return data;
}

export async function getWallet({ signal, pendingKey } = {}) {
  const path = pendingKey ? `/api/wallet?pendingKey=${encodeURIComponent(pendingKey)}` : '/api/wallet';
  const response = await apiFetch(path, { signal, cache: 'no-store' });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || 'Không thể tải số dư ví. Vui lòng thử lại.');
  }
  const wallet = await response.json().catch(() => null);
  if (!wallet) throw new Error('Máy chủ web con trả về số dư ví không hợp lệ. Vui lòng thử lại.');
  return wallet;
}

async function sendPayment(path, key, payment) {
  const response = await apiFetch(path, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': key,
    },
    body: JSON.stringify(payment ?? {}),
    signal: AbortSignal.timeout(55000),
  });
  const data = await response.json();
  if (!['paid', 'pending', 'rejected', 'conflict'].includes(data?.outcome)) {
    throw new Error(data?.error || 'Chưa nhận được kết quả giao dịch.');
  }
  return data;
}

export function payOrder(key, payment) {
  return sendPayment('/api/orders', key, payment);
}

export function retryOrder(key) {
  return sendPayment(`/api/orders/${encodeURIComponent(key)}/retry`, key);
}

export async function cancelOrder(code) {
  const response = await apiFetch(`/api/orders/${encodeURIComponent(code)}/cancel`, {
    method: 'POST', signal: AbortSignal.timeout(55000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || typeof data?.confirmed !== 'boolean') throw new Error(data?.error || 'Chưa thể xác nhận hủy đơn. Vui lòng thử lại.');
  return data;
}
