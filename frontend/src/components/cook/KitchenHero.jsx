import { usePauseOffscreen } from '../../hooks/useMotion.js';

/** Original flat-SVG chef tossing food in a frying pan: steam, floating vegetables, utensils, sparkles. */
export function ChefArt({ className = '' }) {
  return (
    <svg viewBox="0 0 220 190" className={className} aria-hidden focusable="false">
      {/* soft floor glow */}
      <ellipse cx="104" cy="178" rx="74" ry="9" fill="#9F1239" opacity=".22" />
      {/* floating vegetables */}
      <g className="ms-a-ck-float" style={{ '--d': '0s' }}>
        <circle cx="26" cy="58" r="11" fill="#EF4444" />
        <path d="M21 48q5 3 10 0-2 5-5 4-3 1-5-4Z" fill="#16A34A" />
        <circle cx="22" cy="55" r="2.5" fill="#FCA5A5" opacity=".8" />
      </g>
      <g className="ms-a-ck-float" style={{ '--d': '-1.4s' }}>
        <path d="M188 40l14 30-6 3Z" fill="#FB923C" />
        <path d="M186 39l-4-8 6 4 2-8 2 9 6-4-5 8Z" fill="#22C55E" />
      </g>
      <g className="ms-a-ck-float" style={{ '--d': '-2.6s' }}>
        <path d="M176 120q14-16 26-6-10 2-14 14-6-2-12-8Z" fill="#4ADE80" />
        <path d="M180 122q9-7 18-9" stroke="#166534" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      </g>
      <g className="ms-a-ck-float" style={{ '--d': '-.7s' }}>
        <ellipse cx="34" cy="128" rx="9" ry="7" fill="#FDE68A" />
        <path d="M30 122q4-6 8 0" stroke="#A16207" strokeWidth="1.5" fill="none" />
      </g>
      {/* utensils */}
      <g className="ms-a-ck-tilt" style={{ transformOrigin: '18px 96px' }}>
        <rect x="14" y="80" width="5" height="34" rx="2.5" fill="#A16207" />
        <rect x="9" y="68" width="15" height="16" rx="4" fill="#CBD5E1" />
        <path d="M13 72v8M17 72v8M21 72v8" stroke="#94A3B8" strokeWidth="1.3" />
      </g>
      <g className="ms-a-ck-tilt" style={{ transformOrigin: '198px 162px', '--d': '-1.5s' }}>
        <path d="M198 130v28" stroke="#94A3B8" strokeWidth="4" strokeLinecap="round" />
        <path d="M198 132c-8-4-9-20 0-24 9 4 8 20 0 24Z" fill="none" stroke="#CBD5E1" strokeWidth="2.2" />
        <path d="M198 132c-3-4-3-20 0-24 3 4 3 20 0 24Z" fill="none" stroke="#CBD5E1" strokeWidth="1.6" />
      </g>
      {/* chef */}
      <g className="ms-a-ck-chef">
        {/* body */}
        <path d="M60 178q-2-46 44-50 46 4 44 50Z" fill="#FFFFFF" />
        <path d="M104 128v50" stroke="#E2E8F0" strokeWidth="2" />
        <circle cx="96" cy="146" r="2.4" fill="#CBD5E1" />
        <circle cx="96" cy="160" r="2.4" fill="#CBD5E1" />
        <path d="M86 130l18 10 18-10-6 12-12 4-12-4Z" fill="#FF8A3D" />
        {/* left arm */}
        <path d="M66 150q-10 10-6 22" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" fill="none" />
        {/* head */}
        <rect x="97" y="116" width="14" height="14" rx="5" fill="#E0A47A" />
        <circle cx="104" cy="98" r="24" fill="#F2B98C" />
        <path d="M84 92q20 6 40 0" stroke="#7C4A2D" strokeWidth="2" fill="none" opacity=".25" />
        <circle cx="95" cy="98" r="2.6" fill="#19251E" />
        <circle cx="113" cy="98" r="2.6" fill="#19251E" />
        <path d="M96 109q8 7 16 0" stroke="#19251E" strokeWidth="2.4" fill="none" strokeLinecap="round" />
        <path d="M92 106q-6 1-8-2M116 106q6 1 8-2" stroke="#7C4A2D" strokeWidth="3.4" strokeLinecap="round" fill="none" />
        <circle cx="89" cy="105" r="3.6" fill="#FB7185" opacity=".35" />
        <circle cx="119" cy="105" r="3.6" fill="#FB7185" opacity=".35" />
        {/* chef hat */}
        <rect x="84" y="68" width="40" height="13" rx="3" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
        <path d="M84 70q-16-6-10-22 8-12 20-6 6-12 20-8 14 4 12 16 14 2 10 16-4 6-12 4Z" fill="#FFFFFF" />
        <path d="M98 52q2 8 0 16M110 50q2 9 0 18" stroke="#E2E8F0" strokeWidth="1.5" fill="none" />
      </g>
      {/* right arm + pan (tossing) */}
      <g className="ms-a-ck-pan" style={{ transformOrigin: '140px 148px' }}>
        <path d="M140 148q14-4 24-16" stroke="#FFFFFF" strokeWidth="13" strokeLinecap="round" fill="none" />
        <circle cx="166" cy="130" r="6.5" fill="#F2B98C" />
        <path d="M168 128l20-14" stroke="#3F2A1D" strokeWidth="7" strokeLinecap="round" />
        <ellipse cx="190" cy="104" rx="26" ry="9" transform="rotate(-24 190 104)" fill="#1F2937" />
        <ellipse cx="190" cy="102" rx="21" ry="6" transform="rotate(-24 190 102)" fill="#374151" />
      </g>
      {/* tossed food */}
      <g className="ms-a-ck-toss">
        <circle cx="180" cy="80" r="4" fill="#F59E0B" />
        <circle cx="191" cy="72" r="3.4" fill="#EF4444" />
        <rect x="197" y="78" width="7" height="4" rx="2" fill="#22C55E" transform="rotate(30 200 80)" />
        <circle cx="186" cy="88" r="2.6" fill="#FDE68A" />
      </g>
      {/* steam */}
      <g className="ms-a-steam" fill="none" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity=".9">
        <path d="M178 66c-3-3 3-5 0-8s3-5 0-8" />
        <path d="M190 60c-3-3 3-5 0-8s3-5 0-8" />
        <path d="M202 64c-3-3 3-5 0-8s3-5 0-8" />
      </g>
      {/* sparkles */}
      <g fill="#FFFFFF">
        <path className="ms-a-sparkle" d="M150 30l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5Z" />
        <path className="ms-a-sparkle" style={{ animationDelay: '1.1s' }} d="M52 26l2 4.5 4.5 2-4.5 2-2 4.5-2-4.5-4.5-2 4.5-2Z" />
        <path className="ms-a-sparkle" style={{ animationDelay: '2.2s' }} d="M60 100l1.6 3.6 3.6 1.6-3.6 1.6-1.6 3.6-1.6-3.6-3.6-1.6 3.6-1.6Z" />
      </g>
    </svg>
  );
}

export default function KitchenHero({ children }) {
  const [ref, paused] = usePauseOffscreen();
  return (
    <section ref={ref} data-ms-paused={paused} aria-labelledby="ck-hero-h" className="ms-ck-hero-pink relative overflow-hidden rounded-[24px] px-5 pb-5 pt-5 sm:px-8 sm:pb-7 sm:pt-7">
      <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/40 blur-2xl dark:bg-[#FB7185]/10" aria-hidden />
      {/* decorative waves: low on the text side, rising behind the chef so they never sit over the copy */}
      <svg className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] w-full sm:h-[46%]" viewBox="0 0 1200 200" preserveAspectRatio="none" aria-hidden focusable="false">
        <path className="ms-ck-wave-1" d="M0 178C260 196 520 150 780 112C960 86 1090 40 1200 18V200H0Z" />
        <path className="ms-ck-wave-2" d="M0 190C300 204 560 168 820 140C990 122 1110 86 1200 62V200H0Z" />
        <path className="ms-ck-wave-line" d="M0 190C300 204 560 168 820 140C990 122 1110 86 1200 62" fill="none" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path className="ms-ck-wave-3" d="M0 198C340 206 620 184 880 166C1030 156 1130 128 1200 108V200H0Z" />
      </svg>
      <div className="relative grid grid-cols-[1fr_auto] items-center gap-2 sm:gap-6">
        <div className="ms-a-fade-up min-w-0">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.16em] text-[#E11D48] sm:text-xs dark:text-[#FB7185]">MealScout Home Kitchen</p>
          <h1 id="ck-hero-h" className="mt-1.5 text-[26px] font-extrabold leading-[1.08] tracking-tight text-[#18181B] sm:text-4xl dark:text-white">
            Why order it?
            <span className="block text-[#E11D48] dark:text-[#FB7185]">Cook it yourself.</span>
          </h1>
          <p className="mt-2 max-w-sm text-[13px] leading-snug text-[#374151] sm:text-base dark:text-[#E5E7EB]">Your favourite dishes. Simple recipes. Homemade happiness.</p>
        </div>
        <ChefArt className="ms-a-ck-in h-[118px] w-[128px] shrink-0 sm:h-[200px] sm:w-[230px]" />
      </div>
      {children && <div className="relative mt-4">{children}</div>}
    </section>
  );
}
