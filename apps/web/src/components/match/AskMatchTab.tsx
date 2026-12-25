import React, { useState } from 'react';
import { Sparkles, Send, Database, Loader2 } from 'lucide-react';
import { getApiErrorMessage, matchApi } from '../../services/api';

const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'What is the current run rate?',
  'Which bowler has taken the most wickets?',
  'How many sixes have been hit?',
  'What happened in the previous over?',
];

interface QaEntry {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  source?: string;
}

export function AskMatchTab({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QaEntry[]>([
    {
      id: 0,
      role: 'assistant',
      text: 'Ask me anything about this match! Every answer is grounded directly in stored PostgreSQL match statistics.',
      source: 'database-engine',
    },
  ]);

  const ask = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || loading) return;

    setHistory((prev) => [...prev, { id: Date.now(), role: 'user', text: trimmed }]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await matchApi.ask(matchId, trimmed);
      setHistory((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          text: res.answer,
          source: res.source,
        },
      ]);
    } catch (err) {
      setHistory((prev) => [
        ...prev,
        {
          id: Date.now() + 1,
          role: 'assistant',
          text: getApiErrorMessage(err, 'Unable to answer right now.'),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void ask(question);
  };

  return (
    <div className="card-surface flex h-[540px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/70 px-5 py-3.5">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-bold text-white">Ask the Match AI</h3>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
          <Database className="h-3 w-3" />
          DB-Grounded
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-slate-800/60 bg-slate-950/40 px-4 py-2.5">
        {SUGGESTED_QUESTIONS.map((sq) => (
          <button
            key={sq}
            type="button"
            disabled={loading}
            onClick={() => void ask(sq)}
            className="rounded-full border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[11px] text-slate-300 transition hover:border-emerald-500/50 hover:text-emerald-200 disabled:opacity-50"
          >
            {sq}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {history.map((item) => (
          <div
            key={item.id}
            className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                item.role === 'user'
                  ? 'bg-emerald-500 font-medium text-slate-950'
                  : 'border border-slate-800 bg-slate-900/80 text-slate-100'
              }`}
            >
              <p>{item.text}</p>
              {item.role === 'assistant' && item.source && (
                <div className="mt-1.5 text-[10px] uppercase tracking-wider text-slate-500">
                  Source: {item.source === 'gemini' ? 'Gemini + Match DB' : 'Verified Match DB'}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="inline-flex items-center gap-2 rounded-2xl border border-slate-800 bg-slate-900/80 px-4 py-2.5 text-xs text-slate-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
              Querying match database...
            </div>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-800/70 bg-slate-950/50 p-3">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about scores, top scorer, wickets, overs..."
          className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
        />
        <button type="submit" disabled={loading || !question.trim()} className="btn-primary px-4">
          <Send className="h-4 w-4" />
          <span className="hidden sm:inline">Ask</span>
        </button>
      </form>
    </div>
  );
}
