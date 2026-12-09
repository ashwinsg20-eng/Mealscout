import { Link, useParams } from 'react-router-dom';
import { MapPin } from 'lucide-react';
import { api, locParams } from '../services/api.js';
import { useApi } from '../hooks/useApi.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { Spinner, ErrorState, PlatformBadge, DietDot, DataBadge } from '../components/ui.jsx';
import { FavoriteButton } from '../components/ActionButtons.jsx';
import { inr } from '../utils/format.js';

export default function RestaurantDetail() {
  const { id } = useParams();
  const { location } = useLocationCtx();
  const { add } = useCart();
  const { data, loading, error, reload } = useApi(() => api.get(`/restaurants/${id}/menu`, { params: locParams(location) }).then((r) => r.data), [id, location?.label]);
  if (loading) return <Spinner />;
  if (error) return <div className="container-page py-6"><ErrorState message={error} onRetry={reload} /></div>;
  const r = data.restaurant;
  const cats = [...new Set(data.menu.map((d) => d.category))];
  return (
    <div className="container-page space-y-6 py-6">
      <div className="card flex flex-col gap-3 p-5 md:flex-row md:items-center">
        <div className="flex-1">
          <h1 className="h1">{r.outletName}</h1>
          <p className="muted flex items-center gap-1 text-sm"><MapPin className="h-4 w-4" /> {r.address} · {r.distanceKm} km away</p>
          <p className="muted text-sm">{r.cuisines?.join(', ')}</p>
          <div className="mt-2 flex flex-wrap gap-2"><DataBadge type={r.dataType} /></div>
        </div>
        <FavoriteButton type="restaurant" refId={r.restaurantId} label={r.outletName} />
      </div>
      <nav className="flex flex-wrap gap-2" aria-label="Menu categories">
        {cats.map((c) => <a key={c} href={`#cat-${c}`} className="chip border-gray-300 capitalize">{c}</a>)}
      </nav>
      {cats.map((c) => (
        <section key={c} id={`cat-${c}`} className="space-y-2">
          <h2 className="h2 capitalize">{c}</h2>
          <div className="card divide-y divide-gray-100 dark:divide-gray-800">
            {data.menu.filter((d) => d.category === c).map((d) => (
              <div key={d.dishId} className="flex flex-wrap items-center gap-3 p-4">
                <DietDot type={d.foodType} />
                <Link to={`/compare/${d.dishId}?restaurantId=${r.restaurantId}`} className="min-w-[180px] flex-1 font-medium hover:text-brand-700">{d.name}</Link>
                <div className="flex flex-wrap gap-2">
                  {d.options.map((o, i) => (
                    <span key={o.platformId} className={`flex items-center gap-1 rounded-lg border px-2 py-1 text-xs ${i === 0 ? 'border-save bg-save-50 dark:bg-green-950' : 'border-gray-200 dark:border-gray-700'} ${o.available ? '' : 'line-through opacity-50'}`}>
                      <PlatformBadge id={o.platformId} /> <strong>{inr(o.finalPaise)}</strong> <span className="muted">({inr(o.unitPricePaise)} item)</span>
                    </span>
                  ))}
                </div>
                <button className="btn-ghost text-xs" onClick={() => add({ dishId: d.dishId, restaurantId: r.restaurantId, dishName: d.name, outletName: r.outletName })}>+ Cart</button>
              </div>
            ))}
          </div>
        </section>
      ))}
      <p className="muted text-xs">{data.disclaimer}</p>
    </div>
  );
}
