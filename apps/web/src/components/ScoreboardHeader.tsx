import { MapPin, Trophy } from 'lucide-react';
import type { ConnectionStatus, ScoreboardDTO } from '../types';
import { ConnectionBadge } from './ConnectionBadge';

function TeamCrest({ shortCode, accent }: { shortCode: string; accent: string }) {
  return (
    <div
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-mono text-xs font-extrabold tracking-wider text-slate-950 shadow-md ${accent}`}
    >
      {shortCode}
    </div>
  );
}

export function ScoreboardHeader({
  scoreboard,
  connectionStatus,
}: {
  scoreboard: ScoreboardDTO;
  connectionStatus: ConnectionStatus;
}) {
  const isLive = scoreboard.status === 'live';
  const battingShort =
    scoreboard.battingTeam === scoreboard.teamA
      ? scoreboard.teamAShort
      : scoreboard.teamBShort;
  const bowlingShort =
    scoreboard.bowlingTeam === scoreboard.teamA
      ? scoreboard.teamAShort
      : scoreboard.teamBShort;

  return (
    <section className="card-surface overflow-hidden bg-gradient-to-br from-[#0e192b] via-[#0b121e] to-[#0a1a1c]">
      <div className="border-b border-slate-800/70 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider ${
                isLive
                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  : scoreboard.status === 'innings_break'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : scoreboard.status === 'completed'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 text-slate-300 border border-slate-700'
              }`}
            >
              {isLive && <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse-dot" />}
              {scoreboard.status.replace('_', ' ')}
            </span>
            <span className="font-semibold text-slate-200">{scoreboard.format}</span>
            <span className="hidden sm:inline text-slate-600">•</span>
            <span className="inline-flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              {scoreboard.venue}
            </span>
          </div>
          <ConnectionBadge status={connectionStatus} />
        </div>
      </div>

      <div className="px-4 py-5 sm:px-6 sm:py-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <TeamCrest
                shortCode={battingShort}
                accent="bg-gradient-to-br from-emerald-400 to-teal-500"
              />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                    {scoreboard.battingTeam}
                  </h1>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                    Batting • Inn {scoreboard.currentInnings}
                  </span>
                </div>
                <p className="text-xs text-slate-400">
                  vs {scoreboard.bowlingTeam} ({bowlingShort})
                </p>
              </div>
            </div>

            {scoreboard.resultSummary && (
              <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
                <Trophy className="h-3.5 w-3.5" />
                {scoreboard.resultSummary}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-end gap-6">
            <div>
              <div className="font-mono text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                {scoreboard.runs}
                <span className="text-emerald-400">/</span>
                {scoreboard.wickets}
              </div>
              <div className="mt-1 font-mono text-sm text-slate-300">
                Overs <span className="font-bold text-white">{scoreboard.overs}</span>{' '}
                <span className="text-slate-500">/ {scoreboard.totalOvers}</span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 border-l border-slate-800 pl-5 text-xs">
              <div>
                <div className="text-slate-400">CRR</div>
                <div className="font-mono text-base font-bold text-emerald-300">
                  {scoreboard.runRate.toFixed(2)}
                </div>
              </div>
              {scoreboard.targetRuns !== null ? (
                <div>
                  <div className="text-slate-400">Target</div>
                  <div className="font-mono text-base font-bold text-amber-300">
                    {scoreboard.targetRuns}
                  </div>
                </div>
              ) : (
                <div>
                  <div className="text-slate-400">Extras</div>
                  <div className="font-mono text-base font-bold text-slate-200">
                    {scoreboard.extras.total}
                  </div>
                </div>
              )}
              {scoreboard.requiredRuns !== null && scoreboard.status === 'live' && (
                <div className="col-span-2 pt-0.5 text-[11px] font-medium text-amber-200">
                  Need {scoreboard.requiredRuns} off {scoreboard.ballsRemaining} balls
                  {scoreboard.requiredRunRate !== null
                    ? ` (RRR ${scoreboard.requiredRunRate.toFixed(2)})`
                    : ''}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Crease Strip */}
        <div className="mt-5 grid grid-cols-1 gap-3 border-t border-slate-800/70 pt-4 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
              Striker *
            </div>
            {scoreboard.striker ? (
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-white">
                  {scoreboard.striker.name}
                </span>
                <span className="font-mono text-sm font-bold text-emerald-300">
                  {scoreboard.striker.runs}({scoreboard.striker.balls})
                </span>
              </div>
            ) : (
              <div className="mt-0.5 text-xs text-slate-500">Waiting for delivery</div>
            )}
          </div>

          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Non-Striker
            </div>
            {scoreboard.nonStriker ? (
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-slate-200">
                  {scoreboard.nonStriker.name}
                </span>
                <span className="font-mono text-sm font-bold text-slate-200">
                  {scoreboard.nonStriker.runs}({scoreboard.nonStriker.balls})
                </span>
              </div>
            ) : (
              <div className="mt-0.5 text-xs text-slate-500">—</div>
            )}
          </div>

          <div className="rounded-xl bg-slate-900/60 px-3.5 py-2.5 border border-slate-800/70">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">
              Current Bowler
            </div>
            {scoreboard.currentBowler ? (
              <div className="mt-0.5 flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-semibold text-slate-200">
                  {scoreboard.currentBowler.name}
                </span>
                <span className="font-mono text-sm font-bold text-sky-300">
                  {scoreboard.currentBowler.wickets}-{scoreboard.currentBowler.runs} ({scoreboard.currentBowler.overs})
                </span>
              </div>
            ) : (
              <div className="mt-0.5 text-xs text-slate-500">—</div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
