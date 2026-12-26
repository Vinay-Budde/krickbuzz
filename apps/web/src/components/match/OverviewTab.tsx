import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { Sparkles, Users } from 'lucide-react';
import type { ScoreboardDTO } from '../../types';
import { BallBadge } from '../BallBadge';
import { WinProbabilityCard } from './WinProbabilityCard';

export function OverviewTab({ scoreboard }: { scoreboard: ScoreboardDTO }) {
  const chartData = [...scoreboard.recentOvers]
    .reverse()
    .map((o) => ({
      name: `Ov ${o.displayOver}`,
      runs: o.runs,
      wickets: o.wickets,
    }));

  return (
    <div className="space-y-6">
      <WinProbabilityCard scoreboard={scoreboard} />
      {/* Innings Summaries (AI Highlights) */}
      {scoreboard.inningsSummaries.length > 0 && (
        <div className="card-surface p-5 border-emerald-500/30 bg-gradient-to-br from-emerald-950/30 to-[#0d1522]">
          <div className="mb-3 flex items-center gap-2 text-sm font-bold text-emerald-300">
            <Sparkles className="h-4 w-4" />
            AI Innings Summary
          </div>
          <div className="space-y-4">
            {scoreboard.inningsSummaries.map((s) => (
              <div key={s.innings} className="space-y-1.5">
                <p className="text-sm font-semibold text-white">
                  Innings {s.innings}: {s.battingTeam} — {s.totalRuns}/{s.wickets}
                </p>
                <p className="text-xs text-slate-300">{s.summary}</p>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-300">
                  {s.highlights.map((h, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Partnership & Recent Overs */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="card-surface p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Users className="h-4 w-4 text-emerald-400" />
            Current Partnership
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-mono text-3xl font-extrabold text-white">
              {scoreboard.partnership.runs}
            </span>
            <span className="text-sm text-slate-400">
              runs ({scoreboard.partnership.balls} balls)
            </span>
          </div>
          {scoreboard.partnership.batters.length > 0 && (
            <p className="mt-2 text-xs text-slate-300">
              {scoreboard.partnership.batters.join(' & ')}
            </p>
          )}
          <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-800/70 pt-3 text-center">
            <div>
              <div className="text-[10px] uppercase text-slate-500">4s</div>
              <div className="font-mono text-sm font-bold text-sky-300">{scoreboard.fours}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">6s</div>
              <div className="font-mono text-sm font-bold text-emerald-300">{scoreboard.sixes}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-500">Extras</div>
              <div className="font-mono text-sm font-bold text-amber-300">
                {scoreboard.extras.total}
              </div>
            </div>
          </div>
        </div>

        <div className="card-surface p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Recent Overs Run Flow
            </h3>
            <span className="text-xs text-slate-500">Runs per over</span>
          </div>
          {chartData.length > 0 ? (
            <div className="h-36 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 4, right: 8, left: -24, bottom: 0 }}>
                  <XAxis dataKey="name" tick={{ fill: '#94a3b8', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: '#64748b', fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b121e',
                      border: '1px solid #1e293b',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#f1f5f9',
                    }}
                  />
                  <Bar dataKey="runs" radius={[6, 6, 0, 0]} maxBarSize={36}>
                    {chartData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={entry.wickets > 0 ? '#f43f5e' : entry.runs >= 11 ? '#10b981' : '#38bdf8'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-36 items-center justify-center text-sm text-slate-500">
              Over chart will appear once deliveries are bowled.
            </div>
          )}
        </div>
      </div>

      {/* Over-by-over pills */}
      {scoreboard.recentOvers.length > 0 && (
        <div className="card-surface p-5">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Recent Overs Breakdown
          </h3>
          <div className="space-y-2.5">
            {scoreboard.recentOvers.slice(0, 5).map((ov) => (
              <div
                key={`${ov.innings}-${ov.over}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/70 bg-slate-900/50 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-3">
                  <span className="font-mono text-xs font-bold text-slate-300">
                    Ov {ov.displayOver}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {ov.balls.map((b) => (
                      <BallBadge
                        key={b.seq}
                        label={b.label}
                        wicket={b.wicket}
                        runs={b.runs}
                        extraType={b.extraType}
                      />
                    ))}
                  </div>
                </div>
                <div className="font-mono text-xs font-bold text-emerald-300">
                  {ov.runs} runs {ov.wickets > 0 ? `• ${ov.wickets} wkt` : ''}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Batting Table */}
      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-800/70 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            Batting — {scoreboard.battingTeam}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-2.5">Batter</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">B</th>
                <th className="px-3 py-2.5 text-right">4s</th>
                <th className="px-3 py-2.5 text-right">6s</th>
                <th className="px-5 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {scoreboard.batters.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                    No batting statistics yet.
                  </td>
                </tr>
              ) : (
                scoreboard.batters.map((b) => (
                  <tr key={b.name} className="hover:bg-slate-900/40">
                    <td className="px-5 py-2.5">
                      <div className="font-medium text-white">
                        {b.name}
                        {b.onStrike && <span className="ml-1 text-emerald-400">*</span>}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {b.out ? b.dismissal || 'out' : 'not out'}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-white">
                      {b.runs}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {b.balls}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {b.fours}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {b.sixes}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-emerald-300">
                      {b.strikeRate.toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-800/70 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            Bowling — {scoreboard.bowlingTeam}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-5 py-2.5">Bowler</th>
                <th className="px-3 py-2.5 text-right">O</th>
                <th className="px-3 py-2.5 text-right">M</th>
                <th className="px-3 py-2.5 text-right">R</th>
                <th className="px-3 py-2.5 text-right">W</th>
                <th className="px-5 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {scoreboard.bowlers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-6 text-center text-slate-500">
                    No bowling statistics yet.
                  </td>
                </tr>
              ) : (
                scoreboard.bowlers.map((bw) => (
                  <tr key={bw.name} className="hover:bg-slate-900/40">
                    <td className="px-5 py-2.5 font-medium text-white">{bw.name}</td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {bw.overs}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {bw.maidens}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-slate-300">
                      {bw.runs}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-rose-300">
                      {bw.wickets}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono text-sky-300">
                      {bw.economy.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
