import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Compass, Tag, ChefHat, ChevronRight, ArrowUpDown } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { Spinner, ErrorState, EmptyState } from '../components/ui.jsx';
import { AdapterStatus } from './SearchResults.jsx';
import CoverageNotice from '../components/CoverageNotice.jsx';
import ExploreDealCard from '../components/explore/ExploreDealCard.jsx';
import CookExplore from '../components/cook/CookExplore.jsx';
import FoodArt from '../components/home/FoodArt.jsx';

const BUDGETS = [100, 200, 300];
const CATS = ['biryani', 'pizza', 'burgers', 'chinese', 'thali', 'south indian', 'rolls', 'desserts'];
// Same ids as the backend mood engine (backend/src/algorithms/moods.js).
const MOODS = [['hungry', '😋', 'Hungry'], ['healthy', '💪', 'Healthy'], ['spicy', '🌶️', 'Spicy'], ['sweet', '🍫', 'Sweet'], ['quick', '⚡', 'Quick bite']];
const MOOD_IDS = MOODS.map(([id]) => id);
const SORTS = [['price', 'Lowest final price'], ['fastest', 'Fastest delivery'], ['rating', 'Highest rated'], ['value', 'Best value (rating per ₹)'], ['savings', 'Biggest app price gap']];
const SORT_IDS = SORTS.map(([id]) => id);

const TABS = [
  ['discover', 'Discover', Compass],
  ['deals', 'Best Deals', Tag],
  ['cook', 'Cook Yourself', ChefHat],
];
const TAB_IDS = TABS.map(([id]) => id);
const TAB_KEY = 'ms_explore_tab';

// Initial filters from the URL (?budget=250&mood=sweet&category=pizza), e.g. from the Home budget finder.
function filtersFromUrl(sp) {
  const f = {};
  const b = Number(sp.get('budget'));
  f.budget = Number.isInteger(b) && b >= 20 && b <= 5000 ? b : 200;
  if (MOOD_IDS.includes(sp.get('mood'))) f.mood = sp.get('mood');
  const c = (sp.get('category') || '').toLowerCase().slice(0, 40);
  if (c) f.category = c;
  if (SORT_IDS.includes(sp.get('sort'))) f.sort = sp.get('sort');
  return f;
}

function initialTab(sp) {
  const t = sp.get('tab');
  if (TAB_IDS.includes(t)) return t;
  // Links that carry deal filters (Home budget finder, category links) land on Best Deals.
  if (sp.get('budget') || sp.get('mood') || sp.get('category')) return 'deals';
  try {
    const s = sessionStorage.getItem(TAB_KEY);
    if (TAB_IDS.includes(s)) return s;
  } catch {
    /* ignore */
  }
  return 'discover';
}

function ExploreTabs({ tab, onChange }) {
  const i = TAB_IDS.indexOf(tab);
  const refs = useRef([]);
  const onKey = (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + TABS.length) % TABS.length;
    onChange(TAB_IDS[n]);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label="Explore" onKeyDown={onKey} className="relative grid grid-cols-3 rounded-2xl border border-ms-border bg-ms-card p-1 shadow-[0_4px_14px_-10px_rgba(24,63,50,.5)]">
      <span aria-hidden className="ms-tab-ind pointer-events-none absolute bottom-1 left-1 top-1 rounded-xl bg-[#183F32] dark:bg-[#D9F99D]" style={{ width: 'calc((100% - 0.5rem) / 3)', transform: `translateX(${i * 100}%)` }} />
      {TABS.map(([id, label, Icon], k) => {
        const on = tab === id;
        return (
          <button
            key={id}
            ref={(el) => (refs.current[k] = el)}
            role="tab"
            id={`ex-tab-${id}`}
            aria-selected={on}
            aria-controls={`ex-panel-${id}`}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(id)}
            className={`relative z-[1] flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-1 text-[12.5px] font-bold transition-colors duration-300 sm:text-sm ${on ? 'text-white dark:text-[#183F32]' : 'text-ms-slate hover:text-ms-ink'}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden /> <span className="truncate">{label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Deals() {
  const [sp, setSp] = useSearchParams();
  const [tab, setTabState] = useState(() => initialTab(sp));
  const setTab = (t) => {
    setTabState(t);
    try {
      sessionStorage.setItem(TAB_KEY, t);
    } catch {
      /* ignore */
    }
    const next = new URLSearchParams(sp);
    next.set('tab', t);
    setSp(next, { replace: true });
  };
  return (
    <div className="container-page max-w-3xl space-y-4 py-4 sm:space-y-6 sm:py-6 lg:max-w-6xl">
      <ExploreTabs tab={tab} onChange={setTab} />
      <div role="tabpanel" id={`ex-panel-${tab}`} aria-labelledby={`ex-tab-${tab}`} key={tab} className="ms-page-in">
        {tab === 'cook' ? <CookExplore /> : tab === 'discover' ? <Discover onOpenDeals={(patch) => (setSp(new URLSearchParams({ tab: 'deals', ...patch }), { replace: true }), setTabState('deals'))} /> : <BestDeals sp={sp} />}
      </div>
    </div>
  );
}

function NeedLocation() {
  const { setPickerOpen } = useLocationCtx();
  return (
    <EmptyState title="Set your location to see nearby deals" icon={MapPin}>
      <button className="btn-primary mt-2" onClick={() => setPickerOpen(true)}>Set location</button>
    </EmptyState>
  );
}

/* ---------------- Discover ---------------- */
const ZONES = [50, 100, 200, 500];
const COLLECTIONS = [
  ['fastest', 'Fastest near you', 'Shortest estimated delivery time'],
  ['rating', 'Top rated', 'Highest rated dishes nearby'],
  ['savings', 'Biggest app price gaps', 'Same dish, same restaurant: most saved vs the dearest app'],
];

function Row({ params, empty, showSpread }) {
  const { location } = useLocationCtx();
  const p = useMemo(() => ({ ...locParams(location), limit: 10, ...params }), [location, params]);
  const { data, loading, error, reload } = useApi(() => api.get('/deals', { params: p }).then((r) => r.data), [JSON.stringify(p)]);
  if (loading)
    return (
      <div className="-mx-4 flex gap-3 overflow-hidden px-4 sm:mx-0 sm:px-0" aria-hidden>
        {[0, 1, 2].map((i) => <div key={i} className="ms-skel h-[250px] w-[168px] shrink-0 rounded-[18px]" />)}
      </div>
    );
  if (error) return <ErrorState message={error} onRetry={reload} />;
  const deals = showSpread ? data.deals.filter((d) => d.savingsVsDearestPaise > 0) : data.deals;
  if (!deals.length) return <p className="rounded-2xl border border-dashed border-ms-border p-4 text-center text-xs text-ms-slate">{empty}</p>;
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max gap-3">
        {deals.map((d) => (
          <li key={d.listingId} className="w-[168px] sm:w-[200px]"><ExploreDealCard d={d} showSpread={showSpread} /></li>
        ))}
      </ul>
    </div>
  );
}

function Discover({ onOpenDeals }) {
  const { location } = useLocationCtx();
  const [zone, setZone] = useState(100);
  const zoneParams = useMemo(() => ({ budget: zone, sort: 'value' }), [zone]);
  const colParams = useMemo(() => Object.fromEntries(COLLECTIONS.map(([s]) => [s, { sort: s }])), []);
  if (!location) return <NeedLocation />;
  return (
    <div className="space-y-6">
      <section aria-labelledby="zone-h" className="rounded-[22px] bg-gradient-to-br from-[#FFF4EC] to-[#FFFAF4] p-4 dark:from-[#22180F] dark:to-[#16231D] sm:p-5">
        <h2 id="zone-h" className="text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">Budget zones</h2>
        <p className="text-xs text-ms-slate">Full payable price near {location.label}, after fees, taxes and the best eligible coupon.</p>
        <div className="mt-3 grid grid-cols-4 gap-2" role="radiogroup" aria-label="Budget zone">
          {ZONES.map((z) => {
            const on = zone === z;
            return (
              <button key={z} type="button" role="radio" aria-checked={on} onClick={() => setZone(z)} className={`ms-tap flex min-h-[56px] flex-col items-center justify-center rounded-2xl border text-center ${on ? 'border-[#183F32] bg-[#183F32] text-white dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#183F32]' : 'border-ms-border bg-ms-card text-ms-ink'}`}>
                <span className="text-[10px] font-semibold opacity-75">Under</span>
                <span className="text-[15px] font-extrabold leading-tight">₹{z}</span>
              </button>
            );
          })}
        </div>
        <div className="mt-3">
          <Row params={zoneParams} empty={`No dish nearby has a final bill under ₹${zone} right now.`} />
        </div>
      </section>

      <section aria-labelledby="cat-h">
        <h2 id="cat-h" className="mb-2.5 text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">Browse by craving</h2>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
          {CATS.map((c) => (
            <button key={c} type="button" onClick={() => onOpenDeals({ category: c })} className="ms-tap flex flex-col items-center gap-1 rounded-2xl border border-ms-border bg-ms-card p-2 text-[11px] font-semibold capitalize text-ms-ink">
              <FoodArt name={c} className="h-10 w-10" />
              <span className="w-full truncate text-center">{c}</span>
            </button>
          ))}
        </div>
      </section>

      {COLLECTIONS.map(([s, title, sub]) => (
        <section key={s} aria-labelledby={`col-${s}`}>
          <div className="mb-2.5 flex items-end justify-between gap-2">
            <div>
              <h2 id={`col-${s}`} className="text-[17px] font-extrabold tracking-tight text-ms-ink sm:text-xl">{title}</h2>
              <p className="text-xs text-ms-slate">{sub}</p>
            </div>
            <button type="button" onClick={() => onOpenDeals({ sort: s })} className="flex min-h-[36px] shrink-0 items-center text-xs font-bold text-[#2D6A4F] dark:text-[#D9F99D]">See all <ChevronRight className="h-4 w-4" aria-hidden /></button>
          </div>
          <Row params={colParams[s]} showSpread={s === 'savings'} empty="Nothing to show here right now." />
        </section>
      ))}
      <p className="text-[11px] text-ms-slate">Price gaps are shown only when at least two apps price the same dish at the same restaurant. Demo data is simulated; see each comparison for sources.</p>
    </div>
  );
}

/* ---------------- Best Deals (the original Nearby deals screen, plus sorting) ---------------- */
function BestDeals({ sp }) {
  const { location } = useLocationCtx();
  const [f, setF] = useState(() => filtersFromUrl(sp));
  const budgets = BUDGETS.includes(f.budget) || !f.budget ? BUDGETS : [...BUDGETS, f.budget].sort((a, b) => a - b);
  const params = useMemo(() => ({ ...locParams(location), ...Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== false && v !== '')) }), [f, location]);
  const { data, loading, error, reload } = useApi(() => api.get('/deals', { params }).then((r) => r.data), [JSON.stringify(params)], { enabled: Boolean(location) });
  const toggle = (k, v = true) => setF((s) => ({ ...s, [k]: s[k] === v ? undefined : v }));
  const chip = (active) => `ms-chip chip min-h-[36px] ${active ? 'border-[#183F32] bg-[#183F32] text-white dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#183F32]' : 'border-ms-chip-border bg-ms-chip text-ms-ink'}`;
  if (!location) return <NeedLocation />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-ms-ink sm:text-2xl">Nearby deals</h1>
          <p className="text-xs text-ms-slate sm:text-sm">Cheapest final bills near {location.label}, after the best eligible coupon. Source and eligibility shown on each comparison.</p>
        </div>
        <label className="flex items-center gap-1.5 text-xs font-semibold text-ms-slate">
          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden /> <span className="sr-only sm:not-sr-only">Sort</span>
          <select value={f.sort || 'price'} onChange={(e) => setF((s) => ({ ...s, sort: e.target.value === 'price' ? undefined : e.target.value }))} className="h-10 rounded-xl border border-ms-border bg-ms-card px-2 text-xs font-semibold text-ms-ink" aria-label="Sort deals">
            {SORTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        {budgets.map((b) => <button key={b} className={chip(f.budget === b)} onClick={() => toggle('budget', b)}>Under ₹{b}</button>)}
        <button className={chip(f.mealForTwo)} onClick={() => toggle('mealForTwo')}>Meal for two</button>
        <button className={chip(f.diet === 'veg')} onClick={() => toggle('diet', 'veg')}>Veg only</button>
        <button className={chip(f.freeDelivery)} onClick={() => toggle('freeDelivery')}>Free delivery</button>
        <button className={chip(f.fast)} onClick={() => toggle('fast')}>≤ 30 min</button>
        <button className={chip(f.highRated)} onClick={() => toggle('highRated')}>4.2★ +</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {(f.category && !CATS.includes(f.category) ? [...CATS, f.category] : CATS).map((c) => <button key={c} className={`${chip(f.category === c)} capitalize`} onClick={() => toggle('category', c)}>{c}</button>)}
      </div>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Food mood">
        <span className="text-xs font-semibold text-ms-slate">Mood:</span>
        {MOODS.map(([id, emoji, label]) => (
          <button key={id} className={chip(f.mood === id)} aria-pressed={f.mood === id} onClick={() => toggle('mood', id)}>
            <span aria-hidden>{emoji}</span> {label}
          </button>
        ))}
      </div>
      {data?.mood && <p className="text-xs text-ms-slate">Mood “{data.mood.label}”: {data.mood.basis}</p>}
      {data && <AdapterStatus status={data.adapterStatus} />}
      {data && <CoverageNotice coverage={data.coverage} />}
      {loading ? <Spinner /> : error ? <ErrorState message={error} onRetry={reload} /> : !data.deals.length && data.coverage?.available === false ? null : !data.deals.length ? <EmptyState title="No deals match these filters">Try a higher budget, another mood or remove a filter.</EmptyState> : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.deals.map((d) => <ExploreDealCard key={d.listingId} d={d} showSpread={f.sort === 'savings'} />)}</div>
      )}
      {data && <p className="text-xs text-ms-slate">{data.disclaimer} Free delivery is shown only when the computed delivery fee is ₹0 for this location.{f.sort === 'value' ? ' Best value = rating per ₹100 of the final bill; unrated dishes are listed last.' : ''}{f.sort === 'savings' ? ' Price gap = this bill vs the dearest app for the same dish and restaurant, only where two or more apps price it.' : ''}</p>}
    </div>
  );
}
