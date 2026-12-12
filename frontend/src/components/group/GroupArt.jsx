// Smart Group Meal Planner visuals: SVG + CSS keyframes only (transform/opacity), all "ms-a-*"
// classes, so they stop under prefers-reduced-motion and pause off-screen (data-ms-paused).
import FoodArt from '../home/FoodArt.jsx';
import { useAnimatedNumber, prefersReducedMotion } from '../../hooks/useMotion.js';
import { inr } from '../../utils/format.js';

const PEOPLE = [
  // x, headY, skin, hair, shirt, hairStyle, delay
  [34, 50, '#F2C9A0', '#2B1D14', '#A78BFA', 'bun', '0s'],
  [78, 44, '#C68A5E', '#1E1410', '#F97316', 'short', '-0.8s'],
  [122, 45, '#8D5A3B', '#120C09', '#183F32', 'curly', '-1.6s'],
  [166, 50, '#E8B48A', '#5A3420', '#EC4899', 'long', '-2.4s'],
];

function Person({ x, y, skin, hair, shirt, style, delay }) {
  return (
    <g className="ms-a-gp-person" style={{ animationDelay: delay }}>
      {/* shoulders */}
      <path d={`M${x - 19} ${y + 44} q0 -22 19 -22 q19 0 19 22 z`} fill={shirt} />
      <path d={`M${x - 5} ${y + 22} l5 6 l5 -6`} fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.6" strokeLinecap="round" />
      {/* neck + head */}
      <rect x={x - 4} y={y + 10} width="8" height="8" rx="3" fill={skin} />
      <circle cx={x} cy={y} r="12.5" fill={skin} />
      {style === 'bun' && <><circle cx={x} cy={y - 14} r="5.5" fill={hair} /><path d={`M${x - 12.5} ${y - 1} a12.5 12.5 0 0 1 25 0 q-5 -7 -12.5 -7 q-7.5 0 -12.5 7z`} fill={hair} /></>}
      {style === 'short' && <path d={`M${x - 12.5} ${y - 1} a12.5 12.5 0 0 1 25 0 q-3 -4 -8 -5 q-6 4 -17 5z`} fill={hair} />}
      {style === 'curly' && <path d={`M${x - 13} ${y - 2} q-2 -9 5 -12 q3 -5 8 -3 q5 -3 9 1 q7 2 5 13 q-4 -6 -13 -6 q-9 0 -14 7z`} fill={hair} />}
      {style === 'long' && <path d={`M${x - 13} ${y + 10} q-2 -12 0 -15 a13 13 0 0 1 26 0 q2 3 0 15 q-2 -10 -4 -14 q-9 -2 -18 0 q-2 4 -4 14z`} fill={hair} />}
      {/* face */}
      <circle cx={x - 4} cy={y + 1} r="1.4" fill="#2B1D14" />
      <circle cx={x + 4} cy={y + 1} r="1.4" fill="#2B1D14" />
      <path d={`M${x - 4} ${y + 5.5} q4 3.5 8 0`} fill="none" stroke="#7A3B1E" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx={x - 7.5} cy={y + 4.5} r="2" fill="#F87171" opacity=".28" />
      <circle cx={x + 7.5} cy={y + 4.5} r="2" fill="#F87171" opacity=".28" />
    </g>
  );
}

function Spark({ x, y, s = 1, delay = '0s', color = '#FFFFFF' }) {
  return <path className="ms-a-sparkle" style={{ animationDelay: delay, transformBox: 'fill-box', transformOrigin: 'center' }} transform={`translate(${x} ${y}) scale(${s})`} d="M0 -6l1.4 4.6L6 0l-4.6 1.4L0 6l-1.4-4.6L-6 0l4.6-1.4z" fill={color} />;
}

/** Friends sharing pizza, biryani, burgers and momos around a table. */
export function GroupFeastArt({ className = 'w-[150px]', title }) {
  const foods = [
    ['pizza', 'left-[4%] top-[57%] w-[27%]', '0s'],
    ['biryani', 'left-[37%] top-[52%] w-[26%]', '-1.1s'],
    ['burgers', 'right-[4%] top-[56%] w-[27%]', '-2.2s'],
    ['momos', 'left-[24%] top-[72%] w-[17%]', '-0.6s'],
    ['desserts', 'right-[22%] top-[73%] w-[16%]', '-1.7s'],
  ];
  return (
    <div className={`relative aspect-[200/150] ${className}`} role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <svg viewBox="0 0 200 150" className="absolute inset-0 h-full w-full" aria-hidden>
        <ellipse cx="100" cy="142" rx="86" ry="6" fill="#6D28D9" opacity=".12" />
        {PEOPLE.map(([x, y, skin, hair, shirt, style, delay]) => (
          <Person key={x} x={x} y={y} skin={skin} hair={hair} shirt={shirt} style={style} delay={delay} />
        ))}
        {/* table */}
        <path d="M10 104 q90 -26 180 0 l-6 22 q-84 18 -168 0z" fill="#FFF7ED" />
        <path d="M10 104 q90 -26 180 0" fill="none" stroke="#F3D9BF" strokeWidth="2" />
        <path d="M16 126 q84 18 168 0" fill="none" stroke="#E9C9A8" strokeWidth="2" />
        <Spark x={18} y={22} s={0.9} delay="0.2s" />
        <Spark x={184} y={18} s={1.1} delay="1.1s" color="#FFF2A9" />
        <Spark x={100} y={12} s={0.7} delay="1.8s" />
      </svg>
      {foods.map(([name, pos, delay]) => (
        <div key={name} className={`absolute ${pos}`}>
          <div className="ms-a-gp-float" style={{ animationDelay: delay }}>
            <FoodArt name={name} className="aspect-square h-auto w-full drop-shadow-[0_5px_5px_rgba(109,40,217,0.18)]" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Row of person icons for the group size; diets shown as coloured badges. */
const DIET_COLORS = { veg: '#16A34A', nonveg: '#B91C1C', vegan: '#65A30D', jain: '#D97706', none: '#A78BFA' };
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
      {members.length > max && <span className="ml-1 text-xs font-bold text-[#6D28D9] dark:text-[#C4B5FD]">+{members.length - max}</span>}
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
  const stroke = { green: '#16A34A', amber: '#D97706', red: '#DC2626', violet: '#6D28D9' }[t];
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r={r} fill="none" stroke="currentColor" className="text-[#EDE9FE] dark:text-white/10" strokeWidth="9" />
        <circle cx="50" cy="50" r={r} fill="none" stroke={stroke} strokeWidth="9" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, shown) / 100)} className="ms-ring-fill" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-lg font-extrabold leading-none text-[#19251E] dark:text-white">{label ?? `${Math.round(shown)}%`}</span>
        {sub && <span className="mt-1 text-[10.5px] font-semibold leading-tight text-[#64748B] dark:text-gray-400">{sub}</span>}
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
      <p className="text-sm font-semibold text-[#6D28D9] dark:text-[#C4B5FD]">{label}</p>
      <p className="text-xs text-[#64748B] dark:text-gray-400">Checking diets, servings, every platform’s fees and coupons</p>
    </div>
  );
}

/** Small confetti burst (skipped entirely under reduced motion). */
export function Confetti({ show }) {
  if (!show || prefersReducedMotion()) return null;
  const colors = ['#6D28D9', '#A78BFA', '#F97316', '#D9F99D', '#FFD0AA', '#16A34A'];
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
