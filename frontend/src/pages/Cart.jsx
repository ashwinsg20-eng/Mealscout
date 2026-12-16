import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { api, errMsg, locParams } from '../services/api.js';
import { useCart } from '../context/CartContext.jsx';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { ErrorState, Spinner, Notice } from '../components/ui.jsx';
import FoodArt, { FoodPhoto } from '../components/home/FoodArt.jsx';
import BillBreakdown from '../components/BillBreakdown.jsx';
import { inr, PLATFORMS, platformName } from '../utils/format.js';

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
  if (!items.length)
    return (
      <div className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-8 pb-20 pt-8 md:grid-cols-2 md:pt-14">
        <div className="md:order-2"><FoodPhoto photo="thali" eager sizes="(min-width:768px) 520px, 70vw" className="ms-a-plate ms-cut mx-auto h-auto w-[70%] md:w-full md:max-w-[520px]" /></div>
        <div>
          <h1 className="text-[2.7rem] leading-[1.02] text-ms-ink sm:text-6xl xl:text-7xl">Your smart cart is empty</h1>
          <p className="mt-4 max-w-md text-ms-slate sm:text-lg">Add dishes as you browse. MealScout then works out which app, or mix of apps, makes the whole basket cheapest.</p>
          <div className="mt-6 flex flex-wrap gap-2"><Link to="/deals?tab=discover" className="btn-primary min-h-[48px]">Find dishes</Link><Link to="/cart" className="btn-outline min-h-[48px]">Scan a bill instead</Link></div>
        </div>
      </div>
    );
  return (
    <div className="container-wide grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-10 pb-20 pt-6 sm:pt-10 lg:grid-cols-[1fr_1.35fr]">
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-[2.7rem] leading-none text-ms-ink sm:text-6xl">Smart cart</h1>
          <button type="button" className="min-h-[44px] px-2 text-[15px] font-medium text-red-700 underline underline-offset-4 dark:text-red-300" onClick={() => (clear(), setRes(null))}>Clear</button>
        </div>
        <ul className="divide-y divide-ms-border">
          {items.map((i) => (
            <li key={i.restaurantId + i.dishId} className="flex items-center gap-3 py-4">
              <FoodArt dish={i.dishName} name={i.dishName} sizes="72px" className="ms-cut-sm h-16 w-16 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="font-semibold leading-snug text-ms-ink">{i.dishName}</p>
                <p className="truncate text-sm text-ms-slate">{i.outletName}</p>
              </div>
              <div className="flex items-center rounded-full bg-ms-paper">
                <button type="button" className="flex h-11 w-11 items-center justify-center rounded-full text-ms-ink hover:bg-sage dark:hover:bg-white/10" onClick={() => setQty(i, i.quantity - 1)} aria-label="Decrease"><Minus className="h-4 w-4" /></button>
                <span className="w-5 text-center font-semibold tabular-nums text-ms-ink" aria-live="polite">{i.quantity}</span>
                <button type="button" className="flex h-11 w-11 items-center justify-center rounded-full text-ms-ink hover:bg-sage dark:hover:bg-white/10" onClick={() => setQty(i, i.quantity + 1)} aria-label="Increase"><Plus className="h-4 w-4" /></button>
              </div>
              <button type="button" className="flex h-11 w-9 items-center justify-center rounded-full text-ms-slate hover:text-red-700 dark:hover:text-red-300" onClick={() => remove(i)} aria-label={`Remove ${i.dishName}`}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn-primary min-h-[52px] w-full text-base" onClick={compare} disabled={busy}>{location ? 'Compare basket across platforms' : 'Set location to compare'}</button>
        <p className="text-[13px] leading-relaxed text-ms-slate">Each restaurant is a separate order with its own fees. MealScout never substitutes items or places orders.</p>
      </div>
      <div className="space-y-4">
        {!res && !busy && !err && (
          <section className="hidden rounded-[44px] bg-sage p-12 text-forest dark:bg-[#1B3226] dark:text-ivory lg:block">
            <h2 className="max-w-md text-5xl leading-[1.04]">One basket, two totals</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed">MealScout totals everything on a single app, then tries the cheapest app for each restaurant. You see both, with fees, tax and coupons counted.</p>
          </section>
        )}
        {busy && <Spinner label="Optimising your basket…" />}
        {err && <ErrorState message={err} onRetry={compare} />}
        {res && !busy && (
          <>
            {res.recommendation.plan === 'split' && res.split && (
              <Notice tone="ok">Best plan: split across {res.split.platformsUsed.map(platformName).join(' + ')} for <strong>{inr(res.split.totalPaise)}</strong>{res.recommendation.savingsPaise > 0 && <> (saves {inr(res.recommendation.savingsPaise)} vs the best single platform)</>}.</Notice>
            )}
            {res.recommendation.plan === 'single' && <Notice tone="ok">Best plan: everything on <strong>{platformName(res.recommendation.platformId)}</strong> for {inr(res.bestSinglePlatform.totalPaise)}.</Notice>}
            {res.recommendation.plan === 'none' && <Notice tone="warn">{res.recommendation.reason}</Notice>}
            {res.split && <Plan title="Cheapest app for each restaurant" plan={res.split} />}
            <h2 className="pt-4 text-3xl text-ms-ink">Single-platform totals</h2>
            <ul className="divide-y divide-ms-border">
              {res.singlePlatform.map((s) => (
                <li key={s.platformId} className="flex min-h-[60px] flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3">
                  <AppName id={s.platformId} />
                  {s.feasible ? <span className="text-2xl font-bold tabular-nums text-ms-ink">{inr(s.totalPaise)}{!s.complete && <span className="text-sm font-normal text-amber-800 dark:text-amber-300"> estimate</span>}</span> : <span className="text-sm text-ms-slate">Not possible: {s.reason}</span>}
                </li>
              ))}
            </ul>
            <p className="text-[13px] leading-relaxed text-ms-slate">{res.disclaimer}</p>
          </>
        )}
      </div>
    </div>
  );
}

const AppName = ({ id }) => <span className="inline-flex items-center gap-2 text-lg font-semibold text-ms-ink"><span className="h-2.5 w-2.5 rounded-full" style={{ background: PLATFORMS[id]?.color }} aria-hidden />{platformName(id)}</span>;

function Plan({ title, plan }) {
  return (
    <section className="rounded-[32px] bg-sage p-5 text-forest dark:bg-[#1B3226] dark:text-ivory sm:p-8" aria-label="Best plan">
      <p>{title}</p>
      <p className="text-5xl font-bold tabular-nums tracking-tight">{inr(plan.totalPaise)}</p>
      <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2">
        {plan.orders.map((o) => (
          <div key={o.restaurantId} className="rounded-[24px] bg-ms-ivory p-5 text-ms-ink">
            <AppName id={o.platformId} />
            <Link to={`/restaurant/${o.restaurantId}`} className="mb-3 block truncate text-[15px] text-ms-slate hover:underline">{o.restaurantName}</Link>
            <BillBreakdown bill={o.bill} />
            {o.coupon && <p className="mt-2 text-sm font-medium text-[#287A4D] dark:text-sage">Use {o.coupon.code}{o.coupon.conditional ? ' (conditional)' : ''}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
