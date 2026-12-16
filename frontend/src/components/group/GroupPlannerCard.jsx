import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { FoodPhoto } from '../home/FoodArt.jsx';

/** Home: entry to the Smart Group Planner, a table of plates on sage. */
export default function GroupPlannerCard() {
  return (
    <section aria-labelledby="gp-card-h" className="relative overflow-hidden rounded-[32px] bg-sage text-forest dark:bg-[#1A2E23] dark:text-ivory sm:rounded-[44px]">
      <div className="relative z-10 max-w-xl p-6 pb-[58%] sm:p-12 sm:pb-[300px] lg:py-20 lg:pb-20 lg:pl-16">
        <h2 id="gp-card-h" className="text-[2.1rem] leading-[1.05] sm:text-5xl lg:text-6xl">Eating together?</h2>
        <p className="mt-3 max-w-sm text-base leading-relaxed text-forest/85 dark:text-ivory/80 sm:text-lg">Tell MealScout who is coming, what they eat and the budget. It plans one order that suits everybody.</p>
        <Link to="/group-planner" className="btn-forest mt-6 min-h-[50px] px-6 text-[15px]">Plan a group meal <ArrowRight className="h-4 w-4" aria-hidden /></Link>
      </div>
      <div className="absolute inset-x-0 bottom-0 h-[55%] sm:h-[300px] lg:inset-y-0 lg:left-auto lg:right-0 lg:h-full lg:w-[54%]" aria-hidden>
        <div className="ms-roll absolute left-[-6%] top-[12%] w-[46%] lg:left-[2%] lg:top-[-10%] lg:w-[48%]" style={{ '--from': '-60px', '--turn': '-30deg' }}><FoodPhoto photo="pizza" sizes="(min-width:1024px) 340px, 46vw" className="ms-cut h-auto w-full" /></div>
        <div className="ms-roll absolute left-[33%] top-[34%] w-[38%] lg:left-[28%] lg:top-[48%] lg:w-[42%]" style={{ '--from': '0px', '--turn': '30deg', '--d': '.1s' }}><FoodPhoto photo="fried-rice" sizes="(min-width:1024px) 300px, 38vw" className="ms-cut h-auto w-full" /></div>
        <div className="ms-roll absolute right-[-7%] top-[6%] w-[42%] lg:right-[-5%] lg:top-[8%] lg:w-[46%]" style={{ '--d': '.2s' }}><FoodPhoto photo="pav-bhaji" sizes="(min-width:1024px) 320px, 42vw" className="ms-cut h-auto w-full" /></div>
      </div>
    </section>
  );
}
