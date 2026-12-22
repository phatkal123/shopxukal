import { apiFetch } from './http.js';

export async function getQuote({ serverId, amountMillions, mode = 'standard', signal }) {
  const query = new URLSearchParams({
    server_id: serverId,
    amount_millions: amountMillions,
    mode,
  });
  const response = await apiFetch(`/api/quote?${query}`, {
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || 'Không thể lấy báo giá ShipXu. Vui lòng thử lại.');
  }

  const data = await response.json().catch(() => null);
  const quote = data?.quote;

  if (
    !quote ||
    quote.server_id !== Number(serverId) ||
    quote.amount_millions !== Number(amountMillions) ||
    quote.mode !== mode ||
    !Number.isSafeInteger(quote.price_per_million) ||
    quote.price_per_million < 0 ||
    !Number.isSafeInteger(quote.total_vnd) ||
    quote.total_vnd < 0 ||
    typeof quote.server_accepts_orders !== 'boolean' ||
    typeof data.ordering_available !== 'boolean'
  ) {
    throw new Error('Báo giá không khớp với lựa chọn hiện tại. Vui lòng thử lại.');
  }

  return data;
}
