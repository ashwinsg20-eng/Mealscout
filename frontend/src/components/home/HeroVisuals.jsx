// Home (Smart Discovery) visuals. All motion is CSS keyframes in index.css ("ms-a-*"):
// transform/opacity only, disabled under prefers-reduced-motion, paused when the hero is
// off-screen or the tab is hidden (see Home.jsx).
import { Link } from 'react-router-dom';
import { Info, ExternalLink } from 'lucide-react';
import FoodArt from './FoodArt.jsx';

/* ---------- Animated MealScout mark (same geometry and colours as /icons/icon.svg) ---------- */
export function AnimatedLogoMark({ className = 'h-16 w-16' }) {
  return (
    <svg viewBox="0 0 512 512" className={`ms-a-logo-in ${className}`} aria-hidden="true" focusable="false">
      <rect width="512" height="512" rx="112" fill="#F97316" />
      <g className="ms-a-lens">
        <circle cx="232" cy="228" r="112" fill="none" stroke="#fff" strokeWidth="40" />
        <path d="M314 312l96 96" stroke="#fff" strokeWidth="44" strokeLinecap="round" />
        <path d="M184 196c0 30 20 46 48 46s48-16 48-46" fill="none" stroke="#fff" strokeWidth="26" strokeLinecap="round" />
        <path d="M196 268h72" stroke="#16A34A" strokeWidth="26" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/* ---------- Compact demo disclaimer (links to the full disclaimer) ---------- */
export function DemoPill() {
  return (
    <Link
      to="/disclaimer"
      className="ms-tap inline-flex min-h-[28px] items-center gap-1.5 rounded-full bg-white/55 px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#6B3410] ring-1 ring-white/70 backdrop-blur-sm dark:bg-white/10 dark:text-[#FDBA74] dark:ring-white/10"
      aria-label="Demo mode: restaurants, prices, fees, coupons and ratings are simulated, not live platform data. Read the full disclaimer."
    >
      <Info className="h-3 w-3" aria-hidden />
      Demo mode · Simulated data
    </Link>
  );
}

/* ---------- Sparkle ---------- */
function Sparkle({ className, delay = 0, color = '#FFFFFF' }) {
  return (
    <svg viewBox="0 0 20 20" className={`absolute ${className}`} aria-hidden>
      <path className="ms-a-sparkle" style={{ animationDelay: `${delay}s` }} d="M10 0l2.2 7.8L20 10l-7.8 2.2L10 20l-2.2-7.8L0 10l7.8-2.2z" fill={color} />
    </svg>
  );
}

/* ---------- Food composition: pizza (54) · burger (73, centre) · biryani (54) + sparkles ---------- */
const FOODS = [
  ['pizza', 'h-[54px] w-[54px]', '0s', 'mb-1'],
  ['burgers', 'h-[73px] w-[73px]', '-1.2s', ''],
  ['biryani', 'h-[54px] w-[54px]', '-2.4s', 'mb-1'],
];

export function FoodComposition() {
  return (
    <div className="relative mx-auto flex w-max items-end justify-center gap-4 px-6 sm:gap-6" aria-hidden>
      <Sparkle className="-left-1 top-1 h-3 w-3" delay={0.2} />
      <Sparkle className="left-[38%] -top-2 h-2.5 w-2.5" delay={1.4} color="#FFF2A9" />
      <Sparkle className="-right-1 top-3 h-3.5 w-3.5" delay={0.8} />
      <Sparkle className="right-[30%] bottom-0 h-2 w-2" delay={2.1} color="#FFF2A9" />
      {FOODS.map(([name, size, delay, offset]) => (
        <div key={name} className={offset}>
          <div className="ms-a-food" style={{ animationDelay: delay }}>
            <FoodArt name={name} className={`${size} drop-shadow-[0_8px_8px_rgba(167,76,21,0.22)]`} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- Platform badges (brand-name text; official logos only with permission) ---------- */
export const PLATFORM_IDS = ['swiggy', 'zomato', 'eatclub', 'eatsure', 'toing'];
// Official destinations, verified 7 Dec 2026. Plain static links, so they work with the backend
// offline and without signing in. Toing (by Swiggy, seller Bundl Technologies) has no public
// ordering website, so it opens its official app listing: App Store on Apple devices, else Google Play.
const TOING_PLAY = 'https://play.google.com/store/apps/details?id=in.swiggy.android.toing';
const TOING_APP_STORE = 'https://apps.apple.com/in/app/id6748918399';
const isAppleDevice = () => {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
};
export function platformHomeUrl(id) {
  const urls = { swiggy: 'https://www.swiggy.com/', zomato: 'https://www.zomato.com/', eatclub: 'https://eatclub.in/', eatsure: 'https://www.eatsure.com/' };
  if (id === 'toing') return isAppleDevice() ? TOING_APP_STORE : TOING_PLAY;
  return urls[id] || null;
}
const PLATFORM_NAMES = { swiggy: 'Swiggy', zomato: 'Zomato', eatclub: 'EatClub', eatsure: 'EatSure', toing: 'Toing' };
// [light text (spec), dark-theme text]
const BADGE_COLORS = {
  swiggy: ['#C65B00', '#FDBA74'],
  zomato: ['#D7283C', '#FCA5A5'],
  eatclub: ['#7043B7', '#C4B5FD'],
  eatsure: ['#087A98', '#67E8F9'],
  toing: ['#087C68', '#5EEAD4'],
};

export function PlatformMarks({ ids = PLATFORM_IDS }) {
  return (
    <ul className="flex flex-wrap justify-center gap-1.5 min-[390px]:gap-2" aria-label="Platforms compared (open their sites in a new tab)">
      {ids.map((id, i) => {
        const [light, dark] = BADGE_COLORS[id] || ['#475569', '#CBD5E1'];
        const name = PLATFORM_NAMES[id] || id;
        const href = platformHomeUrl(id);
        if (!href) return null;
        return (
          <li key={id} className="ms-a-pop" style={{ animationDelay: `${0.25 + i * 0.07}s` }}>
            <div className="ms-a-float-sm" style={{ '--ms-dur': `${4.4 + i * 0.4}s`, '--ms-delay': `${i * 0.3}s`, '--ms-rot': '0deg' }}>
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Open ${name}${id === 'toing' ? ' app listing' : ' website'} in a new tab`}
                title={`Open ${name} (new tab)`}
                className="ms-platform relative inline-flex select-none items-center rounded-lg sm:gap-1 border border-white/80 bg-white/75 px-2 py-1 text-[12px] font-extrabold tracking-tight text-[color:var(--ms-c)] dark:border-white/10 dark:bg-white/[0.07] dark:text-[color:var(--ms-cd)] min-[375px]:px-2.5 min-[390px]:text-[12.5px] sm:px-3 sm:py-1.5 sm:text-sm"
                style={{ '--ms-c': light, '--ms-cd': dark, '--ms-accent': light }}
              >
                {name}
                {/* phones: a small corner indicator (keeps the one-row badge layout); sm+: inline beside the name */}
                <span className="pointer-events-none absolute -right-1 -top-1 grid h-[15px] w-[15px] place-items-center rounded-full border border-white/80 bg-white shadow-sm dark:border-white/10 dark:bg-[#26221F] sm:static sm:h-auto sm:w-auto sm:border-0 sm:bg-transparent sm:shadow-none sm:dark:bg-transparent" aria-hidden>
                  <ExternalLink className="h-[9px] w-[9px] opacity-80 sm:h-3 sm:w-3 sm:opacity-70" strokeWidth={2.8} />
                </span>
              </a>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Smart Food Tools icons (animated) ---------- */
export function RadarIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <circle cx="24" cy="24" r="21" fill="#E4EDCF" />
      <circle cx="24" cy="24" r="14" fill="none" stroke="#24654A" strokeWidth="1.5" opacity=".45" />
      <circle cx="24" cy="24" r="7" fill="none" stroke="#24654A" strokeWidth="1.5" opacity=".6" />
      <g className="ms-a-radar">
        <path d="M24 24 L24 3 A21 21 0 0 1 42 13.5 Z" fill="#24654A" opacity=".28" />
        <path d="M24 24 L24 3" stroke="#183F32" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="33" cy="15" r="2.6" fill="#F97316" className="ms-a-sparkle" />
      <circle cx="16" cy="30" r="2" fill="#F97316" className="ms-a-sparkle" style={{ animationDelay: '1.2s' }} />
      <circle cx="24" cy="24" r="2.4" fill="#183F32" />
    </svg>
  );
}

export function XRayIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <path d="M11 5h26v38l-4.3-3-4.4 3-4.3-3-4.3 3-4.4-3L11 43Z" fill="#FFF7ED" stroke="#B83C0A" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 13h16M16 19h10M16 25h13M16 31h8" stroke="#C2410C" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <path d="M30 31h3" stroke="#183F32" strokeWidth="2.4" strokeLinecap="round" />
      <g className="ms-a-scan">
        <rect x="8" y="10" width="32" height="3" rx="1.5" fill="#24654A" opacity=".75" />
        <rect x="8" y="13" width="32" height="6" fill="#24654A" opacity=".12" />
      </g>
    </svg>
  );
}

export function MealMatchIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <circle cx="17" cy="27" r="11" fill="#FFE4C7" stroke="#C2410C" strokeWidth="1.6" />
      <circle cx="31" cy="27" r="11" fill="#E4EDCF" stroke="#24654A" strokeWidth="1.6" fillOpacity=".85" />
      <path d="M20 27l3 3 6-6" fill="none" stroke="#183F32" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ms-a-sparkle" d="M38 4l1.6 4.4L44 10l-4.4 1.6L38 16l-1.6-4.4L32 10l4.4-1.6z" fill="#F59E0B" />
      <path className="ms-a-sparkle" style={{ animationDelay: '1.4s' }} d="M10 6l1 2.8L13.8 10 11 11l-1 2.8L9 11 6.2 10 9 8.8z" fill="#F97316" />
    </svg>
  );
}

export function MealLensIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <rect x="4" y="6" width="40" height="36" rx="8" fill="#EDE9FE" />
      <rect className="ms-a-bar" x="11" y="20" width="6" height="16" rx="2" fill="#7043B7" />
      <rect className="ms-a-bar" style={{ animationDelay: '.4s' }} x="21" y="13" width="6" height="23" rx="2" fill="#F97316" />
      <rect className="ms-a-bar" style={{ animationDelay: '.8s' }} x="31" y="24" width="6" height="12" rx="2" fill="#24654A" />
      <path d="M9 38h30" stroke="#64748B" strokeWidth="1.5" strokeLinecap="round" opacity=".5" />
    </svg>
  );
}
