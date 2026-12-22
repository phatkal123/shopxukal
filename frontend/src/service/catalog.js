import { apiFetch } from './http.js';

export async function getCatalog({ signal } = {}) {
  const response = await apiFetch('/api/catalog', {
    headers: { Accept: 'application/json' },
    signal,
    cache: 'no-store',
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || 'Không thể tải danh mục ShipXu. Vui lòng thử lại.');
  }

  const catalog = await response.json().catch(() => null);
  const validAmount = (amount) => Number.isSafeInteger(amount) && amount > 0;
  if (
    !Array.isArray(catalog?.servers) ||
    !Array.isArray(catalog.packages) ||
    typeof catalog.ordering_available !== 'boolean' ||
    !catalog.servers.every((server) =>
      Number.isInteger(server?.id) &&
      typeof server.name === 'string' &&
      typeof server.mode === 'string' &&
      typeof server.enabled === 'boolean' &&
      Number.isSafeInteger(server.price_per_million) &&
      server.price_per_million >= 0 &&
      (typeof server.ordering_available === 'boolean' || (!server.enabled && server.ordering_available === undefined)) &&
      (server.packages === undefined || (Array.isArray(server.packages) && server.packages.every(validAmount))) &&
      (server.configured_packages === undefined || (Array.isArray(server.configured_packages) && server.configured_packages.every(validAmount))) &&
      (server.large_price_per_million === undefined || (Number.isSafeInteger(server.large_price_per_million) && server.large_price_per_million >= 0))
    ) ||
    !catalog.packages.every(validAmount)
  ) {
    throw new Error('Danh mục ShipXu không hợp lệ. Vui lòng thử lại.');
  }

  const largePackages = catalog.large_packages;
  if (largePackages && (
    !validAmount(largePackages.minimum) ||
    !validAmount(largePackages.maximum) ||
    largePackages.minimum > largePackages.maximum ||
    !Array.isArray(largePackages.presets) ||
    !largePackages.presets.every((amount) =>
      validAmount(amount) && amount >= largePackages.minimum && amount <= largePackages.maximum
    ) ||
    typeof largePackages.ordering_available !== 'boolean'
  )) {
    throw new Error('Danh mục gói lớn ShipXu không hợp lệ. Vui lòng thử lại.');
  }

  return catalog;
}
