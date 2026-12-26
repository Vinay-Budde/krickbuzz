import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Radio, Sparkles, Trophy, MessageSquare, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getApiErrorMessage, matchApi } from '../services/api';
import type { MatchListItem } from '../types';

export function HomePage() {
  const { user } = useAuth();
  const [matches, setMatches] = useState<MatchListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const list = await matchApi.list();
        if (active) {
          setMatches(list);
          setError(null);
        }
      } catch (err) {
        if (active) setError(getApiErrorMessage(err, 'Failed to load matches'));
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const featured = matches.find((m) => m.id === 'demo') ?? matches[0] ?? null;

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/80 bg-gradient-to-br from-[#0e1b2f] via-[#0b1320] to-[#081f1b] p-6 sm:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="relative grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-7">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Radio className="h-3.5 w-3.5 animate-pulse-dot" />
              Real-Time WebSocket Broadcast
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Every Ball. <span className="text-emerald-400">Live & AI-Powered.</span>
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Follow live cricket scores with guaranteed missed-ball replay, AI-grounded match Q&amp;A,
              over-by-over prediction battles, and moderated real-time fan chat.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link to="/match/demo" className="btn-primary px-6 py-3 text-sm">
                Open Live Match Centre
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to={user ? `/match/${featured?.id ?? 'demo'}?tab=predictions` : '/login'}
                className="btn-secondary px-6 py-3 text-sm"
              >
                {user ? 'Go to Predictions' : 'Join Predictions'}
              </Link>
            </div>
          </div>

          {featured && (
            <div className="lg:col-span-5">
              <Link
                to={`/match/${featured.id}`}
                className="block rounded-2xl border border-emerald-500/30 bg-slate-950/75 p-5 shadow-2xl transition hover:border-emerald-400/60"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-0.5 font-bold uppercase text-rose-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse-dot" />
                    {featured.status.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-slate-400">{featured.format} • {featured.id}</span>
                </div>
                <h2 className="mt-3 text-lg font-bold text-white">{featured.name}</h2>
                <p className="text-xs text-slate-400">{featured.venue}</p>

                <div className="mt-4 flex items-baseline justify-between border-t border-slate-800/80 pt-4">
                  <div>
                    <div className="text-xs font-medium text-emerald-400">
                      {featured.scoreboard.battingTeam}
                    </div>
                    <div className="font-mono text-3xl font-extrabold text-white">
                      {featured.scoreboard.runs}/{featured.scoreboard.wickets}
                    </div>
                  </div>
                  <div className="text-right font-mono text-xs text-slate-300">
                    <div>Overs: <span className="font-bold text-white">{featured.scoreboard.overs}</span></div>
                    <div className="mt-1">CRR: <span className="font-bold text-emerald-300">{featured.scoreboard.runRate.toFixed(2)}</span></div>
                  </div>
                </div>
              </Link>
            </div>
          )}
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { icon: Zap, title: 'Zero-Drop Replay', desc: 'Native /ws with sequence recovery guarantees no missed balls.' },
          { icon: Sparkles, title: 'Grounded AI', desc: 'Ask the Match answers solely from verified PostgreSQL stats.' },
          { icon: Trophy, title: 'Live Predictions', desc: 'Predict over run buckets and compete on the real-time board.' },
          { icon: MessageSquare, title: 'Moderated Chat', desc: 'Rate-limited fan rooms protected by AI content moderation.' },
        ].map((f) => (
          <div key={f.title} className="card-surface p-5">
            <f.icon className="h-5 w-5 text-emerald-400" />
            <h3 className="mt-3 text-sm font-bold text-white">{f.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-400">{f.desc}</p>
          </div>
        ))}
      </section>

      {/* All Matches */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">Live &amp; Upcoming Matches</h2>
          <span className="text-xs text-slate-400">{matches.length} available</span>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {[1, 2].map((i) => (
              <div key={i} className="card-surface h-40 animate-pulse bg-slate-900/60" />
            ))}
          </div>
        ) : error ? (
          <div className="card-surface border-rose-500/40 p-6 text-center text-sm text-rose-300">
            {error}
          </div>
        ) : matches.length === 0 ? (
          <div className="card-surface p-10 text-center text-sm text-slate-400">
            No matches found. Start the backend server to initialize the demo match.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {matches.map((m) => (
              <Link
                key={m.id}
                to={`/match/${m.id}`}
                className="card-surface group p-5 transition hover:border-emerald-500/50"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold uppercase ${
                      m.status === 'live'
                        ? 'bg-rose-500/20 text-rose-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {m.status === 'live' && (
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse-dot" />
                    )}
                    {m.status.replace('_', ' ')}
                  </span>
                  <span className="font-mono text-slate-500">{m.format}</span>
                </div>

                <h3 className="mt-3 text-lg font-bold text-white transition group-hover:text-emerald-300">
                  {m.name}
                </h3>
                <p className="text-xs text-slate-400">{m.venue}</p>

                <div className="mt-4 flex items-center justify-between border-t border-slate-800/70 pt-3">
                  <div className="font-mono text-lg font-extrabold text-white">
                    {m.scoreboard.runs}/{m.scoreboard.wickets}{' '}
                    <span className="text-xs font-medium text-slate-400">
                      ({m.scoreboard.overs} ov)
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400">
                    Match Centre <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
