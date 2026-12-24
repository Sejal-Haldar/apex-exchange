import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useExchangeStore } from '../../store/useExchangeStore';
import { formatMoney, formatSignedPct } from '../../utils/format';

const ROUTES = [
  { label: 'Overview / Trading Dashboard', path: '/', icon: 'dashboard', hint: 'Dashboard' },
  { label: 'Trading Terminal', path: '/trade', icon: 'swap_vert', hint: 'Execution' },
  { label: 'Order Book (Level 2)', path: '/order-book', icon: 'menu_book', hint: 'Depth' },
  { label: 'My Orders', path: '/my-orders', icon: 'receipt_long', hint: 'Blotter' },
  { label: 'Trade History', path: '/trade-history', icon: 'history', hint: 'Audit Log' },
  { label: 'Portfolio', path: '/portfolio', icon: 'account_balance_wallet', hint: 'Holdings' },
];

export const CommandPalette: React.FC = () => {
  const navigate = useNavigate();
  const open = useExchangeStore((s) => s.commandPaletteOpen);
  const setOpen = useExchangeStore((s) => s.setCommandPaletteOpen);
  const watchlist = useExchangeStore((s) => s.watchlist);
  const setSelectedSymbol = useExchangeStore((s) => s.setSelectedSymbol);
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useExchangeStore.getState().commandPaletteOpen);
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'SELECT'
      ) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === 'Escape' && useExchangeStore.getState().commandPaletteOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const filteredRoutes = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ROUTES;
    return ROUTES.filter(
      (r) => r.label.toLowerCase().includes(q) || r.hint.toLowerCase().includes(q)
    );
  }, [query]);

  const filteredSymbols = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return watchlist.slice(0, 6);
    return watchlist.filter(
      (i) =>
        i.symbol.toLowerCase().includes(q) ||
        i.name.toLowerCase().includes(q) ||
        i.exchange.toLowerCase().includes(q)
    );
  }, [query, watchlist]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 flex items-start justify-center pt-[14vh] px-4"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-xl bg-surface border border-border-subtle rounded-md overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 px-3 py-2.5 border-b border-border bg-surface-elevated">
          <span className="material-symbols-outlined text-[18px] text-primary">search</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to ticker (NVDA, AAPL, RELIANCE...) or workspace view..."
            className="w-full bg-transparent text-body-sm text-on-surface placeholder:text-on-surface-variant focus:outline-none font-body"
          />
          <kbd className="px-1.5 py-0.5 rounded-sm bg-canvas border border-border font-mono text-mono-xs text-on-surface-variant">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-border">
          {filteredSymbols.length > 0 && (
            <div className="py-1.5">
              <div className="px-3 py-1 font-label text-label-xs text-on-surface-variant uppercase">
                Instruments
              </div>
              {filteredSymbols.map((inst) => (
                <button
                  key={inst.symbol}
                  type="button"
                  onClick={() => {
                    setSelectedSymbol(inst.symbol);
                    setOpen(false);
                    navigate(`/trade?symbol=${inst.symbol}`);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-surface-elevated text-left transition-colors duration-state-change"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono text-mono-sm text-primary w-20">{inst.symbol}</span>
                    <span className="font-body text-body-sm text-on-surface">{inst.name}</span>
                    <span className="font-mono text-mono-xs text-on-surface-muted">{inst.exchange}</span>
                  </div>
                  <div className="flex items-center gap-2.5 font-mono text-mono-xs tabular-nums">
                    <span className="text-on-surface">{formatMoney(inst.last_price, inst.currency)}</span>
                    <span className={inst.change_pct >= 0 ? 'text-bull' : 'text-bear'}>
                      {formatSignedPct(inst.change_pct)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}

          {filteredRoutes.length > 0 && (
            <div className="py-1.5">
              <div className="px-3 py-1 font-label text-label-xs text-on-surface-variant uppercase">
                Workspaces
              </div>
              {filteredRoutes.map((route) => (
                <button
                  key={route.path}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate(route.path);
                  }}
                  className="w-full px-3 py-2 flex items-center justify-between hover:bg-surface-elevated text-left transition-colors duration-state-change"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="material-symbols-outlined text-[16px] text-on-surface-variant">
                      {route.icon}
                    </span>
                    <span className="font-label text-label-md text-on-surface">{route.label}</span>
                  </div>
                  <span className="font-mono text-mono-xs text-on-surface-variant">{route.hint}</span>
                </button>
              ))}
            </div>
          )}

          {filteredSymbols.length === 0 && filteredRoutes.length === 0 && (
            <div className="px-3 py-6 text-center font-mono text-mono-xs text-on-surface-variant">
              No matching tickers or commands.
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
