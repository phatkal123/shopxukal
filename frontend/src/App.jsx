import { useCallback, useEffect, useRef, useState } from 'react';
import Sidebar from './components/Sidebar.jsx';
import Icon from './components/Icon.jsx';
import CreateOrder from './pages/CreateOrder.jsx';
import TransactionHistory from './pages/TransactionHistory.jsx';
import AdminTransactionHistory from './pages/AdminTransactionHistory.jsx';
import Login from './pages/Login.jsx';
import Collaborators from './pages/Collaborators.jsx';
import { formatMoney } from './lib/shop.js';
import { cancelOrder, getWallet, payOrder, retryOrder } from './service/order.js';
import { releaseUnreceivedOrder } from './service/users.js';
import { getSession, logout } from './service/auth.js';

function readPendingPayment(storageKey) {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
    return typeof saved?.key === 'string' && saved.payment ? saved : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [user, setUser] = useState(undefined);
  const [sessionError, setSessionError] = useState('');
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getSession({ signal: controller.signal }).then((session) => {
      if (!controller.signal.aborted) setUser(session);
    }).catch((error) => {
      if (!controller.signal.aborted) {
        setSessionError(error.message);
        setUser(null);
      }
    });
    const expireSession = () => {
      setSessionError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
      setUser(null);
    };
    window.addEventListener('shopxukal:session-expired', expireSession);
    return () => {
      controller.abort();
      window.removeEventListener('shopxukal:session-expired', expireSession);
    };
  }, []);

  useEffect(() => {
    if (user === null && window.location.pathname === '/') window.history.replaceState(null, '', '/login');
    if (user && window.location.pathname === '/login') window.history.replaceState(null, '', '/');
  }, [user]);

  async function signOut() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await logout();
      setSessionError('');
      setUser(null);
    } catch (error) {
      setSessionError(error.message);
    } finally {
      setLoggingOut(false);
    }
  }

  if (user === undefined) return <main className="login-screen">
    <div className="session-loading" role="status">
      <img src={import.meta.env.BASE_URL + 'kal-logo.svg'} alt="KAL" width="48" height="48" />
      <p>Đang kiểm tra phiên đăng nhập…</p>
    </div>
  </main>;
  if (!user) return <Login sessionError={sessionError} onLogin={(account) => {
    setSessionError('');
    setUser(account);
  }} />;

  return <Workspace key={user.id} user={user} onLogout={signOut} loggingOut={loggingOut} sessionError={sessionError} />;
}

function Workspace({ user, onLogout, loggingOut, sessionError }) {
  const isAdmin = user.role === 'ADMIN';
  const pendingPaymentStorageKey = isAdmin ? 'shopxukal.pendingPayment' : `shopxukal.pendingPayment.${user.id}`;
  const [activeTab, setActiveTab] = useState('create');
  const workspaceRef = useRef(null);
  const [expanded, setExpanded] = useState(() => window.innerWidth > 1080);
  const [wallet, setWallet] = useState({
    balance: null,
    accountBalance: null,
    heldBalance: 0,
    profileFetchedAt: 0,
    revision: -1,
    transactions: [],
  });
  const [walletError, setWalletError] = useState('');
  const [refreshingWallet, setRefreshingWallet] = useState(false);
  const [pendingPayment, setPendingPayment] = useState(() => readPendingPayment(pendingPaymentStorageKey));
  const pendingPaymentRef = useRef(pendingPayment);
  const payingRef = useRef(false);
  const [paying, setPaying] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState(null);
  const pendingOrders = wallet.transactions.filter((order) => order.retryable);
  const localOnly = pendingPayment && !pendingOrders.some((order) => order.idempotencyKey === pendingPayment.key);
  const paymentPending = Boolean(pendingPayment || pendingOrders.length || paying);

  const applyWallet = useCallback((next) => {
    if (!next || !Number.isSafeInteger(next.revision)) return;
    setWallet((previous) => (
      next.revision > previous.revision ||
      (next.revision === previous.revision && next.profileFetchedAt >= previous.profileFetchedAt)
    ) ? next : previous);
    setWalletError(next.profileError || '');
  }, []);

  const refreshWallet = useCallback(async (signal) => {
    try {
      const next = await getWallet({ signal, pendingKey: pendingPaymentRef.current?.key });
      if (!signal?.aborted) applyWallet(next);
    } catch (error) {
      if (!signal?.aborted) setWalletError(error.message);
    }
  }, [applyWallet]);

  useEffect(() => {
    const controller = new AbortController();
    refreshWallet(controller.signal);
    const sync = (event) => {
      if (event.key === pendingPaymentStorageKey) {
        const next = readPendingPayment(pendingPaymentStorageKey);
        pendingPaymentRef.current = next;
        setPendingPayment(next);
        refreshWallet(controller.signal);
      }
    };
    const refreshOnFocus = () => {
      if (!payingRef.current) refreshWallet(controller.signal);
    };
    window.addEventListener('storage', sync);
    window.addEventListener('focus', refreshOnFocus);
    const walletTimer = setInterval(refreshOnFocus, isAdmin ? 15000 : 5000);
    return () => {
      controller.abort();
      clearInterval(walletTimer);
      window.removeEventListener('storage', sync);
      window.removeEventListener('focus', refreshOnFocus);
    };
  }, [refreshWallet, pendingPaymentStorageKey, isAdmin]);

  useEffect(() => {
    window.scrollTo(0, 0);
    workspaceRef.current?.scrollTo(0, 0);
  }, [activeTab]);

  const savePendingPayment = useCallback((intent) => {
    if (intent) {
      localStorage.setItem(pendingPaymentStorageKey, JSON.stringify(intent));
    } else {
      const saved = readPendingPayment(pendingPaymentStorageKey);
      if (saved && saved.key !== pendingPaymentRef.current?.key) {
        pendingPaymentRef.current = saved;
        setPendingPayment(saved);
        return;
      }
      localStorage.removeItem(pendingPaymentStorageKey);
    }
    pendingPaymentRef.current = intent;
    setPendingPayment(intent);
  }, [pendingPaymentStorageKey]);

  useEffect(() => {
    const payment = wallet.payment;
    if (paying || !payment || payment.key !== pendingPaymentRef.current?.key ||
        !['paid', 'failed'].includes(payment.state)) return;
    savePendingPayment(null);
    setPaymentMessage(payment.state === 'failed'
      ? { text: payment.error || 'Giao dịch đã kết thúc. Khoản tạm giữ đã được giải phóng.', type: 'error' }
      : { text: 'Đã nhận kết quả từ ShipXu. Xem trạng thái đơn trong lịch sử giao dịch.', type: 'success' });
  }, [wallet.payment, paying, savePendingPayment]);

  async function processPayment(key, payment) {
    if (payingRef.current) return;
    payingRef.current = true;
    setPaying(true);
    setPaymentMessage(null);

    try {
      const result = payment ? await payOrder(key, payment) : await retryOrder(key);
      applyWallet(result.wallet);

      if (result.outcome === 'paid' || result.outcome === 'rejected') {
        if (pendingPaymentRef.current?.key === key) savePendingPayment(null);
      }

      if (result.outcome === 'paid') {
        const message = result.order?.paymentState === 'held' ? 'Đơn đã vào hàng chờ. Số tiền đang được giữ cho đơn hàng.'
          : result.order?.paymentState === 'released' ? 'Đơn đã kết thúc. Đang cập nhật tiền hoàn vào ví.' : 'Thanh toán thành công. Đã lưu đơn hàng.';
        setPaymentMessage({ text: message, type: 'success' });
        setActiveTab('history');
      } else {
        setPaymentMessage({ text: result.error || 'Giao dịch đang chờ xác nhận.', type: result.outcome === 'rejected' ? 'error' : 'warning' });
        if (result.outcome === 'pending') setActiveTab('history');
      }
    } catch {
      setPaymentMessage({ text: 'Chưa xác định kết quả thanh toán. Vui lòng thử lại giao dịch đang chờ.', type: 'warning' });
      await refreshWallet();
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  }

  async function createOrder(payment) {
    if (pendingOrders.length || payingRef.current || pendingPaymentRef.current || wallet.balance === null || walletError || payment.total_vnd > wallet.balance) return;
    const saved = readPendingPayment(pendingPaymentStorageKey);
    if (saved) {
      pendingPaymentRef.current = saved;
      setPendingPayment(saved);
      return;
    }

    const intent = { key: crypto.randomUUID(), payment };
    try {
      savePendingPayment(intent);
    } catch {
      setPaymentMessage({ text: 'Không thể lưu khóa thanh toán trên trình duyệt. Vui lòng thử lại.', type: 'error' });
      return;
    }
    await processPayment(intent.key, intent.payment);
  }

  function retryPayment(key) {
    const pending = pendingPaymentRef.current;
    const savedOnBackend = wallet.transactions.some((order) => order.idempotencyKey === key);
    return processPayment(key, pending?.key === key && !savedOnBackend ? pending.payment : undefined);
  }

  async function releaseAdminOrder(order) {
    const requestKey = order.idempotencyKey.replaceAll('-', '');
    if (payingRef.current || !window.confirm(
      `ShipXu đã xác nhận không nhận giao dịch ${requestKey} và không trừ tiền?\n\n` +
      `Xác nhận để giải phóng khoản giữ ${formatMoney(order.total)} của Admin.`
    )) return;
    payingRef.current = true;
    setPaying(true);
    try {
      const { wallet: next } = await releaseUnreceivedOrder(user.id, order.idempotencyKey);
      applyWallet(next);
      if (pendingPaymentRef.current?.key === order.idempotencyKey) savePendingPayment(null);
      setPaymentMessage({ text: `Đã giải phóng khoản giữ ${formatMoney(order.total)}.`, type: 'success' });
    } catch (error) {
      setPaymentMessage({ text: error.message, type: 'error' });
      await refreshWallet();
    } finally {
      payingRef.current = false;
      setPaying(false);
    }
  }

  async function cancelQueuedOrder(code) {
    try {
      const result = await cancelOrder(code);
      applyWallet(result.wallet);
      setPaymentMessage({ text: result.confirmed ? 'Đơn đã được hủy hoặc kết thúc. Số dư được cập nhật theo kết quả ShipXu.' : 'Đã gửi yêu cầu hủy. Đang chờ ShipXu xác nhận.', type: result.confirmed ? 'success' : 'warning' });
    } catch (error) {
      setPaymentMessage({ text: error.message, type: 'error' });
      await refreshWallet();
    }
  }

  return (
    <div className={expanded ? 'admin-layout rail-expanded' : 'admin-layout'}>
      <a className="skip-link" href="#main-content">Bỏ qua điều hướng</a>
      <Sidebar
        user={user}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        expanded={expanded}
        onToggle={() => setExpanded(!expanded)}
        onLogout={onLogout}
        loggingOut={loggingOut}
      />
      <main ref={workspaceRef} className="workspace" id="main-content" tabIndex={-1}>
        <header className={`topbar${isAdmin ? ' admin-topbar' : ' collaborator-topbar'}`}>
          <div className="account-context" aria-label="Tài khoản đăng nhập">
            <span className="avatar"><Icon name="user" size={18} /></span>
            <div className="topbar-account">
              <strong>{user.username}</strong>
              <small>{isAdmin ? 'Quản trị viên' : 'Cộng tác viên'}</small>
            </div>
          </div>
          <div className="topbar-actions">
            <div className={isAdmin ? 'admin-wallets' : undefined} aria-label={isAdmin ? 'Số dư quản trị' : undefined}>
              <div className="wallet-chip parent-wallet">
                <span className="wallet-icon"><Icon name="wallet" size={19} /></span>
                <div>
                  <small>{isAdmin ? 'Tổng số dư ShipXu' : 'Số dư khả dụng của bạn'}</small>
                  <strong>{(isAdmin ? wallet.accountBalance : wallet.balance) === null || walletError ? '—' : formatMoney(isAdmin ? wallet.accountBalance : wallet.balance)}</strong>
                </div>
              </div>
              {isAdmin && <div className="wallet-chip admin-available-wallet" title="Số tiền Admin có thể dùng để tạo đơn và phân bổ cho cộng tác viên">
                <span className="wallet-icon"><Icon name="wallet" size={19} /></span>
                <div>
                  <small>Admin có thể sử dụng</small>
                  <strong>{wallet.balance === null || walletError ? '—' : formatMoney(wallet.balance)}</strong>
                </div>
              </div>}
            </div>
            <button className="icon-button wallet-refresh-button" type="button" aria-label="Làm mới số dư" title="Làm mới số dư" disabled={refreshingWallet || paying} onClick={async () => {
              setRefreshingWallet(true);
              try { await refreshWallet(); } finally { setRefreshingWallet(false); }
            }}><Icon name="refresh" size={19} className={refreshingWallet ? 'refreshing-icon' : ''} /></button>
          </div>
        </header>
        {sessionError && <p className="notice error" role="alert">{sessionError}</p>}
        {walletError && (
          <div className="notice error" role="alert">
            <span>{walletError}</span>
            <button className="text-button" onClick={() => refreshWallet()}>Thử lại</button>
          </div>
        )}
        {paymentMessage && (
          <p className={`notice ${paymentMessage.type}`} role={paymentMessage.type === 'error' ? 'alert' : 'status'}>
            <Icon name={paymentMessage.type === 'success' ? 'check' : 'alert'} size={18} />
            {paymentMessage.text}
          </p>
        )}
        {pendingOrders.map((order) => (
          <div key={order.idempotencyKey} className="notice warning" role="status">
            <div>
              <strong>Giao dịch chưa được xác nhận</strong>
              <p>{formatMoney(order.total)} · {order.server}</p>
              {isAdmin && <p>Mã gửi ShipXu <code style={{ overflowWrap: 'anywhere' }}>{order.idempotencyKey.replaceAll('-', '')}</code></p>}
              <div>
                <button className="text-button" disabled={paying} onClick={() => retryPayment(order.idempotencyKey)}>
                  {paying ? 'Đang xử lý…' : 'Thử lại cùng giao dịch'}
                </button>
              </div>
              {isAdmin && <button className="text-button" disabled={paying} onClick={() => releaseAdminOrder(order)}>
                Xác nhận ShipXu chưa nhận đơn và trả tiền
              </button>}
            </div>
          </div>
        ))}
        {localOnly && (
          <div className="notice warning" role="status">
            <div>
              <strong>Giao dịch trên thiết bị này chưa được xác nhận</strong>
              <p>{formatMoney(pendingPayment.payment.total_vnd)} · {pendingPayment.payment.serverName}</p>
              <button className="text-button" disabled={paying} onClick={() => retryPayment(pendingPayment.key)}>
                {paying ? 'Đang xử lý…' : 'Thử lại cùng giao dịch'}
              </button>
            </div>
          </div>
        )}
        {isAdmin && activeTab === 'history' && (
          <AdminTransactionHistory
            account={user}
            transactions={wallet.transactions}
            revision={wallet.revision}
            onCreate={() => setActiveTab('create')}
            onRetry={retryPayment}
            onCancel={cancelQueuedOrder}
            retrying={paying}
          />
        )}
        {!isAdmin && activeTab === 'history' && (
          <TransactionHistory
            loading={wallet.revision < 0 && !walletError}
            loadError={wallet.revision < 0 ? walletError : ''}
            transactions={wallet.history?.transactions ?? []}
            pendingTransactions={wallet.transactions}
            syncPending={wallet.history?.pendingCount ?? 0}
            syncError={wallet.history?.error ?? ''}
            showDelivery
            onCreate={() => setActiveTab('create')}
            onRetry={retryPayment}
            onCancel={cancelQueuedOrder}
            retrying={paying}
          />
        )}
        {activeTab === 'create' && (
          <CreateOrder
            isCollaborator={!isAdmin}
            priceVersion={wallet.priceVersion}
            balance={wallet.balance ?? 0}
            heldBalance={isAdmin ? wallet.adminHeldBalance ?? 0 : wallet.heldBalance}
            walletReady={wallet.balance !== null && !walletError}
            paymentPending={paymentPending}
            onCreate={createOrder}
          />
        )}
        {isAdmin && activeTab === 'collaborators' && <Collaborators availableBalance={walletError ? null : wallet.balance} onBalanceChanged={refreshWallet} />}
      </main>
    </div>
  );
}
