import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUp } from 'lucide-react';
import { FoodPhoto, Ingredient } from './FoodArt.jsx';
import { useParallax } from '../../hooks/useMotion.js';

const Copy = ({ id, title, children, to, cta, className = '' }) => (
  <div className={`ms-rise relative z-10 ${className}`}>
    <h2 id={id} className="text-[2.3rem] leading-[1.03] text-ms-ink sm:text-5xl lg:text-6xl">{title}</h2>
    <p className="mt-4 max-w-md text-base leading-relaxed text-ms-slate sm:text-lg">{children}</p>
    <Link to={to} className="link-grow mt-5 min-h-[44px] text-ms-ink">{cta} <ArrowRight className="h-4 w-4" aria-hidden /></Link>
  </div>
);

/** Smart discovery: a loose table of dishes */
export function DiscoverStory() {
  const ref = useParallax();
  return (
    <section ref={ref} aria-labelledby="st-disc" className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-8 lg:grid-cols-[1.25fr_1fr] lg:gap-16">
      <div className="relative order-2 aspect-[5/4] lg:order-1" aria-hidden>
        <div className="ms-roll absolute left-[-6%] top-[4%] w-[54%]" style={{ '--from': '-80px', '--turn': '-30deg' }}><FoodPhoto photo="dosa" sizes="(min-width:1024px) 30vw, 54vw" className="ms-cut h-auto w-full" /></div>
        <div className="ms-roll absolute right-0 top-[-2%] w-[46%]" style={{ '--from': '60px', '--d': '.1s' }}><FoodPhoto photo="paneer" sizes="(min-width:1024px) 26vw, 46vw" className="ms-cut h-auto w-full" /></div>
        <div className="ms-roll absolute bottom-[-6%] left-[30%] w-[49%]" style={{ '--from': '40px', '--turn': '40deg', '--d': '.2s' }}><FoodPhoto photo="momos" sizes="(min-width:1024px) 28vw, 49vw" className="ms-cut h-auto w-full" /></div>
        <Ingredient name="lime-half" className="bottom-[10%] left-[10%] w-[11%]" r={14} k={-60} delay={2} />
        <Ingredient name="onion" className="bottom-[12%] right-[6%] w-[10%]" r={-14} k={-110} delay={4} />
      </div>
      <Copy id="st-disc" title="Everything worth eating nearby" to="/deals?tab=discover" cta="Open Discover" className="order-1 lg:order-2">
        Filter by craving, budget, diet, rating or app. Every card shows the full amount payable and names the coupon already counted in it.
      </Copy>
    </section>
  );
}

/** Cook Yourself: the cookbook spread, on marble */
export function CookStory() {
  const ref = useParallax();
  return (
    <section ref={ref} aria-labelledby="st-cook" className="ms-marble relative overflow-hidden">
      <div className="container-wide relative grid items-center gap-6 py-14 lg:min-h-[720px] lg:grid-cols-[1fr_1.1fr] lg:py-20">
        <Copy id="st-cook" title="Why order it? Cook it yourself." to="/deals?tab=cook" cta="Open the cookbook">
          A cookbook of Indian favourites with exact quantities, steps and timings. See what a dish costs to make at home before you pay for delivery.
        </Copy>
        <div className="relative mx-auto aspect-square w-full max-w-[640px]" aria-hidden>
          <div className="ms-roll absolute inset-[4%]" style={{ '--turn': '50deg' }}><FoodPhoto photo="dal" sizes="(min-width:1024px) 46vw, 92vw" className="ms-turn ms-cut h-full w-full" /></div>
          <Ingredient name="turmeric" className="left-[-2%] top-[8%] w-[16%]" r={-10} k={-50} delay={1} />
          <Ingredient name="garlic" className="right-[-1%] top-[3%] w-[20%]" r={12} k={-100} delay={3} />
          <Ingredient name="cinnamon" className="bottom-[4%] left-[-3%] w-[27%]" r={-24} k={-130} delay={5} />
          <Ingredient name="chilli" className="bottom-[2%] right-0 w-[20%]" r={40} k={-80} delay={2} />
        </div>
      </div>
    </section>
  );
}

const ASK = ['Find me a meal under ₹200.', 'Where can I get the cheapest biryani?', 'What can I cook with ingredients at home?'];
/** Scout: each question opens the real chat with the question typed in, ready to send */
export function ScoutStory() {
  return (
    <section aria-labelledby="st-scout" className="container-wide grid grid-cols-[minmax(0,1fr)] items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-20">
      <Copy id="st-scout" title="Not sure? Ask Scout." to="/assistant" cta="Start a chat">
        An AI assistant that looks through MealScout’s own dishes, totals and recipes before it answers.
      </Copy>
      <ul className="space-y-3">
        {ASK.map((q, k) => (
          <li key={q} className="ms-rise" style={{ '--d': `${k * 0.08}s` }}>
            <Link to={`/assistant?q=${encodeURIComponent(q)}`} className="group flex min-h-[72px] items-center justify-between gap-4 rounded-[26px] bg-ms-paper py-4 pl-6 pr-4 transition-colors duration-300 hover:bg-sage dark:hover:bg-white/10 sm:pl-8">
              <span className="font-display text-[21px] leading-snug text-ms-ink sm:text-[27px]">{q}</span>
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand text-[#191919] transition-transform duration-300 group-hover:-translate-y-1"><ArrowUp className="h-5 w-5" aria-hidden /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
