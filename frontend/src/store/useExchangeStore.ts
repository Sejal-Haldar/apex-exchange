import { create } from 'zustand';
import { api } from '../services/api';
import { wsClient } from '../services/wsClient';
import type {
  AppNotification,
  Instrument,
  L2Snapshot,
  OrderCounts,
  OrderRecord,
  PortfolioData,
  TimeAndSalesTick,
  TradeRecord,
  TradeSummary,
} from '../types/exchange';

interface ExchangeState {
  indices: Instrument[];
  watchlist: Instrument[];
  priceDirection: Record<string, 'up' | 'down' | null>;
  orderBooks: Record<string, L2Snapshot>;
  tape: Record<string, TimeAndSalesTick[]>;
  orders: OrderRecord[];
  orderCounts: OrderCounts;
  trades: TradeRecord[];
  tradeSummary: TradeSummary;
  portfolio: PortfolioData | null;
  wsStatus: 'connected' | 'reconnecting' | 'disconnected';
  latencyMs: number;
  selectedSymbol: string;
  prefillPrice: string | null;
  commandPaletteOpen: boolean;
  notificationsOpen: boolean;
  notifications: AppNotification[];
  initialized: boolean;
  wsBound: boolean;

  init: () => Promise<void>;
  refreshOrders: (params?: { status?: string; side?: string; q?: string }) => Promise<void>;
  refreshTrades: (params?: { range?: string; side?: string; q?: string; date?: string }) => Promise<void>;
  refreshPortfolio: () => Promise<void>;
  fetchOrderBook: (symbol: string, tick?: number, depth?: number) => Promise<void>;
  setSelectedSymbol: (symbol: string) => void;
  setPrefillPrice: (price: string | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setNotificationsOpen: (open: boolean) => void;
  markAllNotificationsRead: () => void;
  pushNotification: (n: Omit<AppNotification, 'id' | 'ts' | 'read'>) => void;
}

const DEFAULT_COUNTS: OrderCounts = {
  ALL: 0,
  OPEN: 0,
  PARTIALLY_FILLED: 0,
  FILLED: 0,
  CANCELLED: 0,
};

const DEFAULT_SUMMARY: TradeSummary = {
  trade_count: 0,
  total_volume: 0,
  gross_value_usd: 0,
  total_fees_usd: 0,
};

export const useExchangeStore = create<ExchangeState>((set, get) => ({
  indices: [],
  watchlist: [],
  priceDirection: {},
  orderBooks: {},
  tape: {},
  orders: [],
  orderCounts: DEFAULT_COUNTS,
  trades: [],
  tradeSummary: DEFAULT_SUMMARY,
  portfolio: null,
  wsStatus: 'reconnecting',
  latencyMs: 1.8,
  selectedSymbol: 'AAPL',
  prefillPrice: null,
  commandPaletteOpen: false,
  notificationsOpen: false,
  notifications: [
    {
      id: 'n-1',
      title: 'FIX 4.4 Gateway Connected',
      detail: 'Institutional matching engine online with live L2 feed.',
      tone: 'bull',
      ts: '14:42:10',
      read: false,
    },
    {
      id: 'n-2',
      title: 'Partial Fill — MSFT',
      detail: 'ORD-904812 filled 200 / 500 shares @ $437.48.',
      tone: 'amber',
      ts: '14:29:47',
      read: false,
    },
    {
      id: 'n-3',
      title: 'Order Filled — NVDA',
      detail: 'ORD-904785 executed 450 shares @ $138.20.',
      tone: 'primary',
      ts: '14:02:08',
      read: true,
    },
  ],
  initialized: false,
  wsBound: false,

  init: async () => {
    if (!get().wsBound) {
      set({ wsBound: true });
      wsClient.onStatus((status) => set({ wsStatus: status }));
      wsClient.onMessage((msg) => {
        if (msg.type === 'heartbeat') {
          if (typeof msg.latency_ms === 'number') {
            set({ latencyMs: msg.latency_ms });
          }
          return;
        }
        if (msg.type === 'ticker' && msg.symbol) {
          const sym = String(msg.symbol);
          set((state) => {
            const idx = state.watchlist.findIndex((i) => i.symbol === sym);
            if (idx === -1) return state;
            const prev = state.watchlist[idx];
            const dir: 'up' | 'down' | null =
              msg.last_price > prev.last_price
                ? 'up'
                : msg.last_price < prev.last_price
                  ? 'down'
                  : state.priceDirection[sym] || null;
            const nextList = [...state.watchlist];
            nextList[idx] = {
              ...prev,
              last_price: msg.last_price,
              change: msg.change,
              change_pct: msg.change_pct,
              high_24h: msg.high_24h,
              low_24h: msg.low_24h,
              volume_24h: msg.volume_24h,
              vwap: msg.vwap,
            };
            return {
              watchlist: nextList,
              priceDirection: { ...state.priceDirection, [sym]: dir },
            };
          });
          return;
        }
        if (msg.type === 'orderbook' && msg.symbol) {
          set((state) => ({
            orderBooks: {
              ...state.orderBooks,
              [msg.symbol]: msg as L2Snapshot,
            },
          }));
          return;
        }
        if (msg.type === 'trade' && msg.symbol) {
          const tick: TimeAndSalesTick = {
            trade_id: msg.trade_id,
            symbol: msg.symbol,
            currency: msg.currency || 'USD',
            price: msg.price,
            quantity: msg.quantity,
            side: msg.side,
            venue: msg.venue || 'NSDQ',
            executed_at: msg.executed_at,
          };
          set((state) => {
            const prev = state.tape[msg.symbol] || [];
            return {
              tape: {
                ...state.tape,
                [msg.symbol]: [tick, ...prev].slice(0, 40),
              },
            };
          });
          return;
        }
        if (msg.type === 'order_update' && msg.order) {
          const updated: OrderRecord = msg.order;
          const prevOrder = get().orders.find((o) => o.order_id === updated.order_id);
          get().refreshOrders();
          get().refreshTrades();
          get().refreshPortfolio();
          if (!prevOrder || prevOrder.status !== updated.status) {
            get().pushNotification({
              title: `${updated.status.replace('_', ' ')} — ${updated.symbol}`,
              detail: `${updated.order_id} ${updated.side} ${updated.executed_qty}/${updated.quantity} @ ${
                updated.currency === 'INR' ? '₹' : '$'
              }${(updated.avg_fill_price || updated.limit_price).toFixed(2)}`,
              tone:
                updated.status === 'FILLED'
                  ? 'bull'
                  : updated.status === 'CANCELLED'
                    ? 'bear'
                    : updated.status === 'PARTIALLY_FILLED'
                      ? 'amber'
                      : 'primary',
            });
          }
          return;
        }
        if (msg.type === 'orders_bulk_cancel') {
          get().refreshOrders();
          get().refreshPortfolio();
        }
      });
      wsClient.connect();
    }

    try {
      const [indicesRes, watchlistRes, ordersRes, tradesRes, portfolioRes] = await Promise.all([
        api.getIndices(),
        api.getWatchlist(),
        api.getOrders(),
        api.getTrades(),
        api.getPortfolio(),
      ]);
      set({
        indices: indicesRes.indices,
        watchlist: watchlistRes.instruments,
        orders: ordersRes.orders,
        orderCounts: ordersRes.counts,
        trades: tradesRes.trades,
        tradeSummary: tradesRes.summary,
        portfolio: portfolioRes,
        initialized: true,
      });
    } catch (err) {
      console.error('Failed to bootstrap Apex Exchange state:', err);
      set({ initialized: true });
    }
  },

  refreshOrders: async (params) => {
    try {
      const res = await api.getOrders(params);
      set({ orders: res.orders, orderCounts: res.counts });
    } catch (err) {
      console.error('refreshOrders error:', err);
    }
  },

  refreshTrades: async (params) => {
    try {
      const res = await api.getTrades(params);
      set({ trades: res.trades, tradeSummary: res.summary });
    } catch (err) {
      console.error('refreshTrades error:', err);
    }
  },

  refreshPortfolio: async () => {
    try {
      const res = await api.getPortfolio();
      set({ portfolio: res });
    } catch (err) {
      console.error('refreshPortfolio error:', err);
    }
  },

  fetchOrderBook: async (symbol, tick = 0.01, depth = 15) => {
    try {
      const snap = await api.getOrderBook(symbol, tick, depth);
      set((state) => ({
        orderBooks: { ...state.orderBooks, [symbol]: snap },
      }));
    } catch (err) {
      console.error('fetchOrderBook error:', err);
    }
  },

  setSelectedSymbol: (symbol) => set({ selectedSymbol: symbol.toUpperCase() }),
  setPrefillPrice: (price) => set({ prefillPrice: price }),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  setNotificationsOpen: (open) => set({ notificationsOpen: open }),
  markAllNotificationsRead: () =>
    set((state) => ({
      notifications: state.notifications.map((n) => ({ ...n, read: true })),
    })),
  pushNotification: (n) =>
    set((state) => {
      const now = new Date();
      const pad = (v: number) => String(v).padStart(2, '0');
      const ts = `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
      return {
        notifications: [
          {
            ...n,
            id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            ts,
            read: false,
          },
          ...state.notifications,
        ].slice(0, 20),
      };
    }),
}));
