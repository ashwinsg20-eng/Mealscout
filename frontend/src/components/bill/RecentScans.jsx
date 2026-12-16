import { useState } from 'react';
import { History, Trash2, RotateCcw, ChevronDown } from 'lucide-react';
import { PlatformBadge } from '../ui.jsx';
import { inr, dateIN, platformName } from '../../utils/format.js';

/** Saved structured scan summaries (account or this browser). No screenshots, no OCR text. */
export default function RecentScans({ scans, loading, signedIn, onRemove, onClear, onReopen }) {
  const [open, setOpen] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  if (loading) return <div className="ms-skel h-24 rounded-[20px]" aria-label="Loading recent scans" />;
  if (!scans.length) return null;
  return (
    <section className="ms-bs-card p-4 sm:p-5" aria-labelledby="bs-recent">
      <div className="flex items-center justify-between gap-2">
        <h2 id="bs-recent" className="flex items-center gap-2 text-base font-bold"><History className="h-5 w-5 text-[#7C3AED]" aria-hidden /> Recent Scans</h2>
        {confirmClear ? (
          <span className="flex items-center gap-2 text-xs">
            Delete all {scans.length}?
            <button type="button" className="font-bold text-red-600" onClick={() => (onClear(), setConfirmClear(false))}>Yes, clear</button>
            <button type="button" className="font-semibold text-slate-500" onClick={() => setConfirmClear(false)}>Cancel</button>
          </span>
        ) : (
          <button type="button" className="text-xs font-semibold text-red-600 dark:text-red-400" onClick={() => setConfirmClear(true)}>Clear all</button>
        )}
      </div>
      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{signedIn ? 'Saved to your account.' : 'Saved in this browser only.'} Summaries only: no screenshots.</p>
      <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
        {scans.map((s) => {
          const isOpen = open === s._id;
          return (
            <li key={s._id} className="py-2.5">
              <div className="flex items-start gap-3">
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpen(isOpen ? null : s._id)} aria-expanded={isOpen}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {s.platformId ? <PlatformBadge id={s.platformId} /> : <span className="text-xs text-slate-500">Platform not set</span>}
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">{dateIN(s.createdAt)}</span>
                    {s.source === 'manual' && <span className="text-[10px] font-semibold uppercase text-slate-400">manual</span>}
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold">{s.items.map((i) => `${i.quantity}× ${i.name}`).join(', ')}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Paid {inr(s.finalPaise)}
                    {s.savingsPaise > 0 ? <span className="font-semibold text-[#15803D] dark:text-[#D9F99D]"> · could save {inr(s.savingsPaise)} ({s.savingsPct}%)</span> : s.best ? <span> · best deal found</span> : null}
                  </p>
                </button>
                <ChevronDown className={`mt-1 h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
              </div>
              {isOpen && (
                <div className="mt-2 rounded-xl bg-[#F7F3FF] p-3 text-xs dark:bg-violet-500/10">
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
                    <dt className="text-slate-500">Restaurant</dt><dd className="truncate">{s.restaurantName || '—'}</dd>
                    <dt className="text-slate-500">Food subtotal</dt><dd>{inr(s.subtotalPaise)}</dd>
                    <dt className="text-slate-500">Additional charges</dt><dd>{inr(s.additionalPaise)}</dd>
                    <dt className="text-slate-500">Discounts</dt><dd>{s.discountPaise == null ? '—' : `−${inr(s.discountPaise)}`}</dd>
                    <dt className="text-slate-500">Final paid</dt><dd className="font-bold">{inr(s.finalPaise)}</dd>
                    {s.best && (<><dt className="text-slate-500">Best alternative</dt><dd>{inr(s.best.finalPaise)} · {platformName(s.best.platformId)} ({s.best.matchType})</dd></>)}
                    {s.healthScore != null && (<><dt className="text-slate-500">Health score</dt><dd>{s.healthScore} · {s.healthLabel}</dd></>)}
                  </dl>
                  <p className="mt-2 text-[11px] text-slate-500">Alternative prices reflect MealScout’s data at the time of the scan.</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button type="button" className="ms-bs-ghost flex h-9 items-center gap-1.5 px-3" onClick={() => onReopen(s)}><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Re-check prices</button>
                    <button type="button" className="ms-bs-ghost flex h-9 items-center gap-1.5 px-3 text-red-600 dark:text-red-400" onClick={() => onRemove(s._id)}><Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete</button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
