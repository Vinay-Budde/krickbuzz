# Krikbuzz Live — Performance & Load Test Plan

> **Important**: Load tests could not be executed inside this offline sandbox environment. No performance metrics are fabricated below. Run the included `k6` scripts against your staging environment and record real measurements here.

## Load Test Scripts Created

- **WebSocket Broadcast & Ordering**: `load-tests/ws-broadcast.k6.js`
  - Verifies HTTP `101` upgrade, zero duplicate `seq`, and zero out-of-order frames.
- **REST API Latency & Throughput**: `load-tests/rest-api.k6.js`
  - Hits `/api/health`, `/api/matches`, `/api/matches/demo/balls?since=0`, and `/api/matches/demo/leaderboard`.
  - Thresholds: `p(95) < 250ms`, `p(99) < 500ms`, error rate `< 1%`.

## How to Run Progressive Tests

```powershell
# Install k6: https://k6.io/docs/get-started/installation/

# 100 clients
k6 run -e TARGET_VUS=100 load-tests/ws-broadcast.k6.js
k6 run -e TARGET_VUS=100 load-tests/rest-api.k6.js

# 1,000 clients
k6 run -e TARGET_VUS=1000 load-tests/ws-broadcast.k6.js

# 5,000 / 10,000+ clients (use distributed k6 workers)
k6 run -e TARGET_VUS=5000 -e WS_URL=ws://your-lb-host/ws?matchId=demo&since=0 load-tests/ws-broadcast.k6.js
```

## Recorded Results Template

| Stage | Target VUs | Instance Hardware | p95 Latency (ms) | p99 Latency (ms) | CPU % | RSS MB | Duplicate Balls | Dropped Balls |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| Baseline | 100 | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Mid | 1,000 | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| High | 10,000 | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
| Scale | 100,000 | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ | _TBD_ |
