import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Clock, ArrowLeftRight, TicketPercent } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';
import { DietDot, Stars } from '../ui.jsx';
import { api, ensureCsrf } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { inr, PLATFORMS, timeAgo } from '../../utils/format.js';

/** Discover card: the plate, the dish, and the full amount payable. The whole card opens the comparison. */
export default function ExploreDealCard({ d, showSpread }) {
  const { user } = useAuth() || {};
  const nav = useNavigate();
  const [saved, setSaved] = useState(false);
  const [pop, setPop] = useState(false);
  const p = PLATFORMS[d.platformId] || PLATFORMS.other;
  const save = async () => {
    if (!user) return nav('/login');
    setPop(true);
    setSaved(true);
    try {
      await ensureCsrf();
      await api.post('/users/favorites', { type: 'dish', refId: d.dishId, label: d.dishName, meta: { restaurantId: d.restaurantId || '' } });
    } catch {
      setSaved(false);
    }
  };
  const before = d.coupon && d.savingsPaise > 0 ? d.finalPaise + d.savingsPaise : null; // same bill without the coupon
  const to = `/compare/${d.dishId}?restaurantId=${d.restaurantId}`;
  return (
    <article className="group relative flex h-full flex-col">
      <div className="relative aspect-[1/1] overflow-hidden rounded-[26px] bg-ms-paper">
        <FoodArt name={d.category} dish={d.dishName} diet={d.foodType} sizes="(min-width:1024px) 260px, 45vw" className="ms-cut-sm absolute inset-0 h-full w-full p-[9%] transition-transform duration-500 ease-out group-hover:rotate-[5deg] group-hover:scale-[1.06]" />
        <span className="absolute left-3 top-3 flex h-7 w-7 items-center justify-center rounded-full bg-white"><DietDot type={d.foodType} /></span>
        {showSpread && d.savingsVsDearestPaise > 0 && (
          <span className="absolute inset-x-3 bottom-3 rounded-2xl bg-forest px-3 py-1.5 text-center text-xs font-semibold leading-tight text-ivory">{inr(d.savingsVsDearestPaise)} less than the dearest of {d.platformsPriced} apps</span>
        )}
      </div>
      <button type="button" onClick={save} onAnimationEnd={() => setPop(false)} disabled={saved} aria-label={saved ? `${d.dishName} saved` : `Save ${d.dishName}`} className="ms-tap absolute right-1 top-1 z-[2] flex h-11 w-11 items-center justify-center">
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-white">
          <Heart className={`h-[18px] w-[18px] ${pop ? 'ms-a-heart' : ''} ${saved ? 'fill-[#D92B2B] text-[#D92B2B]' : 'text-[#191919]'}`} aria-hidden />
        </span>
      </button>
      <div className="flex flex-1 flex-col pt-3">
        <h3 className="line-clamp-2 text-base font-semibold leading-snug text-ms-ink sm:text-[17px]">
          <Link to={to} className="after:absolute after:inset-0 after:z-[1] after:rounded-[26px]">{d.dishName}</Link>
        </h3>
        <p className="mt-0.5 truncate text-[13px] text-ms-slate">{d.outletName || d.restaurantName}</p>
        {d.others > 0 && <p className="text-[13px] text-ms-slate">and {d.others} more kitchen{d.others > 1 ? 's' : ''} nearby</p>}
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[13px] text-ms-slate">
          <Stars value={d.rating} />
          <span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5" aria-hidden /> about {d.etaMinutes} min</span>
        </p>
        <div className="mt-auto pt-2.5">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-[22px] font-bold leading-none tracking-tight text-ms-ink tabular-nums">{inr(d.finalPaise)}</span>
            {before && <span className="text-sm text-ms-slate line-through tabular-nums"><span className="sr-only">before coupon </span>{inr(before)}</span>}
          </p>
          <p className="mt-1.5 flex items-center gap-1.5 text-[13px] text-ms-ink">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden /> on {p.name}{d.quantity > 1 ? `, for ${d.quantity}` : ''}{!d.complete && ' (estimate)'}
          </p>
          {d.coupon && (
            <p className="mt-1 flex items-start gap-1.5 text-[13px] font-medium leading-snug text-[#287A4D] dark:text-sage">
              <TicketPercent className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> <span className="min-w-0 break-words">{d.coupon}{d.savingsPaise ? ` saves ${inr(d.savingsPaise)}` : ''}{d.conditional ? ', conditions apply' : ''}</span>
            </p>
          )}
          <p className="mt-1 text-xs text-ms-slate">{d.dataType === 'simulated' ? 'Sample price, not live' : d.collectedAt ? `Price collected ${timeAgo(d.collectedAt)}` : ''}</p>
          <span aria-hidden className="mt-3 inline-flex min-h-[40px] items-center gap-2 rounded-full border border-forest px-4 text-sm font-semibold text-forest transition-colors duration-300 group-hover:bg-forest group-hover:text-ivory dark:border-sage dark:text-sage dark:group-hover:bg-sage dark:group-hover:text-forest">
            <ArrowLeftRight className="h-4 w-4" /> {d.platformsPriced > 1 ? `Compare ${d.platformsPriced} apps` : 'See full bill'}
          </span>
        </div>
      </div>
    </article>
  );
}

export const DealCardSkeleton = () => (
  <div aria-hidden>
    <div className="ms-skel aspect-square w-full rounded-[26px]" />
    <div className="ms-skel mt-3 h-4 w-4/5 rounded-full" />
    <div className="ms-skel mt-2 h-3 w-3/5 rounded-full" />
    <div className="ms-skel mt-4 h-6 w-1/3 rounded-full" />
    <div className="ms-skel mt-3 h-10 w-2/3 rounded-full" />
  </div>
);
