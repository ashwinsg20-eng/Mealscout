import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { GroupFeastArt } from './GroupArt.jsx';
import { usePauseOffscreen } from '../../hooks/useMotion.js';

/** Home: Smart Group Planner entry card (lavender → peach). */
export default function GroupPlannerCard() {
  const [ref, paused] = usePauseOffscreen();
  return (
    <section ref={ref} data-ms-paused={paused ? 'true' : 'false'} aria-labelledby="gp-card-h" className="ms-gp-card ms-a-gp-in relative mt-4 overflow-hidden rounded-[20px] p-[18px]">
      <div className="flex items-center gap-2">
        <div className="relative z-10 min-w-0 flex-1">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#C4B5FD]">Smart group planner</p>
          <h2 id="gp-card-h" className="mt-1 text-[21px] font-extrabold leading-tight tracking-[-0.5px] text-[#19251E] dark:text-white">Eating together?</h2>
          <p className="mt-1 text-[13px] leading-snug text-[#4B3B63] dark:text-[#E9E2FB]">More friends. More food. Less spending.</p>
        </div>
        <GroupFeastArt className="-my-2 w-[120px] shrink-0 min-[375px]:w-[136px] min-[412px]:w-[150px] sm:w-[200px]" />
      </div>
      <Link to="/group-planner" className="ms-tap relative z-10 mt-3 inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-[11px] bg-[#6D28D9] px-4 text-[14px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(109,40,217,0.7)] hover:bg-[#5B21B6]">
        Plan a group meal <ArrowRight className="h-4 w-4" aria-hidden />
      </Link>
    </section>
  );
}
