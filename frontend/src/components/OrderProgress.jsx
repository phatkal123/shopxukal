import Icon from './Icon.jsx';
import { useEffect, useState } from 'react';

function QueueActions({ position, canCancel, readyAt, onCancel }) {
  const [time, setTime] = useState(Date.now);
  const [canceling, setCanceling] = useState(false);
  const remaining = Number.isFinite(readyAt) ? Math.max(0, Math.ceil((readyAt - time) / 1000)) : NaN;
  const cancelEnabled = canCancel && Boolean(onCancel);
  useEffect(() => {
    if (!cancelEnabled || !Number.isFinite(readyAt)) return;
    setTime(Date.now());
    if (readyAt <= Date.now()) return;
    const timer = setInterval(() => {
      const now = Date.now();
      setTime(now);
      if (now >= readyAt) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [cancelEnabled, readyAt]);

  async function cancel() {
    if (canceling || remaining > 0) return;
    setCanceling(true);
    try { await onCancel(); } finally { setCanceling(false); }
  }

  return <div className="order-queue">
    {Number.isSafeInteger(position) && position > 0 && <span>Vị trí hàng chờ <strong>#{position}</strong></span>}
    {canCancel && onCancel && <button type="button" className="danger-button queue-cancel" disabled={canceling || !Number.isFinite(remaining) || remaining > 0} onClick={cancel}>
      {canceling ? 'Đang hủy…' : remaining > 0 ? `Hủy đơn (${remaining}s)` : 'Hủy đơn'}
    </button>}
  </div>;
}

export default function OrderProgress({ delivered, quantity, unit, status, tone, orderStatus, vnmodMatch, orderCode, serverId, serverName,
  queued, queuePosition, canCancel, cancelReadyAt, onCancel }) {
  const percent = quantity > 0 ? Math.max(0, Math.min(100, delivered / quantity * 100)) : 0;
  const percentLabel = (Math.floor(percent * 10) / 10).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  const amountLabel = `${delivered.toLocaleString('vi-VN')} / ${quantity.toLocaleString('vi-VN')} ${unit}`;
  const matchCode = typeof vnmodMatch === 'string' ? vnmodMatch.trim()
    : Number.isSafeInteger(vnmodMatch) && vnmodMatch > 0 ? String(vnmodMatch) : '';
  const isAwm = Number(serverId) === 5 || serverName?.trim().toLocaleLowerCase('vi') === 'ship đạn awm';
  const isServer2 = Number(serverId) === 2 || /^server 2\b/i.test(serverName?.trim() ?? '');
  const matchHost = isAwm ? 'vnmod.vip' : isServer2 ? 'vnmod.space' : 'vnmod.autos';
  const matchUrl = orderStatus === 'processing' && matchCode && matchCode !== '.' && matchCode !== '..' && orderCode
    ? `https://${matchHost}/match/${encodeURIComponent(matchCode)}?${new URLSearchParams({ order_id: orderCode })}` : null;

  return (
    <div className={`order-progress progress-${tone}`}>
      <div className="order-progress-heading">
        <span className={`pill ${tone}`}>{status}</span>
      </div>
      {queued ? <>
        <span className="order-progress-amount">{quantity.toLocaleString('vi-VN')} {unit}</span>
        <QueueActions position={queuePosition} canCancel={canCancel} readyAt={cancelReadyAt} onCancel={onCancel} />
      </> : <>
      <div className="order-progress-numbers">
        <span className="order-progress-amount">{amountLabel}</span>
        <strong className="order-progress-percent">{percentLabel}%</strong>
      </div>
      <div
        className="order-progress-track"
        role="progressbar"
        aria-label="Tiến độ giao hàng"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={`${amountLabel} (${percentLabel}%)`}
      >
        <div className="order-progress-fill" style={{ width: `${percent}%` }} />
      </div>
      {matchUrl && <a className="secondary order-match-link" href={matchUrl} target="_blank" rel="noopener noreferrer">
        Xem trận đấu <Icon name="external-link" size={16} />
      </a>}
      </>}
    </div>
  );
}
