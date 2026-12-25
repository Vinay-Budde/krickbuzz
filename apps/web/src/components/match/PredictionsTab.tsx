import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Target, CheckCircle2, Clock } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { getApiErrorMessage, matchApi } from '../../services/api';
import type { PredictionBucket, PredictionDTO, ScoreboardDTO } from '../../types';

const BUCKETS: Array<{ value: PredictionBucket; label: string; desc: string }> = [
  { value: '0-5', label: '0–5 Runs', desc: 'Tight bowling over' },
  { value: '6-10', label: '6–10 Runs', desc: 'Balanced batting over' },
  { value: '11+', label: '11+ Runs', desc: 'Big boundary over' },
];

export function PredictionsTab({
  matchId,
  scoreboard,
  predictions,
  onSubmitted,
}: {
  matchId: string;
  scoreboard: ScoreboardDTO;
  predictions: PredictionDTO[];
  onSubmitted: () => void;
}) {
  const { user } = useAuth();
  const toast = useToast();
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submitting, setSubmitting] = useState(false);

  const upcomingOver = scoreboard.upcomingOverNumber;
  const currentInnings = scoreboard.currentInnings;
  const isLocked =
    scoreboard.isUpcomingOverStarted ||
    scoreboard.status === 'completed' ||
    upcomingOver >= scoreboard.totalOvers;

  const existingForUpcoming = predictions.find(
    (p) => p.innings === currentInnings && p.over === upcomingOver
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSubmitting(true);
    try {
      await matchApi.submitPrediction(matchId, currentInnings, upcomingOver, selectedBucket);
      toast.push(
        'success',
        `Prediction locked in: ${selectedBucket} runs for Innings ${currentInnings}, Over ${upcomingOver}`
      );
      onSubmitted();
    } catch (err) {
      toast.push('error', getApiErrorMessage(err, 'Could not submit prediction'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
              <Target className="h-4 w-4" />
              Over Prediction Challenge
            </div>
            <h3 className="mt-1 text-lg font-bold text-white">
              Predict Innings {currentInnings}, Over {upcomingOver} ({upcomingOver}.1 – {upcomingOver}.6)
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Exact bucket = <strong className="text-emerald-300">10 pts</strong> • Adjacent ={' '}
              <strong className="text-amber-300">3 pts</strong> • Other = 0 pts
            </p>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              isLocked || existingForUpcoming
                ? 'border border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
            }`}
          >
            {isLocked || existingForUpcoming ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                {existingForUpcoming ? 'Submitted' : 'Locked'}
              </>
            ) : (
              <>
                <Clock className="h-3.5 w-3.5" />
                Open
              </>
            )}
          </span>
        </div>

        {!user ? (
          <div className="mt-5 rounded-xl border border-slate-800 bg-slate-900/60 p-4 text-center">
            <p className="text-sm text-slate-300">
              Sign in to submit predictions and climb the live leaderboard.
            </p>
            <div className="mt-3 flex justify-center gap-2">
              <Link to="/login" className="btn-secondary">
                Log in
              </Link>
              <Link to="/signup" className="btn-primary">
                Create account
              </Link>
            </div>
          </div>
        ) : existingForUpcoming ? (
          <div className="mt-5 flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <div className="text-sm text-emerald-100">
              You predicted <strong className="font-mono">{existingForUpcoming.bucket}</strong> runs for
              Innings {existingForUpcoming.innings}, Over {existingForUpcoming.over}. Points will be
              awarded automatically when the over finishes.
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={isLocked || submitting}
                    onClick={() => setSelectedBucket(b.value)}
                    className={`rounded-xl border p-4 text-left transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/15 ring-1 ring-emerald-400/50'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <div className="font-mono text-base font-extrabold text-white">{b.label}</div>
                    <div className="mt-1 text-xs text-slate-400">{b.desc}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="submit"
              disabled={isLocked || submitting}
              className="btn-primary w-full sm:w-auto"
            >
              {submitting ? 'Submitting...' : `Lock Prediction: ${selectedBucket} Runs`}
            </button>
          </form>
        )}
      </div>

      {/* Prediction History */}
      <div className="card-surface overflow-hidden">
        <div className="border-b border-slate-800/70 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">Your Prediction History</h3>
        </div>
        {!user ? (
          <p className="p-6 text-center text-sm text-slate-500">
            Log in to track your predictions and points.
          </p>
        ) : predictions.length === 0 ? (
          <p className="p-6 text-center text-sm text-slate-500">
            You haven&apos;t made any predictions for this match yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-sm">
              <thead className="bg-slate-900/60 text-[11px] uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="px-5 py-2.5">Innings / Over</th>
                  <th className="px-3 py-2.5">Pick</th>
                  <th className="px-3 py-2.5">Actual</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-5 py-2.5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {predictions.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-2.5 font-mono text-slate-200">
                      Inn {p.innings} • Ov {p.over}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-white">{p.bucket}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-300">
                      {p.actualRuns !== null ? `${p.actualRuns} (${p.winningBucket})` : '—'}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {p.points !== null ? (
                        <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                          Scored
                        </span>
                      ) : p.locked ? (
                        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">
                          Locked
                        </span>
                      ) : (
                        <span className="rounded-full bg-slate-800 px-2 py-0.5 text-slate-300">
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono font-bold">
                      {p.points === null ? (
                        <span className="text-slate-500">—</span>
                      ) : p.points === 10 ? (
                        <span className="text-emerald-400">+{p.points}</span>
                      ) : p.points === 3 ? (
                        <span className="text-amber-300">+{p.points}</span>
                      ) : (
                        <span className="text-slate-400">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
