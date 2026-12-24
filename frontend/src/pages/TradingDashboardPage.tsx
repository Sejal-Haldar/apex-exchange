import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useExchangeStore } from '../store/useExchangeStore';
import type { Candle, Timeframe } from '../types/exchange';
import {
  formatMoney,
  formatNumber,
  formatSignedMoney,
  formatSignedPct,
  formatTimestamp,
  formatVolume,
} from '../utils/format';
import { CandlestickChart } from '../components/shared/CandlestickChart';
import { PriceFlashCell } from '../components/shared/PriceFlashCell';
import { Sparkline } from '../components/shared/Sparkline';
import { SideBadge } from '../components/shared/StatusBadge';

const FEATURED_SYMBOLS = ['NVDA', 'AAPL', 'MSFT', 'RELIANCE', 'TCS', 'HDFCBANK'];
const TIMEFRAMES: Timeframe[] = ['1D', '1W', '1M', '3M', '1Y'];

export const TradingDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const indices = useExchangeStore((s) => s.indices);
  const watchlist = useExchangeStore((s) => s.watchlist);
  const portfolio = useExchangeStore((s) => s.portfolio);
  const trades = useExchangeStore((s) => s.trades);
  const setSelectedSymbol = useExchangeStore((s) => s.setSelectedSymbol);

  const [chartSymbol, setChartSymbol] = useState<string>('NVDA');
  const [timeframe, setTimeframe] = useState<Timeframe>('1D');
  const [candles, setCandles] = useState<Candle[]>([]);

  useEffect(() => {
    let active = true;
    api
      .getCandles(chartSymbol, timeframe)
      .then((res) => {
        if (active) setCandles(res.candles);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [chartSymbol, timeframe]);

  const activeInst = useMemo(
    () => watchlist.find((i) => i.symbol === chartSymbol) || watchlist[0] || null,
    [watchlist, chartSymbol]
  );

  const featuredWatchlist = useMemo(() => {
    const map = new Map(watchlist.map((w) => [w.symbol, w]));
    const picked = FEATURED_SYMBOLS.map((s) => map.get(s)).filter(Boolean);
    return picked.length > 0 ? picked : watchlist.slice(0, 6);
  }, [watchlist]);

  const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;
  const recentTrades = trades.slice(0, 6);

  return (
    <div className="flex-1 min-w-0 p-gutter-md flex flex-col gap-gutter-md bg-canvas">
      {/* Row 1: 4 Market Index KPI Cards with Mini Sparklines */}
      <section aria-label="Global Market Indices" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        {(indices.length > 0
          ? indices
          : [
              { symbol: 'NIFTY 50', last_price: 24812.4, change_pct: 0.58, sparkline: [24670, 24695, 24680, 24745, 24725, 24780, 24772, 24812] },
              { symbol: 'SENSEX', last_price: 81420.15, change_pct: 0.51, sparkline: [81010, 80985, 81120, 81095, 81260, 81235, 81365, 81420] },
              { symbol: 'NASDAQ', last_price: 19642.8, change_pct: -0.43, sparkline: [19728, 19712, 19720, 19688, 19694, 19665, 19670, 19643] },
              { symbol: 'S&P 500', last_price: 6048.25, change_pct: 0.31, sparkline: [6030, 6034, 6032, 6038, 6044, 6042, 6046, 6048] },
            ]
        ).map((idx) => {
          const pos = idx.change_pct >= 0;
          return (
            <article
              key={idx.symbol}
              className="h-full bg-surface border border-border rounded-md p-gutter-md flex items-center justify-between gap-gutter-sm"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-gutter-sm">
                  <h2 className="font-label text-label-xs text-on-surface-variant uppercase">
                    {idx.symbol}
                  </h2>
                  <span className={`font-mono text-mono-xs tabular-nums ${pos ? 'text-bull' : 'text-bear'}`}>
                    ({formatSignedPct(idx.change_pct)})
                  </span>
                </div>
                <p className="font-kpi text-kpi-md text-on-surface tabular-nums">
                  {formatNumber(idx.last_price, 2)}
                </p>
              </div>
              <Sparkline data={idx.sparkline || []} positive={pos} />
            </article>
          );
        })}
      </section>

      {/* Row 2: 4 Live Portfolio KPI Cards */}
      <section aria-label="Portfolio Summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md items-stretch">
        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">
            Total Portfolio Value
          </h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.total_value_usd ?? 1482465.0, 'USD')}
          </p>
        </article>

        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">
            Available Balance
          </h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.available_cash_usd ?? 264012.0, 'USD')}
          </p>
        </article>

        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">
            Invested Amount
          </h2>
          <p className="font-kpi text-kpi-lg text-on-surface tabular-nums">
            {formatMoney(portfolio?.invested_value_usd ?? 1218453.0, 'USD')}
          </p>
        </article>

        <article className="h-full bg-surface border border-border rounded-md p-gutter-md flex flex-col justify-between gap-1">
          <h2 className="font-label text-label-xs text-on-surface-variant uppercase">
            Daily P&amp;L
          </h2>
          <div className="flex items-baseline gap-gutter-sm flex-wrap">
            <p
              className={`font-kpi text-kpi-lg tabular-nums ${
                (portfolio?.day_pnl_usd ?? 18432.5) >= 0 ? 'text-bull' : 'text-bear'
              }`}
            >
              {formatSignedMoney(portfolio?.day_pnl_usd ?? 18432.5, 'USD')}
            </p>
            <span
              className={`font-mono text-mono-sm tabular-nums ${
                (portfolio?.day_pnl_pct ?? 1.26) >= 0 ? 'text-bull' : 'text-bear'
              }`}
            >
              ({formatSignedPct(portfolio?.day_pnl_pct ?? 1.26)})
            </span>
          </div>
        </article>
      </section>

      {/* Row 3: 60%/40% Split — Candlestick Chart + Market Watchlist */}
      <section aria-label="Chart and Watchlist" className="grid grid-cols-1 lg:grid-cols-[12fr_8fr] gap-gutter-md items-stretch">
        {/* Left Panel (65%): TradingView Lightweight-Charts Candlestick + Volume */}
        <article className="bg-surface border border-border rounded-md p-gutter-md flex flex-col gap-gutter-sm">
          <header className="flex flex-wrap items-center justify-between gap-gutter-sm border-b border-border pb-gutter-sm">
            <div className="flex items-baseline gap-gutter-md flex-wrap">
              <div className="flex items-center gap-gutter-sm">
                <h2 className="font-headline text-headline-md text-on-surface">
                  {activeInst?.symbol || chartSymbol}
                </h2>
                <span className="font-body text-body-sm text-on-surface-variant">
                  {activeInst ? `${activeInst.name} • ${activeInst.exchange}` : 'Loading...'}
                </span>
              </div>
              {activeInst && (
                <div className="flex items-baseline gap-gutter-sm">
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
                    ({formatSignedPct(activeInst.change_pct)})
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
                      ? 'px-2.5 py-1 rounded-sm bg-primary text-on-primary font-mono text-mono-xs transition-colors duration-state-change'
                      : 'px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-mono text-mono-xs transition-colors duration-state-change'
                  }
                >
                  {tf}
                </button>
              ))}
            </div>
          </header>

          {/* OHLCV Strip */}
          <div className="flex flex-wrap items-center gap-gutter-lg font-mono text-mono-xs text-on-surface-variant tabular-nums">
            <span>
              O <span className="text-on-surface">{formatNumber(lastBar?.open ?? activeInst?.open_price ?? 0, 2)}</span>
            </span>
            <span>
              H <span className="text-on-surface">{formatNumber(activeInst?.high_24h ?? lastBar?.high ?? 0, 2)}</span>
            </span>
            <span>
              L <span className="text-on-surface">{formatNumber(activeInst?.low_24h ?? lastBar?.low ?? 0, 2)}</span>
            </span>
            <span>
              C{' '}
              <span className={(activeInst?.change_pct ?? 0) >= 0 ? 'text-bull' : 'text-bear'}>
                {formatNumber(activeInst?.last_price ?? lastBar?.close ?? 0, 2)}
              </span>
            </span>
            <span>
              VOL <span className="text-on-surface">{formatVolume(activeInst?.volume_24h ?? 0)}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setSelectedSymbol(chartSymbol);
                navigate(`/trade?symbol=${chartSymbol}`);
              }}
              className="ml-auto px-2 py-0.5 rounded-sm bg-surface-elevated border border-border text-primary hover:border-primary font-label text-label-xs uppercase transition-colors duration-state-change"
            >
              Trade {chartSymbol} →
            </button>
          </div>

          <div className="w-full h-[270px] bg-canvas border border-border rounded-sm overflow-hidden">
            <CandlestickChart candles={candles} height={268} />
          </div>
        </article>

        {/* Right Panel (35%): Dense Market Watchlist */}
        <article className="bg-surface border border-border rounded-md flex flex-col">
          <header className="px-3 py-2.5 border-b border-border flex items-center justify-between">
            <h2 className="font-headline text-title-sm text-on-surface">Market Watchlist</h2>
            <span className="font-mono text-mono-xs text-on-surface-variant">
              {featuredWatchlist.length} INSTRUMENTS
            </span>
          </header>

          <div className="w-full overflow-x-auto flex-1">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border bg-surface-elevated">
                  <th className="px-2 py-2 font-label text-label-xs text-on-surface-variant uppercase">Symbol</th>
                  <th className="px-1.5 py-2 font-label text-label-xs text-on-surface-variant uppercase">Company</th>
                  <th className="px-1.5 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Price</th>
                  <th className="px-1.5 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Chg</th>
                  <th className="px-1.5 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">% Chg</th>
                  <th className="px-2 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Vol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {featuredWatchlist.map((item) => {
                  if (!item) return null;
                  const active = item.symbol === chartSymbol;
                  const pos = item.change_pct >= 0;
                  return (
                    <tr
                      key={item.symbol}
                      onClick={() => setChartSymbol(item.symbol)}
                      onDoubleClick={() => {
                        setSelectedSymbol(item.symbol);
                        navigate(`/trade?symbol=${item.symbol}`);
                      }}
                      title="Click to chart • Double-click to trade"
                      className={`cursor-pointer transition-colors duration-state-change ${
                        active ? 'bg-surface-elevated/80' : 'hover:bg-surface-elevated'
                      }`}
                    >
                      <td className={`px-2 py-2 font-mono text-[11.5px] ${active ? 'text-primary' : 'text-on-surface'}`}>
                        {item.symbol}
                      </td>
                      <td className="px-1.5 py-2 font-body text-[11.5px] text-on-surface-variant truncate max-w-[92px]">
                        {item.name}
                      </td>
                      <td className="px-1.5 py-2 font-mono text-[11.5px] text-on-surface text-right tabular-nums whitespace-nowrap">
                        <PriceFlashCell value={item.last_price} formatted={formatMoney(item.last_price, item.currency)} />
                      </td>
                      <td className={`px-1.5 py-2 font-mono text-[11.5px] text-right tabular-nums whitespace-nowrap ${pos ? 'text-bull' : 'text-bear'}`}>
                        {formatSignedMoney(item.change, item.currency)}
                      </td>
                      <td className={`px-1.5 py-2 font-mono text-[11.5px] text-right tabular-nums whitespace-nowrap ${pos ? 'text-bull' : 'text-bear'}`}>
                        {formatSignedPct(item.change_pct)}
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-on-surface-variant text-right tabular-nums whitespace-nowrap">
                        {formatVolume(item.volume_24h)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="px-3 py-1.5 border-t border-border bg-surface-elevated/50 font-mono text-mono-xs text-on-surface-muted flex justify-between">
            <span>CLICK: LOAD CHART</span>
            <span>DBL-CLICK: TERMINAL</span>
          </div>
        </article>
      </section>

      {/* Row 4: Full-Width Recent Transactions Table */}
      <section aria-label="Recent Transactions" className="bg-surface border border-border rounded-md flex flex-col">
        <header className="px-3 py-2.5 border-b border-border flex items-center justify-between">
          <h2 className="font-headline text-title-sm text-on-surface">Recent Transactions</h2>
          <span className="font-mono text-mono-xs text-on-surface-variant">
            SESSION FILLS • TRADER-04
          </span>
        </header>

        <div className="w-full overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-border bg-surface-elevated">
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Timestamp</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Stock</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Qty</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Execution Price</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Total Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recentTrades.map((t) => (
                <tr key={t.trade_id} className="hover:bg-surface-elevated transition-colors duration-state-change">
                  <td className="px-3 py-2 font-mono text-mono-xs text-on-surface-variant tabular-nums">
                    {formatTimestamp(t.executed_at)}
                  </td>
                  <td className="px-3 py-2 font-mono text-mono-sm text-on-surface font-semibold">
                    {t.symbol}
                  </td>
                  <td className="px-3 py-2">
                    <SideBadge side={t.side} />
                  </td>
                  <td className="px-3 py-2 font-mono text-mono-sm text-on-surface text-right tabular-nums">
                    {formatNumber(t.quantity)}
                  </td>
                  <td className="px-3 py-2 font-mono text-mono-sm text-on-surface text-right tabular-nums">
                    {formatMoney(t.execution_price, t.currency)}
                  </td>
                  <td className="px-3 py-2 font-mono text-mono-sm text-on-surface text-right tabular-nums">
                    {formatMoney(t.total_value, t.currency)}
                  </td>
                </tr>
              ))}
              {recentTrades.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-3 py-6 text-center font-mono text-mono-xs text-on-surface-variant">
                    No executed transactions yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
