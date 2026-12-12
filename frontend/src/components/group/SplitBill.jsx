// Smart Split Bill (equal / custom / item-based) + Share Meal Plan (native share, WhatsApp, copy).
// Amounts are computed by POST /api/group/split in integer paise, so contributions always add up
// exactly to the final payable amount. MealScout processes no payments: paid/pending is manual.
import { useEffect, useMemo, useState } from 'react';
import { Share2, Copy, Check, MessageCircle, Loader2, CircleDollarSign } from 'lucide-react';
import { api } from '../../services/api.js';
import { useDebounced } from '../../hooks/useApi.js';
import { inr, platformName } from '../../utils/format.js';

const METHODS = [
  ['equal', 'Equal'],
  ['custom', 'Custom'],
  ['item', 'By item'],
];

export function useSplit({ method, totalPaise, size, caps, customAmounts, lines }) {
  const body = useMemo(() => ({ method, totalPaise, size, ...(method === 'equal' && caps?.some((c) => c != null) ? { caps } : {}), ...(method === 'custom' ? { customAmounts } : {}), ...(method === 'item' ? { lines } : {}) }), [method, totalPaise, size, caps, customAmounts, lines]);
  const key = useDebounced(JSON.stringify(body), 200);
  const [res, setRes] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (totalPaise == null || !size) return;
    let alive = true;
    api
      .post('/group/split', JSON.parse(key))
      .then((r) => alive && (setRes(r.data), setErr('')))
      .catch((e) => alive && setErr(e?.response?.data?.error?.message || 'Could not calculate the split'));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return { res, err };
}

export default function SplitBill({ plan, members, size, onSplitChange, paid, onTogglePaid, readOnlyAllocations }) {
  const ch = plan?.evaluation?.chosen;
  const [method, setMethod] = useState('equal');
  const [custom, setCustom] = useState(() => members.map(() => ''));
  const [assign, setAssign] = useState(() => (plan?.assignment || []).map((a) => a.assignees));
  useEffect(() => { setAssign((plan?.assignment || []).map((a) => a.assignees.filter((i) => i < size))); }, [plan?.key, size]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setCustom((c) => members.map((_, i) => c[i] ?? '')); }, [members.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const caps = useMemo(() => members.map((m) => (m.maxContribution ? Math.round(Number(m.maxContribution) * 100) : null)), [members]);
  const customPaise = useMemo(() => custom.map((v) => (v === '' ? 0 : Math.max(0, Math.round(Number(v) * 100) || 0))), [custom]);
  const lines = useMemo(() => (plan?.items || []).map((it, k) => ({ amountPaise: it.lineTotalPaise ?? 0, assignees: assign[k] || [] })), [plan, assign]);
  const { res, err } = useSplit({ method, totalPaise: readOnlyAllocations ? null : ch?.totalPaise, size: members.length, caps, customAmounts: customPaise, lines });
  useEffect(() => {
    if (res) onSplitChange?.({ method, amounts: res.amounts, balanced: res.balanced, lines, customAmounts: customPaise });
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!ch) return null;
  if (readOnlyAllocations) return <Allocations allocations={readOnlyAllocations} total={ch.totalPaise} onTogglePaid={onTogglePaid} />;

  const toggleAssignee = (k, i) => setAssign((a) => a.map((x, j) => (j === k ? (x.includes(i) ? x.filter((y) => y !== i) : [...x, i].sort((p, q) => p - q)) : x)));
  const itemsOf = (i) => (plan.items || []).filter((_, k) => (assign[k] || []).includes(i)).map((it) => it.name);

  return (
    <section aria-labelledby="gp-split-h" className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 id="gp-split-h" className="text-[17px] font-extrabold text-[#19251E] dark:text-white">Smart split bill</h3>
        <span className="text-sm font-extrabold">{inr(ch.totalPaise)}</span>
      </div>
      <div role="radiogroup" aria-label="Split method" className="grid grid-cols-3 gap-1 rounded-2xl bg-[#EDE9FE] p-1 dark:bg-white/5">
        {METHODS.map(([id, label]) => (
          <button key={id} role="radio" aria-checked={method === id} onClick={() => setMethod(id)} className={`ms-chip min-h-[40px] rounded-xl text-[13px] font-bold ${method === id ? 'bg-white text-[#5B21B6] shadow-sm dark:bg-[#6D28D9] dark:text-white' : 'text-[#5B21B6]/80 dark:text-gray-300'}`}>
            {label}
          </button>
        ))}
      </div>
      <p className="text-xs text-[#64748B] dark:text-gray-400">
        {method === 'equal' && (caps.some((c) => c != null) ? 'Equal shares, but nobody pays more than their limit. The rest is spread over the others.' : 'Everyone pays the same. Any leftover paise go to the first members.')}
        {method === 'custom' && 'Type each person’s amount. It must add up to the total.'}
        {method === 'item' && 'Tap names to assign dishes. Unassigned dishes, fees, packaging and taxes (minus coupons) are shared equally.'}
      </p>

      {method === 'item' && (
        <ul className="space-y-2">
          {plan.items.map((it, k) => (
            <li key={`${it.restaurantId}-${it.dishId}`} className="rounded-2xl border border-[#F1E7DC] p-3 dark:border-white/10">
              <p className="flex justify-between gap-2 text-[13px] font-bold"><span className="truncate">{it.quantity} × {it.name}</span><span>{inr(it.lineTotalPaise)}</span></p>
              <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label={`Who shares ${it.name}`}>
                {members.map((m, i) => {
                  const on = (assign[k] || []).includes(i);
                  return (
                    <button key={i} aria-pressed={on} onClick={() => toggleAssignee(k, i)} className={`ms-chip min-h-[34px] rounded-full border px-3 text-xs font-semibold ${on ? 'border-[#6D28D9] bg-[#6D28D9] text-white' : 'border-[#E9E2FB] bg-white text-[#334155] dark:border-white/10 dark:bg-transparent dark:text-gray-300'}`}>
                      {m.name}
                    </button>
                  );
                })}
              </div>
              {!(assign[k] || []).length && <p className="mt-1 text-[11px] text-[#64748B]">Shared by everyone</p>}
            </li>
          ))}
        </ul>
      )}

      <ul className="divide-y divide-[#F1E7DC] overflow-hidden rounded-2xl border border-[#F1E7DC] bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#161A24]">
        {members.map((m, i) => (
          <li key={i} className="ms-a-gp-in flex items-center gap-3 px-3 py-2.5" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#EDE9FE] text-sm font-extrabold text-[#5B21B6] dark:bg-[#6D28D9]/25 dark:text-[#DDD6FE]" aria-hidden>{(m.name || '?').slice(0, 1).toUpperCase()}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-bold">{m.name}</p>
              {method === 'item' && <p className="truncate text-[11px] text-[#64748B] dark:text-gray-400">{itemsOf(i).join(', ') || 'Shared items only'}</p>}
              {method === 'equal' && caps[i] != null && <p className="text-[11px] text-[#64748B] dark:text-gray-400">Limit {inr(caps[i])}</p>}
            </div>
            {method === 'custom' ? (
              <label className="flex items-center gap-1 text-sm">
                <span className="text-[#64748B]">₹</span>
                <input inputMode="decimal" className="input w-24 py-1.5 text-right" value={custom[i]} onChange={(e) => setCustom((c) => c.map((x, j) => (j === i ? e.target.value.replace(/[^\d.]/g, '').slice(0, 8) : x)))} aria-label={`${m.name}'s contribution in rupees`} />
              </label>
            ) : (
              <span className="text-[14px] font-extrabold">{res ? inr(res.amounts[i]) : '…'}</span>
            )}
            {onTogglePaid && (
              <button onClick={() => onTogglePaid(i)} aria-pressed={Boolean(paid?.[i])} className={`ms-tap min-h-[34px] rounded-full px-2.5 text-[11px] font-bold ${paid?.[i] ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#16A34A]/20 dark:text-[#86EFAC]' : 'bg-gray-100 text-[#64748B] dark:bg-white/10 dark:text-gray-300'}`}>
                {paid?.[i] ? 'Paid' : 'Pending'}
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="flex justify-between rounded-2xl bg-[#FAF7FF] px-3 py-2 text-[12.5px] dark:bg-white/5" aria-live="polite">
        <span>Allocated <b>{res ? inr(res.allocatedPaise) : '…'}</b></span>
        <span className={res && res.unallocatedPaise !== 0 ? 'font-bold text-red-600' : 'text-[#15803D] dark:text-[#86EFAC]'}>
          {res ? (res.unallocatedPaise === 0 ? 'Fully allocated ✓' : res.unallocatedPaise > 0 ? `${inr(res.unallocatedPaise)} unallocated` : `${inr(-res.unallocatedPaise)} too much`) : ''}
        </span>
      </div>
      {res?.roundingAdjustmentPaise > 0 && method === 'equal' && <p className="text-[11px] text-[#64748B]">Rounding: {res.roundingAdjustmentPaise} paise added to the first member(s) so the shares add up exactly.</p>}
      {res && res.feasible === false && <p className="text-xs font-semibold text-red-600">Everyone’s limits together are {inr(res.shortfallPaise)} short of the total.</p>}
      {err && <p className="text-xs font-semibold text-red-600" role="alert">{err}</p>}
      <p className="flex items-start gap-1.5 text-[11px] text-[#64748B] dark:text-gray-400"><CircleDollarSign className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> Paid / pending is marked by hand. MealScout does not process or verify payments.</p>
    </section>
  );
}

function Allocations({ allocations, total, onTogglePaid }) {
  const allocated = allocations.reduce((s, a) => s + a.amountPaise, 0);
  return (
    <section className="space-y-2" aria-label="Contributions">
      <ul className="divide-y divide-[#F1E7DC] overflow-hidden rounded-2xl border border-[#F1E7DC] bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#161A24]">
        {allocations.map((a, i) => (
          <li key={a.memberId} className="flex items-center gap-3 px-3 py-2.5">
            <span className="min-w-0 flex-1 truncate text-[13.5px] font-bold">{a.name}</span>
            <span className="text-[14px] font-extrabold">{inr(a.amountPaise)}</span>
            {onTogglePaid ? (
              <button onClick={() => onTogglePaid(i, a)} aria-pressed={a.paid} disabled={a.locked} className={`ms-tap min-h-[34px] rounded-full px-2.5 text-[11px] font-bold disabled:opacity-60 ${a.paid ? 'bg-[#DCFCE7] text-[#15803D] dark:bg-[#16A34A]/20 dark:text-[#86EFAC]' : 'bg-gray-100 text-[#64748B] dark:bg-white/10 dark:text-gray-300'}`}>
                {a.paid ? 'Paid' : 'Pending'}
              </button>
            ) : (
              <span className="text-[11px] font-bold text-[#64748B]">{a.paid ? 'Paid' : 'Pending'}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="text-right text-xs text-[#64748B]">Total allocated {inr(allocated)} of {inr(total)}{allocated === total ? ' ✓' : ''}</p>
    </section>
  );
}

/** Readable plain-text summary for WhatsApp / native share. */
export function planSummaryText({ groupName, size, plan, members, amounts, inviteUrl }) {
  const ch = plan.evaluation.chosen;
  const where = ch.type === 'split' ? ch.orders.map((o) => `${o.restaurantName} on ${platformName(o.platformId)}`).join(' + ') : `${platformName(ch.platformId)} (${ch.orderCount} order${ch.orderCount > 1 ? 's' : ''})`;
  const lines = [
    'MealScout Group Meal Plan',
    `${groupName || 'Group meal'} · ${size} people`,
    '',
    'Dishes:',
    ...plan.items.map((i) => `• ${i.quantity} × ${i.name} (${i.restaurantName})`),
    '',
    `Platform: ${where}`,
    `Total payable: ${inr(ch.totalPaise)} (${inr(ch.perPersonPaise)} per person)`,
    `Remaining budget: ${inr(ch.remainingPaise)}`,
  ];
  if (amounts?.length) lines.push('', 'Contributions:', ...members.map((m, i) => `• ${m.name}: ${inr(amounts[i])}`));
  if (inviteUrl) lines.push('', `Join the group: ${inviteUrl}`);
  lines.push('', 'Prices are simulated MealScout demo data, not live platform prices.');
  return lines.join('\n');
}

export function ShareMealPlan({ text }) {
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const share = async () => {
    setSharing(true);
    try {
      await navigator.share({ title: 'MealScout Group Meal Plan', text });
    } catch {
      /* cancelled */
    } finally {
      setSharing(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <section aria-labelledby="gp-share-h" className="space-y-2">
      <h3 id="gp-share-h" className="text-[15px] font-extrabold text-[#19251E] dark:text-white">Share meal plan</h3>
      <div className="flex flex-wrap gap-2">
        {canShare && (
          <button onClick={share} className="ms-tap inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#6D28D9] px-4 text-sm font-bold text-white">
            {sharing ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Share2 className="h-4 w-4" aria-hidden />} Share
          </button>
        )}
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" className="ms-tap inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#15803D] px-4 text-sm font-bold text-white">
          <MessageCircle className="h-4 w-4" aria-hidden /> WhatsApp
        </a>
        <button onClick={copy} className="ms-tap inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#E9E2FB] bg-white px-4 text-sm font-bold text-[#5B21B6] dark:border-white/10 dark:bg-transparent dark:text-[#DDD6FE]">
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />} {copied ? 'Copied' : 'Copy text'}
        </button>
      </div>
      <details className="text-xs">
        <summary className="cursor-pointer font-semibold text-[#64748B]">Preview message</summary>
        <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-gray-50 p-3 font-sans text-[12px] dark:bg-white/5">{text}</pre>
      </details>
      <p className="text-[11px] text-[#64748B] dark:text-gray-400">Nothing is sent automatically. You choose the app and send it yourself.</p>
    </section>
  );
}
