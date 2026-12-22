import { randomUUID } from 'node:crypto';
import { hashPassword } from './auth.js';
import { fetchShipXu } from './shipxu.js';
import { paymentStateFor } from './order-store.js';
import { validPaymentKey } from './orders.js';
import { hasUnsettledOrders } from './history.js';

function invalid(message, status = 400) {
  return Object.assign(new Error(message), { status });
}

export function createUserService(db, request = fetchShipXu) {
  const pricesFor = (userId) => Object.fromEntries(db.prepare(
    'SELECT server_id, price_per_unit FROM user_server_prices WHERE user_id = ?'
  ).all(userId).map((row) => [row.server_id, row.price_per_unit]));

  function pricingFor(userId) {
    const rules = db.prepare('SELECT * FROM user_server_prices WHERE user_id = ? ORDER BY server_id').all(userId);
    const packages = db.prepare('SELECT server_id, mode, unit, amount FROM user_server_packages WHERE user_id = ? ORDER BY server_id, mode, unit, amount').all(userId);
    return Object.fromEntries(rules.map((rule) => [rule.server_id, {
      reference_price_per_unit: rule.price_per_unit,
      markup_per_unit: rule.markup_per_unit,
      packages: packages.filter((item) => item.server_id === rule.server_id).map(({ mode, unit, amount }) => ({ mode, unit, amount })),
    }]));
  }

  const unitOf = (server) => server.unit_short ?? server.rate_unit?.replace(/^1/, '') ?? 'M';
  const packagesOf = (catalog, server) => server.packages ?? catalog.packages;
  const isOpen = (catalog, server) => catalog.ordering_available && server.enabled && server.ordering_available && (server.service_type ?? server.mode) === 'standard';
  let catalogSnapshot = null;
  let catalogFetchedAt = 0;
  let catalogRequest = null;

  function rememberCatalog(catalog) {
    catalogSnapshot = catalog;
    catalogFetchedAt = Date.now();
    return catalog;
  }

  async function getCatalog(fresh = false) {
    if (!fresh && catalogSnapshot && Date.now() - catalogFetchedAt < 10000) return catalogSnapshot;
    if (!catalogRequest) catalogRequest = request('action=catalog').then(rememberCatalog).finally(() => { catalogRequest = null; });
    return catalogRequest;
  }

  const selectCollaborator = `SELECT users.id, username, status, created_at, deleted_at, wallets.id AS wallet_id, balance_vnd, held_vnd
      FROM users JOIN wallets ON wallets.user_id = users.id WHERE role = 'CTV'`;

  function publicCollaborator({ wallet_id, ...user }) {
    return { ...user, payment_state: paymentStateFor(db, user.id), has_unsettled_orders: hasUnsettledOrders(db, user.id),
      prices: pricesFor(user.id), pricing: pricingFor(user.id) };
  }

  function findCollaborator(id) {
    const user = db.prepare(selectCollaborator + ' AND users.id = ?').get(id);
    if (!user) throw invalid('Không tìm thấy cộng tác viên.', 404);
    return user;
  }

  function list() {
    return db.prepare(selectCollaborator + ' ORDER BY created_at DESC, username').all().map(publicCollaborator);
  }

  function get(id) {
    return publicCollaborator(findCollaborator(id));
  }

  function assertMutable(user) {
    if (user.deleted_at) throw invalid('Tài khoản đã bị xóa.', 409);
    const state = paymentStateFor(db, user.id);
    if (state === 'active') throw invalid('CTV đang trong phiên giao dịch. Vui lòng chờ thanh toán kết thúc.', 409);
    if (state === 'pending' || user.held_vnd > 0) throw invalid('CTV có giao dịch đang chờ đối soát. Vui lòng hoàn tất giao dịch trước.', 409);
  }

  function writeBalance(user, adminId, type, amount, operationKey) {
    const nextBalance = user.balance_vnd + (type === 'ALLOCATION' ? amount : -amount);
    if (!Number.isSafeInteger(nextBalance) || nextBalance < user.held_vnd) throw invalid('Số dư khả dụng của CTV không đủ hoặc số tiền vượt giới hạn.', 409);
    db.prepare('UPDATE wallets SET balance_vnd = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(nextBalance, user.wallet_id);
    db.prepare(`INSERT INTO wallet_transactions (id, wallet_id, performed_by, operation_key, type, amount_vnd,
      balance_before, balance_after, held_before, held_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(randomUUID(), user.wallet_id, adminId, operationKey, type, amount, user.balance_vnd, nextBalance, user.held_vnd, user.held_vnd);
  }

  function adjustBalance(id, body, adminId, allocateBalance) {
    const { type, amount, operationKey } = body ?? {};
    if (!['ALLOCATION', 'DEDUCTION'].includes(type) || !Number.isSafeInteger(amount) || amount <= 0 || !validPaymentKey(operationKey)) {
      throw invalid('Số tiền hoặc mã giao dịch không hợp lệ.');
    }
    const key = `admin-balance:${operationKey.toLowerCase()}`;
    function check() {
      const user = findCollaborator(id);
      const previous = db.prepare('SELECT * FROM wallet_transactions WHERE operation_key = ?').get(key);
      if (previous) {
        if (previous.wallet_id !== user.wallet_id || previous.performed_by !== adminId || previous.type !== type || previous.amount_vnd !== amount) {
          throw invalid('Mã giao dịch đã được sử dụng cho thao tác khác.', 409);
        }
        return publicCollaborator(user);
      }
      assertMutable(user);
      if (type === 'DEDUCTION' && amount > user.balance_vnd - user.held_vnd) throw invalid('Số dư khả dụng của CTV không đủ.', 409);
    }
    const existing = check();
    if (existing) return Promise.resolve(existing);
    return allocateBalance(type === 'ALLOCATION' ? amount : 0, db.transaction(() => {
      const replay = check();
      if (replay) return replay;
      writeBalance(findCollaborator(id), adminId, type, amount, key);
      return get(id);
    }), check);
  }

  function remove(id, adminId, allocateBalance) {
    function check() {
      const user = findCollaborator(id);
      if (user.deleted_at) return publicCollaborator(user);
      assertMutable(user);
      if (hasUnsettledOrders(db, id)) throw invalid('CTV còn đơn đang xử lý hoặc chờ hoàn tiền. Vui lòng đợi đồng bộ và hoàn tất đơn trước khi xóa.', 409);
    }
    const existing = check();
    if (existing) return Promise.resolve(existing);
    return allocateBalance(0, db.transaction(() => {
      const replay = check();
      if (replay) return replay;
      const user = findCollaborator(id);
      if (user.balance_vnd) writeBalance(user, adminId, 'DEDUCTION', user.balance_vnd, `delete:${id}`);
      db.prepare("UPDATE users SET status = 'LOCKED', deleted_at = CURRENT_TIMESTAMP WHERE id = ?").run(id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
      return get(id);
    }), check);
  }

  function configuredPackages(pricing, server) {
    const rule = pricing[server.id];
    if (rule?.markup_per_unit == null) return [];
    return rule.packages.filter((item) => item.mode === server.mode && item.unit === unitOf(server)).map((item) => item.amount);
  }

  function quoteServer(catalog, quote) {
    const server = catalog.servers.find((item) => item.id === quote.server_id && item.mode === quote.mode);
    if (!server || !isOpen(catalog, server) || !packagesOf(catalog, server).includes(quote.amount_millions)) {
      throw invalid('Máy chủ hoặc gói hiện không nhận đơn. Vui lòng tải lại danh mục.', 409);
    }
    return server;
  }

  function calculatePrice(userId, quote, catalog, preview = false) {
    if (!Number.isSafeInteger(quote.total_vnd) || quote.total_vnd <= 0 || !Number.isSafeInteger(quote.price_per_million) || quote.price_per_million < 0 || !Number.isSafeInteger(quote.amount_millions) || quote.amount_millions <= 0) {
      throw invalid('Báo giá gốc không hợp lệ.', 409);
    }
    const server = quoteServer(catalog, quote);
    const pricing = pricingFor(userId);
    const configured = configuredPackages(pricing, server).includes(quote.amount_millions);
    if (!configured && !preview) throw invalid('Gói này chưa được Admin xác nhận giá bán. Vui lòng liên hệ Admin.', 409);
    const markup = configured ? pricing[server.id].markup_per_unit : 0;
    const total = quote.total_vnd + markup * quote.amount_millions;
    const unitPrice = quote.price_per_million + markup;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(unitPrice)) throw invalid('Giá bán vượt giới hạn cho phép.', 409);
    return { price_per_million: unitPrice, total_vnd: total, configuration_required: !configured };
  }

  async function salePrice(userId, quote) {
    return calculatePrice(userId, quote, await getCatalog(true));
  }

  function catalogFor(user, catalog) {
    rememberCatalog(catalog);
    if (user.role === 'ADMIN') return catalog;
    const pricing = pricingFor(user.id);
    return {
      packages: catalog.packages,
      large_packages: catalog.large_packages,
      ordering_available: catalog.ordering_available,
      servers: catalog.servers.map((server) => {
        const enabled = server.enabled && (server.service_type ?? server.mode) === 'standard';
        const packages = packagesOf(catalog, server);
        const approved = configuredPackages(pricing, server).filter((amount) => packages.includes(amount));
        return {
          id: server.id, name: server.name, mode: server.mode, service_type: server.service_type,
          packages, configured_packages: approved, unit_short: server.unit_short, unit_label: server.unit_label, rate_unit: server.rate_unit,
          enabled, ordering_available: Boolean(enabled && server.ordering_available), price_per_million: 0,
        };
      }),
    };
  }

  async function quoteFor(user, data) {
    if (user.role === 'ADMIN') return data;
    const quote = data.quote;
    if (!quote || (quote.service_type ?? quote.mode) !== 'standard') throw invalid('Hình thức này tạm ngừng.', 409);
    const sale = calculatePrice(user.id, quote, await getCatalog(), true);
    return {
      ordering_available: data.ordering_available,
      quote: {
        server_id: quote.server_id, server_name: quote.server_name, mode: quote.mode,
        amount_millions: quote.amount_millions, server_accepts_orders: quote.server_accepts_orders && !sale.configuration_required,
        ...sale,
      },
    };
  }

  async function validatePrices(prices) {
    if (!prices || typeof prices !== 'object' || Array.isArray(prices)) throw invalid('Giá bán không hợp lệ.');
    const catalog = await getCatalog(true);
    const servers = catalog.servers.filter((server) => isOpen(catalog, server));
    if (!servers.length) throw invalid('Chưa có máy chủ đang nhận đơn để thiết lập giá.', 409);
    if (Object.keys(prices).length !== servers.length) throw invalid('Danh mục đã thay đổi. Vui lòng tải lại và xác nhận giá cho các máy chủ đang mở.', 409);
    return Promise.all(servers.map(async (server) => {
      const packages = packagesOf(catalog, server);
      const entry = prices[server.id];
      const samePackages = Array.isArray(entry?.packages) && packages.length === entry.packages.length && new Set(entry.packages).size === packages.length && packages.every((amount) => entry.packages.includes(amount));
      if (!samePackages || entry.mode !== server.mode || entry.unit !== unitOf(server) || !packages.includes(entry.sample_amount)) {
        throw invalid(`Danh mục ${server.name} đã thay đổi. Vui lòng tải lại và xác nhận các gói.`, 409);
      }
      const amount = entry.sample_amount;
      const query = new URLSearchParams({ action: 'quote', server_id: server.id, amount_millions: amount, mode: server.mode });
      const data = await request(query);
      const quote = data.quote;
      const price = entry.price_per_unit;
      if (quote?.server_id !== server.id || quote.amount_millions !== amount || quote.mode !== server.mode || !quote.server_accepts_orders || !data.ordering_available ||
          !Number.isSafeInteger(quote.total_vnd) || quote.total_vnd <= 0 || !Number.isSafeInteger(quote.price_per_million) || quote.price_per_million < 0) {
        throw invalid(`Không thể xác nhận báo giá của ${server.name}.`, 409);
      }
      if (entry.base_price_per_unit !== quote.price_per_million) throw invalid(`Giá gốc của ${server.name} đã thay đổi. Vui lòng tải lại báo giá.`, 409);
      if (!Number.isSafeInteger(price) || price <= 0 || price < quote.price_per_million || !Number.isSafeInteger(quote.total_vnd + (price - quote.price_per_million) * amount)) {
        throw invalid(`Giá bán của ${server.name} phải bằng hoặc cao hơn giá gốc hiện tại.`);
      }
      return { id: server.id, mode: server.mode, unit: unitOf(server), packages, price, markup: price - quote.price_per_million };
    }));
  }

  function savePrices(userId, rules) {
    const upsert = db.prepare(`INSERT INTO user_server_prices (user_id, server_id, price_per_unit, markup_per_unit) VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, server_id) DO UPDATE SET price_per_unit = excluded.price_per_unit, markup_per_unit = excluded.markup_per_unit`);
    const clear = db.prepare('DELETE FROM user_server_packages WHERE user_id = ? AND server_id = ?');
    const insert = db.prepare('INSERT INTO user_server_packages (user_id, server_id, mode, unit, amount) VALUES (?, ?, ?, ?, ?)');
    for (const rule of rules) {
      upsert.run(userId, rule.id, rule.price, rule.markup);
      clear.run(userId, rule.id);
      for (const amount of rule.packages) insert.run(userId, rule.id, rule.mode, rule.unit, amount);
    }
  }

  async function updatePrices(id, prices) {
    assertMutable(findCollaborator(id));
    const rules = await validatePrices(prices);
    return db.transaction(() => {
      assertMutable(findCollaborator(id));
      savePrices(id, rules);
      return get(id);
    })();
  }

  async function create(body, adminId, allocateBalance) {
    const { username, password, prices, initialBalance = 0 } = body ?? {};
    if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,64}$/.test(username) ||
        typeof password !== 'string' || password.length < 8 || password.length > 256 ||
        !prices || typeof prices !== 'object' || Array.isArray(prices) ||
        !Number.isSafeInteger(initialBalance) || initialBalance < 0) throw invalid('Thông tin tài khoản hoặc số dư không hợp lệ.');
    if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw invalid('Tên đăng nhập đã được sử dụng.', 409);
    const rules = await validatePrices(prices);
    const hash = await hashPassword(password);
    return allocateBalance(initialBalance, db.transaction(() => {
      if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) throw invalid('Tên đăng nhập đã được sử dụng.', 409);
      const id = randomUUID();
      const walletId = randomUUID();
      db.prepare("INSERT INTO users (id, username, password_hash, role, created_by) VALUES (?, ?, ?, 'CTV', ?)").run(id, username, hash, adminId);
      db.prepare('INSERT INTO wallets (id, user_id, balance_vnd) VALUES (?, ?, ?)').run(walletId, id, initialBalance);
      savePrices(id, rules);
      if (initialBalance) db.prepare(`INSERT INTO wallet_transactions (id, wallet_id, performed_by, operation_key, type, amount_vnd,
        balance_before, balance_after, held_before, held_after) VALUES (?, ?, ?, ?, 'ALLOCATION', ?, 0, ?, 0, 0)`)
        .run(randomUUID(), walletId, adminId, `initial:${id}`, initialBalance, initialBalance);
      return { ...get(id), role: 'CTV' };
    }));
  }

  return { list, get, create, adjustBalance, remove, updatePrices, pricingFor, pricesFor, salePrice, catalogFor, quoteFor };
}
