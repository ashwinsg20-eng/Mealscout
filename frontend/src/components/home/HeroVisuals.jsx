// Logo mark, platform names and the small tool icons. Motion is CSS only ("ms-a-*" in index.css).
import { ArrowUpRight } from 'lucide-react';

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

export function PlatformMarks({ ids = PLATFORM_IDS, className = '' }) {
  return (
    <ul className={`flex flex-wrap gap-x-6 gap-y-1 sm:gap-x-8 ${className}`} aria-label="Platforms compared (open their sites in a new tab)">
      {ids.map((id) => {
        const [light, dark] = BADGE_COLORS[id] || ['#475569', '#CBD5E1'];
        const name = PLATFORM_NAMES[id] || id;
        const href = platformHomeUrl(id);
        if (!href) return null;
        return (
          <li key={id}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Open ${name}${id === 'toing' ? ' app listing' : ' website'} in a new tab`}
              className="group inline-flex min-h-[44px] items-center gap-1 text-xl font-bold tracking-tight text-[color:var(--ms-c)] dark:text-[color:var(--ms-cd)] sm:text-2xl"
              style={{ '--ms-c': light, '--ms-cd': dark }}
            >
              {name}
              <ArrowUpRight className="h-4 w-4 opacity-50 transition duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden />
            </a>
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
      <circle cx="24" cy="24" r="21" fill="#DCE7D5" />
      <circle cx="24" cy="24" r="14" fill="none" stroke="#287A4D" strokeWidth="1.5" opacity=".45" />
      <circle cx="24" cy="24" r="7" fill="none" stroke="#287A4D" strokeWidth="1.5" opacity=".6" />
      <g className="ms-a-radar">
        <path d="M24 24 L24 3 A21 21 0 0 1 42 13.5 Z" fill="#287A4D" opacity=".28" />
        <path d="M24 24 L24 3" stroke="#163D2B" strokeWidth="2" strokeLinecap="round" />
      </g>
      <circle cx="33" cy="15" r="2.6" fill="#FF641E" className="ms-a-sparkle" />
      <circle cx="16" cy="30" r="2" fill="#FF641E" className="ms-a-sparkle" style={{ animationDelay: '1.2s' }} />
      <circle cx="24" cy="24" r="2.4" fill="#163D2B" />
    </svg>
  );
}

export function XRayIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <path d="M11 5h26v38l-4.3-3-4.4 3-4.3-3-4.3 3-4.4-3L11 43Z" fill="#FAF8F2" stroke="#B93D06" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 13h16M16 19h10M16 25h13M16 31h8" stroke="#B93D06" strokeWidth="2" strokeLinecap="round" opacity=".55" />
      <path d="M30 31h3" stroke="#163D2B" strokeWidth="2.4" strokeLinecap="round" />
      <g className="ms-a-scan">
        <rect x="8" y="10" width="32" height="3" rx="1.5" fill="#287A4D" opacity=".75" />
        <rect x="8" y="13" width="32" height="6" fill="#287A4D" opacity=".12" />
      </g>
    </svg>
  );
}

export function MealMatchIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <circle cx="17" cy="27" r="11" fill="#FFE3D3" stroke="#B93D06" strokeWidth="1.6" />
      <circle cx="31" cy="27" r="11" fill="#DCE7D5" stroke="#287A4D" strokeWidth="1.6" fillOpacity=".85" />
      <path d="M20 27l3 3 6-6" fill="none" stroke="#163D2B" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      <path className="ms-a-sparkle" d="M38 4l1.6 4.4L44 10l-4.4 1.6L38 16l-1.6-4.4L32 10l4.4-1.6z" fill="#FF641E" />
      <path className="ms-a-sparkle" style={{ animationDelay: '1.4s' }} d="M10 6l1 2.8L13.8 10 11 11l-1 2.8L9 11 6.2 10 9 8.8z" fill="#FF641E" />
    </svg>
  );
}

export function MealLensIcon() {
  return (
    <svg viewBox="0 0 48 48" className="h-9 w-9" aria-hidden>
      <rect x="4" y="6" width="40" height="36" rx="8" fill="#F5F1E8" />
      <rect className="ms-a-bar" x="11" y="20" width="6" height="16" rx="2" fill="#163D2B" />
      <rect className="ms-a-bar" style={{ animationDelay: '.4s' }} x="21" y="13" width="6" height="23" rx="2" fill="#FF641E" />
      <rect className="ms-a-bar" style={{ animationDelay: '.8s' }} x="31" y="24" width="6" height="12" rx="2" fill="#287A4D" />
      <path d="M9 38h30" stroke="#68645A" strokeWidth="1.5" strokeLinecap="round" opacity=".5" />
    </svg>
  );
}
