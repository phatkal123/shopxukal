import { apiFetch } from './http.js';

export async function getCapacity(serverId, signal) {
  const query = new URLSearchParams({ server_id: serverId });
  const response = await apiFetch(`/api/capacity?${query}`, { signal, cache: 'no-store' });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || 'Không thể tải năng lực máy chủ.');
  if (data?.server_id !== Number(serverId) || !Number.isSafeInteger(data.remaining_threads)) {
    throw new Error('Thông tin năng lực máy chủ không hợp lệ.');
  }
  return data;
}
