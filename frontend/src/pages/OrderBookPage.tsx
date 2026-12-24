import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { wsClient } from '../services/wsClient';
import { useExchangeStore } from '../store/useExchangeStore';
import { currencySymbol, formatMoney, formatNumber, formatTimestamp } from '../utils/format';
import { EChartBox } from '../components/shared/EChartBox';

const TICKS = [0.01, 0.05, 0.1];

export const OrderBookPage: React.FC = () => {
  const navigate = useNavigate();
  const watchlist = useExchangeStore((s) => s.watchlist);
  const orderBooks = useExchangeStore((s) => s.orderBooks);
  const tape = useExchangeStore((s) => s.tape);
  const fetchOrderBook = useExchangeStore((s) => s.fetchOrderBook);
  const setSelectedSymbol = useExchangeStore((s) => s.setSelectedSymbol);
  const setPrefillPrice = useExchangeStore((s) => s.setPrefillPrice);

  const [symbol, setSymbol] = useState<string>('AAPL');
  const [tick, setTick] = useState<number>(0.01);

  useEffect(() => {
    fetchOrderBook(symbol, tick, 15);
    const chBook = `orderbook:${symbol}`;
    const chTrades = `trades:${symbol}`;
    wsClient.subscribe([chBook, chTrades]);
    return () => {
      wsClient.unsubscribe([chBook, chTrades]);
    };
  }, [symbol, tick, fetchOrderBook]);

  // Re-fetch aggregated snapshot whenever tick size changes
  useEffect(() => {
    if (tick !== 0.01) {
      const id = window.setInterval(() => fetchOrderBook(symbol, tick, 15), 1200);
      return () => window.clearInterval(id);
    }
  }, [symbol, tick, fetchOrderBook]);

  const liveSnap = orderBooks[symbol];
  const inst = useMemo(() => watchlist.find((w) => w.symbol === symbol), [watchlist, symbol]);
  const currency = liveSnap?.currency || inst?.currency || 'USD';
  const cSym = currencySymbol(currency);

  const bids = liveSnap?.bids || [];
  const asks = liveSnap?.asks || [];
  const rowCount = Math.max(bids.length, asks.length, 15);
  const maxCum = Math.max(
    1,
    bids.length ? bids[bids.length - 1].cumulative_qty : 0,
    asks.length ? asks[asks.length - 1].cumulative_qty : 0
  );

  const bidPressure = liveSnap?.bid_pressure_pct ?? 50;
  const askPressure = Math.max(0, 100 - bidPressure);

  const liveTape = tape[symbol] || [];

  const depthChartOption = useMemo(() => {
    const bidsRev = [...bids].reverse();
    const bidPrices = bidsRev.map((b) => b.price.toFixed(2));
    const askPrices = asks.map((a) => a.price.toFixed(2));
    const xData = [...bidPrices, ...askPrices];
    const bidSeries = [
      ...bidsRev.map((b) => b.cumulative_qty),
      ...askPrices.map(() => null),
    ];
    const askSeries = [
      ...bidPrices.map(() => null),
      ...asks.map((a) => a.cumulative_qty),
    ];

    return {
      animation: false,
      backgroundColor: '#07090D',
      grid: { top: 20, right: 52, bottom: 26, left: 28 },
      tooltip: {
        trigger: 'axis',
        backgroundColor: '#151B24',
        borderColor: '#2D3137',
        textStyle: { color: '#DFE2EB', fontFamily: 'JetBrains Mono', fontSize: 11 },
      },
      xAxis: {
        type: 'category',
        boundaryGap: false,
        data: xData,
        axisLine: { lineStyle: { color: '#1F2937' } },
        axisLabel: { color: '#8D9199', fontFamily: 'JetBrains Mono', fontSize: 10, hideOverlap: true, margin: 8 },
      },
      yAxis: {
        type: 'value',
        position: 'right',
        splitLine: { lineStyle: { color: '#1F2937' } },
        axisLabel: {
          color: '#8D9199',
          fontFamily: 'JetBrains Mono',
          fontSize: 10,
          formatter: (val: number) => (val >= 1000 ? `${Math.round(val / 1000)}K` : String(val)),
        },
      },
      series: [
        {
          name: 'Bids',
          type: 'line',
          step: 'end',
          symbol: 'none',
          lineStyle: { color: '#00C875', width: 1.5 },
          areaStyle: { color: 'rgba(0, 200, 117, 0.18)' },
          data: bidSeries,
        },
        {
          name: 'Asks',
          type: 'line',
          step: 'start',
          symbol: 'none',
          lineStyle: { color: '#F23645', width: 1.5 },
          areaStyle: { color: 'rgba(242, 54, 69, 0.18)' },
          data: askSeries,
        },
      ],
    };
  }, [bids, asks]);

  const jumpToPrice = (price: number) => {
    setSelectedSymbol(symbol);
    setPrefillPrice(price.toFixed(2));
    navigate(`/trade?symbol=${symbol}&price=${price.toFixed(2)}`);
  };

  return (
    <div className="h-[calc(100vh-44px)] overflow-hidden p-gutter-xs flex flex-col gap-gutter-xs bg-canvas">
      {/* Top Telemetry Bar */}
      <section className="bg-surface border border-border rounded-sm px-gutter-md py-2 flex flex-wrap items-center justify-between gap-gutter-md shrink-0">
        <div className="flex flex-wrap items-center gap-gutter-lg">
          <div className="flex items-center gap-gutter-sm">
            <label htmlFor="l2-ticker-select" className="font-label text-label-xs text-on-surface-variant uppercase">
              Instrument
            </label>
            <select
              id="l2-ticker-select"
              value={symbol}
              onChange={(e) => setSymbol(e.target.value)}
              className="h-7 pl-2.5 pr-7 rounded-sm bg-surface-elevated border border-primary font-mono text-mono-sm text-on-surface focus:outline-none"
            >
              {(watchlist.length > 0
                ? watchlist
                : [
                    { symbol: 'AAPL', name: 'Apple Inc.' },
                    { symbol: 'NVDA', name: 'NVIDIA Corp.' },
                    { symbol: 'MSFT', name: 'Microsoft Corp.' },
                  ]
              ).map((i) => (
                <option key={i.symbol} value={i.symbol}>
                  {i.symbol} • {i.name}
                </option>
              ))}
            </select>
            <span className="px-1.5 py-0.5 rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-xs">
              L2 BOOK
            </span>
          </div>

          <span className="h-4 w-px bg-border" aria-hidden="true" />

          <div className="flex flex-wrap items-center gap-gutter-lg font-mono text-mono-xs tabular-nums">
            <div className="flex items-center gap-1.5">
              <span className="font-label text-label-xs text-on-surface-variant uppercase">
                Bid-Ask Spread:
              </span>
              <span className="text-on-surface">
                {cSym}{(liveSnap?.spread ?? 0.02).toFixed(2)} ({(liveSnap?.spread_bps ?? 0.85).toFixed(2)} bps)
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-label text-label-xs text-on-surface-variant uppercase">
                Mid-Price:
              </span>
              <span className="text-primary">
                {formatMoney(liveSnap?.mid_price ?? inst?.last_price ?? 0, currency)}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-label text-label-xs text-on-surface-variant uppercase">
                Engine Latency:
              </span>
              <span className="text-bull">
                {(liveSnap?.latency_ms ?? 0.42).toFixed(2)}ms ({liveSnap?.engine_backend === 'cpp20' ? 'C++20' : 'FIFO'})
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-gutter-sm">
          <span className="font-label text-label-xs text-on-surface-variant uppercase">Tick Size</span>
          <div className="flex items-center gap-1" role="group">
            {TICKS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTick(t)}
                className={
                  tick === t
                    ? 'px-2 py-0.5 rounded-sm bg-primary text-on-primary font-mono text-mono-xs'
                    : 'px-2 py-0.5 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-mono text-mono-xs'
                }
              >
                {t.toFixed(2)}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Main 60/40 Split */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[3fr_2fr] gap-gutter-xs">
        {/* Left (60%): Dual-Column Symmetric L2 Book */}
        <section className="bg-surface border border-border rounded-sm flex flex-col min-h-0">
          <header className="px-gutter-md py-2 border-b border-border flex items-center justify-between shrink-0">
            <h1 className="font-headline text-title-sm text-on-surface">
              Level 2 Matching Engine — {symbol}
            </h1>
            <div className="flex items-center gap-gutter-md font-mono text-mono-xs">
              <span className="text-bull">BIDS (BUY ORDERS)</span>
              <span className="text-on-surface-variant">|</span>
              <span className="text-on-bear-container">ASKS (SELL ORDERS)</span>
            </div>
          </header>

          <div className="grid grid-cols-2 border-b border-border bg-surface-elevated shrink-0">
            <div className="grid grid-cols-4 px-2 py-1.5 border-r border-border font-label text-label-xs text-on-surface-variant uppercase">
              <span>Cumul. Qty</span>
              <span className="text-right"># Orders</span>
              <span className="text-right">Qty</span>
              <span className="text-right text-bull">Bid Price</span>
            </div>
            <div className="grid grid-cols-4 px-2 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">
              <span className="text-on-bear-container">Ask Price</span>
              <span className="text-right">Qty</span>
              <span className="text-right"># Orders</span>
              <span className="text-right">Cumul. Qty</span>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border font-mono text-mono-xs tabular-nums min-h-0">
            {Array.from({ length: rowCount }).map((_, idx) => {
              const b = bids[idx];
              const a = asks[idx];
              const bPct = b ? Math.round((b.cumulative_qty / maxCum) * 100) : 0;
              const aPct = a ? Math.round((a.cumulative_qty / maxCum) * 100) : 0;
              return (
                <div key={idx} className="grid grid-cols-2 hover:bg-surface-elevated/60">
                  {/* Bid side */}
                  <button
                    type="button"
                    disabled={!b}
                    onClick={() => b && jumpToPrice(b.price)}
                    title={b ? `Trade ${symbol} @ ${cSym}${b.price.toFixed(2)}` : undefined}
                    className="relative grid grid-cols-4 px-2 py-1.5 border-r border-border overflow-hidden text-left disabled:opacity-40 cursor-pointer"
                  >
                    <div
                      className="absolute inset-y-0 right-0 bg-bull/15 pointer-events-none"
                      style={{ width: `${bPct}%` }}
                    />
                    <span className="relative z-10 text-on-surface-variant">
                      {b ? formatNumber(b.cumulative_qty) : '—'}
                    </span>
                    <span className="relative z-10 text-right text-on-surface-variant">
                      {b ? b.order_count : '—'}
                    </span>
                    <span className="relative z-10 text-right text-on-surface">
                      {b ? formatNumber(b.qty) : '—'}
                    </span>
                    <span className="relative z-10 text-right text-bull">
                      {b ? `${cSym}${b.price.toFixed(2)}` : '—'}
                    </span>
                  </button>

                  {/* Ask side */}
                  <button
                    type="button"
                    disabled={!a}
                    onClick={() => a && jumpToPrice(a.price)}
                    title={a ? `Trade ${symbol} @ ${cSym}${a.price.toFixed(2)}` : undefined}
                    className="relative grid grid-cols-4 px-2 py-1.5 overflow-hidden text-left disabled:opacity-40 cursor-pointer"
                  >
                    <div
                      className="absolute inset-y-0 left-0 bg-bear/15 pointer-events-none"
                      style={{ width: `${aPct}%` }}
                    />
                    <span className="relative z-10 text-on-bear-container">
                      {a ? `${cSym}${a.price.toFixed(2)}` : '—'}
                    </span>
                    <span className="relative z-10 text-right text-on-surface">
                      {a ? formatNumber(a.qty) : '—'}
                    </span>
                    <span className="relative z-10 text-right text-on-surface-variant">
                      {a ? a.order_count : '—'}
                    </span>
                    <span className="relative z-10 text-right text-on-surface-variant">
                      {a ? formatNumber(a.cumulative_qty) : '—'}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>

          <footer className="px-gutter-md py-2 border-t border-border bg-surface-elevated flex flex-col gap-1.5 shrink-0">
            <div className="flex items-center justify-between font-mono text-mono-xs tabular-nums">
              <span className="text-bull">
                BID PRESSURE {bidPressure.toFixed(1)}% ({formatNumber(liveSnap?.total_bid_qty ?? 0)} sh)
              </span>
              <span className="text-on-surface-variant">BOOK IMBALANCE</span>
              <span className="text-on-bear-container">
                {askPressure.toFixed(1)}% ({formatNumber(liveSnap?.total_ask_qty ?? 0)} sh) ASK PRESSURE
              </span>
            </div>
            <div className="w-full h-1.5 bg-canvas rounded-sm overflow-hidden flex">
              <div className="bg-bull h-full transition-[width] duration-150" style={{ width: `${bidPressure}%` }} />
              <div className="bg-bear h-full transition-[width] duration-150" style={{ width: `${askPressure}%` }} />
            </div>
          </footer>
        </section>

        {/* Right (40%): Stacked Depth Chart + Time & Sales */}
        <div className="flex flex-col gap-gutter-xs min-h-0">
          <section className="bg-surface border border-border rounded-sm flex flex-col min-h-0" style={{ flex: '52 1 0%' }}>
            <header className="px-gutter-md py-2 border-b border-border flex items-center justify-between shrink-0">
              <h2 className="font-headline text-title-sm text-on-surface">Market Depth</h2>
              <span className="font-mono text-mono-xs text-on-surface-variant">CUMULATIVE VOLUME</span>
            </header>
            <div className="flex-1 p-gutter-xs bg-canvas min-h-0">
              <EChartBox option={depthChartOption} />
            </div>
          </section>

          <section className="bg-surface border border-border rounded-sm flex flex-col min-h-0" style={{ flex: '48 1 0%' }}>
            <header className="px-gutter-md py-2 border-b border-border flex items-center justify-between shrink-0">
              <h2 className="font-headline text-title-sm text-on-surface">Time &amp; Sales</h2>
              <span className="font-mono text-mono-xs text-bull">
                LIVE TAPE • {liveSnap?.exchange || inst?.exchange || 'NSDQ'}
              </span>
            </header>
            <div className="flex-1 overflow-y-auto min-h-0">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 bg-surface-elevated">
                  <tr className="border-b border-border">
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase">Time</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Price</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Side</th>
                    <th className="px-3 py-1.5 font-label text-label-xs text-on-surface-variant uppercase text-right">Venue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
                  {liveTape.map((tk, i) => (
                    <tr key={`${tk.trade_id}-${i}`} className="hover:bg-surface-elevated">
                      <td className="px-3 py-1.5 text-on-surface-variant">{formatTimestamp(tk.executed_at, false)}</td>
                      <td className={`px-3 py-1.5 text-right ${tk.side === 'BUY' ? 'text-bull' : 'text-on-bear-container'}`}>
                        {formatMoney(tk.price, tk.currency)}
                      </td>
                      <td className="px-3 py-1.5 text-on-surface text-right">{formatNumber(tk.quantity)}</td>
                      <td className={`px-3 py-1.5 text-right ${tk.side === 'BUY' ? 'text-bull' : 'text-on-bear-container'}`}>
                        {tk.side}
                      </td>
                      <td className="px-3 py-1.5 text-on-surface-variant text-right">{tk.venue}</td>
                    </tr>
                  ))}
                  {liveTape.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-3 py-6 text-center text-on-surface-variant">
                        Streaming live {symbol} executions...
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
