import { FoodPhoto, Ingredient } from '../home/FoodArt.jsx';
import { useParallax, usePauseOffscreen } from '../../hooks/useMotion.js';

/** Cook Yourself cover: a dark pan of food on marble, ingredients scattered around it, search on the page. */
export default function KitchenHero({ tabs, children }) {
  const [ref, paused] = usePauseOffscreen();
  const drift = useParallax();
  return (
    <section ref={ref} data-ms-paused={paused ? 'true' : 'false'} aria-labelledby="ck-hero-h" className="ms-marble relative overflow-hidden">
      <div ref={drift} className="container-wide relative pt-4 sm:pt-8 lg:min-h-[640px]">
        {tabs}
        <div className="relative z-10 mt-6 sm:mt-12 lg:w-[54%] lg:pb-24 lg:pt-6">
          <h1 id="ck-hero-h" className="text-[clamp(2.7rem,12.6vw,4.6rem)] leading-[.98] tracking-[-.02em] text-ms-ink lg:text-[clamp(4.2rem,6vw,6.6rem)]">
            <span className="block overflow-hidden pb-[.1em]"><span className="ms-a-line">Why order it?</span></span>
            <span className="-mt-[.1em] block overflow-hidden pb-[.16em]"><span className="ms-a-line text-ms-accent" style={{ '--d': '.12s' }}>Cook it yourself.</span></span>
          </h1>
          <p className="ms-a-fade-up mt-2 max-w-md text-[15px] leading-relaxed text-ms-slate sm:text-lg" style={{ animationDelay: '.35s' }}>Simple recipes with exact quantities, and what each one costs to make at home.</p>
          <div className="ms-a-fade-up mt-6 max-w-xl" style={{ animationDelay: '.45s' }}>{children}</div>
        </div>
        <div className="relative mx-auto mt-6 h-[64vw] max-h-[460px] lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0 lg:h-auto lg:max-h-none lg:w-[46%]" aria-hidden>
          <div className="absolute left-1/2 top-0 w-[94vw] max-w-[620px] -translate-x-1/2 lg:left-auto lg:right-[-12%] lg:top-1/2 lg:w-[min(46vw,760px)] lg:max-w-none lg:-translate-y-1/2 lg:translate-x-0">
            <div className="ms-a-plate"><FoodPhoto photo="paneer" eager sizes="(min-width:1024px) 46vw, 94vw" className="ms-turn ms-cut h-auto w-full" /></div>
          </div>
          <Ingredient name="garlic" className="left-[-3%] top-[4%] w-[20%] lg:left-[-6%] lg:top-[12%] lg:w-[17%]" r={-14} k={-80} t={10} delay={1} sx="140px" sy="120px" />
          <Ingredient name="turmeric" className="right-[-3%] top-[-2%] w-[19%] lg:left-[12%] lg:right-auto lg:top-[2%] lg:w-[15%]" r={12} k={-40} t={12} delay={3} sx="-120px" sy="160px" />
          <Ingredient name="cinnamon" className="bottom-[10%] left-[-4%] w-[24%] lg:bottom-[12%] lg:left-[-14%] lg:w-[22%]" r={-22} k={-120} t={9} delay={4} sx="180px" sy="-120px" />
          <Ingredient name="basil" className="bottom-[4%] right-[-4%] w-[21%] lg:bottom-[2%] lg:left-[18%] lg:right-auto lg:w-[15%]" r={30} k={-60} t={11} delay={2} sx="120px" sy="-160px" />
        </div>
      </div>
    </section>
  );
}
