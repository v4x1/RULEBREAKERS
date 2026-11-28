import { memo } from 'react';

/**
 * The illustrated RULEBREAKERS tabletop — original vector art.
 * Concentric ellipses give a real rim; the felt carries doodles, the marked
 * card areas, and the two gameplay zones (main pile + effect zone).
 */
export const TableArt = memo(function TableArt({
  blackActive,
  seats,
}: {
  blackActive: boolean;
  /** seat positions in percent of the table box — anchors are drawn at these points */
  seats?: { x: number; y: number }[];
}) {
  const studs = Array.from({ length: 14 }, (_, i) => {
    const angle = (i / 14) * Math.PI * 2 + Math.PI / 14;
    return { x: 600 + Math.cos(angle) * 520, y: 300 + Math.sin(angle) * 268 };
  });

  return (
    <svg className="table-svg" viewBox="0 0 1200 620" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <radialGradient id="feltFill" cx="50%" cy="30%" r="78%">
          <stop offset="0%" stopColor={blackActive ? '#3c2159' : '#74509f'} />
          <stop offset="52%" stopColor={blackActive ? '#2a1440' : '#56337c'} />
          <stop offset="100%" stopColor={blackActive ? '#170a24' : '#371d55'} />
        </radialGradient>
        <linearGradient id="rimFill" x1="0.2" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#a074d8" />
          <stop offset="30%" stopColor="#7449ab" />
          <stop offset="70%" stopColor="#4d2b7a" />
          <stop offset="100%" stopColor="#31194d" />
        </linearGradient>
        <linearGradient id="rimUnder" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#2a1140" />
          <stop offset="55%" stopColor="#1b0a2c" />
          <stop offset="100%" stopColor="#100519" />
        </linearGradient>
        <linearGradient id="goldStud" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fff3b0" />
          <stop offset="45%" stopColor="#ffc93c" />
          <stop offset="100%" stopColor="#c4890c" />
        </linearGradient>
        <pattern id="feltDoodle" width="72" height="72" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="rgba(255,247,232,0.10)" strokeWidth="2" strokeLinecap="round">
            <path d="M16 24 l4 9 l10 1 l-7 7 l2 10 l-9 -5 l-9 5 l2 -10 l-7 -7 l10 -1 z" />
            <circle cx="54" cy="52" r="7" strokeDasharray="3 4" />
          </g>
          <g fill="rgba(255,247,232,0.055)">
            <circle cx="46" cy="14" r="2.2" />
            <circle cx="18" cy="58" r="1.8" />
            <circle cx="66" cy="34" r="1.6" />
          </g>
        </pattern>
        <pattern id="feltWeave" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="12" y2="0" stroke="rgba(0,0,0,0.10)" strokeWidth="2" />
        </pattern>
        <filter id="tableShadow" x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#05010a" floodOpacity="0.62" />
        </filter>
        <filter id="studGlow" x="-60%" y="-60%" width="220%" height="220%">
          <feGaussianBlur stdDeviation="2.4" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        <clipPath id="feltClip">
          <ellipse cx="600" cy="300" rx="470" ry="238" />
        </clipPath>
      </defs>

      {/* floor shadow */}
      <ellipse cx="600" cy="586" rx="520" ry="34" fill="#08030f" opacity="0.62" />
      <ellipse cx="600" cy="570" rx="430" ry="24" fill="#000" opacity="0.35" />

      {/* table underside (gives the board thickness) */}
      <ellipse cx="600" cy="324" rx="566" ry="292" fill="url(#rimUnder)" />
      <ellipse cx="600" cy="330" rx="566" ry="286" fill="#12051f" opacity="0.75" />

      {/* the rim */}
      <ellipse
        cx="600"
        cy="300"
        rx="566"
        ry="286"
        fill="url(#rimFill)"
        stroke="#1a0a2b"
        strokeWidth="9"
        filter="url(#tableShadow)"
      />

      {/* candy bumps on the rim */}
      {Array.from({ length: 26 }, (_, i) => {
        const a = (i / 26) * Math.PI * 2;
        const x = 600 + Math.cos(a) * 536;
        const y = 300 + Math.sin(a) * 262;
        const colors = ['#c7f36b', '#ff7a9c', '#7ed2ff', '#ffd23f'];
        return (
          <circle
            key={`bump-${i}`}
            cx={x}
            cy={y}
            r="9"
            fill={colors[i % colors.length]}
            opacity="0.32"
            stroke="#1a0a2b"
            strokeWidth="2"
          />
        );
      })}

      {/* stitch ring */}
      <ellipse
        cx="600"
        cy="300"
        rx="522"
        ry="256"
        fill="none"
        stroke="rgba(255,247,232,0.35)"
        strokeWidth="4"
        strokeDasharray="14 12"
        strokeLinecap="round"
      />
      <ellipse cx="600" cy="300" rx="500" ry="242" fill="none" stroke="rgba(0,0,0,0.3)" strokeWidth="3" />

      {/* gold studs sitting on the rim ring */}
      {studs.map((s, i) => (
        <g key={`stud-${i}`} filter="url(#studGlow)">
          <circle cx={s.x} cy={s.y} r="8.5" fill="url(#goldStud)" stroke="#4a2c02" strokeWidth="2.5" />
          <circle cx={s.x - 2} cy={s.y - 2.5} r="2.4" fill="#fffbe0" />
        </g>
      ))}

      {/* felt */}
      <ellipse cx="600" cy="300" rx="478" ry="243" fill="url(#feltFill)" stroke="#1d0c30" strokeWidth="7" />
      <g clipPath="url(#feltClip)">
        <ellipse cx="600" cy="300" rx="478" ry="243" fill="url(#feltWeave)" />
        <ellipse cx="600" cy="300" rx="478" ry="243" fill="url(#feltDoodle)" opacity="0.85" />
        {/* inner glow */}
        <ellipse cx="600" cy="268" rx="360" ry="168" fill="rgba(255,255,255,0.05)" />
        {/* vignette */}
        <ellipse cx="600" cy="300" rx="478" ry="243" fill="none" stroke="rgba(0,0,0,0.22)" strokeWidth="52" />
      </g>

      {/* soft pad behind the card piles (drawn under the HTML piles) */}
      <g opacity="0.4">
        <ellipse cx="392" cy="296" rx="192" ry="116" fill="rgba(10,4,18,0.42)" />
        <ellipse
          cx="392"
          cy="296"
          rx="192"
          ry="116"
          fill="none"
          stroke="rgba(217,197,255,0.24)"
          strokeWidth="3"
          strokeDasharray="9 13"
        />
      </g>

      {/* engraved title on the felt's lower rim */}
      <g opacity="0.2">
        <text
          x="600"
          y="512"
          textAnchor="middle"
          fill="#fff7e8"
          fontSize="24"
          fontWeight="700"
          letterSpacing="13"
          fontFamily="Fredoka, system-ui, sans-serif"
        >
          RULEBREAKERS
        </text>
      </g>

      {/* illustrated seat plates: painted rings exactly under each avatar */}
      {(seats ?? []).map((seat, i) => {
        const cx = (seat.x / 100) * 1200;
        const cy = (seat.y / 100) * 620;
        return (
          <g key={`anchor-${i}`} className="seat-anchor">
            <circle cx={cx} cy={cy} r="52" fill="rgba(10,4,18,0.4)" />
            <circle
              cx={cx}
              cy={cy}
              r="52"
              fill="none"
              stroke="rgba(217,197,255,0.4)"
              strokeWidth="2.5"
              strokeDasharray="6 8"
            />
            <circle cx={cx} cy={cy} r="44" fill="none" stroke="rgba(199,243,107,0.16)" strokeWidth="2" />
          </g>
        );
      })}

      {/* decorative gummy confetti resting on the felt */}
      <g>
        <path d="M196 168 l5 11 l12 1.5 l-9 8 l2 12 l-10 -6 l-10 6 l2 -12 l-9 -8 l12 -1.5 z" fill="#c7f36b" opacity="0.5" />
        <path d="M1010 452 l4 9 l10 1 l-7 7 l2 10 l-9 -5 l-8 5 l2 -10 l-7 -7 l10 -1 z" fill="#ff7a9c" opacity="0.45" />
        <circle cx="742" cy="472" r="6" fill="#7ed2ff" opacity="0.45" />
        <circle cx="806" cy="150" r="4.5" fill="#ffd23f" opacity="0.5" />
      </g>

      {blackActive && (
        <ellipse
          cx="600"
          cy="300"
          rx="478"
          ry="243"
          fill="none"
          stroke="#a86bff"
          strokeWidth="7"
          opacity="0.5"
        >
          <animate attributeName="opacity" values="0.2;0.75;0.2" dur="3.6s" repeatCount="indefinite" />
        </ellipse>
      )}
    </svg>
  );
});
