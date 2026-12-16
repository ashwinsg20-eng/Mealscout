import { Link } from 'react-router-dom';
import { ArrowRight, MapPin } from 'lucide-react';
import SearchBar from '../SearchBar.jsx';
import { FoodPhoto, Ingredient } from './FoodArt.jsx';
import { useParallax, usePauseOffscreen } from '../../hooks/useMotion.js';

/**
 * Home hero. Desktop: headline left, one large plate running off the right edge of the marble.
 * Phones have their own order: headline, search, then the plate running off the bottom.
 */
export default function Hero({ location, onNeedLocation }) {
  const [pauseRef, paused] = usePauseOffscreen();
  const driftRef = useParallax();
  return (
    <section ref={pauseRef} data-ms-paused={paused ? 'true' : 'false'} className="ms-marble relative overflow-hidden">
      <div ref={driftRef} className="container-wide relative grid lg:min-h-[min(780px,calc(100svh-5rem))] lg:grid-cols-[minmax(0,1.02fr)_minmax(0,1fr)] lg:items-center">
        <div className="relative z-20 pt-8 sm:pt-14 lg:py-16">
          <h1 className="text-[clamp(2.7rem,13.6vw,5.2rem)] leading-[.96] tracking-[-.025em] text-ms-ink lg:text-[clamp(4.4rem,7vw,7.6rem)]">
            <span className="block overflow-hidden pb-[.1em]"><span className="ms-a-line">Good food.</span></span>
            <span className="-mt-[.1em] block overflow-hidden pb-[.14em]"><span className="ms-a-line whitespace-nowrap text-ms-accent" style={{ '--d': '.12s' }}>Better prices.</span></span>
          </h1>
          <p className="ms-a-fade-up mt-2 max-w-[34rem] text-[15px] leading-relaxed text-ms-slate sm:text-lg" style={{ animationDelay: '.35s' }}>
            Discover your favourite meals, compare prices across food delivery platforms and find smarter ways to eat.
          </p>
          <div className="ms-a-fade-up relative z-30 mt-5 max-w-[38rem] sm:mt-8" style={{ animationDelay: '.45s' }}>
            <SearchBar large hero />
          </div>
          <div className="ms-a-fade-up mt-2 sm:mt-4" style={{ animationDelay: '.55s' }}>
            {location ? (
              <Link to="/deals?tab=discover" className="link-grow min-h-[44px] text-ms-ink">See what’s good near {location.label} <ArrowRight className="h-4 w-4 shrink-0" aria-hidden /></Link>
            ) : (
              <button type="button" onClick={onNeedLocation} className="link-grow min-h-[44px] text-ms-ink"><MapPin className="h-4 w-4 shrink-0 text-ms-accent" aria-hidden /> Set your location to see nearby prices</button>
            )}
          </div>
        </div>

        <div className="relative z-10 h-[86vw] max-h-[560px] sm:h-[70vw] lg:h-full lg:max-h-none" aria-hidden>
          <div className="absolute left-1/2 top-5 w-[112vw] max-w-[760px] -translate-x-1/2 lg:left-[2%] lg:top-1/2 lg:w-[min(54vw,900px)] lg:max-w-none lg:-translate-y-1/2 lg:translate-x-0">
            <div className="ms-a-plate">
              <FoodPhoto photo="chicken-biryani" eager sizes="(min-width:1024px) 54vw, 112vw" className="ms-turn ms-cut h-auto w-full" />
            </div>
          </div>
          <Ingredient name="lime-half" className="right-[1%] top-[0%] w-[19%] lg:left-[-9%] lg:right-auto lg:top-[13%] lg:w-[14%]" r={-18} k={-70} t={10} delay={1} sx="160px" sy="140px" />
          <Ingredient name="chilli" className="left-[-5%] top-[6%] w-[25%] lg:bottom-[14%] lg:left-[-15%] lg:top-auto lg:w-[19%]" r={24} k={-120} t={11} delay={3} sx="220px" sy="-160px" />
          <Ingredient name="anise" className="left-[4%] top-[46%] w-[12%] lg:left-[7%] lg:top-[3%] lg:w-[9%]" r={10} k={-40} t={9} delay={5} sx="180px" sy="160px" />
          <Ingredient name="basil" className="right-[-4%] top-[42%] w-[22%] lg:right-[4%] lg:top-[1%] lg:w-[16%]" r={-30} k={-90} t={12} delay={2} sx="-160px" sy="180px" />
          <Ingredient name="cardamom" className="hidden lg:bottom-[5%] lg:left-[8%] lg:block lg:w-[9%]" r={-12} k={-160} t={8} delay={4} sx="160px" sy="-160px" />
          <Ingredient name="garlic" className="hidden lg:bottom-[1%] lg:right-[8%] lg:block lg:w-[15%]" r={8} k={-60} t={10} delay={6} sx="-160px" sy="-180px" />
        </div>
      </div>
    </section>
  );
}
