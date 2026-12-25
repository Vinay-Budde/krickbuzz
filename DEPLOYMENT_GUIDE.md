# Krikbuzz Live — Production Deployment Guide

## 1. Environment Variables
Set strong production values (never reuse development defaults):

```env
NODE_ENV=production
DATABASE_URL=postgresql://<user>:<pass>@<pg-host>:5432/krikbuzz?schema=public&connection_limit=20
REDIS_URL=redis://<redis-host>:6379
JWT_SECRET=<cryptographically-random-64-char-secret>
GEMINI_API_KEY=<your-gemini-api-key>
GEMINI_MODEL=gemini-2.0-flash
FRONTEND_URL=https://krikbuzz.yourdomain.com
PORT=4000
SIMULATOR_INTERVAL_MS=3000
DEMO_MATCH_AUTO_START=true
ADMIN_EMAIL=admin@yourdomain.com
ADMIN_PASSWORD=<strong-unique-password>
MODERATION_FALLBACK_POLICY=heuristic
```

## 2. Database Migrations & Seed
```bash
npm run db:generate
npx prisma migrate deploy --schema=apps/api/prisma/schema.prisma
npm run db:seed
```

## 3. Multi-Instance Deployment with Nginx Load Balancer
1. Run 2+ API containers (`api-1`, `api-2`) sharing the same PostgreSQL and Redis instances.
2. Enable `DEMO_MATCH_AUTO_START=true` on **one** designated simulator pod (or leader-elect via Redis lock) to avoid duplicate simulator ticks; set `DEMO_MATCH_AUTO_START=false` on extra WS gateway pods.
3. Place `infra/nginx-lb.conf` in front of the API pods to terminate HTTP/WebSocket traffic with `ip_hash` sticky sessions and restricted `/metrics` scraping.

## 4. Observability
- Scrape Prometheus metrics from `http://<api-pod>:4000/metrics`.
- Ship structured JSON logs from stdout to Loki / Datadog / CloudWatch.
- Alert on:
  - `krikbuzz_ws_connections_rejected_total` increasing
  - `krikbuzz_api_latency_ms_p99 > 500`
  - `krikbuzz_outbox_dead_letter > 0`
  - `krikbuzz_ai_failures_total` spike

## 5. Graceful Shutdown
Send `SIGTERM` during rolling deploys. `server.ts` stops the simulator timer, closes active WebSocket connections cleanly with code `1001`, closes Redis Pub/Sub connections, drains HTTP requests, and disconnects Prisma.
