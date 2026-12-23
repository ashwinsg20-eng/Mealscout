import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, ChevronDown, Clock, ExternalLink, Share2, FileDown, ShoppingBasket, History, MapPin, SlidersHorizontal } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ErrorState, EmptyState, Modal, Stars, DietDot, DataBadge, Notice } from '../components/ui.jsx';
import FoodArt, { Ingredient } from '../components/home/FoodArt.jsx';
import BillBreakdown from '../components/BillBreakdown.jsx';
import CouponPanel from '../components/CouponPanel.jsx';
import { FavoriteButton, AlertButton } from '../components/ActionButtons.jsx';
import { AdapterStatus } from './SearchResults.jsx';
import { inr, PLATFORMS, platformName, timeAgo } from '../utils/format.js';

// "Worth It" score (0–100) = the ranking engine's own score × 100 (backend/src/algorithms/ranking.js):
//   score = w.price × priceScore + w.rating × ratingScore + w.delivery × deliveryScore
// with default weights 0.50 / 0.25 / 0.25 (or the user's personalised weights). Each sub-score is
// min-max normalised across the options in THIS comparison (cheapest / fastest = 1, priciest / slowest = 0,
// best rating = 1). A missing rating or ETA scores 0 for that part. It is relative, not an absolute rating.
const worthIt = (o) => Math.round((o.score ?? 0) * 100);
const worthTier = (n) => (n >= 75 ? 'Great value' : n >= 50 ? 'Good value' : 'Pricier pick');

const MODES = [
  ['best', 'Best overall'],
  ['cheapest', 'Cheapest'],
  ['fastest', 'Fastest'],
  ['rated', 'Highest rated'],
];

export default function Compare() {
  const { dishId } = useParams();
  const [sp] = useSearchParams();
  const restaurantId = sp.get('restaurantId') || undefined;
  const xray = sp.get('xray') === '1'; // from Home "Bill X-Ray": open the top option's bill breakdown
  const { location, setPickerOpen } = useLocationCtx();
  const [quantity, setQuantity] = useState(1);
  const [mode, setMode] = useState('best');
  const [weights, setWeights] = useState(null);
  const [firstOrder, setFirstOrder] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('');
  const body = useMemo(
    () => ({ dishId, restaurantId, location: locParams(location), quantity, mode, ...(weights ? { weights } : {}), firstOrder, ...(paymentMethod ? { paymentMethod } : {}) }),
    [dishId, restaurantId, location, quantity, mode, weights, firstOrder, paymentMethod],
  );
  const { data, loading, error, reload } = useApi(() => api.post('/compare', body).then((r) => r.data), [JSON.stringify(body)], { enabled: Boolean(location) });

  if (!location)
    return (
      <div className="container-page py-10">
        <EmptyState title="Set your delivery location to compare" icon={MapPin}>
          <button className="btn-primary mt-2" onClick={() => setPickerOpen(true)}>Set location</button>
        </EmptyState>
      </div>
    );

  if (error && !data) return <div className="container-page py-10"><ErrorState message={error} onRetry={reload} /></div>;
  if (!data) return <CompareSkeleton />;

  // Kitchens listed on several apps get a side-by-side bill; the rest are shown as single cards.
  const multi = data.outlets.filter((g) => g.options.length > 1);
  const single = data.outlets.filter((g) => g.options.length === 1);
  const xrayId = xray ? data.ranked[0]?.id : null;
  return (
    <div className="pb-16">
      <Header data={data} />
      <div className="container-wide space-y-10 pt-6 sm:space-y-14 sm:pt-9">
        <div className="space-y-4">
          <Controls {...{ quantity, setQuantity, mode, setMode, weights, setWeights, firstOrder, setFirstOrder, paymentMethod, setPaymentMethod, loading }} />
          {error && <Notice tone="error">{error}</Notice>}
          {data.widened && <Notice tone="warn">Nothing within {data.requestedRadiusKm} km lists this dish, so these are the nearest outlets that do, up to {data.radiusKm} km away.</Notice>}
          <AdapterStatus status={data.adapterStatus} />
        </div>
        {!data.ranked.length ? (
          <EmptyState title="No listings of this dish near you">Try a larger area, another location, or one of the alternatives below.</EmptyState>
        ) : (
          <>
            <Summary data={data} />
            {multi.map((g) => (
              <OutletTable key={g.restaurantId} g={g} selected={g.restaurantId === data.restaurantId} quantity={quantity} weights={data.weights} openId={xrayId} />
            ))}
            {single.length > 0 && (
              <section aria-labelledby="single-h">
                <h2 id="single-h" className="text-3xl text-ms-ink sm:text-4xl">{multi.length ? 'Other kitchens nearby' : 'Kitchens near you'}</h2>
                <p className="mt-1 text-ms-slate">{single.length === 1 ? 'This kitchen lists' : 'Each of these lists'} the dish on one app only.</p>
                <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {single.map((g) => <OptionCard key={g.restaurantId} o={g.options[0]} outlet={g} quantity={quantity} weights={data.weights} defaultOpen={g.options[0].id === xrayId} />)}
                </div>
              </section>
            )}
          </>
        )}
        <Alternatives alts={data.alternatives} reference={data.reference} cheapestPaise={data.summary.cheapest?.finalPaise} />
        <div className="space-y-1 border-t border-ms-border pt-4 text-sm">
          <WorthItNote weights={data.weights} />
          {data.excluded?.length > 0 && (
            <details>
              <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ms-ink">{data.excluded.length === 1 ? '1 listing was' : `${data.excluded.length} listings were`} left out of the ranking</summary>
              <ul className="list-disc space-y-1 pb-3 pl-5 text-ms-slate">
                {data.excluded.map((o) => (
                  <li key={o.id}>{platformName(o.platformId)}, {o.outletName}: {o.excludedReason}{o.match?.explanation ? ` (${o.match.explanation})` : ''}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="pt-2 text-[13px] leading-relaxed text-ms-slate">{data.disclaimer} Worked out {new Date(data.generatedAt).toLocaleString('en-IN')}.</p>
        </div>
      </div>
    </div>
  );
}

const CompareSkeleton = () => (
  <div className="container-wide space-y-8 py-8" role="status" aria-busy="true" aria-label="Calculating final bills across platforms">
    <div className="grid items-center gap-8 lg:grid-cols-2">
      <div className="space-y-4"><div className="ms-skel h-16 w-4/5 rounded-3xl" /><div className="ms-skel h-6 w-1/2 rounded-full" /><div className="ms-skel h-20 w-60 rounded-3xl" /></div>
      <div className="ms-skel mx-auto aspect-square w-full max-w-[340px] rounded-full" />
    </div>
    <div className="ms-skel h-80 rounded-[32px]" />
  </div>
);

function Header({ data }) {
  const r = data.reference;
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `MealScout: ${r.name}`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }
    } catch {
      /* cancelled */
    }
  };
  const pdf = async () => {
    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF();
    let y = 16;
    doc.setFontSize(16);
    doc.text(`MealScout comparison: ${r.name}`, 14, y);
    doc.setFontSize(9);
    y += 6;
    doc.text(`${data.location.label} · qty ${data.quantity} · ${new Date(data.generatedAt).toLocaleString('en-IN')}`, 14, y);
    y += 5;
    doc.text(doc.splitTextToSize(data.disclaimer, 180), 14, y);
    y += 10;
    doc.setFontSize(10);
    for (const o of data.ranked.slice(0, 25)) {
      const line = `${platformName(o.platformId).padEnd(8)}  ${o.outletName.slice(0, 32).padEnd(32)}  Rs ${(o.finalPaise / 100).toFixed(2).padStart(8)}  ${o.complete ? '' : '(est.)'}  ${o.rating ?? '-'}★  ~${o.etaMinutes}min  ${o.bestCoupon?.code || ''}`;
      doc.text(line.replace('★', '*'), 14, y);
      y += 6;
      if (y > 280) {
        doc.addPage();
        y = 16;
      }
    }
    y += 4;
    doc.text(doc.splitTextToSize(data.explanation.text, 180), 14, y);
    doc.save(`mealscout-${r.name.replace(/\W+/g, '-').toLowerCase()}.pdf`);
  };
  const best = data.summary.cheapest;
  // "Direct from restaurant" is not an app, so it is counted separately
  const apps = data.summary.platformsCovered.filter((p) => !PLATFORMS[p]?.offApp).length;
  const local = data.summary.platformsCovered.some((p) => PLATFORMS[p]?.offApp);
  return (
    <header className="ms-marble relative overflow-hidden">
      <div className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 pb-8 pt-4 sm:pb-12 sm:pt-8 lg:grid-cols-[1.15fr_1fr]">
        <div className="relative mx-auto -mb-2 w-[68%] max-w-[300px] lg:order-2 lg:mb-0 lg:w-full lg:max-w-[440px]">
          <FoodArt name={r.category} dish={r.name} diet={r.foodType} eager sizes="(min-width:1024px) 440px, 68vw" className="ms-a-plate ms-cut aspect-square w-full" />
          <Ingredient name="basil" className="-right-6 top-[4%] w-14 sm:w-20" r={20} t={9} delay={1} sx="-60px" sy="60px" />
          <Ingredient name="anise" className="-left-5 bottom-[10%] w-10 sm:w-14" r={-12} t={11} delay={2} sx="60px" sy="-60px" />
        </div>
        <div className="relative">
          <h1 className="text-[2.5rem] leading-[1.02] text-ms-ink sm:text-6xl xl:text-7xl">{r.name}</h1>
          <p className="mt-3 flex items-start gap-2 text-ms-slate sm:text-lg">
            <span className="pt-1"><DietDot type={r.foodType} /></span>
            <span><span className="capitalize">{r.cuisine}</span>, {r.portionSize} portion{r.isCombo ? ', combo' : ''}. {data.summary.optionCount} {data.summary.optionCount === 1 ? 'price' : 'prices'} on {apps} {apps === 1 ? 'app' : 'apps'}{local ? ' and from local restaurants' : ''} within {data.radiusKm} km of {data.location.label.replace(/^Near /, '')}.</span>
          </p>
          {best && (
            <p className="mt-6">
              <span className="block text-5xl font-bold tabular-nums tracking-tight text-ms-ink sm:text-6xl">{inr(best.finalPaise)}</span>
              <span className="mt-1 block text-ms-ink sm:text-lg">is the lowest total, on {platformName(best.platformId)} from {best.outletName}.</span>
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-2">
            <FavoriteButton type="dish" refId={r.dishId} label={r.name} />
            <button type="button" className="btn-outline" onClick={share}><Share2 className="h-4 w-4" aria-hidden /> {copied ? 'Link copied' : 'Share'}</button>
            <button type="button" className="btn-outline" onClick={pdf}><FileDown className="h-4 w-4" aria-hidden /> PDF</button>
          </div>
        </div>
      </div>
    </header>
  );
}

function Controls({ quantity, setQuantity, mode, setMode, weights, setWeights, firstOrder, setFirstOrder, paymentMethod, setPaymentMethod, loading }) {
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  const [more, setMore] = useState(false);
  const changed = [weights, firstOrder, paymentMethod].filter(Boolean).length;
  return (
    <div aria-busy={loading}>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="-mx-4 flex max-w-[100vw] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" role="radiogroup" aria-label="Rank by">
          {MODES.map(([v, l]) => (
            <button key={v} type="button" role="radio" aria-checked={mode === v} className={`ms-tap min-h-[44px] shrink-0 rounded-full px-4 text-[15px] font-medium ${mode === v ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'bg-ms-paper text-ms-ink hover:bg-sage dark:hover:bg-white/10'}`} onClick={() => setMode(v)}>
              {l}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-[15px] text-ms-ink">
          Quantity
          <select className="input min-h-[44px] w-20" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}
          </select>
        </label>
        <button type="button" className="inline-flex min-h-[44px] items-center gap-2 text-[15px] font-medium text-ms-ink" onClick={() => setMore((x) => !x)} aria-expanded={more} aria-controls="cmp-more">
          <SlidersHorizontal className="h-4 w-4" aria-hidden /> Offers and weights{changed ? ` (${changed})` : ''} <ChevronDown className={`h-4 w-4 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden />
        </button>
        {loading && <span className="text-sm text-ms-slate" role="status">Updating…</span>}
      </div>
      {more && (
        <div id="cmp-more" className="mt-4 grid gap-x-12 gap-y-6 rounded-[28px] bg-ms-paper p-5 sm:p-7 md:grid-cols-2">
          <div className="space-y-4">
            <label className="block">
              <span className="label">How will you pay?</span>
              <select className="input" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="">Any method</option>
                <option value="upi">UPI</option>
                <option value="card">Card</option>
                <option value="hdfc_card">HDFC card</option>
                <option value="wallet">Wallet</option>
              </select>
            </label>
            <label className="flex min-h-[44px] items-center gap-3 text-[15px] text-ms-ink">
              <input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={firstOrder} onChange={(e) => setFirstOrder(e.target.checked)} /> I’m new to these apps (include first-order offers)
            </label>
          </div>
          <fieldset>
            <legend className="label">What matters for “Best overall”</legend>
            {['price', 'rating', 'delivery'].map((k) => (
              <label key={k} className="flex min-h-[40px] items-center gap-3 text-[15px] capitalize text-ms-ink">
                <span className="w-20">{k}</span>
                <input type="range" className="min-w-0 flex-1 accent-[#163D2B] dark:accent-[#DCE7D5]" min="0" max="1" step="0.05" value={w[k]} onChange={(e) => setWeights({ ...w, [k]: Number(e.target.value) })} />
                <span className="w-12 text-right tabular-nums">{Math.round(w[k] * 100)}%</span>
              </label>
            ))}
            {weights && <button type="button" className="min-h-[40px] text-sm font-medium text-ms-ink underline" onClick={() => setWeights(null)}>Reset to 50/25/25</button>}
          </fieldset>
        </div>
      )}
    </div>
  );
}

function Summary({ data }) {
  const s = data.summary;
  const rows = [['Best overall', s.bestOverall], ['Cheapest', s.cheapest], ['Fastest', s.fastest], ['Highest rated', s.highestRated]].filter(([, o]) => o);
  return (
    <section aria-label="Summary" className="grid grid-cols-[minmax(0,1fr)] gap-8 rounded-[32px] bg-sage p-6 text-forest dark:bg-[#1B3226] dark:text-ivory sm:p-10 lg:grid-cols-[1fr_1.4fr] lg:gap-14">
      <div>
        {s.maxSavingsPaise > 0 && <p className="font-display text-4xl leading-[1.05] sm:text-5xl">Save up to {inr(s.maxSavingsPaise)}</p>}
        <p className="mt-3 leading-relaxed">{data.explanation.text}</p>
        <p className="mt-3 text-[13px] leading-snug opacity-80">Every total comes from MealScout’s bill calculator. AI never sets a price.</p>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:gap-x-10">
        {rows.map(([label, o]) => (
          <div key={label} className="min-w-0">
            <dt className="text-[15px]">{label}</dt>
            <dd>
              <span className="block text-2xl font-bold tabular-nums sm:text-3xl">{inr(o.finalPaise)}</span>
              <span className="block font-medium">{platformName(o.platformId)}</span>
              <span className="block text-sm opacity-85">{o.outletName}</span>
              <span className="block text-sm opacity-85">{o.rating != null ? `${o.rating.toFixed(1)} stars, ` : ''}about {o.etaMinutes} min</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function WorthItNote({ weights }) {
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  const pct = (x) => `${Math.round(x * 100)}%`;
  return (
    <details>
      <summary className="min-h-[44px] cursor-pointer py-2.5 font-medium text-ms-ink">How the Worth It score works</summary>
      <p className="max-w-3xl pb-3 leading-relaxed text-ms-slate">
        Worth It (0–100) = {pct(w.price)} price + {pct(w.rating)} rating + {pct(w.delivery)} delivery time, each scored relative to the other options in this comparison
        (cheapest final bill, best rating and fastest ETA score highest). A missing rating or ETA counts as 0 for that part. It uses the same engine as “Best overall” and
        changes with your personalised weights. Ratings and delivery times are estimates, so treat the score as a guide.
      </p>
    </details>
  );
}

/* ---------- one kitchen, several apps ---------- */
const AppName = ({ id, className = '' }) => (
  <span className={`inline-flex items-center gap-2 font-semibold text-ms-ink ${className}`}><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: PLATFORMS[id]?.color || '#888' }} aria-hidden />{platformName(id)}</span>
);

const money = (v, neg) => {
  if (v == null) return <span className="text-[13px] text-amber-800 dark:text-amber-300">not known</span>;
  if (neg) return v > 0 ? `−${inr(v)}` : <span className="text-ms-slate">none</span>;
  return v === 0 ? 'Free' : inr(v);
};

// The lines of the bill, in the order an app shows them. Optional lines only appear when some app charges them.
const LINES = [
  { label: 'Food', get: (b) => b.subtotalPaise },
  { label: 'Delivery', get: (b) => b.deliveryPaise },
  { label: 'Platform fee', get: (b) => b.platformFeePaise },
  { label: 'Packaging', get: (b) => b.packagingPaise },
  { label: 'GST on food', get: (b) => b.taxPaise },
  { label: 'Small-order fee', get: (b) => b.smallOrderFeePaise, optional: true },
  { label: 'Other charges', get: (b) => b.otherChargesPaise, optional: true },
  { label: 'Coupon', get: (b) => b.discountPaise || 0, neg: true },
];

function OutletTable({ g, selected, quantity, weights, openId }) {
  const options = useMemo(() => [...g.options].sort((a, b) => Number(b.available) - Number(a.available) || a.finalPaise - b.finalPaise), [g.options]);
  const low = options.find((o) => o.available && o.complete)?.id;
  const [detail, setDetail] = useState(() => (options.some((o) => o.id === openId) ? openId : null));
  const lines = LINES.filter((l) => !l.optional || options.some((o) => l.get(o.bill)));
  const sameDish = options.every((o) => o.dishName === options[0].dishName);
  const cell = (o, extra) => `px-5 ${extra} ${o.id === low ? 'bg-ms-card' : ''}`;
  return (
    <section aria-labelledby={`o-${g.restaurantId}`}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <div>
          <h2 id={`o-${g.restaurantId}`} className="text-3xl leading-tight text-ms-ink sm:text-4xl"><Link to={`/restaurant/${g.restaurantId}`} className="hover:underline">{g.outletName}</Link></h2>
          <p className="mt-1 text-ms-slate">{g.distanceKm} km away{selected ? ', the kitchen you picked' : ''}</p>
        </div>
        {g.maxDifferencePaise > 0 && <p className="font-medium text-[#287A4D] dark:text-sage">Same kitchen, {inr(g.maxDifferencePaise)} cheaper on {platformName(g.cheapestPlatform)}</p>}
      </div>

      {/* Desktop: bills side by side */}
      <div className="mt-5 hidden overflow-x-auto rounded-[32px] bg-ms-paper p-3 lg:block">
        <table className="w-full table-fixed border-separate border-spacing-0 text-[15px] text-ms-ink" style={{ minWidth: 190 + options.length * 170 }}>
          <caption className="sr-only">Full bill for {options[0].dishName} at {g.outletName} on each app, quantity {quantity}</caption>
          <thead>
            <tr>
              <td className="w-[190px]" />
              {options.map((o) => (
                <th key={o.id} scope="col" className={`rounded-t-[24px] text-left align-top font-normal ${cell(o, 'pb-3 pt-5')}`}>
                  <AppName id={o.platformId} className="text-lg" />
                  <span className="mt-0.5 flex min-h-[22px] items-center gap-1 text-sm font-medium text-[#287A4D] dark:text-sage">{o.id === low && <><Check className="h-4 w-4" aria-hidden /> Lowest total</>}{!o.available && <span className="text-red-700 dark:text-red-300">{o.unavailableReason || 'Unavailable'}</span>}</span>
                  {!sameDish && <span className="mt-1 block text-sm text-ms-slate">{o.dishName}</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.label}>
                <th scope="row" className="px-5 py-2 text-left align-top font-normal text-ms-slate">{l.label}</th>
                {options.map((o) => <td key={o.id} className={`align-top tabular-nums ${cell(o, 'py-2')}`}>{money(l.get(o.bill), l.neg)}{l.neg && o.bill.couponCode && <span className="block break-all text-[13px] text-ms-slate">{o.bill.couponCode}</span>}</td>)}
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-5 pb-1 pt-4 text-left align-bottom font-semibold">To pay</th>
              {options.map((o) => <td key={o.id} className={`align-bottom ${cell(o, 'pb-1 pt-4')}`}><span className={`font-bold tabular-nums ${o.id === low ? 'text-3xl' : 'text-2xl'}`}>{inr(o.finalPaise)}</span>{!o.complete && <span className="block text-[13px] text-amber-800 dark:text-amber-300">estimate</span>}</td>)}
            </tr>
            <tr>
              <th scope="row" className="px-5 py-2 text-left font-normal text-ms-slate">Rating and time</th>
              {options.map((o) => <td key={o.id} className={cell(o, 'py-2')}><Meta o={o} /></td>)}
            </tr>
            <tr>
              <td />
              {options.map((o) => (
                <td key={o.id} className={`rounded-b-[24px] align-top ${cell(o, 'pb-5 pt-2')}`}>
                  <button type="button" className={`${o.id === low ? 'btn-primary' : 'btn-outline'} min-h-[44px] w-full px-3`} onClick={() => setDetail(o.id)}>Coupons and more<span className="sr-only"> for {platformName(o.platformId)}</span></button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {/* Phones and tablets: one card per app */}
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] items-start gap-3 sm:grid-cols-2 lg:hidden">
        {options.map((o) => <OptionCard key={o.id} o={o} low={o.id === low} showDish={!sameDish} onMore={() => setDetail(o.id)} startOpen={o.id === low} />)}
      </div>
      <OptionDetail o={options.find((o) => o.id === detail)} quantity={quantity} weights={weights} onClose={() => setDetail(null)} />
    </section>
  );
}

const Meta = ({ o }) => (
  <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ms-slate"><Stars value={o.rating} /> <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> about {o.etaMinutes} min</span></span>
);

function OptionCard({ o, outlet, low, showDish, quantity, weights, defaultOpen = false, onMore, startOpen = false }) {
  const [bill, setBill] = useState(startOpen);
  const [detail, setDetail] = useState(defaultOpen);
  return (
    <div className={`flex flex-col rounded-[28px] p-5 ${low ? 'bg-ms-card shadow-card ring-2 ring-leaf/40' : 'bg-ms-paper'} ${o.available ? '' : 'opacity-70'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {outlet && <Link to={`/restaurant/${outlet.restaurantId}`} className="block font-display text-xl leading-tight text-ms-ink hover:underline">{outlet.outletName}</Link>}
          <AppName id={o.platformId} className={outlet ? 'mt-1 text-[15px]' : 'text-lg'} />
          {outlet && <span className="text-sm text-ms-slate">, {outlet.distanceKm} km</span>}
          {low && <p className="flex items-center gap-1 text-sm font-medium text-[#287A4D] dark:text-sage"><Check className="h-4 w-4" aria-hidden /> Lowest total</p>}
          {showDish && <p className="text-sm text-ms-slate">{o.dishName}</p>}
          {!o.available && <p className="text-sm text-red-700 dark:text-red-300">{o.unavailableReason || 'Unavailable'}</p>}
        </div>
        <p className="shrink-0 text-right"><span className="block text-2xl font-bold tabular-nums text-ms-ink">{inr(o.finalPaise)}</span><span className="text-[13px] text-ms-slate">{o.complete ? 'to pay' : 'estimate'}</span></p>
      </div>
      <div className="mt-2"><Meta o={o} /></div>
      <button type="button" onClick={() => setBill((x) => !x)} aria-expanded={bill} className="mt-1 flex min-h-[44px] items-center gap-1.5 self-start text-[15px] font-medium text-ms-ink">{bill ? 'Hide the bill' : 'See the bill'} <ChevronDown className={`h-4 w-4 transition-transform ${bill ? 'rotate-180' : ''}`} aria-hidden /></button>
      {bill && <div className="pb-4 text-ms-ink"><BillBreakdown bill={o.bill} /></div>}
      <button type="button" className={`${low ? 'btn-primary' : 'btn-outline'} mt-auto min-h-[46px] w-full`} onClick={onMore || (() => setDetail(true))}>Coupons and more</button>
      {!onMore && <OptionDetail o={detail ? o : null} quantity={quantity} weights={weights} onClose={() => setDetail(false)} />}
    </div>
  );
}

function OptionDetail({ o, quantity, weights, onClose }) {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  useEffect(() => setAdded(false), [o?.id]);
  if (!o) return null;
  const n = worthIt(o);
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  const addToCart = () => {
    add({ dishId: o.dishId, restaurantId: o.restaurantId, dishName: o.dishName, outletName: o.outletName });
    setAdded(true);
  };
  return (
    <Modal open onClose={onClose} title={`${platformName(o.platformId)}, ${inr(o.finalPaise)}`} wide>
      <p className="-mt-2 text-ms-slate">{o.dishName}{quantity > 1 ? `, quantity ${quantity}` : ''} from {o.outletName}</p>
      <div className="mt-5 grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-7 md:grid-cols-2">
        <div className="text-ms-ink">
          <h3 className="mb-2 font-semibold">The bill</h3>
          <BillBreakdown bill={o.bill} />
          {o.bestCashback && <p className="mt-2 text-sm text-[#287A4D] dark:text-sage">Or use {o.bestCashback.code} for {inr(o.bestCashback.cashbackPaise)} cashback after the order. It is not taken off what you pay now.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-ms-slate">
            <DataBadge type={o.dataType} /> <span>collected {timeAgo(o.collectedAt)}</span>
            <span className="w-full">{(o.match?.explanation || `${o.matchType} match`).replace(/\.$/, '')}. {o.serviceability.status === 'estimated' ? 'Delivery to you is an estimate.' : `Delivery: ${o.serviceability.status.replace('_', ' ')}.`}</span>
          </div>
          {o.scores && (
            <div className="mt-5 rounded-3xl bg-ms-paper p-4 text-sm">
              <p className="font-semibold">Worth It {n} of 100, {worthTier(n).toLowerCase()}</p>
              <ul className="mt-1.5 space-y-1">
                {[['Price', 'price', 'price'], ['Rating', 'rating', 'rating'], ['Delivery time', 'delivery', 'eta']].map(([label, k, miss]) => (
                  <li key={k} className="flex justify-between gap-3">
                    <span>{label}{o.missingMetrics?.includes(miss) ? ' (not available)' : ''}</span>
                    <span className="tabular-nums">{(o.scores[k] * w[k] * 100).toFixed(1)} of {Math.round(w[k] * 100)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-[13px] text-ms-slate">Scored against the other options here.{o.complete ? '' : ' Some fees on this bill are unknown.'}</p>
            </div>
          )}
        </div>
        <div>
          <h3 className="mb-2 font-semibold text-ms-ink">Coupons and payment offers</h3>
          <CouponPanel coupons={o.coupons} best={o.bestCoupon} />
        </div>
      </div>
      {o.platformId === 'direct' && <p className="mt-6 rounded-3xl bg-amber-50 px-5 py-3 text-sm text-amber-900">This restaurant isn’t on any delivery app. Order by phone, WhatsApp or walk-in; it delivers itself within about 3 km.</p>}
      {o.dataType === 'simulated' && <p className="mt-6 rounded-3xl bg-ms-paper px-5 py-3 text-sm text-ms-ink">{o.platformId === 'direct' ? 'This is a simulated listing. The restaurant’s real price will differ.' : 'This is a simulated listing. The app’s own site shows the real price, which will differ.'}</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        {o.orderUrl && <a className="btn-primary min-h-[46px]" href={o.orderUrl} target="_blank" rel="noopener noreferrer nofollow">Open {platformName(o.platformId)} <ExternalLink className="h-4 w-4" aria-hidden /></a>}
        <button type="button" className="btn-outline min-h-[46px]" onClick={addToCart}>{added ? <Check className="h-4 w-4" aria-hidden /> : <ShoppingBasket className="h-4 w-4" aria-hidden />} <span aria-live="polite">{added ? 'Added to smart cart' : 'Add to smart cart'}</span></button>
        <Link to={`/history/${o.listingId}`} className="btn-outline min-h-[46px]"><History className="h-4 w-4" aria-hidden /> Price history</Link>
        <AlertButton listingId={o.listingId} label={`${o.dishName} · ${platformName(o.platformId)} · ${o.outletName}`} currentPaise={o.unitPricePaise} />
      </div>
    </Modal>
  );
}

function Alternatives({ alts, reference, cheapestPaise }) {
  const ref = useRef();
  // Home "AI Meal Match" links here with #alternatives.
  useEffect(() => {
    if (window.location.hash === '#alternatives') ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, []);
  if (!alts?.length)
    return (
      <section id="alternatives" ref={ref} className="scroll-mt-20">
        <p className="muted text-sm">No similar dishes found nearby to suggest as alternatives.</p>
      </section>
    );
  return (
    <section id="alternatives" ref={ref} className="scroll-mt-20">
      <h2 className="text-3xl leading-tight text-ms-ink sm:text-5xl">Instead of {reference.name}</h2>
      <p className="mt-2 text-ms-slate">Similar dishes near you, matched by category, cuisine and ingredients. Prices are full totals.</p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {alts.map((a) => (
          <Link key={a.dishId} to={`/compare/${a.dishId}?restaurantId=${a.cheapest.restaurantId}`} className="group flex items-center gap-4 rounded-[28px] bg-ms-paper p-4 transition-colors hover:bg-sage dark:hover:bg-white/10">
            <FoodArt name={a.category || reference.category} dish={a.name} diet={a.foodType} sizes="112px" className="ms-cut-sm h-24 w-24 shrink-0 transition-transform duration-500 group-hover:rotate-6 sm:h-28 sm:w-28" />
            <span className="min-w-0 flex-1">
              <span className="block font-display text-xl leading-tight text-ms-ink">{a.name}</span>
              <span className="mt-1.5 flex items-center gap-2 text-xl font-bold tabular-nums text-ms-ink">{inr(a.cheapest.finalPaise)} <DietDot type={a.foodType} /></span>
              {cheapestPaise != null && a.cheapest.finalPaise < cheapestPaise && <span className="block text-sm font-medium text-[#287A4D] dark:text-sage">{inr(cheapestPaise - a.cheapest.finalPaise)} less</span>}
              <span className="mt-0.5 block text-sm leading-snug text-ms-slate">{platformName(a.cheapest.platformId)}, {a.cheapest.outletName}</span>
            </span>
            <ArrowRight className="h-5 w-5 shrink-0 text-ms-ink transition-transform group-hover:translate-x-1" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  );
}
