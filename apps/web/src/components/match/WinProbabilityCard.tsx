import { Activity } from 'lucide-react';
import type { ScoreboardDTO } from '../../types';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

function computeClientWinProb(sb: ScoreboardDTO) {
  const maxBalls = Math.max(6, sb.totalOvers * 6);
  const ballsRemaining = Math.max(0, maxBalls - sb.legalBalls);
  const wicketsInHand = Math.max(0, 10 - sb.wickets);
  const parRate = sb.totalOvers <= 20 ? 8.2 : 5.5;

  if (sb.status === 'completed' && sb.winnerTeam) {
    const batWon = sb.winnerTeam === sb.battingTeam;
    return { batPct: batWon ? 100 : 0, bowlPct: batWon ? 0 : 100 };
  }

  let raw = 0.5;
  if (sb.currentInnings >= 2 && sb.targetRuns !== null) {
    const needed = Math.max(0, sb.targetRuns - sb.runs);
    if (needed === 0) raw = 1;
    else if (wicketsInHand === 0 || ballsRemaining === 0) raw = 0;
    else {
      const rrr = (needed / ballsRemaining) * 6;
      const resourceFactor = (wicketsInHand / 10) * 0.75 + (ballsRemaining / maxBalls) * 0.25;
      raw = sigmoid((parRate - rrr) * 0.42 + (resourceFactor - 0.5) * 1.4);
    }
  } else if (sb.legalBalls > 0 || sb.wickets > 0) {
    const crr = sb.legalBalls > 0 ? (sb.runs / sb.legalBalls) * 6 : parRate;
    const rateEdge = (crr - parRate) * 0.28;
    const wicketPenalty = (sb.wickets - (sb.legalBalls / maxBalls) * 5) * -0.25;
    raw = sigmoid(rateEdge + wicketPenalty);
  }

  const batPct = clamp(Math.round(raw * 100), 0, 100);
  return { batPct, bowlPct: 100 - batPct };
}

export function WinProbabilityCard({ scoreboard }: { scoreboard: ScoreboardDTO }) {
  const { batPct, bowlPct } = computeClientWinProb(scoreboard);

  return (
    <div className="card-surface p-5">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-4 w-4 text-emerald-400" />
          Live Win Probability
        </div>
        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-medium text-slate-400">
          Deterministic Model
        </span>
      </div>

      <div className="flex items-center justify-between text-sm font-bold">
        <div>
          <span className="text-emerald-300">{scoreboard.battingTeam}</span>
          <span className="ml-2 font-mono text-white">{batPct}%</span>
        </div>
        <div className="text-right">
          <span className="mr-2 font-mono text-white">{bowlPct}%</span>
          <span className="text-sky-300">{scoreboard.bowlingTeam}</span>
        </div>
      </div>

      <div
        className="mt-2.5 flex h-3 w-full overflow-hidden rounded-full bg-slate-800"
        role="img"
        aria-label={`Win probability: ${scoreboard.battingTeam} ${batPct} percent, ${scoreboard.bowlingTeam} ${bowlPct} percent`}
      >
        <div
          className="h-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-500"
          style={{ width: `${batPct}%` }}
        />
        <div
          className="h-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-500"
          style={{ width: `${bowlPct}%` }}
        />
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        Updates live from current runs, wickets in hand, overs remaining, and target. Totals 100%.
      </p>
    </div>
  );
}
