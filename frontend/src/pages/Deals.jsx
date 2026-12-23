import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MapPin, Compass, ChefHat, Search, X, SlidersHorizontal, Star } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { ErrorState, EmptyState, Modal } from '../components/ui.jsx';
import { AdapterStatus } from './SearchResults.jsx';
import CoverageNotice from '../components/CoverageNotice.jsx';
import ExploreDealCard, { DealCardSkeleton } from '../components/explore/ExploreDealCard.jsx';
import CookExplore from '../components/cook/CookExplore.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { PLATFORMS, timeAgo } from '../utils/format.js';

const BUDGETS = [100, 200, 300, 500];
const CATS = ['biryani', 'pizza', 'burgers', 'south indian', 'chinese', 'north indian', 'momos', 'thali', 'rolls', 'healthy food', 'desserts', 'beverages'];
const PLATFORM_IDS = Object.keys(PLATFORMS).filter((p) => p !== 'other');
// Same ids as the backend mood engine (backend/src/algorithms/moods.js).
const MOODS = [['hungry', 'Hungry'], ['healthy', 'Healthy'], ['spicy', 'Spicy'], ['sweet', 'Sweet'], ['quick', 'Quick bite']];
const MOOD_IDS = MOODS.map(([id]) => id);
const SORTS = [['value', 'Best value (rating per ₹)'], ['price', 'Lowest final price'], ['fastest', 'Fastest delivery'], ['rating', 'Highest rated'], ['savings', 'Biggest app price gap']];
const SORT_IDS = SORTS.map(([id]) => id);

const TABS = [
  ['discover', 'Discover', Compass],
  ['cook', 'Cook Yourself', ChefHat],
];
const TAB_IDS = TABS.map(([id]) => id);
const TAB_KEY = 'ms_explore_tab';
const GRID = 'grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-10 2xl:grid-cols-4';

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
  const ps = (sp.get('platforms') || '').split(',').filter((x) => PLATFORM_IDS.includes(x));
  if (ps.length) f.platforms = ps.join(',');
  const q = (sp.get('q') || '').trim().slice(0, 80);
  if (q) f.q = q;
  for (const k of ['freeDelivery', 'fast', 'highRated', 'mealForTwo']) if (sp.get(k) === 'true') f[k] = true;
  return f;
}
const FILTER_KEYS = ['q', 'budget', 'mood', 'category', 'sort', 'diet', 'platforms', 'freeDelivery', 'fast', 'highRated', 'mealForTwo'];

function initialTab(sp) {
  const t = sp.get('tab');
  if (TAB_IDS.includes(t)) return t;
  if (t === 'deals' || FILTER_KEYS.some((k) => sp.has(k))) return 'discover'; // old Best Deals links, and links that carry filters
  try {
    const s = sessionStorage.getItem(TAB_KEY);
    if (TAB_IDS.includes(s)) return s;
  } catch {
    /* ignore */
  }
  return 'discover';
}

function ExploreTabs({ tab, onChange }) {
  const refs = useRef([]);
  const onKey = (e) => {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (TAB_IDS.indexOf(tab) + d + TABS.length) % TABS.length;
    onChange(TAB_IDS[n]);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label="Explore" onKeyDown={onKey} className="inline-flex rounded-full bg-ms-paper p-1">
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
            className={`ms-tap inline-flex min-h-[44px] items-center gap-2 rounded-full px-4 text-sm font-semibold sm:px-5 ${on ? 'bg-forest text-ivory dark:bg-sage dark:text-forest' : 'text-ms-slate hover:text-ms-ink'}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden /> {label}
          </button>
        );
      })}
    </div>
  );
}

export default function Deals() {
  const [sp, setSp] = useSearchParams();
  // The URL decides the tab, so the main navigation, Back and shared links all work; without ?tab the last one is reopened.
  const tab = initialTab(sp);
  useEffect(() => {
    try {
      sessionStorage.setItem(TAB_KEY, tab);
    } catch {
      /* ignore */
    }
  }, [tab]);
  const setTab = (t) => setSp({ tab: t });
  const tabs = <ExploreTabs tab={tab} onChange={setTab} />;
  return (
    <div role="tabpanel" id={`ex-panel-${tab}`} aria-labelledby={`ex-tab-${tab}`} key={tab} className="ms-page-in">
      {tab === 'cook' ? <CookExplore tabs={tabs} /> : <Discover tabs={tabs} sp={sp} setSp={setSp} />}
    </div>
  );
}

/* ---------------- Discover: search, filter, sort and compare food near the selected location ---------------- */
const chip = (on) => `ms-chip inline-flex min-h-[40px] items-center gap-1.5 rounded-full border px-4 text-sm font-medium ${on ? 'border-forest bg-forest text-ivory dark:border-sage dark:bg-sage dark:text-forest' : 'border-ms-chip-border bg-ms-chip text-ms-ink hover:border-forest dark:hover:border-sage'}`;

function Chip({ on, onClick, children }) {
  return <button type="button" aria-pressed={Boolean(on)} onClick={onClick} className={chip(on)}>{children}</button>;
}
const Group = ({ title, children }) => (
  <div role="group" aria-label={title}>
    <p className="mb-2.5 text-[15px] font-semibold text-ms-ink">{title}</p>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

function Filters({ f, toggle }) {
  const budgets = !f.budget || BUDGETS.includes(f.budget) ? BUDGETS : [...BUDGETS, f.budget].sort((a, b) => a - b);
  const chosen = (f.platforms || '').split(',').filter(Boolean);
  const platform = (id) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    toggle('platforms', next.join(',') || undefined, true);
  };
  return (
    <div className="space-y-7">
      <Group title="Budget, all fees included">{budgets.map((b) => <Chip key={b} on={f.budget === b} onClick={() => toggle('budget', b)}>Under ₹{b}</Chip>)}</Group>
      <Group title="Diet">
        <Chip on={f.diet === 'veg'} onClick={() => toggle('diet', 'veg')}>Veg</Chip>
        <Chip on={f.diet === 'non-veg'} onClick={() => toggle('diet', 'non-veg')}>Non-veg</Chip>
      </Group>
      <Group title="Platform">
        {PLATFORM_IDS.map((id) => <Chip key={id} on={chosen.includes(id)} onClick={() => platform(id)}><span className="h-2 w-2 rounded-full" style={{ background: PLATFORMS[id].color }} aria-hidden /> {PLATFORMS[id].name}</Chip>)}
      </Group>
      <Group title="Rating and speed">
        <Chip on={f.highRated} onClick={() => toggle('highRated')}><Star className="h-3.5 w-3.5 fill-current" aria-hidden /> 4.2 and up</Chip>
        <Chip on={f.fast} onClick={() => toggle('fast')}>30 min or less</Chip>
      </Group>
      <Group title="Offers">
        <Chip on={f.freeDelivery} onClick={() => toggle('freeDelivery')}>Free delivery</Chip>
        <Chip on={f.mealForTwo} onClick={() => toggle('mealForTwo')}>Meal for two</Chip>
      </Group>
      <Group title="Mood">{MOODS.map(([id, label]) => <Chip key={id} on={f.mood === id} onClick={() => toggle('mood', id)}>{label}</Chip>)}</Group>
    </div>
  );
}

const cleanOf = (f) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== undefined && v !== false && v !== ''));
const urlOf = (f) => {
  const next = new URLSearchParams({ tab: 'discover' });
  for (const k of FILTER_KEYS) if (f[k] !== undefined && !(k === 'sort' && f[k] === 'value')) next.set(k, String(f[k]));
  return next;
};
const LABEL = { highRated: '4.2 and up', fast: '30 min or less', freeDelivery: 'Free delivery', mealForTwo: 'Meal for two' };

function Discover({ tabs, sp, setSp }) {
  const { location, setPickerOpen } = useLocationCtx();
  const [f, setF] = useState(() => ({ sort: 'value', ...filtersFromUrl(sp) }));
  const [text, setText] = useState(f.q || '');
  const [sheet, setSheet] = useState(false);
  const clean = useMemo(() => cleanOf(f), [f]);
  const params = useMemo(() => ({ ...locParams(location), limit: 60, ...clean }), [clean, location]);
  const { data, loading, error, reload } = useApi(() => api.get('/deals', { params }).then((r) => r.data), [JSON.stringify(params)], { enabled: Boolean(location) });
  // Filters live in the URL, so results can be shared and survive a reload. A change that did not come from here
  // (the main navigation, Back, a link from Home) is read back into the filters.
  const written = useRef(null);
  useEffect(() => {
    const next = urlOf(clean);
    if (next.toString() === sp.toString()) return;
    written.current = next.toString();
    setSp(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(clean)]);
  useEffect(() => {
    const now = sp.toString();
    if (now === written.current || now === urlOf(clean).toString()) return;
    const next = { sort: 'value', ...filtersFromUrl(sp) };
    setF(next);
    setText(next.q || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp]);
  // search as you type, 350 ms after the last key
  useEffect(() => {
    const t = setTimeout(() => setF((s) => ((s.q || '') === text.trim() ? s : { ...s, q: text.trim() || undefined })), 350);
    return () => clearTimeout(t);
  }, [text]);
  const toggle = (k, v = true, force = false) => setF((s) => ({ ...s, [k]: !force && s[k] === v ? undefined : v }));
  const reset = () => {
    setText('');
    setF({ sort: 'value' });
  };
  const activeKeys = Object.keys(clean).filter((k) => k !== 'sort');
  const filterCount = activeKeys.filter((k) => k !== 'q' && k !== 'category').length;
  const cats = f.category && !CATS.includes(f.category) ? [f.category, ...CATS] : CATS;
  const newest = data?.deals?.reduce((m, d) => (d.collectedAt && (!m || d.collectedAt > m) ? d.collectedAt : m), null);
  const simulated = data?.deals?.some((d) => d.dataType === 'simulated');
  // One card per dish: its best-ranked kitchen, plus how many other listings of the same dish the API returned.
  const dishes = useMemo(() => {
    const by = new Map();
    for (const d of data?.deals || []) by.has(d.dishId) ? by.get(d.dishId).others.add(d.restaurantId) : by.set(d.dishId, { d, others: new Set() });
    return [...by.values()].map(({ d, others }) => ({ ...d, others: [...others].filter((id) => id !== d.restaurantId).length }));
  }, [data]);
  const countText = `${dishes.length} dish${dishes.length === 1 ? '' : 'es'}`;
  const labelOf = (k) => LABEL[k] || (k === 'budget' ? `Under ₹${f.budget}` : k === 'q' ? `“${f.q}”` : k === 'diet' ? (f.diet === 'veg' ? 'Veg' : 'Non-veg') : k === 'mood' ? MOODS.find(([id]) => id === f.mood)[1] : k === 'platforms' ? f.platforms.split(',').map((id) => PLATFORMS[id].name).join(', ') : f[k]);

  return (
    <div className="container-wide pb-6 pt-4 sm:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">{tabs}</div>
      <div className="mt-5 grid items-end gap-5 sm:mt-8 lg:grid-cols-[1.15fr_1fr] lg:gap-14">
        <h1 className="text-[2.5rem] leading-[1] text-ms-ink sm:text-6xl lg:text-7xl">{location ? <>Good meals near {location.locality || location.label}</> : 'Good meals near you'}</h1>
        <div>
          <p className="mb-3 max-w-md text-[15px] leading-relaxed text-ms-slate">Every price is the full amount you pay: delivery, fees and tax in, best eligible coupon out.</p>
          <form role="search" onSubmit={(e) => (e.preventDefault(), setF((s) => ({ ...s, q: text.trim() || undefined })))} className="relative">
            <label htmlFor="discover-q" className="sr-only">Search dishes</label>
            <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-ms-slate" aria-hidden />
            <input id="discover-q" type="search" value={text} onChange={(e) => setText(e.target.value)} maxLength={80} placeholder="Biryani, paneer, dosa…" className="h-14 w-full rounded-full border border-ms-border bg-ms-card pl-[52px] pr-12 text-base text-ms-ink outline-none placeholder:text-[#7A7466] focus:border-forest focus:ring-2 focus:ring-forest/20 dark:placeholder:text-gray-400 dark:focus:border-sage [&::-webkit-search-cancel-button]:hidden" />
            {text && <button type="button" onClick={() => setText('')} aria-label="Clear search" className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full text-ms-slate hover:bg-black/5"><X className="h-4 w-4" aria-hidden /></button>}
          </form>
        </div>
      </div>

      <section aria-label="Browse by craving" className="ms-scroll-x -mx-4 mt-6 px-4 sm:-mx-8 sm:mt-10 sm:px-8 lg:-mx-12 lg:px-12">
        <div className="flex w-max gap-1 pb-2 sm:gap-3 2xl:w-full 2xl:justify-between">
          {cats.map((c) => {
            const on = f.category === c;
            return (
              <button key={c} type="button" aria-pressed={on} onClick={() => toggle('category', c)} className="ms-tap group flex w-[88px] flex-col items-center gap-1.5 sm:w-[108px]">
                <span className={`relative block h-[76px] w-[76px] rounded-full transition-colors duration-300 sm:h-[96px] sm:w-[96px] ${on ? 'bg-brand' : 'bg-ms-paper group-hover:bg-sage dark:group-hover:bg-white/10'}`}>
                  <FoodArt name={c} sizes="96px" className="ms-cut-sm absolute inset-0 h-full w-full p-2 transition-transform duration-500 group-hover:-translate-y-1 group-hover:rotate-6" />
                </span>
                <span className={`text-center text-[13px] capitalize leading-tight text-ms-ink ${on ? 'font-bold' : 'font-medium'}`}>{c}</span>
              </button>
            );
          })}
        </div>
      </section>

      {!location ? (
        <div className="mt-8">
          <EmptyState title="Set your location to discover food near you" icon={MapPin}>
            <button className="btn-primary mt-2 min-h-[46px]" onClick={() => setPickerOpen(true)}>Set location</button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-6 gap-10 sm:mt-10 lg:grid lg:grid-cols-[264px_minmax(0,1fr)] xl:gap-14">
          <aside aria-label="Filters" className="hidden lg:block">
            <div className="sticky top-28 max-h-[calc(100vh-8rem)] overflow-y-auto pb-6 pr-1 [scrollbar-width:thin]"><Filters f={f} toggle={toggle} /></div>
          </aside>

          <div className="min-w-0">
            <h2 className="sr-only">Dishes</h2>
            <div className="sticky top-16 z-20 -mx-4 flex items-center gap-2 bg-ms-ivory px-4 py-2 sm:-mx-8 sm:px-8 lg:static lg:mx-0 lg:p-0">
              <button type="button" className={`${chip(filterCount > 0)} min-h-[44px] lg:hidden`} onClick={() => setSheet(true)} aria-haspopup="dialog"><SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters{filterCount > 0 && ` (${filterCount})`}</button>
              <p className="hidden text-sm text-ms-slate sm:block" aria-live="polite">{loading ? 'Searching…' : data ? `${countText}${newest ? `, prices collected ${timeAgo(newest)}` : ''}` : ''}</p>
              <label className="ml-auto flex items-center gap-2 text-sm text-ms-slate">
                <span className="hidden sm:inline">Sort by</span>
                <select value={f.sort || 'value'} onChange={(e) => setF((s) => ({ ...s, sort: e.target.value }))} className="h-11 max-w-[58vw] rounded-full border border-ms-chip-border bg-ms-chip px-4 text-sm font-medium text-ms-ink" aria-label="Sort results">
                  {SORTS.map(([id, l]) => <option key={id} value={id}>{l}</option>)}
                </select>
              </label>
            </div>

            {activeKeys.length > 0 && (
              <ul className="mt-3 flex flex-wrap items-center gap-2" aria-label="Active filters">
                {activeKeys.map((k) => (
                  <li key={k}><button type="button" onClick={() => (k === 'q' ? setText('') : toggle(k, undefined, true))} aria-label={`Remove filter ${labelOf(k)}`} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-sage px-3.5 text-[13px] font-medium capitalize text-forest dark:bg-white/10 dark:text-sage">{labelOf(k)} <X className="h-3.5 w-3.5" aria-hidden /></button></li>
                ))}
                <li><button type="button" onClick={reset} className="min-h-[36px] px-2 text-[13px] font-semibold text-ms-ink underline underline-offset-4">Clear all filters</button></li>
              </ul>
            )}

            <div className="mt-3 space-y-3 empty:hidden">
              {data?.mood && <p className="text-sm text-ms-slate">{data.mood.label}: {data.mood.basis}</p>}
              {data && <AdapterStatus status={data.adapterStatus} />}
              {data && <CoverageNotice coverage={data.coverage} />}
            </div>

            <div className="mt-5">
              {loading ? (
                <div className={GRID} role="status" aria-label="Loading meals">{Array.from({ length: 8 }, (_, i) => <DealCardSkeleton key={i} />)}</div>
              ) : error ? (
                <ErrorState message={error} onRetry={reload} />
              ) : !data.deals.length && data.coverage?.available === false ? null : !data.deals.length ? (
                activeKeys.length > 0 ? (
                  <EmptyState title="Nothing matches these filters">Try another search, a higher budget, or clear a filter.<div><button type="button" className="btn-outline mt-3" onClick={reset}>Clear all filters</button></div></EmptyState>
                ) : (
                  <EmptyState title="No restaurant prices here yet">MealScout shows only prices from its own sources, and none are available for {location.label.replace(/^Near /, '')} right now. Try another location, or plan a meal in Cook Yourself.</EmptyState>
                )
              ) : (
                <div className={GRID}>{dishes.map((d) => <ExploreDealCard key={d.listingId} d={d} showSpread={f.sort === 'savings'} />)}</div>
              )}
            </div>
            {data?.deals?.length > 0 && (
              <p className="mt-8 max-w-3xl text-[13px] leading-relaxed text-ms-slate">
                {simulated ? 'These are simulated sample listings for development: the restaurants, prices, coupons and ratings are not real. ' : `${data.disclaimer} `}
                Food photos are illustrations, not the restaurant’s own dish. Delivery times are estimates. Free delivery appears only when the computed fee is ₹0 for this location.
              </p>
            )}
          </div>
        </div>
      )}

      <Modal open={sheet} onClose={() => setSheet(false)} title="Filters">
        <Filters f={f} toggle={toggle} />
        <div className="sticky -bottom-5 -mx-5 -mb-5 mt-7 flex gap-3 border-t border-ms-border bg-ms-ivory p-5 sm:-bottom-7 sm:-mx-7 sm:-mb-7">
          <button type="button" className="btn-outline min-h-[48px]" onClick={reset}>Clear</button>
          <button type="button" className="btn-primary min-h-[48px] flex-1" onClick={() => setSheet(false)} aria-live="polite">{loading || !data ? 'Searching…' : `Show ${countText}`}</button>
        </div>
      </Modal>
    </div>
  );
}
