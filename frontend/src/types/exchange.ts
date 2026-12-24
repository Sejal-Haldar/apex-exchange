export type Side = 'BUY' | 'SELL';
export type OrderType = 'LIMIT' | 'MARKET';
export type OrderStatus = 'OPEN' | 'PARTIALLY_FILLED' | 'FILLED' | 'CANCELLED';
export type Timeframe = '1D' | '1W' | '1M' | '3M' | '1Y';

export interface Instrument {
  symbol: string;
  name: string;
  exchange: string;
  currency: 'USD' | 'INR' | string;
  instrument_type: 'INDEX' | 'EQUITY' | string;
  last_price: number;
  open_price: number;
  change: number;
  change_pct: number;
  high_24h: number;
  low_24h: number;
  volume_24h: number;
  vwap: number;
  sparkline: number[];
}

export interface Candle {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface DepthLevel {
  price: number;
  price_cents: number;
  qty: number;
  order_count: number;
  cumulative_qty: number;
}

export interface L2Snapshot {
  symbol: string;
  currency: string;
  exchange: string;
  bids: DepthLevel[];
  asks: DepthLevel[];
  spread: number;
  spread_bps: number;
  mid_price: number;
  best_bid: number;
  best_ask: number;
  total_bid_qty: number;
  total_ask_qty: number;
  bid_pressure_pct: number;
  last_latency_us: number;
  latency_ms: number;
  sequence_id: number;
  engine_backend: string;
}

export interface OrderRecord {
  order_id: string;
  symbol: string;
  currency: string;
  side: Side;
  order_type: OrderType;
  quantity: number;
  executed_qty: number;
  remaining_qty: number;
  limit_price: number;
  avg_fill_price: number;
  status: OrderStatus;
  created_at: string;
  updated_at: string;
}

export interface OrderCounts {
  ALL: number;
  OPEN: number;
  PARTIALLY_FILLED: number;
  FILLED: number;
  CANCELLED: number;
}

export interface TradeRecord {
  trade_id: string;
  buy_order_id: string;
  sell_order_id: string;
  symbol: string;
  currency: string;
  side: Side;
  execution_price: number;
  quantity: number;
  total_value: number;
  fee: number;
  venue: string;
  executed_at: string;
}

export interface TradeSummary {
  trade_count: number;
  total_volume: number;
  gross_value_usd: number;
  total_fees_usd: number;
}

export interface TimeAndSalesTick {
  trade_id: string;
  symbol: string;
  currency: string;
  price: number;
  quantity: number;
  side: Side;
  venue: string;
  executed_at: string;
}

export interface Holding {
  symbol: string;
  name: string;
  exchange: string;
  currency: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value_usd: number;
  day_pnl_usd: number;
  unrealized_pnl_usd: number;
  allocation_pct: number;
}

export interface AllocationSlice {
  label: string;
  value_usd: number;
  weight_pct: number;
  color: string;
}

export interface PortfolioData {
  trader_code: string;
  total_value_usd: number;
  available_cash_usd: number;
  reserved_cash_usd: number;
  invested_value_usd: number;
  day_pnl_usd: number;
  day_pnl_pct: number;
  overall_return_usd: number;
  overall_return_pct: number;
  equity_pct: number;
  cash_pct: number;
  sharpe_ytd: number;
  max_drawdown_pct: number;
  equity_curve: { label: string; value: number }[];
  daily_pnl_bars: { label: string; value: number }[];
  allocation: AllocationSlice[];
  holdings: Holding[];
}

export interface AppNotification {
  id: string;
  title: string;
  detail: string;
  tone: 'bull' | 'bear' | 'primary' | 'amber';
  ts: string;
  read: boolean;
}
