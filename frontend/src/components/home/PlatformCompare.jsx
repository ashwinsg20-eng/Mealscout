import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { FoodPhoto } from './FoodArt.jsx';
import { PlatformMarks } from './HeroVisuals.jsx';
import { photoFor } from '../../data/foodPhotos.js';
import { api, locParams } from '../../services/api.js';
import { inr, PLATFORMS, platformName } from '../../utils/format.js';

/** One real comparison from this installation's own data: a dish sold by several apps near the visitor. */
function useExample(location) {
  const [x, setX] = useState(undefined); // undefined = loading, null = none
  useEffect(() => {
    if (!location) {
      setX(null);
      return undefined;
    }
    let alive = true;
    setX(undefined);
    api
      .get('/deals', { params: { ...locParams(location), sort: 'savings', category: 'biryani', limit: 12 } })
      .then(async ({ data }) => {
        const d = [...data.deals].sort((a, b) => b.platformsPriced - a.platformsPriced)[0];
        if (!d || d.platformsPriced < 2) return null;
        const r = await api.post('/compare', { dishId: d.dishId, restaurantId: d.restaurantId, location: locParams(location), quantity: 1, mode: 'cheapest' });
        const options = r.data.outlets.find((o) => o.restaurantId === d.restaurantId)?.options.filter((o) => o.complete && o.available) || [];
        return options.length < 2 ? null : { d, options: [...options].sort((a, b) => a.finalPaise - b.finalPaise) };
      })
      .then((v) => alive && setX(v))
      .catch(() => alive && setX(null));
    return () => {
      alive = false;
    };
  }, [location]);
  return x;
}

function Example({ d, options }) {
  const max = options[options.length - 1].finalPaise;
  return (
    <div className="rounded-[32px] bg-ms-paper p-5 pt-4 sm:p-9">
      <div className="flex items-center gap-3 sm:gap-5">
        <FoodPhoto photo={photoFor({ dish: d.dishName, category: d.category, diet: d.foodType }) || 'thali'} sizes="170px" className="ms-cut-sm -ml-1 -mt-10 h-28 w-28 shrink-0 sm:-ml-6 sm:-mt-20 sm:h-44 sm:w-44" />
        <div className="min-w-0">
          <h3 className="font-display text-2xl leading-tight text-ms-ink sm:text-3xl">{d.dishName}</h3>
          <p className="mt-1 truncate text-sm text-ms-slate">{d.outletName}</p>
        </div>
      </div>
      <ol className="mt-6 space-y-4">
        {options.map((o, k) => (
          <li key={o.id}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-semibold text-ms-ink">{platformName(o.platformId)}{k === 0 && <span className="ml-2 text-sm font-medium text-save dark:text-sage">lowest total</span>}</span>
              <span className={`tabular-nums text-ms-ink ${k === 0 ? 'text-2xl font-bold' : 'text-lg font-medium'}`}>{inr(o.finalPaise)}</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10" aria-hidden>
              <div className="ms-ck-bar h-full rounded-full" style={{ '--w': `${Math.round((o.finalPaise / max) * 100)}%`, background: k === 0 ? '#287A4D' : PLATFORMS[o.platformId]?.color, opacity: k === 0 ? 1 : 0.55 }} />
            </div>
          </li>
        ))}
      </ol>
      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[17rem] text-[13px] leading-snug text-ms-slate">{d.dataType === 'simulated' ? 'Example from MealScout’s simulated sample data, not a live price.' : 'Totals from MealScout’s latest collected prices.'}</p>
        <Link to={`/compare/${d.dishId}?restaurantId=${d.restaurantId}`} className="btn-forest min-h-[46px]">See the full bill <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
    </div>
  );
}

export default function PlatformCompare({ location, onNeedLocation }) {
  const ex = useExample(location);
  return (
    <section aria-labelledby="cmp-h" className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-x-16 gap-y-14 lg:grid-cols-2 lg:gap-y-10">
      <div className="ms-rise">
        <h2 id="cmp-h" className="text-[2.5rem] leading-[1.02] text-ms-ink sm:text-6xl xl:text-7xl">One dish. Five apps. The real total.</h2>
        <p className="mt-5 max-w-lg text-base leading-relaxed text-ms-slate sm:text-lg">
          The menu price is only where a bill starts. MealScout adds delivery, packaging, platform fees and tax, takes off the best coupon you can use, and ranks what you would actually pay.
        </p>
        <PlatformMarks className="mt-6" />
        <p className="mt-2 text-[13px] text-ms-slate">Independent comparison. Not affiliated with any of these platforms.</p>
      </div>
      <div className="ms-rise" style={{ '--d': '.12s' }}>
        {ex === undefined ? (
          <div className="ms-skel h-[440px] rounded-[32px]" aria-busy="true" />
        ) : ex ? (
          <Example {...ex} />
        ) : (
          <div className="flex flex-col items-start gap-4 rounded-[32px] bg-ms-paper p-7 sm:p-10">
            <FoodPhoto photo="biryani-handi" sizes="420px" className="ms-cut mx-auto h-auto w-full max-w-[420px]" />
            <p className="text-lg text-ms-ink">{location ? `No biryani near ${location.label} is priced on two or more apps right now.` : 'Totals depend on where the food is going. Set a location to see a comparison near you.'}</p>
            {location ? <Link to="/deals?tab=discover" className="btn-forest min-h-[46px]">Browse Discover</Link> : <button type="button" className="btn-forest min-h-[46px]" onClick={onNeedLocation}>Set location</button>}
          </div>
        )}
      </div>
    </section>
  );
}
