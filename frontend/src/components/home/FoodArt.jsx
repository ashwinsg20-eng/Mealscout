// Lightweight, original flat SVG food illustrations (64×64 viewBox, no external assets).
// Used on the home page hero, decorative background and category tiles.

const ART = {
  pizza: (
    <>
      <path d="M32 6 56 50Q32 60 8 50Z" fill="#FCD34D" />
      <path d="M8 50Q32 60 56 50l2.5 4.5Q32 66 5.5 54.5Z" fill="#D97706" />
      <circle cx="31" cy="28" r="4.2" fill="#DC2626" />
      <circle cx="23" cy="42" r="3.8" fill="#DC2626" />
      <circle cx="40" cy="44" r="3.8" fill="#DC2626" />
      <ellipse cx="34" cy="37" rx="2.4" ry="1.3" fill="#16A34A" transform="rotate(-30 34 37)" />
      <ellipse cx="27" cy="33" rx="2" ry="1.1" fill="#16A34A" transform="rotate(25 27 33)" />
    </>
  ),
  burgers: (
    <>
      <path d="M10 30Q10 12 32 12t22 18Z" fill="#F59E0B" />
      <g fill="#FEF3C7">
        <ellipse cx="24" cy="19" rx="1.6" ry="1" />
        <ellipse cx="32" cy="16.5" rx="1.6" ry="1" />
        <ellipse cx="40" cy="19" rx="1.6" ry="1" />
        <ellipse cx="28" cy="24" rx="1.6" ry="1" />
        <ellipse cx="37" cy="24" rx="1.6" ry="1" />
      </g>
      <path d="M8 31q4-4 8 0t8 0 8 0 8 0 8 0 8 0v4H8Z" fill="#22C55E" />
      <path d="M10 35h44l-5 6-5-4-6 5-8-5Z" fill="#FDE047" />
      <rect x="9" y="37" width="46" height="8" rx="4" fill="#7C2D12" />
      <path d="M10 47h44q0 9-10 9H20q-10 0-10-9Z" fill="#F59E0B" />
    </>
  ),
  biryani: (
    <>
      <path d="M13 33q2-16 19-17t19 17Z" fill="#FDE68A" />
      <g fill="#F97316">
        <circle cx="24" cy="25" r="1.3" />
        <circle cx="36" cy="22" r="1.3" />
        <circle cx="41" cy="29" r="1.3" />
        <circle cx="29" cy="30" r="1.3" />
      </g>
      <ellipse cx="34" cy="27" rx="6" ry="4" fill="#9A3412" />
      <path d="M20 21q3-4 7-2-3 3-7 2Z" fill="#16A34A" />
      <rect x="6" y="31" width="52" height="5" rx="2.5" fill="#92400E" />
      <path d="M9 36h46q-3 17-23 18-20-1-23-18Z" fill="#B45309" />
      <path d="M14 42h36" stroke="#FCD34D" strokeWidth="2" strokeLinecap="round" opacity=".6" />
      <g className="ms-a-steam" fill="none" stroke="#CBD5E1" strokeWidth="2" strokeLinecap="round">
        <path d="M24 14c-2-2 2-3 0-5s2-3 0-5" />
        <path d="M32 12c-2-2 2-3 0-5s2-3 0-5" />
        <path d="M40 14c-2-2 2-3 0-5s2-3 0-5" />
      </g>
    </>
  ),
  momos: (
    <>
      <ellipse cx="32" cy="50" rx="27" ry="7" fill="#E5E7EB" />
      <ellipse cx="32" cy="48" rx="23" ry="5" fill="#F3F4F6" />
      {[16, 32, 48].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? -5 : 0})`}>
          <path d="M-10 47q0-13 10-15 10 2 10 15Z" fill="#FFFBEB" stroke="#E7D3B0" strokeWidth="1.2" />
          <path d="M-4 35q4 4 0 10M4 35q-4 4 0 10M0 32v12" fill="none" stroke="#E7D3B0" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      ))}
      <ellipse cx="54" cy="38" rx="6" ry="3" fill="#DC2626" />
    </>
  ),
  'south indian': (
    <>
      <ellipse cx="32" cy="40" rx="29" ry="13" fill="#E2E8F0" />
      <ellipse cx="32" cy="38" rx="25" ry="10" fill="#F8FAFC" />
      <rect x="6" y="24" width="48" height="13" rx="6.5" fill="#F59E0B" transform="rotate(-8 30 30)" />
      <path d="M12 31 48 26" stroke="#FCD34D" strokeWidth="2" strokeLinecap="round" opacity=".8" transform="rotate(-8 30 30)" />
      <path d="M14 34 44 30" stroke="#D97706" strokeWidth="1.4" strokeLinecap="round" opacity=".5" transform="rotate(-8 30 30)" />
      <ellipse cx="54" cy="27" rx="4" ry="6.5" fill="#D97706" />
      <path d="M54 23a3 3 0 1 1-1.5 5.5" fill="none" stroke="#FDE68A" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="20" cy="45" r="5.5" fill="#F8FAFC" stroke="#CBD5E1" />
      <circle cx="20" cy="45" r="3.6" fill="#FB923C" />
      <circle cx="34" cy="47" r="5.5" fill="#F8FAFC" stroke="#CBD5E1" />
      <circle cx="34" cy="47" r="3.6" fill="#ECFCCB" />
      <circle cx="47" cy="44" r="5" fill="#F8FAFC" stroke="#CBD5E1" />
      <circle cx="47" cy="44" r="3.2" fill="#FEF3C7" />
    </>
  ),
  rolls: (
    <>
      <rect x="10" y="22" width="40" height="20" rx="10" fill="#FDE68A" transform="rotate(-20 30 32)" />
      <path d="M18 40 44 30" stroke="#F59E0B" strokeWidth="2" strokeLinecap="round" opacity=".6" />
      <ellipse cx="49" cy="21" rx="7" ry="10" fill="#FEF3C7" transform="rotate(-20 49 21)" />
      <ellipse cx="49" cy="21" rx="5" ry="7.5" fill="#B91C1C" transform="rotate(-20 49 21)" />
      <circle cx="47" cy="19" r="2" fill="#22C55E" />
      <circle cx="51" cy="24" r="1.6" fill="#FDE047" />
      <rect x="8" y="34" width="20" height="16" rx="3" fill="#F8FAFC" stroke="#CBD5E1" transform="rotate(-20 18 42)" />
    </>
  ),
  thali: (
    <>
      <circle cx="32" cy="34" r="26" fill="#CBD5E1" />
      <circle cx="32" cy="34" r="22" fill="#F1F5F9" />
      <circle cx="21" cy="25" r="6.5" fill="#94A3B8" />
      <circle cx="21" cy="25" r="5" fill="#F97316" />
      <circle cx="35" cy="20" r="6.5" fill="#94A3B8" />
      <circle cx="35" cy="20" r="5" fill="#84CC16" />
      <circle cx="44" cy="31" r="6.5" fill="#94A3B8" />
      <circle cx="44" cy="31" r="5" fill="#FDE047" />
      <ellipse cx="30" cy="43" rx="11" ry="6" fill="#FEF9C3" />
      <circle cx="18" cy="41" r="5" fill="#FBBF24" />
    </>
  ),
  desserts: (
    <>
      <path d="M14 30h36l-5 24H19Z" fill="#F472B6" />
      <path d="M20 30v24M27 30v24M37 30v24M44 30v24" stroke="#DB2777" strokeWidth="1.5" opacity=".5" />
      <path d="M11 31q0-14 21-15 21 1 21 15Z" fill="#FFF7ED" />
      <path d="M11 31q4 4 8 0t7 0 6 0 7 0 7 0 7 0" fill="none" stroke="#FED7AA" strokeWidth="2" />
      <circle cx="32" cy="13" r="4.5" fill="#DC2626" />
      <path d="M32 9q2-4 5-4" stroke="#16A34A" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </>
  ),
  beverages: (
    <>
      <path d="M38 4 33 20" stroke="#F97316" strokeWidth="3" strokeLinecap="round" />
      <path d="M16 18h32l-4 38q-1 4-5 4H25q-4 0-5-4Z" fill="#E0F2FE" stroke="#BAE6FD" strokeWidth="1.5" />
      <path d="M18.5 30h27l-3 25q-.5 3-3.5 3H25q-3 0-3.5-3Z" fill="#A16207" />
      <rect x="25" y="34" width="6" height="6" rx="1.5" fill="#F8FAFC" opacity=".7" />
      <rect x="33" y="40" width="6" height="6" rx="1.5" fill="#F8FAFC" opacity=".7" />
      <ellipse cx="32" cy="18" rx="16" ry="3" fill="#FEF3C7" />
    </>
  ),
  chinese: (
    <>
      <path d="M22 12q-2 10 2 14M30 8q-2 10 2 16M38 10q2 8-2 15" fill="none" stroke="#FBBF24" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M46 4 34 26M52 8 37 27" stroke="#92400E" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M12 24h40l-6 32H18Z" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1.5" />
      <path d="M12 24 20 18h24l8 6" fill="#E2E8F0" />
      <path d="M26 38h12" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
      <circle cx="32" cy="38" r="5" fill="none" stroke="#DC2626" strokeWidth="2" />
    </>
  ),
  sandwiches: (
    <>
      <path d="M8 44 32 12l24 32Z" fill="#FDE68A" stroke="#D97706" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M10 46h44" stroke="#22C55E" strokeWidth="4" strokeLinecap="round" />
      <path d="M11 50h42" stroke="#DC2626" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M10 55h44" stroke="#FDE047" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M8 58h48" stroke="#D97706" strokeWidth="3" strokeLinecap="round" />
    </>
  ),
  snacks: (
    <>
      <ellipse cx="32" cy="52" rx="26" ry="6" fill="#E5E7EB" />
      <path d="M8 50 32 12l24 38Q32 56 8 50Z" fill="#F59E0B" />
      <path d="M32 12 28 52" stroke="#D97706" strokeWidth="1.5" opacity=".6" />
      <g fill="#FCD34D">
        <circle cx="22" cy="40" r="1.3" />
        <circle cx="38" cy="34" r="1.3" />
        <circle cx="42" cy="44" r="1.3" />
        <circle cx="30" cy="28" r="1.3" />
      </g>
      <path d="M50 50q4-6 8-2" stroke="#16A34A" strokeWidth="3" strokeLinecap="round" fill="none" />
    </>
  ),
  'fast food': (
    <>
      {[20, 26, 32, 38, 44].map((x, i) => (
        <rect key={x} x={x - 2.5} y={8 + (i % 2) * 5} width="5" height="26" rx="1.5" fill="#FDE047" stroke="#EAB308" transform={`rotate(${(i - 2) * 6} ${x} 34)`} />
      ))}
      <path d="M14 26h36l-5 32H19Z" fill="#DC2626" />
      <path d="M14 26q18 10 36 0" fill="#B91C1C" />
      <circle cx="32" cy="44" r="5" fill="#FDE047" />
    </>
  ),
  'healthy food': (
    <>
      <path d="M6 32h52q-2 22-26 22T6 32Z" fill="#F8FAFC" stroke="#E2E8F0" strokeWidth="1.5" />
      <path d="M10 32q2-12 12-10 4-10 13-6 9-4 13 4 8 2 7 12Z" fill="#4ADE80" />
      <circle cx="20" cy="28" r="4" fill="#EF4444" />
      <circle cx="44" cy="27" r="3.5" fill="#EF4444" />
      <circle cx="32" cy="24" r="3" fill="#FDE047" />
      <ellipse cx="38" cy="30" rx="4" ry="2" fill="#F97316" />
      <path d="M26 26q2-5 6-6" stroke="#15803D" strokeWidth="2" fill="none" strokeLinecap="round" />
    </>
  ),
  'north indian': (
    <>
      <ellipse cx="38" cy="22" rx="20" ry="14" fill="#FEF3C7" transform="rotate(-15 38 22)" />
      <g fill="#D97706" opacity=".55">
        <circle cx="32" cy="18" r="2" />
        <circle cx="42" cy="24" r="2.4" />
        <circle cx="46" cy="15" r="1.8" />
      </g>
      <path d="M6 34h48q-2 20-24 20T6 34Z" fill="#94A3B8" />
      <ellipse cx="30" cy="34" rx="24" ry="5" fill="#EA580C" />
      <ellipse cx="24" cy="33" rx="4" ry="2.4" fill="#FFF7ED" />
      <ellipse cx="35" cy="34" rx="3.5" ry="2.2" fill="#FFF7ED" />
      <path d="M28 31q2-3 4-2" stroke="#16A34A" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </>
  ),
  breakfast: (
    <>
      <circle cx="28" cy="36" r="21" fill="#334155" />
      <path d="M46 46 60 58" stroke="#334155" strokeWidth="6" strokeLinecap="round" />
      <path d="M14 36q0-12 13-13 15-1 15 12t-14 13q-14 0-14-12Z" fill="#F8FAFC" />
      <circle cx="28" cy="35" r="6" fill="#FBBF24" />
      <circle cx="26" cy="33" r="1.6" fill="#FEF3C7" />
    </>
  ),
};

const FALLBACK = (
  <>
    <circle cx="32" cy="34" r="22" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="2" />
    <circle cx="32" cy="34" r="14" fill="#FFF7ED" />
    <path d="M8 12v14M5 12v8a3 3 0 0 0 6 0v-8M8 26v30" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" fill="none" />
    <path d="M56 12q-5 4-5 14h5v30" stroke="#94A3B8" strokeWidth="2.5" strokeLinecap="round" fill="none" />
  </>
);

// Aliases so hero copy can use singular names.
const ALIAS = { burger: 'burgers', dosa: 'south indian', samosa: 'snacks', fries: 'fast food', salad: 'healthy food', curry: 'north indian', drink: 'beverages', cake: 'desserts', noodles: 'chinese', roll: 'rolls', sandwich: 'sandwiches' };

export const hasFoodArt = (name) => Boolean(ART[ALIAS[name] || name]);

export default function FoodArt({ name, className = 'h-12 w-12', title }) {
  const art = ART[ALIAS[name] || name] || FALLBACK;
  return (
    <svg viewBox="0 0 64 64" className={className} role={title ? 'img' : undefined} aria-hidden={title ? undefined : true} focusable="false">
      {title && <title>{title}</title>}
      {art}
    </svg>
  );
}
