import { Trophy } from 'lucide-react';
import type { LeaderboardEntryDTO } from '../../types';

export function LeaderboardTab({ entries }: { entries: LeaderboardEntryDTO[] }) {
  return (
    <div className="card-surface overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/70 px-5 py-4">
        <div className="flex items-center gap-2">
          <Trophy className="h-5 w-5 text-amber-400" />
          <h3 className="text-sm font-bold text-white">Live Prediction Leaderboard</h3>
        </div>
        <span className="text-xs text-slate-400">{entries.length} players</span>
      </div>

      {entries.length === 0 ? (
        <div className="p-10 text-center">
          <p className="text-sm text-slate-300">No predictions scored yet</p>
          <p className="mt-1 text-xs text-slate-500">
            Be the first to predict the upcoming over and take #1 on the board!
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[440px] text-left text-sm">
            <thead className="bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-2.5">Rank</th>
                <th className="px-3 py-2.5">Fan</th>
                <th className="px-3 py-2.5 text-right">Correct</th>
                <th className="px-3 py-2.5 text-right">Total Picks</th>
                <th className="px-5 py-2.5 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {entries.map((entry) => (
                <tr key={entry.userId} className="hover:bg-slate-900/40">
                  <td className="px-5 py-3">
                    <span
                      className={`inline-flex h-7 w-7 items-center justify-center rounded-full font-mono text-xs font-extrabold ${
                        entry.rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : entry.rank === 2
                            ? 'bg-slate-300 text-slate-950'
                            : entry.rank === 3
                              ? 'bg-orange-500/80 text-slate-950'
                              : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {entry.rank}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-semibold text-white">{entry.username}</td>
                  <td className="px-3 py-3 text-right font-mono text-emerald-300">
                    {entry.correctPredictions}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-slate-300">
                    {entry.totalPredictions}
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-base font-extrabold text-white">
                    {entry.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
