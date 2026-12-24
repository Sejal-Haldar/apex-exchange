import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { useExchangeStore } from '../store/useExchangeStore';
import type { Candle, OrderType, Side, Timeframe } from '../types/exchange';
import {
  currencySymbol,
  formatMoney,
  formatNumber,
  formatSignedPct,
  formatTimestamp,
  formatVolume,
  INR_TO_USD,
} from '../utils/format';
import { CandlestickChart } from '../components/shared/CandlestickChart';
import { PriceFlashCell } from '../components/shared/PriceFlashCell';

const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '1Y'];
type BlotterTab = 'open' | 'executed' | 'cancelled' | 'history';

export const TradingTerminalPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const watchlist = useExchangeStore((s) => s.watchlist);
  const orders = useExchangeStore((s) => s.orders);
  const trades = useExchangeStore((s) => s.trades);
  const portfolio = useExchangeStore((s) => s.portfolio);
  const prefillPrice = useExchangeStore((s) => s.prefillPrice);
  const setPrefillPrice = useExchangeStore((s) => s.setPrefillPrice);
  const refreshOrders = useExchangeStore((s) => s.refreshOrders);
  const refreshTrades = useExchangeStore((s) => s.refreshTrades);
  const refreshPortfolio = useExchangeStore((s) => s.refreshPortfolio);
  const pushNotification = useExchangeStore((s) => s.pushNotification);

  const initialSym = (searchParams.get('symbol') || 'AAPL').toUpperCase();
  const [activeSymbol, setActiveSymbol] = useState<string>(initialSym);
  const [filterText, setFilterText] = useState('');
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [candles, setCandles] = useState<Candle[]>([]);
  const [blotterTab, setBlotterTab] = useState<BlotterTab>('open');

  // Order ticket state
  const [side, setSide] = useState<Side>('BUY');
  const [orderType, setOrderType] = useState<OrderType>('LIMIT');
  const [priceInput, setPriceInput] = useState<string>('234.10');
  const [qtyInput, setQtyInput] = useState<string>('100');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; msg: string } | null>(null);

  // Sync URL query param -> activeSymbol
  useEffect(() => {
    const qp = searchParams.get('symbol');
    if (qp && qp.toUpperCase() !== activeSymbol) {
      setActiveSymbol(qp.toUpperCase());
    }
  }, [searchParams]);

  const activeInst = useMemo(
    () => watchlist.find((w) => w.symbol === activeSymbol) || watchlist[0] || null,
    [watchlist, activeSymbol]
  );

  useEffect(() => {
    if (!activeSymbol) return;
    let mounted = true;
    api
      .getCandles(activeSymbol, timeframe)
      .then((res) => {
        if (mounted) setCandles(res.candles);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [activeSymbol, timeframe]);

  // Seed limit price when switching symbol or receiving price prefill from Order Book
  useEffect(() => {
    if (prefillPrice) {
      setPriceInput(prefillPrice);
      setOrderType('LIMIT');
      setPrefillPrice(null);
      return;
    }
    const urlPrice = searchParams.get('price');
    if (urlPrice) {
      setPriceInput(urlPrice);
      setOrderType('LIMIT');
      return;
    }
    if (activeInst) {
      setPriceInput(activeInst.last_price.toFixed(2));
    }
  }, [activeSymbol, prefillPrice, activeInst?.symbol]);

  const filteredWatchlist = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return watchlist;
    return watchlist.filter(
      (i) => i.symbol.toLowerCase().includes(q) || i.name.toLowerCase().includes(q)
    );
  }, [watchlist, filterText]);

  const openOrders = useMemo(
    () => orders.filter((o) => o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED'),
    [orders]
  );
  const executedOrders = useMemo(() => orders.filter((o) => o.status === 'FILLED'), [orders]);
  const cancelledOrders = useMemo(() => orders.filter((o) => o.status === 'CANCELLED'), [orders]);

  const currency = activeInst?.currency || 'USD';
  const fx = currency === 'INR' ? INR_TO_USD : 1.0;
  const availableCashUsd = portfolio?.available_cash_usd ?? 264012.0;
  const heldQty = useMemo(() => {
    const h = portfolio?.holdings.find((x) => x.symbol === activeSymbol);
    return h ? h.quantity : 0;
  }, [portfolio, activeSymbol]);

  const effectivePrice =
    orderType === 'MARKET'
      ? activeInst?.last_price || 0
      : Math.max(0, parseFloat(priceInput) || 0);
  const qtyNum = Math.max(0, parseInt(qtyInput, 10) || 0);
  const estValue = effectivePrice * qtyNum;
  const estFee = estValue * 0.0002;
  const maxBuyQty =
    effectivePrice > 0 ? Math.floor(availableCashUsd / (effectivePrice * fx * 1.0002)) : 0;
  const maxQty = side === 'BUY' ? maxBuyQty : heldQty;

  const handleSubmitOrder = async () => {
    if (!activeInst || qtyNum <= 0) {
      setFeedback({ kind: 'err', msg: 'Enter a valid positive share quantity.' });
      return;
    }
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await api.placeOrder({
        symbol: activeInst.symbol,
        side,
        order_type: orderType,
        quantity: qtyNum,
        limit_price: orderType === 'LIMIT' ? effectivePrice : undefined,
      });
      const st = res.order.status;
      setFeedback({
        kind: 'ok',
        msg: `${res.order.order_id} • ${st} (${res.order.executed_qty}/${res.order.quantity}) • ${res.match_latency_us.toFixed(0)}µs`,
      });
      pushNotification({
        title: `Order ${st} — ${res.order.symbol}`,
        detail: `${res.order.side} ${res.order.quantity} ${res.order.order_type} (${res.order.order_id})`,
        tone: st === 'FILLED' ? 'bull' : 'primary',
      });
      await Promise.all([refreshOrders(), refreshTrades(), refreshPortfolio()]);
    } catch (err: any) {
      setFeedback({ kind: 'err', msg: err?.message || 'Order rejected.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    try {
      await api.cancelOrder(orderId);
      await Promise.all([refreshOrders(), refreshPortfolio()]);
    } catch (err: any) {
      setFeedback({ kind: 'err', msg: err?.message || 'Cancel failed' });
    }
  };

  const selectSymbol = (sym: string) => {
    setActiveSymbol(sym);
    setSearchParams({ symbol: sym });
    setFeedback(null);
  };

  return (
    <div className="h-[calc(100vh-44px)] overflow-hidden p-gutter-xs flex flex-col lg:flex-row gap-gutter-xs bg-canvas">
      {/* Left Panel (260px): Filter + Compact Watchlist */}
      <section
        aria-label="Watchlist Panel"
        className="w-full lg:w-[260px] shrink-0 bg-surface border border-border rounded-sm flex flex-col min-h-0"
      >
        <div className="p-gutter-sm border-b border-border">
          <div className="relative flex items-center">
            <span className="material-symbols-outlined text-[15px] text-on-surface-variant absolute left-2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              aria-label="Filter watchlist"
              placeholder="Filter ticker..."
              className="w-full h-7 pl-7 pr-2 rounded-sm bg-surface-elevated border border-border font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
            />
          </div>
        </div>

        <div className="px-gutter-sm py-1.5 border-b border-border bg-surface-elevated flex items-center justify-between">
          <span className="font-label text-label-xs text-on-surface-variant uppercase">Ticker</span>
          <span className="font-label text-label-xs text-on-surface-variant uppercase">Last / Chg%</span>
        </div>

        <div className="flex-1 divide-y divide-border overflow-y-auto">
          {filteredWatchlist.map((item) => {
            const selected = item.symbol === activeSymbol;
            const pos = item.change_pct >= 0;
            return (
              <button
                key={item.symbol}
                type="button"
                onClick={() => selectSymbol(item.symbol)}
                className={`w-full px-gutter-sm py-2 flex items-center justify-between text-left transition-colors duration-state-change ${
                  selected
                    ? 'bg-surface-elevated border border-primary rounded-sm'
                    : 'border border-transparent hover:bg-surface-elevated'
                }`}
              >
                <div className="flex flex-col min-w-0 pr-2">
                  <span className={`font-mono text-mono-sm ${selected ? 'text-primary' : 'text-on-surface'}`}>
                    {item.symbol}
                  </span>
                  <span className="font-body text-body-sm text-on-surface-variant truncate">
                    {item.name}
                  </span>
                </div>
                <div className="flex flex-col items-end tabular-nums shrink-0">
                  <PriceFlashCell
                    value={item.last_price}
                    formatted={formatMoney(item.last_price, item.currency)}
                    className="font-mono text-mono-sm text-on-surface"
                  />
                  <span className={`font-mono text-mono-xs ${pos ? 'text-bull' : 'text-bear'}`}>
                    {formatSignedPct(item.change_pct)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Center Panel (flex-1): 65% Chart + 35% Tabbed Blotter */}
      <section aria-label="Chart and Order Blotter" className="flex-1 min-w-0 flex flex-col gap-gutter-xs min-h-0">
        {/* Upper 65%: Ticker Header + Candlestick Chart */}
        <div className="bg-surface border border-border rounded-sm flex flex-col min-h-0" style={{ flex: '65 1 0%' }}>
          <header className="px-gutter-md py-2 border-b border-border flex flex-wrap items-center justify-between gap-gutter-md shrink-0">
            <div className="flex items-baseline gap-gutter-md flex-wrap">
              <div className="flex items-baseline gap-gutter-sm">
                <h1 className="font-headline text-headline-md text-on-surface">
                  {activeInst?.symbol || activeSymbol}
                </h1>
                <span className="font-body text-body-sm text-on-surface-variant">
                  • {activeInst?.name || ''} •
                </span>
                {activeInst && (
                  <>
                    <PriceFlashCell
                      value={activeInst.last_price}
                      formatted={formatMoney(activeInst.last_price, activeInst.currency)}
                      className="font-kpi text-kpi-md text-on-surface"
                    />
                    <span
                      className={`font-mono text-mono-sm tabular-nums ${
                        activeInst.change_pct >= 0 ? 'text-bull' : 'text-bear'
                      }`}
                    >
                      {formatSignedPct(activeInst.change_pct)}
                    </span>
                  </>
                )}
              </div>

              {activeInst && (
                <div className="flex items-center gap-gutter-md font-mono text-mono-xs text-on-surface-variant tabular-nums">
                  <span>
                    High <span className="text-on-surface">{formatNumber(activeInst.high_24h, 2)}</span>
                  </span>
                  <span>
                    Low <span className="text-on-surface">{formatNumber(activeInst.low_24h, 2)}</span>
                  </span>
                  <span>
                    Volume <span className="text-on-surface">{formatVolume(activeInst.volume_24h)}</span>
                  </span>
                  <span>
                    VWAP <span className="text-primary">{formatNumber(activeInst.vwap, 2)}</span>
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1" role="group" aria-label="Chart Timeframe">
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf}
                  type="button"
                  onClick={() => setTimeframe(tf)}
                  className={
                    timeframe === tf
                      ? 'px-2 py-0.5 rounded-sm bg-primary text-on-primary font-mono text-mono-xs'
                      : 'px-2 py-0.5 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-mono text-mono-xs'
                  }
                >
                  {tf}
                </button>
              ))}
            </div>
          </header>

          <div className="flex-1 p-gutter-xs bg-canvas min-h-0">
            <CandlestickChart candles={candles} height={0} />
          </div>
        </div>

        {/* Lower 35%: Tabbed Order Blotter */}
        <div className="bg-surface border border-border rounded-sm flex flex-col min-h-0" style={{ flex: '35 1 0%' }}>
          <div className="px-gutter-sm border-b border-border flex items-center gap-gutter-md bg-surface-elevated shrink-0" role="tablist">
            {(
              [
                ['open', `Open Orders (${openOrders.length})`],
                ['executed', `Executed Orders (${executedOrders.length})`],
                ['cancelled', `Cancelled Orders (${cancelledOrders.length})`],
                ['history', `Trade History (${trades.length})`],
              ] as [BlotterTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={blotterTab === key}
                onClick={() => setBlotterTab(key)}
                className={
                  blotterTab === key
                    ? 'py-2 px-1 border-b-2 border-primary font-label text-label-md text-on-surface'
                    : 'py-2 px-1 border-b-2 border-transparent font-label text-label-md text-on-surface-variant hover:text-on-surface'
                }
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-auto min-h-0">
            {blotterTab === 'open' && (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-surface z-10">
                  <tr className="border-b border-border">
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Order ID</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Time</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Type</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Price</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Status</th>
                    <th className="px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-[11px] tabular-nums">
                  {openOrders.map((o) => {
                    const pct = o.quantity > 0 ? Math.round((o.executed_qty / o.quantity) * 100) : 0;
                    return (
                      <tr key={o.order_id} className="hover:bg-surface-elevated">
                        <td className="px-2 py-1.5 text-on-surface-variant whitespace-nowrap">{o.order_id}</td>
                        <td className="px-2 py-1.5 text-on-surface-variant whitespace-nowrap">{formatTimestamp(o.created_at, false).slice(0, 8)}</td>
                        <td className="px-2 py-1.5 text-on-surface whitespace-nowrap">{o.symbol}</td>
                        <td className={`px-2 py-1.5 whitespace-nowrap ${o.side === 'BUY' ? 'text-bull' : 'text-bear'}`}>{o.side}</td>
                        <td className="px-2 py-1.5 text-on-surface-variant whitespace-nowrap">{o.order_type}</td>
                        <td className="px-2 py-1.5 text-on-surface text-right whitespace-nowrap">{formatNumber(o.remaining_qty)}</td>
                        <td className="px-2 py-1.5 text-on-surface text-right whitespace-nowrap">{formatMoney(o.limit_price, o.currency)}</td>
                        <td className="px-2 py-1.5 text-primary text-right whitespace-nowrap">
                          {o.status === 'PARTIALLY_FILLED' ? `PART (${pct}%)` : 'WORKING'}
                        </td>
                        <td className="px-2 py-1.5 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => handleCancelOrder(o.order_id)}
                            className="px-2 py-0.5 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:border-bear hover:text-bear font-label text-label-xs transition-colors duration-state-change"
                          >
                            Cancel
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {openOrders.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-3 py-4 text-center text-on-surface-variant">
                        No working orders.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {blotterTab === 'executed' && (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-surface">
                  <tr className="border-b border-border">
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Order ID</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Time</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Filled Qty</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Avg Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
                  {executedOrders.map((o) => (
                    <tr key={o.order_id} className="hover:bg-surface-elevated">
                      <td className="px-3 py-1.5 text-on-surface-variant">{o.order_id}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant">{formatTimestamp(o.updated_at, false)}</td>
                      <td className="px-3 py-1.5 text-on-surface">{o.symbol}</td>
                      <td className={`px-3 py-1.5 ${o.side === 'BUY' ? 'text-bull' : 'text-bear'}`}>{o.side}</td>
                      <td className="px-3 py-1.5 text-on-surface text-right">{formatNumber(o.executed_qty)}</td>
                      <td className="px-3 py-1.5 text-on-surface text-right">
                        {formatMoney(o.avg_fill_price || o.limit_price, o.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {blotterTab === 'cancelled' && (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-surface">
                  <tr className="border-b border-border">
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Order ID</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Time</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
                  {cancelledOrders.map((o) => (
                    <tr key={o.order_id} className="hover:bg-surface-elevated">
                      <td className="px-3 py-1.5 text-on-surface-variant">{o.order_id}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant">{formatTimestamp(o.updated_at, false)}</td>
                      <td className="px-3 py-1.5 text-on-surface">{o.symbol}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant">{o.side}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant text-right">{formatNumber(o.quantity)}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant text-right">{formatMoney(o.limit_price, o.currency)}</td>
                    </tr>
                  ))}
                  {cancelledOrders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-3 py-4 text-center text-on-surface-variant">
                        No cancelled orders in current session.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            )}

            {blotterTab === 'history' && (
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-surface">
                  <tr className="border-b border-border">
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Trade ID</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Time</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Price</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
                  {trades.slice(0, 15).map((t) => (
                    <tr key={t.trade_id} className="hover:bg-surface-elevated">
                      <td className="px-3 py-1.5 text-on-surface-variant">{t.trade_id}</td>
                      <td className="px-3 py-1.5 text-on-surface-variant">{formatTimestamp(t.executed_at, false)}</td>
                      <td className="px-3 py-1.5 text-on-surface">{t.symbol}</td>
                      <td className={`px-3 py-1.5 ${t.side === 'BUY' ? 'text-bull' : 'text-bear'}`}>{t.side}</td>
                      <td className="px-3 py-1.5 text-on-surface text-right">{formatNumber(t.quantity)}</td>
                      <td className="px-3 py-1.5 text-on-surface text-right">{formatMoney(t.execution_price, t.currency)}</td>
                      <td className="px-3 py-1.5 text-on-surface text-right">{formatMoney(t.total_value, t.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </section>

      {/* Right Panel (300px): Institutional Order Entry Ticket */}
      <aside
        aria-label="Order Entry Ticket"
        className="w-full lg:w-[300px] shrink-0 bg-surface border border-border rounded-sm p-gutter-md flex flex-col justify-between gap-gutter-md overflow-y-auto"
      >
        <div className="flex flex-col gap-gutter-md">
          <header className="flex items-center justify-between border-b border-border pb-gutter-sm">
            <h2 className="font-headline text-title-sm text-on-surface">Order Entry</h2>
            <span className="font-mono text-mono-xs text-primary">
              {activeInst?.symbol || activeSymbol} • {activeInst?.exchange || 'NASDAQ'}
            </span>
          </header>

          {/* Segmented BUY / SELL Toggle */}
          <div className="grid grid-cols-2 gap-1 p-1 bg-canvas border border-border rounded-sm" role="group">
            <button
              type="button"
              onClick={() => setSide('BUY')}
              className={
                side === 'BUY'
                  ? 'py-1.5 rounded-sm bg-bull text-on-bull font-label text-label-md uppercase transition-colors duration-state-change'
                  : 'py-1.5 rounded-sm bg-surface-elevated text-on-surface-variant hover:text-on-surface font-label text-label-md uppercase transition-colors duration-state-change'
              }
            >
              BUY
            </button>
            <button
              type="button"
              onClick={() => setSide('SELL')}
              className={
                side === 'SELL'
                  ? 'py-1.5 rounded-sm bg-bear text-on-bear font-label text-label-md uppercase transition-colors duration-state-change'
                  : 'py-1.5 rounded-sm bg-surface-elevated text-on-surface-variant hover:text-on-surface font-label text-label-md uppercase transition-colors duration-state-change'
              }
            >
              SELL
            </button>
          </div>

          {/* LIMIT / MARKET Tabs */}
          <div className="grid grid-cols-2 border-b border-border" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={orderType === 'LIMIT'}
              onClick={() => setOrderType('LIMIT')}
              className={
                orderType === 'LIMIT'
                  ? 'py-1.5 border-b-2 border-primary font-label text-label-xs text-on-surface uppercase'
                  : 'py-1.5 border-b-2 border-transparent font-label text-label-xs text-on-surface-variant hover:text-on-surface uppercase'
              }
            >
              LIMIT
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={orderType === 'MARKET'}
              onClick={() => setOrderType('MARKET')}
              className={
                orderType === 'MARKET'
                  ? 'py-1.5 border-b-2 border-primary font-label text-label-xs text-on-surface uppercase'
                  : 'py-1.5 border-b-2 border-transparent font-label text-label-xs text-on-surface-variant hover:text-on-surface uppercase'
              }
            >
              MARKET
            </button>
          </div>

          {/* Price Input */}
          <div className="flex flex-col gap-1">
            <label htmlFor="limit-price-input" className="font-label text-label-xs text-on-surface-variant uppercase">
              {orderType === 'LIMIT' ? `Limit Price (${currency})` : 'Execution Price'}
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-2.5 font-mono text-mono-sm text-on-surface-variant">
                {currencySymbol(currency)}
              </span>
              <input
                id="limit-price-input"
                type="text"
                disabled={orderType === 'MARKET'}
                value={orderType === 'MARKET' ? 'MARKET (NBBO)' : priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="w-full h-8 pl-6 pr-2.5 rounded-sm bg-surface-elevated border border-border font-mono text-mono-sm text-on-surface text-right tabular-nums disabled:opacity-60 focus:outline-none focus:border-primary"
              />
            </div>
          </div>

          {/* Quantity Input + Quick Pills */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="qty-input" className="font-label text-label-xs text-on-surface-variant uppercase">
                Quantity (Shares)
              </label>
              <span className="font-mono text-mono-xs text-on-surface-variant tabular-nums">
                {side === 'BUY' ? `Max: ${formatNumber(maxBuyQty)}` : `Held: ${formatNumber(heldQty)}`}
              </span>
            </div>
            <input
              id="qty-input"
              type="text"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value.replace(/[^\d]/g, ''))}
              className="w-full h-8 px-2.5 rounded-sm bg-surface-elevated border border-border font-mono text-mono-sm text-on-surface text-right tabular-nums focus:outline-none focus:border-primary"
            />
            <div className="grid grid-cols-4 gap-1">
              {[0.25, 0.5, 0.75, 1].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setQtyInput(String(Math.max(1, Math.floor(maxQty * pct))))}
                  className="py-1 rounded-sm bg-surface-elevated border border-border font-mono text-mono-xs text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors duration-state-change"
                >
                  {Math.round(pct * 100)}%
                </button>
              ))}
            </div>
          </div>

          {/* Pre-Trade Summary */}
          <div className="p-gutter-sm bg-canvas border border-border rounded-sm flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-xs text-on-surface-variant">Estimated Value</span>
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                {formatMoney(estValue, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="font-label text-label-xs text-on-surface-variant">Est. Fee (2 bps)</span>
              <span className="font-mono text-mono-xs text-on-surface-variant tabular-nums">
                {formatMoney(estFee, currency)}
              </span>
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-border">
              <span className="font-label text-label-xs text-on-surface-variant">Available Balance</span>
              <span className="font-mono text-mono-xs text-on-surface tabular-nums">
                {formatMoney(availableCashUsd, 'USD')}
              </span>
            </div>
          </div>

          {feedback && (
            <div
              className={
                feedback.kind === 'ok'
                  ? 'px-2.5 py-2 rounded-sm bg-bull-container border border-bull/40 font-mono text-mono-xs text-on-bull-container'
                  : 'px-2.5 py-2 rounded-sm bg-bear-container border border-bear/40 font-mono text-mono-xs text-on-bear-container'
              }
            >
              {feedback.msg}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-gutter-sm pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmitOrder}
            className={`w-full py-2.5 rounded-sm font-label text-label-md uppercase tracking-wide hover:opacity-90 disabled:opacity-50 transition-colors duration-state-change ${
              side === 'BUY' ? 'bg-bull text-on-bull' : 'bg-bear text-on-bear'
            }`}
          >
            {submitting ? 'ROUTING ORDER...' : `PLACE ${side} ORDER`}
          </button>
          <p className="font-mono text-mono-xs text-on-surface-variant text-center">
            SMART ORDER ROUTING • TIF: DAY
          </p>
        </div>
      </aside>
    </div>
  );
};
