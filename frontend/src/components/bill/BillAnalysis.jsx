import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Clock, MapPin, Star, ChevronDown, CheckCircle2, CircleDashed, XCircle, PlayCircle, ChefHat, Info, BookmarkPlus, Check, Award, PiggyBank, ThumbsUp } from 'lucide-react';
import { PlatformBadge } from '../ui.jsx';
import BillBreakdown from '../BillBreakdown.jsx';
import { inr, platformName } from '../../utils/format.js';
import { useAnimatedNumber } from '../../hooks/useMotion.js';

// The location label may already start with “Near …”; the text around it supplies “near”.
const placeLabel = (l) => (l ? l.replace(/^near\s+/i, '') : 'you');

const SEG_COLOR = { food: '#287A4D', delivery: '#FF641E', platform: '#D9A441', packaging: '#9DBF9F', taxes: '#163D2B', other: '#9C978A' };
const SEG_TEXT = {
  food: 'What the restaurant charged for the dishes.',
  delivery: 'For delivering the order. Often lower or free above a minimum order value or with a membership.',
  platform: 'A per-order service fee charged by the app.',
  packaging: 'Charged by the restaurant for containers and packing.',
  taxes: 'GST and restaurant charges as listed on your bill.',
  other: 'Other charges listed on your bill, such as a small-order fee or a tip.',
};

export default function BillAnalysis({ result, bill, onSave, saveState, signedIn }) {
  const r = result;
  return (
    <div className="space-y-4">
      <Verdict r={r} bill={bill} />
      {r.notes?.length > 0 && (
        <ul className="ms-bs-card space-y-1.5 p-4 text-sm text-ms-ink">
          {r.notes.map((n) => (
            <li key={n} className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-[#287A4D]" aria-hidden />{n}</li>
          ))}
        </ul>
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <YourBill r={r} bill={bill} />
        <MoneyGoes b={r.breakdown} />
      </div>
      {!r.options?.length && <ItemDeals r={r} />}
      <Matches matches={r.matches} />
      <Alternatives r={r} bill={bill} />
      {r.options?.length > 0 && <ItemDeals r={r} />}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
        <Health h={r.health} />
        <Cook c={r.cook} finalPaise={bill.finalPaise} />
      </div>
      <SaveScan onSave={onSave} state={saveState} signedIn={signedIn} />
      <p className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
        <strong>{r.labels.uploaded}</strong> · <strong>{r.labels.alternatives}</strong>. {r.disclaimer} Savings are estimates, not guarantees. MealScout never places orders or takes payments.
      </p>
    </div>
  );
}

/* ---------- savings verdict ---------- */
function Verdict({ r, bill }) {
  const s = r.savings;
  const alt = s?.alternative;
  const shown = useAnimatedNumber(s?.cheaper ? s.savingsPaise : 0, 900);
  if (r.verdict === 'cheaper_found' && alt) {
    return (
      <section className="ms-bs-save ms-bs-in-anim overflow-hidden rounded-[28px] p-5 sm:p-6" aria-labelledby="bs-verdict">
        <p className="flex items-center gap-2 text-[13px] font-boldr text-[#DCE7D5]"><PiggyBank className="h-4 w-4" aria-hidden /> Possible saving</p>
        <h2 id="bs-verdict" className="mt-1 text-3xl font-bold leading-tight sm:text-4xl">
          Save up to {inr(Math.round(shown))}
          <span className="ml-2 align-middle text-lg font-bold text-[#DCE7D5]">({s.savingsPct}%)</span>
        </h2>
        <p className="mt-1 text-sm text-white/80">
          on {alt.matchType === 'exact' ? 'the same dishes' : 'a similar basket'} from {alt.restaurantName} on {alt.platformName}.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-white/10 p-3">
            <p className="text-[13px] text-white/70">Your bill (real)</p>
            <p className="text-xl font-bold line-through decoration-[#FF641E] decoration-2">{inr(bill.finalPaise)}</p>
            <p className="text-[13px] text-white/70">{bill.platformId ? platformName(bill.platformId) : 'Platform not set'}</p>
          </div>
          <div className="rounded-2xl bg-[#DCE7D5] p-3 text-[#163D2B]">
            <p className="text-[13px] font-semibold">Cheapest alternative*</p>
            <p className="text-xl font-bold">{inr(alt.finalPaise)}</p>
            <p className="flex items-center gap-1 text-[13px]">{alt.platformName}{alt.etaMinutes ? <> · <Clock className="h-3 w-3" aria-hidden /> ~{alt.etaMinutes} min</> : null}</p>
          </div>
        </div>
        <VisitButton alt={alt} />
        <p className="mt-2 text-[13px] text-white/70">*Price from MealScout’s data, including fees, taxes and the best eligible coupon. Prices on the platform may differ.</p>
      </section>
    );
  }
  if (r.verdict === 'best_deal') {
    return (
      <section className="ms-bs-card ms-bs-in-anim border-[#DCE7D5] p-5 sm:p-6" aria-labelledby="bs-verdict">
        <p className="flex items-center gap-2 text-[13px] font-boldr text-[#163D2B] dark:text-[#DCE7D5]"><ThumbsUp className="h-4 w-4" aria-hidden /> Nice pick</p>
        <h2 id="bs-verdict" className="mt-1 text-xl font-bold text-[#163D2B] dark:text-[#DCE7D5]">Your current order appears to be the best available deal in our dataset.</h2>
        {alt && (
          <p className="mt-2 text-sm text-ms-slate">
            The closest alternative, {alt.restaurantName} on {alt.platformName}, comes to {inr(alt.finalPaise)}, vs your {inr(bill.finalPaise)}.
          </p>
        )}
      </section>
    );
  }
  return (
    <section className="ms-bs-card ms-bs-in-anim p-5" aria-labelledby="bs-verdict">
      <h2 id="bs-verdict" className="text-2xl font-bold text-[#163D2B] dark:text-sage">We couldn’t compare this whole order</h2>
      <p className="mt-1 text-sm text-ms-slate">
        MealScout only compares like-for-like baskets, so no savings are claimed for the whole order. The reasons are below; you can edit the bill and try again.
        {r.itemDeals?.some((d) => d.deals.length) && ' The cheapest nearby deal for each dish is listed below.'}
      </p>
    </section>
  );
}

function VisitButton({ alt, light }) {
  if (!alt?.url) return null;
  return (
    <div className="mt-4">
      <a
        href={alt.url}
        target="_blank"
        rel="noopener noreferrer"
        className={`flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-4 text-base font-bold transition active:scale-[.98] motion-reduce:transition-none ${light ? 'ms-bs-btn' : 'bg-white text-[#163D2B] hover:bg-[#FAF8F2]'}`}
      >
        Visit Best-Price Platform: {alt.platformName} <ExternalLink className="h-4 w-4" aria-hidden />
      </a>
      <p className={`mt-1.5 text-[13px] ${light ? 'text-ms-slate' : 'text-white/70'}`}>
        Opens {alt.platformName}’s official site in a new tab. Your basket is not transferred: search for {alt.restaurantName.split(' - ')[0]} there and check the live price.
      </p>
    </div>
  );
}

/* ---------- your bill + doughnut ---------- */
function YourBill({ r, bill }) {
  const b = r.breakdown;
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-yours">
      <div className="flex items-center justify-between gap-2">
        <h2 id="bs-yours" className="text-2xl font-bold">Your bill</h2>
        <span className="rounded-full bg-[#EDF1E5] px-2.5 py-0.5 text-[13px] font-semibold text-[#163D2B] dark:bg-white/5 dark:text-sage">Real · as you confirmed</span>
      </div>
      <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-ms-slate">
        {bill.platformId ? <PlatformBadge id={bill.platformId} /> : <span className="text-[13px]">Platform not set</span>}
        <span className="truncate">{bill.restaurantName || 'Restaurant not set'}</span>
      </p>
      <div className="mt-4 grid grid-cols-[104px_minmax(0,1fr)] items-center gap-3 min-[360px]:grid-cols-[124px_minmax(0,1fr)] sm:grid-cols-[150px_minmax(0,1fr)] sm:gap-4">
        <Donut b={b} />
        <ul className="space-y-1.5 text-sm">
          {b.segments.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: SEG_COLOR[s.id] }} aria-hidden />
              <span className="flex-1 truncate">{s.label}</span>
              <span className="tabular-nums font-semibold">{s.paise == null ? <span className="text-[13px] font-normal text-ms-slate">unknown</span> : inr(s.paise)}</span>
            </li>
          ))}
          <li className="flex items-center gap-2 border-t border-dashed border-ms-border pt-1.5 text-[#1F6B41] dark:text-[#DCE7D5]">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full border-2 border-current" aria-hidden />
            <span className="flex-1">Discounts</span>
            <span className="tabular-nums font-semibold">{b.discountPaise == null ? <span className="text-[13px] font-normal text-ms-slate">unknown</span> : `−${inr(b.discountPaise)}`}</span>
          </li>
          <li className="flex items-center gap-2 font-bold">
            <span className="w-2.5" />
            <span className="flex-1">Final paid</span>
            <span className="tabular-nums">{inr(b.finalPaise)}</span>
          </li>
        </ul>
      </div>
      <ul className="mt-4 divide-y divide-ms-border text-sm">
        {bill.items.map((i) => (
          <li key={i.name} className="flex justify-between gap-3 py-1.5">
            <span className="min-w-0 truncate">{i.quantity}× {i.name}</span>
            <span className="tabular-nums text-ms-slate">{i.linePaise == null ? '—' : inr(i.linePaise)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Donut({ b }) {
  const R = 52;
  const C = 2 * Math.PI * R;
  const segs = b.segments.filter((s) => s.paise > 0);
  const total = segs.reduce((x, s) => x + s.paise, 0);
  let acc = 0;
  return (
    <figure className="relative" aria-label={`Bill breakdown: ${segs.map((s) => `${s.label} ${s.pctOfGross}%`).join(', ')}`} role="img">
      <svg viewBox="0 0 128 128" className="h-auto w-full -rotate-90">
        <circle cx="64" cy="64" r={R} fill="none" stroke="currentColor" strokeWidth="16" className="text-slate-100" />
        {total > 0 &&
          segs.map((s, i) => {
            const len = (s.paise / total) * C;
            const gap = segs.length > 1 ? Math.min(2, len / 3) : 0;
            const el = <circle key={s.id} className="ms-bs-donut" style={{ '--d': i * 0.08 + 's' }} cx="64" cy="64" r={R} fill="none" stroke={SEG_COLOR[s.id]} strokeWidth="16" strokeDasharray={`${Math.max(0, len - gap)} ${C}`} strokeDashoffset={-acc} />;
            acc += len;
            return el;
          })}
      </svg>
      <figcaption className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[13px] font-semibold text-ms-slate">Extra</span>
        <span className="text-xl font-bold text-[#163D2B] dark:text-sage">{b.additionalPct == null ? '—' : `${b.additionalPct}%`}</span>
        <span className="text-[13px] text-ms-slate">of final</span>
      </figcaption>
    </figure>
  );
}

/* ---------- where is your money going ---------- */
function MoneyGoes({ b }) {
  const segs = b.segments.filter((s) => s.paise != null);
  const max = Math.max(1, ...segs.map((s) => s.paise));
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-money">
      <h2 id="bs-money" className="text-2xl font-bold">Where is your money going?</h2>
      <p className="mt-1 text-sm text-ms-slate">
        {b.additionalPct != null ? (
          <>Food is {inr(b.segments[0].paise)}. Delivery, fees, packaging and taxes add <strong>{inr(b.additionalPaise)}</strong>, which is <strong>{b.additionalPct}%</strong> of what you paid.</>
        ) : (
          'Some charges are unknown, so the share of additional charges can’t be calculated.'
        )}
      </p>
      <ul className="mt-3 space-y-3">
        {segs.map((s) => (
          <li key={s.id}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="font-semibold">{s.label}</span>
              <span className="tabular-nums">{inr(s.paise)} <span className="text-[13px] text-ms-slate">· {s.pctOfGross}%</span></span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/5 dark:bg-white/10">
              <div className="ms-ck-bar h-full rounded-full" style={{ '--w': (s.paise / max) * 100 + '%', background: SEG_COLOR[s.id] }} />
            </div>
            <p className="mt-0.5 text-[13px] text-ms-slate">{SEG_TEXT[s.id]}</p>
          </li>
        ))}
        {b.discountPaise > 0 && (
          <li className="rounded-2xl bg-[#F0FDF4] px-3 py-2 text-sm text-[#1F6B41] dark:bg-emerald-500/10 dark:text-[#DCE7D5]">
            Discounts saved you <strong>{inr(b.discountPaise)}</strong> on this order.
          </li>
        )}
      </ul>
      {b.unknown?.length > 0 && <p className="mt-3 text-[13px] text-ms-slate">Not on your bill (unknown, not counted as ₹0): {b.segments.filter((s) => s.paise == null).map((s) => s.label.toLowerCase()).join(', ')}.</p>}
      <p className="mt-2 text-[13px] text-ms-slate">These are the fees and taxes disclosed on your bill. Percentages are of food + charges before discounts.</p>
    </section>
  );
}

/* ---------- item matches ---------- */
function Matches({ matches }) {
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-match">
      <h2 id="bs-match" className="text-2xl font-bold">How your dishes were matched</h2>
      <ul className="mt-2 divide-y divide-ms-border">
        {matches.map((m) => (
          <li key={m.name} className="flex items-start gap-3 py-2 text-sm">
            {m.matchType === 'exact' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#287A4D]" aria-hidden /> : m.matchType === 'similar' ? <CircleDashed className="mt-0.5 h-4 w-4 shrink-0 text-[#FF641E]" aria-hidden /> : <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden />}
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{m.quantity}× {m.name}</p>
              <p className="text-[13px] text-ms-slate">
                {m.matchType === 'exact' && <>Exact match: {m.dish.name}{m.dish.portionSize && m.dish.portionSize !== 'regular' ? ` (${m.dish.portionSize})` : ''}</>}
                {m.matchType === 'similar' && <>Similar dishes only, e.g. {m.dish.name} ({m.dish.foodType}, same portion and category)</>}
                {m.matchType === 'none' && (m.reason || 'Not found in MealScout’s dataset.')}
              </p>
            </div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[13px] font-bold uppercase ${m.matchType === 'exact' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : m.matchType === 'similar' ? 'bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300' : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'}`}>
              {m.matchType === 'none' ? 'Unavailable' : m.matchType}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- alternatives across platforms ---------- */
function Alternatives({ r, bill }) {
  const [open, setOpen] = useState(null);
  if (!r.options?.length) return null;
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-alts">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bs-alts" className="text-2xl font-bold">Same basket on other platforms</h2>
        <span className="text-[13px] text-ms-slate">
          {r.optionsTotal} option{r.optionsTotal === 1 ? '' : 's'} · {r.restaurantsCovering} restaurant{r.restaurantsCovering === 1 ? '' : 's'} near {placeLabel(r.location?.label)} · simulated prices
        </span>
      </div>
      <ul className="mt-3 space-y-2">
        {r.options.map((o, idx) => {
          const key = o.restaurantId + o.platformId;
          const diff = bill.finalPaise != null && o.finalPaise != null ? bill.finalPaise - o.finalPaise : null;
          const isOpen = open === key;
          return (
            <li key={key} className={`rounded-2xl border p-3 ${idx === 0 ? 'border-[#9DBF9F] bg-[#FCFBF6] dark:border-[#4F7A5D] dark:bg-white/5' : 'border-ms-border'}`}>
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <PlatformBadge id={o.platformId} />
                    <span className={`rounded-full px-2 py-0.5 text-[13px] font-bold uppercase ${o.matchType === 'exact' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' : 'bg-orange-50 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300'}`}>{o.matchType === 'exact' ? 'Exact dishes' : 'Similar dishes'}</span>
                    {!o.complete && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[13px] font-bold text-amber-700">Incomplete price</span>}
                    {o.sameRestaurant && <span className="rounded-full bg-black/5 dark:bg-white/10 px-2 py-0.5 text-[13px] font-bold text-ms-slate">Same restaurant</span>}
                  </div>
                  <p className="mt-1 truncate text-sm font-semibold">{o.restaurantName}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-ms-slate">
                    <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" aria-hidden />{o.distanceKm} km</span>
                    {o.etaMinutes && <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" aria-hidden />~{o.etaMinutes} min</span>}
                    {o.rating && <span className="flex items-center gap-0.5"><Star className="h-3 w-3" aria-hidden />{o.rating}</span>}
                    {o.coupon && <span>coupon {o.coupon}</span>}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-lg font-bold tabular-nums">{inr(o.finalPaise)}</p>
                  {diff != null && <p className={`text-[13px] font-semibold ${diff > 0 ? 'text-[#1F6B41] dark:text-[#DCE7D5]' : 'text-ms-slate'}`}>{diff > 0 ? `${inr(diff)} less` : diff < 0 ? `${inr(-diff)} more` : 'same price'}</p>}
                </div>
              </div>
              <button type="button" className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-[#287A4D] dark:text-sage" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}>
                {isOpen ? 'Hide details' : 'Dishes & bill'} <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
              </button>
              {isOpen && (
                <div className="mt-2 grid gap-3 sm:grid-cols-2">
                  <ul className="space-y-1 text-[13px]">
                    {o.items.map((i) => (
                      <li key={i.forItem}>
                        {i.quantity}× <strong>{i.name}</strong>
                        {!i.exact && <span className="text-orange-600 dark:text-orange-300"> (similar to {i.forItem})</span>}
                      </li>
                    ))}
                  </ul>
                  <div className="text-[13px]"><BillBreakdown bill={o.bill} compact /></div>
                  <div className="sm:col-span-2"><VisitButton alt={o} light /></div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/* ---------- cheapest deal for each dish ---------- */
function ItemDeals({ r }) {
  const [open, setOpen] = useState(null);
  const rows = (r.itemDeals || []).filter((d) => d.matchType !== 'none');
  if (!rows.some((d) => d.deals.length)) return null;
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-item-deals">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="bs-item-deals" className="text-2xl font-bold">Cheapest deal for each dish</h2>
        <span className="text-[13px] text-ms-slate">near {placeLabel(r.location?.label)} · simulated prices</span>
      </div>
      <p className="mt-1 text-sm text-ms-slate">
        Each dish priced on its own as a separate order, including delivery, fees, taxes and the best eligible coupon.
        {r.itemDealsTotalPaise != null && <> Ordering each dish from its cheapest option comes to <strong>{inr(r.itemDealsTotalPaise)}</strong> in total (separate deliveries).</>}
      </p>
      <ul className="mt-3 space-y-4">
        {rows.map((row) => (
          <li key={row.forItem}>
            <p className="text-sm font-bold">
              {row.quantity}× {row.forItem}
              {row.linePaise != null && <span className="ml-2 font-normal text-ms-slate">you paid {inr(row.linePaise)} for the dish</span>}
            </p>
            {row.widened && row.deals.length > 0 && <p className="mt-0.5 text-[13px] text-ms-slate">Not sold near you, so these are the nearest outlets, within {row.radiusKm} km.</p>}
            {!row.deals.length ? (
              <p className="mt-1 text-[13px] text-ms-slate">No restaurant in the dataset within {row.radiusKm || 30} km has this dish available right now.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {row.deals.map((d, idx) => {
                  const key = `${row.forItem}|${d.restaurantId}|${d.platformId}`;
                  const isOpen = open === key;
                  return (
                    <li key={key} className={`rounded-2xl border p-3 ${idx === 0 ? 'border-[#9DBF9F] bg-[#FCFBF6] dark:border-[#4F7A5D] dark:bg-white/5' : 'border-ms-border'}`}>
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <PlatformBadge id={d.platformId} />
                            {idx === 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[13px] font-bold uppercase text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">Lowest cost</span>}
                            {!d.exact && <span className="rounded-full bg-orange-50 px-2 py-0.5 text-[13px] font-bold uppercase text-orange-700 dark:bg-orange-500/10 dark:text-orange-300">Similar dish</span>}
                          </div>
                          <p className="mt-1 truncate text-sm font-semibold">{d.restaurantName}</p>
                          <p className="text-[13px] text-ms-slate">{d.dishName} · dish {inr(d.itemPaise)}</p>
                          <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-ms-slate">
                            <span className="flex items-center gap-0.5"><MapPin className="h-3 w-3" aria-hidden />{d.distanceKm} km</span>
                            {d.etaMinutes && <span className="flex items-center gap-0.5"><Clock className="h-3 w-3" aria-hidden />~{d.etaMinutes} min</span>}
                            {d.rating && <span className="flex items-center gap-0.5"><Star className="h-3 w-3" aria-hidden />{d.rating}</span>}
                            {d.coupon && <span>coupon {d.coupon}</span>}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-lg font-bold tabular-nums">{inr(d.finalPaise)}</p>
                          <p className="text-[13px] text-ms-slate">delivered</p>
                          {d.itemSavingsPaise != null && (
                            <p className={`text-[13px] font-semibold ${d.itemSavingsPaise > 0 ? 'text-[#1F6B41] dark:text-[#DCE7D5]' : 'text-ms-slate'}`}>
                              {d.itemSavingsPaise > 0 ? `dish ${inr(d.itemSavingsPaise)} cheaper` : d.itemSavingsPaise < 0 ? `dish ${inr(-d.itemSavingsPaise)} dearer` : 'same dish price'}
                            </p>
                          )}
                        </div>
                      </div>
                      <button type="button" className="mt-2 flex items-center gap-1 text-[13px] font-semibold text-[#287A4D] dark:text-sage" onClick={() => setOpen(isOpen ? null : key)} aria-expanded={isOpen}>
                        {isOpen ? 'Hide details' : 'Bill & link'} <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden />
                      </button>
                      {isOpen && (
                        <div className="mt-2 grid gap-3 sm:grid-cols-2">
                          <div className="text-[13px]"><BillBreakdown bill={d.bill} compact /></div>
                          <div><VisitButton alt={d} light /></div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---------- bill health score ---------- */
const BAND_COLOR = { excellent: '#1F6B41', good: '#6E9B3F', moderate: '#FF641E', alternatives: '#DC2626' };
function Health({ h }) {
  const R = 44;
  const C = 2 * Math.PI * R;
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-health">
      <h2 id="bs-health" className="flex items-center gap-2 text-2xl font-bold"><Award className="h-5 w-5 text-[#287A4D]" aria-hidden /> Bill Health Score</h2>
      {!h?.available ? (
        <p className="mt-2 text-sm text-ms-slate">No score: {h?.reason || 'not enough information.'}</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-4">
            <div className="relative h-28 w-28 shrink-0">
              <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="50" cy="50" r={R} fill="none" strokeWidth="10" className="stroke-slate-100 dark:stroke-slate-800" />
                <circle cx="50" cy="50" r={R} fill="none" strokeWidth="10" strokeLinecap="round" stroke={BAND_COLOR[h.band]} strokeDasharray={C} strokeDashoffset={C * (1 - h.score / 100)} className="ms-bs-ring" style={{ '--len': C }} />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <span><span className="block text-3xl font-bold" style={{ color: BAND_COLOR[h.band] }}>{h.score}</span><span className="text-[13px] text-ms-slate">/ 100</span></span>
              </div>
            </div>
            <div className="min-w-0">
              <p className="text-lg font-bold" style={{ color: BAND_COLOR[h.band] }}>{h.label}</p>
              <ul className="mt-1 space-y-0.5 text-[13px] text-ms-slate">
                {h.reasons.map((x) => <li key={x}>{x}</li>)}
              </ul>
            </div>
          </div>
          <dl className="mt-3 space-y-1.5 text-[13px]">
            {Object.entries(h.parts).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[96px_1fr_32px] items-center gap-2">
                <dt className="text-ms-slate">{k === 'price' ? 'Price vs others' : k === 'charges' ? 'Extra charges' : 'Discount'} <span className="text-ms-slate">{Math.round(h.weights[k] * 100)}%</span></dt>
                <dd className="h-1.5 overflow-hidden rounded-full bg-black/5 dark:bg-white/10"><div className="ms-ck-bar h-full rounded-full bg-[#9DBF9F]" style={{ '--w': v + '%' }} /></dd>
                <dd className="text-right tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 text-[13px] text-ms-slate">
            How it’s calculated: price compared with the cheapest comparable bill (50%), additional charges as a share of the bill (35%) and discount received (15%), weighted over the parts we know. 80+ Excellent, 60+ Good, 40+ Moderate value. {h.note}
          </p>
        </>
      )}
    </section>
  );
}

/* ---------- cook vs order ---------- */
function Cook({ c, finalPaise }) {
  if (!c?.items?.length) return null;
  return (
    <section className="ms-bs-card ms-bs-in-anim p-4 sm:p-5" aria-labelledby="bs-cook">
      <h2 id="bs-cook" className="flex items-center gap-2 text-2xl font-bold"><ChefHat className="h-5 w-5 text-[#163D2B] dark:text-[#DCE7D5]" aria-hidden /> Could cooking at home save you more?</h2>
      {c.vsFinal && (
        <p className="mt-2 rounded-2xl bg-[#F0FDF4] px-3 py-2 text-sm text-[#163D2B] dark:bg-emerald-500/10 dark:text-[#DCE7D5]">
          Cooking everything at home: about <strong>{inr(c.homeTotalPaise)}</strong> vs {inr(finalPaise)} paid
          {c.vsFinal.cheaper === 'home' ? <> (about <strong>{inr(c.vsFinal.savingsPaise)}</strong> less, {c.vsFinal.savingsPct}%)</> : c.vsFinal.cheaper === 'online' ? ' (ordering was cheaper)' : ''}.
        </p>
      )}
      <ul className="mt-3 space-y-2">
        {c.items.map((x) => (
          <li key={x.forItem} className="rounded-2xl border border-ms-border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <Link to={`/recipes/${x.recipeKey}`} className="font-semibold hover:underline">{x.recipeName}</Link>
                <p className="text-[13px] text-ms-slate">{x.servings} serving{x.servings > 1 ? 's' : ''} · {x.time} min · {x.difficulty}</p>
              </div>
              <div className="shrink-0 text-right text-sm">
                <p className="font-bold">{x.homePaise != null ? `~${inr(x.homePaise)}` : '—'}</p>
                <p className="text-[13px] text-ms-slate">at home{x.itemPaise != null ? ` · ${inr(x.itemPaise)} on bill` : ''}</p>
              </div>
            </div>
            {!x.homeComplete && x.missingPrices?.length > 0 && <p className="mt-1 text-[13px] text-amber-700 dark:text-amber-300">Home cost incomplete: no reference price for {x.missingPrices.join(', ')}.</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {x.video?.url && (
                <a href={x.video.url} target="_blank" rel="noopener noreferrer" className="flex h-9 items-center gap-1.5 rounded-2xl bg-[#FF0000]/10 px-3 text-[13px] font-bold text-[#B91C1C] dark:text-red-300">
                  <PlayCircle className="h-4 w-4" aria-hidden /> {x.video.status === 'search' ? 'Find recipe on YouTube' : 'Watch Recipe'}
                </a>
              )}
              <Link to={`/recipes/${x.recipeKey}`} className="ms-bs-ghost flex h-9 items-center px-3 text-[13px]">Ingredients & cost</Link>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[13px] text-ms-slate">{c.note}</p>
    </section>
  );
}

/* ---------- save (opt-in) ---------- */
function SaveScan({ onSave, state, signedIn }) {
  return (
    <section className="ms-bs-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:p-5">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">Save to Recent Scans?</p>
        <p className="text-[13px] text-ms-slate">
          Saves only the summary (platform, dishes, totals, best alternative, score) {signedIn ? 'to your account' : 'in this browser'}. The screenshot and the text read from it are never stored. You can delete it any time.
        </p>
      </div>
      <button type="button" className="ms-bs-btn flex h-11 shrink-0 items-center justify-center gap-2 px-4 text-sm" onClick={onSave} disabled={state === 'saving' || state === 'saved'}>
        {state === 'saved' ? <><Check className="h-4 w-4" aria-hidden /> Saved</> : <><BookmarkPlus className="h-4 w-4" aria-hidden /> {state === 'saving' ? 'Saving…' : 'Save scan'}</>}
      </button>
      {state && state.startsWith?.('error:') && <p role="alert" className="text-[13px] text-red-600">{state.slice(6)}</p>}
    </section>
  );
}
