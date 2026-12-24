type MessageHandler = (msg: any) => void;
type StatusHandler = (status: 'connected' | 'reconnecting' | 'disconnected') => void;

class ExchangeWSClient {
  private ws: WebSocket | null = null;
  private subscriptions = new Set<string>(['tickers', 'user_orders']);
  private messageHandlers = new Set<MessageHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private reconnectTimer: number | null = null;
  private intentionalClose = false;
  private pendingFrames: any[] = [];
  private rafScheduled = false;

  private getUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/stream`;
  }

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    this.intentionalClose = false;
    try {
      const ws = new WebSocket(this.getUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.emitStatus('connected');
        if (this.subscriptions.size > 0) {
          this.send({ action: 'subscribe', channels: Array.from(this.subscriptions) });
        }
      };

      ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          this.enqueue(data);
        } catch {
          // ignore malformed payload
        }
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };

      ws.onclose = () => {
        this.ws = null;
        if (!this.intentionalClose) {
          this.emitStatus('reconnecting');
          this.scheduleReconnect();
        } else {
          this.emitStatus('disconnected');
        }
      };
    } catch {
      this.emitStatus('reconnecting');
      this.scheduleReconnect();
    }
  }

  private enqueue(data: any): void {
    this.pendingFrames.push(data);
    if (!this.rafScheduled) {
      this.rafScheduled = true;
      window.requestAnimationFrame(() => {
        const batch = this.pendingFrames.splice(0, this.pendingFrames.length);
        this.rafScheduled = false;
        // Coalesce repeated orderbook snapshots per symbol to keep UI locked at 60fps
        const latestBooks = new Map<string, any>();
        const others: any[] = [];
        for (const msg of batch) {
          if (msg.type === 'orderbook' && msg.symbol) {
            latestBooks.set(msg.symbol, msg);
          } else {
            others.push(msg);
          }
        }
        for (const msg of others) {
          this.messageHandlers.forEach((h) => h(msg));
        }
        latestBooks.forEach((msg) => {
          this.messageHandlers.forEach((h) => h(msg));
        });
      });
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, 1500);
  }

  private send(payload: Record<string, unknown>): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  subscribe(channels: string[]): void {
    const fresh: string[] = [];
    for (const ch of channels) {
      if (!this.subscriptions.has(ch)) {
        this.subscriptions.add(ch);
        fresh.push(ch);
      }
    }
    if (fresh.length > 0) {
      this.send({ action: 'subscribe', channels: fresh });
    }
  }

  unsubscribe(channels: string[]): void {
    const removed: string[] = [];
    for (const ch of channels) {
      if (this.subscriptions.has(ch)) {
        this.subscriptions.delete(ch);
        removed.push(ch);
      }
    }
    if (removed.length > 0) {
      this.send({ action: 'unsubscribe', channels: removed });
    }
  }

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  private emitStatus(status: 'connected' | 'reconnecting' | 'disconnected'): void {
    this.statusHandlers.forEach((h) => h(status));
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
  }
}

export const wsClient = new ExchangeWSClient();
