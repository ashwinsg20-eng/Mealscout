import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Compass, ChefHat, ArrowUpDown, Search, X, SlidersHorizontal } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { ErrorState, EmptyState } from '../components/ui.jsx';
import { AdapterStatus } from './SearchResults.jsx';
import CoverageNotice from '../components/CoverageNotice.jsx';
import ExploreDealCard from '../components/explore/ExploreDealCard.jsx';
import CookExplore from '../components/cook/CookExplore.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { timeAgo } from '../utils/format.js';

const BUDGETS = [100, 200, 300, 500];
const CATS = ['biryani', 'pizza', 'burgers', 'chinese', 'thali', 'south indian', 'rolls', 'desserts'];
// Same ids as the backend mood engine (backend/src/algorithms/moods.js).
const MOODS = [['hungry', '😋', 'Hungry'], ['healthy', '💪', 'Healthy'], ['spicy', '🌶️', 'Spicy'], ['sweet', '🍫', 'Sweet'], ['quick', '⚡', 'Quick bite']];
const MOOD_IDS = MOODS.map(([id]) => id);
const SORTS = [['value', 'Best value (rating per ₹)'], ['price', 'Lowest final price'], ['fastest', 'Fastest delivery'], ['rating', 'Highest rated'], ['savings', 'Biggest app price gap']];
const SORT_IDS = SORTS.map(([id]) => id);

const TABS = [
  ['discover', 'Discover', Compass],
  ['cook', 'Cook Yourself', ChefHat],
];
const TAB_IDS = TABS.map(([id]) => id);
const TAB_KEY = 'ms_explore_tab';

// Initial filters from the URL (?q=dosa&budget=250&mood=sweet&category=pizza&diet=veg&sort=rating), e.g. from the Home budget finder.
function filtersFromUrl(sp) {
  const f = {};
  const b = Number(sp.get('budget'));
  if (Number.isInteger(b) && b >= 20 && b <= 5000) f.budget = b;
  if (MOOD_IDS.includes(sp.get('mood'))) f.mood = sp.get('mood');
  const c = (sp.get('category') || '').toLowerCase().slice(0, 40);
  if (c) f.category = c;
  if (SORT_IDS.includes(sp.get('sort'))) f.sort = sp.get('sort');
  if (['veg', 'non-veg'].includes(sp.get('diet'))) f.diet = sp.get('diet');
  const q = (sp.get('q') || '').trim().slice(0, 80);
  if (q) f.q = q;
  for (const k of ['freeDelivery', 'fast', 'highRated', 'mealForTwo']) if (sp.get(k) === 'true') f[k] = true;
  return f;
}
const FILTER_KEYS = ['q', 'budget', 'mood', 'category', 'sort', 'diet', 'freeDelivery', 'fast', 'highRated', 'mealForTwo'];

function initialTab(sp) {
  const t = sp.get('tab');
  if (TAB_IDS.includes(t)) return t;
  if (t === 'deals') return 'discover'; // old links to the removed Best Deals tab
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
    <div role="tablist" aria-label="Explore" onKeyDown={onKey} className="relative grid grid-cols-2 rounded-2xl border border-ms-border bg-ms-card p-1 shadow-[0_4px_14px_-10px_rgba(24,63,50,.5)]">
      <span aria-hidden className="ms-tab-ind pointer-events-none absolute bottom-1 left-1 top-1 rounded-xl bg-[#183F32] dark:bg-[#D9F99D]" style={{ width: `calc((100% - 0.5rem) / ${TABS.length})`, transform: `translateX(${i * 100}%)` }} />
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
  // keep the URL in step with Discover's filters, so results can be shared and survive a reload
  const onFilters = (f) => {
    const next = new URLSearchParams({ tab: 'discover' });
    for (const k of FILTER_KEYS) if (f[k] !== undefined && f[k] !== false && f[k] !== '') next.set(k, String(f[k]));
    setSp(next, { replace: true });
  };
  return (
    <div className="container-page max-w-3xl space-y-4 py-4 sm:space-y-6 sm:py-6 lg:max-w-6xl">
      <ExploreTabs tab={tab} onChange={setTab} />
      <div role="tabpanel" id={`ex-panel-${tab}`} aria-labelledby={`ex-tab-${tab}`} key={tab} className="ms-page-in">
        {tab === 'cook' ? <CookExplore /> : <Discover initial={filtersFromUrl(sp)} onFilters={onFilters} />}
      </div>
    </div>
  );
}

function NeedLocation() {
  const { setPickerOpen } = useLocationCtx();
  return (
    <EmptyState title="Set your location to discover food near you" icon={MapPin}>
      <button className="btn-primary mt-2" onClick={() => setPickerOpen(true)}>Set location</button>
    </EmptyState>
  );
}

/* ---------------- Discover: search, filter, sort and compare food near the selected location ---------------- */
function Discover({ initial, onFilters }) {
  const { location } = useLocationCtx();
  const [f, setF] = useState(() => ({ sort: 'value', ...initial }));
  const [text, setText] = useState(initial.q || '');
  const [moreOpen, setMoreOpen] = useState(Boolean(initial.mood || initial.freeDelivery || initial.fast || initial.highRated || initial.mealForTwo));
  const clean = useMemo(() => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== false && v !== '')), [f]);
  const params = useMemo(() => ({ ...locParams(location), limit: 48, ...clean }), [clean, location]);
  const { data, loading, error, reload } = useApi(() => api.get('/deals', { params }).then((r) => r.data), [JSON.stringify(params)], { enabled: Boolean(location) });
  useEffect(() => {
    onFilters(clean);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(clean)]);
  // search as you type, 350 ms after the last key
  useEffect(() => {
    const t = setTimeout(() => setF((s) => (s.q || '') === text.trim() ? s : { ...s, q: text.trim() || undefined }), 350);
    return () => clearTimeout(t);
  }, [text]);
  const toggle = (k, v = true) => setF((s) => ({ ...s, [k]: s[k] === v ? undefined : v }));
  const reset = () => {
    setText('');
    setF({ sort: 'value' });
  };
  const chip = (active) => `ms-chip chip min-h-[36px] ${active ? 'border-[#183F32] bg-[#183F32] text-white dark:border-[#D9F99D] dark:bg-[#D9F99D] dark:text-[#183F32]' : 'border-ms-chip-border bg-ms-chip text-ms-ink'}`;
  const active = Object.keys(clean).filter((k) => k !== 'sort').length;
  const budgets = !f.budget || BUDGETS.includes(f.budget) ? BUDGETS : [...BUDGETS, f.budget].sort((a, b) => a - b);
  const cats = f.category && !CATS.includes(f.category) ? [...CATS, f.category] : CATS;
  const newest = data?.deals?.reduce((m, d) => (d.collectedAt && (!m || d.collectedAt > m) ? d.collectedAt : m), null);
  if (!location) return <NeedLocation />;
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ms-ink sm:text-2xl">Discover food near {location.label}</h1>
        <p className="text-xs text-ms-slate sm:text-sm">Full payable price on every app, after delivery, fees, taxes and the best eligible coupon.</p>
      </div>

      <form role="search" onSubmit={(e) => (e.preventDefault(), setF((s) => ({ ...s, q: text.trim() || undefined })))} className="relative">
        <label htmlFor="discover-q" className="sr-only">Search dishes</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ms-slate" aria-hidden />
        <input id="discover-q" type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="Search dishes: biryani, paneer, dosa…" className="h-12 w-full rounded-2xl border border-ms-border bg-ms-card pl-10 pr-10 text-sm text-ms-ink shadow-sm outline-none focus:border-[#183F32] focus:ring-2 focus:ring-[#183F32]/20 dark:focus:border-[#D9F99D]" />
        {text && <button type="button" onClick={() => setText('')} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ms-slate hover:bg-black/5"><X className="h-4 w-4" aria-hidden /></button>}
      </form>

      <section aria-label="Browse by craving" className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
        <div className="flex w-max gap-2 sm:grid sm:w-auto sm:grid-cols-8">
          {cats.map((c) => (
            <button key={c} type="button" aria-pressed={f.category === c} onClick={() => toggle('category', c)} className={`ms-tap flex w-[76px] flex-col items-center gap-1 rounded-2xl border p-2 text-[11px] font-semibold capitalize sm:w-auto ${f.category === c ? 'border-[#183F32] bg-[#183F32]/10 text-ms-ink ring-1 ring-[#183F32] dark:border-[#D9F99D] dark:ring-[#D9F99D]' : 'border-ms-border bg-ms-card text-ms-ink'}`}>
              <FoodArt name={c} className="h-10 w-10" />
              <span className="w-full truncate text-center">{c}</span>
            </button>
          ))}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        {budgets.map((b) => <button key={b} type="button" className={chip(f.budget === b)} aria-pressed={f.budget === b} onClick={() => toggle('budget', b)}>Under ₹{b}</button>)}
        <button type="button" className={chip(f.diet === 'veg')} aria-pressed={f.diet === 'veg'} onClick={() => toggle('diet', 'veg')}>Veg</button>
        <button type="button" className={chip(f.diet === 'non-veg')} aria-pressed={f.diet === 'non-veg'} onClick={() => toggle('diet', 'non-veg')}>Non-veg</button>
        <button type="button" className={chip(moreOpen)} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)}><SlidersHorizontal className="mr-1 h-3.5 w-3.5" aria-hidden /> More filters</button>
        <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-ms-slate">
          <ArrowUpDown className="h-3.5 w-3.5" aria-hidden /> <span className="sr-only sm:not-sr-only">Sort</span>
          <select value={f.sort || 'value'} onChange={(e) => setF((s) => ({ ...s, sort: e.target.value }))} className="h-10 rounded-xl border border-ms-border bg-ms-card px-2 text-xs font-semibold text-ms-ink" aria-label="Sort results">
            {SORTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
          </select>
        </label>
      </div>
      {moreOpen && (
        <div className="space-y-2 rounded-2xl border border-ms-border bg-ms-card p-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" className={chip(f.freeDelivery)} aria-pressed={Boolean(f.freeDelivery)} onClick={() => toggle('freeDelivery')}>Free delivery</button>
            <button type="button" className={chip(f.fast)} aria-pressed={Boolean(f.fast)} onClick={() => toggle('fast')}>≤ 30 min</button>
            <button type="button" className={chip(f.highRated)} aria-pressed={Boolean(f.highRated)} onClick={() => toggle('highRated')}>4.2★ +</button>
            <button type="button" className={chip(f.mealForTwo)} aria-pressed={Boolean(f.mealForTwo)} onClick={() => toggle('mealForTwo')}>Meal for two</button>
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Food mood">
            <span className="text-xs font-semibold text-ms-slate">Mood:</span>
            {MOODS.map(([id, emoji, label]) => (
              <button key={id} type="button" className={chip(f.mood === id)} aria-pressed={f.mood === id} onClick={() => toggle('mood', id)}>
                <span aria-hidden>{emoji}</span> {label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ms-slate">
        <span aria-live="polite">{loading ? 'Searching…' : data ? `${data.deals.length} result${data.deals.length === 1 ? '' : 's'}${newest ? ` · prices updated ${timeAgo(newest)}` : ''}` : ''}</span>
        {active > 0 && <button type="button" onClick={reset} className="font-bold text-[#2D6A4F] underline-offset-2 hover:underline dark:text-[#D9F99D]">Clear all filters</button>}
      </div>
      {data?.mood && <p className="text-xs text-ms-slate">Mood “{data.mood.label}”: {data.mood.basis}</p>}
      {data && <AdapterStatus status={data.adapterStatus} />}
      {data && <CoverageNotice coverage={data.coverage} />}

      {loading ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-hidden>{Array.from({ length: 8 }, (_, i) => <div key={i} className="ms-skel h-[270px] rounded-[18px]" />)}</div>
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : !data.deals.length && data.coverage?.available === false ? null : !data.deals.length ? (
        active > 0 ? (
          <EmptyState title="Nothing matches these filters">Try another search, a higher budget, or clear a filter.<div><button type="button" className="btn-outline mt-3" onClick={reset}>Clear all filters</button></div></EmptyState>
        ) : (
          <EmptyState title="No restaurant prices available here yet">MealScout shows only prices from verified sources, and none are available for {location.label} right now. Try another location, or plan a meal in Cook Yourself.</EmptyState>
        )
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{data.deals.map((d) => <ExploreDealCard key={d.listingId} d={d} showSpread={f.sort === 'savings'} />)}</div>
      )}
      {data?.deals?.length > 0 && <p className="text-[11px] text-ms-slate">{data.disclaimer} Free delivery is shown only when the computed delivery fee is ₹0 for this location. Price gaps are shown only when two or more apps price the same dish at the same restaurant.</p>}
    </div>
  );
}
