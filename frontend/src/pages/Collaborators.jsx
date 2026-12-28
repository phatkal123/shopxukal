import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import Modal from '../components/Modal.jsx';
import { formatMoney } from '../lib/shop.js';
import { getCatalog } from '../service/catalog.js';
import { getQuote } from '../service/quote.js';
import { adjustUserBalance, createUser, deleteUser, getUserOrders, getUsers, releaseUnreceivedOrder, updateUserPrices } from '../service/users.js';
import TransactionHistory from './TransactionHistory.jsx';

function unitOf(server) {
  return server.rate_unit ?? `1${server.unit_short ?? 'M'}`;
}

function packageUnit(server) {
  return server.unit_short ?? server.rate_unit?.replace(/^1/, '') ?? 'M';
}

function approvedPackages(rule, server) {
  if (rule?.markup_per_unit == null) return [];
  return rule.packages.filter((item) => item.mode === server.mode && item.unit === packageUnit(server)).map((item) => item.amount);
}

function pendingPackages(pricing, server) {
  const approved = approvedPackages(pricing?.[server.id], server);
  return server.packages.filter((amount) => !approved.includes(amount));
}

function activeServers(catalog) {
  return catalog.servers.map((server) => ({
    ...server,
    packages: server.packages ?? catalog.packages,
    active: (server.service_type ?? server.mode) === 'standard' && server.enabled && server.ordering_available && catalog.ordering_available,
  }));
}

async function loadPriceServers(signal) {
  const catalog = await getCatalog({ signal });
  return Promise.all(activeServers(catalog).map(async (server) => {
    if (!server.active) return server;
    const amount = server.packages[0];
    const data = await getQuote({ serverId: server.id, amountMillions: amount, mode: server.mode, signal });
    if (!data.quote.server_accepts_orders || !data.ordering_available) throw new Error(`${server.name} hiện chưa nhận đơn. Vui lòng tải lại danh mục.`);
    return { ...server, basePrice: data.quote.price_per_million, sampleAmount: amount };
  }));
}

function usePriceEditor(initialPricing = {}) {
  const original = useRef(initialPricing);
  const [servers, setServers] = useState(null);
  const [prices, setPrices] = useState({});
  const [catalogError, setCatalogError] = useState('');
  const [loadingAttempt, setLoadingAttempt] = useState(0);

  useEffect(() => { original.current = initialPricing; }, [initialPricing]);

  useEffect(() => {
    const controller = new AbortController();
    loadPriceServers(controller.signal).then((rows) => {
      if (controller.signal.aborted) return;
      setServers(rows);
      setPrices(Object.fromEntries(rows.filter((row) => row.active).map((row) => {
        const rule = original.current[row.id];
        const approved = approvedPackages(rule, row);
        const price = approved.length ? row.basePrice + rule.markup_per_unit
          : rule?.markup_per_unit == null ? Math.max(row.basePrice, rule?.reference_price_per_unit ?? 0) : row.basePrice;
        return [row.id, String(price)];
      })));
    }).catch((error) => {
      if (!controller.signal.aborted) setCatalogError(error.message);
    });
    return () => controller.abort();
  }, [loadingAttempt]);

  const active = servers?.filter((server) => server.active) ?? [];
  const validPrices = active.length > 0 && active.every((server) => Number.isSafeInteger(Number(prices[server.id])) && Number(prices[server.id]) >= server.basePrice && Number(prices[server.id]) > 0);
  function reload() { setCatalogError(''); setServers(null); setLoadingAttempt((value) => value + 1); }
  function payload() {
    return Object.fromEntries(active.map((server) => [server.id, {
      price_per_unit: Number(prices[server.id]), base_price_per_unit: server.basePrice,
      mode: server.mode, unit: packageUnit(server), packages: server.packages, sample_amount: server.sampleAmount,
    }]));
  }
  return { servers, prices, setPrices, catalogError, reload, validPrices, payload };
}

function EditPriceRow({ server, rule, pending, value, onChange, disabled }) {
  const difference = Number(value) - server.basePrice;
  const valid = value !== '' && Number.isSafeInteger(Number(value)) && difference >= 0 && Number(value) > 0;
  const id = `edit-price-${server.id}`;

  return <section className="collaborator-price-row price-edit-row" aria-labelledby={`${id}-title`}>
    <div className="price-edit-heading">
      <h3 id={`${id}-title`}>{server.name}</h3>
      {server.active ? <span className="muted">VNĐ / {unitOf(server)}</span> : <span className="pill neutral">Tạm ngừng</span>}
    </div>
    {server.active && <>
      <div className="price-edit-values">
        <div className="price-edit-value">
          <span>Giá gốc hiện tại</span>
          <strong className="numeric">{formatMoney(server.basePrice)}</strong>
        </div>
        <label className="price-edit-input">Giá bán CTV
          <span className="price-input-control">
            <input id={id} type="number" required min={server.basePrice} step="1" value={value} onChange={onChange}
              disabled={disabled} aria-label={`Giá bán ${server.name}`} aria-invalid={!valid}
              aria-describedby={!valid ? `${id}-error` : undefined} />
            <span aria-hidden="true">đ</span>
          </span>
        </label>
        <div className="price-edit-value price-edit-margin">
          <span>Chênh lệch mới</span>
          <strong className="numeric">{valid ? `+${formatMoney(difference)}` : '—'}</strong>
          {rule?.markup_per_unit != null && <small>Đã lưu +{formatMoney(rule.markup_per_unit)}</small>}
        </div>
      </div>
      {!valid && <p id={`${id}-error`} className="price-field-error" role="alert">Nhập giá nguyên từ {formatMoney(Math.max(1, server.basePrice))} trở lên.</p>}
      {rule && rule.markup_per_unit == null && <p className="price-legacy-note">Giá cố định cũ {formatMoney(rule.reference_price_per_unit)}/{unitOf(server)}. Lưu để chuyển sang giá có chênh lệch.</p>}
      <div className="price-edit-packages">
        <span className="muted">Gói bán</span>
        <div className="price-package-list" aria-label={`Các gói ${server.name}`}>
          {server.packages.map((amount) => <span key={amount} className={`pill ${pending.includes(amount) ? 'pending' : 'neutral'}`}
            aria-label={`${amount}${packageUnit(server)}${pending.includes(amount) ? ' — chờ xác nhận' : ''}`}>{amount}{packageUnit(server)}</span>)}
        </div>
        {pending.length > 0 && <span className="price-package-pending"><Icon name="alert" size={15} />{pending.length} gói chờ xác nhận</span>}
      </div>
    </>}
  </section>;
}

function PriceRows({ editor, savedPricing, disabled, editing = false, onDraftChange }) {
  const { servers, prices, setPrices, catalogError, reload } = editor;
  return <>
    {catalogError && <div className="notice error" role="alert"><div>{catalogError}<button type="button" className="text-button" onClick={reload} disabled={disabled}>Tải lại danh mục</button></div></div>}
    {!servers && !catalogError && <p role="status" className="muted">Đang tải danh mục và báo giá…</p>}
    {servers?.map((server) => {
      const rule = savedPricing?.[server.id];
      const pending = pendingPackages(savedPricing, server);
      if (editing) return <EditPriceRow key={server.id} server={server} rule={rule} pending={pending} value={prices[server.id] ?? ''}
        onChange={(event) => { setPrices((previous) => ({ ...previous, [server.id]: event.target.value })); onDraftChange?.(); }} disabled={disabled} />;
      const difference = Number(prices[server.id]) - server.basePrice;
      return (
        <div key={server.id} className="collaborator-price-row">
          <div>
            <strong>{server.name}</strong>
            {rule?.markup_per_unit == null && rule && <small>Giá cố định cũ {formatMoney(rule.reference_price_per_unit)}/{unitOf(server)} · Cần xác nhận chuyển đổi</small>}
            {rule?.markup_per_unit != null && <small>Chênh lệch đang lưu +{formatMoney(rule.markup_per_unit)}/{unitOf(server)}</small>}
            {server.active && <small>Giá gốc {formatMoney(server.basePrice)}/{unitOf(server)}</small>}
            {server.active && Number.isFinite(difference) && <small className={difference >= 0 ? 'positive' : 'muted'}>{difference >= 0 ? `Chênh lệch mới +${formatMoney(difference)}/${unitOf(server)}` : 'Giá bán thấp hơn giá gốc'}</small>}
            {server.active && <div className="price-package-list" aria-label={`Các gói ${server.name}`}>
              {server.packages.map((amount) => <span key={amount} className={`pill ${savedPricing && pending.includes(amount) ? 'pending' : 'neutral'}`}>{amount}{packageUnit(server)}</span>)}
            </div>}
            {server.active && savedPricing && pending.length > 0 && <small className="pricing-pending">{pending.length} gói chưa cấu hình · Lưu để xác nhận các gói trên</small>}
          </div>
          {server.active ? <label>Giá bán / {unitOf(server)}
            <input type="number" required min={server.basePrice} step="1" value={prices[server.id] ?? ''}
              onChange={(event) => setPrices((previous) => ({ ...previous, [server.id]: event.target.value }))}
              disabled={disabled} aria-label={`Giá bán ${server.name}`} />
          </label> : <span className="pill neutral">Tạm ngừng</span>}
        </div>
      );
    })}
    {servers && !servers.some((server) => server.active) && <p className="notice warning">Chưa có máy chủ đang nhận đơn.</p>}
  </>;
}

function EditCollaboratorPrices({ user, busy, saving, setSaving, onSaved, onCancel, onError, onDraftChange, hidden }) {
  const editor = usePriceEditor(user.pricing);
  const [error, setError] = useState('');
  const active = editor.servers?.filter((server) => server.active) ?? [];
  const pendingCount = active.reduce((sum, server) => sum + (server.active ? pendingPackages(user.pricing, server).length : 0), 0);

  async function submit(event) {
    event.preventDefault();
    if (saving || busy || !editor.validPrices) return;
    setSaving(true);
    setError('');
    try {
      const updated = await updateUserPrices(user.id, editor.payload());
      onSaved(updated);
    } catch (error) {
      setError(error.message);
      onError();
    } finally {
      setSaving(false);
    }
  }
  return <form className="account-form price-editor" onSubmit={submit} hidden={hidden}>
    <div className="price-editor-body">
      <p className="price-editor-explanation muted">Giá bán tự cập nhật theo giá gốc ShipXu + chênh lệch đã lưu.</p>
      {pendingCount > 0 && <div className="notice warning price-editor-pending" role="status"><Icon name="alert" size={19} /><div><strong>{pendingCount} gói cần xác nhận</strong><p>Lưu giá để mở bán các gói màu vàng.</p></div></div>}
      <PriceRows editor={editor} savedPricing={user.pricing} disabled={saving || busy} editing onDraftChange={() => { setError(''); onDraftChange(); }} />
    </div>
    <div className="price-editor-footer">
      {error && <div className="notice error" role="alert"><div>{error}<button type="button" className="text-button" disabled={saving || busy} onClick={() => { setError(''); editor.reload(); }}>Tải lại danh mục và báo giá</button></div></div>}
      <div className="price-editor-footer-line">
        <small>{editor.servers && active.length > 0 ? `Áp dụng cho ${active.length} máy chủ · ${active.reduce((sum, server) => sum + server.packages.length, 0)} gói bán` : 'Giá bán được lưu theo máy chủ.'}</small>
        <div className="form-actions">
          <button type="button" className="secondary" disabled={saving} onClick={onCancel}>Hủy</button>
          <button className="primary" disabled={saving || busy || !editor.validPrices}>{saving ? 'Đang lưu…' : pendingCount > 0 ? 'Lưu giá & xác nhận' : 'Lưu giá'}</button>
        </div>
      </div>
    </div>
  </form>;
}

function paymentNotice(user) {
  if (user.payment_state === 'active') return 'CTV đang trong phiên giao dịch. Vui lòng chờ thanh toán kết thúc.';
  if (user.payment_state === 'pending' || user.held_vnd > 0) return 'CTV có giao dịch chờ đối soát. Cần hoàn tất giao dịch trước khi thay đổi tài khoản.';
  return '';
}

function CollaboratorStatus({ user }) {
  if (user.deleted_at) return <span className="pill neutral">Đã xóa</span>;
  if (paymentNotice(user)) return <span className="pill pending">{user.payment_state === 'active' ? 'Đang giao dịch' : 'Chờ đối soát'}</span>;
  return <span className={`pill ${user.status === 'ACTIVE' ? 'success' : 'neutral'}`}>{user.status === 'ACTIVE' ? 'Hoạt động' : 'Đã khóa'}</span>;
}

function CollaboratorIdentity({ user }) {
  return <div className="collaborator-identity">
    <span className="avatar"><Icon name="user" size={18} /></span>
    <div><small>Cộng tác viên</small><strong>{user.username}</strong></div>
    <CollaboratorStatus user={user} />
  </div>;
}

function CollaboratorDetail({ initialUser, view, availableBalance, onClose, onChanged, returnFocusRef }) {
  const [user, setUser] = useState(initialUser);
  const [transactions, setTransactions] = useState(null);
  const [pending, setPending] = useState([]);
  const [historyStatus, setHistoryStatus] = useState({ pendingCount: 0, error: '' });
  const [loadError, setLoadError] = useState('');
  const [action, setAction] = useState('PRICES');
  const [amount, setAmount] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const adjustmentRef = useRef(null);
  const priceButtonRef = useRef(null);
  const amountRef = useRef(null);
  const busyNotice = paymentNotice(user);
  const balance = user.balance_vnd - user.held_vnd;
  const numericAmount = Number(amount);
  const adding = action === 'ALLOCATION';
  const removing = view === 'delete';
  const managing = view === 'manage';
  const waitingForSettlement = removing && user.has_unsettled_orders;
  const blocked = saving || Boolean(busyNotice) || Boolean(user.deleted_at) || waitingForSettlement;
  const limit = adding ? availableBalance ?? 0 : balance;
  const validAmount = Number.isSafeInteger(numericAmount) && numericAmount > 0 && numericAmount <= limit;
  const title = managing ? 'Đơn giá và số dư' : removing ? 'Xóa tài khoản' : 'Lịch sử mua';

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await getUserOrders(initialUser.id, controller.signal);
        if (controller.signal.aborted) return;
        setUser(data.user);
        setTransactions(data.transactions);
        setPending(data.pending ?? []);
        setHistoryStatus({ pendingCount: data.pendingCount, error: data.error });
        setLoadError('');
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 3000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [initialUser.id, reload]);

  async function releaseOrder(order) {
    const key = order.idempotencyKey.replaceAll('-', '');
    const confirmed = window.confirm(
      `ShipXu đã xác nhận không nhận giao dịch ${key} và không trừ tiền?\n\n` +
      `Xác nhận để trả ${formatMoney(order.total)} về số dư khả dụng của ${user.username}.`
    );
    if (!confirmed) return;
    setSaving(true);
    setError('');
    try {
      const { user: updated } = await releaseUnreceivedOrder(user.id, order.idempotencyKey);
      const message = `Đã giải phóng ${formatMoney(order.total)} cho ${user.username}.`;
      setUser(updated);
      setPending((current) => current.filter((item) => item.idempotencyKey !== order.idempotencyKey));
      setNotice(message);
      onChanged(message, updated);
    } catch (error) {
      setError(error.message);
    } finally {
      setSaving(false);
      setReload((value) => value + 1);
    }
  }

  function chooseAction(next) {
    if (next === action) return;
    setAction(next);
    setAmount('');
    setError('');
    setNotice('');
    adjustmentRef.current = null;
    requestAnimationFrame(() => {
      if (next === 'PRICES') priceButtonRef.current?.focus();
      else amountRef.current?.focus();
    });
  }

  async function submit(event) {
    event.preventDefault();
    if (blocked || (!removing && !validAmount)) return;
    setSaving(true);
    setError('');
    try {
      let updated;
      if (removing) {
        updated = await deleteUser(user.id);
      } else {
        if (!adjustmentRef.current) adjustmentRef.current = { type: action, amount: numericAmount, operationKey: crypto.randomUUID() };
        updated = await adjustUserBalance(user.id, adjustmentRef.current);
      }
      setUser(updated);
      const message = removing ? `Đã xóa tài khoản ${user.username} và thu hồi số dư còn lại.`
        : `Đã ${adding ? 'cộng' : 'trừ'} ${formatMoney(numericAmount)} cho ${user.username}.`;
      setAmount('');
      adjustmentRef.current = null;
      setNotice(message);
      onChanged(message, updated);
      if (removing) onClose();
    } catch (error) {
      setError(error.message);
      onChanged();
    } finally {
      setSaving(false);
      setReload((value) => value + 1);
    }
  }

  const dialogClass = managing ? 'pricing-dialog' : removing ? 'collaborator-dialog' : 'purchase-history-dialog';
  return <Modal title={title} wide={!removing} className={dialogClass}
    returnFocusRef={returnFocusRef} onClose={() => { if (!saving) onClose(); }}>
    <div className={managing ? 'collaborator-management-header' : 'collaborator-detail'}>
      <CollaboratorIdentity user={user} />
      {managing && <div className="detail-wallet">
        <div><small>Số dư khả dụng</small><strong className="numeric positive">{formatMoney(balance)}</strong></div>
        <div><small>Đang tạm giữ</small><strong className="numeric">{formatMoney(user.held_vnd)}</strong></div>
      </div>}
      {busyNotice && <p className="notice warning" role="status"><Icon name="alert" size={18} />{busyNotice}</p>}
      {user.deleted_at && <p className="muted small">Tài khoản đã xóa. Lịch sử mua được lưu để đối soát.</p>}
      {loadError && <p className="notice error" role="alert">{loadError}</p>}
      {notice && <p className="notice success" role="status"><Icon name="check" size={18} />{notice}</p>}
      {managing && !user.deleted_at && <div className="detail-actions management-actions" role="group" aria-label="Quản lý đơn giá và số dư">
        <button ref={priceButtonRef} type="button" className="management-action" aria-pressed={action === 'PRICES'} disabled={saving} onClick={() => chooseAction('PRICES')} data-initial-focus><Icon name="tag" size={19} /> Đơn giá</button>
        <button type="button" className="management-action" aria-pressed={action === 'ALLOCATION'} disabled={saving} onClick={() => chooseAction('ALLOCATION')}><Icon name="plus" size={19} /> Cộng tiền</button>
        <button type="button" className="management-action" aria-pressed={action === 'DEDUCTION'} disabled={saving} onClick={() => chooseAction('DEDUCTION')}><Icon name="minus" size={19} /> Trừ tiền</button>
      </div>}
      {view === 'history' && <section className="detail-history" aria-label={`Lịch sử mua của ${user.username}`}>
        {pending.length > 0 && <section className="detail-history" aria-label="Đơn chờ đối soát">
          <h3>Đơn chờ đối soát</h3>
          {pending.map((order) => <div key={order.idempotencyKey}>
            <p>{new Date(order.date).toLocaleString('vi-VN')} · {order.server} · {formatMoney(order.total)}</p>
            <p>Mã gửi ShipXu <code>{order.idempotencyKey.replaceAll('-', '')}</code></p>
            <button type="button" className="secondary" disabled={saving || user.payment_state === 'active'}
              onClick={() => releaseOrder(order)}>Xác nhận ShipXu chưa nhận đơn và trả tiền</button>
          </div>)}
        </section>}
        {error && <p className="notice error" role="alert">{error}</p>}
        {transactions ? <TransactionHistory transactions={transactions} embedded showDelivery syncPending={historyStatus.pendingCount} syncError={historyStatus.error} /> : !loadError && <p className="muted" role="status">Đang tải lịch sử mua…</p>}
      </section>}
      {removing && !user.deleted_at && <form className="account-form collaborator-delete-form" onSubmit={submit}>
        <p className="muted">Tài khoản sẽ bị ngừng truy cập. Lịch sử mua được lưu để đối soát.</p>
        {waitingForSettlement && <p className="notice warning" role="status">CTV còn đơn đang xử lý hoặc chờ hoàn tiền. Có thể xóa sau khi đơn đã được đối soát.</p>}
        <dl className="delete-balance"><dt>Số dư thu hồi về Admin</dt><dd className="numeric">{formatMoney(user.balance_vnd)}</dd></dl>
        {error && <p className="notice error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="secondary" disabled={saving} onClick={onClose} data-initial-focus>Hủy</button>
          <button className="danger-button" disabled={blocked}><Icon name="trash" size={18} />{saving ? 'Đang xóa…' : 'Xác nhận xóa'}</button>
        </div>
      </form>}
    </div>
    {managing && !user.deleted_at && <>
      <EditCollaboratorPrices user={user} busy={Boolean(busyNotice)} saving={saving} setSaving={setSaving} hidden={action !== 'PRICES'}
        onSaved={(updated) => {
          setUser(updated);
          const message = `Đã cập nhật giá bán cho ${user.username}.`;
          setNotice(message);
          onChanged(message, updated);
          setReload((value) => value + 1);
        }} onCancel={onClose} onError={() => setReload((value) => value + 1)} onDraftChange={() => setNotice('')} />
      {action !== 'PRICES' && <form className="account-form balance-editor" onSubmit={submit}>
        <div className="balance-editor-body">
          <label>{adding ? 'Số tiền cộng (VNĐ)' : 'Số tiền trừ (VNĐ)'}
            <input ref={amountRef} type="number" min="1" max={limit} step="1" required value={amount} disabled={blocked}
              placeholder="Nhập số tiền" onChange={(event) => { setAmount(event.target.value); adjustmentRef.current = null; setError(''); setNotice(''); }} />
          </label>
          <dl className="allocation-preview" aria-live="polite">
            <div><dt>{adding ? 'Admin có thể phân bổ' : 'CTV khả dụng'}</dt><dd>{formatMoney(limit)}</dd></div>
            <div><dt>CTV sau giao dịch</dt><dd>{validAmount ? formatMoney(balance + (adding ? numericAmount : -numericAmount)) : '—'}</dd></div>
            <div><dt>Admin sau giao dịch (dự kiến)</dt><dd>{availableBalance !== null && validAmount ? formatMoney(availableBalance + (adding ? -numericAmount : numericAmount)) : '—'}</dd></div>
          </dl>
          {amount !== '' && !validAmount && <p className="notice warning" role="status">Nhập số tiền nguyên lớn hơn 0 và trong số dư khả dụng.</p>}
          {error && <p className="notice error" role="alert">{error}</p>}
        </div>
        <div className="price-editor-footer"><div className="form-actions">
          <button type="button" className="secondary" disabled={saving} onClick={() => chooseAction('PRICES')}>Hủy</button>
          <button className="primary" disabled={blocked || !validAmount}>{saving ? 'Đang xử lý…' : adding ? 'Xác nhận cộng tiền' : 'Xác nhận trừ tiền'}</button>
        </div></div>
      </form>}
    </>}
  </Modal>;
}

function CreateCollaborator({ onClose, onCreated, availableBalance, onBalanceChanged }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [initialBalance, setInitialBalance] = useState('0');
  const editor = usePriceEditor();
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (saving || !editor.validPrices) return;
    setSaving(true);
    setError('');
    try {
      const account = await createUser({ username: username.trim(), password, initialBalance: Number(initialBalance),
        prices: editor.payload() });
      onCreated(account);
    } catch (error) {
      setError(error.message);
      onBalanceChanged();
    } finally {
      setSaving(false);
    }
  }

  const allocation = Number(initialBalance);
  const validAllocation = Number.isSafeInteger(allocation) && allocation >= 0 &&
    allocation <= (availableBalance ?? 0);

  return (
    <Modal title="Tạo tài khoản cộng tác viên" wide onClose={() => { if (!saving) onClose(); }}>
      <form className="account-form collaborator-form" onSubmit={submit}>
        <div className="collaborator-form-columns">
          <section className="collaborator-form-section">
            <h3>Thông tin tài khoản</h3>
            <label>Tên đăng nhập
              <input required autoComplete="off" pattern="[a-zA-Z0-9_.\-]{3,64}" value={username}
                onChange={(event) => setUsername(event.target.value)} disabled={saving} placeholder="Tên đăng nhập" data-initial-focus />
              <small>3–64 ký tự, gồm chữ, số, dấu chấm, gạch dưới, gạch ngang.</small>
            </label>
            <label>Mật khẩu
              <input required type="password" autoComplete="new-password" minLength={8} maxLength={256} value={password}
                onChange={(event) => setPassword(event.target.value)} disabled={saving} placeholder="Tối thiểu 8 ký tự" />
            </label>
            <h3 className="funding-heading">Phân bổ số dư</h3>
            <label>Số dư ban đầu (VNĐ)
              <input type="number" min="0" max={availableBalance ?? 0} step="1" required value={initialBalance}
                onChange={(event) => setInitialBalance(event.target.value)} disabled={saving} />
            </label>
            <dl className="allocation-preview" aria-live="polite">
              <div><dt>Admin khả dụng</dt><dd>{availableBalance === null ? '—' : formatMoney(availableBalance)}</dd></div>
              <div><dt>Phân bổ cho CTV</dt><dd>{validAllocation ? formatMoney(allocation) : '—'}</dd></div>
              <div><dt>Admin còn lại</dt><dd className="positive">{availableBalance !== null && validAllocation ? formatMoney(availableBalance - allocation) : '—'}</dd></div>
            </dl>
            {availableBalance === null && <p className="small muted">Chưa tải được số dư Admin. Có thể tạo tài khoản với số dư 0đ.</p>}
            {!validAllocation && <p className="notice warning" role="status">Số tiền phân bổ phải nằm trong số dư Admin khả dụng.</p>}
          </section>
          <section className="collaborator-form-section collaborator-prices">
            <div>
              <h3>Giá bán theo máy chủ</h3>
              <p className="muted small">Thiết lập giá bán hiện tại để lưu chênh lệch mỗi đơn vị. Các gói hiển thị được xác nhận khi tạo tài khoản.</p>
            </div>
            <PriceRows editor={editor} disabled={saving} />
          </section>
        </div>
        {error && <div role="alert" className="notice error"><div>{error}<button type="button" className="text-button" disabled={saving} onClick={() => { setError(''); editor.reload(); }}>Tải lại danh mục và báo giá</button></div></div>}
        <div className="form-actions collaborator-form-actions">
          <button type="button" className="secondary" onClick={onClose} disabled={saving}>Hủy</button>
          <button className="primary" disabled={saving || !validAllocation || !editor.validPrices}>{saving ? 'Đang tạo…' : 'Tạo tài khoản'}</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Collaborators({ availableBalance, onBalanceChanged }) {
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [search, setSearch] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);
  const [selected, setSelected] = useState(null);
  const accountFilterRef = useRef(null);
  const [catalogServers, setCatalogServers] = useState(null);
  const activeUsers = users?.filter((user) => !user.deleted_at);
  const visibleUsers = users?.filter((user) => Boolean(user.deleted_at) === showDeleted);
  const filtered = visibleUsers?.filter((user) => user.username.toLocaleLowerCase('vi').includes(search.trim().toLocaleLowerCase('vi')));

  function openDetail(user, view) {
    setSelected({ user, view });
    onBalanceChanged();
  }

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const data = await getUsers(controller.signal);
        if (!controller.signal.aborted) { setUsers(data); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 3000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [reload]);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function load() {
      try {
        const catalog = await getCatalog({ signal: controller.signal });
        if (!controller.signal.aborted) setCatalogServers(activeServers(catalog));
      } catch {
        if (!controller.signal.aborted) setCatalogServers(null);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(load, 30000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [reload]);

  return (
    <div className="screen">
      <header className="page-heading">
        <div><h1>Cộng tác viên</h1><p>Quản lý tài khoản, số dư và giá bán riêng.</p></div>
        <button className="primary" onClick={() => setCreating(true)}><Icon name="plus" /> Tạo tài khoản</button>
      </header>
      {notice && <p className="notice success" role="status"><Icon name="check" size={18} />{notice}</p>}
      {error && <div className="notice error" role="alert">{error}<button className="text-button" onClick={() => { setError(''); setReload((value) => value + 1); }}>Thử lại</button></div>}
      <section className="panel metrics collaborator-metrics" aria-label="Tổng quan cộng tác viên">
        <article className="metric"><span>Tổng cộng tác viên</span><strong>{activeUsers?.length ?? '—'}</strong><small>{activeUsers ? `${activeUsers.filter((user) => user.status === 'ACTIVE').length} đang hoạt động` : 'Đang tải tài khoản'}</small></article>
        <article className="metric"><span>Tổng số dư CTV</span><strong>{activeUsers ? formatMoney(activeUsers.reduce((sum, user) => sum + user.balance_vnd, 0)) : '—'}</strong><small>Bao gồm tiền CTV đang tạm giữ</small></article>
        <article className="metric"><span>Admin có thể phân bổ</span><strong className="positive">{availableBalance === null ? '—' : formatMoney(availableBalance)}</strong><small>Số dư khả dụng hiện tại</small></article>
      </section>
      <section className="panel data-panel" aria-busy={!users && !error}>
        <div className="section-heading">
          <div className="list-heading"><h2>Danh sách cộng tác viên</h2><small>{filtered ? `${filtered.length} tài khoản` : 'Đang tải…'}</small></div>
          <div className="filters"><select ref={accountFilterRef} aria-label="Lọc tài khoản" value={showDeleted ? 'deleted' : 'current'} onChange={(event) => setShowDeleted(event.target.value === 'deleted')}>
            <option value="current">Tài khoản hiện tại</option><option value="deleted">Đã xóa</option>
          </select><label className="search-field">
            <Icon name="search" size={18} />
            <input type="search" aria-label="Tìm cộng tác viên" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm tên đăng nhập..." />
          </label></div>
        </div>
        {!users && !error && <p role="status" className="list-loading muted">Đang tải tài khoản…</p>}
        {visibleUsers?.length === 0 && <div className="empty-state"><span className="empty-icon"><Icon name="user" size={28} /></span><strong>{showDeleted ? 'Chưa có tài khoản đã xóa' : 'Chưa có cộng tác viên'}</strong>{!showDeleted && <><p>Tạo tài khoản và thiết lập giá bán cho cộng tác viên đầu tiên.</p><button className="secondary" onClick={() => setCreating(true)}>Tạo tài khoản</button></>}</div>}
        {!!visibleUsers?.length && filtered.length === 0 && <div className="empty-state"><strong>Không tìm thấy cộng tác viên</strong><p>Thử tên đăng nhập khác.</p><button className="secondary" onClick={() => setSearch('')}>Xóa tìm kiếm</button></div>}
        {!!filtered?.length && <div className="table-scroll accounts-table collaborators-table">
          <table aria-label="Danh sách cộng tác viên">
            <thead><tr><th scope="col">Tên đăng nhập</th><th scope="col">Chênh lệch giá đã lưu</th><th scope="col">Số dư khả dụng</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
            <tbody>
              {filtered.map((user) => (
                <tr key={user.id} className="collaborator-row" onClick={(event) => { event.currentTarget.querySelector('.collaborator-row-button')?.focus(); openDetail(user, 'history'); }}>
                  <td><button type="button" className="account-name collaborator-row-button" onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); openDetail(user, 'history'); }} aria-label={`Xem lịch sử mua của ${user.username}`}><span className="avatar"><Icon name="user" size={18} /></span><span><strong>{user.username}</strong><small className="muted collaborator-date">{new Date(user.created_at?.replace(' ', 'T') + 'Z').toLocaleDateString('vi-VN')}</small></span></button></td>
                  <td data-label="Chênh lệch giá"><dl className="saved-prices">{Object.entries(user.pricing ?? {}).map(([id, rule]) => <div key={id}><dt>{catalogServers?.find((server) => String(server.id) === id)?.name ?? `Server ${id}`}</dt><dd className="numeric">{rule.markup_per_unit == null ? `${formatMoney(rule.reference_price_per_unit)} · Cần xác nhận` : `+${formatMoney(rule.markup_per_unit)}/đơn vị`}</dd></div>)}</dl>
                    {!user.deleted_at && catalogServers && catalogServers.some((server) => server.active && pendingPackages(user.pricing, server).length > 0) && <small className="pill pending">{catalogServers.reduce((sum, server) => sum + (server.active ? pendingPackages(user.pricing, server).length : 0), 0)} gói chưa cấu hình</small>}
                  </td>
                  <td data-label="Số dư khả dụng" className="numeric"><strong>{formatMoney(user.balance_vnd - user.held_vnd)}</strong>{user.held_vnd > 0 && <small>Đang giữ {formatMoney(user.held_vnd)}</small>}</td>
                  <td data-label="Trạng thái"><CollaboratorStatus user={user} /></td>
                  <td className="collaborator-action-cell">
                    <div className="row-actions collaborator-row-actions" role="group" aria-label={`Thao tác với ${user.username}`}>
                      {!user.deleted_at && <button type="button" className="icon-button collaborator-action" title="Đơn giá và số dư" aria-label={`Đơn giá và số dư của ${user.username}`}
                        onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); openDetail(user, 'manage'); }}>
                        <Icon name="tag" size={20} /><span>Giá & ví</span>
                      </button>}
                      <button type="button" className="icon-button collaborator-action" title="Lịch sử mua" aria-label={`Lịch sử mua của ${user.username}`}
                        onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); openDetail(user, 'history'); }}>
                        <Icon name="history" size={20} /><span>Lịch sử</span>
                      </button>
                      {!user.deleted_at && <button type="button" className="icon-button delete-button collaborator-action" title="Xóa tài khoản" aria-label={`Xóa tài khoản ${user.username}`}
                        onClick={(event) => { event.stopPropagation(); event.currentTarget.focus(); openDetail(user, 'delete'); }}>
                        <Icon name="trash" size={20} /><span>Xóa</span>
                      </button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        {users && <div className="table-footer" aria-live="polite">Hiển thị {filtered.length} / {visibleUsers.length} tài khoản</div>}
      </section>
      {creating && <CreateCollaborator availableBalance={availableBalance} onBalanceChanged={onBalanceChanged} onClose={() => setCreating(false)} onCreated={(user) => { setCreating(false); setNotice(`Đã tạo tài khoản ${user.username}.`); onBalanceChanged(); setReload((value) => value + 1); }} />}
      {selected && <CollaboratorDetail initialUser={selected.user} view={selected.view} returnFocusRef={accountFilterRef}
        availableBalance={availableBalance} onClose={() => setSelected(null)} onChanged={(message, updated) => {
        if (message) setNotice(message);
        if (updated) setUsers((current) => current?.map((user) => user.id === updated.id ? updated : user));
        onBalanceChanged();
        setReload((value) => value + 1);
      }} />}
    </div>
  );
}
