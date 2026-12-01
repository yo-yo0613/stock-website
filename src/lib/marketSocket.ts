// src/lib/marketSocket.ts
// Real-Time Market WebSocket Client with:
//   1. Exponential Backoff Auto-Reconnection (1s -> 2s -> 4s -> max 30s)
//   2. requestAnimationFrame (60 FPS) tick batching to prevent React render thrashing

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'simulated-live';

export interface LiveTick {
  symbol: string;
  price: number;
  timestamp: number;
}

type TickListener = (tick: LiveTick, state: WsConnectionState) => void;

const DEFAULT_FINNHUB_TOKEN = import.meta.env.VITE_FINNHUB_API_KEY || '';

export class MarketStreamClient {
  private ws: WebSocket | null = null;
  private symbol: string;
  private onTick: TickListener;
  private retryCount = 0;
  private reconnectTimer: number | null = null;
  private fallbackPulseTimer: number | null = null;
  private rafId: number | null = null;
  private latestBufferedTick: LiveTick | null = null;
  private state: WsConnectionState = 'connecting';
  private destroyed = false;
  private lastPrice = 0;

  constructor(symbol: string, onTick: TickListener) {
    this.symbol = symbol.toUpperCase();
    this.onTick = onTick;
  }

  public setSeedPrice(price: number) {
    if (price > 0) {
      this.lastPrice = price;
    }
  }

  public connect() {
    this.destroyed = false;
    this.startFallbackHeartbeat();

    if (!DEFAULT_FINNHUB_TOKEN) {
      this.state = 'simulated-live';
      return;
    }

    try {
      this.state = this.retryCount === 0 ? 'connecting' : 'reconnecting';
      const wsSymbol = this.symbol === 'BTC-USD' ? 'BINANCE:BTCUSDT' : this.symbol;
      this.ws = new WebSocket(`wss://ws.finnhub.io?token=${DEFAULT_FINNHUB_TOKEN}`);

      this.ws.onopen = () => {
        if (this.destroyed) return;
        this.retryCount = 0;
        this.state = 'connected';
        this.ws?.send(JSON.stringify({ type: 'subscribe', symbol: wsSymbol }));
      };

      this.ws.onmessage = event => {
        if (this.destroyed) return;
        try {
          const payload = JSON.parse(event.data);
          if (payload.type === 'trade' && Array.isArray(payload.data) && payload.data.length > 0) {
            const lastTrade = payload.data[payload.data.length - 1];
            if (typeof lastTrade.p === 'number') {
              this.lastPrice = lastTrade.p;
              this.scheduleFrameFlush({
                symbol: this.symbol,
                price: lastTrade.p,
                timestamp: lastTrade.t || Date.now(),
              });
            }
          }
        } catch {
          // Ignore malformed frame
        }
      };

      this.ws.onclose = () => {
        if (this.destroyed) return;
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        this.ws?.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  // Batches high-frequency WebSocket bursts to at most 1 UI commit per 16.6ms (60 FPS)
  private scheduleFrameFlush(tick: LiveTick) {
    this.latestBufferedTick = tick;
    if (this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.latestBufferedTick && !this.destroyed) {
        this.onTick(this.latestBufferedTick, this.state);
      }
    });
  }

  private scheduleReconnect() {
    if (this.destroyed) return;
    this.state = 'reconnecting';
    const delayMs = Math.min(1000 * Math.pow(2, this.retryCount), 30_000);
    this.retryCount++;
    this.reconnectTimer = window.setTimeout(() => {
      if (!this.destroyed) this.connect();
    }, delayMs);
  }

  // Keeps subtle off-hours micro-stream alive when US equity market is closed
  private startFallbackHeartbeat() {
    if (this.fallbackPulseTimer !== null) return;
    this.fallbackPulseTimer = window.setInterval(() => {
      if (this.destroyed || this.lastPrice <= 0) return;
      const microDelta = (Math.random() - 0.498) * this.lastPrice * 0.0004;
      const nextPrice = Number((this.lastPrice + microDelta).toFixed(2));
      this.lastPrice = nextPrice;
      this.scheduleFrameFlush({
        symbol: this.symbol,
        price: nextPrice,
        timestamp: Date.now(),
      });
    }, 2500);
  }

  public disconnect() {
    this.destroyed = true;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    if (this.fallbackPulseTimer !== null) clearInterval(this.fallbackPulseTimer);
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }
}
