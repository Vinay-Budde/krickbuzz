# Krikbuzz Live — Real-Time Cricket Match Centre with AI

Krikbuzz Live is a production-quality full-stack cricket match centre built with **React + Vite + TypeScript + Tailwind CSS**, **Node.js + Express + Native WebSocket (`ws`)**, **PostgreSQL + Prisma ORM**, **Google Gemini AI** (isolated behind a swappable provider interface), and optional **Redis Pub/Sub** for horizontal WebSocket scaling.

---

## Key Features

- **Authentication & Roles (M1)**: JWT Bearer auth, bcrypt password hashing, `fan` & `admin` roles enforced server-side. Signups always receive `role: "fan"`.
- **Internal Cricket Match Simulator (M2)**: Automatically initializes and runs match `demo` every 3 seconds independently of connected users. Supports `0, 1, 2, 3, 4, 6`, wickets, wides, no-balls, byes, leg-byes, strike rotation, bowler rotation, and innings transitions.
- **Native WebSocket Real-Time System (M3)**: Exact `/ws?matchId=demo&since=<seq>` endpoint using `ws` with race-free replay buffering, strict sequence ordering, duplicate suppression, and backpressure protection.
- **Over Predictions & Leaderboard (M4)**: Predict upcoming over run buckets (`0-5`, `6-10`, `11+`), transactional locking once an over begins, automatic scoring (`10` exact / `3` adjacent / `0` other), and live leaderboard updates.
- **Moderated Fan Chat (M5)**: Real-time match-specific rooms persisted in PostgreSQL, strict backend sliding-window rate limit (`5` messages / `10` seconds / user), and AI moderation returning `HTTP 422` for abusive content.
- **AI Commentary & Ask the Match (M6)**: Async non-blocking ball commentary + database-grounded Q&A powered by Google Gemini (with deterministic grounded fallback when `GEMINI_API_KEY` is unset).
- **AI Innings Summary (G2)**: Generates summary + 3 highlights when an innings concludes.
- **Redis Pub/Sub Scaling (G1)**: Optional horizontal WebSocket event distribution across multiple backend instances when `REDIS_URL` is configured.

---

## Project Structure

```text
krikbuzz-live/
├── apps/
│   ├── api/
│   │   ├── prisma/
│   │   │   ├── schema.prisma
│   │   │   └── seed.ts
│   │   └── src/
│   │       ├── ai/            # Swappable GeminiProvider + grounded AI service
│   │       ├── config/        # Zod env validation, Prisma, Redis bridge
│   │       ├── middleware/    # JWT auth & role authorization
│   │       ├── routes/        # Auth, Matches, Predictions, Chat, Ask, Admin
│   │       ├── services/      # Scoreboard, Match, Prediction, Chat, Auth
│   │       ├── simulator/     # Independent cricket match simulator
│   │       ├── utils/         # Cricket scoring engine & Vitest unit tests
│   │       └── websocket/     # Native /ws hub with race-free replay buffer
│   └── web/
│       └── src/
│           ├── components/    # Navbar, Scoreboard, Tab panels
│           ├── context/       # Auth & Toast contexts
│           ├── hooks/         # useMatchSocket with auto-reconnect & replay
│           ├── pages/         # Home, Match Centre, Login, Signup, Admin
│           └── services/      # Axios API client
├── docker-compose.yml
├── .env.example
└── package.json
```

---

## Local Setup

### Prerequisites
- Node.js >= 20
- PostgreSQL 15+ (or Docker Desktop)
- Optional: Redis 7+ (for multi-instance WS scaling)
- Optional: Google Gemini API key

### 1. Configure Environment
```bash
cp .env.example .env
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Database Setup & Seed
```bash
npm run db:generate
npm run db:push
npm run db:seed
```

### 4. Start Backend & Frontend
```bash
# Terminal 1 — API & WebSocket server (port 4000)
npm run dev:api

# Terminal 2 — React Vite app (port 5173)
npm run dev:web
```

### Docker Compose (All-in-One)
```bash
docker compose up --build
```

---

## API Contract

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/health` | Public | Returns `{ "status": "ok" }` |
| `POST` | `/api/auth/signup` | Public | Register fan account |
| `POST` | `/api/auth/login` | Public | Authenticate & receive JWT |
| `GET` | `/api/auth/me` | Bearer | Current user profile |
| `GET` | `/api/matches` | Public | List matches with scoreboards |
| `GET` | `/api/matches/:id` | Public | Match detail & scoreboard |
| `GET` | `/api/matches/:id/balls?since=0` | Public | Balls with `seq > since` ascending |
| `POST` | `/api/matches/:id/predictions` | Bearer | Submit over prediction |
| `GET` | `/api/matches/:id/predictions` | Bearer | User predictions & lock state |
| `GET` | `/api/matches/:id/leaderboard` | Public | Live prediction rankings |
| `GET` | `/api/matches/:id/chat` | Public | Recent fan chat messages |
| `POST` | `/api/matches/:id/chat` | Bearer | Post message (rate limit + AI mod) |
| `POST` | `/api/matches/:id/ask` | Public | DB-grounded Ask the Match AI |
| `POST` | `/api/matches/:id/simulate` | Admin | Control/step match simulator |
| `GET` | `/api/admin/status` | Admin | System & WebSocket telemetry |

### WebSocket Endpoint
```text
ws://localhost:4000/ws?matchId=demo&since=100
```
Ball message envelope:
```json
{
  "type": "ball",
  "seq": 101,
  "matchId": "demo",
  "data": { ... }
}
```

---

## Running Tests & Typecheck
```bash
npm run test
npm run lint
npm run build
```

---

## Engineering Decisions

### 1. How does a reconnecting fan receive all missed balls?
- **Monotonic sequence numbers**: Every persisted ball has a unique, strictly increasing `seq` scoped per match (`@@unique([matchId, seq])`).
- **Race-free replay buffering**: When a client connects to `/ws?matchId=demo&since=100`, the server **synchronously registers** the session in `replaying` mode with a per-client `buffer` **before** querying PostgreSQL.
- **Historical DB replay**: The server loads all rows with `seq > 100 ORDER BY seq ASC` and sends them strictly ascending, advancing `lastSentSeq`.
- **Safe transition to live**: While the DB query ran, any live balls emitted by the simulator were captured in `session.buffer`. On completion, Node.js synchronously sorts and drains the buffer (dropping any `seq <= lastSentSeq`) and flips `mode = 'live'` without yielding the event loop — eliminating the classic read-then-subscribe race condition.
- **Client deduplication**: The frontend `useMatchSocket` hook tracks `lastSeqRef`, automatically reconnects with `since=<lastSeq>`, and ignores any frame with `seq <= lastSeqRef.current`.

### 2. How do you prevent AI from inventing match statistics?
- **PostgreSQL as the single source of truth**: Every numeric stat (runs, wickets, overs, strike rates, economy, boundaries, previous over) is computed deterministically by backend SQL/TypeScript functions in `scoreboardService.ts`.
- **Structured context injection**: `POST /api/matches/:id/ask` passes only verified JSON stats to Gemini with strict system instructions prohibiting extrapolation or outside facts.
- **Explicit refusal on unknown data**: Questions outside stored match records (weather, umpires, salaries, ball speeds, career history) return a clear unavailability notice rather than hallucinated numbers.
- **Non-blocking async commentary**: Ball commentary generation is scheduled via `setImmediate()` after DB persistence and WebSocket broadcast so AI latency or outages never stall live scores.

### 3. What breaks first at 100,000 concurrent fans?
- **Memory & open file descriptors**: Each idle WebSocket socket consumes OS FD limits and ~20–50 KB of Node.js heap/buffers. A single instance saturates around tens of thousands of sockets unless OS `ulimit -n` is tuned and connections are spread horizontally.
- **CPU during broadcast fan-out**: Serializing and writing JSON frames to 100k sockets synchronously blocks the event loop. We disable `perMessageDeflate` to cut CPU overhead and guard `ws.bufferedAmount` to disconnect slow consumers cleanly.
- **Database connection limits**: Serving replay queries directly from PostgreSQL during mass reconnect storms can exhaust the connection pool. Mitigations include PgBouncer pooling, indexed `(matchId, seq)` queries, and caching recent balls in Redis.
- **Horizontal scaling architecture**: Our `RedisBridge` Pub/Sub layer decouples match event producers from WebSocket gateway pods behind a Layer-4/7 load balancer so multiple API instances fan out the same live feed.
