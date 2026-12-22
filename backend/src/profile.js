import { readShipXu, logShipXuFailure } from './shipxu.js';

export async function getShipXuProfile(apiKey, fetchImpl = fetch) {
  const startedAt = Date.now();
  const data = await readShipXu('https://shipxu.com/api/profile.php', 'profile', apiKey, fetchImpl);
  const account = data?.data?.[0];
  const money = account?.money;
  const balance = typeof money === 'number'
    ? money
    : typeof money === 'string' && /^\d+(?:\.0+)?$/.test(money.trim()) ? Number(money) : NaN;

  if (data?.status !== 'success' || !Number.isSafeInteger(balance) || balance < 0) {
    const error = Object.assign(new Error('ShipXu trả về số dư tài khoản không hợp lệ. Vui lòng thử lại sau.'), { status: 502, code: 'SHIPXU_INVALID_RESPONSE', upstreamStatus: 200 });
    logShipXuFailure('profile', error, startedAt);
    throw error;
  }

  return { username: typeof account.username === 'string' ? account.username : undefined, balance };
}
