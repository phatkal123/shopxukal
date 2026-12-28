import express from 'express';
import { fileURLToPath } from 'node:url';
import { createOrderService } from './orders.js';
import { openDatabase } from './db.js';
import { createAuth } from './auth.js';
import { createOrderStore } from './order-store.js';
import { createUserService } from './users.js';
import { capacityQuery, fetchShipXu, getShipXuCapacity, historyQuery } from './shipxu.js';
import { createShipXuHistoryService } from './history.js';

const app = express();
const port = process.env.PORT || 3001;
const host = process.env.HOST || '127.0.0.1';
const frontendDist = fileURLToPath(new URL('../../frontend/dist/', import.meta.url));
const db = openDatabase();
const auth = createAuth(db);
const userService = createUserService(db);
const orderService = createOrderService({
  userService,
  orderStore: createOrderStore(db, process.env.SHOPXUKAL_ORDER_STORE_PATH || fileURLToPath(new URL('../data/orders.json', import.meta.url))),
});
const historyService = createShipXuHistoryService(db, {
  queueWalletOperation: orderService.queueWalletOperation,
  reconcileOverdue: orderService.reconcileOverdue,
});

function walletWithHistory(wallet, user) {
  if (user.role !== 'CTV') return { ...wallet, transactions: wallet.transactions.filter((order) => order.status === 'Chờ đối soát') };
  const current = orderService.wallet(user.id);
  return {
    ...current,
    transactions: current.transactions.filter((order) => order.retryable),
    history: historyService.historyFor(user.id),
  };
}

app.use(express.json());

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/auth/login', auth.login);
app.get('/api/auth/me', auth.requireAuth, (req, res) => res.json({ user: req.user }));
app.post('/api/auth/logout', auth.logout);

app.use('/api', auth.requireAuth);

app.get('/api/users', auth.requireAdmin, (req, res) => res.json({ users: userService.list() }));
app.post('/api/users', auth.requireAdmin, async (req, res) => {
  try {
    res.status(201).json({ user: await userService.create(req.body, req.user.id, orderService.allocateBalance) });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.status ? error.message : 'Không thể tạo tài khoản. Vui lòng thử lại.' });
  }
});
app.get('/api/users/:id/orders', auth.requireAdmin, (req, res) => {
  try {
    const user = userService.get(req.params.id);
    void historyService.sync();
    const pending = orderService.wallet(user.id).transactions.filter((order) => order.retryable);
    res.json({ user, pending, ...historyService.historyFor(user.id) });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Không thể tải lịch sử mua.' });
  }
});
app.post('/api/users/:id/orders/:key/release', auth.requireAdmin, async (req, res) => {
  if (req.body?.confirmedUnreceived !== true) {
    return res.status(400).json({ error: 'Cần xác nhận ShipXu không nhận giao dịch này.' });
  }
  try {
    await orderService.releaseUnreceived(req.params.key, req.params.id, req.user.id);
    if (req.params.id === req.user.id) {
      const wallet = await orderService.refreshWallet(req.user.id);
      return res.json({ wallet: walletWithHistory(wallet, req.user) });
    }
    res.json({ user: userService.get(req.params.id) });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Không thể giải phóng khoản tạm giữ.' });
  }
});
app.post('/api/users/:id/balance', auth.requireAdmin, async (req, res) => {
  try {
    res.json({ user: await userService.adjustBalance(req.params.id, req.body, req.user.id, orderService.allocateBalance) });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Không thể thay đổi số dư. Vui lòng thử lại.' });
  }
});
app.put('/api/users/:id/prices', auth.requireAdmin, async (req, res) => {
  try {
    res.json({ user: await userService.updatePrices(req.params.id, req.body?.prices) });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.status ? error.message : 'Không thể cập nhật giá bán. Vui lòng thử lại.' });
  }
});
app.delete('/api/users/:id', auth.requireAdmin, async (req, res) => {
  try {
    res.json({ user: await userService.remove(req.params.id, req.user.id, orderService.allocateBalance) });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Không thể xóa tài khoản. Vui lòng thử lại.' });
  }
});

async function requestShipXu(res, query, transform) {
  try {
    const data = await fetchShipXu(query);
    res.set('Cache-Control', 'no-store').json(await transform(data));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.status ? error.message : 'Không thể kết nối đến ShipXu.' });
  }
}

app.get('/api/catalog', (req, res) => requestShipXu(res, 'action=catalog', (data) => userService.catalogFor(req.user, data)));

app.get('/api/capacity', async (req, res) => {
  const query = capacityQuery(req.query);
  if (!query) return res.status(400).json({ error: 'ID máy chủ không hợp lệ.' });
  try {
    res.set('Cache-Control', 'no-store').json(await getShipXuCapacity(query));
  } catch (error) {
    res.status(error.status || 502).json({ error: error.status ? error.message : 'Không thể tải năng lực máy chủ ShipXu.' });
  }
});

app.get('/api/orders/history', auth.requireAdmin, (req, res) => {
  const query = historyQuery(req.query);
  if (!query) return res.status(400).json({ error: 'Bộ lọc lịch sử đơn hàng không hợp lệ.' });
  return requestShipXu(res, query, historyService.withAccounts);
});

app.get('/api/quote', (req, res) => {
  const { server_id, amount_millions, mode = 'standard' } = req.query;
  const validInteger = (value) => typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));

  if (!validInteger(server_id) || !validInteger(amount_millions) || !['standard', 'login_run'].includes(mode)) {
    return res.status(400).json({ error: 'Thông tin server, gói Xu hoặc loại đơn không hợp lệ.' });
  }

  const query = new URLSearchParams({
    action: 'quote',
    server_id,
    amount_millions,
    mode,
  });

  return requestShipXu(res, query, (data) => userService.quoteFor(req.user, data));
});

app.get('/api/profile', auth.requireAdmin, async (req, res) => {
  const wallet = await orderService.refreshWallet(req.user.id);
  res.set('Cache-Control', 'no-store');
  if (wallet.accountBalance === null) return res.status(wallet.profileErrorStatus || 502).json({ error: wallet.profileError });
  res.json({ username: wallet.username, balance: wallet.accountBalance });
});

app.get('/api/wallet', async (req, res) => {
  const wallet = await orderService.refreshWallet(req.user.id);
  if (req.user.role === 'CTV') void historyService.sync();
  const payment = orderService.paymentStatus(req.query.pendingKey, req.user.id);
  res.set('Cache-Control', 'no-store').json({ ...walletWithHistory(wallet, req.user), payment });
});

app.post('/api/orders', async (req, res) => {
  const result = await orderService.pay(req.get('Idempotency-Key'), req.body, req.user.id);
  if (req.user.role === 'CTV' && result.body.outcome === 'paid') void historyService.sync();
  result.body.wallet = walletWithHistory(result.body.wallet, req.user);
  res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
});

app.post('/api/orders/:key/retry', async (req, res) => {
  if (req.get('Idempotency-Key')?.toLowerCase() !== req.params.key.toLowerCase()) {
    return res.status(400).json({ outcome: 'conflict', error: 'Phải sử dụng lại Idempotency-Key của giao dịch.' });
  }
  const result = await orderService.retry(req.params.key, req.user.id);
  if (req.user.role === 'CTV' && result.body.outcome === 'paid') void historyService.sync();
  result.body.wallet = walletWithHistory(result.body.wallet, req.user);
  res.set('Cache-Control', 'no-store').status(result.status).json(result.body);
});

app.post('/api/orders/:code/cancel', async (req, res) => {
  try {
    const result = await historyService.cancel(req.params.code, req.user);
    const wallet = await orderService.refreshWallet(req.user.id);
    res.set('Cache-Control', 'no-store').json({ ...result, wallet: walletWithHistory(wallet, req.user) });
  } catch (error) {
    res.status(error.status || 502).json({ error: error.status ? error.message : 'Chưa thể xác nhận hủy đơn. Vui lòng kiểm tra lịch sử.' });
  }
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use(express.static(frontendDist));
app.get('/login', (req, res) => res.sendFile(fileURLToPath(new URL('../../frontend/dist/index.html', import.meta.url))));

app.listen(port, host, (error) => {
  if (error) throw error;
  // A single backend process owns the payment queue. Durable held/uncertain orders
  // survive restarts; transient request markers from the previous process do not.
  db.exec('DELETE FROM payment_sessions');
  void historyService.sync();
  setInterval(() => { void historyService.sync(); }, 15000).unref();
  console.log(`Backend running at http://${host}:${port}`);
});
