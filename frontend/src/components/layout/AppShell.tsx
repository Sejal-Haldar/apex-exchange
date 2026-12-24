import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useExchangeStore } from '../../store/useExchangeStore';
import { CommandPalette } from '../shared/CommandPalette';
import { NotificationPanel } from '../shared/NotificationPanel';

interface NavItem {
  label: string;
  to: string;
  icon: string;
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Overview', to: '/', icon: 'dashboard' },
  { label: 'Markets', to: '/', icon: 'candlestick_chart' },
  { label: 'Trade', to: '/trade', icon: 'swap_vert' },
  { label: 'Order Book', to: '/order-book', icon: 'menu_book' },
  { label: 'My Orders', to: '/my-orders', icon: 'receipt_long' },
  { label: 'Trade History', to: '/trade-history', icon: 'history' },
  { label: 'Portfolio', to: '/portfolio', icon: 'account_balance_wallet' },
  { label: 'Analytics', to: '/portfolio', icon: 'monitoring' },
  { label: 'Settings', to: '/', icon: 'settings' },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const wsStatus = useExchangeStore((s) => s.wsStatus);
  const latencyMs = useExchangeStore((s) => s.latencyMs);
  const setCommandPaletteOpen = useExchangeStore((s) => s.setCommandPaletteOpen);
  const notificationsOpen = useExchangeStore((s) => s.notificationsOpen);
  const setNotificationsOpen = useExchangeStore((s) => s.setNotificationsOpen);
  const unreadCount = useExchangeStore((s) => s.notifications.filter((n) => !n.read).length);

  const isCompactRoute =
    location.pathname.startsWith('/trade') && !location.pathname.startsWith('/trade-history')
      ? true
      : location.pathname.startsWith('/order-book');

  const [collapsed, setCollapsed] = useState<boolean>(isCompactRoute);

  useEffect(() => {
    setCollapsed(isCompactRoute);
  }, [isCompactRoute]);

  const isActive = (item: NavItem) => {
    if (item.label === 'Overview') return location.pathname === '/';
    if (item.label === 'Trade') return location.pathname === '/trade';
    if (item.label === 'Order Book') return location.pathname === '/order-book';
    if (item.label === 'My Orders') return location.pathname === '/my-orders';
    if (item.label === 'Trade History') return location.pathname === '/trade-history';
    if (item.label === 'Portfolio') return location.pathname === '/portfolio';
    return false;
  };

  const isLive = wsStatus === 'connected';

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-on-canvas">
      {/* Persistent 44px TopBar */}
      <header className="h-11 shrink-0 bg-surface border-b border-border px-gutter-md flex items-center justify-between gap-gutter-lg z-20 sticky top-0">
        <div className="flex items-center gap-gutter-md">
          <Link
            to="/"
            className="flex items-center gap-gutter-sm text-on-surface hover:text-primary transition-colors duration-state-change"
          >
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className="shrink-0">
              <rect x="1" y="1" width="18" height="18" rx="2" stroke="#00B8D9" strokeWidth="1.5" />
              <path d="M5 14L9 6L12 11L15 6" stroke="#00C875" strokeWidth="1.5" strokeLinecap="square" />
            </svg>
            <span className="font-headline text-title-sm tracking-wider text-on-surface uppercase">
              APEX EXCHANGE
            </span>
          </Link>
          <span className="h-4 w-px bg-border hidden xl:block" aria-hidden="true" />
          <span className="font-label text-label-xs text-on-surface-variant hidden xl:inline">
            Precision Trading. Engineered Performance.
          </span>
        </div>

        <div className="flex-1 max-w-md">
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="w-full h-7 px-gutter-sm rounded-sm bg-surface-elevated border border-border flex items-center justify-between gap-gutter-sm text-on-surface-variant hover:border-primary focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary transition-colors duration-state-change"
          >
            <span className="flex items-center gap-gutter-sm">
              <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                search
              </span>
              <span className="font-body text-body-sm text-on-surface-variant truncate">
                Search ticker, ISIN, or command...
              </span>
            </span>
            <kbd className="px-1.5 py-0.5 rounded-sm bg-canvas border border-border font-mono text-mono-xs text-on-surface-variant shrink-0">
              ⌘K
            </kbd>
          </button>
        </div>

        <div className="flex items-center gap-gutter-md shrink-0">
          <span
            role="status"
            className={
              isLive
                ? 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-bull-container text-on-bull-container border border-bull/30 font-mono text-mono-xs tabular-nums'
                : 'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm bg-amber-container text-on-amber-container border border-amber/30 font-mono text-mono-xs tabular-nums'
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-bull' : 'bg-amber animate-pulse'}`}
              aria-hidden="true"
            />
            <span>
              {isLive ? `MARKET OPEN • ${latencyMs.toFixed(1)}ms` : 'RECONNECTING • FIX'}
            </span>
          </span>

          <button
            type="button"
            aria-label="Notifications"
            onClick={() => setNotificationsOpen(!notificationsOpen)}
            className="relative inline-flex items-center justify-center w-7 h-7 rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors duration-state-change"
          >
            <span className="material-symbols-outlined text-[16px]">notifications</span>
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true" />
            )}
          </button>

          <div className="flex items-center gap-gutter-sm pl-gutter-sm border-l border-border">
            <div className="w-6 h-6 rounded-sm bg-primary-container border border-primary/40 flex items-center justify-center">
              <span className="font-mono text-mono-xs text-on-primary-container">T4</span>
            </div>
            <span className="font-mono text-mono-xs text-on-surface hidden sm:inline">TRADER-04</span>
          </div>
        </div>
      </header>

      {/* Body Shell: Adaptive Sidebar + Main Content */}
      <div className="flex flex-1 min-h-0">
        <aside
          style={{ width: collapsed ? 56 : 200 }}
          className="shrink-0 bg-surface border-r border-border flex flex-col justify-between py-gutter-md transition-[width] duration-150"
        >
          <nav aria-label="Primary Terminal Navigation" className="flex flex-col gap-0.5">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item);
              if (collapsed) {
                return (
                  <Link
                    key={item.label}
                    to={item.to}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={active ? 'page' : undefined}
                    className={`w-full h-9 flex items-center justify-center border-l-2 transition-colors duration-state-change ${
                      active
                        ? 'border-primary bg-surface-elevated text-primary'
                        : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px]">{item.icon}</span>
                  </Link>
                );
              }
              return (
                <Link
                  key={item.label}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-gutter-sm px-gutter-md py-2 border-l-2 font-label text-label-md transition-colors duration-state-change ${
                    active
                      ? 'border-primary bg-surface-elevated text-on-surface'
                      : 'border-transparent text-on-surface-variant hover:text-on-surface hover:bg-surface-elevated'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-[16px] ${
                      active ? 'text-primary' : ''
                    }`}
                  >
                    {item.icon}
                  </span>
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Footer + Collapse Toggle */}
          <div className="pt-gutter-sm border-t border-border flex flex-col gap-2">
            {!collapsed && (
              <div className="px-gutter-md flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-xs text-on-surface-variant uppercase">DESK</span>
                  <span className="font-mono text-mono-xs text-on-surface-variant">EQ-INST-04</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-label text-label-xs text-on-surface-variant uppercase">FEED</span>
                  <span className={`font-mono text-mono-xs ${isLive ? 'text-bull' : 'text-amber'}`}>
                    {isLive ? 'FIX 4.4 LIVE' : 'SYNCING'}
                  </span>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="mx-auto w-8 h-6 flex items-center justify-center rounded-sm bg-surface-elevated border border-border text-on-surface-variant hover:text-on-surface hover:border-primary transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[15px]">
                {collapsed ? 'chevron_right' : 'chevron_left'}
              </span>
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 flex flex-col">{children}</main>
      </div>

      <CommandPalette />
      <NotificationPanel />
    </div>
  );
};
