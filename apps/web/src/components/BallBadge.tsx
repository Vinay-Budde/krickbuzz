export function BallBadge({
  label,
  wicket,
  runs,
  extraType,
}: {
  label: string;
  wicket?: boolean;
  runs?: number;
  extraType?: string | null;
}) {
  let cls = 'bg-slate-800 text-slate-200 border-slate-700';
  if (wicket) {
    cls = 'bg-rose-500/20 text-rose-300 border-rose-500/50';
  } else if (runs === 6) {
    cls = 'bg-emerald-500 text-slate-950 border-emerald-400 font-extrabold';
  } else if (runs === 4) {
    cls = 'bg-sky-500/25 text-sky-200 border-sky-400/50 font-bold';
  } else if (extraType === 'wide' || extraType === 'noball') {
    cls = 'bg-amber-500/20 text-amber-200 border-amber-500/40';
  } else if (runs === 0 && !extraType) {
    cls = 'bg-slate-900 text-slate-400 border-slate-800';
  }

  return (
    <span
      className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-1.5 font-mono text-xs font-semibold ${cls}`}
    >
      {label}
    </span>
  );
}
