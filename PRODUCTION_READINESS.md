# Krikbuzz Live — Production Readiness Audit

> Generated from direct inspection of the existing `c:\krickbuzz` codebase (`apps/api`, `apps/web`, `docker-compose.yml`).

## 1. Current Architecture

- **Frontend (`apps/web`)**: React 18 + Vite + TypeScript + Tailwind CSS + React Router v6 + Axios + Recharts. Connects via `/api` REST proxy and native WebSocket `/ws?matchId=demo&since=<seq>` managed by `useMatchSocket.ts`.
- **Backend (`apps/api`)**: Node.js + Express 4 + TypeScript + `ws` native WebSocket server + Prisma ORM v6 (PostgreSQL) + optional `ioredis` Pub/Sub bridge + Zod validation + JWT/bcryptjs auth.
- **Simulator**: Single-process `MatchSimulator` using `setInterval` + per-match async promise lock (`matchLocks`) to generate deliveries every 3 seconds independently of connected clients.
- **AI Layer**: Isolated `AIProvider` interface (`GeminiProvider` via REST `fetch` + `AbortSignal.timeout`) with deterministic database-grounded fallbacks.

## 2. Existing Strengths

1. **Exact WebSocket replay contract**: `wsHub.ts` registers sessions in `replaying` mode with a per-client buffer *synchronously* before querying PostgreSQL, drains missed balls ascending, then flips to `live` mode without yielding the event loop.
2. **Backend as source of truth**: All cricket scoring rules (legal balls, wides, no-balls, byes, leg-byes, maidens, strike rotation, run rate) are computed in pure backend utilities (`apps/api/src/utils/cricket.ts`) and covered by Vitest unit tests.
3. **Non-blocking AI pipeline**: Ball commentary runs via `setImmediate()` after DB persistence and WebSocket broadcast so AI latency never stalls live scores.
4. **Transactional prediction locking**: `predictionService.ts` checks for any started ball inside `prisma.$transaction` and enforces `@@unique([userId, matchId, innings, over])`.
5. **Security fundamentals**: Password hashing with `bcryptjs`, forced `role: 'fan'` on signup, Helmet, CORS allowlist, backend sliding-window chat rate limit, and HTTP 422 moderation blocking.

## 3. Performance Bottlenecks & Scalability Limitations

| Area | Current State | Risk at High Scale |
|---|---|---|
| **Scoreboard Calculation** | `scoreboardService.ts` loads *every* historical `Ball` row for the match on every update/tick. | `O(N)` DB reads per ball & per request; severe CPU/DB contention at 100k concurrent reconnects. |
| **Caching** | No Redis cache layer for scoreboard, match list, leaderboard, or recent commentary. | Repeated identical DB queries hit PostgreSQL directly (thundering herd / cache stampede risk). |
| **Event Publication** | Direct in-process calls from `matchSimulator.ts` to `scoreOverPredictions`, `generateInningsSummary`, `scheduleBallCommentary`. | No transactional outbox; if the process crashes after committing a ball, downstream events are lost. |
| **WebSocket Fan-Out** | Single-instance `docker-compose.yml` without Nginx upstream load balancer or connection caps. | Unbounded socket count can exhaust OS file descriptors and heap memory on a single pod. |
| **Rate Limiting** | In-memory `Map` in `chatService.ts`; no global REST API rate limiter. | Does not share limits across horizontally scaled API instances; no DDoS/brute-force protection on auth endpoints. |
| **Observability** | `console.log` / `console.warn` only; no Prometheus metrics or structured logging. | Blind in production — cannot measure p95/p99 latency, WS fan-out lag, or queue depth. |
| **Offline / PWA** | No web app manifest or service worker. | Fans lose the scoreboard completely on brief mobile network drops. |
| **Analytics** | Basic batting/bowling tables and recent-over bar chart. | Missing Fall of Wickets, Powerplay stats, Last 5 overs, Projected Score, and Worm Graph. |

## 4. Security Gaps

1. **Refresh Tokens**: Only long-lived 7-day JWT access tokens are issued; no refresh token rotation or revocation.
2. **Audit Logging**: Admin simulator actions (`start`, `stop`, `step`, `reset`) are not recorded in an audit log table.
3. **WebSocket Connection Controls**: No configurable max-connections cap or Origin allowlist verification during WS upgrade.
4. **Global API Rate Limiting**: Missing tiered rate limits for `/api/auth/*`, `/api/matches/*/ask`, and general `/api/*`.

## 5. Recommended Implementation Order (Executed Below)

1. **Phase 2**: Upgrade `wsHub.ts` with connection limits, Origin validation, optional WS auth, heartbeat metrics, and multi-instance Nginx load-balancing config.
2. **Phase 3**: Introduce domain event bus (`BallCreated`, `WicketFallen`, `OverCompleted`, `InningsCompleted`, `PredictionScored`, `ChatMessageCreated`), transactional `OutboxEvent` model, and decoupled async workers.
3. **Phase 4**: Add Redis caching layer (`cacheService.ts`) with TTLs, invalidation hooks, and singleflight stampede protection.
4. **Phase 5**: Add composite indexes, `AuditLog` & `OutboxEvent` Prisma models, and scoreboard snapshot projection.
5. **Phase 6**: Enrich cricket analytics (`Fall of Wickets`, `Powerplay`, `Last 5 Overs`, `Projected Score`, `Worm Graph`, `Manhattan Chart`).
6. **Phase 7–10**: Add Prometheus `/metrics` endpoint, Pino-compatible structured logger, global rate limiting, PWA manifest + service worker, and k6 load test scripts.
7. **Phase 11–12**: Produce `SCALABILITY_ARCHITECTURE.md`, `SECURITY_AUDIT.md`, `PERFORMANCE_TEST_RESULTS.md`, and `DEPLOYMENT_GUIDE.md`.
