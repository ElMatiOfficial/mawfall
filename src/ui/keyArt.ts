import { DamageType, HiveStructId, type DamageKind, type HiveStructType } from '../sim/constants';

/**
 * Formats large numbers compactly with tabular-friendly precision (e.g. 980 -> "980", 4812 -> "4.8k", 12450 -> "12.5k").
 */
export function formatBig(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const sign = n < 0 ? '−' : '';
  const abs = Math.abs(n);
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  }
  if (abs >= 10_000) {
    return `${sign}${(abs / 1_000).toFixed(1)}k`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(1)}k`;
  }
  return `${sign}${Math.floor(abs).toLocaleString('en-US')}`;
}

/**
 * Formats an exact integer count with commas (for dramatic counters like "4,812 RELEASED").
 */
export function formatExact(n: number): string {
  if (!Number.isFinite(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

/**
 * Formats elapsed seconds into MM:SS.
 */
export function formatTime(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Escapes HTML special characters for safe template insertion.
 */
export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renders doubled-offset Cormorant Garamond hive voice markup.
 */
export function renderHiveVoice(text: string, extraClass = ''): string {
  const safe = escapeHtml(text);
  const cls = extraClass ? `hive-voice ${extraClass}` : 'hive-voice';
  return `<span class="${cls}" data-text="${safe}">${safe}</span>`;
}

export interface DamageTypeVisual {
  label: string;
  symbol: string;
  color: string;
  cssClass: string;
}

export const DAMAGE_TYPE_VISUALS: Record<DamageKind, DamageTypeVisual> = {
  [DamageType.Kinetic]: {
    label: 'Kinetic',
    symbol: '▲',
    color: '#E5D4A0',
    cssClass: 'dmg-kinetic',
  },
  [DamageType.Thermal]: {
    label: 'Thermal',
    symbol: '◆',
    color: '#FF7A1A',
    cssClass: 'dmg-thermal',
  },
  [DamageType.Explosive]: {
    label: 'Explosive',
    symbol: '✹',
    color: '#FFB020',
    cssClass: 'dmg-explosive',
  },
  [DamageType.Energy]: {
    label: 'Energy',
    symbol: '◈',
    color: '#7FD4FF',
    cssClass: 'dmg-energy',
  },
  [DamageType.Cold]: {
    label: 'Cold',
    symbol: '❄',
    color: '#A8D4E6',
    cssClass: 'dmg-cold',
  },
};

/**
 * Distinct geometric SVG icons per damage type so colorblind and high-contrast players
 * identify kinetic, thermal, explosive, energy, and cold threats by silhouette as well as hue.
 */
export function createDamageTypeIconSvg(damageType: DamageKind, size = 14): string {
  const meta = DAMAGE_TYPE_VISUALS[damageType] ?? DAMAGE_TYPE_VISUALS[DamageType.Kinetic];
  const c = meta.color;
  switch (damageType) {
    case DamageType.Kinetic:
      // Sharp ballistic triangle + crosshair ticks
      return `<svg class="dmg-icon ${meta.cssClass}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1.8 14,13.2 8,10.6 2,13.2" fill="${c}" fill-opacity="0.22" stroke="${c}" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="8" cy="8.2" r="1.4" fill="${c}"/>
        <line x1="8" y1="0.5" x2="8" y2="3.2" stroke="${c}" stroke-width="1.2"/>
      </svg>`;
    case DamageType.Thermal:
      // Diamond flame crest
      return `<svg class="dmg-icon ${meta.cssClass}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.2 L13.2 8.2 L8 14.8 L2.8 8.2 Z" fill="${c}" fill-opacity="0.22" stroke="${c}" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M8 4.4 C9.8 6.6 10.6 8.3 9.7 10.4 C9.1 11.7 6.9 11.7 6.3 10.4 C5.4 8.3 6.2 6.6 8 4.4 Z" fill="${c}"/>
      </svg>`;
    case DamageType.Explosive:
      // 8-point starburst blast
      return `<svg class="dmg-icon ${meta.cssClass}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1 9.7,5.2 14,3.4 11.4,7.4 15.2,9.8 10.6,10.4 11.8,14.8 8,11.9 4.2,14.8 5.4,10.4 0.8,9.8 4.6,7.4 2,3.4 6.3,5.2" fill="${c}" fill-opacity="0.26" stroke="${c}" stroke-width="1.25" stroke-linejoin="round"/>
        <circle cx="8" cy="8.4" r="1.8" fill="${c}"/>
      </svg>`;
    case DamageType.Energy:
      // Prismatic beam diamond with twin emitter rays
      return `<svg class="dmg-icon ${meta.cssClass}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1.2 13.8,8 8,14.8 2.2,8" fill="${c}" fill-opacity="0.2" stroke="${c}" stroke-width="1.35" stroke-linejoin="round"/>
        <polygon points="8,4.6 10.8,8 8,11.4 5.2,8" fill="${c}"/>
        <line x1="0.8" y1="8" x2="3.4" y2="8" stroke="${c}" stroke-width="1.2"/>
        <line x1="12.6" y1="8" x2="15.2" y2="8" stroke="${c}" stroke-width="1.2"/>
      </svg>`;
    case DamageType.Cold:
      // Hexagonal 6-spoke frost crystal
      return `<svg class="dmg-icon ${meta.cssClass}" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true">
        <polygon points="8,1.8 13.4,4.9 13.4,11.1 8,14.2 2.6,11.1 2.6,4.9" fill="${c}" fill-opacity="0.18" stroke="${c}" stroke-width="1.25"/>
        <line x1="8" y1="1.6" x2="8" y2="14.4" stroke="${c}" stroke-width="1.25"/>
        <line x1="2.4" y1="4.8" x2="13.6" y2="11.2" stroke="${c}" stroke-width="1.25"/>
        <line x1="13.6" y1="4.8" x2="2.4" y2="11.2" stroke="${c}" stroke-width="1.25"/>
      </svg>`;
    default:
      return `<svg class="dmg-icon" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5" fill="${c}"/></svg>`;
  }
}

/**
 * Crisp inline silhouette icons for buildable hive structures & Cantor hero.
 */
export function createHiveBuildIconSvg(kind: HiveStructType | 'cantor', size = 24): string {
  if (kind === 'cantor') {
    return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="14" cy="14" r="11.5" fill="none" stroke="#FF2E88" stroke-width="1.1" stroke-dasharray="2.5 2.5" opacity="0.7"/>
      <path d="M14 4 C18 4 21 7.2 21 11.4 C21 15 17.5 18 16.5 23.5 L11.5 23.5 C10.5 18 7 15 7 11.4 C7 7.2 10 4 14 4 Z" fill="#1F4A4F" stroke="#D8D2C0" stroke-width="1.4"/>
      <circle cx="10.2" cy="10.2" r="2.1" fill="#FF2E88"/>
      <circle cx="17.8" cy="10.2" r="2.1" fill="#FF2E88"/>
      <ellipse cx="14" cy="13.8" rx="2.4" ry="3.2" fill="#FFC2DD"/>
    </svg>`;
  }
  switch (kind) {
    case HiveStructId.BirthingPit:
      return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
        <ellipse cx="14" cy="14.5" rx="11" ry="9.5" fill="#12262B" stroke="#D8D2C0" stroke-width="1.5"/>
        <path d="M7 11 Q14 5.5 21 11 Q23 16 18.5 20.5 Q14 23.5 9.5 20.5 Q5 16 7 11 Z" fill="#1F4A4F" stroke="#FF2E88" stroke-width="1.2"/>
        <ellipse cx="14" cy="14.5" rx="4.8" ry="3.8" fill="#FF2E88"/>
        <ellipse cx="14" cy="14.5" rx="2.2" ry="1.6" fill="#FFC2DD"/>
      </svg>`;
    case HiveStructId.GutPool:
      return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
        <ellipse cx="14" cy="14.5" rx="11.2" ry="9.2" fill="#12262B" stroke="#D8D2C0" stroke-width="1.5"/>
        <ellipse cx="14" cy="14.5" rx="7.8" ry="6.1" fill="#82B01E" stroke="#D7FF3A" stroke-width="1.3"/>
        <circle cx="11.5" cy="13.5" r="2.2" fill="#D7FF3A"/>
        <circle cx="16.8" cy="15.8" r="1.6" fill="#EEFF99"/>
        <circle cx="15.5" cy="11.8" r="1.1" fill="#D7FF3A"/>
      </svg>`;
    case HiveStructId.ChoirSpire:
      return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="11" fill="none" stroke="#FF2E88" stroke-width="1" opacity="0.55"/>
        <path d="M14 2.5 L18.2 12 L16.8 24.5 L11.2 24.5 L9.8 12 Z" fill="#1F4A4F" stroke="#D8D2C0" stroke-width="1.5" stroke-linejoin="round"/>
        <circle cx="14" cy="9.5" r="1.7" fill="#FFC2DD"/>
        <circle cx="14" cy="14.5" r="1.5" fill="#FF2E88"/>
        <circle cx="14" cy="19.2" r="1.2" fill="#FF2E88"/>
      </svg>`;
    default:
      return `<svg width="${size}" height="${size}" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="10" fill="#1F4A4F" stroke="#D8D2C0" stroke-width="1.5"/>
        <circle cx="14" cy="14" r="4.5" fill="#FF2E88"/>
      </svg>`;
  }
}

/**
 * Full-bleed layered SVG key art for the Title Screen:
 * Starless void, pale rim planet partially eclipsed by a colossal ribbed Hollowmoon
 * with a pulsing glowing magenta crater-maw and streaking comet-like seed-cysts,
 * with smooth CSS parallax drift layers (disabled under body.reduce-motion).
 */
export function createTitleKeyArtSvg(): string {
  return `<svg class="title-key-art-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
  <defs>
    <!-- Deep starless intergalactic void -->
    <radialGradient id="ka-void-bg" cx="62%" cy="38%" r="78%">
      <stop offset="0%" stop-color="#1E1025"/>
      <stop offset="32%" stop-color="#0E0E15"/>
      <stop offset="68%" stop-color="#070A0D"/>
      <stop offset="100%" stop-color="#030506"/>
    </radialGradient>

    <!-- Magenta orbital atmospheric bleed behind the Hollowmoon -->
    <radialGradient id="ka-eclipse-aura" cx="63%" cy="34%" r="44%">
      <stop offset="0%" stop-color="#FF2E88" stop-opacity="0.34"/>
      <stop offset="35%" stop-color="#9A1854" stop-opacity="0.18"/>
      <stop offset="70%" stop-color="#3B2140" stop-opacity="0.08"/>
      <stop offset="100%" stop-color="#070A0D" stop-opacity="0"/>
    </radialGradient>

    <!-- Pale Meridian Rim planet (Oriel limb) -->
    <radialGradient id="ka-planet-body" cx="26%" cy="34%" r="72%">
      <stop offset="0%" stop-color="#EDE8D6"/>
      <stop offset="22%" stop-color="#B9CDD6"/>
      <stop offset="48%" stop-color="#5B7888"/>
      <stop offset="72%" stop-color="#1A2932"/>
      <stop offset="100%" stop-color="#070B0E"/>
    </radialGradient>

    <radialGradient id="ka-planet-atmo" cx="30%" cy="36%" r="54%">
      <stop offset="68%" stop-color="#9CC7E8" stop-opacity="0"/>
      <stop offset="88%" stop-color="#9CC7E8" stop-opacity="0.28"/>
      <stop offset="96%" stop-color="#E8F4FA" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="#FF2E88" stop-opacity="0.25"/>
    </radialGradient>

    <!-- Hollowmoon organic flesh hull -->
    <radialGradient id="ka-moon-hull" cx="34%" cy="54%" r="68%">
      <stop offset="0%" stop-color="#284C52"/>
      <stop offset="28%" stop-color="#152B31"/>
      <stop offset="62%" stop-color="#0C171B"/>
      <stop offset="100%" stop-color="#05090B"/>
    </radialGradient>

    <!-- Hollowmoon chitin pearl-bone ribs -->
    <linearGradient id="ka-rib-bone" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#DED8C5"/>
      <stop offset="35%" stop-color="#ABA491"/>
      <stop offset="72%" stop-color="#4A5A59"/>
      <stop offset="100%" stop-color="#182529"/>
    </linearGradient>

    <linearGradient id="ka-rib-sheen" x1="0%" y1="20%" x2="100%" y2="80%">
      <stop offset="0%" stop-color="#9FE6D4" stop-opacity="0.65"/>
      <stop offset="50%" stop-color="#C49BFF" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="#FF2E88" stop-opacity="0.2"/>
    </linearGradient>

    <!-- Crater-maw glowing core -->
    <radialGradient id="ka-maw-core" cx="46%" cy="50%" r="52%">
      <stop offset="0%" stop-color="#FFF2F8"/>
      <stop offset="18%" stop-color="#FFC2DD"/>
      <stop offset="46%" stop-color="#FF2E88"/>
      <stop offset="76%" stop-color="#6B0E3B" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#160711" stop-opacity="0"/>
    </radialGradient>

    <radialGradient id="ka-maw-bloom" cx="48%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#FF2E88" stop-opacity="0.72"/>
      <stop offset="45%" stop-color="#FF2E88" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#FF2E88" stop-opacity="0"/>
    </radialGradient>

    <!-- Seed-cyst comet trail gradients -->
    <linearGradient id="ka-cyst-tail-1" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#FF2E88" stop-opacity="0"/>
      <stop offset="52%" stop-color="#FF2E88" stop-opacity="0.55"/>
      <stop offset="86%" stop-color="#FFC2DD" stop-opacity="0.95"/>
      <stop offset="100%" stop-color="#FFF5FA" stop-opacity="1"/>
    </linearGradient>

    <linearGradient id="ka-cyst-tail-2" x1="100%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#C49BFF" stop-opacity="0"/>
      <stop offset="48%" stop-color="#FF2E88" stop-opacity="0.45"/>
      <stop offset="100%" stop-color="#FFC2DD" stop-opacity="0.95"/>
    </linearGradient>

    <!-- Soft bloom glow filter -->
    <filter id="ka-glow-soft" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="12" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="ka-glow-tight" x="-40%" y="-40%" width="180%" height="180%">
      <feGaussianBlur stdDeviation="4" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <!-- Clip for planet continents & shadow -->
    <clipPath id="ka-planet-clip">
      <circle cx="480" cy="690" r="415"/>
    </clipPath>

    <!-- Clip for Hollowmoon hull -->
    <clipPath id="ka-moon-clip">
      <path d="M 920 105 C 1105 32, 1348 82, 1455 245 C 1545 385, 1528 575, 1392 676 C 1248 784, 1020 774, 886 654 C 770 550, 742 362, 815 224 C 845 166, 878 122, 920 105 Z"/>
    </clipPath>

    <!-- Vignette -->
    <radialGradient id="ka-vignette" cx="50%" cy="48%" r="68%">
      <stop offset="52%" stop-color="#05080A" stop-opacity="0"/>
      <stop offset="100%" stop-color="#030506" stop-opacity="0.82"/>
    </radialGradient>
  </defs>

  <!-- Layer 0: Starless Intergalactic Void & Distant Rim Haze -->
  <rect width="1600" height="900" fill="url(#ka-void-bg)"/>
  <g class="ka-layer ka-layer-void">
    <ellipse cx="990" cy="370" rx="680" ry="440" fill="url(#ka-eclipse-aura)"/>
    <!-- Sparse faint far-rim pinpricks (mostly starless gulf) -->
    <g fill="#D8D2C0" opacity="0.28">
      <circle cx="145" cy="112" r="1.2"/>
      <circle cx="290" cy="78" r="0.9"/>
      <circle cx="412" cy="194" r="1.1"/>
      <circle cx="196" cy="285" r="0.8"/>
      <circle cx="628" cy="126" r="1.0"/>
      <circle cx="710" cy="68" r="0.8"/>
      <circle cx="1475" cy="118" r="1.1"/>
      <circle cx="1522" cy="782" r="1.2"/>
      <circle cx="1290" cy="836" r="0.9"/>
    </g>
    <!-- Drifting interstellar spore filaments -->
    <path d="M -40 240 Q 420 120, 880 310 T 1640 210" fill="none" stroke="#FF2E88" stroke-width="1.2" opacity="0.09"/>
    <path d="M -60 520 Q 380 410, 840 530 T 1660 440" fill="none" stroke="#9FE6D4" stroke-width="1" opacity="0.06"/>
  </g>

  <!-- Layer 1: Pale Meridian Rim Planet (partially eclipsed) -->
  <g class="ka-layer ka-layer-planet">
    <!-- Atmospheric rim scatter -->
    <circle cx="480" cy="690" r="434" fill="url(#ka-planet-atmo)"/>
    <!-- Planet sphere -->
    <circle cx="480" cy="690" r="415" fill="url(#ka-planet-body)"/>
    <g clip-path="url(#ka-planet-clip)">
      <!-- Subtle warm golden-green agri-continents & river clouds along the sunlit western limb -->
      <path d="M 105 560 C 195 505, 315 510, 410 568 C 470 605, 490 675, 430 740 C 350 825, 220 845, 130 770 Z" fill="#8BA663" opacity="0.22"/>
      <path d="M 225 430 C 320 390, 435 415, 515 470 C 555 498, 520 555, 445 545 C 340 530, 260 495, 225 430 Z" fill="#E3C565" opacity="0.18"/>
      <!-- Thin high-altitude cloud arcs -->
      <path d="M 110 470 Q 320 420, 560 495" fill="none" stroke="#EDE8D6" stroke-width="14" stroke-linecap="round" opacity="0.14"/>
      <path d="M 90 615 Q 290 570, 505 645" fill="none" stroke="#DCEAF2" stroke-width="9" stroke-linecap="round" opacity="0.12"/>
      <path d="M 165 360 Q 345 318, 525 380" fill="none" stroke="#F4F0E4" stroke-width="6" stroke-linecap="round" opacity="0.18"/>
      <!-- Eclipse umbra shadow cast by the Hollowmoon across the planet's eastern hemisphere -->
      <ellipse cx="790" cy="605" rx="345" ry="325" fill="#06080B" opacity="0.78"/>
      <!-- First magenta Bloom impact glow igniting on the planet surface -->
      <ellipse cx="486" cy="542" rx="46" ry="20" fill="#FF2E88" opacity="0.32" filter="url(#ka-glow-tight)"/>
      <circle cx="482" cy="542" r="5" fill="#FFC2DD" opacity="0.85"/>
      <circle cx="448" cy="566" r="3" fill="#FF2E88" opacity="0.75"/>
      <circle cx="524" cy="574" r="3.5" fill="#FF2E88" opacity="0.7"/>
    </g>
    <!-- Crisp sunlit atmospheric horizon crescent -->
    <path d="M 140 448 A 415 415 0 0 1 668 320" fill="none" stroke="#E9F5FC" stroke-width="3.2" opacity="0.58" filter="url(#ka-glow-tight)"/>
    <path d="M 102 528 A 415 415 0 0 1 592 292" fill="none" stroke="#9CC7E8" stroke-width="1.6" opacity="0.42"/>
  </g>

  <!-- Layer 2: Colossal Ribbed Organic Hollowmoon with Glowing Crater-Maw -->
  <g class="ka-layer ka-layer-hollowmoon">
    <!-- Outer bioluminescent halo around the crater-maw -->
    <ellipse class="ka-maw-pulse" cx="998" cy="434" rx="285" ry="265" fill="url(#ka-maw-bloom)"/>

    <!-- Main organic Hollowmoon silhouette -->
    <path d="M 920 105 C 1105 32, 1348 82, 1455 245 C 1545 385, 1528 575, 1392 676 C 1248 784, 1020 774, 886 654 C 770 550, 742 362, 815 224 C 845 166, 878 122, 920 105 Z"
      fill="url(#ka-moon-hull)" stroke="#0A1216" stroke-width="3"/>

    <!-- Internal hull ribs, pulsing veins, and bone plating -->
    <g clip-path="url(#ka-moon-clip)">
      <!-- Vascular magenta veins radiating from the crater-maw across the dark flesh -->
      <g class="ka-veins" fill="none" stroke="#FF2E88" stroke-linecap="round">
        <path d="M 1030 410 C 1140 355, 1260 280, 1410 185" stroke-width="3.2" opacity="0.55"/>
        <path d="M 1040 435 C 1185 412, 1320 402, 1495 365" stroke-width="2.8" opacity="0.48"/>
        <path d="M 1020 468 C 1155 510, 1280 568, 1425 635" stroke-width="3.0" opacity="0.52"/>
        <path d="M 985 375 C 1030 265, 1110 175, 1215 92" stroke-width="2.6" opacity="0.45"/>
        <path d="M 955 515 C 1015 612, 1105 685, 1215 745" stroke-width="2.4" opacity="0.42"/>
        <!-- Fine capillary branches -->
        <path d="M 1185 330 Q 1235 280, 1300 282" stroke-width="1.3" opacity="0.4"/>
        <path d="M 1220 415 Q 1285 452, 1358 446" stroke-width="1.2" opacity="0.36"/>
        <path d="M 1160 518 Q 1215 588, 1288 608" stroke-width="1.3" opacity="0.38"/>
        <path d="M 1072 248 Q 1145 215, 1212 232" stroke-width="1.2" opacity="0.35"/>
      </g>

      <!-- Sculpted curved pearl-bone ribs wrapping the hollowed shell -->
      <g stroke="#081115" stroke-width="2.2" stroke-linejoin="round">
        <!-- Rib 1 (outer dorsal arch) -->
        <path d="M 862 150 C 1025 84, 1238 118, 1365 256 C 1440 338, 1472 455, 1434 574 C 1412 458, 1366 355, 1284 275 C 1170 164, 1005 135, 862 150 Z"
          fill="url(#ka-rib-bone)" opacity="0.9"/>
        <!-- Rib 2 -->
        <path d="M 812 248 C 985 162, 1192 192, 1312 332 C 1384 416, 1408 538, 1354 662 C 1344 552, 1305 446, 1232 364 C 1126 244, 962 216, 812 248 Z"
          fill="url(#ka-rib-bone)" opacity="0.94"/>
        <!-- Rib 3 (central structural collar) -->
        <path d="M 784 366 C 958 282, 1145 316, 1252 444 C 1315 520, 1326 626, 1265 734 C 1262 634, 1232 536, 1172 464 C 1080 356, 932 328, 784 366 Z"
          fill="url(#ka-rib-bone)" opacity="0.92"/>
        <!-- Rib 4 (ventral sweeping keel) -->
        <path d="M 822 520 C 962 470, 1106 504, 1194 606 C 1235 654, 1244 710, 1212 762 C 1188 700, 1152 642, 1094 596 C 1018 536, 916 516, 822 520 Z"
          fill="url(#ka-rib-bone)" opacity="0.88"/>
        <!-- Rib 5 (deep lower spine) -->
        <path d="M 896 648 C 1002 628, 1104 654, 1168 726 C 1114 708, 1028 696, 896 648 Z"
          fill="url(#ka-rib-bone)" opacity="0.82"/>
      </g>

      <!-- Subtle oil-slick iridescent sheen along rib crests -->
      <path d="M 840 236 C 995 162, 1185 190, 1302 325" fill="none" stroke="url(#ka-rib-sheen)" stroke-width="2.5"/>
      <path d="M 808 352 C 964 278, 1138 312, 1240 436" fill="none" stroke="url(#ka-rib-sheen)" stroke-width="2.2"/>

      <!-- Deep terminator shadow across back-right of Hollowmoon -->
      <path d="M 1180 65 C 1410 110, 1555 295, 1525 530 C 1495 725, 1310 815, 1135 765 C 1275 685, 1350 515, 1320 335 C 1296 200, 1245 120, 1180 65 Z"
        fill="#040709" opacity="0.62"/>
    </g>

    <!-- Gaping Glowing Crater-Maw Cavity (facing down-left toward the planet) -->
    <g transform="translate(972, 428) rotate(-22)">
      <!-- Outer scarred chitin crater lip -->
      <ellipse cx="0" cy="0" rx="136" ry="164" fill="#0B1317" stroke="#C8C1AE" stroke-width="4.5"/>
      <ellipse cx="4" cy="0" rx="118" ry="145" fill="#170B15" stroke="#FF2E88" stroke-width="2" stroke-opacity="0.65"/>

      <!-- Pulsing inner abyssal throat glow -->
      <ellipse class="ka-maw-pulse" cx="-4" cy="4" rx="114" ry="138" fill="url(#ka-maw-core)" filter="url(#ka-glow-soft)"/>
      <ellipse cx="-10" cy="4" rx="52" ry="70" fill="#FFC2DD" opacity="0.72" filter="url(#ka-glow-tight)"/>
      <ellipse cx="-14" cy="4" rx="22" ry="34" fill="#FFF7FA" opacity="0.92"/>

      <!-- Curved organic fang-ribs ringing the crater-maw -->
      <g fill="#DDD6C3" stroke="#081115" stroke-width="1.8" stroke-linejoin="round">
        <!-- Upper & right rim fangs pointing inward -->
        <polygon points="-24,-154 6,-110 22,-152"/>
        <polygon points="36,-142 42,-96 72,-124"/>
        <polygon points="84,-108 66,-64 108,-74"/>
        <polygon points="116,-54 78,-22 126,-12"/>
        <polygon points="124,14 78,24 114,58"/>
        <polygon points="102,78 64,66 80,112"/>
        <polygon points="62,126 38,94 26,144"/>
        <!-- Lower & left rim fangs -->
        <polygon points="10,152 -6,108 -34,148"/>
        <polygon points="-50,138 -38,94 -82,116"/>
        <polygon points="-96,98 -68,58 -116,60"/>
        <polygon points="-124,38 -82,16 -128,-8"/>
        <polygon points="-122,-32 -80,-24 -110,-72"/>
        <polygon points="-96,-94 -62,-68 -66,-122"/>
        <polygon points="-52,-136 -30,-96 -16,-152"/>
      </g>
    </g>

    <!-- Rim-light sheen along top-left silhouette of Hollowmoon -->
    <path d="M 815 224 C 858 142, 955 86, 1085 74" fill="none" stroke="#E5DFCE" stroke-width="2.4" opacity="0.55"/>
  </g>

  <!-- Layer 3: Streaking Comet-Like Seed-Cysts raining from the Crater-Maw to the Planet -->
  <g class="ka-layer ka-layer-cysts">
    <g class="ka-cyst-stream">
      <!-- Primary heavy seed-cyst streaks -->
      <path d="M 942 430 Q 775 468, 608 524" fill="none" stroke="url(#ka-cyst-tail-1)" stroke-width="4.2" stroke-linecap="round"/>
      <circle cx="608" cy="524" r="4.8" fill="#FFF2F8" filter="url(#ka-glow-tight)"/>

      <path d="M 918 456 Q 740 508, 530 572" fill="none" stroke="url(#ka-cyst-tail-1)" stroke-width="3.6" stroke-linecap="round"/>
      <circle cx="530" cy="572" r="4.2" fill="#FFC2DD" filter="url(#ka-glow-tight)"/>

      <path d="M 964 402 Q 805 426, 654 468" fill="none" stroke="url(#ka-cyst-tail-2)" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="654" cy="468" r="3.4" fill="#FFF2F8"/>

      <path d="M 896 476 Q 730 544, 574 624" fill="none" stroke="url(#ka-cyst-tail-1)" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="574" cy="624" r="3.2" fill="#FFC2DD"/>

      <path d="M 924 416 Q 715 456, 488 538" fill="none" stroke="url(#ka-cyst-tail-1)" stroke-width="5.2" stroke-linecap="round" opacity="0.92"/>
      <circle cx="488" cy="538" r="6" fill="#FFF7FB" filter="url(#ka-glow-tight)"/>
    </g>

    <g class="ka-cyst-stream-b">
      <!-- Secondary spore pods & trailing ember hail -->
      <path d="M 862 448 Q 748 486, 672 518" fill="none" stroke="url(#ka-cyst-tail-2)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="672" cy="518" r="2.6" fill="#FFC2DD"/>

      <path d="M 885 496 Q 766 546, 646 606" fill="none" stroke="url(#ka-cyst-tail-2)" stroke-width="2.0" stroke-linecap="round"/>
      <circle cx="646" cy="606" r="2.5" fill="#FF2E88"/>

      <path d="M 822 418 Q 710 442, 594 484" fill="none" stroke="url(#ka-cyst-tail-1)" stroke-width="2.1" stroke-linecap="round"/>
      <circle cx="594" cy="484" r="2.8" fill="#FFF2F8"/>

      <path d="M 790 486 Q 668 532, 548 592" fill="none" stroke="url(#ka-cyst-tail-2)" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="548" cy="592" r="2.2" fill="#FFC2DD"/>

      <!-- Drifting ember sparks along the trajectory -->
      <g fill="#FFC2DD" opacity="0.72">
        <circle cx="782" cy="454" r="1.8"/>
        <circle cx="714" cy="492" r="1.5"/>
        <circle cx="635" cy="548" r="2.0"/>
        <circle cx="748" cy="532" r="1.4"/>
        <circle cx="688" cy="472" r="1.3"/>
        <circle cx="562" cy="548" r="1.7"/>
        <circle cx="834" cy="476" r="1.5"/>
      </g>
    </g>
  </g>

  <!-- Layer 4: Foreground Vignette & Atmospheric Depth -->
  <rect width="1600" height="900" fill="url(#ka-vignette)"/>
</svg>`;
}

/**
 * Custom SVG path organic serif MAWFALL wordmark whose leading 'M' is sculpted
 * as a toothed bone maw with a glowing magenta eye-core glint (matching favicon.svg).
 */
export function createMawfallWordmarkSvg(): string {
  return `<svg class="mawfall-wordmark-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 740 124" role="img" aria-label="MAWFALL">
  <defs>
    <linearGradient id="wm-bone" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="#F2ECE0"/>
      <stop offset="48%" stop-color="#D8D2C0"/>
      <stop offset="100%" stop-color="#9A9382"/>
    </linearGradient>
    <linearGradient id="wm-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#9FE6D4" stop-opacity="0.5"/>
      <stop offset="50%" stop-color="#FFC2DD" stop-opacity="0.65"/>
      <stop offset="100%" stop-color="#C49BFF" stop-opacity="0.45"/>
    </linearGradient>
    <radialGradient id="wm-maw-glow" cx="50%" cy="56%" r="50%">
      <stop offset="0%" stop-color="#FFC2DD" stop-opacity="0.9"/>
      <stop offset="42%" stop-color="#FF2E88" stop-opacity="0.68"/>
      <stop offset="100%" stop-color="#FF2E88" stop-opacity="0"/>
    </radialGradient>
    <filter id="wm-shadow" x="-10%" y="-20%" width="120%" height="150%">
      <feDropShadow dx="0" dy="3" stdDeviation="4" flood-color="#040709" flood-opacity="0.88"/>
      <feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#FF2E88" flood-opacity="0.22"/>
    </filter>
  </defs>

  <g filter="url(#wm-shadow)">
    <!-- Bioluminescent throat aura behind the leading toothed 'M' maw -->
    <ellipse cx="64" cy="64" rx="42" ry="38" fill="url(#wm-maw-glow)"/>

    <!-- M (Toothed Organic Serif Maw) -->
    <g transform="translate(8, 6)">
      <path d="M 8 98 L 16 90 C 18.5 68, 18 42, 14.5 21 L 7 12 C 17 11, 27 12.5, 35 18 C 42 33, 49 48, 58 63 C 67 48, 74 33, 81 18 C 89 12.5, 99 11, 109 12 L 101.5 21 C 98 42, 97.5 68, 100 90 L 108 98 C 97 99.5, 87 98.5, 79 95 L 84 87.5 C 84.5 70, 84 54, 82 41 C 74 56, 66 70, 58 82 C 50 70, 42 56, 34 41 C 32 54, 31.5 70, 32 87.5 L 37 95 C 29 98.5, 19 99.5, 8 98 Z"
        fill="url(#wm-bone)" stroke="#081317" stroke-width="2.4" stroke-linejoin="round"/>
      <!-- Organic razor fangs lining the M's maw cleft -->
      <g fill="#F0EAE0" stroke="#081317" stroke-width="1.3" stroke-linejoin="round">
        <polygon points="37,24 48,31.5 42,36.5"/>
        <polygon points="44.5,38 55,43.5 49.5,49"/>
        <polygon points="79,24 68,31.5 74,36.5"/>
        <polygon points="71.5,38 61,43.5 66.5,49"/>
        <polygon points="37,85 46,71 47,85"/>
        <polygon points="79,85 70,71 69,85"/>
        <polygon points="52,93 58,80.5 64,93"/>
      </g>
      <!-- Suspended magenta core glint in the upper cleft -->
      <polygon points="58,14 66.5,29 58,44.5 49.5,29" fill="#FF2E88" stroke="#081317" stroke-width="1.4"/>
      <ellipse cx="58" cy="29" rx="3.1" ry="7.4" fill="#FFC2DD"/>
    </g>

    <!-- Organic serif letters: A W F A L L -->
    <g fill="url(#wm-bone)" stroke="#081317" stroke-width="2.2" stroke-linejoin="round">
      <!-- A -->
      <path d="M 134 104 L 143 96 L 171 19 L 179 19 L 207 96 L 216 104 L 188 104 L 194 96 L 187 76 L 160 76 L 153 96 L 160 104 Z M 164 66 L 183 66 L 173.5 37 Z"/>

      <!-- W -->
      <path d="M 222 19 L 248 19 L 242 26 L 256 80 L 273 25 L 281 25 L 298 80 L 312 26 L 306 19 L 330 19 L 323 26 L 302 104 L 293 104 L 276 50 L 259 104 L 250 104 L 229 26 Z"/>

      <!-- F -->
      <path d="M 344 19 L 414 19 L 411 33 L 403 27 L 367 27 L 367 57 L 399 57 L 405 51 L 405 70 L 399 65 L 367 65 L 367 96 L 376 104 L 344 104 L 352 96 L 352 27 Z"/>

      <!-- A -->
      <path d="M 418 104 L 427 96 L 455 19 L 463 19 L 491 96 L 500 104 L 472 104 L 478 96 L 471 76 L 444 76 L 437 96 L 444 104 Z M 448 66 L 467 66 L 457.5 37 Z"/>

      <!-- L -->
      <path d="M 516 19 L 548 19 L 539 27 L 539 95 L 575 95 L 584 87 L 581 104 L 516 104 L 524 96 L 524 27 Z"/>

      <!-- L -->
      <path d="M 602 19 L 634 19 L 625 27 L 625 95 L 661 95 L 670 87 L 667 104 L 602 104 L 610 96 L 610 27 Z"/>
    </g>

    <!-- Subtle bioluminescent hairline underline connecting the choir wordmark -->
    <path d="M 16 115 Q 200 112, 370 115 T 672 114" fill="none" stroke="url(#wm-sheen)" stroke-width="1.5" opacity="0.65"/>
    <circle cx="64" cy="114.5" r="2.4" fill="#FF2E88"/>
  </g>
</svg>`;
}
