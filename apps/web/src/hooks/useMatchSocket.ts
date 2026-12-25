import { useEffect, useRef, useState } from 'react';
import type {
  BallPayload,
  ChatMessageDTO,
  ConnectionStatus,
  LeaderboardEntryDTO,
  ScoreboardDTO,
} from '../types';

interface UseMatchSocketOptions {
  matchId: string;
  initialSeq: number;
  enabled: boolean;
  onBall: (ball: BallPayload) => void;
  onBallCommentary: (seq: number, aiCommentary: string) => void;
  onScoreboard: (scoreboard: ScoreboardDTO) => void;
  onChat: (message: ChatMessageDTO) => void;
  onLeaderboard: (entries: LeaderboardEntryDTO[]) => void;
  onPredictionScored?: (data: {
    innings: number;
    over: number;
    actualRuns: number;
    winningBucket: string;
  }) => void;
}

function buildWsUrl(matchId: string, since: number): string {
  const configured = import.meta.env.VITE_WS_URL;
  if (configured) {
    return `${configured}?matchId=${encodeURIComponent(matchId)}&since=${since}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;
}

export function useMatchSocket(opts: UseMatchSocketOptions) {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const lastSeqRef = useRef<number>(opts.initialSeq);
  const callbacksRef = useRef(opts);
  callbacksRef.current = opts;

  useEffect(() => {
    if (opts.initialSeq > lastSeqRef.current) {
      lastSeqRef.current = opts.initialSeq;
    }
  }, [opts.initialSeq]);

  useEffect(() => {
    if (!opts.enabled || !opts.matchId) {
      setStatus('disconnected');
      return;
    }

    let unmounted = false;
    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let attempt = 0;

    const connect = () => {
      if (unmounted) return;
      setStatus(attempt === 0 ? 'reconnecting' : 'reconnecting');

      const url = buildWsUrl(opts.matchId, lastSeqRef.current);
      ws = new WebSocket(url);

      ws.onopen = () => {
        if (unmounted) return;
        attempt = 0;
        setStatus('connected');

        if (pingTimer) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        if (unmounted) return;
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            seq?: number;
            data?: unknown;
          };

          if (msg.type === 'ball' && msg.data) {
            const ball = msg.data as BallPayload;
            if (typeof ball.seq === 'number') {
              if (ball.seq <= lastSeqRef.current) {
                return; // Prevent duplicate processing during replay/reconnect
              }
              lastSeqRef.current = ball.seq;
            }
            callbacksRef.current.onBall(ball);
          } else if (msg.type === 'ball_commentary' && msg.data) {
            const d = msg.data as { seq: number; aiCommentary: string };
            callbacksRef.current.onBallCommentary(d.seq, d.aiCommentary);
          } else if (msg.type === 'scoreboard' && msg.data) {
            callbacksRef.current.onScoreboard(msg.data as ScoreboardDTO);
          } else if (msg.type === 'chat' && msg.data) {
            callbacksRef.current.onChat(msg.data as ChatMessageDTO);
          } else if (msg.type === 'leaderboard' && msg.data) {
            const d = msg.data as { entries: LeaderboardEntryDTO[] };
            callbacksRef.current.onLeaderboard(d.entries ?? []);
          } else if (msg.type === 'prediction_scored' && msg.data) {
            callbacksRef.current.onPredictionScored?.(
              msg.data as {
                innings: number;
                over: number;
                actualRuns: number;
                winningBucket: string;
              }
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (pingTimer) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (unmounted) return;
        attempt += 1;
        setStatus(attempt >= 5 ? 'disconnected' : 'reconnecting');
        const delay = Math.min(1000 * Math.pow(1.6, attempt - 1), 8000);
        reconnectTimer = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      unmounted = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [opts.matchId, opts.enabled]);

  return { connectionStatus: status, lastSeqRef };
}
