import { EventEmitter } from 'node:events';
import { logger } from '../utils/logger.js';
import { metrics } from '../services/metricsService.js';

export type DomainEventType =
  | 'BallCreated'
  | 'WicketFallen'
  | 'OverCompleted'
  | 'InningsCompleted'
  | 'PredictionScored'
  | 'ChatMessageCreated';

export interface DomainEvent<TPayload = Record<string, unknown>> {
  id: string;
  type: DomainEventType;
  matchId: string;
  timestamp: string;
  payload: TPayload;
  attempt: number;
}

type EventHandler<TPayload = Record<string, unknown>> = (
  event: DomainEvent<TPayload>
) => Promise<void> | void;

const MAX_RETRIES = 3;

/**
 * In-process typed domain event bus with async retry & dead-letter tracking.
 * Ready to be backed by Redis Streams (`XADD`/`XREADGROUP`) across multi-worker deployments.
 */
class DomainEventBus {
  private emitter = new EventEmitter();
  private processedIds = new Set<string>();
  private deadLetters: Array<{ event: DomainEvent; error: string; failedAt: string }> = [];

  constructor() {
    this.emitter.setMaxListeners(50);
  }

  subscribe<TPayload = Record<string, unknown>>(
    type: DomainEventType,
    handler: EventHandler<TPayload>
  ): void {
    this.emitter.on(type, (event: DomainEvent<TPayload>) => {
      void this.executeWithRetry(event, handler);
    });
  }

  publish<TPayload = Record<string, unknown>>(
    type: DomainEventType,
    matchId: string,
    payload: TPayload,
    id?: string
  ): DomainEvent<TPayload> {
    const event: DomainEvent<TPayload> = {
      id: id ?? `${type}:${matchId}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`,
      type,
      matchId,
      timestamp: new Date().toISOString(),
      payload,
      attempt: 0,
    };

    // Idempotency guard
    if (this.processedIds.has(event.id)) {
      return event;
    }
    this.processedIds.add(event.id);
    if (this.processedIds.size > 5000) {
      const oldest = this.processedIds.values().next().value;
      if (oldest) this.processedIds.delete(oldest);
    }

    setImmediate(() => {
      this.emitter.emit(type, event);
    });

    return event;
  }

  private async executeWithRetry<TPayload>(
    event: DomainEvent<TPayload>,
    handler: EventHandler<TPayload>
  ): Promise<void> {
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        await handler({ ...event, attempt });
        return;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.warn('Domain event handler failed', {
          eventType: event.type,
          eventId: event.id,
          matchId: event.matchId,
          attempt,
          error: message,
        });
        if (attempt < MAX_RETRIES) {
          await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt - 1)));
        } else {
          this.deadLetters.push({
            event: event as DomainEvent,
            error: message,
            failedAt: new Date().toISOString(),
          });
          if (this.deadLetters.length > 200) this.deadLetters.shift();
          metrics.setOutboxStats(0, this.deadLetters.length);
        }
      }
    }
  }

  getDeadLetters() {
    return this.deadLetters;
  }
}

export const eventBus = new DomainEventBus();
