import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Clock, SlidersHorizontal, MapPin, ShoppingBasket, Store } from 'lucide-react';
import SearchBar from '../components/SearchBar.jsx';
import CoverageNotice from '../components/CoverageNotice.jsx';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ErrorState, EmptyState, Modal, Stars, DietDot, Notice } from '../components/ui.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { inr, PLATFORMS, platformName } from '../utils/format.js';

const DIETS = [['any', 'any'], ['veg', 'veg'], ['non-veg', 'non-veg'], ['egg', 'egg'], ['vegan', 'vegan'], ['jain', 'Jain']];
const ALLERGENS = ['milk', 'gluten', 'peanut', 'tree nuts', 'sesame', 'soy', 'egg', 'fish', 'crustaceans', 'mustard'];
const SORTS = [
  ['value', 'Best value'],
  ['final', 'Lowest final price'],
  ['rating', 'Highest rated'],
  ['eta', 'Fastest delivery'],
  ['distance', 'Nearest'],
  ['savings', 'Biggest savings'],
];

export function AdapterStatus({ status = [] }) {
  const bad = status.filter((s) => s.status !== 'ok');
  if (!bad.length) return null;
  return <Notice tone="warn">Some platforms didn’t respond ({bad.map((b) => b.name).join(', ')}); showing results from the others.</Notice>;
}

export default function SearchResults() {
  const [sp, setSp] = useSearchParams();
  const { location, setPickerOpen } = useLocationCtx();
  const { add } = useCart();
  const [showFilters, setShowFilters] = useState(false);
  const q = sp.get('q') || '';
  const params = useMemo(() => {
    const p = Object.fromEntries(sp.entries());
    return { ...p, ...locParams(location) };
  }, [sp, location]);
  const { data, loading, error, reload } = useApi(() => api.get('/foods/search', { params }).then((r) => r.data), [JSON.stringify(params)], { enabled: Boolean(location) });

  const set = (k, v) => {
    const n = new URLSearchParams(sp);
    if (v === '' || v === undefined || v === null || v === false) n.delete(k);
    else n.set(k, v);
    if (k !== 'page') n.delete('page');
    setSp(n);
  };
  const platformsSel = (sp.get('platforms') || '').split(',').filter(Boolean);
  const togglePlatform = (id) => set('platforms', (platformsSel.includes(id) ? platformsSel.filter((p) => p !== id) : [...platformsSel, id]).join(','));

  const active = [...sp.keys()].filter((k) => !['q', 'page', 'sort'].includes(k)).length;
  const Filters = (
    <div className="space-y-6 text-[15px] text-ms-ink">
      <div>
        <p className="label">Diet</p>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([d, label]) => (
            <button key={d} className={`chip chip-btn ${(sp.get('diet') || 'any') === d ? 'chip-on' : 'chip-off'}`} onClick={() => set('diet', d === 'any' ? '' : d)} aria-pressed={(sp.get('diet') || 'any') === d}>
              {label}
            </button>
          ))}
        </div>
        {['vegan', 'jain'].includes(sp.get('diet')) && <p className="mt-2 text-[13px] leading-snug text-ms-slate">Based on listed key ingredients; dishes whose status is unknown are hidden. Confirm with the restaurant.</p>}
      </div>
      <label className="block">
        <span className="label">Spice level</span>
        <select className="input" value={sp.get('maxSpice') ?? ''} onChange={(e) => set('maxSpice', e.target.value)}>
          <option value="">Any</option>
          <option value="0">Mild only</option>
          <option value="1">Up to medium-mild</option>
          <option value="2">Up to hot</option>
        </select>
      </label>
      <div>
        <p className="label">Avoid allergens</p>
        <div className="flex flex-wrap gap-2">
          {ALLERGENS.map((a) => {
            const sel = (sp.get('excludeAllergens') || '').split(',').filter(Boolean);
            const on = sel.includes(a);
            return (
              <button key={a} className={`chip chip-btn capitalize ${on ? 'chip-on' : 'chip-off'}`} aria-pressed={on} onClick={() => set('excludeAllergens', (on ? sel.filter((x) => x !== a) : [...sel, a]).join(','))}>
                {a}
              </button>
            );
          })}
        </div>
        <p className="mt-2 text-[13px] leading-snug text-ms-slate">Derived from key ingredients only, not a guarantee. Always tell the restaurant about allergies.</p>
      </div>
      <div>
        <p className="label">Platforms</p>
        <div className="flex flex-wrap gap-2">
          {Object.keys(PLATFORMS).filter((p) => p !== 'other').map((p) => (
            <button key={p} className={`chip chip-btn ${platformsSel.includes(p) ? 'chip-on' : 'chip-off'}`} onClick={() => togglePlatform(p)} aria-pressed={platformsSel.includes(p)}>
              {platformName(p)}
            </button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="label">Max final price (₹)</span>
        <input className="input" type="number" min="1" value={sp.get('maxPrice') || ''} onChange={(e) => set('maxPrice', e.target.value)} placeholder="e.g. 300" />
      </label>
      <label className="block">
        <span className="label">Min rating</span>
        <select className="input" value={sp.get('minRating') || ''} onChange={(e) => set('minRating', e.target.value)}>
          <option value="">Any</option>
          {[3.5, 4, 4.2, 4.5].map((r) => <option key={r} value={r}>{r}+</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">Max delivery time</span>
        <select className="input" value={sp.get('maxEta') || ''} onChange={(e) => set('maxEta', e.target.value)}>
          <option value="">Any</option>
          {[25, 30, 40, 50].map((r) => <option key={r} value={r}>≤ {r} min</option>)}
        </select>
      </label>
      <label className="block">
        <span className="label">Distance</span>
        <select className="input" value={sp.get('maxDistanceKm') || ''} onChange={(e) => set('maxDistanceKm', e.target.value)}>
          <option value="">Within {location?.radiusKm || 7} km</option>
          {[2, 3, 5].map((r) => <option key={r} value={r}>≤ {r} km</option>)}
        </select>
      </label>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={sp.get('offersOnly') === 'true'} onChange={(e) => set('offersOnly', e.target.checked ? 'true' : '')} /> Offers only
      </label>
      <label className="flex min-h-[44px] items-center gap-3">
        <input type="checkbox" className="h-5 w-5 accent-[#163D2B]" checked={sp.get('firstOrder') === 'true'} onChange={(e) => set('firstOrder', e.target.checked ? 'true' : '')} /> I’m a new user (first-order coupons)
      </label>
      {data?.facets?.categories && (
        <div>
          <p className="label">Category</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.facets.categories).map(([c, n]) => (
              <button key={c} className={`chip chip-btn capitalize ${sp.get('category') === c ? 'chip-on' : 'chip-off'}`} onClick={() => set('category', sp.get('category') === c ? '' : c)}>
                {c} ({n})
              </button>
            ))}
          </div>
        </div>
      )}
      {active > 0 && <button type="button" className="btn-outline min-h-[44px] w-full" onClick={() => setSp(q ? { q } : {})}>Clear filters</button>}
    </div>
  );

  return (
    <div className="container-wide pb-20 pt-4 sm:pt-8">
      <div className="max-w-3xl"><SearchBar initial={q} /></div>
      {!location ? (
        <div className="mt-6">
          <EmptyState title="Set your delivery location to compare" icon={MapPin}>
            <button type="button" className="btn-primary mt-2 min-h-[46px]" onClick={() => setPickerOpen(true)}>Set location</button>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-7 grid grid-cols-[minmax(0,1fr)] gap-x-12 sm:mt-10 lg:grid-cols-[270px_minmax(0,1fr)]">
          <aside className="hidden lg:block" aria-label="Filters">{Filters}</aside>
          <div className="min-w-0">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
              <div className="min-w-0">
                <h1 className="break-words text-[2.5rem] leading-[1.02] text-ms-ink first-letter:uppercase sm:text-6xl">{q || sp.get('category') || 'All dishes'}</h1>
                <p className="mt-2 text-ms-slate">{data ? `${data.total} ${data.total === 1 ? 'match' : 'matches'} near ${location.label.replace(/^Near /, '')}` : `Looking near ${location.label}…`}</p>
              </div>
              <div className="flex w-full gap-2 sm:w-auto">
                <button type="button" className="btn-outline min-h-[46px] flex-1 lg:hidden" onClick={() => setShowFilters(true)} aria-haspopup="dialog"><SlidersHorizontal className="h-4 w-4" aria-hidden /> Filters{active ? ` (${active})` : ''}</button>
                <label className="sr-only" htmlFor="sort">Sort</label>
                <select id="sort" className="input min-h-[46px] flex-1 sm:w-auto" value={sp.get('sort') || 'value'} onChange={(e) => set('sort', e.target.value)}>
                  {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </div>
            </div>
            <Modal open={showFilters} onClose={() => setShowFilters(false)} title="Filters">
              {Filters}
              <button type="button" className="btn-primary mt-6 min-h-[50px] w-full" onClick={() => setShowFilters(false)}>{data && !loading ? `Show ${data.total} ${data.total === 1 ? 'match' : 'matches'}` : 'Show results'}</button>
            </Modal>
            <div className="mt-5 space-y-4">
              {data && <AdapterStatus status={data.adapterStatus} />}
              {data && <CoverageNotice coverage={data.coverage} />}
              {data?.widened && data.results.length > 0 && <Notice tone="warn">Nothing within {data.requestedRadiusKm} km matched, so these are the nearest matches, up to {data.radiusKm} km away.</Notice>}
              {data?.restaurants?.length > 0 && (
                <div className="flex flex-wrap gap-2" aria-label="Matching restaurants">
                  {data.restaurants.map((r) => (
                    <Link key={r.restaurantId} to={`/restaurant/${r.restaurantId}`} className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-ms-paper px-4 text-[15px] font-medium text-ms-ink hover:bg-sage dark:hover:bg-white/10">
                      <Store className="h-4 w-4" aria-hidden /> {r.outletName} <span className="font-normal text-ms-slate">{r.distanceKm} km</span>
                    </Link>
                  ))}
                </div>
              )}
              {loading ? (
                <ul className="space-y-3" role="status" aria-busy="true" aria-label="Comparing across 5 platforms">{[0, 1, 2, 3].map((i) => <li key={i} className="ms-skel h-44 rounded-[28px]" />)}</ul>
              ) : error ? (
                <ErrorState message={error} onRetry={reload} />
              ) : !data?.results.length && data?.coverage?.available === false ? null : !data?.results.length ? (
                <EmptyState title="No matching dishes nearby">Try a different spelling, a broader term like “biryani”, or another location.</EmptyState>
              ) : (
                <>
                  <h2 className="sr-only">Matching dishes</h2>
                  <ul className="space-y-3">
                    {data.results.map((r, i) => (
                      <li key={r.key}>
                        {r.matchType === 'alternative' && (i === 0 || data.results[i - 1].matchType !== 'alternative') && <h2 className="mb-3 mt-8 text-3xl text-ms-ink">Similar dishes</h2>}
                        <ResultCard r={r} onAdd={() => add({ dishId: r.dishId, restaurantId: r.restaurantId, dishName: r.dishName, outletName: r.outletName })} />
                      </li>
                    ))}
                  </ul>
                  <nav className="flex items-center justify-center gap-4 pt-4" aria-label="Pages">
                    <button type="button" className="btn-outline min-h-[44px]" disabled={data.page <= 1} onClick={() => set('page', data.page - 1)}>Previous</button>
                    <span className="text-sm text-ms-slate">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))}</span>
                    <button type="button" className="btn-outline min-h-[44px]" disabled={data.page * data.limit >= data.total} onClick={() => set('page', data.page + 1)}>Next</button>
                  </nav>
                  <p className="text-center text-[13px] text-ms-slate">{data.disclaimer}</p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultCard({ r, onAdd }) {
  const [added, setAdded] = useState(false);
  const url = `/compare/${r.dishId}?restaurantId=${r.restaurantId}`;
  const addOne = () => {
    onAdd();
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };
  return (
    <article className="group relative flex gap-4 rounded-[28px] bg-ms-paper p-4 sm:gap-6 sm:p-5">
      <FoodArt name={r.category} dish={r.dishName} diet={r.foodType} sizes="(min-width:640px) 144px, 88px" className="ms-cut-sm h-[88px] w-[88px] shrink-0 self-start transition-transform duration-500 group-hover:rotate-6 sm:h-36 sm:w-36" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <h3 className="font-display text-2xl leading-tight text-ms-ink sm:text-[1.7rem]"><Link to={url} className="hover:underline">{r.dishName}</Link></h3>
            <p className="mt-1 text-[15px] text-ms-slate"><Link to={`/restaurant/${r.restaurantId}`} className="hover:underline">{r.outletName}</Link>, {r.distanceKm} km</p>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ms-slate"><DietDot type={r.foodType} /><Stars value={r.rating} /><span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> about {r.etaMinutes} min</span>{r.isCombo && <span>Combo</span>}</p>
          </div>
          <p className="sm:text-right">
            <span className="text-3xl font-bold tabular-nums text-ms-ink">{inr(r.bestFinalPaise)}</span> <span className="text-sm text-ms-slate">to pay</span>
            {r.savingsPaise > 0 && <span className="block text-sm font-medium text-[#287A4D] dark:text-sage">Save up to {inr(r.savingsPaise)}</span>}
          </p>
        </div>
        <ul className="-ml-[104px] mt-4 flex flex-wrap gap-x-6 gap-y-1.5 sm:ml-0" aria-label="Total on each app">
          {r.platforms.map((p) => (
            <li key={p.platformId} className={`flex items-baseline gap-1.5 text-[15px] ${p.available ? 'text-ms-ink' : 'text-ms-slate line-through'}`}>
              <span className="h-2 w-2 shrink-0 -translate-y-px self-center rounded-full" style={{ background: PLATFORMS[p.platformId]?.color }} aria-hidden />
              {platformName(p.platformId)} <span className={`tabular-nums ${p.platformId === r.cheapestPlatform ? 'font-bold' : ''}`}>{inr(p.finalPaise)}</span>
              {!p.complete && <span className="text-[13px] text-amber-800 dark:text-amber-300">estimate</span>}
              {p.bestCoupon && <span className="text-[13px] text-ms-slate">with {p.bestCoupon}</span>}
            </li>
          ))}
        </ul>
        <div className="-ml-[104px] mt-4 flex gap-2 sm:ml-0">
          <Link className="btn-forest min-h-[44px] flex-1 sm:flex-none sm:px-7" to={url}>{r.platforms.length > 1 ? `Compare ${r.platforms.length} apps` : 'See the bill'}</Link>
          <button type="button" className="btn-outline min-h-[44px] w-12 px-0" onClick={addOne} aria-label={added ? `${r.dishName} added to smart cart` : `Add ${r.dishName} to smart cart`}>{added ? <Check className="h-4 w-4" aria-hidden /> : <ShoppingBasket className="h-4 w-4" aria-hidden />}</button>
        </div>
      </div>
    </article>
  );
}
