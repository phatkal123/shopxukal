import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import smallXuArtwork from '../assets/images/xu-small.png';
import mediumXuArtwork from '../assets/images/xu-medium.png';
import largeXuArtwork from '../assets/images/xu-large.png';
import Modal from '../components/Modal.jsx';
import { formatMoney, orderTypes } from '../lib/shop.js';
import { getCatalog } from '../service/catalog.js';
import { getQuote } from '../service/quote.js';
import { getCapacity } from '../service/capacity.js';

const type = orderTypes[0];
const unavailableTypes = orderTypes.slice(1);

function getXuArtwork(amount) {
  if (amount <= 8) return smallXuArtwork;
  if (amount <= 16) return mediumXuArtwork;
  return largeXuArtwork;
}

function getAmounts(catalog, server) {
  if (!catalog || !server) return [];
  return server.packages ?? catalog.packages;
}

function canOrder(catalog, server) {
  return Boolean(
    catalog?.ordering_available &&
    server?.enabled &&
    server.ordering_available &&
    (server.service_type ?? server.mode) === 'standard',
  );
}

function getQuoteKey(server, amount) {
  return `${server.id}:${server.mode}:${amount}`;
}

function getServerQuantity(catalog, server, preferredQuantity) {
  const amounts = getAmounts(catalog, server);
  return amounts.includes(preferredQuantity) ? preferredQuantity : amounts.find((amount) => server.configured_packages?.includes(amount)) ?? amounts[0];
}

function Step({ number, title, detail, children }) {
  return (
    <section className="order-step" aria-labelledby={'step-' + number}>
      <div className="step-heading">
        <div className="step-title">
          <span className="step-number" aria-hidden="true">{number}</span>
          <h2 id={'step-' + number}>{title}</h2>
        </div>
        {detail && <span className="step-detail">{detail}</span>}
      </div>
      {children}
    </section>
  );
}

function ChoiceIndicator({ selected }) {
  return (
    <span className="choice-indicator" aria-hidden="true">
      {selected && <Icon name="check" size={13} />}
    </span>
  );
}

function ServerCapacity({ state }) {
  if (!state) return <span className="server-capacity muted">Đang tải…</span>;
  if (state.error) return <span className="server-capacity muted" title={state.error}>Chưa có số luồng</span>;
  const { remaining_threads, remaining_devices, running_count, queue_count, queue_max, stale } = state.data;
  const details = [
    remaining_devices !== null ? `${remaining_devices} thiết bị trống` : null,
    running_count !== null ? `${running_count} đang chạy` : null,
  ].filter(Boolean).join(' · ');
  return (
    <span className={`server-capacity${stale ? ' stale' : ''}`}>
      <span className="numeric">{remaining_threads} luồng{remaining_threads === 0 && queue_count !== null && queue_max !== null ? ` · Chờ ${queue_count}/${queue_max}` : ''}</span>
      {details && <small>{details}</small>}
      {stale && <small>Dữ liệu cũ</small>}
    </span>
  );
}

export default function CreateOrder({
  balance,
  isCollaborator,
  priceVersion,
  heldBalance,
  walletReady,
  paymentPending,
  onCreate,
}) {
  const [serverId, setServerId] = useState(null);
  const [selectedQuantity, setQuantity] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [showAllAmounts, setShowAllAmounts] = useState(false);
  const [catalog, setCatalog] = useState(null);
  const [catalogError, setCatalogError] = useState('');
  const [capacityState, setCapacityState] = useState(null);
  const [reload, setReload] = useState(0);
  const [quoteState, setQuoteState] = useState(null);
  const [quoteReload, setQuoteReload] = useState(0);
  const [previewQuotes, setPreviewQuotes] = useState({});
  const previewCache = useRef({});
  const [confirming, setConfirming] = useState(false);
  const confirmationRequest = useRef(null);

  const rememberQuote = useCallback((key, data) => {
    previewCache.current[key] = data;
    setPreviewQuotes((previous) => ({ ...previous, [key]: data }));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer;
    setCatalog(null);
    setCatalogError('');
    setQuoteState(null);
    previewCache.current = {};
    setPreviewQuotes({});

    async function load(refresh = false) {
      try {
        const data = await getCatalog({ signal: controller.signal });
        if (controller.signal.aborted) return;
        setCatalog(data);
        setCatalogError('');
        if (refresh) {
          previewCache.current = {};
          setQuoteReload((value) => value + 1);
        }
      } catch (error) {
        if (!controller.signal.aborted) setCatalogError(error.message);
      } finally {
        if (!controller.signal.aborted && isCollaborator) timer = setTimeout(() => load(true), 30000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [reload, priceVersion, isCollaborator]);

  useEffect(() => () => confirmationRequest.current?.abort(), []);

  const loading = !catalog && !catalogError;
  const servers = useMemo(() => catalog?.servers.filter((item) => (item.service_type ?? item.mode) === 'standard') ?? [], [catalog]);
  const server = servers.find((item) => item.id === serverId && canOrder(catalog, item))
    ?? servers.find((item) => canOrder(catalog, item) && item.configured_packages?.length > 0)
    ?? servers.find((item) => canOrder(catalog, item))
    ?? servers[0];
  const capacityServerId = server?.enabled ? server.id : null;
  const activeCapacity = capacityState?.serverId === capacityServerId ? capacityState : null;

  useEffect(() => {
    setCapacityState(null);
    if (capacityServerId === null) return;
    const controller = new AbortController();
    let timer;

    async function loadCapacity() {
      try {
        const data = await getCapacity(capacityServerId, controller.signal);
        if (!controller.signal.aborted) setCapacityState({ serverId: capacityServerId, data });
      } catch (error) {
        if (!controller.signal.aborted) setCapacityState({ serverId: capacityServerId, error: error.message });
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(loadCapacity, 30000);
      }
    }

    loadCapacity();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [capacityServerId]);
  const amounts = useMemo(() => getAmounts(catalog, server), [catalog, server]);
  const unit = server?.unit_short ?? 'M';
  const rateUnit = server?.rate_unit ?? `1${unit}`;
  const unitLabel = server?.unit_label ?? (unit === 'v' ? 'viên' : 'M Xu');
  const isAmmo = unit === 'v';
  const quantity = server ? getServerQuantity(catalog, server, selectedQuantity) : undefined;
  const visibleAmounts = useMemo(() => showAllAmounts || amounts.length <= 6
    ? amounts
    : amounts.indexOf(quantity) >= 6
      ? [...amounts.slice(0, 5), quantity]
      : amounts.slice(0, 6), [amounts, quantity, showAllAmounts]);
  const orderingAvailable = canOrder(catalog, server);
  const quoteServerId = server?.id;
  const quoteMode = server?.mode;
  const quoteKey = orderingAvailable && quantity !== undefined
    ? getQuoteKey(server, quantity)
    : null;

  useEffect(() => {
    if (!quoteKey) return;

    const controller = new AbortController();
    setQuoteState({ key: quoteKey });

    getQuote({
      serverId: quoteServerId,
      amountMillions: quantity,
      mode: quoteMode,
      signal: controller.signal,
    }).then((data) => {
      if (!controller.signal.aborted) {
        setQuoteState({ key: quoteKey, data });
        rememberQuote(quoteKey, data);
      }
    }).catch((error) => {
      if (!controller.signal.aborted) setQuoteState({ key: quoteKey, error: error.message });
    });

    return () => controller.abort();
  }, [quoteKey, quoteServerId, quoteMode, quantity, quoteReload, rememberQuote]);

  useEffect(() => {
    if (!catalog) return;

    const controller = new AbortController();
    const requests = [];

    for (const item of servers) {
      if (!canOrder(catalog, item)) continue;

      const requestedAmounts = item.id === server?.id
        ? visibleAmounts
        : [getServerQuantity(catalog, item, quantity)];

      for (const amount of requestedAmounts) {
        if (amount === undefined) continue;
        const key = getQuoteKey(item, amount);
        if (key === quoteKey || previewCache.current[key]) continue;
        requests.push({ key, serverId: item.id, amountMillions: amount, mode: item.mode });
      }
    }

    for (const request of requests) {
      getQuote({ ...request, signal: controller.signal }).then((data) => {
        if (!controller.signal.aborted) rememberQuote(request.key, data);
      }).catch(() => {
        // A failed preview stays empty; the selected package has its own retry action.
      });
    }

    return () => controller.abort();
  }, [catalog, servers, server, visibleAmounts, quantity, quoteKey, rememberQuote]);

  const currentQuoteState = quoteKey && quoteState?.key === quoteKey ? quoteState : null;
  const quote = currentQuoteState?.data?.quote;
  const quoteError = currentQuoteState?.error;
  const quoteLoading = Boolean(quoteKey && !quote && !quoteError);
  const quoteAvailable = Boolean(quote?.server_accepts_orders && currentQuoteState?.data?.ordering_available);
  const configurationRequired = Boolean(isCollaborator && (quote?.configuration_required || (server && quantity !== undefined && !server.configured_packages?.includes(quantity))));
  const total = quote?.total_vnd ?? null;
  const remaining = total === null ? null : balance - total;
  const insufficient = remaining !== null && remaining < 0;
  const displayedQuote = quote ?? (quoteKey ? previewQuotes[quoteKey]?.quote : null);
  const displayTotal = displayedQuote?.total_vnd ?? null;
  const displayRemaining = displayTotal === null || configurationRequired ? null : balance - displayTotal;
  const blocked = confirming || paymentPending || !walletReady || !orderingAvailable || !quoteAvailable || configurationRequired || total === null || insufficient || !accepted;
  const amountDetail = amounts.length ? `${Math.min(...amounts)}${unit} – ${Math.max(...amounts)}${unit}` : '';

  function retryCatalog() {
    setCatalog(null);
    setCatalogError('');
    setQuoteState(null);
    previewCache.current = {};
    setPreviewQuotes({});
    setReload((previous) => previous + 1);
  }

  function retryQuote() {
    setQuoteState(null);
    setQuoteReload((previous) => previous + 1);
  }

  async function submitOrder() {
    if (blocked || confirmationRequest.current) return;

    const controller = new AbortController();
    confirmationRequest.current = controller;
    setConfirming(true);

    try {
      const data = await getQuote({
        serverId: quoteServerId,
        amountMillions: quantity,
        mode: quoteMode,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;

      const latestQuote = data.quote;
      rememberQuote(quoteKey, data);
      const priceChanged = latestQuote.total_vnd !== quote.total_vnd || latestQuote.price_per_million !== quote.price_per_million;
      setQuoteState({
        key: quoteKey,
        data,
        notice: priceChanged ? 'Giá đã thay đổi. Vui lòng kiểm tra và xác nhận lại.' : '',
      });

      if (priceChanged || !latestQuote.server_accepts_orders || !data.ordering_available || latestQuote.total_vnd > balance) return;

      await onCreate({
        server_id: quoteServerId,
        amount_millions: quantity,
        mode: quoteMode,
        total_vnd: latestQuote.total_vnd,
        guide_acknowledged: '1',
        orderType: type,
        serverName: server.name,
        unit,
      });
    } catch (error) {
      if (!controller.signal.aborted) setQuoteState({ key: quoteKey, error: error.message });
    } finally {
      confirmationRequest.current = null;
      if (!controller.signal.aborted) setConfirming(false);
    }
  }

  return (
    <section className="screen order-screen" aria-labelledby="create-title">
      <header className="page-heading">
        <div>
          <h1 id="create-title">Tạo đơn Ship Xu</h1>
          <p>Chọn máy chủ và số lượng Xu hoặc đạn cần nhận.</p>
        </div>
        <div className="header-actions">
          <span className={`live-status${catalog?.ordering_available ? '' : ' unavailable'}`}>
            {catalog?.ordering_available ? <><span className="live-dot" />Đang nhận đơn</>
              : loading ? 'Đang tải danh mục' : catalogError ? 'Chưa tải được danh mục' : 'Tạm ngừng nhận đơn'}
          </span>
          <button className="secondary guide-button" onClick={() => setShowGuide(true)}>
            <Icon name="help" size={18} /> Cách nhận Xu
          </button>
        </div>
      </header>

      <div className="order-layout">
        <div className="panel order-panel">
          {loading && <div className="order-loading muted" role="status"><Icon name="refresh" className="refreshing-icon" size={22} />Đang tải danh mục ShipXu…</div>}
          {catalogError && (
            <div className="notice error" role="alert">
              <div>
                <p>{catalogError}</p>
                <button className="text-button" onClick={retryCatalog}>Thử lại</button>
              </div>
            </div>
          )}
          {catalog && <>
            <Step number="1" title="Hình thức Ship Xu">
              <div className="service-choice-line">
                <div className="choice type-choice selected">
                  <ChoiceIndicator selected />
                  <span>{type}</span>
                </div>
                <details className="unavailable-services">
                  <summary>{unavailableTypes.length} hình thức tạm ngừng</summary>
                  <ul>{unavailableTypes.map((label) => <li key={label}>{label}</li>)}</ul>
                </details>
              </div>
            </Step>

            <Step number="2" title="Máy chủ xử lý" detail={[
              displayedQuote ? `${formatMoney(displayedQuote.price_per_million)}/${rateUnit}` : null,
              activeCapacity?.data && !activeCapacity.data.stale ? `${activeCapacity.data.remaining_threads} luồng` : null,
            ].filter(Boolean).join(' · ')}>
              {catalog && !servers.length && <p className="muted">Chưa có máy chủ cho hình thức này.</p>}
              <div className="choice-grid server-grid" role="group" aria-labelledby="step-2">
                {servers.map((item) => {
                  const sampleAmount = getServerQuantity(catalog, item, quantity);
                  const serverQuote = sampleAmount === undefined ? null : previewQuotes[getQuoteKey(item, sampleAmount)]?.quote;

                  return (
                    <button
                      key={item.id}
                      className={'choice server-choice' + (server?.id === item.id ? ' selected' : '')}
                      aria-pressed={server?.id === item.id}
                      disabled={confirming || !canOrder(catalog, item)}
                      onClick={() => {
                        if (server?.id === item.id) return;
                        setQuoteState(null);
                        setServerId(item.id);
                        setQuantity(getServerQuantity(catalog, item, quantity));
                        setShowAllAmounts(false);
                      }}
                    >
                      <span className="server-heading">
                        <span className="server-line">
                          <ChoiceIndicator selected={server?.id === item.id} />
                          <strong>{item.name}</strong>
                        </span>
                        {item.enabled && server?.id === item.id && <ServerCapacity state={activeCapacity} />}
                      </span>
                      <span className="server-meta">
                        <span className="server-price numeric">
                          {serverQuote ? formatMoney(serverQuote.price_per_million) : '—'}
                          <span>/{item.rate_unit ?? '1M'}</span>
                        </span>
                        <span className={`server-info${isCollaborator && !item.configured_packages?.length && canOrder(catalog, item) ? ' pricing-pending' : ''}`}>
                          {item.enabled && item.ordering_available && catalog.ordering_available
                            ? isCollaborator && !item.configured_packages?.length ? 'Chưa cấu hình giá' : <><span className="live-dot" />Đang mở</>
                            : 'Tạm ngừng nhận đơn'}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
              {activeCapacity?.data?.remaining_threads === 0 && !activeCapacity.data.stale && orderingAvailable && (
                <p className="notice warning" role="status">Máy chủ đang hết luồng trống. Đơn sẽ vào hàng chờ nếu ShipXu còn nhận đơn.</p>
              )}
            </Step>

            <Step number="3" title={isAmmo ? 'Số đạn cần nhận' : 'Số Xu cần nhận'} detail={amountDetail}>
              {catalog && !amounts.length && <p className="muted">Chưa có gói cho máy chủ này.</p>}
              <div
                className={'choice-grid amount-grid' + (isAmmo ? '' : ' currency-grid')}
                id="amount-options"
                role="group"
                aria-labelledby="step-3"
              >
                {visibleAmounts.map((amount) => {
                  const packageQuote = previewQuotes[getQuoteKey(server, amount)]?.quote;
                  const pendingPrice = isCollaborator && !server.configured_packages?.includes(amount);
                  return (
                    <button
                      key={amount}
                      type="button"
                      className={'choice amount-choice numeric' + (quantity === amount ? ' selected' : '')}
                      aria-pressed={quantity === amount}
                      disabled={confirming || !orderingAvailable}
                      onClick={() => {
                        if (quantity === amount) return;
                        setQuoteState(null);
                        setQuantity(amount);
                      }}
                    >
                      {isAmmo ? (
                        <>
                          <span className="ammo-amount">{amount}{unit}<ChoiceIndicator selected={quantity === amount} /></span>
                          <span className="amount-unit-price">{packageQuote ? formatMoney(packageQuote.total_vnd) : '—'}</span>
                          {pendingPrice && <small className="pricing-pending">Chưa cấu hình giá</small>}
                        </>
                      ) : (
                        <>
                          <span className="currency-art">
                            <img src={getXuArtwork(amount)} alt="" width="214" height="160" />
                            <ChoiceIndicator selected={quantity === amount} />
                          </span>
                          <span className="currency-details">
                            <span className="currency-amount">{amount}{unit}</span>
                            <span className="currency-price">
                              {packageQuote ? formatMoney(packageQuote.total_vnd) : '—'}
                            </span>
                            {pendingPrice && <small className="pricing-pending">Chưa cấu hình giá</small>}
                          </span>
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              {amounts.length > 6 && (
                <button className="text-button amount-expand" aria-expanded={showAllAmounts}
                  aria-controls="amount-options" onClick={() => setShowAllAmounts(!showAllAmounts)}>
                  {showAllAmounts ? 'Thu gọn' : `Xem tất cả ${amounts.length} mức`}
                  <Icon name="chevron-down" size={17} className={showAllAmounts ? 'flipped' : ''} />
                </button>
              )}
              {!!amounts.length && <div className="amount-footer">
                <span className="amount-selection">
                  Đã chọn <strong className="numeric">{quantity === undefined ? '—' : `${quantity}${unit}`}</strong>
                  <span aria-hidden="true"> · </span>
                  <strong className="numeric">{displayTotal === null ? '—' : formatMoney(displayTotal)}</strong>
                </span>
                <button type="button" className="text-button payment-jump" onClick={() => {
                  const heading = document.getElementById('payment-title');
                  heading?.focus({ preventScroll: true });
                  heading?.scrollIntoView({ block: 'start' });
                }}>Xem thanh toán <Icon name="chevron-down" size={16} /></button>
              </div>}
            </Step>
          </>}
        </div>

        <aside className="panel payment-box" aria-labelledby="payment-title">
          <div className="payment-heading">
            <span className="step-number" aria-hidden="true">4</span>
            <h2 id="payment-title" tabIndex={-1}>Xác nhận & thanh toán</h2>
          </div>
          <div className="payment-total" aria-live="polite">
            <span>{configurationRequired ? 'Giá mặc định' : 'Tổng thanh toán'}</span>
            <strong className="numeric">{displayTotal === null ? '—' : formatMoney(displayTotal)}</strong>
            {quoteLoading && <small>Đang cập nhật báo giá…</small>}
          </div>
          <dl className="payment-lines">
            <div>
              <dt>Hình thức</dt>
              <dd>{type}</dd>
            </div>
            <div>
              <dt>Máy chủ</dt>
              <dd>{server?.name || 'Chưa chọn'}</dd>
            </div>
            <div>
              <dt>Số lượng</dt>
              <dd className="numeric">{quantity === undefined ? '—' : `${quantity} ${unitLabel}`}</dd>
            </div>
            <div>
              <dt>Đơn giá</dt>
              <dd className="numeric">{displayedQuote ? `${formatMoney(displayedQuote.price_per_million)}/${rateUnit}` : '—'}</dd>
            </div>
          </dl>
          <dl className="wallet-lines">
            <div>
              <dt>Số dư khả dụng</dt>
              <dd className="numeric">{walletReady ? formatMoney(balance) : '—'}</dd>
            </div>
            {heldBalance > 0 && (
              <div>
                <dt>Đang tạm giữ</dt>
                <dd className="numeric">{formatMoney(heldBalance)}</dd>
              </div>
            )}
            <div>
              <dt>Số dư sau thanh toán</dt>
              <dd className={'numeric ' + (displayRemaining !== null && displayRemaining < 0 ? 'negative' : 'positive')}>
                {!walletReady || displayRemaining === null || displayRemaining < 0 ? '—' : formatMoney(displayRemaining)}
              </dd>
            </div>
          </dl>
          <div className="payment-feedback" id="payment-feedback" aria-live="polite">
            {!catalog && catalogError && <p className="muted">Tải lại danh mục để tiếp tục tạo đơn.</p>}
            {catalog && !orderingAvailable && <p className="notice warning">Hình thức hoặc máy chủ này hiện chưa nhận đơn.</p>}
            {quoteError && (
              <div className="notice error" role="alert">
                <div>
                  <p>{quoteError}</p>
                  <button className="text-button" onClick={retryQuote}>Thử lại báo giá</button>
                </div>
              </div>
            )}

            {configurationRequired && <p className="notice warning">Gói này chưa được Admin xác nhận giá bán. Vui lòng liên hệ Admin.</p>}
            {quote && !quoteAvailable && !configurationRequired && <p className="notice warning">Báo giá cho biết máy chủ hiện chưa nhận đơn.</p>}
            {currentQuoteState?.notice && <p className="notice warning">{currentQuoteState.notice}</p>}
            {walletReady && insufficient && !configurationRequired && (
              <div className="notice warning">
                <Icon name="alert" size={19} />
                <div>
                  <strong>Thiếu số dư</strong>
                  <p>Cần thêm {formatMoney(total - balance)} để tạo đơn.</p>
                </div>
              </div>
            )}
            {paymentPending && <p className="notice warning">Vui lòng hoàn tất giao dịch đang chờ trước khi tạo đơn mới.</p>}
            {!walletReady && <p className="muted">Chưa có số dư khả dụng. Hãy thử làm mới số dư.</p>}

          </div>
          <div className="payment-actions">
            <div className="acknowledgement">
              <label className="checkbox-label">
                <input type="checkbox" checked={accepted} disabled={confirming} onChange={(event) => setAccepted(event.target.checked)} />
                Tôi đã đọc
              </label>
              <button className="text-button underlined" onClick={() => setShowGuide(true)}>hướng dẫn nhận Xu</button>
            </div>
            <button className="primary create-button" disabled={blocked} aria-describedby="payment-feedback" onClick={submitOrder}>
              <Icon name="bolt" size={20} /> {confirming ? 'Đang kiểm tra giá…' : 'Xác nhận tạo đơn'}
            </button>
          </div>
        </aside>
      </div>

      {showGuide && (
        <Modal title="Hướng dẫn nhận Xu" onClose={() => setShowGuide(false)}>
          <ol className="guide-list">
            <li>Chọn hình thức nhận Xu và máy chủ phù hợp.</li>
            <li>Chọn số Xu hoặc đạn cần nhận, kiểm tra đơn giá và số dư ví.</li>
            <li>Xác nhận thông tin và tạo đơn khi có đủ số dư.</li>
            <li>Theo dõi trạng thái đơn trong Lịch sử giao dịch.</li>
          </ol>
          <div className="form-actions">
            <button
              className="primary"
              onClick={() => {
                setAccepted(true);
                setShowGuide(false);
              }}
            >
              Đã hiểu
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
