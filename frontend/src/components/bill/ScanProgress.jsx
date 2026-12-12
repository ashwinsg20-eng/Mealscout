import { useEffect, useRef, useState } from 'react';
import { Check, Loader2, X, Circle, RotateCcw } from 'lucide-react';

export const STAGES = {
  read: 'Reading screenshot',
  items: 'Extracting food items',
  charges: 'Identifying additional charges',
  totals: 'Reviewing bill totals',
  search: 'Searching comparable deals',
  analysis: 'Preparing savings analysis',
};

/**
 * Shows only stages that correspond to real requests (OCR → parse → compare) and what each actually found.
 * No percentages: the server does not report progress within a request, so none is invented.
 */
export default function ScanProgress({ stages, startedAt, onCancel, onRetry, error, title = 'Scanning your bill' }) {
  const running = stages.some((s) => s.status === 'active');
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [running]);
  const ref = useRef(null);
  useEffect(() => {
    ref.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [startedAt]);
  const secs = startedAt ? Math.max(0, Math.round((now - startedAt) / 1000)) : 0;
  return (
    <section ref={ref} className="ms-bs-card ms-bs-in-anim scroll-mb-24 p-4 sm:p-5" aria-live="polite" aria-busy={running}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-[#312E81] dark:text-violet-100">{title}</h2>
        {running && <span className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{secs}s</span>}
      </div>
      <ol className="space-y-2.5">
        {stages.map((s) => (
          <li key={s.id} className="flex items-start gap-3">
            <StageIcon status={s.status} />
            <div className="min-w-0">
              <p className={`text-sm font-semibold ${s.status === 'pending' ? 'text-slate-400 dark:text-slate-500' : s.status === 'error' ? 'text-red-600 dark:text-red-400' : 'text-slate-800 dark:text-slate-100'}`}>{STAGES[s.id]}</p>
              {s.detail && <p className="text-xs text-slate-500 dark:text-slate-400">{s.detail}</p>}
            </div>
          </li>
        ))}
      </ol>
      {error && (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        {running && onCancel && (
          <button type="button" className="ms-bs-ghost flex h-10 items-center gap-1.5 px-4 text-sm" onClick={onCancel}>
            <X className="h-4 w-4" aria-hidden /> Cancel
          </button>
        )}
        {!running && error && onRetry && (
          <button type="button" className="ms-bs-btn flex h-10 items-center gap-1.5 px-4 text-sm" onClick={onRetry}>
            <RotateCcw className="h-4 w-4" aria-hidden /> Try again
          </button>
        )}
      </div>
    </section>
  );
}

function StageIcon({ status }) {
  const base = 'mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full';
  if (status === 'done') return <span className={`${base} bg-[#183F32] text-[#D9F99D]`}><Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="done" /></span>;
  if (status === 'active') return <span className={`${base} text-[#7C3AED]`}><Loader2 className="h-5 w-5 animate-spin motion-reduce:animate-none" aria-label="in progress" /></span>;
  if (status === 'error') return <span className={`${base} bg-red-600 text-white`}><X className="h-3.5 w-3.5" strokeWidth={3} aria-label="failed" /></span>;
  if (status === 'warn') return <span className={`${base} bg-[#FF8A3D] text-white text-xs font-black`} aria-label="needs review">!</span>;
  return <span className={`${base} text-slate-300 dark:text-slate-600`}><Circle className="h-4 w-4" aria-label="waiting" /></span>;
}
