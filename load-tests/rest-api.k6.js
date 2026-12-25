import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '10s', target: 50 },
    { duration: '30s', target: Number(__ENV.TARGET_VUS || 100) },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<250', 'p(99)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE = __ENV.API_URL || 'http://localhost:4000';

export default function () {
  const health = http.get(`${BASE}/api/health`);
  check(health, { 'health 200': (r) => r.status === 200 });

  const matches = http.get(`${BASE}/api/matches`);
  check(matches, { 'matches 200': (r) => r.status === 200 });

  const balls = http.get(`${BASE}/api/matches/demo/balls?since=0`);
  check(balls, { 'balls 200': (r) => r.status === 200 });

  const leaderboard = http.get(`${BASE}/api/matches/demo/leaderboard`);
  check(leaderboard, { 'leaderboard 200': (r) => r.status === 200 });

  sleep(0.5);
}
