import { apiFetch } from './http.js';

async function request(path, options) {
  const response = await apiFetch(path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Không thể xử lý tài khoản. Vui lòng thử lại.');
  if (!data) throw new Error('Máy chủ web con trả về dữ liệu tài khoản không hợp lệ. Vui lòng thử lại.');
  return data;
}

export async function getUsers(signal) {
  return (await request('/api/users', { signal, cache: 'no-store' })).users;
}

export async function createUser(account) {
  return (await request('/api/users', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(account),
  })).user;
}

export function getUserOrders(id, signal) {
  return request(`/api/users/${encodeURIComponent(id)}/orders`, { signal, cache: 'no-store' });
}

export async function releaseUnreceivedOrder(id, key) {
  const path = `/api/users/${encodeURIComponent(id)}/orders/${encodeURIComponent(key)}/release`;
  return (await request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ confirmedUnreceived: true }),
  })).user;
}

export async function adjustUserBalance(id, adjustment) {
  return (await request(`/api/users/${encodeURIComponent(id)}/balance`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(adjustment),
  })).user;
}

export async function deleteUser(id) {
  return (await request(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' })).user;
}

export async function updateUserPrices(id, prices) {
  return (await request(`/api/users/${encodeURIComponent(id)}/prices`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prices }),
  })).user;
}
