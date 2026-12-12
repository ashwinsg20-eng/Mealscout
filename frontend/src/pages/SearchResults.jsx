import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, MapPin, ShoppingBasket, Store } from 'lucide-react';
import SearchBar from '../components/SearchBar.jsx';
import CoverageNotice from '../components/CoverageNotice.jsx';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { Spinner, ErrorState, EmptyState, PlatformBadge, Stars, DietDot, Notice } from '../components/ui.jsx';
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

  const Filters = (
    <aside className="card space-y-4 p-4 text-sm" aria-label="Filters">
      <div>
        <p className="label">Diet</p>
        <div className="flex flex-wrap gap-2">
          {DIETS.map(([d, label]) => (
            <button key={d} className={`chip ${(sp.get('diet') || 'any') === d ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`} onClick={() => set('diet', d === 'any' ? '' : d)} aria-pressed={(sp.get('diet') || 'any') === d}>
              {label}
            </button>
          ))}
        </div>
        {['vegan', 'jain'].includes(sp.get('diet')) && <p className="muted mt-1 text-xs">Based on listed key ingredients; dishes whose status is unknown are hidden. Confirm with the restaurant.</p>}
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
              <button key={a} className={`chip capitalize ${on ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`} aria-pressed={on} onClick={() => set('excludeAllergens', (on ? sel.filter((x) => x !== a) : [...sel, a]).join(','))}>
                {a}
              </button>
            );
          })}
        </div>
        <p className="muted mt-1 text-xs">Derived from key ingredients only, not a guarantee. Always tell the restaurant about allergies.</p>
      </div>
      <div>
        <p className="label">Platforms</p>
        <div className="flex flex-wrap gap-2">
          {Object.keys(PLATFORMS).filter((p) => p !== 'other').map((p) => (
            <button key={p} className={`chip ${platformsSel.includes(p) ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`} onClick={() => togglePlatform(p)} aria-pressed={platformsSel.includes(p)}>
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
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={sp.get('offersOnly') === 'true'} onChange={(e) => set('offersOnly', e.target.checked ? 'true' : '')} /> Offers only
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={sp.get('firstOrder') === 'true'} onChange={(e) => set('firstOrder', e.target.checked ? 'true' : '')} /> I’m a new user (first-order coupons)
      </label>
      {data?.facets?.categories && (
        <div>
          <p className="label">Category</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(data.facets.categories).map(([c, n]) => (
              <button key={c} className={`chip capitalize ${sp.get('category') === c ? 'border-brand bg-brand-50 text-brand-700' : 'border-gray-300'}`} onClick={() => set('category', sp.get('category') === c ? '' : c)}>
                {c} ({n})
              </button>
            ))}
          </div>
        </div>
      )}
      <button className="btn-ghost w-full" onClick={() => setSp(q ? { q } : {})}>Clear filters</button>
    </aside>
  );

  return (
    <div className="container-page space-y-4 py-6">
      <SearchBar initial={q} />
      {!location ? (
        <EmptyState title="Set your delivery location to compare" icon={MapPin}>
          <button className="btn-primary mt-2" onClick={() => setPickerOpen(true)}>Set location</button>
        </EmptyState>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <div className="hidden lg:block">{Filters}</div>
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-bold">{q ? <>Results for “{q}”</> : sp.get('category') ? <span className="capitalize">{sp.get('category')}</span> : 'All dishes'}</h1>
              <span className="muted text-sm">{data && `${data.total} dish-outlet combinations near ${location.label}`}</span>
              <button className="btn-outline ml-auto lg:hidden" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
                <SlidersHorizontal className="h-4 w-4" /> Filters
              </button>
              <label className="sr-only" htmlFor="sort">Sort</label>
              <select id="sort" className="input w-auto" value={sp.get('sort') || 'value'} onChange={(e) => set('sort', e.target.value)}>
                {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </div>
            {showFilters && <div className="lg:hidden">{Filters}</div>}
            {data && <AdapterStatus status={data.adapterStatus} />}
            {data && <CoverageNotice coverage={data.coverage} />}
            {data?.restaurants?.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {data.restaurants.map((r) => (
                  <Link key={r.restaurantId} to={`/restaurant/${r.restaurantId}`} className="chip border-gray-300 bg-white py-2 hover:border-brand dark:bg-gray-900">
                    <Store className="h-3.5 w-3.5" /> {r.outletName} · {r.distanceKm} km
                  </Link>
                ))}
              </div>
            )}
            {loading ? (
              <Spinner label="Comparing across 5 platforms…" />
            ) : error ? (
              <ErrorState message={error} onRetry={reload} />
            ) : !data?.results.length && data?.coverage?.available === false ? null : !data?.results.length ? (
              <EmptyState title="No matching dishes nearby">Try a different spelling, a broader term like “biryani”, or another location.</EmptyState>
            ) : (
              <>
                <ul className="space-y-3">
                  {data.results.map((r, i) => (
                    <li key={r.key}>
                      {r.matchType === 'alternative' && (i === 0 || data.results[i - 1].matchType !== 'alternative') && <p className="mb-2 mt-4 text-sm font-semibold text-muted">Similar alternatives</p>}
                      <ResultCard r={r} onAdd={() => add({ dishId: r.dishId, restaurantId: r.restaurantId, dishName: r.dishName, outletName: r.outletName })} />
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-center gap-2">
                  <button className="btn-outline" disabled={data.page <= 1} onClick={() => set('page', data.page - 1)}>Previous</button>
                  <span className="muted text-sm">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))}</span>
                  <button className="btn-outline" disabled={data.page * data.limit >= data.total} onClick={() => set('page', data.page + 1)}>Next</button>
                </div>
                <p className="muted text-center text-xs">{data.disclaimer} · matching: {data.method} · {data.tookMs} ms</p>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ResultCard({ r, onAdd }) {
  return (
    <div className="card flex flex-col gap-3 p-4 md:flex-row md:items-center">
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <DietDot type={r.foodType} />
          <div className="min-w-0">
            <Link to={`/compare/${r.dishId}?restaurantId=${r.restaurantId}`} className="font-semibold hover:text-brand-700">
              {r.dishName}
            </Link>
            <p className="muted text-sm">
              <Link to={`/restaurant/${r.restaurantId}`} className="hover:underline">{r.outletName}</Link> · {r.distanceKm} km · <span className="capitalize">{r.cuisine}</span>
              {r.isCombo && ' · combo'}
            </p>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {r.platforms.map((p) => (
            <span key={p.platformId} className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${p.available ? '' : 'line-through opacity-50'} ${p.platformId === r.cheapestPlatform ? 'border-save bg-save-50 dark:bg-green-950' : 'border-gray-200 dark:border-gray-700'}`}>
              <PlatformBadge id={p.platformId} />
              <strong>{inr(p.finalPaise)}</strong>
              {!p.complete && <span className="text-amber-700" title="Some charges unknown">est.</span>}
              {p.bestCoupon && <span className="text-save">· {p.bestCoupon}</span>}
            </span>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-4 md:flex-col md:items-end">
        <div className="text-right">
          <p className="muted text-xs">from {inr(r.startingPricePaise)} item price</p>
          <p className="text-xl font-extrabold">{inr(r.bestFinalPaise)}</p>
          <p className="muted text-xs">best final · <Stars value={r.rating} /> · ~{r.etaMinutes} min</p>
          {r.savingsPaise > 0 && <p className="text-xs font-semibold text-save">Save up to {inr(r.savingsPaise)}</p>}
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost p-2" onClick={onAdd} aria-label={`Add ${r.dishName} to smart cart`}>
            <ShoppingBasket className="h-4 w-4" />
          </button>
          <Link className="btn-primary" to={`/compare/${r.dishId}?restaurantId=${r.restaurantId}`}>Compare</Link>
        </div>
      </div>
    </div>
  );
}
