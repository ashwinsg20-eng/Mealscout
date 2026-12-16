import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Clock, ArrowLeftRight, TicketPercent } from 'lucide-react';
import FoodArt from '../home/FoodArt.jsx';
import { DietDot, Stars } from '../ui.jsx';
import { api, ensureCsrf } from '../../services/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { inr, PLATFORMS, timeAgo } from '../../utils/format.js';

const BG = { biryani: '#FFF1E0', pizza: '#FFF4D6', burgers: '#FFEFD9', chinese: '#FDECEC', 'north indian': '#FFF0E6', 'south indian': '#FFF8DC', rolls: '#F6EEDF', desserts: '#FDEDF4', beverages: '#E8F4FD', thali: '#F1F7E8', momos: '#F4F4F5', sandwiches: '#FEF6E4', snacks: '#FFF3E3' };

/** Discover deal card. Separate from the homepage DealCard on purpose. */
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
  return (
    <article className="relative flex h-full flex-col overflow-hidden rounded-[18px] border border-ms-border bg-ms-card shadow-[0_6px_18px_-12px_rgba(24,63,50,0.35)]">
      <div className="relative flex aspect-[16/10] items-center justify-center dark:!bg-white/[0.04]" style={{ background: BG[d.category] || '#FFF4EC' }}>
        <FoodArt name={d.category} className="h-[62%] w-[62%]" />
        <span className="absolute left-2 top-2 flex h-6 items-center rounded-full bg-white/95 px-1.5 shadow-sm"><DietDot type={d.foodType} /></span>
        <button type="button" onClick={save} onAnimationEnd={() => setPop(false)} disabled={saved} aria-label={saved ? `${d.dishName} saved` : `Save ${d.dishName}`} className="ms-tap absolute right-1.5 top-1.5 flex h-10 w-10 items-center justify-center">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/95 shadow-sm">
            <Heart className={`h-[17px] w-[17px] ${pop ? 'ms-a-heart' : ''} ${saved ? 'fill-[#FF0000] text-[#FF0000]' : 'text-[#19251E]'}`} aria-hidden />
          </span>
        </button>
        {showSpread && d.savingsVsDearestPaise > 0 && (
          <span className="absolute bottom-2 left-2 rounded-full bg-[#183F32] px-2 py-0.5 text-[10px] font-bold text-[#D9F99D]">{inr(d.savingsVsDearestPaise)} less than the dearest of {d.platformsPriced} apps</span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2.5 sm:p-3">
        <h3 className="line-clamp-2 min-h-[2.5em] text-[13.5px] font-bold leading-tight text-ms-ink sm:text-[15px]">{d.dishName}</h3>
        <p className="truncate text-[11px] text-ms-slate sm:text-xs">{d.outletName || d.restaurantName}</p>
        <div className="mt-auto flex items-end justify-between gap-1 pt-1">
          <div className="min-w-0">
            <p className="text-[17px] font-extrabold leading-none text-ms-ink">{inr(d.finalPaise)}</p>
            <p className="mt-0.5 flex items-center gap-1 truncate text-[10.5px] text-ms-slate">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: p.color }} aria-hidden /> payable on {p.name}{d.quantity > 1 ? ` · for ${d.quantity}` : ''}
            </p>
          </div>
        </div>
        <div className="flex items-center justify-between text-[11px] text-ms-slate">
          <span className="flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden /> ~{d.etaMinutes} min</span>
          <span className="scale-90 origin-right"><Stars value={d.rating} /></span>
        </div>
        {d.coupon && (
          <p className="flex items-center gap-1 truncate text-[10.5px] font-semibold text-[#2D6A4F] dark:text-[#D9F99D]" title={d.conditional ? 'Conditions apply' : undefined}>
            <TicketPercent className="h-3 w-3 shrink-0" aria-hidden /> {d.coupon}{d.savingsPaise ? ` saves ${inr(d.savingsPaise)}` : ''}{d.conditional ? '*' : ''}
          </p>
        )}
        {d.collectedAt && <p className="text-[10px] text-ms-slate">Price updated {timeAgo(d.collectedAt)}</p>}
        <Link to={`/compare/${d.dishId}?restaurantId=${d.restaurantId}`} className="ms-tap mt-1 flex h-9 items-center justify-center gap-1.5 rounded-full bg-[#183F32] text-xs font-bold text-white dark:bg-[#D9F99D] dark:text-[#183F32]">
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden /> Compare Prices
        </Link>
      </div>
    </article>
  );
}
