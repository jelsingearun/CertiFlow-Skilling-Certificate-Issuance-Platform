import { EventEmitter } from 'node:events';
import Redis from 'ioredis';

export interface RealtimeEvent {
  type: string;
  batchId?: string;
  certificateNumber?: string;
  payload: Record<string, unknown>;
  timestamp: string;
}

export interface CacheAndBus {
  mode: 'redis' | 'memory';
  getJson: <T>(key: string) => Promise<T | null>;
  setJson: (key: string, value: unknown, ttlSeconds: number) => Promise<void>;
  del: (key: string) => Promise<void>;
  publishEvent: (event: RealtimeEvent) => Promise<void>;
  subscribeEvents: (handler: (event: RealtimeEvent) => void) => () => void;
  close: () => Promise<void>;
}

const CHANNEL_NAME = 'certiflow:events';

export async function createCacheAndBus(redisUrl?: string): Promise<CacheAndBus> {
  const url = redisUrl ?? process.env.REDIS_URL;
  const localEmitter = new EventEmitter();
  localEmitter.setMaxListeners(200);

  if (url) {
    const client = new Redis(url, { maxRetriesPerRequest: 3, enableReadyCheck: true });
    const sub = new Redis(url, { maxRetriesPerRequest: 3, enableReadyCheck: true });
    await sub.subscribe(CHANNEL_NAME);
    sub.on('message', (channel, raw) => {
      if (channel !== CHANNEL_NAME) return;
      try {
        const parsed = JSON.parse(raw) as RealtimeEvent;
        localEmitter.emit('event', parsed);
      } catch {
        // Ignore malformed pubsub payload
      }
    });

    return {
      mode: 'redis',
      getJson: async <T>(key: string): Promise<T | null> => {
        const raw = await client.get(key);
        if (!raw) return null;
        try {
          return JSON.parse(raw) as T;
        } catch {
          return null;
        }
      },
      setJson: async (key: string, value: unknown, ttlSeconds: number) => {
        await client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
      },
      del: async (key: string) => {
        await client.del(key);
      },
      publishEvent: async (event: RealtimeEvent) => {
        await client.publish(CHANNEL_NAME, JSON.stringify(event));
      },
      subscribeEvents: (handler: (event: RealtimeEvent) => void) => {
        localEmitter.on('event', handler);
        return () => {
          localEmitter.off('event', handler);
        };
      },
      close: async () => {
        await sub.quit();
        await client.quit();
      },
    };
  }

  // Embedded Redis-compatible cache & event bus when REDIS_URL is not configured
  const store = new Map<string, { value: string; expiresAt: number }>();

  return {
    mode: 'memory',
    getJson: async <T>(key: string): Promise<T | null> => {
      const entry = store.get(key);
      if (!entry) return null;
      if (Date.now() > entry.expiresAt) {
        store.delete(key);
        return null;
      }
      return JSON.parse(entry.value) as T;
    },
    setJson: async (key: string, value: unknown, ttlSeconds: number) => {
      store.set(key, {
        value: JSON.stringify(value),
        expiresAt: Date.now() + ttlSeconds * 1000,
      });
    },
    del: async (key: string) => {
      store.delete(key);
    },
    publishEvent: async (event: RealtimeEvent) => {
      localEmitter.emit('event', event);
    },
    subscribeEvents: (handler: (event: RealtimeEvent) => void) => {
      localEmitter.on('event', handler);
      return () => {
        localEmitter.off('event', handler);
      };
    },
    close: async () => {
      store.clear();
      localEmitter.removeAllListeners();
    },
  };
}
