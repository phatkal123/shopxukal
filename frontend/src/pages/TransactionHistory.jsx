import { useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import OrderProgress from '../components/OrderProgress.jsx';
import RoomCode from '../components/RoomCode.jsx';
import { formatMoney } from '../lib/shop.js';

function statusTone(status) {
  if (status === 'Hoàn tất') return 'success';
  if (status === 'Đang xử lý') return 'processing';
  if (status === 'Đã hoàn một phần') return 'pending';
  if (['Chờ đối soát', 'Đang chờ', 'Hàng chờ', 'Chờ hoàn tiền'].includes(status)) return 'pending';
  return status === 'Thất bại' ? 'error' : 'neutral';
}

export function TransactionAccount({ account }) {
  return <td className="transaction-account" data-label="Tài khoản" role="cell">
    {account ? <>
      <strong>{account.username}</strong>
      <small>{account.role === 'ADMIN' ? 'Admin' : account.role}{account.deleted && ' · Đã xóa'}</small>
    </> : <span className="muted">Chưa xác định</span>}
  </td>;
}

export default function TransactionHistory({ account, transactions, onCreate, onRetry, onCancel, retrying, embedded = false, title = 'Danh sách giao dịch',
  showDelivery = false, loading = false, loadError = '', pendingTransactions = [], syncPending = 0, syncError = '' }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const searchInput = useRef(null);
  const completed = transactions.filter((item) => item.status === 'Hoàn tất');
  const filtered = transactions.filter((item) => {
    const term = search.trim().toLocaleLowerCase('vi');
    return (
      (status === 'all' || item.status === status || (status === 'Chờ hoàn tiền' && item.refundPending)) &&
      [item.id, item.type, item.server]
        .join(' ')
        .toLocaleLowerCase('vi')
        .includes(term)
    );
  });

  return (
    <div className="screen">
      {!embedded && <header className="page-heading">
        <div>
          <h1>Lịch sử giao dịch</h1>
          <p>Theo dõi và tra cứu các đơn hàng Ship Xu.</p>
        </div>
        <button className="primary" onClick={onCreate}>
          <Icon name="plus" />
          Tạo đơn mới
        </button>
      </header>}
      {pendingTransactions.length > 0 && <div className="detail-history">
        <TransactionHistory transactions={pendingTransactions} onRetry={onRetry} retrying={retrying} embedded title="Đơn chờ đối soát" />
      </div>}
      {syncPending > 0 && <p className="notice warning" role="status">Đang đồng bộ {syncPending} đơn hàng từ ShipXu…</p>}
      {syncError && <p className="notice warning" role="status">{syncError}</p>}
      {!embedded && <div className="panel metrics">
        <article className="metric">
          <span>
            <Icon name="receipt" />
            Tổng giao dịch
          </span>
          <strong>{(loading || loadError) ? '—' : transactions.length}</strong>
        </article>
        <article className="metric">
          <span>
            <Icon name="check" />
            Đơn hoàn tất
          </span>
          <strong className="positive">{(loading || loadError) ? '—' : completed.length}</strong>
        </article>
        <article className="metric">
          <span>
            <Icon name="wallet" />
            {showDelivery ? 'Tổng tiền đã trả' : 'Tổng thanh toán hoàn tất'}
          </span>
          <strong className="accent">
            {(loading || loadError) ? '—' : formatMoney(showDelivery ? transactions.reduce((sum, item) => sum + item.netTotal, 0) : completed.reduce((sum, item) => sum + item.total, 0))}
          </strong>
          {showDelivery && <small>Đã trừ tiền hoàn vào ví</small>}
        </article>
      </div>}
      <section className="panel data-panel" aria-busy={loading}>
        <div className="section-heading">
          <div>
            <h2>{title}</h2>
            <small>{loading ? 'Đang tải…' : loadError ? 'Chưa tải được lịch sử' : `${filtered.length} giao dịch`}</small>
          </div>
          <div className="filters">
            <label className="search-field">
              <Icon name="search" size={18} />
              <input
                ref={searchInput}
                type="search"
                aria-label="Tìm giao dịch"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Tìm mã đơn, máy chủ..."
              />
            </label>
            <select
              aria-label="Lọc trạng thái"
              value={status}
              onChange={(event) => setStatus(event.target.value)}
            >
              <option value="all">Tất cả trạng thái</option>
              <option>Hoàn tất</option>
              <option>Đang xử lý</option>
              {showDelivery && <>
                <option>Đang chờ</option>
                <option>Hàng chờ</option>
                <option>Chờ hoàn tiền</option>
                <option>Đã hoàn một phần</option>
                <option>Đã hoàn tiền</option>
              </>}
              <option>Đã hủy</option>
              <option>Thất bại</option>
              <option>Chờ đối soát</option>
            </select>
            {(search || status !== 'all') && <button className="text-button" onClick={() => { setSearch(''); setStatus('all'); searchInput.current?.focus(); }}>Xóa lọc</button>}
          </div>
        </div>
        {filtered.length > 0 && (
          <div className={`table-scroll history-table${showDelivery ? ' refund-history' : ''}`}>
            <table aria-label="Danh sách giao dịch" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th scope="col" role="columnheader">Mã đơn / Thời gian</th>
                  {account && <th scope="col" role="columnheader">Tài khoản</th>}
                  <th scope="col" role="columnheader">Hình thức</th>
                  <th scope="col" role="columnheader">Máy chủ</th>
                  {!showDelivery && <th className="numeric" scope="col" role="columnheader">Số lượng</th>}
                  <th className="numeric" scope="col" role="columnheader">Thanh toán</th>
                  {showDelivery && <th className="numeric" scope="col" role="columnheader">Hoàn tiền</th>}
                  <th scope="col" role="columnheader">{showDelivery ? 'Tiến độ / Trạng thái' : 'Trạng thái'}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {filtered.map((item) => (
                  <tr key={item.id} role="row">
                    <td className="transaction-key" role="cell">
                      <strong className="accent">#{item.id}</strong>
                      <small>{new Date(item.date.replace(' ', 'T')).toLocaleString('vi-VN')}</small>
                      {item.roomId != null && item.roomId !== '' && <RoomCode key={item.roomId} code={item.roomId} />}
                    </td>
                    {account && <TransactionAccount account={account} />}
                    <td data-label="Hình thức" role="cell">{item.type}</td>
                    <td data-label="Máy chủ" role="cell">{item.server}</td>
                    {!showDelivery && <td className="numeric" data-label="Số lượng" role="cell">
                      {item.quantity.toLocaleString('vi-VN')}{item.unit}
                    </td>}
                    <td className="numeric" data-label="Thanh toán" role="cell">{formatMoney(item.total)}{item.paymentState === 'held' && <small>Đang giữ tiền</small>}</td>
                    {showDelivery && <td className="numeric" data-label="Hoàn tiền" role="cell">
                      <strong className={item.refunded > 0 ? 'positive' : undefined}>{formatMoney(item.refunded)}</strong>
                      {item.refunded > 0 && <small>Thực trả {formatMoney(item.netTotal)}</small>}
                      {item.refundPending && <small>Chờ hoàn tiền</small>}
                    </td>}
                    <td className={showDelivery ? 'transaction-progress' : 'transaction-status'} role="cell">
                      {showDelivery ? <OrderProgress delivered={item.delivered} quantity={item.quantity} unit={item.unit} status={item.status} tone={statusTone(item.status)} orderStatus={item.orderStatus} vnmodMatch={item.vnmodMatch} orderCode={item.id} serverId={item.serverId} serverName={item.server}
                        queued={item.orderStatus === 'pending' && item.paymentState === 'held'} queuePosition={item.queuePosition} canCancel={item.canCancel} cancelReadyAt={item.cancelReadyAt} onCancel={onCancel && (() => onCancel(item.id))} />
                        : <span className={`pill ${statusTone(item.status)}`}>{item.status}</span>}
                      {item.retryable && (
                        <button className="text-button" onClick={() => onRetry(item.idempotencyKey)} disabled={retrying}>
                          Thử lại
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {loading && <div className="empty-state" role="status"><Icon name="refresh" className="refreshing-icon" size={24} />Đang tải lịch sử đơn hàng…</div>}
        {loadError && <div className="empty-state" role="status"><Icon name="alert" size={26} /><strong>Chưa tải được lịch sử</strong><p>Hãy làm mới số dư để thử lại.</p></div>}
        {!loading && !loadError && !filtered.length && (
          <div className="empty-state">
            <span className="empty-icon"><Icon name="receipt" size={28} /></span>
            <strong>{transactions.length ? 'Không tìm thấy giao dịch' : syncPending ? 'Đang đồng bộ đơn hàng' : 'Chưa có giao dịch nào'}</strong>
            <p>{transactions.length ? 'Thử thay đổi bộ lọc hoặc từ khóa tìm kiếm.' : syncPending ? 'Lịch sử sẽ tự cập nhật khi ShipXu trả về thông tin đơn.' : embedded ? 'CTV chưa có đơn hàng nào.' : 'Các đơn hàng bạn tạo sẽ hiển thị tại đây.'}</p>
            {(transactions.length > 0 || (!embedded && !syncPending)) && <button
              className="secondary"
              onClick={() => {
                if (!transactions.length) return onCreate();
                setSearch('');
                setStatus('all');
                searchInput.current?.focus();
              }}
            >
              {transactions.length ? 'Xóa bộ lọc' : 'Tạo đơn đầu tiên'}
            </button>}
          </div>
        )}
        {!loading && !loadError && <div className="table-footer" aria-live="polite">
          Hiển thị {filtered.length} / {transactions.length} giao dịch
        </div>}
      </section>
    </div>
  );
}
