import type { Server as HttpServer } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { redisBridge } from '../config/redis.js';
import { getMatchBallsSince } from '../services/matchService.js';
import type { BallPayload, WsOutgoingMessage } from '../types/index.js';

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  mode: 'replaying' | 'live';
  lastSentSeq: number;
  buffer: WsOutgoingMessage[];
  isAlive: boolean;
  connectedAt: number;
}

const MAX_BUFFERED_AMOUNT_BYTES = 1024 * 1024; // 1MB slow-client backpressure guard
const HEARTBEAT_INTERVAL_MS = 25000;

export class WsHub {
  private wss: WebSocketServer | null = null;
  private rooms = new Map<string, Set<ClientSession>>();
  private allSessions = new Set<ClientSession>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private redisInitialized = false;

  attach(server: HttpServer): WebSocketServer {
    if (this.wss) {
      return this.wss;
    }

    this.wss = new WebSocketServer({
      server,
      path: '/ws',
      perMessageDeflate: false, // Lower CPU overhead for high fan-out (100k scale principle)
    });

    this.wss.on('connection', (ws, req) => {
      void this.handleConnection(ws, req.url ?? '/ws');
    });

    this.heartbeatTimer = setInterval(() => {
      for (const session of this.allSessions) {
        if (!session.isAlive) {
          this.cleanupSession(session);
          session.ws.terminate();
          continue;
        }
        session.isAlive = false;
        if (session.ws.readyState === WebSocket.OPEN) {
          session.ws.ping();
        }
      }
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref?.();

    if (!this.redisInitialized) {
      this.redisInitialized = true;
      void redisBridge.init((matchId, rawPayload) => {
        try {
          const parsed = JSON.parse(rawPayload) as WsOutgoingMessage;
          this.dispatchLocal(matchId, parsed);
        } catch (err) {
          console.warn('[WsHub] Failed to parse Redis message:', err);
        }
      });
    }

    console.log('✅ Native WebSocket server attached at /ws');
    return this.wss;
  }

  private async handleConnection(ws: WebSocket, rawUrl: string): Promise<void> {
    let url: URL;
    try {
      url = new URL(rawUrl, 'http://localhost');
    } catch {
      ws.close(1008, 'Invalid connection URL');
      return;
    }

    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceParam = url.searchParams.get('since');
    const parsedSince =
      sinceParam !== null && sinceParam.trim() !== '' ? Number.parseInt(sinceParam, 10) : null;
    const shouldReplay = parsedSince !== null && Number.isFinite(parsedSince) && parsedSince >= 0;

    const session: ClientSession = {
      ws,
      matchId,
      mode: shouldReplay ? 'replaying' : 'live',
      lastSentSeq: shouldReplay ? parsedSince : 0,
      buffer: [],
      isAlive: true,
      connectedAt: Date.now(),
    };

    // STEP 1 (CRITICAL): Register session synchronously BEFORE any async DB query.
    // Any live ball arriving while historical replay runs is captured in session.buffer.
    this.registerSession(session);

    ws.on('pong', () => {
      session.isAlive = true;
    });

    ws.on('message', (data) => {
      session.isAlive = true;
      try {
        const text = data.toString();
        if (text === 'ping') {
          this.sendSafe(session, { type: 'pong' });
          return;
        }
        const msg = JSON.parse(text) as { type?: string };
        if (msg.type === 'ping') {
          this.sendSafe(session, { type: 'pong' });
        }
      } catch {
        // Ignore non-JSON heartbeat/noop client frames
      }
    });

    ws.on('close', () => this.cleanupSession(session));
    ws.on('error', () => this.cleanupSession(session));

    if (shouldReplay) {
      await this.performReplay(session, parsedSince);
    } else {
      this.sendSafe(session, {
        type: 'replay_complete',
        matchId,
        lastSeq: session.lastSentSeq,
      });
    }
  }

  private async performReplay(session: ClientSession, sinceSeq: number): Promise<void> {
    try {
      // STEP 2: Fetch every stored ball with seq > sinceSeq strictly ascending.
      const missedBalls = await getMatchBallsSince(session.matchId, sinceSeq);

      if (session.ws.readyState !== WebSocket.OPEN) {
        this.cleanupSession(session);
        return;
      }

      // STEP 3: Send historical balls strictly ascending, advancing lastSentSeq.
      for (const ball of missedBalls) {
        if (ball.seq > session.lastSentSeq) {
          this.sendBallEnvelope(session, ball);
          session.lastSentSeq = ball.seq;
        }
      }

      // STEP 4: Drain live buffer synchronously before switching mode -> 'live'.
      // Because Node.js is single-threaded between awaits, no live event can interleave
      // between draining the final buffer item and flipping session.mode = 'live'.
      const bufferedBalls: WsOutgoingMessage[] = [];
      const bufferedOthers: WsOutgoingMessage[] = [];

      for (const msg of session.buffer) {
        if (msg.type === 'ball' && typeof msg.seq === 'number') {
          bufferedBalls.push(msg);
        } else {
          bufferedOthers.push(msg);
        }
      }

      bufferedBalls.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

      for (const msg of bufferedBalls) {
        if (typeof msg.seq === 'number' && msg.seq > session.lastSentSeq) {
          this.sendSafe(session, msg);
          session.lastSentSeq = msg.seq;
        }
      }

      for (const msg of bufferedOthers) {
        this.sendSafe(session, msg);
      }

      session.buffer = [];
      session.mode = 'live';

      this.sendSafe(session, {
        type: 'replay_complete',
        matchId: session.matchId,
        lastSeq: session.lastSentSeq,
      });
    } catch (err) {
      console.error(`[WsHub] Replay failed for match=${session.matchId}:`, err);
      this.sendSafe(session, {
        type: 'error',
        matchId: session.matchId,
        message: 'Failed to replay missed balls',
      });
      // Do not drop connection silently; close with server error so client retries
      this.cleanupSession(session);
      if (session.ws.readyState === WebSocket.OPEN) {
        session.ws.close(1011, 'Replay error');
      }
    }
  }

  private registerSession(session: ClientSession): void {
    this.allSessions.add(session);
    let room = this.rooms.get(session.matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(session.matchId, room);
    }
    room.add(session);
  }

  private cleanupSession(session: ClientSession): void {
    this.allSessions.delete(session);
    const room = this.rooms.get(session.matchId);
    if (room) {
      room.delete(session);
      if (room.size === 0) {
        this.rooms.delete(session.matchId);
      }
    }
  }

  private sendBallEnvelope(session: ClientSession, ball: BallPayload): void {
    this.sendSafe(session, {
      type: 'ball',
      seq: ball.seq,
      matchId: ball.matchId,
      data: ball,
    });
  }

  private sendSafe(session: ClientSession, message: WsOutgoingMessage): void {
    if (session.ws.readyState !== WebSocket.OPEN) return;
    if (session.ws.bufferedAmount > MAX_BUFFERED_AMOUNT_BYTES) {
      // Backpressure protection: drop slow client to protect healthy fan-out
      console.warn(
        `[WsHub] Dropping slow client on match=${session.matchId} (bufferedAmount=${session.ws.bufferedAmount})`
      );
      this.cleanupSession(session);
      session.ws.terminate();
      return;
    }
    try {
      session.ws.send(JSON.stringify(message));
    } catch {
      this.cleanupSession(session);
    }
  }

  broadcastBall(matchId: string, ball: BallPayload): void {
    const envelope: WsOutgoingMessage = {
      type: 'ball',
      seq: ball.seq,
      matchId,
      data: ball,
    };
    this.broadcast(matchId, envelope);
  }

  broadcast(matchId: string, message: WsOutgoingMessage): void {
    if (redisBridge.isEnabled()) {
      void redisBridge.publish(matchId, JSON.stringify(message));
      return;
    }
    this.dispatchLocal(matchId, message);
  }

  private dispatchLocal(matchId: string, message: WsOutgoingMessage): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    for (const session of [...room]) {
      if (session.ws.readyState !== WebSocket.OPEN) {
        this.cleanupSession(session);
        continue;
      }

      if (session.mode === 'replaying') {
        session.buffer.push(message);
        continue;
      }

      if (message.type === 'ball' && typeof message.seq === 'number') {
        if (message.seq <= session.lastSentSeq) {
          continue; // Strict duplicate suppression
        }
        session.lastSentSeq = message.seq;
      }

      this.sendSafe(session, message);
    }
  }

  getStats(): {
    totalClients: number;
    rooms: Record<string, number>;
    redisScalingEnabled: boolean;
  } {
    const rooms: Record<string, number> = {};
    for (const [matchId, set] of this.rooms.entries()) {
      rooms[matchId] = set.size;
    }
    return {
      totalClients: this.allSessions.size,
      rooms,
      redisScalingEnabled: redisBridge.isEnabled(),
    };
  }

  async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const session of this.allSessions) {
      session.ws.close(1001, 'Server shutting down');
    }
    this.allSessions.clear();
    this.rooms.clear();
    if (this.wss) {
      await new Promise<void>((resolve) => this.wss?.close(() => resolve()));
      this.wss = null;
    }
    await redisBridge.close();
  }
}

export const wsHub = new WsHub();
