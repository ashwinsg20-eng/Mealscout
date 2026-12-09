// Group meal recommendation results: alternatives, budget ring, editable combo, 5-platform comparison,
// single vs multi-platform, preference satisfaction, savings and explanation.
import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, Trash2, RefreshCw, Replace, CheckCircle2, XCircle, AlertTriangle, Sparkles, Info, Clock, Star, RotateCcw, PlusCircle, Loader2 } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';
import { BudgetRing, AnimatedRupees } from './GroupArt.jsx';
import { PlatformBadge, DietDot } from '../ui.jsx';
import { inr, platformName } from '../../utils/format.js';

const ROLE_LABEL = { main: 'Main', side: 'Snack', dessert: 'Dessert', beverage: 'Drink', bread: 'Bread' };
const ART = { 'fast food': 'fast food', 'healthy food': 'healthy food', 'north indian': 'north indian', 'south indian': 'south indian' };

export function Conflicts({ conflicts }) {
  if (!conflicts?.length) return null;
  return (
    <div className="space-y-2" role="alert">
      {conflicts.map((c, i) => (
        <div key={i} className="ms-a-gp-in rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm dark:border-amber-500/40 dark:bg-amber-500/10">
          <p className="flex items-start gap-2 font-semibold text-amber-900 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {c.message}
          </p>
          {c.suggestion && <p className="mt-1 pl-6 text-amber-800 dark:text-amber-300/90">{c.suggestion}</p>}
        </div>
      ))}
    </div>
  );
}

export default function PlanResults({ result, size, budgetPaise, members = [], onEvaluate, onRegenerate, regenerating, onActivePlan }) {
  const plans = result?.plans || [];
  const [activeId, setActiveId] = useState(plans[0]?.id);
  const [edited, setEdited] = useState(null); // { baseId, plan }
  const [busy, setBusy] = useState(false);
  const [editError, setEditError] = useState('');
  useEffect(() => {
    setActiveId(plans[0]?.id);
    setEdited(null);
  }, [result]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = plans.find((p) => p.id === activeId) || plans[0];
  const plan = edited && edited.baseId === base?.id ? edited.plan : base;
  useEffect(() => {
    if (plan) onActivePlan?.(plan);
  }, [plan]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!plans.length) return null;
  const ch = plan.evaluation.chosen;
  const menus = result.restaurantMenus || {};

  const apply = async (items) => {
    if (!items.length) return setEditError('A plan needs at least one dish.');
    setBusy(true);
    setEditError('');
    try {
      const p = await onEvaluate(items);
      setEdited({ baseId: base.id, plan: p });
    } catch (e) {
      setEditError(e?.response?.data?.error?.message || e?.response?.data?.message || 'Could not recalculate this plan.');
    } finally {
      setBusy(false);
    }
  };
  const cur = plan.items.map((i) => ({ restaurantId: i.restaurantId, dishId: i.dishId, quantity: i.quantity }));
  const setQty = (k, q) => apply(q <= 0 ? cur.filter((_, i) => i !== k) : cur.map((x, i) => (i === k ? { ...x, quantity: Math.min(50, q) } : x)));
  const replace = (k, dishId) => {
    const exists = cur.findIndex((x, i) => i !== k && x.restaurantId === cur[k].restaurantId && x.dishId === dishId);
    if (exists >= 0) apply(cur.map((x, i) => (i === exists ? { ...x, quantity: Math.min(50, x.quantity + cur[k].quantity) } : x)).filter((_, i) => i !== k));
    else apply(cur.map((x, i) => (i === k ? { ...x, dishId } : x)));
  };
  const add = (restaurantId, dishId) => {
    const exists = cur.findIndex((x) => x.restaurantId === restaurantId && x.dishId === dishId);
    apply(exists >= 0 ? cur.map((x, i) => (i === exists ? { ...x, quantity: Math.min(50, x.quantity + 1) } : x)) : [...cur, { restaurantId, dishId, quantity: 1 }]);
  };

  const pct = ch ? (ch.totalPaise / budgetPaise) * 100 : 0;
  const tone = !ch ? 'red' : pct > 100 ? 'red' : pct >= 90 ? 'amber' : 'green';

  return (
    <div className="space-y-5">
      {/* Alternatives */}
      <div role="tablist" aria-label="Recommendations" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0">
        {plans.map((p) => {
          const on = p.id === base.id;
          return (
            <button key={p.id} role="tab" aria-selected={on} onClick={() => setActiveId(p.id)} className={`ms-chip shrink-0 rounded-2xl border px-3.5 py-2 text-left ${on ? 'border-[#6D28D9] bg-[#6D28D9] text-white shadow-[0_6px_14px_-8px_rgba(109,40,217,0.8)]' : 'border-[#E9E2FB] bg-white text-[#19251E] dark:border-white/10 dark:bg-[#1B1F2A] dark:text-gray-100'}`}>
              <span className="block text-[11px] font-bold uppercase tracking-wide opacity-80">{p.labels.join(' · ')}</span>
              <span className="block text-[15px] font-extrabold">{inr(p.evaluation.chosen?.totalPaise)}</span>
            </button>
          );
        })}
      </div>

      {/* Summary */}
      <section key={plan.key + (edited ? 'e' : '')} className="ms-a-gp-in rounded-[20px] border border-[#E9E2FB] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#161A24]" aria-label="Plan summary">
        {edited && edited.baseId === base.id && (
          <div className="mb-3 flex items-center justify-between gap-2 rounded-xl bg-[#EDE9FE] px-3 py-2 text-xs font-semibold text-[#5B21B6] dark:bg-[#6D28D9]/20 dark:text-[#DDD6FE]">
            <span>Showing your edited plan (recalculated)</span>
            <button className="inline-flex min-h-[32px] items-center gap-1 underline" onClick={() => setEdited(null)}><RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reset</button>
          </div>
        )}
        <div className="flex items-center gap-4">
          <BudgetRing pct={pct} tone={tone} sub={tone === 'red' ? 'over budget' : 'of budget'} />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#64748B] dark:text-gray-400">Final payable{ch?.type === 'split' ? ' · split order' : ch ? ` on ${platformName(ch.platformId)}` : ''}</p>
            <AnimatedRupees paise={ch?.totalPaise} className="block text-[28px] font-extrabold leading-tight tracking-tight text-[#19251E] dark:text-white" />
            <dl className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5 text-[12.5px]">
              <dt className="text-[#64748B] dark:text-gray-400">Per person</dt>
              <dd className="text-right font-bold">{inr(ch?.perPersonPaise)}</dd>
              <dt className="text-[#64748B] dark:text-gray-400">{ch && ch.remainingPaise < 0 ? 'Over budget' : 'Remaining'}</dt>
              <dd className={`text-right font-bold ${ch && ch.remainingPaise < 0 ? 'text-red-600' : 'text-[#15803D] dark:text-[#86EFAC]'}`}>{inr(ch ? Math.abs(ch.remainingPaise) : null)}</dd>
              <dt className="text-[#64748B] dark:text-gray-400">Delivery</dt>
              <dd className="text-right font-bold">{ch?.etaMinutes != null ? `~${ch.etaMinutes} min` : 'unknown'}</dd>
            </dl>
          </div>
        </div>
        {plan.violations?.length > 0 && (
          <ul className="mt-3 space-y-1 rounded-xl bg-red-50 p-3 text-xs font-medium text-red-800 dark:bg-red-500/10 dark:text-red-300" role="alert">
            {plan.violations.map((v) => <li key={v} className="flex gap-1.5"><XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{v}</li>)}
          </ul>
        )}
        {ch && !ch.complete && <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Some fees are unknown, so this total is an estimate.</p>}
      </section>

      {/* Dishes */}
      <section aria-labelledby="gp-dishes-h" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="gp-dishes-h" className="text-[17px] font-extrabold text-[#19251E] dark:text-white">Your group meal</h3>
          <div className="flex items-center gap-1.5">
            {busy && <Loader2 className="h-4 w-4 animate-spin text-[#6D28D9]" aria-label="Recalculating" />}
            <button onClick={onRegenerate} disabled={regenerating} className="ms-tap inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[#E9E2FB] bg-white px-3 text-xs font-bold text-[#6D28D9] disabled:opacity-60 dark:border-white/10 dark:bg-transparent dark:text-[#C4B5FD]">
              <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? 'animate-spin' : ''}`} aria-hidden /> Regenerate
            </button>
          </div>
        </div>
        <p className="text-xs text-[#64748B] dark:text-gray-400">
          About {plan.servings.total} main servings for {size} people{plan.servings.vegNeeded ? ` · ${plan.servings.veg} vegetarian for ${plan.servings.vegNeeded}` : ''}. Serving sizes are estimates because the data has no portion info.
        </p>
        {editError && <p className="text-xs font-semibold text-red-600" role="alert">{editError}</p>}
        <ul className="space-y-2">
          {plan.items.map((it, k) => (
            <DishRow key={`${it.restaurantId}-${it.dishId}`} it={it} k={k} busy={busy} menu={menus[it.restaurantId]?.dishes || []} members={members} onQty={setQty} onReplace={replace} />
          ))}
        </ul>
        <AddDish menus={menus} plan={plan} busy={busy} onAdd={add} />
      </section>

      {/* Platform comparison */}
      <section aria-labelledby="gp-plat-h" className="space-y-2">
        <h3 id="gp-plat-h" className="text-[17px] font-extrabold text-[#19251E] dark:text-white">Compare all 5 platforms</h3>
        <p className="text-xs text-[#64748B] dark:text-gray-400">Same dishes, full bill per platform: each restaurant is a separate order with its own fees, packaging, taxes and best eligible coupon.</p>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {plan.evaluation.platforms
            .slice()
            .sort((a, b) => (a.feasible === b.feasible ? (a.totalPaise ?? 0) - (b.totalPaise ?? 0) : a.feasible ? -1 : 1))
            .map((p) => (
              <PlatformCard key={p.platformId} p={p} best={p.platformId === plan.evaluation.bestPricePlatform} fastest={p.platformId === plan.evaluation.fastestPlatform} chosen={ch?.type === 'single' && ch.platformId === p.platformId} />
            ))}
        </div>
      </section>

      <SingleVsMulti ev={plan.evaluation} />

      {/* Satisfaction */}
      {plan.satisfaction.total > 0 && (
        <section aria-labelledby="gp-sat-h" className="rounded-[20px] border border-[#E9E2FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
          <h3 id="gp-sat-h" className="text-[15px] font-extrabold text-[#19251E] dark:text-white">
            Preferences met: {plan.satisfaction.satisfied} of {plan.satisfaction.total}
          </h3>
          <ul className="mt-2 space-y-1.5 text-[13px]">
            {plan.satisfaction.targets.map((t) => (
              <li key={t.id} className="flex items-start gap-2">
                {t.satisfied ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#16A34A]" aria-label="Met" /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#94A3B8]" aria-label="Not met" />}
                <span>
                  {t.label}
                  {t.satisfied ? <span className="text-[#64748B] dark:text-gray-400"> · {t.by}</span> : <span className="text-[#64748B] dark:text-gray-400"> · not in this plan</span>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Savings */}
      {plan.savings && (
        <section className="rounded-[20px] bg-[#F0FDF4] p-4 text-sm dark:bg-[#16A34A]/10" aria-label="Group savings">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[#15803D] dark:text-[#86EFAC]">Potential group savings · estimated</p>
          {plan.savings.comparablePaise != null ? (
            <dl className="mt-2 grid grid-cols-2 gap-y-1">
              <dt>Selected order</dt>
              <dd className="text-right font-bold">{inr(ch?.totalPaise)}</dd>
              <dt>Same dishes, next-cheapest platform</dt>
              <dd className="text-right font-bold">{inr(plan.savings.comparablePaise)}</dd>
              <dt>Potential savings</dt>
              <dd className="text-right font-extrabold text-[#15803D] dark:text-[#86EFAC]">{inr(plan.savings.savingsPaise)}</dd>
              <dt>Per person</dt>
              <dd className="text-right font-bold">{inr(Math.floor(plan.savings.savingsPaise / size))}</dd>
            </dl>
          ) : null}
          <p className="mt-2 text-xs text-[#3F6212] dark:text-[#BEF264]/80">{plan.savings.note}</p>
        </section>
      )}

      {/* Explanation */}
      <section className="rounded-[20px] border border-[#E9E2FB] bg-[#FAF7FF] p-4 dark:border-white/10 dark:bg-[#1B1730]" aria-labelledby="gp-why-h">
        <h3 id="gp-why-h" className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#5B21B6] dark:text-[#DDD6FE]">
          <Sparkles className="h-4 w-4" aria-hidden /> Why this plan
        </h3>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-[#334155] dark:text-gray-300">
          {plan.explanation.map((l) => <li key={l}>{l}</li>)}
          {plan.notes?.map((n) => <li key={n}>{n}</li>)}
        </ul>
        {plan.scoreParts && (
          <p className="mt-2 text-[11.5px] text-[#64748B] dark:text-gray-400">
            Score {plan.score} = satisfaction {plan.scoreParts.satisfaction}, cost {plan.scoreParts.cost}, rating {plan.scoreParts.rating}, speed {plan.scoreParts.speed}, simplicity {plan.scoreParts.simplicity} (weighted by your goal).
          </p>
        )}
      </section>
      {result.notes?.length > 0 && (
        <ul className="space-y-1 text-xs text-[#64748B] dark:text-gray-400">
          {result.notes.map((n) => <li key={n} className="flex gap-1.5"><Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{n}</li>)}
        </ul>
      )}
    </div>
  );
}

function DishRow({ it, k, busy, menu, members, onQty, onReplace }) {
  const [replacing, setReplacing] = useState(false);
  const options = menu.filter((d) => d.dishId !== it.dishId && (d.role === it.role || (it.role === 'main' && d.role === 'main')));
  const art = ART[it.category] || it.category;
  const who = it.forMembers?.map((i) => members[i]?.name).filter(Boolean);
  return (
    <li className="ms-a-gp-in rounded-2xl border border-[#F1E7DC] bg-white p-3 dark:border-white/10 dark:bg-[#161A24]" style={{ animationDelay: `${Math.min(k, 6) * 50}ms` }}>
      <div className="flex items-center gap-3">
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[#FFF4E8] dark:bg-white/5" aria-hidden>
          <FoodArt name={art} className="h-10 w-10" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14px] font-bold leading-snug text-[#19251E] dark:text-white">
            <DietDot type={it.foodType} /> <span className="truncate">{it.name}</span>
          </p>
          <p className="truncate text-[11.5px] text-[#64748B] dark:text-gray-400">
            {ROLE_LABEL[it.role]} · {it.restaurantName}
            {it.servingsEach ? ` · ~${it.servingsEach} serving${it.servingsEach === 1 ? '' : 's'} each (est.)` : ''}
          </p>
          {(who?.length > 0 || it.reasons?.length > 0) && <p className="truncate text-[11.5px] font-medium text-[#6D28D9] dark:text-[#C4B5FD]">{who?.length ? `For ${who.join(', ')} · ` : ''}{it.reasons?.[0]}</p>}
        </div>
        <div className="text-right">
          <p className="text-[14px] font-extrabold">{inr(it.lineTotalPaise)}</p>
          <p className="text-[11px] text-[#64748B] dark:text-gray-400">{it.unitPricePaise != null ? `${inr(it.unitPricePaise)} each` : 'price n/a'}</p>
        </div>
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <div className="flex items-center rounded-xl border border-[#E9E2FB] dark:border-white/10" role="group" aria-label={`Quantity of ${it.name}`}>
          <button className="ms-tap grid h-10 w-10 place-items-center disabled:opacity-40" disabled={busy} onClick={() => onQty(k, it.quantity - 1)} aria-label={it.quantity === 1 ? `Remove ${it.name}` : `Decrease ${it.name}`}>
            {it.quantity === 1 ? <Trash2 className="h-4 w-4 text-red-600" aria-hidden /> : <Minus className="h-4 w-4" aria-hidden />}
          </button>
          <span className="w-8 text-center text-sm font-extrabold" aria-live="polite">{it.quantity}</span>
          <button className="ms-tap grid h-10 w-10 place-items-center disabled:opacity-40" disabled={busy || it.quantity >= 50} onClick={() => onQty(k, it.quantity + 1)} aria-label={`Increase ${it.name}`}>
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
        <div className="flex items-center gap-1">
          {options.length > 0 && (
            <button className="ms-tap inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]" onClick={() => setReplacing((x) => !x)} aria-expanded={replacing}>
              <Replace className="h-3.5 w-3.5" aria-hidden /> Replace
            </button>
          )}
          <button className="ms-tap inline-flex min-h-[40px] items-center gap-1 rounded-xl px-2.5 text-xs font-bold text-red-600 disabled:opacity-40" disabled={busy} onClick={() => onQty(k, 0)}>
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
          </button>
        </div>
      </div>
      {replacing && (
        <label className="mt-2 block text-xs font-semibold">
          <span className="sr-only">Replace {it.name} with</span>
          <select className="input w-full" defaultValue="" disabled={busy} onChange={(e) => e.target.value && (onReplace(k, e.target.value), setReplacing(false))}>
            <option value="">Replace with… (same restaurant)</option>
            {options.map((d) => <option key={d.dishId} value={d.dishId}>{d.name} · from {inr(d.fromPaise)}{d.foodType !== 'veg' ? ` · ${d.foodType}` : ''}</option>)}
          </select>
        </label>
      )}
    </li>
  );
}

function AddDish({ menus, plan, busy, onAdd }) {
  const rids = Object.keys(menus);
  const [rid, setRid] = useState(rids[0] || '');
  useEffect(() => { setRid((r) => (rids.includes(r) ? r : rids[0] || '')); }, [plan.key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rids.length) return null;
  const opts = (menus[rid]?.dishes || []).slice(0, 60);
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-dashed border-[#C4B5FD] p-3 sm:flex-row sm:items-center dark:border-[#6D28D9]/50">
      <span className="flex items-center gap-1.5 text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]"><PlusCircle className="h-4 w-4" aria-hidden /> Add a dish</span>
      {rids.length > 1 && (
        <select className="input text-sm sm:w-48" value={rid} onChange={(e) => setRid(e.target.value)} aria-label="Restaurant">
          {rids.map((r) => <option key={r} value={r}>{menus[r].name}</option>)}
        </select>
      )}
      <select className="input flex-1 text-sm" value="" disabled={busy} onChange={(e) => e.target.value && onAdd(rid, e.target.value)} aria-label={`Add a dish from ${menus[rid]?.name}`}>
        <option value="">Choose from {menus[rid]?.name}…</option>
        {opts.map((d) => <option key={d.dishId} value={d.dishId}>{d.name} · from {inr(d.fromPaise)}{d.foodType !== 'veg' ? ` · ${d.foodType}` : ''}</option>)}
      </select>
    </div>
  );
}

function PlatformCard({ p, best, fastest, chosen }) {
  if (!p.feasible)
    return (
      <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3 text-sm opacity-80 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex items-center justify-between"><PlatformBadge id={p.platformId} /><span className="text-xs font-semibold text-[#64748B]">Not available</span></div>
        <p className="mt-1 text-xs text-[#64748B] dark:text-gray-400">{p.reason}. Never priced or guessed.</p>
      </div>
    );
  return (
    <div className={`rounded-2xl border bg-white p-3 text-[13px] dark:bg-[#161A24] ${best ? 'border-[#16A34A] ring-1 ring-[#16A34A]/30' : 'border-[#E9E2FB] dark:border-white/10'}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <PlatformBadge id={p.platformId} />
        {best && <span className="rounded-full bg-[#16A34A] px-2 py-0.5 text-[10.5px] font-extrabold text-white">Best Price</span>}
        {fastest && <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10.5px] font-extrabold text-sky-800 dark:bg-sky-500/20 dark:text-sky-200"><Clock className="h-3 w-3" aria-hidden /> Fastest</span>}
        {chosen && <span className="rounded-full bg-[#EDE9FE] px-2 py-0.5 text-[10.5px] font-extrabold text-[#5B21B6] dark:bg-[#6D28D9]/30 dark:text-[#DDD6FE]">In plan</span>}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-y-0.5">
        <dt className="text-[#64748B] dark:text-gray-400">Food</dt>
        <dd className="text-right">{inr(p.foodPaise)}</dd>
        <dt className="text-[#64748B] dark:text-gray-400">Fees, packaging, tax</dt>
        <dd className="text-right">{inr(p.chargesPaise)}</dd>
        <dt className="text-[#64748B] dark:text-gray-400">Coupon savings</dt>
        <dd className="text-right text-[#15803D] dark:text-[#86EFAC]">{p.discountPaise ? `−${inr(p.discountPaise)}` : '—'}</dd>
        <dt className="font-bold">Final payable</dt>
        <dd className="text-right text-[15px] font-extrabold">{inr(p.totalPaise)}</dd>
        <dt className="text-[#64748B] dark:text-gray-400">Per person</dt>
        <dd className="text-right">{inr(p.perPersonPaise)}</dd>
        <dt className="text-[#64748B] dark:text-gray-400">Delivery (est.)</dt>
        <dd className={`text-right ${!p.withinEta ? 'font-bold text-red-600' : ''}`}>{p.etaMinutes != null ? `~${p.etaMinutes} min` : 'unknown'}</dd>
        <dt className="text-[#64748B] dark:text-gray-400">{p.remainingPaise < 0 ? 'Over budget' : 'Budget left'}</dt>
        <dd className={`text-right font-bold ${p.remainingPaise < 0 ? 'text-red-600' : ''}`}>{inr(Math.abs(p.remainingPaise))}</dd>
      </dl>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[11px] text-[#64748B] dark:text-gray-400">
        {p.rating != null && <span className="inline-flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400 text-amber-400" aria-hidden />{p.rating}</span>}
        <span>{p.orderCount} order{p.orderCount > 1 ? 's' : ''}</span>
        {p.coupons?.length > 0 && <span>Coupon {[...new Set(p.coupons)].join(', ')}{p.coupons.length > new Set(p.coupons).size ? ` (×${p.coupons.length} orders)` : ''}</span>}
        {!p.complete && <span className="text-amber-700 dark:text-amber-300">estimated</span>}
        {p.dataTypes?.includes('simulated') && <span>simulated data</span>}
      </p>
    </div>
  );
}

function SingleVsMulti({ ev }) {
  const s = ev.singleVsMulti;
  const split = ev.split;
  const single = useMemo(() => ev.platforms.filter((p) => p.feasible).sort((a, b) => a.totalPaise - b.totalPaise)[0], [ev]);
  return (
    <section aria-labelledby="gp-svm-h" className="rounded-[20px] border border-[#E9E2FB] bg-white p-4 dark:border-white/10 dark:bg-[#161A24]">
      <h3 id="gp-svm-h" className="text-[15px] font-extrabold text-[#19251E] dark:text-white">One platform or several?</h3>
      <p className="mt-1 text-[13px] text-[#334155] dark:text-gray-300">{s.reason}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <Option title="A · One platform" total={single?.totalPaise} sub={single ? platformName(single.platformId) : 'Not possible'} pros={s.single?.pros} cons={s.single?.cons} on={s.recommendation === 'single'} />
        <Option
          title="B · Split across platforms"
          total={split?.totalPaise}
          sub={split ? split.orders.map((o) => `${o.restaurantName} on ${platformName(o.platformId)}`).join(' + ') : 'No saving from splitting'}
          pros={s.multi?.pros}
          cons={s.multi?.cons}
          on={s.recommendation === 'multi'}
        />
      </div>
    </section>
  );
}
function Option({ title, total, sub, pros = [], cons = [], on }) {
  return (
    <div className={`rounded-2xl border p-3 text-[12.5px] ${on ? 'border-[#6D28D9] bg-[#FAF7FF] dark:bg-[#6D28D9]/10' : 'border-[#E9E2FB] dark:border-white/10'}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="font-extrabold">{title}</p>
        {on && <span className="rounded-full bg-[#6D28D9] px-2 py-0.5 text-[10.5px] font-bold text-white">Recommended</span>}
      </div>
      <p className="mt-0.5 text-lg font-extrabold">{inr(total)}</p>
      <p className="truncate text-[#64748B] dark:text-gray-400" title={sub}>{sub}</p>
      <ul className="mt-1 space-y-0.5">
        {pros.map((x) => <li key={x} className="text-[#15803D] dark:text-[#86EFAC]">+ {x}</li>)}
        {cons.map((x) => <li key={x} className="text-[#64748B] dark:text-gray-400">− {x}</li>)}
      </ul>
    </div>
  );
}
