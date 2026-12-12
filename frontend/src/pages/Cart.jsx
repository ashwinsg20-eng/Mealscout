import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBasket } from 'lucide-react';
import { api, errMsg, locParams } from '../services/api.js';
import { useCart } from '../context/CartContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { EmptyState, ErrorState, PlatformBadge, Spinner, Notice } from '../components/ui.jsx';
import BillBreakdown from '../components/BillBreakdown.jsx';
import { inr, platformName } from '../utils/format.js';

export default function Cart() {
  const { items, setQty, remove, clear } = useCart();
  const { location, setPickerOpen } = useLocationCtx();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const compare = async () => {
    if (!location) return setPickerOpen(true);
    setBusy(true);
    setErr('');
    try {
      const { data } = await api.post('/compare/cart', { items: items.map(({ dishId, restaurantId, quantity }) => ({ dishId, restaurantId, quantity })), location: locParams(location) });
      setRes(data);
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  if (!items.length) return <div className="container-page py-10"><EmptyState title="Your smart cart is empty" icon={ShoppingBasket}>Add dishes from search or comparison pages, then compare the whole basket across platforms.</EmptyState></div>;
  return (
    <div className="container-page grid gap-6 py-6 lg:grid-cols-[1fr_1.4fr]">
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="h1">Smart cart</h1>
          <button className="btn-ghost text-sm text-red-600" onClick={() => (clear(), setRes(null))}>Clear</button>
        </div>
        <ul className="card divide-y divide-gray-100 dark:divide-gray-800">
          {items.map((i) => (
            <li key={i.restaurantId + i.dishId} className="flex items-center gap-3 p-3">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{i.dishName}</p>
                <p className="muted truncate text-xs">{i.outletName}</p>
              </div>
              <div className="flex items-center gap-1">
                <button className="btn-ghost p-1.5" onClick={() => setQty(i, i.quantity - 1)} aria-label="Decrease"><Minus className="h-4 w-4" /></button>
                <span className="w-6 text-center text-sm font-semibold" aria-live="polite">{i.quantity}</span>
                <button className="btn-ghost p-1.5" onClick={() => setQty(i, i.quantity + 1)} aria-label="Increase"><Plus className="h-4 w-4" /></button>
              </div>
              <button className="btn-ghost p-1.5 text-red-600" onClick={() => remove(i)} aria-label={`Remove ${i.dishName}`}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <button className="btn-primary w-full py-3" onClick={compare} disabled={busy}>{location ? 'Compare basket across platforms' : 'Set location to compare'}</button>
        <p className="muted text-xs">Each restaurant is a separate order with its own fees. MealScout never substitutes items or places orders.</p>
      </div>
      <div className="space-y-4">
        {busy && <Spinner label="Optimising your basket…" />}
        {err && <ErrorState message={err} onRetry={compare} />}
        {res && !busy && (
          <>
            {res.recommendation.plan === 'split' && res.split && (
              <Notice tone="ok">Best plan: split across {res.split.platformsUsed.map(platformName).join(' + ')} for <strong>{inr(res.split.totalPaise)}</strong>{res.recommendation.savingsPaise > 0 && <> (saves {inr(res.recommendation.savingsPaise)} vs the best single platform)</>}.</Notice>
            )}
            {res.recommendation.plan === 'single' && <Notice tone="ok">Best plan: everything on <strong>{platformName(res.recommendation.platformId)}</strong> for {inr(res.bestSinglePlatform.totalPaise)}.</Notice>}
            {res.recommendation.plan === 'none' && <Notice tone="warn">{res.recommendation.reason}</Notice>}
            {res.split && <Plan title="Optimised split (cheapest per restaurant)" plan={res.split} />}
            <h2 className="h2">Single-platform totals</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {res.singlePlatform.map((s) => (
                <div key={s.platformId} className={`card p-4 ${s.feasible ? '' : 'opacity-60'}`}>
                  <PlatformBadge id={s.platformId} size="lg" />
                  {s.feasible ? <p className="mt-2 text-2xl font-black">{inr(s.totalPaise)}{!s.complete && <span className="text-sm text-amber-700"> est.</span>}</p> : <p className="muted mt-2 text-sm">Not possible: {s.reason}</p>}
                </div>
              ))}
            </div>
            <p className="muted text-xs">{res.disclaimer} Method: {res.method}.</p>
          </>
        )}
      </div>
    </div>
  );
}

function Plan({ title, plan }) {
  return (
    <div className="card p-4">
      <p className="mb-3 font-semibold">{title}: {inr(plan.totalPaise)}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {plan.orders.map((o) => (
          <div key={o.restaurantId} className="rounded-xl border border-gray-200 p-3 dark:border-gray-800">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Link to={`/restaurant/${o.restaurantId}`} className="truncate text-sm font-semibold">{o.restaurantName}</Link>
              <PlatformBadge id={o.platformId} />
            </div>
            <BillBreakdown bill={o.bill} compact />
            {o.coupon && <p className="mt-1 text-xs text-save">Use {o.coupon.code}{o.coupon.conditional ? ' (conditional)' : ''}</p>}
          </div>
        ))}
      </div>
    </div>
  );
}
