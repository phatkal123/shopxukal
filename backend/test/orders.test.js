import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createOrderService as createService } from '../src/orders.js';
import { openDatabase } from '../src/db.js';
import { createOrderStore } from '../src/order-store.js';

function createOrderService(options) {
  const service = createService(options);
  return {
    ...service,
    pay: (key, body) => service.pay(key, body, 'test-admin'),
    retry: (key) => service.retry(key, 'test-admin'),
  };
}

const payment = {
  server_id: 1, amount_millions: 4, total_vnd: 14740, mode: 'standard', guide_acknowledged: '1',
};
const quote = {
  quote: { server_id: 1, amount_millions: 4, mode: 'standard', total_vnd: 14740, server_accepts_orders: true },
  ordering_available: true,
};
const paid = { order: { order_code: 'DH_TEST', status: 'processing', payment_state: 'paid' } };

async function fixture(t, fetchImpl, initialBalance = 50000) {
  const dir = await mkdtemp(join(tmpdir(), 'shopxukal-orders-'));
  const db = openDatabase(join(dir, 'orders.db'));
  db.prepare("INSERT INTO users (id, username, password_hash, role) VALUES ('test-admin', 'test-admin', 'test-only', 'ADMIN')").run();
  t.after(async () => {
    db.close();
    await rm(dir, { recursive: true, force: true });
  });
  let balance = initialBalance;
  const charged = new Set();
  function debit(request) {
    const key = request.body.get('request_key');
    if (charged.has(key)) return;
    charged.add(key);
    balance -= Number(request.body.get('total_vnd'));
  }
  return {
    db,
    orderStore: createOrderStore(db),
    getApiKey: () => 'mock-only',
    setBalance: (next) => { balance = next; },
    fetchImpl: async (url, request) => {
      if (url.endsWith('/api/profile.php')) {
        return Response.json({ status: 'success', data: [{ username: 'mock-account', money: `${balance}.00` }] });
      }
      const response = await fetchImpl(url, request, debit);
      if (url.includes('action=create') && response.ok && (await response.clone().json()).order?.payment_state === 'paid') {
        debit(request);
      }
      return response;
    },
  };
}

test('concurrent requests with one UUID share the same payment and persist one debit', async (t) => {
  const key = randomUUID();
  let createCalls = 0;
  let release;
  const wait = new Promise((resolve) => { release = resolve; });
  const options = await fixture(t, async (url, request) => {
    if (url.includes('action=quote')) return Response.json(quote);
    createCalls++;
    assert.equal(request.headers['Idempotency-Key'], key);
    assert.equal(request.body.get('request_key'), key.replaceAll('-', ''));
    assert.equal(request.body.get('total_vnd'), '14740');
    await wait;
    return Response.json(paid);
  });
  const service = createOrderService(options);
  const first = service.pay(key, payment);
  const second = service.pay(key, payment);
  assert.equal((await service.pay(key, { ...payment, total_vnd: 1 })).body.outcome, 'conflict');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(service.wallet().heldBalance, 14740);
  release();
  assert.equal((await first).body.outcome, 'paid');
  assert.equal((await second).body.outcome, 'paid');
  assert.equal(createCalls, 1);
  assert.equal(service.wallet().balance, 35260);
  const restarted = createOrderService(options);
  assert.equal((await restarted.retry(key)).body.outcome, 'paid');
  assert.equal(createCalls, 1);
  assert.equal(restarted.wallet().balance, 35260);
  options.setBalance(60000);
  assert.equal((await restarted.refreshWallet()).balance, 60000);
});

test('timeout after upstream debit retains the hold and retries the original key after restart', async (t) => {
  const key = randomUUID();
  let quoteCalls = 0;
  let createCalls = 0;
  const options = await fixture(t, async (url, request, debit) => {
    if (url.includes('action=quote')) {
      quoteCalls++;
      return Response.json(quote);
    }
    assert.equal(request.body.get('request_key'), key.replaceAll('-', ''));
    if (++createCalls === 1) {
      debit(request);
      throw new Error('response lost after upstream debit');
    }
    return Response.json({ ...paid, replayed: true });
  });
  const service = createOrderService(options);
  assert.equal((await service.pay(key, payment)).body.outcome, 'pending');
  assert.equal(service.wallet().heldBalance, 14740);
  assert.equal(service.wallet().accountBalance, 35260);
  assert.equal(service.wallet().balance, 20520);
  const changedAccount = createOrderService({ ...options, getApiKey: () => 'different-mock-key' });
  assert.equal((await changedAccount.retry(key)).body.outcome, 'pending');
  assert.equal(createCalls, 1);
  const restarted = createOrderService(options);
  assert.equal((await restarted.retry(key)).body.outcome, 'paid');
  assert.equal(quoteCalls, 1);
  assert.equal(createCalls, 2);
  assert.equal(restarted.wallet().heldBalance, 0);
  assert.equal(restarted.wallet().accountBalance, 35260);
  assert.equal(restarted.wallet().balance, 35260);
  assert.equal((await restarted.retry(key)).body.outcome, 'paid');
  assert.equal(createCalls, 2);
});

test('Upstream quote and profile errors reject before holding money; create errors preserve the pending payment', async (t) => {
  let quoteLimited = true;
  let profileUnavailable = false;
  let createCalls = 0;
  const options = await fixture(t, async (url) => {
    if (url.includes('action=quote')) return quoteLimited ? Response.json({}, { status: 429 }) : Response.json(quote);
    createCalls++;
    return createCalls === 1 ? Response.json({}, { status: 503 }) : Response.json(paid);
  });
  const fetchImpl = options.fetchImpl;
  options.fetchImpl = (url, request) => url.endsWith('/api/profile.php') && profileUnavailable
    ? Promise.resolve(Response.json({}, { status: 503 })) : fetchImpl(url, request);
  const service = createOrderService(options);
  const key = randomUUID();
  const limited = await service.pay(key, payment);
  assert.equal(limited.status, 429);
  assert.match(limited.body.error, /giới hạn.*báo giá/);
  assert.equal(service.wallet().heldBalance, 0);
  quoteLimited = false;
  profileUnavailable = true;
  const profile = await service.pay(key, payment);
  assert.equal(profile.status, 503);
  assert.match(profile.body.error, /tạm thời không khả dụng.*số dư/);
  assert.equal(createCalls, 0);
  assert.equal(service.wallet().heldBalance, 0);
  profileUnavailable = false;
  const pending = await service.pay(key, payment);
  assert.equal(pending.status, 202);
  assert.match(pending.body.error, /tạm thời không khả dụng.*cùng giao dịch/);
  assert.equal(service.wallet().heldBalance, 14740);
  assert.equal((await service.retry(key)).body.outcome, 'paid');
  assert.equal(createCalls, 2);
  assert.equal(service.wallet().heldBalance, 0);
});

test('different UUIDs cannot spend the same balance, and tampered quotes are rejected', async (t) => {
  let createCalls = 0;
  const service = createOrderService(await fixture(t, async (url) => {
    if (url.includes('action=quote')) return Response.json(quote);
    createCalls++;
    return Response.json(paid);
  }, 14740));
  const results = await Promise.all([
    service.pay(randomUUID(), payment), service.pay(randomUUID(), payment),
  ]);
  assert.equal(results.filter((result) => result.body.outcome === 'paid').length, 1);
  assert.equal(results.filter((result) => result.body.outcome === 'rejected').length, 1);
  assert.equal(createCalls, 1);
  assert.equal(service.wallet().balance, 0);
  assert.equal((await service.pay(randomUUID(), { ...payment, total_vnd: 1 })).status, 409);
  assert.equal((await service.pay('invalid-uuid', payment)).status, 400);
  assert.equal(createCalls, 1);
});

test('a confirmed first-attempt authentication rejection releases the hold', async (t) => {
  const service = createOrderService(await fixture(t, async (url) => (
    url.includes('action=quote') ? Response.json(quote) : Response.json({ error: 'login_required' }, { status: 401 })
  )));
  const key = randomUUID();
  assert.equal((await service.pay(key, payment)).body.outcome, 'rejected');
  assert.equal(service.wallet().heldBalance, 0);
  assert.equal(service.wallet().balance, 50000);
  assert.equal((await service.retry(key)).body.outcome, 'rejected');
});

test('new login orders are disabled before contacting ShipXu', async (t) => {
  const service = createOrderService(await fixture(t, async () => {
    assert.fail('Disabled orders must not reach the upstream API');
  }));
  const result = await service.pay(randomUUID(), {
    ...payment, server_id: 3, amount_millions: 10, mode: 'login_run',
    player_id: '1234', login_provider: 'garena', character_name: 'Test',
  });
  assert.equal(result.status, 409);
  assert.equal(result.body.outcome, 'rejected');
  assert.equal(service.wallet().transactions.length, 0);
});

test('A rejected payment or a failed connection before sending releases the first hold only', async (t) => {
  const service = createOrderService(await fixture(t, async (url, request) => {
    if (url.includes('action=quote')) return Response.json(quote);
    if (request.headers['Idempotency-Key'] === disconnected) {
      throw new TypeError('fetch failed', { cause: { code: 'ECONNREFUSED' } });
    }
    if (request.headers['Idempotency-Key'] === uncertain && !retried) {
      retried = true;
      throw new DOMException('Timeout', 'TimeoutError');
    }
    return Response.json({ error: 'unsupported_payment' }, { status: 422 });
  }));
  const disconnected = randomUUID();
  const uncertain = randomUUID();
  let retried = false;
  for (const key of [randomUUID(), disconnected]) {
    assert.equal((await service.pay(key, payment)).body.outcome, 'rejected');
    assert.equal(service.wallet().heldBalance, 0);
    assert.equal(service.wallet().balance, 50000);
  }
  assert.equal((await service.pay(uncertain, payment)).body.outcome, 'pending');
  assert.equal((await service.retry(uncertain)).body.outcome, 'pending');
  assert.equal(service.wallet().heldBalance, 14740);
});

test('Admin devices share unresolved orders and only the owner can release a confirmed unreceived payment', async (t) => {
  const key = randomUUID();
  let creates = 0;
  const options = await fixture(t, async (url) => {
    if (url.includes('action=quote')) return Response.json(quote);
    creates++;
    throw new DOMException('Timeout', 'TimeoutError');
  });
  options.db.prepare("INSERT INTO users (id, username, password_hash, role) VALUES ('other', 'other', 'test-only', 'ADMIN')").run();
  const service = createOrderService(options);
  assert.equal((await service.pay(key, payment)).body.outcome, 'pending');
  const otherDevice = await service.refreshWallet('test-admin');
  assert.equal(otherDevice.transactions[0].idempotencyKey, key);
  assert.equal(otherDevice.transactions[0].retryable, true);
  assert.equal(otherDevice.adminHeldBalance, payment.total_vnd);
  assert.deepEqual(service.wallet('other').transactions, []);
  await assert.rejects(service.releaseUnreceived(key, 'test-admin', 'other'), { status: 409 });
  await service.releaseUnreceived(key, 'test-admin', 'test-admin');
  await assert.rejects(service.releaseUnreceived(key, 'test-admin', 'test-admin'), { status: 409 });
  assert.equal(service.wallet('test-admin').adminHeldBalance, 0);
  assert.equal(service.wallet('test-admin').balance, 50000);
  assert.equal(service.paymentStatus(key, 'test-admin').state, 'failed');
  assert.equal((await service.retry(key)).body.outcome, 'rejected');
  assert.equal(creates, 1);
});
