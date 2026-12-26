import { useCallback, useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import {
  LayoutDashboard,
  ListOrdered,
  Target,
  Trophy,
  MessageSquare,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { ScoreboardHeader } from '../components/ScoreboardHeader';
import { OverviewTab } from '../components/match/OverviewTab';
import { CommentaryTab } from '../components/match/CommentaryTab';
import { PredictionsTab } from '../components/match/PredictionsTab';
import { LeaderboardTab } from '../components/match/LeaderboardTab';
import { FanChatTab } from '../components/match/FanChatTab';
import { AskMatchTab } from '../components/match/AskMatchTab';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMatchSocket } from '../hooks/useMatchSocket';
import { getApiErrorMessage, matchApi } from '../services/api';
import type {
  BallPayload,
  ChatMessageDTO,
  LeaderboardEntryDTO,
  PredictionDTO,
  ScoreboardDTO,
} from '../types';

type TabKey = 'overview' | 'commentary' | 'predictions' | 'leaderboard' | 'chat' | 'ask';

const TABS: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'commentary', label: 'Commentary', icon: ListOrdered },
  { key: 'predictions', label: 'Predictions', icon: Target },
  { key: 'leaderboard', label: 'Leaderboard', icon: Trophy },
  { key: 'chat', label: 'Fan Chat', icon: MessageSquare },
  { key: 'ask', label: 'Ask the Match', icon: Sparkles },
];

export function MatchCentrePage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const matchId = id || 'demo';
  const { user } = useAuth();
  const toast = useToast();

  const initialTabParam = searchParams.get('tab') as TabKey | null;
  const validTab =
    initialTabParam && TABS.some((t) => t.key === initialTabParam)
      ? initialTabParam
      : 'overview';
  const [tab, setTab] = useState<TabKey>(validTab);

  useEffect(() => {
    const param = searchParams.get('tab') as TabKey | null;
    if (param && TABS.some((t) => t.key === param) && param !== tab) {
      setTab(param);
    }
  }, [searchParams, tab]);

  const handleTabChange = (next: TabKey) => {
    setTab(next);
    setSearchParams(next === 'overview' ? {} : { tab: next }, { replace: true });
  };
  const [scoreboard, setScoreboard] = useState<ScoreboardDTO | null>(null);
  const [balls, setBalls] = useState<BallPayload[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntryDTO[]>([]);
  const [predictions, setPredictions] = useState<PredictionDTO[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessageDTO[]>([]);
  const [initialSeq, setInitialSeq] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadPredictions = useCallback(async () => {
    if (!user) {
      setPredictions([]);
      return;
    }
    try {
      const list = await matchApi.getPredictions(matchId);
      setPredictions(list);
    } catch {
      // Non-fatal
    }
  }, [matchId, user]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    Promise.all([
      matchApi.get(matchId),
      matchApi.getBalls(matchId, 0),
      matchApi.getLeaderboard(matchId),
      matchApi.getChat(matchId),
    ])
      .then(([matchRes, ballList, lbList, chatList]) => {
        if (!active) return;
        setScoreboard(matchRes.scoreboard);
        const sortedDesc = [...ballList].sort((a, b) => b.seq - a.seq);
        setBalls(sortedDesc);
        setInitialSeq(matchRes.scoreboard.lastSeq);
        setLeaderboard(lbList);
        setChatMessages(chatList);
      })
      .catch((err) => {
        if (!active) return;
        setError(getApiErrorMessage(err, `Could not load match '${matchId}'`));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions]);

  const handleBall = useCallback((ball: BallPayload) => {
    setBalls((prev) => {
      if (prev.some((b) => b.seq === ball.seq)) return prev;
      return [ball, ...prev].sort((a, b) => b.seq - a.seq).slice(0, 300);
    });
  }, []);

  const handleBallCommentary = useCallback((seq: number, aiCommentary: string) => {
    setBalls((prev) =>
      prev.map((b) => (b.seq === seq ? { ...b, aiCommentary } : b))
    );
  }, []);

  const handleScoreboard = useCallback((sb: ScoreboardDTO) => {
    setScoreboard(sb);
  }, []);

  const handleChat = useCallback((msg: ChatMessageDTO) => {
    setChatMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg].slice(-120);
    });
  }, []);

  const handleLeaderboard = useCallback((entries: LeaderboardEntryDTO[]) => {
    setLeaderboard(entries);
  }, []);

  const handlePredictionScored = useCallback(
    (data: { innings: number; over: number; actualRuns: number; winningBucket: string }) => {
      toast.push(
        'info',
        `Over ${data.over} (Inn ${data.innings}) scored: ${data.actualRuns} runs (${data.winningBucket})`
      );
      void loadPredictions();
    },
    [loadPredictions, toast]
  );

  const { connectionStatus } = useMatchSocket({
    matchId,
    initialSeq,
    enabled: !loading && !error,
    onBall: handleBall,
    onBallCommentary: handleBallCommentary,
    onScoreboard: handleScoreboard,
    onChat: handleChat,
    onLeaderboard: handleLeaderboard,
    onPredictionScored: handlePredictionScored,
  });

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl space-y-5 px-4 py-8 sm:px-6 lg:px-8">
        <div className="card-surface h-48 animate-pulse bg-slate-900/60" />
        <div className="card-surface h-12 animate-pulse bg-slate-900/60" />
        <div className="card-surface h-64 animate-pulse bg-slate-900/60" />
      </div>
    );
  }

  if (error || !scoreboard) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <div className="card-surface p-8">
          <h2 className="text-xl font-bold text-white">Match Unavailable</h2>
          <p className="mt-2 text-sm text-rose-300">{error || 'Match not found'}</p>
          <Link to="/" className="btn-primary mt-5">
            <ArrowLeft className="h-4 w-4" /> Back to Matches
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 transition hover:text-emerald-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Matches
        </Link>
        <span className="font-mono text-[11px] text-slate-500">Match ID: {matchId}</span>
      </div>

      <ScoreboardHeader scoreboard={scoreboard} connectionStatus={connectionStatus} />

      {/* Navigation Tabs */}
      <div
        className="flex gap-1.5 overflow-x-auto rounded-2xl border border-slate-800/80 bg-[#0b121e] p-1.5"
        role="tablist"
        aria-label="Match centre sections"
      >
        {TABS.map(({ key, label, icon: Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={active}
              onClick={() => handleTabChange(key)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2 text-sm font-medium transition ${
                active
                  ? 'bg-emerald-500 text-slate-950 font-semibold shadow-md shadow-emerald-500/20'
                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div>
        {tab === 'overview' && <OverviewTab scoreboard={scoreboard} />}
        {tab === 'commentary' && <CommentaryTab balls={balls} />}
        {tab === 'predictions' && (
          <PredictionsTab
            matchId={matchId}
            scoreboard={scoreboard}
            predictions={predictions}
            onSubmitted={() => void loadPredictions()}
          />
        )}
        {tab === 'leaderboard' && <LeaderboardTab entries={leaderboard} />}
        {tab === 'chat' && <FanChatTab matchId={matchId} messages={chatMessages} />}
        {tab === 'ask' && <AskMatchTab matchId={matchId} />}
      </div>
    </div>
  );
}
