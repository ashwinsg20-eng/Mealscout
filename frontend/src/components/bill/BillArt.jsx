/** Original flat SVG: a food bill being scanned, with scan corners and floating rupee coins. */
export default function BillArt({ className = '', scanning = true }) {
  return (
    <svg viewBox="0 0 220 200" className={className} aria-hidden focusable="false">
      <defs>
        <linearGradient id="bs-laser" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#9DBF9F" stopOpacity="0" />
          <stop offset=".7" stopColor="#9DBF9F" stopOpacity=".35" />
          <stop offset="1" stopColor="#287A4D" stopOpacity=".9" />
        </linearGradient>
        <clipPath id="bs-paper">
          <path d="M62 26h96v150l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6Z" />
        </clipPath>
      </defs>
      {/* glow */}
      <ellipse cx="110" cy="188" rx="62" ry="7" fill="#163D2B" opacity=".25" />
      <circle cx="110" cy="100" r="78" fill="#9DBF9F" opacity=".14" />

      {/* receipt */}
      <g className="ms-a-bs-paper">
        <path d="M62 26h96v150l-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6-8-6-8 6Z" fill="#FFFFFF" stroke="#DDD8C8" strokeWidth="1.5" />
        <g clipPath="url(#bs-paper)">
          <rect x="62" y="26" width="96" height="22" fill="#EDF1E5" />
          <rect x="74" y="33" width="38" height="7" rx="3.5" fill="#287A4D" />
          <circle cx="146" cy="36.5" r="5" fill="#FF641E" />
          {/* item lines */}
          {[60, 74, 88].map((y, i) => (
            <g key={y}>
              <rect x="74" y={y} width={[44, 36, 40][i]} height="5" rx="2.5" fill="#D6D0C0" />
              <rect x="128" y={y} width="18" height="5" rx="2.5" fill="#9C978A" />
            </g>
          ))}
          <path d="M74 104h72" stroke="#E6E0D2" strokeWidth="1.5" strokeDasharray="3 3" />
          {/* charges */}
          {[114, 126, 138].map((y, i) => (
            <g key={y}>
              <rect x="74" y={y} width={[28, 34, 22][i]} height="4.5" rx="2.25" fill="#D5E0CE" />
              <rect x="132" y={y} width="14" height="4.5" rx="2.25" fill="#BFD4BC" />
            </g>
          ))}
          <rect x="74" y="152" width="30" height="7" rx="3.5" fill="#163D2B" />
          <rect x="122" y="152" width="24" height="7" rx="3.5" fill="#163D2B" />
          {/* laser sweep */}
          <g className={scanning ? 'ms-a-bs-laser' : ''}>
            <rect x="58" y="22" width="104" height="26" fill="url(#bs-laser)" />
            <rect x="56" y="47" width="108" height="2.4" rx="1.2" fill="#287A4D" />
          </g>
        </g>
        {/* laser beam glow outside the paper */}
        <g className={scanning ? 'ms-a-bs-laser' : ''}>
          <rect x="50" y="46.6" width="120" height="3.2" rx="1.6" fill="#9DBF9F" opacity=".55" />
          <circle cx="50" cy="48.2" r="3" fill="#287A4D" />
          <circle cx="170" cy="48.2" r="3" fill="#287A4D" />
        </g>
      </g>

      {/* scanning corners */}
      <g className="ms-a-bs-corners" fill="none" stroke="#287A4D" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M48 32V16h16" />
        <path d="M172 32V16h-16" />
        <path d="M48 168v16h16" />
        <path d="M172 168v16h-16" />
      </g>

      {/* floating rupee coins */}
      {[
        [26, 70, '0s', 13],
        [194, 92, '-1.3s', 11],
        [30, 142, '-2.4s', 10],
        [190, 40, '-3.1s', 9],
      ].map(([x, y, d, r]) => (
        <g key={x + '-' + y} className="ms-a-bs-coin" style={{ '--d': d }}>
          <circle cx={x} cy={y} r={r} fill="#DCE7D5" stroke="#163D2B" strokeWidth="2" />
          <text x={x} y={y + r * 0.42} textAnchor="middle" fontSize={r * 1.15} fontWeight="800" fill="#163D2B" fontFamily="Inter, system-ui, sans-serif">₹</text>
        </g>
      ))}
      {/* sparkles */}
      <g fill="#FAF8F2">
        <path className="ms-a-sparkle" d="M182 140l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" />
        <path className="ms-a-sparkle" style={{ animationDelay: '1.2s' }} d="M40 34l1.6 3.8 3.8 1.6-3.8 1.6-1.6 3.8-1.6-3.8-3.8-1.6 3.8-1.6Z" />
      </g>
    </svg>
  );
}
