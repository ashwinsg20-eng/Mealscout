import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Plus, Check } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { ErrorState, DietDot, DataBadge } from '../components/ui.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { FavoriteButton } from '../components/ActionButtons.jsx';
import { inr, PLATFORMS, platformName } from '../utils/format.js';

export default function RestaurantDetail() {
  const { id } = useParams();
  const { location } = useLocationCtx();
  const { add } = useCart();
  const { data, loading, error, reload } = useApi(() => api.get(`/restaurants/${id}/menu`, { params: locParams(location) }).then((r) => r.data), [id, location?.label]);
  if (loading) return <div className="container-wide space-y-6 py-8" role="status" aria-busy="true" aria-label="Loading the menu"><div className="ms-skel h-56 rounded-[32px]" /><div className="ms-skel h-96 rounded-[32px]" /></div>;
  if (error) return <div className="container-page py-6"><ErrorState message={error} onRetry={reload} /></div>;
  const r = data.restaurant;
  const signature = data.menu.find((d) => !/beverage|dessert/i.test(d.category)) || data.menu[0]; // a main dish for the header photo
  const cats = [...new Set(data.menu.map((d) => d.category))];
  return (
    <div className="pb-20">
      <header className="ms-marble relative overflow-hidden">
        <div className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-x-10 pb-9 pt-7 sm:py-12 md:grid-cols-[1.4fr_1fr]">
          <div>
            <h1 className="text-[2.6rem] leading-[1.02] text-ms-ink sm:text-6xl xl:text-7xl">{r.outletName}</h1>
            <p className="mt-4 flex items-start gap-2 text-ms-ink"><MapPin className="mt-0.5 h-5 w-5 shrink-0 text-ms-accent" strokeWidth={1.7} aria-hidden /> <span>{r.address}{r.distanceKm != null ? `, ${r.distanceKm} km away` : ''}</span></p>
            <p className="mt-1 text-ms-slate">{r.cuisines?.join(', ')}</p>
            <div className="mt-5 flex flex-wrap items-center gap-3"><FavoriteButton type="restaurant" refId={r.restaurantId} label={r.outletName} /><DataBadge type={r.dataType} /></div>
          </div>
          {data.menu[0] && <FoodArt name={signature.category} dish={signature.name} diet={signature.foodType} eager sizes="360px" className="ms-a-plate ms-cut mx-auto hidden aspect-square w-full max-w-[340px] md:block" />}
        </div>
      </header>
      <div className="container-wide pt-5">
        <nav className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" aria-label="Menu categories">
          {cats.map((c) => <a key={c} href={`#cat-${slug(c)}`} className="tab-pill flex items-center bg-ms-paper capitalize text-ms-ink hover:bg-sage dark:hover:bg-white/10">{c}</a>)}
        </nav>
        {cats.map((c) => (
          <section key={c} id={`cat-${slug(c)}`} className="mt-12 grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-x-12 lg:grid-cols-[260px_minmax(0,1fr)]" aria-labelledby={`h-${slug(c)}`}>
            <div className="mb-3 flex items-center gap-4 self-start lg:sticky lg:top-28 lg:block">
              <FoodArt name={c} dish={data.menu.find((d) => d.category === c).name} diet={data.menu.find((d) => d.category === c).foodType} sizes="150px" className="ms-cut-sm h-20 w-20 lg:h-36 lg:w-36" />
              <h2 id={`h-${slug(c)}`} className="text-3xl capitalize text-ms-ink sm:text-4xl lg:mt-3">{c}</h2>
            </div>
            <ul className="divide-y divide-ms-border">
              {data.menu.filter((d) => d.category === c).map((d) => <MenuRow key={d.dishId} d={d} r={r} onAdd={() => add({ dishId: d.dishId, restaurantId: r.restaurantId, dishName: d.name, outletName: r.outletName })} />)}
            </ul>
          </section>
        ))}
        <p className="mt-10 text-[13px] text-ms-slate">{data.disclaimer}</p>
      </div>
    </div>
  );
}

const slug = (s) => String(s).toLowerCase().replace(/\W+/g, '-');

function MenuRow({ d, r, onAdd }) {
  const [added, setAdded] = useState(false);
  return (
    <li className="flex flex-wrap items-center gap-x-6 gap-y-2 py-4">
      <div className="flex min-w-0 basis-full items-start gap-3 sm:flex-1 sm:basis-auto">
        <span className="pt-1"><DietDot type={d.foodType} /></span>
        <Link to={`/compare/${d.dishId}?restaurantId=${r.restaurantId}`} className="text-lg font-semibold leading-snug text-ms-ink hover:underline">{d.name}</Link>
      </div>
      <ul className="flex min-w-0 flex-1 flex-wrap gap-x-6 gap-y-1 pl-7 sm:flex-none sm:justify-end sm:pl-0" aria-label={`Total for ${d.name} on each app`}>
        {d.options.map((o, i) => (
          <li key={o.platformId} className={`flex items-baseline gap-1.5 text-[15px] ${o.available ? 'text-ms-ink' : 'text-ms-slate line-through'}`} title={`${inr(o.unitPricePaise)} on the menu`}>
            <span className="h-2 w-2 shrink-0 -translate-y-px self-center rounded-full" style={{ background: PLATFORMS[o.platformId]?.color }} aria-hidden />
            {platformName(o.platformId)} <span className={`tabular-nums ${i === 0 ? 'font-bold' : ''}`}>{inr(o.finalPaise)}</span>
          </li>
        ))}
      </ul>
      <button type="button" className="btn-outline min-h-[44px] w-11 shrink-0 px-0" aria-label={added ? `${d.name} added to smart cart` : `Add ${d.name} to smart cart`} onClick={() => (onAdd(), setAdded(true), setTimeout(() => setAdded(false), 1600))}>{added ? <Check className="h-4 w-4" aria-hidden /> : <Plus className="h-4 w-4" aria-hidden />}</button>
    </li>
  );
}
