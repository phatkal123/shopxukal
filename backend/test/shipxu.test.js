import assert from 'node:assert/strict';
import test from 'node:test';
import { cancelShipXuOrder, capacityQuery, fetchShipXu, getShipXuCapacity, historyQuery } from '../src/shipxu.js';
import { getShipXuProfile } from '../src/profile.js';

const cases = [
  [400, 400, 'SHIPXU_INVALID_REQUEST', /thông tin không hợp lệ/],
  [422, 422, 'SHIPXU_INVALID_REQUEST', /thông tin không hợp lệ/],
  [401, 502, 'SHIPXU_AUTH', /từ chối xác thực/],
  [403, 502, 'SHIPXU_AUTH', /từ chối xác thực/],
  [404, 404, 'SHIPXU_NOT_FOUND', /không tìm thấy/],
  [409, 409, 'SHIPXU_CONFLICT', /đã thay đổi/],
  [429, 429, 'SHIPXU_RATE_LIMIT', /giới hạn số lần/],
  [500, 502, 'SHIPXU_SERVER_ERROR', /máy chủ ShipXu gặp lỗi/i],
  [502, 502, 'SHIPXU_SERVER_ERROR', /máy chủ ShipXu gặp lỗi/i],
  [503, 503, 'SHIPXU_UNAVAILABLE', /tạm thời không khả dụng/],
  [504, 504, 'SHIPXU_UPSTREAM_TIMEOUT', /phản hồi quá lâu/],
];

test('ShipXu HTTP errors have accurate messages, upstream status and safe diagnostic logs', async (t) => {
  const logs = t.mock.method(console, 'warn', () => {});
  for (const [upstream, status, code, message] of cases) {
    await assert.rejects(fetchShipXu('action=quote', 'mock-secret', async () => Response.json({ token: 'private-body' }, { status: upstream })), (error) => {
      assert.equal(error.status, status);
      assert.equal(error.upstreamStatus, upstream);
      assert.equal(error.code, code);
      assert.match(error.message, message);
      return true;
    });
  }
  assert.equal(logs.mock.calls.length, cases.length);
  for (const call of logs.mock.calls) {
    assert.equal(call.arguments[1].operation, 'quote');
    assert.ok(Number.isFinite(call.arguments[1].durationMs));
  }
  const serialized = JSON.stringify(logs.mock.calls.map((call) => call.arguments));
  assert.ok(!serialized.includes('mock-secret'));
  assert.ok(!serialized.includes('private-body'));
});

test('ShipXu connection failures, timeouts and invalid JSON are distinguished', async (t) => {
  t.mock.method(console, 'warn', () => {});
  await assert.rejects(fetchShipXu('action=catalog', 'mock-secret', async () => { throw new TypeError('fetch failed'); }), { status: 502, code: 'SHIPXU_CONNECTION' });
  await assert.rejects(fetchShipXu('action=catalog', 'mock-secret', async () => { throw new DOMException('timed out', 'TimeoutError'); }), { status: 504, code: 'SHIPXU_TIMEOUT' });
  await assert.rejects(fetchShipXu('action=catalog', 'mock-secret', async () => new Response('<html>Error</html>')), { status: 502, code: 'SHIPXU_INVALID_RESPONSE' });
  await assert.rejects(fetchShipXu('action=catalog', 'mock-secret', async () => Response.json({ error: 'unknown' })), { status: 502, code: 'SHIPXU_INVALID_RESPONSE' });
  await assert.rejects(fetchShipXu('action=quote', 'mock-secret', async () => Response.json({ error: 'unknown' })), { status: 502, code: 'SHIPXU_INVALID_RESPONSE' });
  await assert.rejects(fetchShipXu('action=catalog', '', async () => assert.fail('Missing key should not be sent')), { status: 503, code: 'SHIPXU_NOT_CONFIGURED' });
  const catalog = { servers: [], packages: [], ordering_available: false };
  assert.deepEqual(await fetchShipXu('action=catalog', 'mock-secret', async () => Response.json(catalog)), catalog);
});

test('Profile errors identify the balance operation and keep balance unavailable', async (t) => {
  t.mock.method(console, 'warn', () => {});
  await assert.rejects(getShipXuProfile('mock-key', async () => Response.json({}, { status: 429 })), (error) => {
    assert.equal(error.status, 429);
    assert.match(error.message, /giới hạn.*số dư tài khoản/);
    return true;
  });
  await assert.rejects(getShipXuProfile('mock-key', async () => Response.json({ status: 'success', data: [{ money: 'invalid' }] })), { code: 'SHIPXU_INVALID_RESPONSE', status: 502 });
  assert.deepEqual(await getShipXuProfile('mock-key', async () => Response.json({ status: 'success', data: [{ username: 'test', money: '1000.00' }] })), { username: 'test', balance: 1000 });
});

test('ShipXu history uses the requested filters, cursor and server-side Bearer token', async () => {
  const history = {
    orders: [{
      id: 1024, order_code: 'DH_TEST', server_name: 'Tiêu chuẩn', amount_millions: 4,
      delivered_millions: 4, total_vnd: 16000, status: 'completed', payment_state: 'paid',
      room_id: null, created_at: '2026-12-01 14:30:00',
    }],
    next_cursor: 1024,
    wallet: { balance: 247436, held_balance: 0, available_balance: 247436 },
  };
  assert.equal(historyQuery({}).toString(), 'action=history&limit=10');
  const query = historyQuery({ limit: '5', code: ' DH_A&B ', status: 'completed', before: '1030' });
  assert.deepEqual(await fetchShipXu(query, 'mock-key', async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin + parsed.pathname, 'https://shipxu.com/api/ship-xu.php');
    assert.deepEqual(Object.fromEntries(parsed.searchParams), {
      action: 'history', limit: '5', code: 'DH_A&B', status: 'completed', before: '1030',
    });
    assert.equal(options.headers.Authorization, 'Bearer mock-key');
    return Response.json(history);
  }), history);
  const empty = { ...history, orders: [], next_cursor: null };
  assert.deepEqual(await fetchShipXu(historyQuery({ before: String(history.next_cursor) }), 'mock-key', async () => Response.json(empty)), empty);
  for (const invalid of [{ limit: '20' }, { status: 'paid' }, { before: '-1' }, { before: '1.5' }, { before: ['1'] }, { code: ['DH'] }]) {
    assert.equal(historyQuery(invalid), null);
  }
});

test('ShipXu history rejects invalid responses and reports upstream errors', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const query = historyQuery({});
  await assert.rejects(fetchShipXu(query, 'mock-key', async () => Response.json({ orders: [] })), { status: 502, code: 'SHIPXU_INVALID_RESPONSE' });
  await assert.rejects(fetchShipXu(query, 'mock-key', async () => Response.json({}, { status: 503 })), (error) => {
    assert.equal(error.status, 503);
    assert.match(error.message, /lịch sử đơn hàng/);
    return true;
  });
});

test('Capacity requests send the selected server and preserve zero counts', async () => {
  assert.equal(capacityQuery({}).toString(), 'action=capacity&server_id=1');
  for (const server_id of ['0', '-1', '1.5', ['1'], '9007199254740992']) {
    assert.equal(capacityQuery({ server_id }), null);
  }
  const result = await getShipXuCapacity(capacityQuery({ server_id: '2' }), 'mock-key', async (url, options) => {
    assert.equal(new URL(url).search, '?action=capacity&server_id=2');
    assert.equal(options.headers.Authorization, 'Bearer mock-key');
    return Response.json({ capacity: { Remaining_threads: 0, Remaining_devices: 8, running: 4 }, updated_at: '2026-12-01T08:00:00+00:00', stale: true });
  });
  assert.deepEqual(result, { server_id: 2, remaining_threads: 0, remaining_devices: 8, running_count: 4, queue_count: null, queue_max: null, updated_at: '2026-12-01T08:00:00+00:00', stale: true });
});

test('Capacity falls back to public telemetry on authentication errors and keeps missing counts unknown', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const actions = [];
  const result = await getShipXuCapacity(capacityQuery({}), 'mock-key', async (url) => {
    const action = new URL(url).searchParams.get('action');
    actions.push(action);
    if (action === 'capacity') return Response.json({ error: 'login_required' }, { status: 401 });
    return Response.json({ remaining_threads: 48, stale: true, queue_count: 5, queue_max: 30 });
  });
  assert.deepEqual(actions, ['capacity', 'public_capacity']);
  assert.deepEqual(result, { server_id: 1, remaining_threads: 48, remaining_devices: null, running_count: null, queue_count: 5, queue_max: 30, updated_at: null, stale: true });
  await assert.rejects(getShipXuCapacity(capacityQuery({}), 'mock-key', async () => Response.json({ error: 'unknown' })), { code: 'SHIPXU_INVALID_RESPONSE' });
});

test('ShipXu cancellation uses the documented POST action and order code', async () => {
  await cancelShipXuOrder('DH_QUEUE_TEST', 'mock-key', async (url, options) => {
    assert.equal(url, 'https://shipxu.com/api/ship-xu.php?action=cancel');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer mock-key');
    assert.equal(options.body.get('order_code'), 'DH_QUEUE_TEST');
    return Response.json({ success: true });
  });
});
