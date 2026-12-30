import type { RealtimeEventMessage } from '../types/domain';

type EventListener = (message: RealtimeEventMessage) => void;
type StatusListener = (connected: boolean) => void;

class RealtimeService {
  private ws: WebSocket | null = null;
  private listeners = new Set<EventListener>();
  private statusListeners = new Set<StatusListener>();
  private reconnectTimer: number | null = null;
  private isConnected = false;

  private getWebSocketUrl(): string {
    const configured = import.meta.env.VITE_WS_URL as string | undefined;
    if (configured) return configured;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  }

  private setConnected(val: boolean): void {
    if (this.isConnected !== val) {
      this.isConnected = val;
      this.statusListeners.forEach((cb) => cb(val));
    }
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    try {
      const ws = new WebSocket(this.getWebSocketUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.setConnected(true);
        if (this.reconnectTimer !== null) {
          window.clearTimeout(this.reconnectTimer);
          this.reconnectTimer = null;
        }
      };

      ws.onmessage = (evt) => {
        try {
          const parsed = JSON.parse(String(evt.data)) as RealtimeEventMessage;
          if (parsed && parsed.event) {
            this.listeners.forEach((cb) => cb(parsed));
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = () => {
        this.setConnected(false);
        this.ws = null;
        if (this.listeners.size > 0 && this.reconnectTimer === null) {
          this.reconnectTimer = window.setTimeout(() => {
            this.reconnectTimer = null;
            this.connect();
          }, 2500);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    } catch {
      this.setConnected(false);
    }
  }

  public subscribe(listener: EventListener): () => void {
    this.listeners.add(listener);
    this.connect();
    return () => {
      this.listeners.delete(listener);
    };
  }

  public onStatusChange(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.isConnected);
    this.connect();
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  public getStatus(): boolean {
    return this.isConnected;
  }
}

export const realtimeService = new RealtimeService();
