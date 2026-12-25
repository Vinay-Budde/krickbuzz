import { useCallback, useEffect, useState } from 'react';
import { Shield, Play, Square, StepForward, RotateCcw, Activity, Users, Radio } from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { adminApi, getApiErrorMessage, matchApi } from '../services/api';

interface AdminStatus {
  simulators: Array<{
    matchId: string;
    running: boolean;
    intervalMs: number;
    ticksExecuted: number;
    lastBallSeq: number;
    lastTickAt: string | null;
  }>;
  websocket: {
    totalClients: number;
    rooms: Record<string, number>;
    redisScalingEnabled: boolean;
  };
  ai: {
    provider: string;
    configured: boolean;
  };
  counts: {
    matches: number;
    users: number;
    balls: number;
    predictions: number;
    chatMessages: number;
  };
  matches: Array<{
    id: string;
    name: string;
    status: string;
    currentInnings: number;
    battingTeam: string;
    bowlingTeam: string;
    isSimulatorAuto: boolean;
  }>;
  uptimeSeconds: number;
}

export function AdminPage() {
  const toast = useToast();
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyMatch, setBusyMatch] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const data = (await adminApi.getStatus()) as AdminStatus;
      setStatus(data);
    } catch (err) {
      toast.push('error', getApiErrorMessage(err, 'Failed to load admin status'));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  const control = async (matchId: string, action: 'start' | 'stop' | 'step' | 'reset') => {
    setBusyMatch(`${matchId}:${action}`);
    try {
      await matchApi.simulate(matchId, action);
      toast.push('success', `Simulator action '${action}' completed for ${matchId}`);
      await load();
    } catch (err) {
      toast.push('error', getApiErrorMessage(err, `Failed to ${action} simulator`));
    } finally {
      setBusyMatch(null);
    }
  };

  if (loading || !status) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="card-surface h-48 animate-pulse bg-slate-900/60" />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/30">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-white">Admin Control Centre</h1>
            <p className="text-xs text-slate-400">
              Simulator orchestration, WebSocket telemetry, and system health
            </p>
          </div>
        </div>
        <span className="font-mono text-xs text-slate-400">
          Uptime: {Math.floor(status.uptimeSeconds / 60)}m {status.uptimeSeconds % 60}s
        </span>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card-surface p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Radio className="h-4 w-4 text-emerald-400" />
            Active WS Clients
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-white">
            {status.websocket.totalClients}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Redis Pub/Sub: {status.websocket.redisScalingEnabled ? 'Enabled' : 'Single-node'}
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Activity className="h-4 w-4 text-sky-400" />
            Balls Stored
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-white">
            {status.counts.balls}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Matches: {status.counts.matches}
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Users className="h-4 w-4 text-purple-400" />
            Registered Users
          </div>
          <div className="mt-2 font-mono text-3xl font-extrabold text-white">
            {status.counts.users}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            Predictions: {status.counts.predictions}
          </div>
        </div>

        <div className="card-surface p-5">
          <div className="text-xs text-slate-400">AI Provider</div>
          <div className="mt-2 text-xl font-extrabold uppercase text-emerald-300">
            {status.ai.provider}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            {status.ai.configured ? 'Live API key active' : 'Deterministic DB fallback'}
          </div>
        </div>
      </div>

      {/* Match Simulator Controls */}
      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-800/70 px-5 py-4">
          <h2 className="text-sm font-bold text-white">Match Simulators</h2>
        </div>
        <div className="divide-y divide-slate-800/60">
          {status.matches.map((m) => {
            const sim = status.simulators.find((s) => s.matchId === m.id);
            const running = sim?.running ?? false;
            return (
              <div
                key={m.id}
                className="flex flex-col gap-4 px-5 py-4 lg:flex-row lg:items-center lg:justify-between"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-white">{m.name}</span>
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
                      {m.id}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        running
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {running ? 'Running' : 'Stopped'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {m.battingTeam} vs {m.bowlingTeam} • Status: {m.status} • Last Seq:{' '}
                    {sim?.lastBallSeq ?? 0} • Ticks: {sim?.ticksExecuted ?? 0}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={busyMatch !== null}
                    onClick={() => void control(m.id, 'step')}
                    className="btn-secondary py-2 text-xs"
                  >
                    <StepForward className="h-3.5 w-3.5" />
                    Step 1 Ball
                  </button>
                  {running ? (
                    <button
                      disabled={busyMatch !== null}
                      onClick={() => void control(m.id, 'stop')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Pause
                    </button>
                  ) : (
                    <button
                      disabled={busyMatch !== null}
                      onClick={() => void control(m.id, 'start')}
                      className="btn-primary py-2 text-xs"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Start Auto
                    </button>
                  )}
                  <button
                    disabled={busyMatch !== null}
                    onClick={() => void control(m.id, 'reset')}
                    className="btn-secondary py-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    New Cycle
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
