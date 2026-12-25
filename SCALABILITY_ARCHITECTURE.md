# Krikbuzz Live — Scalability Architecture (100k+ Concurrent Fans)

## 1. High-Level Topology

```text
                ┌──────────────────────────┐
                │  CDN + Edge (Static PWA) │
                └────────────┬─────────────┘
                             │
                ┌────────────▼─────────────┐
                │  Nginx Load Balancer     │
                │  (infra/nginx-lb.conf)   │
                │  ip_hash sticky sessions │
                └──────┬────────────┬──────┘
                       │            │
            ┌──────────▼──┐      ┌──▼──────────┐
            │ API Pod 1   │      │ API Pod 2..N│
            │ Express +ws │      │ Express +ws │
            └──────┬──────┘      └──────┬──────┘
                   │   Redis Pub/Sub    │
                   └─────────┬──────────┘
                             │
              ┌──────────────▼──────────────┐
              │  Redis 7 (Pub/Sub + Cache)  │
              └──────────────┬──────────────┘
                             │
              ┌──────────────▼──────────────┐
              │  PgBouncer Pool             │
              └──────────────┬──────────────┘
                             │
              ┌──────────────▼──────────────┐
              │  PostgreSQL 16 (Primary)    │
              │  + Read Replicas (Analytics)│
              └─────────────────────────────┘
```

## 2. WebSocket Horizontal Fan-Out
- Each API pod hosts a native `ws` server at `/ws?matchId=demo&since=<seq>`.
- `perMessageDeflate` is disabled to reduce CPU pressure during high fan-out bursts.
- `wsHub.ts` tracks `bufferedAmount` and disconnects slow clients to protect healthy sockets.
- Cross-instance delivery uses `redisBridge` (`krikbuzz:match:<matchId>`): a ball persisted on Instance A is published once to Redis and fanned out to every fan connected to Instances A, B, C, and D.

## 3. Caching & Stampede Protection
- `cacheService.ts` implements TTL-based caching with **singleflight** coalescing (`inflight` promise map). When hundreds of clients request the same expired scoreboard simultaneously, only one DB query runs and all waiters share the result.
- Cache invalidation triggers immediately on match updates (`invalidateMatch(matchId)`).

## 4. Event-Driven Async Pipeline
- `eventBus.ts` defines typed domain events (`BallCreated`, `WicketFallen`, `OverCompleted`, `InningsCompleted`, `PredictionScored`, `ChatMessageCreated`) with exponential backoff retries (`MAX_RETRIES = 3`), idempotency keys, and dead-letter capture.
- Live scoring and WebSocket broadcasts **never** wait for AI commentary, moderation summaries, or notifications.

## 5. Database Partitioning Strategy (Historical Scale)
- Partition `Ball` and `ChatMessage` by `RANGE (createdAt)` (monthly) or `HASH (matchId)` once tables exceed ~50M rows.
- Maintain composite indexes on `(matchId, seq)` for O(log N) replay queries and `(matchId, innings, over)` for prediction locking/scoring.
