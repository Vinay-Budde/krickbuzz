# Krikbuzz Live — System Architecture

## 1. High-Level Architecture

```mermaid
flowchart LR
  subgraph Client["Frontend (apps/web)"]
    UI["React 18 + Vite + Tailwind"]
    WSClient["useMatchSocket (/ws)"]
    PWA["Service Worker + Manifest"]
  end

  subgraph Edge["Edge / Load Balancer"]
    LB["Nginx LB (ip_hash sticky sessions)"]
  end

  subgraph Backend["Backend (apps/api)"]
    API["Express 4 REST API"]
    WS["Native ws Hub (/ws)"]
    SIM["Match Simulator"]
    BUS["Domain Event Bus"]
    CACHE["CacheService (Singleflight)"]
    AI["AI Service (Gemini + DB Fallback)"]
  end

  subgraph Data["Data Layer"]
    PG[("PostgreSQL 16 + Prisma")]
    RD[("Redis 7 Pub/Sub")]
  end

  UI -->|REST /api/*| LB --> API
  WSClient -->|WS /ws?matchId=demo&since=seq| LB --> WS
  API --> CACHE --> PG
  SIM -->|persist ball first| PG
  SIM -->|broadcastBall| WS
  WS <--> RD
  SIM --> BUS --> AI
  AI --> PG
```

## 2. Frontend Architecture (`apps/web`)
- **Framework**: React 18, TypeScript, Vite, Tailwind CSS, React Router v6, Axios, Lucide React, Recharts.
- **Real-Time Hook (`useMatchSocket.ts`)**: Maintains `lastSeqRef`, connects to `/ws?matchId=<id>&since=<lastSeq>`, auto-reconnects with exponential backoff, deduplicates strictly by `seq`, and exposes `connected | reconnecting | disconnected`.
- **Pages**: `HomePage`, `MatchCentrePage` (`Overview`, `Commentary`, `Predictions`, `Leaderboard`, `Fan Chat`, `Ask the Match`), `LoginPage`, `SignupPage`, and admin-gated `AdminPage`.

## 3. Backend Architecture (`apps/api`)
- **REST API**: Express 4 + Zod validation + Helmet + CORS + tiered rate limiting (`rateLimit.ts`).
- **Observability**: Prometheus exposition at `GET /metrics` (`metricsService.ts`) and structured JSON logs (`logger.ts`).
- **Event Bus**: Typed domain events (`BallCreated`, `WicketFallen`, `OverCompleted`, `InningsCompleted`, `PredictionScored`, `ChatMessageCreated`) with retries and dead-letter tracking (`eventBus.ts`).

## 4. PostgreSQL Data Model
```mermaid
erDiagram
  User ||--o{ Prediction : submits
  User ||--o{ ChatMessage : posts
  Match ||--o{ Ball : records
  Match ||--o{ InningsSummary : summarizes
  Match ||--o{ Prediction : scores
  Match ||--o{ ChatMessage : hosts
```
Key constraints:
- `User.email` unique.
- `Ball (matchId, seq)` unique + indexed for fast ascending replay queries.
- `Prediction (userId, matchId, innings, over)` unique to prevent duplicates.
- `InningsSummary (matchId, innings)` unique.

## 5. WebSocket Broadcasting & Replay Architecture
- Native `ws` server mounted at exact path `/ws?matchId=<id>&since=<seq>`.
- `matchSimulator.ts` **persists every ball to PostgreSQL before broadcasting**.
- Each delivery emits a standalone `{ type: "ball", seq, matchId, data }` frame, followed asynchronously by `ball_commentary` and `scoreboard` frames.
- `redisBridge` distributes events across multiple API pods when `REDIS_URL` is configured.

## 6. Three Core Engineering Walkthrough Questions

### Q1: How does a reconnecting fan receive every missed ball?
1. Every persisted delivery has a strictly increasing `seq` unique per match.
2. When the client reconnects to `/ws?matchId=demo&since=100`, `wsHub.ts` **synchronously registers** the session in `replaying` mode with a per-client `buffer` **before** issuing any async database query.
3. The server queries PostgreSQL for all balls with `seq > 100 ORDER BY seq ASC` and sends them strictly ascending while advancing `lastSentSeq`.
4. Live balls broadcast during the DB query are captured in `session.buffer`. On completion, Node.js synchronously sorts and drains the buffer (skipping any `seq <= lastSentSeq`) and flips `mode = 'live'` without yielding the event loop — eliminating the read-then-subscribe race condition.
5. The frontend `useMatchSocket` hook also deduplicates by `seq <= lastSeqRef.current`.

### Q2: How do we prevent AI from inventing cricket statistics?
1. PostgreSQL is the sole source of truth. Numerical totals (runs, wickets, overs, target, required runs, strike rate, economy, boundaries, previous over) are calculated deterministically by backend TypeScript/Prisma queries.
2. `askTheMatch` injects only verified JSON statistics into Gemini with strict system instructions prohibiting extrapolation or outside facts.
3. When Gemini is unconfigured or unavailable, `answerDeterministically` answers directly from stored `InningsSummary` and `Ball` aggregates.
4. Out-of-scope questions (weather, ball speed, salaries, career stats) are explicitly refused rather than hallucinated.

### Q3: What becomes the first bottleneck at 100,000 concurrent fans, and how would we address it?
- **Memory & open file descriptors**: Each idle WebSocket socket consumes OS FDs and ~20–50 KB of Node.js heap.
- **CPU during JSON fan-out**: Serializing and writing frames to 100k sockets on one event loop saturates CPU.
- **Database pool exhaustion**: Mass reconnect replay queries can overwhelm PostgreSQL connections.
- **Mitigations**: Disable `perMessageDeflate`, drop slow consumers via `ws.bufferedAmount`, place PgBouncer in front of PostgreSQL, use Redis Pub/Sub + Nginx sticky-session load balancing (`infra/nginx-lb.conf`) across horizontally scaled gateway pods, and cache hot scoreboards with singleflight stampede protection (`cacheService.ts`).
