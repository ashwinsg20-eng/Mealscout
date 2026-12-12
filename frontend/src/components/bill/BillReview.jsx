import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Trash2, CheckCircle2, AlertTriangle, HelpCircle, Wand2, ShieldCheck, ArrowRight } from 'lucide-react';
import { api } from '../../services/api.js';
import { inr, platformName } from '../../utils/format.js';
import { BILL_PLATFORMS, CHARGE_FIELDS, billFromForm, blankItem, confTone, isBadMoney } from '../../utils/bill.js';

const TONE_LABEL = { high: 'High confidence', medium: 'Check this', low: 'Low confidence: check', unknown: 'Not found' };
const TONE_DOT = { high: 'bg-[#16A34A]', medium: 'bg-[#FF8A3D]', low: 'bg-red-500', unknown: 'bg-slate-300 dark:bg-slate-600' };

/**
 * Editable review of the extracted (or manually entered) bill. Every field can be corrected; empty = unknown.
 * Reconciliation is recomputed live by the server (same engine as the comparison) and never changes the bill:
 * a suggested fix is applied only when the user taps it. Comparison requires explicit confirmation.
 */
export default function BillReview({ form, setForm, onCompare, busy, meta, hasLocation, onSetLocation }) {
  const [confirmed, setConfirmed] = useState(false);
  const [check, setCheck] = useState(null);
  const bill = useMemo(() => billFromForm(form), [form]);
  const billKey = JSON.stringify(bill);
  const seq = useRef(0);
  const [checkErr, setCheckErr] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  // Any edit invalidates an earlier confirmation.
  useEffect(() => setConfirmed(false), [billKey]);

  useEffect(() => {
    const id = ++seq.current;
    let retry;
    const run = (attempt) =>
      api
        .post('/bills/validate', { bill })
        .then((r) => id === seq.current && (setCheck(r.data), setCheckErr(false)))
        .catch(() => {
          if (id !== seq.current) return;
          if (attempt < 2) retry = setTimeout(() => run(attempt + 1), 1500);
          else setCheckErr(true);
        });
    const t = setTimeout(() => run(0), 350);
    return () => (clearTimeout(t), clearTimeout(retry));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [billKey, retryTick]);

  const ocr = form.source === 'ocr';
  const edit = (patch, editedKey) => setForm((f) => ({ ...f, ...patch, edited: editedKey ? { ...f.edited, [editedKey]: true } : f.edited }));
  const setCharge = (k) => (e) => setForm((f) => ({ ...f, charges: { ...f.charges, [k]: e.target.value }, edited: { ...f.edited, [k]: true } }));
  const setItem = (key, patch) => setForm((f) => ({ ...f, items: f.items.map((i) => (i.key === key ? { ...i, ...patch, edited: true } : i)) }));
  const addItem = () => setForm((f) => ({ ...f, items: [...f.items, blankItem(Math.max(0, ...f.items.map((i) => i.key)) + 1)] }));
  const removeItem = (key) => setForm((f) => ({ ...f, items: f.items.length > 1 ? f.items.filter((i) => i.key !== key) : [blankItem(key + 1)] }));

  const applySuggestion = (s) => {
    const to = String(s.to / 100);
    if (s.path.startsWith('items.')) {
      const n = Number(s.path.split('.')[1]);
      const target = form.items.filter((i) => i.name.trim())[n];
      if (target) setItem(target.key, { price: to });
    } else setForm((f) => ({ ...f, charges: { ...f.charges, [s.path]: to }, edited: { ...f.edited, [s.path]: true } }));
  };
  const labelFor = (path) => {
    if (!path.startsWith('items.')) return CHARGE_FIELDS.find(([k]) => k === path)?.[1] || path;
    return form.items.filter((i) => i.name.trim())[Number(path.split('.')[1])]?.name || 'an item';
  };

  const badMoney = form.items.some((i) => isBadMoney(i.price)) || Object.values(form.charges).some(isBadMoney);
  const problems = [];
  if (!bill.items.length) problems.push('Add at least one food item.');
  if (bill.finalPaise == null) problems.push('Enter the final amount you paid. It is needed to calculate savings.');
  if (badMoney) problems.push('Fix the amounts marked in red (numbers only, e.g. 249.50).');
  if (!hasLocation) problems.push('Set your delivery area so nearby alternatives can be found.');
  const rec = check?.reconciliation;
  const mismatch = rec?.checks?.some((c) => c.ok === false);
  const canCompare = !problems.length && confirmed && !busy;

  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-review-h">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="bs-review-h" className="text-lg font-black text-[#312E81] dark:text-violet-100">{ocr ? 'Check what we read' : 'Enter your bill'}</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {ocr ? 'Correct anything that’s wrong. Leave a field empty if it isn’t on your bill: unknown is not the same as ₹0.' : 'Type what your bill shows. Leave a field empty if it isn’t on your bill.'}
          </p>
        </div>
        {ocr && meta && (
          <p className="rounded-full bg-[#F0E9FF] px-3 py-1 text-[11px] font-semibold text-[#5B21B6] dark:bg-violet-500/15 dark:text-violet-200">
            OCR read {meta.lineCount} lines · avg confidence {Math.round((meta.meanConfidence || 0) * 100)}%
          </p>
        )}
      </div>
      {ocr && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400" aria-label="Confidence legend">
          {['high', 'medium', 'low', 'unknown'].map((t) => (
            <li key={t} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${TONE_DOT[t]}`} aria-hidden />{TONE_LABEL[t]}</li>
          ))}
        </ul>
      )}
      {meta?.notes?.length > 0 && (
        <ul className="mt-3 space-y-1 rounded-xl bg-[#FFF4EC] px-3 py-2 text-xs text-[#9A3412] dark:bg-orange-500/10 dark:text-orange-200">
          {meta.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
      )}

      {/* platform + restaurant */}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Labeled label="Platform" tone={ocr && !form.edited.platformId ? confTone(form.platformConf) : null} htmlFor="bs-platform">
          <select id="bs-platform" className="ms-bs-in" value={form.platformId} onChange={(e) => edit({ platformId: e.target.value }, 'platformId')} data-tone={ocr && !form.edited.platformId && !form.platformId ? 'medium' : undefined}>
            <option value="">Not sure / other</option>
            {BILL_PLATFORMS.map((p) => <option key={p} value={p}>{platformName(p)}</option>)}
          </select>
        </Labeled>
        <Labeled label="Restaurant" tone={ocr && !form.edited.restaurantName ? confTone(form.restaurantName ? form.restaurantConf : null) : null} htmlFor="bs-rest">
          <input id="bs-rest" className="ms-bs-in" maxLength={80} value={form.restaurantName} placeholder="Unknown" onChange={(e) => edit({ restaurantName: e.target.value }, 'restaurantName')} />
        </Labeled>
      </div>

      {/* items */}
      <h3 className="mt-5 text-sm font-bold text-slate-800 dark:text-slate-100">Food items</h3>
      <div className="mt-2 space-y-2">
        <div className="hidden grid-cols-[1fr_64px_104px_36px] gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 sm:grid">
          <span>Dish</span><span>Qty</span><span>Price (₹)</span><span />
        </div>
        {form.items.map((it, n) => {
          const tone = ocr && !it.edited && it.confidence != null ? confTone(it.confidence) : null;
          return (
            <div key={it.key} className="grid grid-cols-[64px_1fr_36px] items-center gap-2 rounded-xl border border-[#F0E9FF] p-2 sm:grid-cols-[1fr_64px_104px_36px] sm:border-0 sm:p-0 dark:border-[#2E2846]">
              <input className="ms-bs-in col-span-3 sm:col-span-1" value={it.name} maxLength={80} placeholder="Dish name" aria-label={`Item ${n + 1} name`} onChange={(e) => setItem(it.key, { name: e.target.value })} data-tone={tone === 'high' ? undefined : tone} title={tone ? TONE_LABEL[tone] : undefined} />
              <input className="ms-bs-in text-center" inputMode="numeric" value={it.quantity} aria-label={`Item ${n + 1} quantity`} onChange={(e) => setItem(it.key, { quantity: e.target.value.replace(/\D/g, '').slice(0, 2), quantityAssumed: false })} data-tone={ocr && it.quantityAssumed && !it.edited ? 'medium' : undefined} title={it.quantityAssumed ? 'Quantity not shown on the bill: assumed 1' : undefined} />
              <input className="ms-bs-in text-right" inputMode="decimal" value={it.price} placeholder="Unknown" aria-label={`Item ${n + 1} line price in rupees`} onChange={(e) => setItem(it.key, { price: e.target.value })} data-bad={isBadMoney(it.price)} />
              <button type="button" className="grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40" onClick={() => removeItem(it.key)} aria-label={`Remove item ${n + 1}`}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          );
        })}
        {ocr && form.items.some((i) => i.quantityAssumed && !i.edited) && <p className="text-[11px] text-[#C2410C] dark:text-orange-300">Orange quantity: not printed on the bill, so 1 was assumed. Please check.</p>}
        <button type="button" className="ms-bs-ghost flex h-9 items-center gap-1.5 px-3 text-sm" onClick={addItem} disabled={form.items.length >= 30}>
          <Plus className="h-4 w-4" aria-hidden /> Add item
        </button>
      </div>

      {/* charges */}
      <h3 className="mt-5 text-sm font-bold text-slate-800 dark:text-slate-100">Bill totals & charges</h3>
      <div className="mt-2 grid gap-x-4 gap-y-2 sm:grid-cols-2">
        {CHARGE_FIELDS.map(([k, label]) => {
          const tone = ocr && !form.edited[k] ? confTone(form.conf[k]) : null;
          const v = form.charges[k];
          return (
            <Labeled key={k} label={label} tone={tone} htmlFor={'bs-' + k} strong={k === 'finalPaise'} edited={form.edited[k] && ocr}>
              <div className="relative">
                <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-slate-400">{k === 'discountPaise' ? '−₹' : '₹'}</span>
                <input id={'bs-' + k} className={`ms-bs-in text-right ${k === 'discountPaise' ? 'pl-7' : 'pl-6'}`} inputMode="decimal" value={v} placeholder="Unknown" onChange={setCharge(k)} data-tone={tone === 'high' || tone === 'unknown' ? undefined : tone} data-bad={isBadMoney(v)} />
              </div>
            </Labeled>
          );
        })}
      </div>

      {/* reconciliation */}
      <div className="mt-5 rounded-2xl bg-[#F7F3FF] p-3 dark:bg-violet-500/10" aria-live="polite">
        <p className="text-xs font-bold uppercase tracking-wide text-[#5B21B6] dark:text-violet-300">Does it add up?</p>
        {checkErr ? (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            Couldn’t check the totals right now.{' '}
            <button type="button" className="font-semibold text-[#7C3AED] underline" onClick={() => (setCheckErr(false), setRetryTick((n) => n + 1))}>Try again</button>
          </p>
        ) : !rec ? (
          <div className="ms-skel mt-2 h-10 rounded-lg" aria-label="Checking totals" />
        ) : (
          <>
            <ul className="mt-2 space-y-1.5">
              {rec.checks.map((c) => (
                <li key={c.id} className="flex items-start gap-2 text-sm">
                  {c.ok === true ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" aria-label="OK" /> : c.ok === false ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FF8A3D]" aria-label="Mismatch" /> : <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-label="Cannot check" />}
                  <span className="text-slate-700 dark:text-slate-200">{c.message}</span>
                </li>
              ))}
            </ul>
            {rec.subtotalSource === 'items' && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">No item total on the bill: the sum of item prices ({inr(rec.subtotalPaise)}) is used for the check only.</p>}
            {rec.suggestions?.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {rec.suggestions.map((s) => (
                  <div key={s.path} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2 text-xs dark:bg-white/5">
                    <Wand2 className="h-4 w-4 text-[#7C3AED]" aria-hidden />
                    <span className="flex-1">
                      Possible misread in <strong>{labelFor(s.path)}</strong>: {inr(s.from)} → {inr(s.to)}. {s.reason}
                    </span>
                    <button type="button" className="ms-bs-ghost h-8 px-3" onClick={() => applySuggestion(s)}>Use {inr(s.to)}</button>
                  </div>
                ))}
              </div>
            )}
            {check.breakdown?.additionalPct != null && (
              <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                Additional charges: <strong>{inr(check.breakdown.additionalPaise)}</strong> ({check.breakdown.additionalPct}% of the final bill).
              </p>
            )}
          </>
        )}
      </div>

      {/* confirm */}
      <div className="mt-4 space-y-3">
        {problems.length > 0 && (
          <ul className="space-y-1 text-xs text-[#9A3412] dark:text-orange-200">
            {problems.map((p) => <li key={p}>• {p}</li>)}
          </ul>
        )}
        {!hasLocation && (
          <button type="button" className="ms-bs-ghost h-10 px-4 text-sm" onClick={onSetLocation}>Set delivery area</button>
        )}
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#E9E2FB] p-3 text-sm dark:border-[#2E2846]">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[#7C3AED]" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>
            <span className="font-semibold">These details match my bill.</span>
            {mismatch && <span className="block text-xs text-[#C2410C] dark:text-orange-300">The totals don’t fully add up. You can still continue: the comparison uses exactly the numbers above.</span>}
          </span>
        </label>
        <button type="button" className="ms-bs-btn flex h-12 w-full items-center justify-center gap-2 px-4 text-base" disabled={!canCompare} onClick={() => onCompare(bill)}>
          <ShieldCheck className="h-5 w-5" aria-hidden /> Compare across 5 platforms <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </section>
  );
}

function Labeled({ label, tone, htmlFor, children, strong, edited }) {
  return (
    <div>
      <label htmlFor={htmlFor} className={`mb-1 flex items-center gap-1.5 text-xs ${strong ? 'font-bold text-slate-800 dark:text-slate-100' : 'font-semibold text-slate-600 dark:text-slate-300'}`}>
        {tone && <span className={`h-2 w-2 rounded-full ${TONE_DOT[tone]}`} title={TONE_LABEL[tone]} aria-hidden />}
        {label}
        {tone && tone !== 'high' && <span className="sr-only">({TONE_LABEL[tone]})</span>}
        {edited && <span className="ml-auto text-[10px] font-semibold text-[#7C3AED]">edited by you</span>}
      </label>
      {children}
    </div>
  );
}
