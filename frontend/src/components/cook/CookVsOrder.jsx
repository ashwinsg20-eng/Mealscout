import { useEffect, useState } from 'react';
import { Bike, ChefHat, Play, Search, MapPin, Minus, Plus, Info } from 'lucide-react';
import { api, errMsg, ensureCsrf, locParams } from '../../services/api.js';
import { useLocationCtx } from '../../context/LocationContext.jsx';
import { useAnimatedNumber } from '../../hooks/useMotion.js';
import { inr, platformName } from '../../utils/format.js';

const Money = ({ paise }) => {
  const v = useAnimatedNumber(paise ?? 0, 600);
  return <>{inr(Math.round(v))}</>;
};

const Row = ({ k, v, minus, strong }) =>
  v == null || (v === 0 && !strong) ? null : (
    <div className={`flex justify-between gap-2 ${strong ? 'items-baseline border-t border-dashed border-black/20 pt-2.5 text-lg font-bold text-ms-ink dark:border-white/20' : ''}`}>
      <dt className="min-w-0">{k}</dt>
      <dd className="shrink-0 tabular-nums">{minus ? '−' : ''}{strong ? <Money paise={v} /> : inr(v)}</dd>
    </div>
  );

/**
 * Same servings on both sides. Online = full payable bill from the comparison engine (cheapest
 * complete option). Home = estimated value of the ingredients actually used (+ optional energy and extras).
 * Savings are shown only when both sides are fully priced; a higher home cost is stated plainly.
 */
export default function CookVsOrder({ recipeKey, picker, servings: servingsProp, onServings, prices, have, extraPaise = 0, includeEnergy = true, video, title = 'Cook or order?' }) {
  const { location, setPickerOpen } = useLocationCtx();
  const [localServings, setLocalServings] = useState(2);
  const servings = servingsProp ?? localServings;
  const setServings = onServings || setLocalServings;
  const [state, setState] = useState({ data: null, loading: false, error: null });

  const body = JSON.stringify({ servings, prices: prices || undefined, have: have || undefined, extraPaise, includeEnergy, location: location ? locParams(location) : undefined });
  useEffect(() => {
    if (!recipeKey || !location) return undefined;
    let live = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    const t = setTimeout(async () => {
      try {
        await ensureCsrf();
        const { data } = await api.post(`/recipes/${recipeKey}/cook-vs-order`, JSON.parse(body));
        if (live) setState({ data, loading: false, error: null });
      } catch (e) {
        if (live) setState({ data: null, loading: false, error: errMsg(e, 'Could not compare right now') });
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [recipeKey, body, location]);

  const d = state.data;
  const o = d?.online;
  const h = d?.home;
  const max = Math.max(o?.finalPaise || 0, h?.totalPaise || 0, 1);
  const isVideo = (video || d?.video)?.status === 'video';
  const vurl = (video || {}).url;

  return (
    <section aria-labelledby="cvo-h" className="grid gap-x-16 gap-y-8 lg:grid-cols-[1fr_1.5fr]">
      <div>
        <h2 id="cvo-h" className="text-[2.1rem] leading-[1.05] text-ms-ink sm:text-5xl">{title}</h2>
        <p className="mt-3 max-w-sm text-base leading-relaxed text-ms-slate">The cheapest full delivery bill near you, against the ingredients the same dish uses at home.</p>
        {picker && <div className="mt-6">{picker}</div>}
        <div className="mt-4 inline-flex items-center gap-1 rounded-full bg-ms-paper p-1" role="group" aria-label="Servings">
          <button type="button" className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink hover:bg-black/5 disabled:opacity-40 dark:hover:bg-white/10" onClick={() => setServings(Math.max(1, servings - 1))} aria-label="Fewer servings" disabled={servings <= 1}><Minus className="h-4 w-4" aria-hidden /></button>
          <span className="min-w-[92px] text-center text-[15px] font-medium text-ms-ink" aria-live="polite">{servings} serving{servings > 1 ? 's' : ''}</span>
          <button type="button" className="ms-tap flex h-11 w-11 items-center justify-center rounded-full text-ms-ink hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setServings(Math.min(20, servings + 1))} aria-label="More servings"><Plus className="h-4 w-4" aria-hidden /></button>
        </div>
      </div>

      <div className="min-w-0">
        {!location ? (
          <div className="flex flex-wrap items-center gap-4 rounded-[28px] bg-ms-paper p-6 text-ms-ink">
            <MapPin className="h-6 w-6 text-ms-accent" aria-hidden /> <span className="min-w-0 flex-1">Set your location to price the delivery side.</span>
            <button type="button" className="btn-forest min-h-[44px]" onClick={() => setPickerOpen(true)}>Set location</button>
          </div>
        ) : state.error ? (
          <p role="alert" className="rounded-3xl bg-red-50 p-5 text-sm text-red-800 dark:bg-red-950 dark:text-red-200">{state.error}</p>
        ) : !d ? (
          <div className="grid gap-4 sm:grid-cols-2" role="status" aria-label="Comparing costs"><div className="ms-skel h-72 rounded-[28px]" /><div className="ms-skel h-72 rounded-[28px]" /></div>
        ) : (
          <div className={`transition-opacity ${state.loading ? 'opacity-60' : ''}`} aria-busy={state.loading}>
            <div aria-live="polite">
              {d.comparable && d.cheaper === 'home' && <p className="font-display text-[1.7rem] leading-tight text-leaf dark:text-sage sm:text-4xl">Cook at home and save <Money paise={d.savingsPaise} /> ({d.savingsPct}%)</p>}
              {d.comparable && d.cheaper === 'online' && <p className="font-display text-[1.7rem] leading-tight text-ms-accent sm:text-4xl">Ordering is cheaper here by <Money paise={-d.savingsPaise} /></p>}
              {d.comparable && d.cheaper === 'same' && <p className="font-display text-[1.7rem] leading-tight text-ms-ink sm:text-4xl">Both cost about the same</p>}
              {!d.comparable && <p className="text-base font-medium text-ms-ink">Savings are not calculated: {o ? 'some ingredient prices are missing.' : 'no comparable online price.'}</p>}
            </div>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div className="rounded-[28px] bg-[#FFE9DD] p-5 dark:bg-[#2A1E16] sm:p-6">
                <p className="flex items-center gap-2 font-semibold text-[#8A2E07] dark:text-[#FFB18A]"><Bike className="h-5 w-5" aria-hidden /> Order online</p>
                {o ? (
                  <>
                    <p className="mt-1 text-[13px] text-ms-slate">{o.quantity} × {o.dishName} on {platformName(o.platformId)}</p>
                    <dl className="mt-4 space-y-1.5 text-sm text-ms-slate">
                      <Row k="Food" v={o.foodPaise} />
                      <Row k="Delivery" v={o.deliveryPaise} />
                      <Row k="Platform fee" v={o.platformFeePaise} />
                      <Row k="Packaging" v={o.packagingPaise} />
                      <Row k="Taxes" v={o.taxPaise} />
                      <Row k="Other fees" v={(o.smallOrderFeePaise || 0) + (o.otherChargesPaise || 0)} />
                      <Row k={o.coupon ? `Discount (${o.coupon})` : 'Discount'} v={o.discountPaise} minus />
                      <Row k="You pay" v={o.finalPaise} strong />
                    </dl>
                    <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/5 dark:bg-white/10" aria-hidden><div className="ms-ck-bar h-full rounded-full bg-brand" style={{ '--w': `${(o.finalPaise / max) * 100}%` }} /></div>
                    <p className="mt-2 text-[13px] font-medium text-[#8A2E07] dark:text-[#FCD34D]">{d.labels.online}</p>
                  </>
                ) : (
                  <p className="mt-2 text-sm leading-snug text-ms-slate">No online price: {d.notes[0]}</p>
                )}
              </div>
              <div className="rounded-[28px] bg-sage p-5 dark:bg-[#16261D] sm:p-6">
                <p className="flex items-center gap-2 font-semibold text-forest dark:text-sage"><ChefHat className="h-5 w-5" aria-hidden /> Cook at home</p>
                <p className="mt-1 text-[13px] text-[#45433B] dark:text-ms-slate">{h.servings} serving{h.servings > 1 ? 's' : ''}, {d.time} min</p>
                <dl className="mt-4 space-y-1.5 text-sm text-[#45433B] dark:text-ms-slate">
                  <Row k="Ingredients used" v={h.consumedPaise} />
                  <Row k="Cooking gas/power" v={h.energyPaise} />
                  <Row k="Extras" v={h.extraPaise} />
                  <Row k={h.complete ? 'Home total' : 'Known so far'} v={h.totalPaise} strong />
                  <div className="flex justify-between gap-2"><dt>Per serving</dt><dd className="tabular-nums">{inr(h.perServingPaise)}</dd></div>
                </dl>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-black/5 dark:bg-white/10" aria-hidden><div className="ms-ck-bar h-full rounded-full bg-leaf dark:bg-sage" style={{ '--w': `${(h.totalPaise / max) * 100}%` }} /></div>
                <p className="mt-2 text-[13px] font-medium text-forest dark:text-[#BBF7D0]">{d.labels.home}</p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              <details className="min-w-0 flex-1 text-sm text-ms-slate">
                <summary className="flex min-h-[44px] cursor-pointer items-center gap-1.5 font-medium text-ms-ink"><Info className="h-4 w-4" aria-hidden /> How this is calculated</summary>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>Savings = online total − home total; % = savings ÷ online total × 100.</li>
                  <li>Home total counts only the share of each ingredient you use{h.spendPaise ? `; buying every pack from scratch would cost ${inr(h.spendPaise)} up front (spices and staples last many meals)` : ''}.</li>
                  {d.notes.map((n) => <li key={n}>{n}</li>)}
                </ul>
              </details>
              {vurl && (
                <a href={vurl} target="_blank" rel="noopener noreferrer" className="btn min-h-[44px] border border-[#C21818]/40 text-[#C21818] dark:text-[#FF8A8A]">
                  {isVideo ? <Play className="h-4 w-4 fill-current" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} {isVideo ? 'Watch the tutorial' : 'Find a tutorial'}
                </a>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
