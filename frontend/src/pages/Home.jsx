import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Puzzle } from 'lucide-react';
import Hero from '../components/home/Hero.jsx';
import FoodShowcase from '../components/home/FoodShowcase.jsx';
import PlatformCompare from '../components/home/PlatformCompare.jsx';
import BudgetFinder from '../components/home/BudgetFinder.jsx';
import { CookStory, DiscoverStory, ScoutStory } from '../components/home/FeatureStories.jsx';
import FoodArt from '../components/home/FoodArt.jsx';
import { RadarIcon, XRayIcon, MealMatchIcon, MealLensIcon } from '../components/home/HeroVisuals.jsx';
import GroupPlannerCard from '../components/group/GroupPlannerCard.jsx';
import { api, locParams } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { usePauseOffscreen } from '../hooks/useMotion.js';
import { timeAgo } from '../utils/format.js';

const FEATURED_CATEGORIES = ['biryani', 'pizza', 'burgers', 'momos', 'chinese', 'south indian', 'north indian', 'desserts', 'beverages', 'rolls', 'thali', 'sandwiches'];
const titleCase = (c) => c.replace(/\b\w/g, (m) => m.toUpperCase());

const H2 = ({ id, children }) => <h2 id={id} className="text-[2rem] leading-[1.05] text-ms-ink sm:text-5xl">{children}</h2>;

/* ---------------- Every category, as food on the table ---------------- */
function Favourites({ categories }) {
  return (
    <section aria-labelledby="fav-h" className="container-wide">
      <H2 id="fav-h">Pick a craving</H2>
      <ul className="ms-scroll-x -mx-4 mt-6 flex gap-2 px-4 pb-3 sm:mx-0 sm:mt-10 sm:grid sm:grid-cols-4 sm:gap-x-6 sm:gap-y-10 sm:overflow-visible sm:px-0 lg:grid-cols-8" aria-busy={!categories}>
        {!categories
          ? Array.from({ length: 8 }, (_, i) => (
              <li key={i} className="flex w-[112px] shrink-0 flex-col items-center gap-3 sm:w-auto" aria-hidden>
                <span className="ms-skel aspect-square w-full rounded-full" />
                <span className="ms-skel h-3 w-16 rounded-full" />
              </li>
            ))
          : categories.map((c) => (
              <li key={c} className="w-[112px] shrink-0 sm:w-auto">
                <Link to={`/search?category=${encodeURIComponent(c)}`} className="group flex flex-col items-center gap-2 text-center">
                  <span className="relative block aspect-square w-full">
                    <FoodArt name={c} sizes="160px" className="ms-cut-sm absolute inset-0 h-full w-full p-1.5 transition-transform duration-500 ease-out group-hover:-translate-y-1.5 group-hover:rotate-6 group-hover:scale-105" />
                  </span>
                  <span className="text-[15px] font-medium leading-tight text-ms-ink">{titleCase(c)}</span>
                </Link>
              </li>
            ))}
      </ul>
      {categories?.length === 0 && <p className="text-sm text-ms-slate">Categories are unavailable right now. You can still search above.</p>}
    </section>
  );
}

/* ---------------- Smart food tools ---------------- */
function Tool({ icon: Icon, title, text, status, to, onClick, locked }) {
  const cls = 'group flex w-full items-center gap-4 py-5 text-left sm:gap-6';
  const body = (
    <>
      <Icon />
      <span className="min-w-0 flex-1">
        <span className="block font-display text-[23px] leading-tight text-ms-ink sm:text-[28px]">{title}</span>
        <span className="mt-0.5 block text-[15px] text-ms-slate">{text}</span>
        {status && <span className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-ms-accent">{locked && <Lock className="h-3.5 w-3.5" aria-hidden />}{status}</span>}
      </span>
      <ArrowRight className="h-6 w-6 shrink-0 text-ms-ink transition-transform duration-300 group-hover:translate-x-1.5" strokeWidth={1.5} aria-hidden />
    </>
  );
  return <li className="border-t border-ms-border">{to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>}</li>;
}

function SmartTools({ location, user, sample, onNeedLocation }) {
  // Bill X-Ray and AI Meal Match open a real comparison of the cheapest nearby dish (null = no nearby prices).
  const nav = useNavigate();
  const [ref, paused] = usePauseOffscreen();
  const pending = !location ? 'Set location to start' : sample === undefined ? 'Finding a nearby dish…' : 'No nearby prices yet';
  const fallback = !location ? onNeedLocation : () => nav('/deals');
  const base = sample ? `/compare/${sample.dishId}?restaurantId=${sample.restaurantId}` : null;
  const go = (suffix) => (base ? { to: base + suffix } : { onClick: fallback });
  return (
    <section ref={ref} data-ms-paused={paused ? 'true' : 'false'} aria-labelledby="tools-h" className="container-wide grid gap-6 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
      <H2 id="tools-h">Small tools that find the extra rupees</H2>
      <ul className="border-b border-ms-border">
        <Tool icon={RadarIcon} title="Deal Radar" text="The lowest totals around you" to="/deals?tab=discover&sort=price" status={location ? `Scanning ${location.label}` : 'Uses your location'} />
        <Tool icon={XRayIcon} title="Bill X-Ray" text="Every fee inside a bill, opened up" {...go('&xray=1')} status={sample ? `Open: ${sample.dishName}` : pending} />
        <Tool icon={MealMatchIcon} title="AI Meal Match" text="Similar dishes that cost less" {...go('#alternatives')} status={sample ? `Matches for ${sample.dishName}` : pending} />
        <Tool icon={MealLensIcon} title="Meal Lens" text="Where your food money goes" to="/meal-lens" status={user ? 'Your spending analytics' : 'Sign in to use'} locked={!user} />
      </ul>
    </section>
  );
}

const STEPS = [
  ['Say where you are', 'Use GPS, or type a locality or PIN. MealScout looks for outlets near you and estimates who can deliver.'],
  ['We match the dish', 'The same dish is found on every app, even with typos, and veg is never mixed with non-veg or half with full.'],
  ['Compare the full bill', 'Food, delivery, platform fee, packaging and tax, minus the best coupon you qualify for.'],
];

/* ================================================================== */
export default function Home() {
  const { location, setPickerOpen } = useLocationCtx();
  const { user } = useAuth();
  const [cats, setCats] = useState(null); // null = loading, [] = unavailable
  const [sample, setSample] = useState(undefined); // one nearby dish for the tool links: undefined = loading, null = none
  const [history, setHistory] = useState([]);

  useEffect(() => {
    api.get('/foods/categories').then((r) => setCats(r.data.categories)).catch(() => setCats([]));
  }, []);
  useEffect(() => {
    if (!location) return;
    setSample(undefined);
    api.get('/deals', { params: { ...locParams(location), sort: 'price', limit: 1 } }).then((r) => setSample(r.data.deals[0] || null)).catch(() => setSample(null));
  }, [location]);
  useEffect(() => {
    if (!user) return setHistory([]);
    api.get('/users/history').then((r) => setHistory(r.data.history.filter((h) => h.kind === 'comparison').slice(0, 4))).catch(() => {});
  }, [user]);

  const categories = useMemo(() => {
    if (!cats) return null;
    const have = new Set(cats.map((c) => c.category));
    return [...FEATURED_CATEGORIES.filter((c) => have.has(c)), ...cats.map((c) => c.category).filter((c) => !FEATURED_CATEGORIES.includes(c))];
  }, [cats]);
  const needLocation = () => setPickerOpen(true);

  return (
    <div className="space-y-20 overflow-x-clip sm:space-y-28 lg:space-y-36">
      <div>
        <Hero location={location} onNeedLocation={needLocation} />
        <FoodShowcase />
      </div>

      <PlatformCompare location={location} onNeedLocation={needLocation} />

      {history.length > 0 && (
        <section aria-labelledby="hist-h" className="container-wide">
          <h2 id="hist-h" className="h2 text-ms-ink">Your recent comparisons</h2>
          <ul className="mt-4 flex flex-wrap gap-2">
            {history.map((h) => (
              <li key={h._id}>
                <Link to={`/compare/${h.dishId}`} className="inline-flex min-h-[44px] items-center rounded-full bg-ms-paper px-5 text-sm font-medium text-ms-ink hover:bg-sage dark:hover:bg-white/10">
                  {h.query}<span className="ml-2 text-ms-slate">{h.locality}, {timeAgo(h.createdAt)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="container-wide"><BudgetFinder location={location} onNeedLocation={needLocation} /></div>
      <DiscoverStory />
      <Favourites categories={categories} />
      <CookStory />
      <ScoutStory />
      <div className="container-wide"><GroupPlannerCard /></div>
      <SmartTools location={location} user={user} sample={sample} onNeedLocation={needLocation} />

      <section aria-labelledby="how-h" className="container-wide">
        <H2 id="how-h">How it works</H2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-12">
          {STEPS.map(([t, d], i) => (
            <li key={t} className="ms-rise" style={{ '--d': `${i * 0.1}s` }}>
              <span className="font-display text-6xl leading-none text-brand" aria-hidden>{i + 1}</span>
              <h3 className="mt-3 text-lg font-semibold text-ms-ink">{t}</h3>
              <p className="mt-1.5 max-w-sm text-[15px] leading-relaxed text-ms-slate">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <div className="container-wide">
        <div className="flex flex-col items-start gap-4 border-t border-ms-border pt-8 sm:flex-row sm:items-center">
          <Puzzle className="h-8 w-8 shrink-0 text-leaf dark:text-sage" strokeWidth={1.5} aria-hidden />
          <p className="flex-1 text-[17px] leading-snug text-ms-ink">Already on a delivery website? <span className="text-ms-slate">The MealScout browser extension compares the dish you are looking at in one click.</span></p>
          <Link to="/extension" className="btn-outline min-h-[46px]">Get the extension</Link>
        </div>
      </div>
    </div>
  );
}
