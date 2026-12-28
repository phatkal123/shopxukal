import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import OrderProgress from '../components/OrderProgress.jsx';
import RoomCode from '../components/RoomCode.jsx';
import { formatMoney } from '../lib/shop.js';
import { getOrderHistory } from '../service/order.js';
import TransactionHistory, { TransactionAccount } from './TransactionHistory.jsx';

const statuses = {
  pending: { label: 'Đang chờ', tone: 'pending' },
  processing: { label: 'Đang xử lý', tone: 'processing' },
  completed: { label: 'Hoàn tất', tone: 'success' },
  failed: { label: 'Thất bại', tone: 'error' },
  refunded: { label: 'Đã hoàn tiền', tone: 'neutral' },
};

const paymentStates = {
  paid: 'Đã thanh toán',
  pending: 'Chờ thanh toán',
  unpaid: 'Chưa thanh toán',
  held: 'Đang giữ tiền',
  failed: 'Thất bại',
  refunded: 'Đã hoàn tiền',
  released: 'Đã trả tiền giữ',
};

export default function AdminTransactionHistory({ account, transactions, revision, onCreate, onRetry, onCancel, retrying }) {
  const [search, setSearch] = useState('');
  const [code, setCode] = useState('');
  const [status, setStatus] = useState('');
  const [limit, setLimit] = useState(10);
  const [cursors, setCursors] = useState([null]);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [shipxuWallet, setShipxuWallet] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const currentQuery = useRef('');
  const before = cursors[cursors.length - 1];
  const loading = !data && !error;
  const unresolved = transactions.filter((item) => item.status === 'Chờ đối soát');

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    const query = JSON.stringify([limit, status, code, before]);
    if (currentQuery.current !== query) {
      currentQuery.current = query;
      setData(null);
      setUpdatedAt(null);
    }
    setError('');
    async function refresh() {
      setRefreshing(true);
      try {
        const history = await getOrderHistory({ limit, status, code, before, signal: controller.signal });
        if (!controller.signal.aborted) {
          setData(history);
          setShipxuWallet(history.wallet);
          setUpdatedAt(new Date());
          setError('');
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (!controller.signal.aborted) {
          setRefreshing(false);
          timer = setTimeout(refresh, 15000);
        }
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [limit, status, code, before, reload, revision]);

  function clearFilters() {
    setSearch('');
    setCode('');
    setStatus('');
    setCursors([null]);
  }

  return (
    <div className="screen">
      <header className="page-heading">
        <div>
          <h1>Lịch sử giao dịch</h1>
          <p>Theo dõi đơn hàng trực tiếp từ Ship Xu.</p>
        </div>
        <div className="header-actions">
          <button className="secondary" disabled={loading || refreshing} onClick={() => setReload((value) => value + 1)}>
            <Icon name="refresh" className={refreshing ? 'refreshing-icon' : ''} /> Làm mới
          </button>
          <button className="primary" onClick={onCreate}>
            <Icon name="plus" /> Tạo đơn mới
          </button>
        </div>
      </header>
      {unresolved.length > 0 && <div className="detail-history">
        <TransactionHistory transactions={unresolved} account={account} onRetry={onRetry} retrying={retrying} embedded title="Đơn chờ đối soát" />
      </div>}
      <div className="panel metrics shipxu-metrics" aria-label="Số dư trực tiếp từ ShipXu">
        <article className="metric">
          <span><Icon name="wallet" /> Số dư ShipXu</span>
          <strong>{shipxuWallet ? formatMoney(shipxuWallet.balance) : '—'}</strong>
          <small>Tổng tiền trong ví web mẹ</small>
        </article>
        <article className="metric">
          <span><Icon name="wallet" /> Đang giữ tại ShipXu</span>
          <strong>{shipxuWallet ? formatMoney(shipxuWallet.held_balance) : '—'}</strong>
          <small>Tiền đang được tạm giữ</small>
        </article>
        <article className="metric">
          <span><Icon name="wallet" /> Khả dụng tại ShipXu</span>
          <strong className="accent">{shipxuWallet ? formatMoney(shipxuWallet.available_balance) : '—'}</strong>
          <small>Có thể dùng để đặt đơn trên ShipXu</small>
        </article>
      </div>
      {error && shipxuWallet && <p className="notice warning" role="status">Số dư ShipXu đang hiển thị theo lần cập nhật gần nhất.</p>}
      <section className="panel data-panel" aria-busy={loading}>
        <div className="section-heading">
          <div className="list-heading">
            <h2>Đơn hàng ShipXu</h2>
            <small>{updatedAt ? `Cập nhật lúc ${updatedAt.toLocaleTimeString('vi-VN')}` : 'Tự động cập nhật mỗi 15 giây'}</small>
          </div>
          <form className="filters" onSubmit={(event) => {
            event.preventDefault();
            setCode(search.trim());
            setCursors([null]);
          }}>
            <div className="search-group">
              <label className="search-field">
                <Icon name="search" size={18} />
                <input type="search" aria-label="Tìm theo tiền tố mã đơn" placeholder="Nhập đầu mã đơn..." value={search} onChange={(event) => setSearch(event.target.value)} />
              </label>
              <button type="submit" className="secondary">Tìm</button>
            </div>
            <select aria-label="Lọc trạng thái" value={status} onChange={(event) => {
              setStatus(event.target.value);
              setCursors([null]);
            }}>
              <option value="">Tất cả trạng thái</option>
              {Object.entries(statuses).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <select aria-label="Số đơn trên mỗi trang" value={limit} onChange={(event) => {
              setLimit(Number(event.target.value));
              setCursors([null]);
            }}>
              {[5, 10, 50, 100].map((value) => <option key={value} value={value}>{value} đơn/trang</option>)}
            </select>
            {(code || status || search) && <button type="button" className="text-button" onClick={clearFilters}>Xóa lọc</button>}
          </form>
        </div>
        {loading && <div className="empty-state" role="status"><Icon name="refresh" className="refreshing-icon" size={24} />Đang tải lịch sử đơn hàng…</div>}
        {error && data && <p className="notice warning" role="status">Chưa thể cập nhật tiến độ. {error}</p>}
        {error && !data && <div className="empty-state" role="alert">
          <Icon name="alert" size={28} />
          <strong>Không thể tải lịch sử</strong>
          <p>{error}</p>
          <button className="secondary" onClick={() => setReload((value) => value + 1)}>Thử lại</button>
        </div>}
        {data?.orders.length > 0 && <div className="table-scroll history-table refund-history admin-history">
          <table aria-label="Danh sách đơn hàng ShipXu" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Mã đơn / Thời gian</th>
                <th scope="col" role="columnheader">Tài khoản</th>
                <th scope="col" role="columnheader">Máy chủ</th>
                <th scope="col" role="columnheader">Trạng thái thanh toán</th>
                <th className="numeric" scope="col" role="columnheader">Số tiền</th>
                <th className="numeric" scope="col" role="columnheader">Hoàn tiền</th>
                <th scope="col" role="columnheader">Tiến độ / Trạng thái</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {data.orders.map((order) => (
                <tr key={order.id} role="row">
                  <td className="transaction-key" role="cell">
                    <strong className="accent">#{order.order_code}</strong>
                    <small>{new Date(order.created_at.replace(' ', 'T')).toLocaleString('vi-VN')}</small>
                    {order.room_id != null && order.room_id !== '' && <RoomCode key={order.room_id} code={order.room_id} />}
                  </td>
                  <TransactionAccount account={order.account} />
                  <td data-label="Máy chủ" role="cell">{order.server_name}</td>
                  <td data-label="Thanh toán" role="cell"><span className={order.payment_state === 'paid' ? 'payment-paid' : undefined}>{order.payment_state === 'paid' && <Icon name="check" size={15} />}{paymentStates[order.payment_state] ?? order.payment_state}</span></td>
                  <td className="numeric" data-label="Số tiền" role="cell">{formatMoney(order.total_vnd)}</td>
                  <td className="numeric" data-label="Hoàn tiền" role="cell">
                    <strong className={order.refunded_vnd > 0 ? 'positive' : 'muted'}>{Number.isFinite(order.refunded_vnd) ? formatMoney(order.refunded_vnd) : '—'}</strong>
                    {order.refund_pending && <small>Chờ hoàn tiền</small>}
                  </td>
                  <td className="transaction-progress" role="cell">
                    <OrderProgress
                      delivered={order.delivered_millions}
                      quantity={order.amount_millions}
                      unit={order.unit_label || 'M'}
                      status={order.status === 'pending' && order.payment_state === 'held' ? 'Hàng chờ' : order.status === 'refunded' && order.refunded_vnd > 0 && order.refunded_vnd < order.total_vnd ? 'Đã hoàn một phần' : ['cancelled', 'canceled'].includes(order.status) ? 'Đã hủy' : statuses[order.status]?.label ?? order.status}
                      tone={order.status === 'refunded' && order.refunded_vnd > 0 && order.refunded_vnd < order.total_vnd ? 'pending' : statuses[order.status]?.tone ?? 'neutral'}
                      orderStatus={order.status}
                      vnmodMatch={order.vnmod_match}
                      orderCode={order.order_code}
                      serverId={order.server_id}
                      serverName={order.server_name}
                      queued={order.status === 'pending' && order.payment_state === 'held'}
                      queuePosition={order.queue_position}
                      canCancel={order.can_cancel === true}
                      cancelReadyAt={updatedAt && Number.isFinite(order.cancel_ready_in) ? updatedAt.getTime() + order.cancel_ready_in * 1000 : NaN}
                      onCancel={onCancel && (async () => {
                        await onCancel(order.order_code);
                        setReload((value) => value + 1);
                      })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>}
        {data?.orders.length === 0 && <div className="empty-state">
          <span className="empty-icon"><Icon name="receipt" size={28} /></span>
          <strong>{code || status ? 'Không tìm thấy đơn hàng' : 'Chưa có đơn hàng trên trang này'}</strong>
          {(code || status) && <button className="secondary" onClick={clearFilters}>Xóa bộ lọc</button>}
        </div>}
        <div className="table-footer history-pagination">
          <span aria-live="polite">Trang {cursors.length}{data && ` · ${data.orders.length} đơn hàng`}</span>
          <div className="filters">
            <button className="secondary" disabled={loading || cursors.length === 1} onClick={() => setCursors((previous) => previous.slice(0, -1))}>Trang trước</button>
            <button className="secondary" disabled={loading || data?.next_cursor == null} onClick={() => setCursors((previous) => [...previous, data.next_cursor])}>Trang sau</button>
          </div>
        </div>
      </section>
    </div>
  );
}
