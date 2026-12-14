import React from 'react';

/**
 * A small drawn scene for each service tile: steam rising from a bowl
 * (Food), a basket of produce settling (Groceries), a taxi on a moving road
 * (Taxi), a shopping bag with a swinging tag (Marketplace). Pure SVG and CSS: nothing to download, and the motion stops when
 * the device asks for less motion (index.css, .kl-steam / .kl-bob / .kl-bump / .kl-road).
 * The drawing sits in the tile's bottom-right corner, over a ground band
 * (a table, a counter, a road) that spans the tile.
 */

function FoodScene() {
  return (
    <>
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          className="kl-steam"
          style={{ animationDelay: `${i * 0.9}s` }}
          d={`M${108 + i * 12} 56 q-5 -6 0 -12 q5 -6 0 -12`}
          fill="none"
          stroke="currentColor"
          strokeOpacity="0.55"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      ))}
      <ellipse cx="120" cy="90" rx="34" ry="4" fill="#000" opacity="0.08" />
      <path d="M90 64 h60 a30 24 0 0 1 -60 0z" fill="#b5652b" />
      <path d="M96 74 h48" stroke="#8a4a1f" strokeWidth="2" opacity="0.5" />
      <ellipse cx="120" cy="64" rx="30" ry="5" fill="#8a4a1f" />
      <ellipse cx="120" cy="62" rx="25" ry="5.5" fill="#fff7ea" />
      <circle cx="109" cy="59.5" r="4" fill="#3f8f3a" />
      <circle cx="120" cy="58" r="4.2" fill="#e0452b" />
      <circle cx="130" cy="60" r="3.4" fill="#f2b33d" />
      <path d="M138 40 l12 22" stroke="#6b3a17" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M143 38 l11 23" stroke="#6b3a17" strokeWidth="2.4" strokeLinecap="round" />
    </>
  );
}

function GroceryScene() {
  return (
    <>
      <ellipse cx="120" cy="91" rx="34" ry="4" fill="#000" opacity="0.08" />
      <path d="M96 60 q24 -42 48 0" fill="none" stroke="#8a4a1f" strokeWidth="4" strokeLinecap="round" />
      <g className="kl-bob">
        <path d="M140 60 c2 -14 10 -20 12 -26 c-2 8 -6 18 -10 26z" fill="#2f7a2b" />
        <ellipse cx="139" cy="50" rx="6" ry="13" fill="#3f8f3a" transform="rotate(18 139 50)" />
        <circle cx="106" cy="54" r="9" fill="#e0452b" />
        <path d="M106 45 q3 -5 7 -4" stroke="#2f7a2b" strokeWidth="2" fill="none" strokeLinecap="round" />
        <circle cx="123" cy="52" r="9.5" fill="#f28c18" />
        <circle cx="120" cy="49" r="2" fill="#fff" opacity="0.5" />
      </g>
      <path d="M88 58 h64 l-7 31 h-50z" fill="#b5652b" />
      <path d="M90 66 h60 M92 74 h56 M94 82 h52" stroke="#8a4a1f" strokeWidth="1.6" opacity="0.6" />
      <path d="M104 58 l3 31 M120 58 v31 M136 58 l-3 31" stroke="#8a4a1f" strokeWidth="1.6" opacity="0.6" />
      <rect x="86" y="55" width="68" height="6" rx="3" fill="#8a4a1f" />
    </>
  );
}

function TaxiScene() {
  return (
    <g className="kl-bump">
      <ellipse cx="120" cy="91" rx="36" ry="3.5" fill="#000" opacity="0.18" />
      <rect x="114" y="46" width="13" height="6" rx="1.5" fill="#2b1206" />
      <path d="M86 74 q0 -10 9 -10 h8 l11 -12 h22 q4 0 7 3 l9 9 h6 q9 0 9 10 v8 h-81z" fill="#f2b33d" />
      <path d="M116 55 h19 q2 0 4 2 l7 7 h-34z" fill="#cfe6f5" />
      <path d="M126 55 v9" stroke="#f2b33d" strokeWidth="2.5" />
      <path d="M86 74 h81" stroke="#d99a22" strokeWidth="2" />
      <rect x="158" y="68" width="6" height="4" rx="1.5" fill="#fff4c2" />
      <rect x="86" y="69" width="5" height="4" rx="1.5" fill="#e0452b" />
      {[102, 148].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="82" r="8" fill="#1f1f22" />
          <circle cx={cx} cy="82" r="3.2" fill="#b8b8bd" />
        </g>
      ))}
    </g>
  );
}

function MarketplaceScene() {
  return (
    <>
      <ellipse cx="120" cy="91" rx="32" ry="4" fill="#000" opacity="0.08" />
      <path d="M108 56 q0 -16 12 -16 q12 0 12 16" fill="none" stroke="#6b3a17" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M94 56 h52 l-4 34 h-44z" fill="#b5652b" />
      <path d="M94 56 h52" stroke="#8a4a1f" strokeWidth="3" />
      <circle cx="120" cy="72" r="7" fill="#fff7ea" />
      <path d="M116.5 72 l2.5 2.5 l4.5 -5" stroke="#b5652b" strokeWidth="2" fill="none" strokeLinecap="round" />
      <g className="kl-bob">
        <path d="M146 60 l12 -6 l6 12 l-12 6z" fill="#f2b33d" />
        <circle cx="151" cy="62" r="1.8" fill="#8a4a1f" />
        <path d="M146 60 q-4 -2 -6 1" stroke="#8a4a1f" strokeWidth="1.4" fill="none" />
      </g>
    </>
  );
}

const SCENES = { food: FoodScene, grocery: GroceryScene, taxi: TaxiScene, marketplace: MarketplaceScene };

/** The tile's background tint and its ground band, light and selected. */
export const SCENE_TONES = {
  food: { tint: 'kl-tint-food', ground: 'kl-ground-food', steam: 'text-[#b5652b]' },
  grocery: { tint: 'kl-tint-grocery', ground: 'kl-ground-grocery', steam: '' },
  taxi: { tint: 'kl-tint-taxi', ground: 'kl-road', steam: '' },
  marketplace: { tint: 'kl-tint-marketplace', ground: 'kl-ground-marketplace', steam: '' },
};

export default function ServiceScene({ code, selected }) {
  const Scene = SCENES[code];
  if (!Scene) return null;
  const tone = SCENE_TONES[code];
  return (
    <span aria-hidden="true" className="pointer-events-none absolute inset-0">
      <span className={`absolute inset-x-0 bottom-0 h-[16%] ${tone.ground} ${selected && code !== 'taxi' ? 'opacity-30' : ''}`} />
      <svg
        viewBox="80 20 90 80"
        className={`absolute right-0 bottom-[2%] h-[70%] sm:h-[92%] transition-transform duration-500 group-hover:scale-105 origin-bottom-right ${selected ? 'text-white' : tone.steam || 'text-[#b5652b]'}`}
      >
        <Scene />
      </svg>
    </span>
  );
}
