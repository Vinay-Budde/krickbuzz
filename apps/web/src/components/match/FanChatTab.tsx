import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Send, AlertCircle, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getApiErrorMessage, matchApi } from '../../services/api';
import type { ChatMessageDTO } from '../../types';

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export function FanChatTab({
  matchId,
  messages,
}: {
  matchId: string;
  messages: ChatMessageDTO[];
}) {
  const { user } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !user) return;
    setError(null);
    setSending(true);
    try {
      await matchApi.sendChat(matchId, text.trim());
      setText('');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to send message'));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="card-surface flex h-[540px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-800/70 px-5 py-3.5">
        <div>
          <h3 className="text-sm font-bold text-white">Live Fan Chat</h3>
          <p className="text-[11px] text-slate-400">
            Rate limit: 5 msgs / 10s • AI moderated
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          Protected
        </span>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-slate-500">
            No messages yet. Start the conversation!
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500/30 to-sky-500/30 text-[11px] font-bold text-emerald-200 border border-emerald-500/20">
                {initials(m.userName)}
              </div>
              <div className="min-w-0 flex-1 rounded-xl border border-slate-800/70 bg-slate-900/60 px-3 py-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-white">{m.userName}</span>
                  {m.userRole === 'admin' && (
                    <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-300">
                      Admin
                    </span>
                  )}
                  <span className="ml-auto text-[10px] text-slate-500">
                    {new Date(m.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p className="mt-1 break-words text-sm text-slate-200">{m.text}</p>
              </div>
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-slate-800/70 bg-slate-950/50 p-3">
        {error && (
          <div className="mb-2 flex items-center gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {user ? (
          <form onSubmit={handleSend} className="flex gap-2">
            <input
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={400}
              placeholder="Share your reaction to the match..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            <button type="submit" disabled={sending || !text.trim()} className="btn-primary px-4">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1 text-xs text-slate-400">
            <span>Log in to join the live fan chat.</span>
            <Link to="/login" className="btn-primary py-1.5 text-xs">
              Log in
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
