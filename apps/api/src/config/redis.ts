import { Redis } from 'ioredis';
import { env } from './env.js';

export type MatchEventCallback = (channel: string, payload: string) => void;

class RedisBridge {
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private connected = false;
  private readonly CHANNEL_PREFIX = 'krikbuzz:match:';

  async init(onMessage: MatchEventCallback): Promise<boolean> {
    if (!env.REDIS_URL) {
      return false;
    }

    try {
      this.pub = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
      });
      this.sub = new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2,
        lazyConnect: true,
        retryStrategy: (times) => (times > 5 ? null : Math.min(times * 500, 3000)),
      });

      this.pub.on('error', (err) => console.warn('[Redis pub] error:', err.message));
      this.sub.on('error', (err) => console.warn('[Redis sub] error:', err.message));

      await Promise.all([this.pub.connect(), this.sub.connect()]);
      await this.sub.psubscribe(`${this.CHANNEL_PREFIX}*`);
      this.sub.on('pmessage', (_pattern, channel, message) => {
        const matchId = channel.slice(this.CHANNEL_PREFIX.length);
        onMessage(matchId, message);
      });

      this.connected = true;
      console.log('✅ Redis Pub/Sub bridge connected for horizontal WS scaling');
      return true;
    } catch (err) {
      console.warn(
        '[Redis] Could not connect; falling back to single-instance broadcast:',
        err instanceof Error ? err.message : err
      );
      await this.close();
      return false;
    }
  }

  isEnabled(): boolean {
    return this.connected && this.pub !== null;
  }

  async publish(matchId: string, payload: string): Promise<void> {
    if (!this.connected || !this.pub) return;
    try {
      await this.pub.publish(`${this.CHANNEL_PREFIX}${matchId}`, payload);
    } catch (err) {
      console.warn('[Redis] publish failed:', err instanceof Error ? err.message : err);
    }
  }

  async close(): Promise<void> {
    this.connected = false;
    const pub = this.pub;
    const sub = this.sub;
    this.pub = null;
    this.sub = null;
    await Promise.allSettled([
      pub ? pub.quit() : Promise.resolve(),
      sub ? sub.quit() : Promise.resolve(),
    ]);
  }
}

export const redisBridge = new RedisBridge();
