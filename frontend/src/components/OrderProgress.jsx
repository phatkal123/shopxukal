import Icon from './Icon.jsx';

export default function OrderProgress({ delivered, quantity, unit, status, tone, orderStatus, vnmodMatch, orderCode, serverId, serverName }) {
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
    </div>
  );
}
