import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { BallPayload } from '../types/index.js';

// Mock DB-backed ball history loader so integration tests verify WS protocol without requiring PostgreSQL
vi.mock('../services/matchService.js', () => ({
  getMatchBallsSince: vi.fn(async (matchId: string, since: number): Promise<BallPayload[]> => {
    const seeded: BallPayload[] = [
      {
        id: 'b-101',
        type: 'ball',
        seq: 101,
        matchId,
        innings: 1,
        over: 5,
        ball: 1,
        legalBall: true,
        batsman: 'Aarav Sharma',
        nonStriker: 'Rohan Mehta',
        bowler: 'Dev Patel',
        runs: 1,
        extras: 0,
        extraType: null,
        totalRuns: 1,
        wicket: false,
        wicketType: null,
        dismissedPlayer: null,
        commentary: 'Single pushed to mid-on.',
        aiCommentary: null,
        createdAt: new Date().toISOString(),
      },
      {
        id: 'b-102',
        type: 'ball',
        seq: 102,
        matchId,
        innings: 1,
        over: 5,
        ball: 2,
        legalBall: true,
        batsman: 'Rohan Mehta',
        nonStriker: 'Aarav Sharma',
        bowler: 'Dev Patel',
        runs: 4,
        extras: 0,
        extraType: null,
        totalRuns: 4,
        wicket: false,
        wicketType: null,
        dismissedPlayer: null,
        commentary: 'FOUR through the covers!',
        aiCommentary: null,
        createdAt: new Date().toISOString(),
      },
    ];
    return seeded.filter((b) => b.seq > since);
  }),
}));

import { WsHub } from './wsHub.js';

function makeBall(seq: number, matchId = 'demo'): BallPayload {
  return {
    id: `b-${seq}`,
    type: 'ball',
    seq,
    matchId,
    innings: 1,
    over: 5,
    ball: ((seq - 1) % 6) + 1,
    legalBall: true,
    batsman: 'Aarav Sharma',
    nonStriker: 'Rohan Mehta',
    bowler: 'Dev Patel',
    runs: 6,
    extras: 0,
    extraType: null,
    totalRuns: 6,
    wicket: false,
    wicketType: null,
    dismissedPlayer: null,
    commentary: 'Maximum over long-on!',
    aiCommentary: null,
    createdAt: new Date().toISOString(),
  };
}

function waitForMessages(ws: WebSocket, count: number, timeoutMs = 2000): Promise<Array<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const received: Array<Record<string, unknown>> = [];
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for ${count} messages; got ${received.length}`));
    }, timeoutMs);

    ws.on('message', (raw) => {
      const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
      received.push(parsed);
      if (received.length >= count) {
        clearTimeout(timer);
        resolve(received);
      }
    });
  });
}

describe('WsHub native /ws contract', () => {
  let server: http.Server | null = null;
  let hub: WsHub | null = null;

  afterEach(async () => {
    if (hub) {
      await hub.close();
      hub = null;
    }
    if (server) {
      await new Promise<void>((resolve) => server?.close(() => resolve()));
      server = null;
    }
  });

  async function startTestServer(): Promise<number> {
    server = http.createServer();
    hub = new WsHub();
    hub.attach(server);
    await new Promise<void>((resolve) => server!.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Failed to get server port');
    }
    return addr.port;
  }

  it('replays missed balls in ascending order with exact type:"ball" envelope and suppresses duplicates', async () => {
    const port = await startTestServer();
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=100`);

    const messagesPromise = waitForMessages(ws, 3);
    const messages = await messagesPromise;

    expect(messages[0]).toMatchObject({
      type: 'ball',
      seq: 101,
      matchId: 'demo',
    });
    expect(messages[0].data).toBeDefined();

    expect(messages[1]).toMatchObject({
      type: 'ball',
      seq: 102,
      matchId: 'demo',
    });
    expect(messages[2]).toMatchObject({
      type: 'replay_complete',
      matchId: 'demo',
      lastSeq: 102,
    });

    // Duplicate ball (seq 102) must be suppressed; live ball (seq 103) must be delivered
    const livePromise = waitForMessages(ws, 3);
    hub!.broadcastBall('demo', makeBall(102)); // duplicate — should be ignored
    hub!.broadcastBall('demo', makeBall(103)); // new live ball
    hub!.broadcast('demo', {
      type: 'ball_commentary',
      seq: 103,
      matchId: 'demo',
      data: { seq: 103, id: 'b-103', aiCommentary: 'Huge six over the rope!' },
    });
    hub!.broadcast('demo', {
      type: 'scoreboard',
      matchId: 'demo',
      data: { runs: 11, wickets: 0 },
    });

    const live = await livePromise;
    expect(live[0]).toMatchObject({
      type: 'ball',
      seq: 103,
      matchId: 'demo',
    });
    expect(live[1]).toMatchObject({
      type: 'ball_commentary',
      seq: 103,
      matchId: 'demo',
    });
    expect(live[2]).toMatchObject({
      type: 'scoreboard',
      matchId: 'demo',
    });

    ws.close();
  });

  it('broadcasts standalone type:"ball" events to multiple simultaneous clients', async () => {
    const port = await startTestServer();
    const c1 = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=102`);
    const c2 = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=demo&since=102`);

    await Promise.all([waitForMessages(c1, 1), waitForMessages(c2, 1)]);

    const p1 = waitForMessages(c1, 1);
    const p2 = waitForMessages(c2, 1);

    hub!.broadcastBall('demo', makeBall(103));

    const [m1, m2] = await Promise.all([p1, p2]);
    expect(m1[0]).toMatchObject({ type: 'ball', seq: 103, matchId: 'demo' });
    expect(m2[0]).toMatchObject({ type: 'ball', seq: 103, matchId: 'demo' });

    c1.close();
    c2.close();
  });
});
