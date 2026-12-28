import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { createUserService } from '../src/users.js';
import { createOrderStore } from '../src/order-store.js';
import { createOrderService } from '../src/orders.js';
import { createAuth, verifyPassword } from '../src/auth.js';
import { createShipXuHistoryService } from '../src/history.js';

const catalog = { servers: [{ id: 1, name: 'Server 1', mode: 'standard', enabled: true, ordering_available: true, price_per_million: 4000 }, { id: 3, name: 'Login', mode: 'login_run', enabled: false, price_per_million: 5000 }], packages: [4, 8], ordering_available: true };
const quote = { quote: { server_id: 1, server_name: 'Server 1', amount_millions: 4, mode: 'standard', price_per_million: 3685, total_vnd: 14740, server_accepts_orders: true }, ordering_available: true };
const payment = { server_id: 1, amount_millions: 4, total_vnd: 16000, mode: 'standard', guide_acknowledged: '1' };

function priceRule(price, { base = 3685, packages = [4, 8], unit = 'M', mode = 'standard' } = {}) {
  return { price_per_unit: price, base_price_per_unit: base, packages, mode, unit, sample_amount: packages[0] };
}

async function fixture(t, initialBalance = 16000, parentBalance = 50000) {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  db.prepare("INSERT INTO users (id, username, password_hash, role) VALUES ('admin', 'admin', 'test-only', 'ADMIN')").run();
  const userService = createUserService(db, async (query) => String(query).includes('action=catalog') ? catalog : quote);
  const account = { username: 'ctv-one', password: 'test-password', prices: { 1: priceRule(4000) }, initialBalance };
  const service = createOrderService({ orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only', fetchImpl: async (url) => {
    if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(parentBalance) }] });
    if (url.includes('action=quote')) return Response.json(quote);
    assert.fail('Unexpected upstream create');
  } });
  const create = (body) => userService.create(body, 'admin', service.allocateBalance);
  const user = await create(account);
  return { db, userService, user, account, create, service, setParentBalance: (value) => { parentBalance = value; } };
}

test('Admin creates a CTV with server markups and separate wallet', async (t) => {
  const { db, userService, user, account, create } = await fixture(t);
  assert.equal(user.role, 'CTV');
  assert.equal(userService.list()[0].prices[1], 4000);
  const saved = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  assert.equal(saved.created_by, 'admin');
  assert.equal(await verifyPassword(account.password, saved.password_hash), true);
  await assert.rejects(create({ ...account, username: 'too-cheap', prices: { 1: priceRule(3684) } }));
  await assert.rejects(create(account));
  assert.equal(userService.list().length, 1);
  assert.deepEqual(userService.catalogFor(user, catalog).servers[0].configured_packages, [4, 8]);
  assert.equal(userService.get(user.id).pricing[1].markup_per_unit, 315);
  assert.equal((await userService.quoteFor(user, quote)).quote.total_vnd, 16000);
  assert.equal((await userService.quoteFor({ role: 'ADMIN' }, quote)).quote.total_vnd, 14740);
  const auth = createAuth(db);
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, set() { return this; }, json(data) { this.body = data; return this; }, cookie() {} };
  await auth.login({ ip: '127.0.0.1', headers: {}, body: { username: account.username, password: account.password } }, res);
  assert.equal(res.body.user.role, 'CTV');
  auth.requireAdmin({ user: res.body.user }, res, () => assert.fail('CTV gained admin access'));
  assert.equal(res.statusCode, 403);
});

test('Admin updates a CTV price against the current quote and the next payment enforces the new price', async (t) => {
  const { db, user, userService, create, account, service } = await fixture(t, 20000);
  const other = await create({ ...account, username: 'other-price', initialBalance: 0 });
  db.prepare('INSERT INTO user_server_prices (user_id, server_id, price_per_unit) VALUES (?, 2, 5000)').run(user.id);
  const oldVersion = service.wallet(user.id).priceVersion;
  await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(3600) }), { status: 400 });
  await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(4100), 3: priceRule(5000) }), { status: 409 });
  const updated = await userService.updatePrices(user.id, { 1: priceRule(4200) });
  assert.deepEqual(updated.prices, { 1: 4200, 2: 5000 });
  assert.equal(updated.balance_vnd, 20000);
  assert.equal(userService.get(other.id).prices[1], 4000);
  assert.notEqual(service.wallet(user.id).priceVersion, oldVersion);
  assert.deepEqual(userService.catalogFor(user, catalog).servers[0].configured_packages, [4, 8]);
  assert.equal(updated.pricing[1].markup_per_unit, 515);
  assert.equal((await userService.quoteFor(user, quote)).quote.total_vnd, 16800);
  assert.equal((await service.pay(randomUUID(), payment, user.id)).status, 409);

  let balance = 50000;
  const payingService = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url, request) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(balance) }] });
      if (url.includes('action=quote')) return Response.json(quote);
      assert.equal(request.body.get('total_vnd'), '14740');
      balance -= 14740;
      return Response.json({ order: { order_code: 'DH_NEW_PRICE', status: 'processing', payment_state: 'paid' } });
    },
  });
  assert.equal((await payingService.pay(randomUUID(), { ...payment, total_vnd: 16800 }, user.id)).body.outcome, 'paid');
  assert.equal(payingService.wallet(user.id).balance, 3200);
  assert.equal(payingService.wallet(user.id).transactions[0].total, 16800);
  await userService.updatePrices(user.id, { 1: priceRule(4300) });
  assert.equal(payingService.wallet(user.id).transactions[0].total, 16800);
});

test('Parent price changes preserve the markup, new packages and servers need explicit approval, and legacy prices need confirmation', async (t) => {
  const { db, user } = await fixture(t, 40000, 100000);
  let currentCatalog = structuredClone(catalog);
  let base = 3685;
  const userService = createUserService(db, async (query) => {
    const params = new URLSearchParams(query);
    if (params.get('action') === 'catalog') return currentCatalog;
    const serverId = Number(params.get('server_id'));
    const amount = Number(params.get('amount_millions'));
    const price = serverId === 1 ? base : 2000;
    return { ordering_available: true, quote: { server_id: serverId, mode: 'standard', amount_millions: amount, price_per_million: price, total_vnd: price * amount, server_accepts_orders: true } };
  });
  base = 5000;
  currentCatalog.packages = [4, 6, 8];
  currentCatalog.servers.push({ id: 9, name: 'New server', mode: 'standard', enabled: true, ordering_available: true, price_per_million: 2000, packages: [10] });
  const mapped = userService.catalogFor(user, currentCatalog);
  assert.deepEqual(mapped.servers[0].configured_packages, [4, 8]);
  assert.deepEqual(mapped.servers.find((server) => server.id === 9).configured_packages, []);
  const updatedQuote = { ...quote, quote: { ...quote.quote, price_per_million: 5000, total_vnd: 19999 } };
  const updatedSale = await userService.quoteFor(user, updatedQuote);
  assert.equal(updatedSale.quote.price_per_million, 5315);
  assert.equal(updatedSale.quote.total_vnd, 21259);
  assert.equal(updatedSale.quote.server_accepts_orders, true);
  const newPackage = { ...quote, quote: { ...quote.quote, amount_millions: 6, price_per_million: 5000, total_vnd: 30000 } };
  const preview = await userService.quoteFor(user, newPackage);
  assert.equal(preview.quote.total_vnd, 30000);
  assert.equal(preview.quote.configuration_required, true);
  assert.equal(preview.quote.server_accepts_orders, false);
  await assert.rejects(userService.salePrice(user.id, newPackage.quote), { status: 409 });
  const newServer = { ...quote, quote: { ...quote.quote, server_id: 9, amount_millions: 10, price_per_million: 2000, total_vnd: 20000 } };
  assert.equal((await userService.quoteFor(user, newServer)).quote.configuration_required, true);
  await assert.rejects(userService.salePrice(user.id, newServer.quote), { status: 409 });
  await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(5315, { base: 5000 }), 9: priceRule(2000, { base: 2000, packages: [10] }) }), { status: 409 });
  await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(5315, { base: 4999, packages: [4, 6, 8] }), 9: priceRule(2000, { base: 2000, packages: [10] }) }), { status: 409 });

  // A new purchase must use the current price and must not debit an unapproved package.
  let createCalls = 0;
  let balance = 100000;
  const paying = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url, req) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(balance) }] });
      if (url.includes('action=quote')) {
        const amount = Number(new URL(url).searchParams.get('amount_millions'));
        return Response.json(amount === 6 ? newPackage : updatedQuote);
      }
      createCalls++;
      assert.equal(req.body.get('total_vnd'), '19999');
      balance -= 19999;
      return Response.json({ order: { order_code: 'DH_DYNAMIC', status: 'processing', payment_state: 'paid' } });
    },
  });
  assert.equal((await paying.pay(randomUUID(), { ...payment, amount_millions: 6, total_vnd: 30000 }, user.id)).status, 409);
  assert.equal((await paying.pay(randomUUID(), payment, user.id)).status, 409);
  assert.equal(createCalls, 0);
  assert.equal((await paying.pay(randomUUID(), { ...payment, total_vnd: 21259 }, user.id)).body.outcome, 'paid');
  assert.equal(paying.wallet(user.id).balance, 18741);
  assert.equal(paying.wallet(user.id).transactions[0].total, 21259);
  assert.equal(createCalls, 1);

  const approval = { 1: priceRule(5315, { base: 5000, packages: [4, 6, 8] }), 9: priceRule(2000, { base: 2000, packages: [10] }) };
  await userService.updatePrices(user.id, approval);
  assert.equal((await userService.salePrice(user.id, newPackage.quote)).total_vnd, 31890);
  assert.equal((await userService.salePrice(user.id, newServer.quote)).total_vnd, 20000);
  db.prepare('UPDATE user_server_prices SET markup_per_unit = NULL WHERE user_id = ? AND server_id = 1').run(user.id);
  assert.equal((await userService.quoteFor(user, updatedQuote)).quote.configuration_required, true);
  await assert.rejects(userService.salePrice(user.id, updatedQuote.quote), { status: 409 });
  await userService.updatePrices(user.id, approval);
  assert.equal((await userService.quoteFor(user, updatedQuote)).quote.total_vnd, 21259);
});

test('CTV sale price is enforced, upstream receives cost, lost response retains one hold', async (t) => {
  const { db, userService, user, account, create } = await fixture(t);
  const other = await create({ ...account, username: 'ctv-two', prices: { 1: priceRule(4200) } });
  const key = randomUUID();
  let calls = 0;
  let balance = 50000;
  const options = {
    orderStore: createOrderStore(db), userService, getApiKey: () => 'test-only',
    fetchImpl: async (url, request) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(balance) }] });
      if (url.includes('action=quote')) return Response.json(quote);
      assert.deepEqual(Object.fromEntries(request.body), {
        server_id: '1',
        amount_millions: '4',
        mode: 'standard',
        guide_acknowledged: '1',
        total_vnd: '14740',
        request_key: key.replaceAll('-', ''),
      });
      assert.deepEqual(request.body.getAll('total_vnd'), ['14740']);
      if (++calls === 1) {
        balance -= 14740;
        throw new Error('Response lost');
      }
      return Response.json({ order: { order_code: 'DH_CTV', status: 'processing', payment_state: 'paid' } });
    },
  };
  const service = createOrderService(options);
  assert.equal((await service.pay(randomUUID(), { ...payment, total_vnd: 14740 }, user.id)).status, 409);
  assert.equal((await service.pay(key, { ...payment, cost_vnd: 1, sale_vnd: 1 }, user.id)).body.outcome, 'pending');
  assert.equal(service.wallet(user.id).heldBalance, 16000);
  assert.equal(service.wallet(user.id).balance, 0);
  assert.equal(service.wallet(user.id).username, undefined);
  assert.equal(service.wallet('admin').heldBalance, 14740);
  const conflict = await service.pay(key, payment, other.id);
  assert.equal(conflict.body.outcome, 'conflict');
  assert.equal(conflict.body.order, null);
  assert.equal(conflict.body.wallet.transactions.length, 0);
  assert.equal((await service.retry(key, other.id)).status, 403);
  const restarted = createOrderService(options);
  assert.equal((await restarted.retry(key, user.id)).body.outcome, 'paid');
  assert.equal((await restarted.retry(key, user.id)).body.outcome, 'paid');
  assert.equal(calls, 2);
  assert.equal(restarted.wallet(user.id).accountBalance, 0);
  assert.equal(restarted.wallet('admin').balance, 19260);
  assert.equal(restarted.wallet('admin').accountBalance, 35260);
  assert.equal(restarted.wallet(user.id).heldBalance, 0);
  assert.equal(restarted.wallet(user.id).transactions[0].total, 16000);
  assert.equal(restarted.wallet(other.id).accountBalance, 16000);
  assert.deepEqual(db.prepare('SELECT cost_vnd, sale_vnd FROM orders WHERE id = ?').get(key), { cost_vnd: 14740, sale_vnd: 16000 });
  assert.deepEqual(db.prepare('SELECT type FROM wallet_transactions WHERE order_id = ? ORDER BY rowid').all(key).map((entry) => entry.type), ['HOLD', 'PURCHASE']);
});


test('Admin balance remains allocated after profile refresh and concurrent allocations cannot overspend', async (t) => {
  const { service, create, account, setParentBalance } = await fixture(t, 199000, 200000);
  const wallet = await service.refreshWallet('admin');
  assert.equal(wallet.accountBalance, 200000);
  assert.equal(wallet.allocatedBalance, 199000);
  assert.equal(wallet.balance, 1000);
  assert.equal((await service.refreshWallet('admin')).balance, 1000);
  await assert.rejects(create({ ...account, username: 'overspend', initialBalance: 1990000 }), { status: 409 });
  const attempts = await Promise.allSettled([
    create({ ...account, username: 'allocation-a', initialBalance: 1000 }),
    create({ ...account, username: 'allocation-b', initialBalance: 1000 }),
  ]);
  assert.equal(attempts.filter((entry) => entry.status === 'fulfilled').length, 1);
  assert.equal((await service.refreshWallet('admin')).balance, 0);
  const blockedOrder = await service.pay(randomUUID(), { ...payment, total_vnd: 14740 }, 'admin');
  assert.equal(blockedOrder.status, 409);
  setParentBalance(220000);
  assert.equal((await service.refreshWallet('admin')).balance, 20000);
});

test('Admin adjustments are idempotent, bounded and delete returns the remaining balance', async (t) => {
  const { db, userService, user, account, service } = await fixture(t, 16000, 50000);
  const adjust = (body) => userService.adjustBalance(user.id, body, 'admin', service.allocateBalance);
  const credit = { type: 'ALLOCATION', amount: 10000, operationKey: randomUUID() };
  const results = await Promise.all([adjust(credit), adjust(credit)]);
  assert.equal(results[0].balance_vnd, 26000);
  assert.equal(results[1].balance_vnd, 26000);
  assert.equal((await service.refreshWallet('admin')).balance, 24000);
  await assert.rejects(adjust({ ...credit, amount: 24001, operationKey: randomUUID() }), { status: 409 });
  assert.throws(() => adjust({ ...credit, amount: 1 }), { status: 409 });
  assert.throws(() => adjust({ type: 'DEDUCTION', amount: 26001, operationKey: randomUUID() }), { status: 409 });
  const debit = { type: 'DEDUCTION', amount: 6000, operationKey: randomUUID() };
  assert.equal((await adjust(debit)).balance_vnd, 20000);
  assert.equal((await adjust(debit)).balance_vnd, 20000);
  assert.equal((await service.refreshWallet('admin')).balance, 30000);
  const auth = createAuth(db);
  const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, set() { return this; }, json(data) { this.body = data; return this; }, cookie() {} };
  const login = () => auth.login({ ip: '127.0.0.1', headers: {}, body: { username: account.username, password: account.password } }, res);
  await login();
  assert.equal(res.statusCode, 200);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?').get(user.id).count, 1);
  const deleted = await userService.remove(user.id, 'admin', service.allocateBalance);
  assert.ok(deleted.deleted_at);
  assert.equal(deleted.balance_vnd, 0);
  assert.equal(deleted.status, 'LOCKED');
  await userService.remove(user.id, 'admin', service.allocateBalance);
  assert.equal((await service.refreshWallet('admin')).balance, 50000);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sessions WHERE user_id = ?').get(user.id).count, 0);
  await login();
  assert.equal(res.statusCode, 401);
  assert.throws(() => adjust({ ...credit, operationKey: randomUUID() }), { status: 409 });
  assert.equal((await service.pay(randomUUID(), payment, user.id)).status, 409);
  assert.deepEqual(db.prepare('SELECT type, amount_vnd FROM wallet_transactions ORDER BY rowid').all(), [
    { type: 'ALLOCATION', amount_vnd: 16000 },
    { type: 'ALLOCATION', amount_vnd: 10000 },
    { type: 'DEDUCTION', amount_vnd: 6000 },
    { type: 'DEDUCTION', amount_vnd: 20000 },
  ]);
});

test('Persisted payment session blocks Admin before quote and during uncertain settlement, then preserves deleted history', async (t) => {
  const { db, userService, user, create, account } = await fixture(t, 20000);
  const other = await create({ ...account, username: 'other-ctv', initialBalance: 0 });
  const key = randomUUID();
  let releaseQuote;
  const quoteGate = new Promise((resolve) => { releaseQuote = resolve; });
  let calls = 0;
  let balance = 50000;
  const options = {
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(balance) }] });
      if (url.includes('action=quote')) {
        await quoteGate;
        return Response.json(quote);
      }
      if (++calls === 1) {
        balance -= 14740;
        throw new Error('Unknown payment outcome');
      }
      return Response.json({ order: { order_code: 'DH_LOCK_TEST', status: 'processing', payment_state: 'paid' } });
    },
  };
  const service = createOrderService(options);
  const adjust = (type) => userService.adjustBalance(user.id, { type, amount: 1000, operationKey: randomUUID() }, 'admin', service.allocateBalance);
  const remove = () => userService.remove(user.id, 'admin', service.allocateBalance);
  const paying = service.pay(key, payment, user.id);
  try {
    assert.equal(userService.get(user.id).payment_state, 'active');
    assert.equal(db.prepare('SELECT request_key FROM payment_sessions WHERE user_id = ?').get(user.id).request_key, key);
    assert.throws(() => adjust('ALLOCATION'), { status: 409 });
    assert.throws(() => adjust('DEDUCTION'), { status: 409 });
    assert.throws(remove, { status: 409 });
    await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(4200) }), { status: 409 });
    assert.equal((await service.pay(randomUUID(), payment, user.id)).status, 409);
    assert.equal(userService.get(other.id).payment_state, 'idle');
  } finally {
    releaseQuote();
  }
  assert.equal((await paying).body.outcome, 'pending');
  assert.equal(userService.get(user.id).payment_state, 'pending');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM payment_sessions').get().count, 0);
  assert.throws(() => adjust('ALLOCATION'), { status: 409 });
  assert.throws(() => adjust('DEDUCTION'), { status: 409 });
  assert.throws(remove, { status: 409 });
  await assert.rejects(userService.updatePrices(user.id, { 1: priceRule(4200) }), { status: 409 });
  const restarted = createOrderService(options);
  assert.equal((await restarted.retry(key, user.id)).body.outcome, 'paid');
  assert.equal(userService.get(user.id).payment_state, 'idle');
  assert.equal(userService.get(user.id).balance_vnd, 4000);
  assert.equal(restarted.wallet(user.id).transactions[0].total, 16000);
  assert.equal(restarted.wallet(other.id).transactions.length, 0);
  assert.throws(() => userService.remove(user.id, 'admin', restarted.allocateBalance), { status: 409 });
  const history = createShipXuHistoryService(db, {
    getApiKey: () => 'mock-only',
    request: async () => ({ orders: [{ order_code: 'DH_LOCK_TEST', server_id: 1, server_name: 'Server 1',
      amount_millions: 4, delivered_millions: 4, total_vnd: 14740, status: 'completed', payment_state: 'paid',
      refunded_vnd: 0, refund_pending: false, created_at: '2026-12-01 14:30:00' }], next_cursor: null }),
  });
  await history.sync();
  await userService.remove(user.id, 'admin', restarted.allocateBalance);
  assert.equal(history.historyFor(user.id).transactions[0].id, 'DH_LOCK_TEST');
  assert.equal(history.historyFor(user.id).transactions[0].retryable, false);
  assert.equal((await restarted.refreshWallet('admin')).balance, 35260);
});

test('CTV history matches exact ShipXu codes and credits delayed cumulative refunds at the original sale price', async (t) => {
  const { db, user, userService, create, account } = await fixture(t, 30000, 100000);
  const other = await create({ ...account, username: 'refund-other', prices: { 1: priceRule(4200) } });
  const firstKey = randomUUID();
  const secondKey = randomUUID();
  let parentBalance = 100000;
  const service = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url, req) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: String(parentBalance) }] });
      if (url.includes('action=quote')) return Response.json(quote);
      parentBalance -= 14740;
      const code = req.headers['Idempotency-Key'] === firstKey ? 'DH_FIRST' : 'DH_SECOND';
      return Response.json({ order: { order_code: code, status: 'processing', payment_state: 'paid' } });
    },
  });
  assert.equal((await service.pay(firstKey, payment, user.id)).body.outcome, 'paid');
  assert.equal((await service.pay(secondKey, { ...payment, total_vnd: 16800 }, other.id)).body.outcome, 'paid');
  const first = { id: 1, order_code: 'DH_FIRST', server_id: 1, server_name: 'Server 1',
    amount_millions: 4, delivered_millions: 2, total_vnd: 14740, status: 'processing', payment_state: 'paid',
    refunded_vnd: 0, refund_pending: false, created_at: '2026-12-01 14:30:00', unit_label: 'M Xu', vnmod_match: '01234567890123456789' };
  const second = { ...first, id: 2, order_code: 'DH_SECOND', server_id: undefined, delivered_millions: 0, vnmod_match: null };
  let time = 1000000;
  let calls = 0;
  const options = {
    getApiKey: () => 'mock-only', now: () => time, queueWalletOperation: service.queueWalletOperation,
    request: async (query, apiKey) => {
      assert.equal(apiKey, 'mock-only');
      calls++;
      if (query.get('code') === first.order_code) {
        if (!query.has('before')) return { orders: [{ ...first, order_code: 'DH_FIRST_OTHER', refunded_vnd: 14740 }], next_cursor: 10 };
        assert.equal(query.get('before'), '10');
        return { orders: [{ ...first }], next_cursor: null };
      }
      assert.equal(query.get('code'), second.order_code);
      return { orders: [{ ...second }], next_cursor: null };
    },
  };
  const history = createShipXuHistoryService(db, options);
  const page = { orders: [second, first, { ...first, order_code: 'DH_FIRST_EXTRA' }], next_cursor: 10 };
  const enriched = history.withAccounts(page);
  assert.deepEqual(enriched.orders.map((order) => order.account), [
    { username: other.username, role: 'CTV', deleted: false },
    { username: user.username, role: 'CTV', deleted: false },
    null,
  ]);
  assert.equal(enriched.next_cursor, 10);
  const differentAccount = createShipXuHistoryService(db, { getApiKey: () => 'different-key' });
  assert.equal(differentAccount.withAccounts(page).orders[0].account, null);
  assert.deepEqual(history.historyFor(user.id), { transactions: [], pendingCount: 1, error: '' });
  await Promise.all([history.sync(), history.sync()]);
  assert.equal(calls, 3);
  const own = history.historyFor(user.id).transactions;
  assert.equal(own.length, 1);
  assert.equal(own[0].id, first.order_code);
  assert.equal(own[0].total, 16000);
  assert.equal(own[0].delivered, 2);
  assert.equal(own[0].status, 'Đang xử lý');
  assert.equal(own[0].serverId, 1);
  assert.equal(own[0].vnmodMatch, first.vnmod_match);
  assert.equal(history.historyFor(other.id).transactions[0].serverId, 1);
  assert.equal(history.historyFor(other.id).transactions[0].vnmodMatch, null);
  assert.equal(history.historyFor(other.id).transactions[0].total, 16800);
  assert.equal(history.historyFor('admin').transactions.length, 0);
  assert.ok(!Object.hasOwn(own[0], 'cost_vnd'));
  assert.equal(service.wallet(user.id).balance, 14000);
  await userService.updatePrices(user.id, { 1: priceRule(4500) });

  time += 60000;
  first.refunded_vnd = 7370;
  first.refund_pending = true;
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 14000);
  assert.equal(history.historyFor(user.id).transactions[0].refundPending, true);
  assert.throws(() => userService.remove(user.id, 'admin', service.allocateBalance), { status: 409 });

  time += 60000;
  first.refund_pending = false;
  first.status = 'refunded';
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 22000);
  assert.equal(service.wallet(other.id).balance, 13200);
  assert.equal(history.historyFor(user.id).transactions[0].refunded, 8000);
  assert.equal(history.historyFor(user.id).transactions[0].netTotal, 8000);
  assert.equal(history.historyFor(user.id).transactions[0].total, 16000);
  assert.equal(history.historyFor(user.id).transactions[0].status, 'Đã hoàn một phần');
  const restarted = createShipXuHistoryService(db, options);
  time += 300000;
  await restarted.sync();
  assert.equal(service.wallet(user.id).balance, 22000);

  time += 300000;
  first.refunded_vnd = 11055;
  first.delivered_millions = 1;
  await restarted.sync();
  assert.equal(service.wallet(user.id).balance, 26000);
  assert.equal(restarted.historyFor(user.id).transactions[0].refunded, 12000);
  assert.deepEqual(db.prepare("SELECT amount_vnd FROM wallet_transactions WHERE order_id = ? AND type = 'REFUND' ORDER BY rowid").all(firstKey), [{ amount_vnd: 8000 }, { amount_vnd: 4000 }]);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM wallet_transactions WHERE order_id = ? AND type = 'REFUND'").get(secondKey).count, 0);
  await userService.remove(user.id, 'admin', service.allocateBalance);
  assert.equal(restarted.historyFor(user.id).transactions[0].refunded, 12000);

  time += 60000;
  second.status = 'failed';
  second.payment_state = 'released';
  await restarted.sync();
  assert.equal(service.wallet(other.id).balance, 30000);
  assert.equal(restarted.historyFor(other.id).transactions[0].refunded, 16800);
  assert.equal(restarted.historyFor(other.id).transactions[0].netTotal, 0);
});

test('Queued orders are immediately visible, reserve the sale price, and refund only after ShipXu confirms release', async (t) => {
  const { db, user, userService } = await fixture(t, 48000, 100000);
  let time = Date.now();
  const remote = new Map();
  let createCalls = 0;
  const remoteWallet = () => {
    const held_balance = [...remote.values()].filter((order) => order.payment_state === 'held').length * 14740;
    return { balance: 100000, held_balance, available_balance: 100000 - held_balance };
  };
  const service = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: '100000' }] });
      if (url.includes('action=quote')) return Response.json(quote);
      if (url.includes('action=history')) return Response.json({ orders: [], next_cursor: null, wallet: remoteWallet() });
      const order = { id: ++createCalls, order_code: `DH_QUEUE_${createCalls}`, server_id: 1, server_name: 'Server 1', amount_millions: 4,
        total_vnd: 14740, status: 'pending', payment_state: 'held', queue_position: createCalls, can_cancel: true, cancel_ready_in: 5,
        delivered_millions: 0, refunded_vnd: 0, refund_pending: false, created_at: '2026-12-23 20:35:18' };
      remote.set(order.order_code, order);
      return Response.json({ order, radar_dispatch: 'queued' });
    },
  });
  let cancelCalls = 0;
  const history = createShipXuHistoryService(db, {
    getApiKey: () => 'mock-only', now: () => time, queueWalletOperation: service.queueWalletOperation,
    request: async (query) => ({ orders: [structuredClone(remote.get(query.get('code')))], next_cursor: null }),
    cancelRequest: async (code, apiKey) => {
      assert.equal(apiKey, 'mock-only');
      cancelCalls++;
      Object.assign(remote.get(code), { status: 'failed', payment_state: 'released', can_cancel: false, refund_pending: false });
      return { success: true };
    },
  });
  const key = randomUUID();
  const accepted = await service.pay(key, payment, user.id);
  assert.equal(accepted.body.outcome, 'paid');
  assert.equal(accepted.body.order.paymentState, 'held');
  assert.equal(service.wallet(user.id).balance, 32000);
  const queued = history.historyFor(user.id).transactions[0];
  assert.equal(queued.status, 'Hàng chờ');
  assert.equal(queued.queuePosition, 1);
  assert.equal(queued.canCancel, true);
  assert.ok(queued.cancelReadyAt > time);
  assert.equal((await service.refreshWallet('admin')).balance, 52000);
  assert.equal((await service.retry(key, user.id)).body.outcome, 'paid');
  assert.equal(createCalls, 1);
  assert.equal((await service.pay(randomUUID(), payment, user.id)).body.outcome, 'paid');
  assert.equal(service.wallet(user.id).balance, 16000);
  await assert.rejects(history.cancel('DH_QUEUE_1', { id: 'another', role: 'CTV' }), { status: 404 });
  await assert.rejects(history.cancel('DH_QUEUE_1', user), { status: 409 });
  assert.equal(cancelCalls, 0);

  remote.get('DH_QUEUE_1').cancel_ready_in = 0;
  assert.deepEqual(await history.cancel('DH_QUEUE_1', user), { confirmed: true });
  assert.equal(cancelCalls, 1);
  assert.equal(service.wallet(user.id).balance, 32000);
  assert.equal(history.historyFor(user.id).transactions.find((order) => order.id === 'DH_QUEUE_1').refunded, 16000);
  assert.deepEqual(await history.cancel('DH_QUEUE_1', user), { confirmed: true });
  assert.equal(cancelCalls, 1);

  Object.assign(remote.get('DH_QUEUE_2'), { status: 'failed', payment_state: 'released', can_cancel: false, refund_pending: true });
  time += 60000;
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 32000);
  assert.equal((await service.refreshWallet('admin')).balance, 52000);
  remote.get('DH_QUEUE_2').refund_pending = false;
  time += 60000;
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 48000);
  time += 300000;
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 48000);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM wallet_transactions WHERE type = 'REFUND'").get().count, 2);
});

test('Uncertain create replay that reports a released queue order is reconciled without a duplicate debit', async (t) => {
  const { db, user, userService } = await fixture(t, 32000, 100000);
  const released = { id: 42, order_code: 'DH_RELEASED_QUEUE', server_id: 1, server_name: 'Server 1', amount_millions: 4,
    total_vnd: 14740, status: 'failed', payment_state: 'released', delivered_millions: 0, refunded_vnd: 0,
    refund_pending: false, created_at: '2026-12-23 20:35:18' };
  let createCalls = 0;
  const service = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ money: '100000' }] });
      if (url.includes('action=quote')) return Response.json(quote);
      if (url.includes('action=history')) return Response.json({ orders: [], next_cursor: null, wallet: { balance: 100000, held_balance: 0, available_balance: 100000 } });
      if (++createCalls === 1) throw new Error('lost create response');
      return Response.json({ order: released, replayed: true });
    },
  });
  const key = randomUUID();
  assert.equal((await service.pay(key, payment, user.id)).body.outcome, 'pending');
  assert.equal(service.wallet(user.id).balance, 16000);
  assert.equal((await service.retry(key, user.id)).body.order.paymentState, 'released');
  assert.equal(service.wallet(user.id).balance, 16000);
  const history = createShipXuHistoryService(db, {
    getApiKey: () => 'mock-only', queueWalletOperation: service.queueWalletOperation,
    request: async () => ({ orders: [released], next_cursor: null }),
  });
  assert.equal(history.historyFor(user.id).transactions[0].status, 'Chờ hoàn tiền');
  await history.sync();
  assert.equal(service.wallet(user.id).balance, 32000);
  assert.equal((await service.retry(key, user.id)).body.outcome, 'paid');
  assert.equal(createCalls, 2);
  assert.equal(service.wallet(user.id).balance, 32000);
});

test('Overdue CTV order is cancelled once and refunded only after confirmed release', async (t) => {
  const { db, user, userService } = await fixture(t);
  const key = randomUUID();
  let time = Date.now();
  let creates = 0;
  let cancellations = 0;
  const remote = {
    order_code: 'DH_TIMEOUT', server_id: 1, amount_millions: 4, total_vnd: 14740,
    status: 'pending', payment_state: 'held', can_cancel: true, cancel_ready_in: 5,
    refund_pending: false, refunded_vnd: 0, delivered_millions: 0,
  };
  const getApiKey = () => 'mock-only';
  const start = () => {
    const service = createOrderService({
      orderStore: createOrderStore(db), userService, getApiKey,
      fetchImpl: async (url) => {
        if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: '50000' }] });
        if (url.includes('action=quote')) return Response.json(quote);
        if (url.includes('action=history')) return Response.json({
          orders: [], next_cursor: null, wallet: { balance: 50000, available_balance: 35260, held_balance: 14740 },
        });
        creates++;
        throw new DOMException('Timeout', 'TimeoutError');
      },
    });
    const history = createShipXuHistoryService(db, {
      getApiKey, now: () => time, queueWalletOperation: service.queueWalletOperation,
      reconcileOverdue: service.reconcileOverdue,
      request: async () => ({ orders: [structuredClone(remote)], next_cursor: null }),
      cancelRequest: async (code) => {
        assert.equal(code, remote.order_code);
        cancellations++;
        Object.assign(remote, { status: 'cancelled', payment_state: 'released', refund_pending: true });
        return { success: true };
      },
    });
    return { service, history };
  };

  const first = start();
  assert.equal((await first.service.pay(key, payment, user.id)).body.outcome, 'pending');
  time += 30000;
  await first.history.sync();
  assert.equal(first.service.wallet(user.id).heldBalance, 16000);
  assert.equal(cancellations, 0);

  remote.request_key = key.replaceAll('-', '');
  await first.history.sync();
  assert.equal(cancellations, 0);
  assert.equal(first.service.wallet(user.id).balance, 0);

  const restarted = start();
  remote.cancel_ready_in = 0;
  time += 15000;
  await restarted.history.sync();
  assert.equal(cancellations, 1);
  assert.equal(restarted.service.wallet(user.id).balance, 0);

  remote.refund_pending = false;
  time += 60000;
  await restarted.history.sync();
  await restarted.history.sync();
  assert.equal(creates, 1);
  assert.equal(cancellations, 1);
  assert.equal(restarted.service.wallet(user.id).balance, 16000);
  assert.equal(userService.get(user.id).has_unsettled_orders, false);
  assert.equal(userService.get(user.id).payment_state, 'idle');
});

test('Admin can release an unreceived order once, with an audit entry and no extra purchase', async (t) => {
  const { db, user, userService } = await fixture(t);
  let calls = 0;
  const service = createOrderService({
    orderStore: createOrderStore(db), userService, getApiKey: () => 'mock-only',
    fetchImpl: async (url) => {
      if (url.endsWith('/api/profile.php')) return Response.json({ status: 'success', data: [{ username: 'parent', money: '50000' }] });
      if (url.includes('action=quote')) return Response.json(quote);
      calls++;
      throw new DOMException('Timeout', 'TimeoutError');
    },
  });
  const key = randomUUID();
  assert.equal((await service.pay(key, payment, user.id)).body.outcome, 'pending');
  assert.equal(service.paymentStatus(key, 'admin'), undefined);
  await assert.rejects(service.releaseUnreceived(key, user.id, user.id), { status: 409 });
  await assert.rejects(service.releaseUnreceived(key, 'other', 'admin'), { status: 409 });
  await service.releaseUnreceived(key, user.id, 'admin');
  await assert.rejects(service.releaseUnreceived(key, user.id, 'admin'), { status: 409 });
  assert.equal(service.paymentStatus(key, user.id).state, 'failed');
  assert.equal((await service.retry(key, user.id)).body.outcome, 'rejected');
  assert.equal(calls, 1);
  assert.equal(service.wallet(user.id).heldBalance, 0);
  assert.equal(service.wallet(user.id).balance, 16000);
  assert.deepEqual(db.prepare("SELECT performed_by, amount_vnd FROM wallet_transactions WHERE order_id = ? AND type = 'RELEASE'").all(key),
    [{ performed_by: 'admin', amount_vnd: 16000 }]);
  await userService.remove(user.id, 'admin', service.allocateBalance);
  assert.ok(userService.get(user.id).deleted_at);
});
