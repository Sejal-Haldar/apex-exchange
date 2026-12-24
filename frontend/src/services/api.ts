import type {
  Candle,
  Instrument,
  L2Snapshot,
  OrderCounts,
  OrderRecord,
  OrderType,
  PortfolioData,
  Side,
  Timeframe,
  TradeRecord,
  TradeSummary,
} from '../types/exchange';

const API_BASE = '/api/v1';

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) message = String(body.detail);
    } catch {
      // ignore json parse error
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getIndices: () => request<{ indices: Instrument[] }>('/market/indices'),
  getWatchlist: () => request<{ instruments: Instrument[] }>('/market/watchlist'),
  getCandles: (symbol: string, tf: Timeframe) =>
    request<{ symbol: string; timeframe: Timeframe; instrument: Instrument; candles: Candle[] }>(
      `/market/candles/${encodeURIComponent(symbol)}?tf=${tf}`
    ),
  getOrderBook: (symbol: string, tick = 0.01, depth = 15) =>
    request<L2Snapshot>(
      `/orderbook/${encodeURIComponent(symbol)}?tick=${tick}&depth=${depth}`
    ),
  getOrders: (params?: { status?: string; side?: string; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.side) qs.set('side', params.side);
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ orders: OrderRecord[]; counts: OrderCounts }>(`/orders${suffix}`);
  },
  placeOrder: (payload: {
    symbol: string;
    side: Side;
    order_type: OrderType;
    quantity: number;
    limit_price?: number;
  }) =>
    request<{
      order: OrderRecord;
      fills: TradeRecord[];
      match_latency_us: number;
      cash_balance: number;
    }>('/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  cancelOrder: (orderId: string) =>
    request<{ cancelled: boolean; order: OrderRecord }>(
      `/orders/${encodeURIComponent(orderId)}`,
      { method: 'DELETE' }
    ),
  cancelAllOrders: () =>
    request<{ cancelled_count: number; cancelled_ids: string[] }>('/orders', {
      method: 'DELETE',
    }),
  getTrades: (params?: { range?: string; side?: string; q?: string; date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.side) qs.set('side', params.side);
    if (params?.q) qs.set('q', params.q);
    if (params?.date) qs.set('date', params.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ trades: TradeRecord[]; summary: TradeSummary }>(`/trades${suffix}`);
  },
  tradesExportUrl: (params?: { range?: string; side?: string; q?: string; date?: string }) => {
    const qs = new URLSearchParams();
    if (params?.range) qs.set('range', params.range);
    if (params?.side) qs.set('side', params.side);
    if (params?.q) qs.set('q', params.q);
    if (params?.date) qs.set('date', params.date);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return `${API_BASE}/trades/export${suffix}`;
  },
  getPortfolio: () => request<PortfolioData>('/portfolio'),
};
