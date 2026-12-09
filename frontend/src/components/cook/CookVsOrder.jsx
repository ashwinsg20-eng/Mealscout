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
    <div className={`flex justify-between gap-2 ${strong ? 'border-t border-dashed border-ms-border pt-1.5 text-[13px] font-extrabold text-ms-ink' : ''}`}>
      <dt className="truncate">{k}</dt>
      <dd className="shrink-0 tabular-nums">{minus ? '−' : ''}{strong ? <Money paise={v} /> : inr(v)}</dd>
    </div>
  );

/**
 * Same servings on both sides. Online = full payable bill from the comparison engine (cheapest
 * complete option). Home = estimated value of the ingredients actually used (+ optional energy and extras).
 * Savings are shown only when both sides are fully priced; a higher home cost is stated plainly.
 */
export default function CookVsOrder({ recipeKey, picker, servings: servingsProp, onServings, prices, have, extraPaise = 0, includeEnergy = true, video, title = 'Cook vs Order' }) {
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
    <section aria-labelledby="cvo-h" className="rounded-[22px] border border-ms-border bg-ms-card p-4 shadow-[0_8px_24px_-16px_rgba(24,63,50,.45)] sm:p-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="cvo-h" className="text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">{title}</h2>
          <p className="text-xs text-ms-slate">Same number of servings on both sides.</p>
        </div>
        <div className="flex items-center gap-1 rounded-full border border-ms-border p-0.5" role="group" aria-label="Servings">
          <button type="button" className="ms-tap flex h-9 w-9 items-center justify-center rounded-full text-ms-ink hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setServings(Math.max(1, servings - 1))} aria-label="Fewer servings" disabled={servings <= 1}>
            <Minus className="h-4 w-4" aria-hidden />
          </button>
          <span className="min-w-[78px] text-center text-xs font-bold text-ms-ink" aria-live="polite">{servings} serving{servings > 1 ? 's' : ''}</span>
          <button type="button" className="ms-tap flex h-9 w-9 items-center justify-center rounded-full text-ms-ink hover:bg-black/5 dark:hover:bg-white/10" onClick={() => setServings(Math.min(20, servings + 1))} aria-label="More servings">
            <Plus className="h-4 w-4" aria-hidden />
          </button>
        </div>
      </div>
      {picker && <div className="mt-3">{picker}</div>}

      {!location ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#FFFAF4] p-3 text-xs text-ms-slate dark:bg-white/5">
          <MapPin className="h-4 w-4 text-[#FF8A3D]" aria-hidden /> Set your location to price the delivery side.
          <button type="button" className="ms-tap ml-auto rounded-full bg-[#183F32] px-3 py-1.5 font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]" onClick={() => setPickerOpen(true)}>Set location</button>
        </div>
      ) : state.error ? (
        <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-xs text-red-800 dark:bg-red-950 dark:text-red-200">{state.error}</p>
      ) : !d ? (
        <div className="mt-3 grid grid-cols-2 gap-3" aria-hidden><div className="ms-skel h-40 rounded-2xl" /><div className="ms-skel h-40 rounded-2xl" /></div>
      ) : (
        <div className={`mt-3 transition-opacity ${state.loading ? 'opacity-60' : ''}`} aria-busy={state.loading}>
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <div className="rounded-2xl bg-[#FFF4EC] p-3 dark:bg-[#2A1E16]">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#9A3412] dark:text-[#FDBA74]"><Bike className="h-4 w-4" aria-hidden /> Order online</p>
              {o ? (
                <>
                  <p className="mt-1 truncate text-[11px] text-ms-slate">{o.quantity} × {o.dishName} · {platformName(o.platformId)}</p>
                  <dl className="mt-2 space-y-1 text-[11.5px] text-ms-slate">
                    <Row k="Food" v={o.foodPaise} />
                    <Row k="Delivery" v={o.deliveryPaise} />
                    <Row k="Platform fee" v={o.platformFeePaise} />
                    <Row k="Packaging" v={o.packagingPaise} />
                    <Row k="Taxes" v={o.taxPaise} />
                    <Row k="Other fees" v={(o.smallOrderFeePaise || 0) + (o.otherChargesPaise || 0)} />
                    <Row k={o.coupon ? `Discount (${o.coupon})` : 'Discount'} v={o.discountPaise} minus />
                    <Row k="You pay" v={o.finalPaise} strong />
                  </dl>
                  <p className="mt-1.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FCD34D]">{d.labels.online}</p>
                </>
              ) : (
                <p className="mt-2 text-[11.5px] leading-snug text-ms-slate">No online price: {d.notes[0]}</p>
              )}
            </div>
            <div className="rounded-2xl bg-[#EEF7E4] p-3 dark:bg-[#18291F]">
              <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#183F32] dark:text-[#D9F99D]"><ChefHat className="h-4 w-4" aria-hidden /> Cook at home</p>
              <p className="mt-1 truncate text-[11px] text-ms-slate">{h.servings} servings · {d.time} min</p>
              <dl className="mt-2 space-y-1 text-[11.5px] text-ms-slate">
                <Row k="Ingredients used" v={h.consumedPaise} />
                <Row k="Cooking gas/power" v={h.energyPaise} />
                <Row k="Extras" v={h.extraPaise} />
                <Row k={h.complete ? 'Home total' : 'Known so far'} v={h.totalPaise} strong />
                <div className="flex justify-between gap-2"><dt>Per serving</dt><dd className="tabular-nums">{inr(h.perServingPaise)}</dd></div>
              </dl>
              <p className="mt-1.5 text-[10px] font-semibold text-[#2D6A4F] dark:text-[#BBF7D0]">{d.labels.home}</p>
            </div>
          </div>

          {/* comparison bars */}
          <div className="mt-3 space-y-1.5" aria-hidden>
            {o && (
              <div className="flex items-center gap-2 text-[10.5px] font-semibold text-ms-slate">
                <span className="w-12">Online</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/5 dark:bg-white/10"><div className="ms-ck-bar h-full rounded-full bg-[#FF8A3D]" style={{ '--w': `${(o.finalPaise / max) * 100}%` }} /></div>
              </div>
            )}
            <div className="flex items-center gap-2 text-[10.5px] font-semibold text-ms-slate">
              <span className="w-12">Home</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/5 dark:bg-white/10"><div className="ms-ck-bar h-full rounded-full bg-[#2D6A4F] dark:bg-[#D9F99D]" style={{ '--w': `${(h.totalPaise / max) * 100}%` }} /></div>
            </div>
          </div>

          <div aria-live="polite" className="mt-3">
            {d.comparable && d.cheaper === 'home' && (
              <p className="rounded-2xl bg-[#183F32] px-3 py-2.5 text-center text-sm font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]">
                Cook at home and save <Money paise={d.savingsPaise} /> <span className="font-semibold opacity-85">({d.savingsPct}%)</span>
              </p>
            )}
            {d.comparable && d.cheaper === 'online' && (
              <p className="rounded-2xl bg-[#FFF4EC] px-3 py-2.5 text-center text-sm font-bold text-[#9A3412] dark:bg-[#2A1E16] dark:text-[#FDBA74]">
                Ordering is cheaper here by <Money paise={-d.savingsPaise} />, cooking at home costs more for {d.servings} serving{d.servings > 1 ? 's' : ''}.
              </p>
            )}
            {d.comparable && d.cheaper === 'same' && <p className="text-center text-sm font-bold text-ms-ink">Both cost about the same.</p>}
            {!d.comparable && <p className="text-center text-xs font-semibold text-ms-slate">Savings are not calculated: {o ? 'some ingredient prices are missing.' : 'no comparable online price.'}</p>}
          </div>

          <details className="mt-2 text-[11px] text-ms-slate">
            <summary className="flex min-h-[32px] cursor-pointer items-center gap-1 font-semibold"><Info className="h-3.5 w-3.5" aria-hidden /> How this is calculated</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>Savings = online total − home total; % = savings ÷ online total × 100.</li>
              <li>Home total counts only the share of each ingredient you use{h.spendPaise ? `; buying every pack from scratch would cost ${inr(h.spendPaise)} up front (spices and staples last many meals)` : ''}.</li>
              {d.notes.map((n) => <li key={n}>{n}</li>)}
            </ul>
          </details>
          {vurl && (
            <a href={vurl} target="_blank" rel="noopener noreferrer" className={`ms-tap mt-3 flex h-11 items-center justify-center gap-2 rounded-2xl text-sm font-bold ${isVideo ? 'bg-[#FF0000] text-white' : 'border border-[#FF0000]/40 text-[#D40000] dark:text-[#FF8A8A]'}`}>
              {isVideo ? <Play className="h-4 w-4 fill-current" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />} {isVideo ? 'Watch Cooking Tutorial' : 'Find cooking tutorial on YouTube'}
            </a>
          )}
        </div>
      )}
    </section>
  );
}
