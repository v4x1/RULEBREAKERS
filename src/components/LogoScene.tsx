import { memo } from 'react';

/**
 * Cartoon backdrop painted behind the player's logo: a soft radial glow, a
 * slowly turning starburst, gummy planets, sparkles and candy confetti.
 * Pure vector, sits on its own layer so the animated logo always stays crisp.
 */
export const LogoScene = memo(function LogoScene() {
  const rays = Array.from({ length: 16 }, (_, i) => {
    const angle = (i / 16) * 360;
    const long = i % 2 === 0;
    return (
      <path
        key={`ray-${i}`}
        d={long ? 'M600 300 L612 96 L640 120 Z' : 'M600 300 L610 140 L630 156 Z'}
        fill={long ? '#8e57cf' : '#6d3ea8'}
        opacity={long ? 0.4 : 0.22}
        transform={`rotate(${angle} 600 300)`}
      />
    );
  });

  const confetti = [
    { x: 176, y: 214, c: '#c7f36b', s: 1, r: -18, float: 'scene-float-a' },
    { x: 1010, y: 168, c: '#ff7a9c', s: 0.86, r: 22, float: 'scene-float-b' },
    { x: 118, y: 404, c: '#7ed2ff', s: 0.8, r: 8, float: 'scene-float-c' },
    { x: 1082, y: 392, c: '#ffd23f', s: 0.94, r: -12, float: 'scene-float-a' },
    { x: 262, y: 96, c: '#c9a6ff', s: 0.66, r: 30, float: 'scene-float-b' },
    { x: 946, y: 470, c: '#9dffe0', s: 0.72, r: -26, float: 'scene-float-c' },
  ];

  return (
    <svg
      className="logo-scene"
      viewBox="0 0 1200 620"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="sceneGlow" cx="50%" cy="52%" r="52%">
          <stop offset="0%" stopColor="#b06bff" stopOpacity="0.62" />
          <stop offset="46%" stopColor="#8a44d6" stopOpacity="0.3" />
          <stop offset="100%" stopColor="#20112f" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="scenePlanetA" cx="32%" cy="26%" r="80%">
          <stop offset="0%" stopColor="#d9ff9a" />
          <stop offset="52%" stopColor="#9bd93f" />
          <stop offset="100%" stopColor="#4f7f13" />
        </radialGradient>
        <radialGradient id="scenePlanetB" cx="34%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#ffc2d6" />
          <stop offset="52%" stopColor="#ff6f96" />
          <stop offset="100%" stopColor="#ad2c53" />
        </radialGradient>
        <radialGradient id="scenePlanetC" cx="34%" cy="28%" r="80%">
          <stop offset="0%" stopColor="#c3ecff" />
          <stop offset="52%" stopColor="#6cc6ff" />
          <stop offset="100%" stopColor="#1266a8" />
        </radialGradient>
        <filter id="sceneSoft" x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <filter id="sceneShadow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="9" stdDeviation="7" floodColor="#0a0312" floodOpacity="0.6" />
        </filter>
      </defs>

      {/* halo */}
      <ellipse cx="600" cy="322" rx="560" ry="290" fill="url(#sceneGlow)" />
      <ellipse cx="600" cy="318" rx="330" ry="150" fill="#7a35c9" opacity="0.16" filter="url(#sceneSoft)" />

      {/* turning starburst */}
      <g className="scene-rays">{rays}</g>

      {/* orbit rings */}
      <g fill="none" stroke="#b99aef" opacity="0.24">
        <ellipse cx="600" cy="322" rx="392" ry="180" strokeWidth="2.5" strokeDasharray="3 16" strokeLinecap="round" />
        <ellipse
          cx="600"
          cy="322"
          rx="466"
          ry="216"
          strokeWidth="2"
          strokeDasharray="2 20"
          strokeLinecap="round"
          opacity="0.6"
        />
      </g>

      {/* gummy planets on the orbit */}
      <g className="scene-float-a" filter="url(#sceneShadow)">
        <circle cx="212" cy="300" r="40" fill="url(#scenePlanetA)" stroke="#1a0a29" strokeWidth="4" />
        <ellipse cx="198" cy="284" rx="14" ry="8" fill="#fff" opacity="0.55" transform="rotate(-24 198 284)" />
        <circle cx="222" cy="314" r="6" fill="#3f6a0d" opacity="0.35" />
        <circle cx="196" cy="318" r="4" fill="#3f6a0d" opacity="0.3" />
      </g>
      <g className="scene-float-b" filter="url(#sceneShadow)">
        {/* ring passes behind the planet, then in front of its lower half */}
        <path
          d="M916 356c18-13 52-19 88-16 9 1 14 4 12 7-2 4-12 6-26 5 16 3 21 6 18 10-3 4-26 5-53 2-19-2-33-3-42-5z"
          fill="#ffd8e4"
          stroke="#1a0a29"
          strokeWidth="3.2"
          opacity="0.9"
        />
        <circle cx="988" cy="336" r="32" fill="url(#scenePlanetB)" stroke="#1a0a29" strokeWidth="4" />
        <ellipse cx="978" cy="324" rx="11" ry="6" fill="#fff" opacity="0.5" transform="rotate(-24 978 324)" />
        <path
          d="M954 352c16 8 44 10 70 4-3 13-14 22-28 23-17 1-31-9-42-27z"
          fill="#ffc6d8"
          stroke="#1a0a29"
          strokeWidth="3.2"
          opacity="0.95"
        />
      </g>
      <g className="scene-float-c" filter="url(#sceneShadow)">
        <circle cx="1000" cy="140" r="24" fill="url(#scenePlanetC)" stroke="#1a0a29" strokeWidth="3.6" />
        <ellipse cx="992" cy="132" rx="8" ry="5" fill="#fff" opacity="0.6" transform="rotate(-24 992 132)" />
      </g>

      {/* cartoon puffs */}
      <g fill="#8e5fd0" opacity="0.22">
        <circle cx="330" cy="470" r="14" />
        <circle cx="300" cy="452" r="8" />
        <circle cx="874" cy="478" r="12" />
        <circle cx="900" cy="462" r="7" />
        <circle cx="610" cy="96" r="9" />
      </g>

      {/* sparkles */}
      <g fill="#fff7e8">
        <path
          className="scene-twinkle"
          d="M470 150l7 17 18 2-13 12 3 18-15-9-15 9 3-18-13-12 18-2z"
          opacity="0.9"
        />
        <path
          className="scene-twinkle delay"
          d="M742 130l5 13 14 1.6-10 9 2.4 14-11-7-12 7 2.4-14-10-9 14-1.6z"
          opacity="0.85"
        />
        <path className="scene-twinkle delay" d="M330 196l4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1z" />
        <path className="scene-twinkle" d="M872 226l4 10 11 1-8 7 2 11-9-6-9 6 2-11-8-7 11-1z" />
        <circle className="scene-twinkle" cx="560" cy="104" r="4" />
        <circle className="scene-twinkle delay" cx="642" cy="514" r="4.5" />
        <circle className="scene-twinkle" cx="410" cy="502" r="3.4" />
      </g>

      {/* gummy confetti pieces */}
      {confetti.map((c, i) => (
        <g
          key={`c-${i}`}
          className={c.float}
          filter="url(#sceneShadow)"
          transform={`translate(${c.x} ${c.y}) rotate(${c.r}) scale(${c.s})`}
        >
          {i % 3 === 0 && (
            <path d="M0-22l8 12 14-2-4 14 10 10-14 4-6 14-10-12-14 4 4-14L-22 4l14-4z" fill={c.c} stroke="#1a0a29" strokeWidth="3" />
          )}
          {i % 3 === 1 && (
            <path d="M0-20c12 0 20 9 20 20S12 20 0 20-20 11-20 0s8-20 20-20z" fill={c.c} stroke="#1a0a29" strokeWidth="3" />
          )}
          {i % 3 === 2 && (
            <rect x="-16" y="-16" width="32" height="32" rx="9" fill={c.c} stroke="#1a0a29" strokeWidth="3" />
          )}
        </g>
      ))}
    </svg>
  );
});
