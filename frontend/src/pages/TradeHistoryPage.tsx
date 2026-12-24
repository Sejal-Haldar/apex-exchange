import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import type { TradeRecord, TradeSummary } from '../types/exchange';
import { formatMoney, formatNumber, formatTimestamp } from '../utils/format';
import { SideBadge } from '../components/shared/StatusBadge';

const RANGES = ['Today', '7D', '30D', 'YTD'] as const;

export const TradeHistoryPage: React.FC = () => {
  const [search, setSearch] = useState('');
  const [rangeKey, setRangeKey] = useState<string>('YTD');
  const [dateStr, setDateStr] = useState<string>('');
  const [side, setSide] = useState<string>('ALL');
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [summary, setSummary] = useState<TradeSummary>({
    trade_count: 0,
    total_volume: 0,
    gross_value_usd: 0,
    total_fees_usd: 0,
  });

  useEffect(() => {
    let active = true;
    api
      .getTrades({
        range: dateStr ? '' : rangeKey,
        side: side === 'ALL' ? '' : side,
        q: search.trim(),
        date: dateStr,
      })
      .then((res) => {
        if (active) {
          setTrades(res.trades);
          setSummary(res.summary);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rangeKey, dateStr, side, search]);

  const exportUrl = api.tradesExportUrl({
    range: dateStr ? '' : rangeKey,
    side: side === 'ALL' ? '' : side,
    q: search.trim(),
    date: dateStr,
  });

  return (
    <div className="flex-1 min-w-0 p-gutter-md flex flex-col gap-gutter-sm bg-canvas">
      {/* Top Toolbar */}
      <section className="bg-surface border border-border rounded-md px-gutter-md py-2.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="relative flex items-center">
            <span className="material-symbols-outlined text-[15px] text-on-surface-variant absolute left-2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Trade ID or Symbol..."
              aria-label="Search Trade ID or Symbol"
              className="w-48 h-7 pl-7 pr-2 rounded-sm bg-surface-elevated border border-border font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex items-center gap-1" role="group">
            {RANGES.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => {
                  setDateStr('');
                  setRangeKey(r);
                }}
                className={
                  !dateStr && rangeKey === r
                    ? 'px-2.5 py-1 rounded-sm bg-primary text-on-primary font-label text-label-xs uppercase transition-colors duration-state-change'
                    : 'px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-label text-label-xs uppercase transition-colors duration-state-change'
                }
              >
                {r}
              </button>
            ))}
          </div>

          <input
            type="date"
            value={dateStr}
            onChange={(e) => setDateStr(e.target.value)}
            aria-label="Select execution date"
            className="h-7 px-2 rounded-sm bg-surface-elevated border border-border font-mono text-mono-xs text-on-surface focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <select
            value={side}
            onChange={(e) => setSide(e.target.value)}
            aria-label="Filter by side"
            className="h-7 pl-2.5 pr-7 rounded-sm bg-surface-elevated border border-border font-label text-label-md text-on-surface focus:outline-none focus:border-primary"
          >
            <option value="ALL">Side: All</option>
            <option value="BUY">Side: BUY</option>
            <option value="SELL">Side: SELL</option>
          </select>

          <a
            href={exportUrl}
            download="apex_trade_history.csv"
            className="h-7 px-3 rounded-sm bg-surface-elevated border border-border text-on-surface hover:border-primary hover:text-primary inline-flex items-center gap-1.5 font-label text-label-md transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[15px]">download</span>
            <span>Export CSV</span>
          </a>
        </div>
      </section>

      {/* Slim #151B24 Summary Ribbon */}
      <section className="bg-surface-elevated border border-border rounded-sm px-gutter-md py-2 flex flex-wrap items-center justify-between gap-gutter-md font-mono text-mono-xs tabular-nums">
        <div className="flex flex-wrap items-center gap-gutter-md">
          <span className="text-on-surface">{summary.trade_count} Executed Trades</span>
          <span className="text-on-surface-variant">•</span>
          <span className="text-on-surface-variant">
            Volume: <span className="text-on-surface">{formatNumber(summary.total_volume)}</span>
          </span>
          <span className="text-on-surface-variant">•</span>
          <span className="text-on-surface-variant">
            Gross Value: <span className="text-primary">{formatMoney(summary.gross_value_usd, 'USD')}</span>
          </span>
          <span className="text-on-surface-variant">•</span>
          <span className="text-on-surface-variant">
            Fees (2 bps): <span className="text-on-surface">{formatMoney(summary.total_fees_usd, 'USD')}</span>
          </span>
        </div>
        <span className="text-on-surface-variant">AUDIT LEDGER • T+1 SETTLEMENT</span>
      </section>

      {/* Full-Width Audit Table */}
      <section className="flex-1 bg-surface border border-border rounded-md flex flex-col min-h-0">
        <div className="w-full overflow-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface-elevated z-10">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Trade ID</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Stock</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Buy/Sell</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Execution Price</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Quantity</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Total Value</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Execution Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
              {trades.map((t) => (
                <tr key={t.trade_id} className="hover:bg-surface-elevated transition-colors duration-state-change">
                  <td className="px-3 py-2 text-on-surface-variant">{t.trade_id}</td>
                  <td className="px-3 py-2 text-on-surface">{t.symbol}</td>
                  <td className="px-3 py-2">
                    <SideBadge side={t.side} />
                  </td>
                  <td className="px-3 py-2 text-on-surface text-right">
                    {formatMoney(t.execution_price, t.currency)}
                  </td>
                  <td className="px-3 py-2 text-on-surface text-right">{formatNumber(t.quantity)}</td>
                  <td className="px-3 py-2 text-on-surface text-right">
                    {formatMoney(t.total_value, t.currency)}
                  </td>
                  <td className="px-3 py-2 text-on-surface-variant text-right">
                    {formatTimestamp(t.executed_at)}
                  </td>
                </tr>
              ))}
              {trades.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-8 text-center text-on-surface-variant">
                    No trades match the selected filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="px-gutter-md py-2 border-t border-border bg-surface-elevated flex items-center justify-between font-mono text-mono-xs text-on-surface-variant">
          <span>SHOWING {trades.length} EXECUTED TRADES • TRADER-04</span>
          <span>FIX 4.4 EXECUTION REPORT LOG</span>
        </footer>
      </section>
    </div>
  );
};
