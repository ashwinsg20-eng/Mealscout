// Smart Group Meal Planner visuals: SVG + CSS keyframes only (transform/opacity), all "ms-a-*"
// classes, so they stop under prefers-reduced-motion and pause off-screen (data-ms-paused).
import FoodArt from '../home/FoodArt.jsx';
import { useAnimatedNumber, prefersReducedMotion } from '../../hooks/useMotion.js';
import { inr } from '../../utils/format.js';

/** Row of person icons for the group size; diets shown as coloured badges. */
const DIET_COLORS = { veg: '#287A4D', nonveg: '#B91C1C', vegan: '#65A30D', jain: '#D97706', none: '#9DBF9F' };
export function PeopleRow({ members, max = 12 }) {
  const shown = members.slice(0, max);
  return (
    <div className="flex flex-wrap items-end justify-center gap-1" aria-hidden>
      {shown.map((m, i) => (
        <svg key={i} viewBox="0 0 24 30" className="ms-a-gp-pop h-8 w-[26px]" style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}>
          <circle cx="12" cy="8" r="6" fill={DIET_COLORS[m.diet] || DIET_COLORS.none} opacity=".9" />
          <path d="M2 29 q0 -13 10 -13 q10 0 10 13z" fill={DIET_COLORS[m.diet] || DIET_COLORS.none} opacity=".55" />
        </svg>
      ))}
      {members.length > max && <span className="ml-1 text-[13px] font-bold text-[#1E5B3C] dark:text-[#BFD4BC]">+{members.length - max}</span>}
    </div>
  );
}
export const DIET_SWATCH = DIET_COLORS;

/** Circular ring. `pct` 0–100+; tone: green / amber (≥ 90%) / red (over). */
export function BudgetRing({ pct, label, sub, size = 112, tone }) {
  const shown = useAnimatedNumber(Math.max(0, pct));
  const r = 44;
  const c = 2 * Math.PI * r;
  const t = tone || (pct > 100 ? 'red' : pct >= 90 ? 'amber' : 'green');
  const stroke = { green: '#287A4D', amber: '#D97706', red: '#DC2626', violet: '#1E5B3C' }[t];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" className="text-[#E6EDDF] dark:text-white/10" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={stroke} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, shown) / 100)} className="ms-ring-fill" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-bold leading-none text-[#191919] dark:text-white">{label ?? `${Math.round(shown)}%`}</span>
        {sub && <span className="mt-1 text-[13px] font-semibold leading-tight text-ms-slate dark:text-[#B3B8A9]">{sub}</span>}
      </div>
    </div>
  );
}

export function AnimatedRupees({ paise, className }) {
  const v = useAnimatedNumber(paise ?? 0);
  // whole rupees while animating, the exact amount (with paise) once settled
  return <span className={className}>{paise == null ? '—' : inr(Math.abs(v - paise) < 1 ? paise : Math.round(v / 100) * 100)}</span>;
}

/** "Negotiating" loader: plates hopping with sparkles. */
export function GenerateLoader({ label = 'Negotiating the best combination…' }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center" role="status" aria-live="polite">
      <div className="flex items-end gap-3" aria-hidden>
        {['pizza', 'biryani', 'burgers'].map((f, i) => (
          <div key={f} className="ms-a-gp-bounce" style={{ animationDelay: `${i * 0.15}s` }}>
            <FoodArt name={f} className="h-12 w-12" />
          </div>
        ))}
      </div>
      <p className="text-sm font-semibold text-[#1E5B3C] dark:text-[#BFD4BC]">{label}</p>
      <p className="text-[13px] text-ms-slate dark:text-[#B3B8A9]">Checking diets, servings, every platform’s fees and coupons</p>
    </div>
  );
}

/** Small confetti burst (skipped entirely under reduced motion). */
export function Confetti({ show }) {
  if (!show || prefersReducedMotion()) return null;
  const colors = ['#1E5B3C', '#9DBF9F', '#FF641E', '#DCE7D5', '#FFD0AA', '#287A4D'];
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-0" aria-hidden>
      {Array.from({ length: 28 }, (_, i) => (
        <i
          key={i}
          className="ms-a-gp-confetti absolute block h-2.5 w-1.5 rounded-sm"
          style={{ left: `${(i * 37) % 100}%`, background: colors[i % colors.length], '--dx': `${((i * 53) % 120) - 60}px`, '--rot': `${360 + ((i * 97) % 360)}deg`, '--dur': `${1.4 + ((i * 7) % 10) / 10}s`, '--delay': `${(i % 7) * 0.05}s` }}
        />
      ))}
    </div>
  );
}
