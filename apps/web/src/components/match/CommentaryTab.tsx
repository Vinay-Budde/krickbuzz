import { Sparkles } from 'lucide-react';
import type { BallPayload } from '../../types';
import { BallBadge } from '../BallBadge';

function labelForBall(ball: BallPayload): string {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
  if (ball.extraType === 'noball') return ball.runs > 0 ? `${ball.runs}+Nb` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.extras}B`;
  if (ball.extraType === 'legbye') return `${ball.extras}Lb`;
  return String(ball.runs);
}

export function CommentaryTab({ balls }: { balls: BallPayload[] }) {
  if (balls.length === 0) {
    return (
      <div className="card-surface p-10 text-center">
        <p className="text-sm font-medium text-slate-300">No deliveries yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Live ball-by-ball commentary will stream here automatically.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {balls.map((ball) => (
        <article
          key={ball.seq}
          className={`card-surface animate-slide-in p-4 transition ${
            ball.wicket
              ? 'border-rose-500/40 bg-rose-950/15'
              : ball.runs === 6
                ? 'border-emerald-500/40 bg-emerald-950/15'
                : ball.runs === 4
                  ? 'border-sky-500/35 bg-sky-950/10'
                  : ''
          }`}
        >
          <div className="flex items-start gap-3.5">
            <div className="flex shrink-0 flex-col items-center gap-1">
              <span className="font-mono text-xs font-bold text-slate-400">
                {ball.over}.{ball.ball}
              </span>
              <BallBadge
                label={labelForBall(ball)}
                wicket={ball.wicket}
                runs={ball.runs}
                extraType={ball.extraType}
              />
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-200">
                  {ball.bowler} to {ball.batsman}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  Inn {ball.innings} • #{ball.seq}
                </span>
              </div>

              <p className="text-sm leading-relaxed text-slate-100">{ball.commentary}</p>

              {ball.aiCommentary && (
                <div className="flex items-start gap-1.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 px-2.5 py-1.5 text-xs text-emerald-200">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span>{ball.aiCommentary}</span>
                </div>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}
