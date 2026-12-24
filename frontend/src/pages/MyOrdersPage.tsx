import React, { useMemo, useState } from 'react';
import { api } from '../services/api';
import { useExchangeStore } from '../store/useExchangeStore';
import { formatMoney, formatNumber, formatTimestamp } from '../utils/format';
import { StatusBadge } from '../components/shared/StatusBadge';

type StatusFilter = 'ALL' | 'OPEN' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELLED';

export const MyOrdersPage: React.FC = () => {
  const orders = useExchangeStore((s) => s.orders);
  const counts = useExchangeStore((s) => s.orderCounts);
  const refreshOrders = useExchangeStore((s) => s.refreshOrders);
  const refreshPortfolio = useExchangeStore((s) => s.refreshPortfolio);

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sideFilter, setSideFilter] = useState<string>('ALL');
  const [query, setQuery] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toUpperCase();
    return orders.filter((o) => {
      if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
      if (sideFilter !== 'ALL' && o.side !== sideFilter) return false;
      if (q && !o.symbol.toUpperCase().includes(q) && !o.order_id.toUpperCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [orders, statusFilter, sideFilter, query]);

  const handleCancelOne = async (orderId: string) => {
    try {
      await api.cancelOrder(orderId);
      await Promise.all([refreshOrders(), refreshPortfolio()]);
    } catch (err) {
      console.error('Cancel failed:', err);
    }
  };

  const handleCancelAll = async () => {
    setBusy(true);
    try {
      await api.cancelAllOrders();
      await Promise.all([refreshOrders(), refreshPortfolio()]);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { key: StatusFilter; label: string; count: number }[] = [
    { key: 'ALL', label: 'All', count: counts.ALL },
    { key: 'OPEN', label: 'Open', count: counts.OPEN },
    { key: 'PARTIALLY_FILLED', label: 'Partially Filled', count: counts.PARTIALLY_FILLED },
    { key: 'FILLED', label: 'Filled', count: counts.FILLED },
    { key: 'CANCELLED', label: 'Cancelled', count: counts.CANCELLED },
  ];

  const hasOpen = counts.OPEN + counts.PARTIALLY_FILLED > 0;

  return (
    <div className="flex-1 min-w-0 p-gutter-md flex flex-col gap-gutter-md bg-canvas">
      {/* Top Toolbar */}
      <section className="bg-surface border border-border rounded-md px-gutter-md py-2.5 flex flex-wrap items-center justify-between gap-gutter-md">
        <div className="flex flex-wrap items-center gap-1" role="tablist">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.key}
              onClick={() => setStatusFilter(tab.key)}
              className={
                statusFilter === tab.key
                  ? 'px-2.5 py-1 rounded-sm bg-primary text-on-primary font-label text-label-md transition-colors duration-state-change'
                  : 'px-2.5 py-1 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface font-label text-label-md transition-colors duration-state-change'
              }
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-gutter-sm">
          <div className="relative flex items-center">
            <span className="material-symbols-outlined text-[15px] text-on-surface-variant absolute left-2 pointer-events-none">
              search
            </span>
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Symbol or Order ID..."
              aria-label="Search symbol or order ID"
              className="w-48 h-7 pl-7 pr-2 rounded-sm bg-surface-elevated border border-border font-body text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none focus:border-primary"
            />
          </div>

          <select
            value={sideFilter}
            onChange={(e) => setSideFilter(e.target.value)}
            aria-label="Filter by side"
            className="h-7 pl-2.5 pr-7 rounded-sm bg-surface-elevated border border-border font-label text-label-md text-on-surface focus:outline-none focus:border-primary"
          >
            <option value="ALL">Side: All</option>
            <option value="BUY">Side: BUY</option>
            <option value="SELL">Side: SELL</option>
          </select>

          <button
            type="button"
            disabled={!hasOpen || busy}
            onClick={handleCancelAll}
            className="h-7 px-3 rounded-sm bg-surface-elevated border border-bear/50 text-on-bear-container hover:bg-bear-container disabled:opacity-40 font-label text-label-md transition-colors duration-state-change"
          >
            {busy ? 'Cancelling...' : 'Cancel All Open'}
          </button>
        </div>
      </section>

      {/* Orders Table */}
      <section className="flex-1 bg-surface border border-border rounded-md flex flex-col min-h-0">
        <div className="w-full overflow-auto flex-1">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 bg-surface-elevated z-10">
              <tr className="border-b border-border">
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Order ID</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Stock Symbol</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Order Type</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Side</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Order Qty</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Executed Qty</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Remaining Qty</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Limit Price</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Status</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase">Timestamp</th>
                <th className="px-3 py-2 font-label text-label-xs text-on-surface-variant uppercase text-right">Cancel</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono text-mono-xs tabular-nums">
              {filteredOrders.map((o) => {
                const canCancel = o.status === 'OPEN' || o.status === 'PARTIALLY_FILLED';
                return (
                  <tr key={o.order_id} className="hover:bg-surface-elevated transition-colors duration-state-change">
                    <td className="px-3 py-2 text-on-surface-variant">{o.order_id}</td>
                    <td className="px-3 py-2 text-on-surface">{o.symbol}</td>
                    <td className="px-3 py-2 text-on-surface-variant">{o.order_type}</td>
                    <td className={`px-3 py-2 ${o.side === 'BUY' ? 'text-bull' : 'text-on-bear-container'}`}>
                      {o.side}
                    </td>
                    <td className="px-3 py-2 text-on-surface text-right">{formatNumber(o.quantity)}</td>
                    <td
                      className={`px-3 py-2 text-right ${
                        o.status === 'FILLED'
                          ? 'text-bull'
                          : o.executed_qty > 0
                            ? 'text-on-amber-container'
                            : 'text-on-surface-variant'
                      }`}
                    >
                      {formatNumber(o.executed_qty)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${
                        o.remaining_qty > 0 ? 'text-on-surface' : 'text-on-surface-variant'
                      }`}
                    >
                      {formatNumber(o.remaining_qty)}
                    </td>
                    <td className="px-3 py-2 text-on-surface text-right">
                      {formatMoney(o.limit_price, o.currency)}
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="px-3 py-2 text-on-surface-variant">
                      {formatTimestamp(o.created_at)}
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canCancel ? (
                        <button
                          type="button"
                          aria-label={`Cancel order ${o.order_id}`}
                          onClick={() => handleCancelOne(o.order_id)}
                          className="inline-flex items-center justify-center w-6 h-6 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:border-bear hover:text-on-bear-container transition-colors duration-state-change"
                        >
                          <span className="material-symbols-outlined text-[14px]">close</span>
                        </button>
                      ) : (
                        <span className="text-on-surface-variant">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-3 py-8 text-center text-on-surface-variant">
                    No matching orders found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <footer className="px-gutter-md py-2 border-t border-border bg-surface-elevated flex items-center justify-between font-mono text-mono-xs text-on-surface-variant">
          <span>
            SHOWING {filteredOrders.length} OF {counts.ALL} SESSION ORDERS • TRADER-04
          </span>
          <span>AUTO-REFRESH: WS LIVE</span>
        </footer>
      </section>
    </div>
  );
};
