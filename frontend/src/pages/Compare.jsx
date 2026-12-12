import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronUp, ExternalLink, Share2, FileDown, ShoppingBasket, History, Sparkles, MapPin } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { Spinner, ErrorState, EmptyState, PlatformBadge, Stars, DietDot, RankBadge, DataBadge, Notice } from '../components/ui.jsx';
import BillBreakdown from '../components/BillBreakdown.jsx';
import CouponPanel from '../components/CouponPanel.jsx';
import { FavoriteButton, AlertButton } from '../components/ActionButtons.jsx';
import { AdapterStatus } from './SearchResults.jsx';
import { inr, platformName, timeAgo } from '../utils/format.js';

// "Worth It" score (0–100) = the ranking engine's own score × 100 (backend/src/algorithms/ranking.js):
//   score = w.price × priceScore + w.rating × ratingScore + w.delivery × deliveryScore
// with default weights 0.50 / 0.25 / 0.25 (or the user's personalised weights). Each sub-score is
// min-max normalised across the options in THIS comparison (cheapest / fastest = 1, priciest / slowest = 0,
// best rating = 1). A missing rating or ETA scores 0 for that part. It is relative, not an absolute rating.
const worthIt = (o) => Math.round((o.score ?? 0) * 100);
const worthTier = (n) => (n >= 75 ? ['Great value', 'border-save text-save-700 bg-save-50 dark:bg-transparent'] : n >= 50 ? ['Good value', 'border-amber-300 text-amber-800 bg-amber-50 dark:bg-transparent dark:text-amber-300'] : ['Pricier pick', 'border-gray-300 text-gray-600 dark:text-gray-300']);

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

  return (
    <div className="container-page space-y-6 py-6">
      {loading && !data ? (
        <Spinner label="Calculating final bills across platforms…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data ? (
        <>
          <Header data={data} />
          <Controls {...{ quantity, setQuantity, mode, setMode, weights, setWeights, firstOrder, setFirstOrder, paymentMethod, setPaymentMethod }} />
          <AdapterStatus status={data.adapterStatus} />
          {loading && <p className="muted text-sm">Updating…</p>}
          {!data.ranked.length ? (
            <EmptyState title="No listings of this dish near you">Try a larger area, another location, or one of the alternatives below.</EmptyState>
          ) : (
            <>
              <Summary data={data} />
              <section className="space-y-4" aria-label="Comparison by outlet">
                {data.outlets.map((g) => (
                  <OutletGroup key={g.restaurantId} g={g} highlight={g.restaurantId === data.restaurantId} quantity={quantity} weights={data.weights} openId={xray ? data.ranked[0]?.id : null} />
                ))}
              </section>
            </>
          )}
          {data.excluded?.length > 0 && (
            <details className="card p-4 text-sm">
              <summary className="cursor-pointer font-semibold">{data.excluded.length} listing(s) excluded from ranking</summary>
              <ul className="muted mt-2 list-disc pl-5">
                {data.excluded.map((o) => (
                  <li key={o.id}>{platformName(o.platformId)} · {o.outletName}: {o.excludedReason}{o.match?.explanation ? ` (${o.match.explanation})` : ''}</li>
                ))}
              </ul>
            </details>
          )}
          <WorthItNote weights={data.weights} />
          <Alternatives alts={data.alternatives} reference={data.reference} cheapestPaise={data.summary.cheapest?.finalPaise} />
          <p className="muted text-xs">{data.disclaimer} Generated {new Date(data.generatedAt).toLocaleString('en-IN')} · {data.tookMs} ms.</p>
        </>
      ) : null}
    </div>
  );
}

function Header({ data }) {
  const r = data.reference;
  const share = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: `MealScout: ${r.name}`, url });
      else await navigator.clipboard.writeText(url);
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
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end">
      <div className="flex-1">
        <p className="muted text-sm capitalize">{r.category} · {r.cuisine} · {r.portionSize}{r.isCombo ? ' · combo' : ''}</p>
        <h1 className="h1 flex items-center gap-2">
          <DietDot type={r.foodType} /> {r.name}
        </h1>
        <p className="muted text-sm">Delivering to {data.location.label} · within {data.radiusKm} km · {data.summary.optionCount} options on {data.summary.platformsCovered.length} platform(s)</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <FavoriteButton type="dish" refId={r.dishId} label={r.name} />
        <button className="btn-outline" onClick={share}><Share2 className="h-4 w-4" /> Share</button>
        <button className="btn-outline" onClick={pdf}><FileDown className="h-4 w-4" /> PDF</button>
      </div>
    </div>
  );
}

function Controls({ quantity, setQuantity, mode, setMode, weights, setWeights, firstOrder, setFirstOrder, paymentMethod, setPaymentMethod }) {
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  return (
    <div className="card flex flex-wrap items-end gap-4 p-4 text-sm">
      <label>
        <span className="label">Quantity</span>
        <select className="input w-24" value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}>
          {[1, 2, 3, 4, 5, 6].map((n) => <option key={n}>{n}</option>)}
        </select>
      </label>
      <div>
        <span className="label">Rank by</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Ranking mode">
          {MODES.map(([v, l]) => (
            <button key={v} role="radio" aria-checked={mode === v} className={`chip ${mode === v ? 'border-brand bg-brand text-white' : 'border-gray-300'}`} onClick={() => setMode(v)}>
              {l}
            </button>
          ))}
        </div>
      </div>
      <details className="min-w-[220px]">
        <summary className="cursor-pointer font-medium">Personalise weights</summary>
        <div className="mt-2 space-y-1">
          {['price', 'rating', 'delivery'].map((k) => (
            <label key={k} className="flex items-center gap-2 capitalize">
              <span className="w-16">{k}</span>
              <input type="range" min="0" max="1" step="0.05" value={w[k]} onChange={(e) => setWeights({ ...w, [k]: Number(e.target.value) })} />
              <span className="w-10 text-right">{Math.round(w[k] * 100)}%</span>
            </label>
          ))}
          {weights && <button className="text-xs text-brand-700 underline" onClick={() => setWeights(null)}>Reset to 50/25/25</button>}
        </div>
      </details>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={firstOrder} onChange={(e) => setFirstOrder(e.target.checked)} /> New user on these apps
      </label>
      <label>
        <span className="label">Payment</span>
        <select className="input w-40" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
          <option value="">Any</option>
          <option value="upi">UPI</option>
          <option value="card">Card</option>
          <option value="hdfc_card">HDFC card</option>
          <option value="wallet">Wallet</option>
        </select>
      </label>
    </div>
  );
}

function Summary({ data }) {
  const s = data.summary;
  const tile = (label, o, cls) =>
    o && (
      <div className={`rounded-2xl border p-4 ${cls}`}>
        <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
        <p className="mt-1 text-2xl font-black">{inr(o.finalPaise)}</p>
        <p className="text-sm">{platformName(o.platformId)} · {o.outletName}</p>
        <p className="text-xs opacity-80">{o.rating ?? '–'}★ · ~{o.etaMinutes} min{o.coupon ? ` · ${o.coupon}` : ''}</p>
      </div>
    );
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tile('Best overall', s.bestOverall, 'border-brand bg-brand-50 dark:bg-gray-900')}
        {tile('Cheapest (complete bill)', s.cheapest, 'border-save bg-save-50 dark:bg-gray-900')}
        {tile('Fastest', s.fastest, 'border-sky-300 bg-sky-50 dark:bg-gray-900')}
        {tile('Highest rated', s.highestRated, 'border-amber-300 bg-amber-50 dark:bg-gray-900')}
      </div>
      <div className="card flex items-start gap-3 p-4">
        <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-brand" />
        <div>
          <p className="text-sm">{data.explanation.text}</p>
          <p className="muted mt-1 text-xs">Explanation source: {data.explanation.source}. Prices are calculated by MealScout’s bill engine, not by AI.</p>
        </div>
        {s.maxSavingsPaise > 0 && <p className="ml-auto shrink-0 rounded-xl bg-save px-3 py-2 text-sm font-bold text-white">Save up to {inr(s.maxSavingsPaise)}</p>}
      </div>
    </div>
  );
}

function WorthItNote({ weights }) {
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  const pct = (x) => `${Math.round(x * 100)}%`;
  return (
    <details className="card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">How the Worth It score works</summary>
      <p className="muted mt-2">
        Worth It (0–100) = {pct(w.price)} price + {pct(w.rating)} rating + {pct(w.delivery)} delivery time, each scored relative to the other options in this comparison
        (cheapest final bill, best rating and fastest ETA score highest). A missing rating or ETA counts as 0 for that part. It uses the same engine as “Best overall” and
        changes with your personalised weights. Ratings and ETAs here are simulated demo data, so treat the score as illustrative.
      </p>
    </details>
  );
}

function OutletGroup({ g, highlight, quantity, weights, openId }) {
  return (
    <div className={`card overflow-hidden ${highlight ? 'ring-2 ring-brand' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-3 dark:border-gray-800">
        <Link to={`/restaurant/${g.restaurantId}`} className="font-semibold hover:text-brand-700">{g.outletName}</Link>
        <span className="muted text-sm">{g.distanceKm} km</span>
        {highlight && <span className="chip border-brand text-brand-700">Selected outlet</span>}
        {g.options.length > 1 && g.maxDifferencePaise > 0 && <span className="ml-auto text-sm font-semibold text-save">Same kitchen, {inr(g.maxDifferencePaise)} cheaper on {platformName(g.cheapestPlatform)}</span>}
      </div>
      <ul className="divide-y divide-gray-100 dark:divide-gray-800">
        {g.options.map((o) => <OptionRow key={o.id} o={o} quantity={quantity} weights={weights} defaultOpen={o.id === openId} />)}
      </ul>
    </div>
  );
}

function OptionRow({ o, quantity, weights, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const { add } = useCart();
  const ref = useRef();
  useEffect(() => {
    if (defaultOpen) ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [defaultOpen]);
  const n = worthIt(o);
  const [tier, tierCls] = worthTier(n);
  const w = weights || { price: 0.5, rating: 0.25, delivery: 0.25 };
  return (
    <li ref={ref} className={`scroll-mt-20 ${o.available ? '' : 'opacity-60'}`}>
      <div className="flex flex-wrap items-center gap-3 px-4 py-3">
        <PlatformBadge id={o.platformId} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium" title={o.dishName}>{o.dishName}</p>
          <p className="muted text-xs">
            {inr(o.unitPricePaise)} item · <Stars value={o.rating} reviews={o.totalReviews} /> · ~{o.etaMinutes} min (est.) · {o.serviceability.status === 'estimated' ? 'serviceability estimated' : o.serviceability.status.replace('_', ' ')}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            {o.badges.map((b) => <RankBadge key={b} badge={b} />)}
            {o.scores && (
              <span className={`chip font-semibold ${tierCls}`} title="Worth It score: price, rating and delivery time relative to the other options here. Expand for details.">
                Worth It {n} · {tier}
              </span>
            )}
            <span className="chip border-gray-200 text-gray-600" title={o.match?.explanation}>{o.matchType} match</span>
            {!o.available && <span className="chip border-red-200 text-red-700">{o.unavailableReason}</span>}
          </div>
        </div>
        <div className="text-right">
          <p className="text-xl font-extrabold">{inr(o.finalPaise)}</p>
          <p className="muted text-xs">{o.complete ? 'final payable' : 'estimated'}{o.bestCoupon ? ` · ${o.bestCoupon.code}` : ''}</p>
          {o.bestCashback && (
            <p className="text-xs text-save" title="Cashback is credited by the platform after the order. It is not deducted from the amount you pay.">
              or {inr(o.bestCashback.cashbackPaise)} cashback later ({o.bestCashback.code})
            </p>
          )}
        </div>
        <button className="btn-ghost p-2" onClick={() => setOpen((x) => !x)} aria-expanded={open} aria-label="Show bill breakdown and coupons">
          {open ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="grid gap-6 bg-gray-50 px-4 py-4 dark:bg-gray-950 md:grid-cols-2">
          <div>
            <p className="mb-2 text-sm font-semibold">Bill breakdown {quantity > 1 && `(qty ${quantity})`}</p>
            <BillBreakdown bill={o.bill} />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
              <DataBadge type={o.dataType} />
              <span className="muted">collected {timeAgo(o.collectedAt)}</span>
            </div>
            {o.scores && (
              <div className="mt-3 rounded-xl border border-gray-200 p-3 text-xs dark:border-gray-800">
                <p className="font-semibold">Worth It {n}/100 · {tier}</p>
                <ul className="mt-1 space-y-0.5">
                  {[['Price', 'price', 'price'], ['Rating', 'rating', 'rating'], ['Delivery time', 'delivery', 'eta']].map(([label, k, miss]) => (
                    <li key={k} className="flex justify-between gap-3">
                      <span>{label} ({Math.round(w[k] * 100)}% weight){o.missingMetrics?.includes(miss) ? ' · not available' : ''}</span>
                      <span className="font-medium">{(o.scores[k] * w[k] * 100).toFixed(1)} / {Math.round(w[k] * 100)}</span>
                    </li>
                  ))}
                </ul>
                <p className="muted mt-1">Parts add up to the total (rounded). Relative to the other options in this comparison.{o.complete ? '' : ' Bill is an estimate (some fees unknown).'}</p>
              </div>
            )}
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Find Best Coupon</p>
            <CouponPanel coupons={o.coupons} best={o.bestCoupon} />
          </div>
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <Link to={`/history/${o.listingId}`} className="btn-outline"><History className="h-4 w-4" /> Price history</Link>
            <AlertButton listingId={o.listingId} label={`${o.dishName} · ${platformName(o.platformId)} · ${o.outletName}`} currentPaise={o.unitPricePaise} />
            <button className="btn-outline" onClick={() => add({ dishId: o.dishId, restaurantId: o.restaurantId, dishName: o.dishName, outletName: o.outletName })}><ShoppingBasket className="h-4 w-4" /> Add to smart cart</button>
            {o.orderUrl && (
              <a className="btn-primary" href={o.orderUrl} target="_blank" rel="noopener noreferrer nofollow">
                Open {platformName(o.platformId)} <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </div>
          {o.dataType === 'simulated' && <div className="md:col-span-2"><Notice tone="warn">Simulated listing. The official link opens the platform’s site, where real prices may differ.</Notice></div>}
        </div>
      )}
    </li>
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
    <section id="alternatives" ref={ref} className="scroll-mt-20 space-y-3">
      <h2 className="h2">Smart alternatives to {reference.name}</h2>
      <p className="muted text-xs">Similar dishes near you, matched by category, cuisine and ingredients. Prices are full final bills.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {alts.map((a) => (
          <Link key={a.dishId} to={`/compare/${a.dishId}?restaurantId=${a.cheapest.restaurantId}`} className="card p-4 hover:ring-2 hover:ring-brand/40">
            <div className="flex items-center gap-2">
              <DietDot type={a.foodType} />
              <p className="font-semibold">{a.name}</p>
            </div>
            <p className="muted text-xs">{a.why} · similarity {Math.round(a.similarity * 100)}%</p>
            <p className="mt-2 text-lg font-extrabold">{inr(a.cheapest.finalPaise)}</p>
            {cheapestPaise != null && a.cheapest.finalPaise < cheapestPaise && (
              <p className="text-xs font-semibold text-save-700">{inr(cheapestPaise - a.cheapest.finalPaise)} less than the cheapest {reference.name} here</p>
            )}
            <p className="muted text-xs">{platformName(a.cheapest.platformId)} · {a.cheapest.outletName} · {a.cheapest.rating ?? '–'}★ · ~{a.cheapest.etaMinutes} min</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
