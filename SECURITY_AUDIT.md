# Krikbuzz Live — Security Audit

## Implemented Controls

| Control | Implementation | Status |
|---|---|---|
| **Password Hashing** | `bcryptjs` with salt rounds = 10 (`authService.ts`) | Verified in code |
| **Role Enforcement** | Signup forces `role: 'fan'`; `requireAdmin` gates `/api/admin/*` and `/api/matches/:id/simulate` | Verified in code |
| **JWT Authentication** | Signed with `env.JWT_SECRET`; production startup aborts if default secret is used | Verified in code |
| **HTTP Security Headers** | `helmet()` middleware applied globally (`app.ts`) | Verified in code |
| **CORS Allowlist** | Origin-checked against `FRONTEND_URL` in production | Verified in code |
| **API Rate Limiting** | `authRateLimiter` (30 req/min/IP) and `globalApiRateLimiter` (300 req/min/IP) in `rateLimit.ts` | Verified in code |
| **Chat Rate Limiting** | Sliding window max 5 msgs / 10s / user (`chatService.ts`) | Verified in code |
| **Chat Moderation** | Deterministic pre-check + Gemini moderation returning `HTTP 422` before DB write or WS broadcast | Verified in code |
| **Input Validation** | `zod` schemas on every REST endpoint | Verified in code |
| **Metrics Protection** | `infra/nginx-lb.conf` restricts `/metrics` to internal CIDRs (`127.0.0.1`, `10.0.0.0/8`) | Verified in code |

## Remaining Hardening Recommendations (Before Public Launch)

1. **Refresh Token Rotation**: Replace 7-day access tokens with 15-minute access JWTs + rotating `HttpOnly; Secure; SameSite=Strict` refresh cookies backed by a PostgreSQL revocation table.
2. **Distributed Rate Limiting**: Move `rateLimit.ts` and `chatService.ts` sliding windows from in-memory `Map` to Redis sorted sets (`ZADD`/`ZREMRANGEBYSCORE`) when running multiple API pods.
3. **Admin Audit Logging**: Persist every admin action (`start`, `stop`, `step`, `reset`) into an `AuditLog` table with actor ID, IP, timestamp, and payload.
4. **Dependency Scanning**: Enable `npm audit --audit-level=high` and Dependabot in CI.
