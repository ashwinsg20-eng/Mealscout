import GroupPlannerCard from '../components/group/GroupPlannerCard.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { MapPin, Sparkles, Receipt, Puzzle, ArrowRight, Loader2, Lock } from 'lucide-react';
import SearchBar from '../components/SearchBar.jsx';
import FoodArt, { hasFoodArt } from '../components/home/FoodArt.jsx';
import { DemoPill, FoodComposition, PlatformMarks, PLATFORM_IDS, RadarIcon, XRayIcon, MealMatchIcon, MealLensIcon } from '../components/home/HeroVisuals.jsx';
import { api, locParams, isServerDown, errMsg } from '../services/api.js';
import { useLocationCtx } from '../context/LocationContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { Stars, DietDot, Skeleton, Section } from '../components/ui.jsx';
import { inr, CATEGORY_EMOJI, platformName, timeAgo } from '../utils/format.js';

const FEATURED_CATEGORIES = ['biryani', 'pizza', 'burgers', 'momos', 'chinese', 'south indian', 'north indian', 'desserts', 'beverages', 'rolls', 'thali', 'sandwiches'];
const CATEGORY_LABEL = { burgers: 'Burger' };
const PASTELS = { biryani: '#FFE4C7', pizza: '#FFE8A9', burgers: '#FFDDCE', momos: '#E4EDCF' };
const PASTEL_CYCLE = ['#FFE4C7', '#FFE8A9', '#FFDDCE', '#E4EDCF'];

const BUDGET_MIN = 50;
const BUDGET_MAX = 1000;

export function DealCard({ d }) {
  return (
    <Link to={`/compare/${d.dishId}?restaurantId=${d.restaurantId}`} className="card group flex flex-col gap-2 p-4 transition hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2">
          <DietDot type={d.foodType} />
          <div>
            <p className="font-semibold leading-tight group-hover:text-brand-700">{d.dishName}</p>
            <p className="muted text-xs">{d.outletName} · {d.distanceKm} km</p>
          </div>
        </div>
        <span className="text-2xl" aria-hidden>{CATEGORY_EMOJI[d.category] || '🍽️'}</span>
      </div>
      <div className="mt-auto flex items-end justify-between">
        <div>
          <p className="text-lg font-extrabold">{inr(d.finalPaise)}</p>
          <p className="muted text-xs">final on {platformName(d.platformId)}{d.quantity > 1 ? ` · for ${d.quantity}` : ''}</p>
        </div>
        <div className="text-right text-xs">
          <Stars value={d.rating} />
          <p className="muted">~{d.etaMinutes} min</p>
        </div>
      </div>
      {d.tags?.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {d.tags.slice(0, 3).map((t) => (
            <span key={t} className="chip border-save/30 bg-save-50 text-save-700">{t}</span>
          ))}
        </div>
      )}
    </Link>
  );
}

const H2 = ({ id, children }) => (
  <h2 id={id} className="text-[17px] font-bold tracking-tight text-ms-ink sm:text-xl">
    {children}
  </h2>
);

/* ---------------- Smart Budget Finder ---------------- */
const BUDGET_START = 250;
const budgetFraction = (v) => (v - BUDGET_MIN) / (BUDGET_MAX - BUDGET_MIN);
const budgetLabel = (v) => `₹${v.toLocaleString('en-IN')}`;

// Slider performance: while dragging, the value, the lime fill (--ms-p) and the ₹ readout are
// written straight to the DOM from the native input event: no React render per move, so the
// thumb tracks the pointer every frame. React state (`budget`) is committed once, on release
// (or 350 ms after the last key press), and only that commit triggers the meal-count request.
function BudgetFinder({ location, onNeedLocation }) {
  const [budget, setBudget] = useState(BUDGET_START); // committed value
  const live = useRef(BUDGET_START);
  const inputRef = useRef(null);
  const outRef = useRef(null);
  const nav = useNavigate();
  const [count, setCount] = useState({ state: 'idle' });
  const [attempt, setAttempt] = useState(0); // bump to re-run the meal-count check (Retry / server back up)
  useEffect(() => {
    const again = () => setAttempt((a) => a + 1);
    window.addEventListener('ms:server-up', again);
    return () => window.removeEventListener('ms:server-up', again);
  }, []);

  useEffect(() => {
    const el = inputRef.current;
    let keyTimer = 0;
    let viaKeys = false;
    const paint = () => {
      const v = Number(el.value);
      live.current = v;
      el.style.setProperty('--ms-p', String(budgetFraction(v)));
      el.setAttribute('aria-valuetext', `${budgetLabel(v)} final bill`);
      if (outRef.current) outRef.current.textContent = budgetLabel(v);
    };
    const commit = () => {
      clearTimeout(keyTimer);
      setBudget(live.current); // no-op render if unchanged
    };
    const endDrag = () => {
      el.classList.remove('is-dragging');
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
      commit();
    };
    const onDown = () => {
      viaKeys = false;
      el.classList.add('is-dragging');
      window.addEventListener('pointerup', endDrag);
      window.addEventListener('pointercancel', endDrag);
    };
    const onKey = () => {
      viaKeys = true;
    };
    // 'change' = the browser's commit (pointer release, or each key press): keys are debounced
    const onChange = () => {
      if (!viaKeys) return commit();
      clearTimeout(keyTimer);
      keyTimer = setTimeout(commit, 350);
    };
    paint();
    el.addEventListener('input', paint);
    el.addEventListener('change', onChange);
    el.addEventListener('pointerdown', onDown);
    el.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(keyTimer);
      el.removeEventListener('input', paint);
      el.removeEventListener('change', onChange);
      el.removeEventListener('pointerdown', onDown);
      el.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerup', endDrag);
      window.removeEventListener('pointercancel', endDrag);
    };
  }, []);

  // Live count of meals whose FINAL payable bill (fees, taxes, best eligible coupon) fits the budget.
  useEffect(() => {
    if (!location) {
      setCount({ state: 'idle' });
      return undefined;
    }
    let alive = true;
    setCount((c) => ({ ...c, state: 'loading' }));
    api
      .get('/deals', { params: { ...locParams(location), budget, limit: 60 } })
      .then((r) => alive && setCount({ state: 'ok', n: r.data.deals.length }))
      .catch((e) => alive && setCount({ state: 'error', down: isServerDown(e), msg: errMsg(e, 'Could not check meals right now') }));
    return () => {
      alive = false;
    };
  }, [budget, location, attempt]);

  const status =
    !location ? 'Set a delivery location to check meals near you.'
    : count.state === 'loading' ? `Checking meals near ${location.label}…`
    : count.state === 'error' ? (count.down ? 'MealScout server is not running. Start the backend; this re-checks automatically.' : `${count.msg.replace(/[.!?]*$/, '')}.`)
    : count.state === 'ok' ? (count.n ? `${count.n >= 60 ? '60+' : count.n} meal${count.n === 1 ? '' : 's'} near ${location.label} fit, after fees & coupons` : `No meals fit ₹${budget} near ${location.label} yet. Try a higher budget.`)
    : '';

  const go = () => {
    if (!location) return onNeedLocation();
    const v = live.current; // the value on screen, even if not yet committed
    setBudget(v);
    nav(`/deals?budget=${v}`);
  };

  return (
    <section aria-labelledby="budget-h" className="rounded-[18px] bg-[linear-gradient(125deg,#123D30,#24654A)] p-[17px] text-white shadow-[0_14px_30px_-14px_rgba(18,61,48,0.65)]">
      <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#BEF264]">Smart Budget Finder</p>
      <h2 id="budget-h" className="mt-1 text-[21px] font-bold leading-tight tracking-tight">What&rsquo;s your budget?</h2>
      <div className="mt-2 flex items-end justify-between gap-3">
        <label htmlFor="ms-budget" className="text-[13px] text-white/80">Find meals within</label>
        {/* fixed width (fits ₹1,000) + tabular digits: no layout shift as the amount changes */}
        <output ref={outRef} htmlFor="ms-budget" className="inline-block min-w-[6ch] text-right text-[25px] font-extrabold leading-none tracking-tight tabular-nums">
          {budgetLabel(BUDGET_START)}
        </output>
      </div>
      <input
        ref={inputRef}
        id="ms-budget"
        type="range"
        min={BUDGET_MIN}
        max={BUDGET_MAX}
        step={1}
        defaultValue={BUDGET_START}
        className="ms-range ms-range-budget mt-2"
        style={{ '--ms-p': budgetFraction(BUDGET_START) }}
        aria-valuetext={`${budgetLabel(BUDGET_START)} final bill`}
      />
      <div className="flex justify-between text-[11px] font-medium text-white/65" aria-hidden>
        <span>₹{BUDGET_MIN}</span>
        <span>₹1,000</span>
      </div>
      <p className="mt-2 flex min-h-[18px] items-center gap-1.5 text-[11.5px] text-white/85" aria-live="polite">
        {count.state === 'loading' && <Loader2 className="h-3 w-3 animate-spin" aria-hidden />}
        {status}
        {count.state === 'error' && (
          <button type="button" onClick={() => setAttempt((a) => a + 1)} className="ms-tap ml-1 font-bold text-[#D9F99D] underline underline-offset-2">
            Retry
          </button>
        )}
      </p>
      <button onClick={go} className="ms-tap mt-3 flex min-h-[46px] w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#D9F99D] text-[15px] font-bold text-[#163D2B] shadow-[0_6px_16px_-8px_rgba(217,249,157,0.8)] hover:brightness-105">
        Find meals for me <span aria-hidden>→</span>
      </button>
    </section>
  );
}

/* ---------------- Explore your favourites ---------------- */
function Favourites({ categories }) {
  return (
    <section aria-labelledby="fav-h">
      <H2 id="fav-h">Explore your favourites</H2>
      <div className="-mx-4 mt-3 overflow-x-auto scroll-smooth px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
        <ul className="grid auto-cols-[calc((100%-2.25rem)/4.35)] grid-flow-col gap-3 sm:auto-cols-auto sm:grid-flow-row sm:grid-cols-6 lg:grid-cols-8" aria-busy={!categories}>
          {!categories
            ? Array.from({ length: 6 }, (_, i) => (
                <li key={i} className="flex flex-col items-center gap-2" aria-hidden>
                  <span className="h-16 w-16 animate-pulse rounded-full bg-[#F1E6DA] dark:bg-[#1F2D26]" />
                  <span className="h-2.5 w-12 animate-pulse rounded bg-[#F1E6DA] dark:bg-[#1F2D26]" />
                </li>
              ))
            : categories.map((c, i) => (
                <li key={c} className="ms-a-pop" style={{ animationDelay: `${Math.min(i, 10) * 0.035}s` }}>
                  <Link to={`/search?category=${encodeURIComponent(c)}`} className="ms-tap group flex flex-col items-center gap-1.5 rounded-2xl text-center">
                    <span
                      className="flex h-16 w-16 items-center justify-center rounded-full ring-1 ring-black/[0.03] transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-md dark:ring-white/5 sm:h-20 sm:w-20"
                      style={{ background: `color-mix(in srgb, ${PASTELS[c] || PASTEL_CYCLE[i % 4]} var(--ms-pastel-mix, 100%), transparent)` }}
                    >
                      {hasFoodArt(c) ? (
                        <FoodArt name={c} className="h-10 w-10 transition-transform duration-300 ease-out motion-safe:group-hover:scale-110 sm:h-12 sm:w-12" />
                      ) : (
                        <span className="text-3xl" aria-hidden>{CATEGORY_EMOJI[c] || '🍽️'}</span>
                      )}
                    </span>
                    <span className="text-xs font-semibold leading-tight text-ms-ink sm:text-sm">{CATEGORY_LABEL[c] || c.replace(/\b\w/g, (m) => m.toUpperCase())}</span>
                  </Link>
                </li>
              ))}
        </ul>
        {categories?.length === 0 && <p className="text-sm text-ms-slate">Categories are unavailable right now. You can still search above.</p>}
      </div>
    </section>
  );
}

/* ---------------- Smart Food Tools ---------------- */
function ToolCard({ icon: Icon, title, text, status, to, onClick, locked }) {
  const cls = 'ms-tap group relative flex h-full flex-col rounded-2xl border border-ms-border bg-ms-card p-3 text-left transition hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-14px_rgba(167,76,21,0.35)]';
  const body = (
    <>
      <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFFAF4] ring-1 ring-ms-border dark:bg-white/5">
        <Icon />
      </span>
      <span className="mt-2 text-sm font-bold text-ms-ink">{title}</span>
      <span className="mt-0.5 text-xs leading-snug text-ms-slate">{text}</span>
      {status && (
        <span className="mt-2 inline-flex items-center gap-1 text-[10.5px] font-semibold text-ms-accent">
          {locked && <Lock className="h-3 w-3" aria-hidden />}
          {status}
        </span>
      )}
    </>
  );
  return to ? <Link to={to} className={cls}>{body}</Link> : <button type="button" onClick={onClick} className={cls}>{body}</button>;
}

function SmartTools({ location, user, sample, onNeedLocation }) {
  // Bill X-Ray and AI Meal Match open a real comparison: the cheapest nearby deal loaded below.
  const xrayTo = sample ? `/compare/${sample.dishId}?restaurantId=${sample.restaurantId}&xray=1` : null;
  const matchTo = sample ? `/compare/${sample.dishId}?restaurantId=${sample.restaurantId}#alternatives` : null;
  return (
    <section aria-labelledby="tools-h">
      <H2 id="tools-h">Your smart food tools</H2>
      <div className="mt-3 grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <ToolCard icon={RadarIcon} title="Deal Radar" text="Spot better food deals" to="/deals" status={location ? `Scanning ${location.label}` : 'Uses your location'} />
        {xrayTo ? (
          <ToolCard icon={XRayIcon} title="Bill X-Ray" text="See every hidden cost" to={xrayTo} status={`Open: ${sample.dishName}`} />
        ) : (
          <ToolCard icon={XRayIcon} title="Bill X-Ray" text="See every hidden cost" onClick={onNeedLocation} status={location ? 'Loading a nearby bill…' : 'Set location to start'} />
        )}
        {matchTo ? (
          <ToolCard icon={MealMatchIcon} title="AI Meal Match" text="Find cheaper alternatives" to={matchTo} status={`Matches for ${sample.dishName}`} />
        ) : (
          <ToolCard icon={MealMatchIcon} title="AI Meal Match" text="Find cheaper alternatives" onClick={onNeedLocation} status={location ? 'Loading a nearby dish…' : 'Set location to start'} />
        )}
        <ToolCard icon={MealLensIcon} title="Meal Lens" text="Understand your spending" to="/meal-lens" status={user ? 'Your spending analytics' : 'Sign in to use'} locked={!user} />
      </div>
    </section>
  );
}

/* ================================================================== */
export default function Home() {
  const { location, setPickerOpen } = useLocationCtx();
  const { user } = useAuth();
  const { dataMode } = useOutletContext() || {};
  const [cats, setCats] = useState(null); // null = loading, [] = unavailable
  const [deals, setDeals] = useState(null);
  const [recs, setRecs] = useState(null);
  const [history, setHistory] = useState([]);

  useEffect(() => {
    api.get('/foods/categories').then((r) => setCats(r.data.categories)).catch(() => setCats([]));
  }, []);
  useEffect(() => {
    if (!location) return;
    setDeals(null);
    api.get('/deals', { params: { ...locParams(location), budget: 200, limit: 8 } }).then((r) => setDeals(r.data.deals)).catch(() => setDeals([]));
    api.post('/recommendations', { location: locParams(location) }).then((r) => setRecs(r.data)).catch(() => setRecs(null));
  }, [location, user]);
  useEffect(() => {
    if (user) api.get('/users/history').then((r) => setHistory(r.data.history.filter((h) => h.kind === 'comparison').slice(0, 4))).catch(() => {});
  }, [user]);

  // Pause looping hero animations when scrolled out of view or the tab is hidden.
  const motionRef = useRef(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const el = motionRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    let visible = true;
    const sync = () => setPaused(!visible || document.hidden);
    const io = new IntersectionObserver(([e]) => ((visible = e.isIntersecting), sync()), { threshold: 0 });
    io.observe(el);
    document.addEventListener('visibilitychange', sync);
    return () => (io.disconnect(), document.removeEventListener('visibilitychange', sync));
  }, []);

  const categories = useMemo(() => {
    if (!cats) return null;
    const have = new Set(cats.map((c) => c.category));
    return [...FEATURED_CATEGORIES.filter((c) => have.has(c)), ...cats.map((c) => c.category).filter((c) => !FEATURED_CATEGORIES.includes(c))];
  }, [cats]);
  const needLocation = () => setPickerOpen(true);

  return (
    <div className="bg-ms-ivory">
      {/* Sunset hero: pulled up behind the transparent home header (see MainLayout) */}
      <section ref={motionRef} data-ms-paused={paused ? 'true' : 'false'} className="ms-hero relative -mt-14 px-4 pb-5 pt-[calc(3.5rem+6px)] text-center sm:-mt-16 sm:px-6 sm:pb-9 sm:pt-[calc(4rem+12px)]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-[30px]" aria-hidden>
          <div className="absolute -right-10 top-10 h-40 w-40 rounded-full bg-white/30 blur-3xl dark:bg-amber-300/10" />
          <div className="absolute -left-12 bottom-6 h-36 w-36 rounded-full bg-[#FFF2A9]/40 blur-3xl dark:bg-orange-400/10" />
        </div>
        <div className="relative mx-auto max-w-xl">
          {dataMode === 'demo' && (
            <div className="mb-3">
              <DemoPill />
            </div>
          )}
          <FoodComposition />
          <h1 className="ms-a-fade-up mt-3 text-[32px] font-extrabold leading-[1.12] tracking-[-1.2px] sm:text-5xl sm:tracking-[-1.8px]" style={{ animationDelay: '.1s' }}>
            <span className="block text-[#19251E] dark:text-[#F5F1EA]">Crave more.</span>
            <span className="block text-[#B83C0A] dark:text-[#FDBA74]">Spend less.</span>
          </h1>
          <p className="ms-a-fade-up mt-1.5 text-[13px] font-medium text-[#6B4A33] dark:text-[#E7D9C8] sm:text-base" style={{ animationDelay: '.18s' }}>
            Your cravings meet smarter savings.
          </p>
          <div className="ms-a-fade-up relative z-20 mx-auto mt-4 max-w-lg text-left" style={{ animationDelay: '.26s' }}>
            <SearchBar large hero />
          </div>
          <div className="mt-3.5">
            <PlatformMarks ids={PLATFORM_IDS} />
          </div>
        </div>
      </section>

      <div className="container-page max-w-3xl space-y-6 pb-8 pt-4 sm:space-y-8 sm:pt-4 lg:max-w-5xl">
        <BudgetFinder location={location} onNeedLocation={needLocation} />
        <GroupPlannerCard />
        <Favourites categories={categories} />
        <SmartTools location={location} user={user} sample={deals?.[0]} onNeedLocation={needLocation} />

        {!location && (
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-ms-border bg-ms-card p-4 sm:flex-row sm:items-center">
            <MapPin className="h-7 w-7 text-[#B83C0A] dark:text-[#FDBA74]" aria-hidden />
            <div className="flex-1">
              <p className="font-semibold text-ms-ink">Where should we deliver?</p>
              <p className="text-sm text-ms-slate">Prices, fees and availability depend on location. Use GPS or pick a locality.</p>
            </div>
            <button className="ms-tap min-h-[44px] rounded-[10px] bg-ms-forest px-4 text-sm font-bold text-white dark:bg-ms-lime dark:text-[#163D2B]" onClick={needLocation}>Set location</button>
          </div>
        )}

        {location && (
          <Section title={recs?.personalized ? 'Recommended for you' : 'Popular near you'} action={<span className="muted text-xs">{recs?.method}</span>}>
            {!recs ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-36" />)}</div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {recs.recommendations.slice(0, 8).map((d) => (
                  <div key={d.listingId} className="relative">
                    <DealCard d={d} />
                    <p className="muted px-2 pt-1 text-[11px]">{d.reasons?.join(' · ')}</p>
                  </div>
                ))}
              </div>
            )}
          </Section>
        )}

        {location && (
          <Section title="Nearby deals under ₹200" action={<Link to="/deals" className="text-sm font-semibold text-[#B83C0A] dark:text-[#FDBA74]">See all deals <ArrowRight className="inline h-4 w-4" /></Link>}>
            {!deals ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-36" />)}</div>
            ) : deals.length ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{deals.map((d) => <DealCard key={d.listingId} d={d} />)}</div>
            ) : (
              <p className="muted text-sm">No deals under ₹200 found near {location.label}.</p>
            )}
          </Section>
        )}

        {history.length > 0 && (
          <Section title="Your recent comparisons">
            <div className="flex flex-wrap gap-2">
              {history.map((h) => (
                <Link key={h._id} to={`/compare/${h.dishId}`} className="chip border-gray-300 bg-white py-2 hover:border-brand dark:bg-gray-900">
                  {h.query} · {h.locality} · {timeAgo(h.createdAt)}
                </Link>
              ))}
            </div>
          </Section>
        )}

        <Section title="How MealScout works">
          <div className="grid gap-3 md:grid-cols-3">
            {[
              [MapPin, '1. Set location', 'GPS (with permission) or locality / PIN. We find outlets near you and estimate serviceability.'],
              [Sparkles, '2. AI matches dishes', 'Fuzzy + semantic matching finds the same dish across platforms, even with typos, and never mixes veg with non-veg or half with full.'],
              [Receipt, '3. Compare the full bill', 'Item + delivery + platform + packaging + tax − best eligible coupon, ranked by price, rating and delivery time.'],
            ].map(([Icon, t, d]) => (
              <div key={t} className="card p-4">
                <Icon className="h-6 w-6 text-[#B83C0A] dark:text-[#FDBA74]" />
                <p className="mt-2 font-semibold">{t}</p>
                <p className="muted mt-1 text-sm">{d}</p>
              </div>
            ))}
          </div>
        </Section>

        <div className="card flex flex-col items-start gap-4 bg-ms-forest p-5 text-white dark:bg-[#16231D] md:flex-row md:items-center">
          <Puzzle className="h-9 w-9 text-[#D9F99D]" />
          <div className="flex-1">
            <p className="text-lg font-bold">MealScout browser extension</p>
            <p className="text-sm text-white/75">Compare from a food page on supported delivery websites in one click. Manifest V3, minimal permissions.</p>
          </div>
          <Link to="/extension" className="ms-tap inline-flex min-h-[44px] items-center rounded-[10px] bg-[#D9F99D] px-4 text-sm font-bold text-[#163D2B]">Get the extension</Link>
        </div>
      </div>
    </div>
  );
}
