import { PALETTE, type SpriteSpec, f, hiveDefs, svgDoc } from './common';

function genSplatHive(): SpriteSpec {
  const body = `
    <!-- Irregular organic dark-teal ichor pool -->
    <path d="M 8.2 2.4 C 10.2 2.2, 11.4 4.1, 13.4 4.8 C 14.8 5.4, 14.4 7.6, 12.8 8.6 C 14.2 10.4, 13.6 13.4, 11.2 13.4 C 9.4 13.4, 8.8 11.8, 7.2 13.2 C 5.2 14.8, 2.8 13.2, 3.2 10.8 C 3.6 9.0, 1.8 8.0, 2.2 6.0 C 2.6 4.2, 4.8 4.4, 6.0 3.2 C 6.6 2.6, 7.2 2.5, 8.2 2.4 Z"
      fill="url(#fleshGrad)" fill-opacity="0.92" stroke="${PALETTE.hiveInk}" stroke-width="0.6"/>

    <!-- Bioluminescent magenta ichor core splatter -->
    <path d="M 7.8 4.6 C 9.4 4.4, 10.6 5.8, 11.4 7.2 C 12.0 8.4, 11.0 10.4, 9.4 10.6 C 7.8 10.8, 6.6 11.6, 5.4 10.4 C 4.2 9.2, 4.6 7.4, 5.6 6.2 C 6.4 5.2, 6.8 4.7, 7.8 4.6 Z"
      fill="url(#bioGrad)" fill-opacity="0.88"/>
    <ellipse cx="7.4" cy="7.2" rx="1.6" ry="1.1" transform="rotate(-24 7.4 7.2)"
      fill="${PALETTE.bioCore}" fill-opacity="0.85"/>

    <!-- Stray radial splatter droplets -->
    <circle cx="14.2" cy="2.6" r="0.95" fill="${PALETTE.bioGlow}" fill-opacity="0.9"/>
    <circle cx="2.0" cy="3.0" r="0.8" fill="${PALETTE.hiveFleshMid}"/>
    <circle cx="13.8" cy="13.8" r="0.75" fill="${PALETTE.bioGlow}" fill-opacity="0.85"/>
    <circle cx="2.2" cy="13.6" r="0.9" fill="${PALETTE.hiveFleshDark}"/>
    <circle cx="9.2" cy="14.6" r="0.6" fill="${PALETTE.bioCore}" fill-opacity="0.8"/>
  `;

  return {
    name: 'splat_hive_0',
    worldW: 16,
    worldH: 16,
    svg: svgDoc(16, 16, hiveDefs(), body),
  };
}

function genSplatAcid(): SpriteSpec {
  const body = `
    <!-- Sizzling chartreuse digestive acid puddle -->
    <path d="M 7.4 2.2 C 9.6 1.8, 11.2 3.8, 13.0 4.6 C 14.8 5.4, 14.8 7.8, 13.0 9.0 C 13.8 11.2, 12.6 13.8, 10.0 13.6 C 8.4 13.4, 7.6 12.4, 6.0 13.6 C 3.8 14.6, 1.8 12.6, 2.6 10.2 C 3.0 8.6, 1.4 7.2, 2.4 5.4 C 3.4 3.6, 5.4 2.6, 7.4 2.2 Z"
      fill="url(#acidGrad)" fill-opacity="0.92" stroke="${PALETTE.acidDeep}" stroke-width="0.65"/>

    <!-- Hot sizzling foam rings & bright bubbles -->
    <circle cx="6.4" cy="6.6" r="2.0" fill="${PALETTE.acidCore}" fill-opacity="0.75"/>
    <circle cx="10.2" cy="9.4" r="1.5" fill="none" stroke="${PALETTE.acidCore}" stroke-width="0.7"/>
    <circle cx="9.6" cy="5.8" r="0.9" fill="${PALETTE.acidCore}"/>
    <circle cx="5.2" cy="10.4" r="1.15" fill="${PALETTE.acid}" stroke="${PALETTE.acidCore}" stroke-width="0.55"/>

    <!-- Stray acid splatter beads -->
    <circle cx="14.2" cy="3.0" r="0.9" fill="${PALETTE.acid}" stroke="${PALETTE.acidDeep}" stroke-width="0.35"/>
    <circle cx="1.8" cy="2.8" r="0.75" fill="${PALETTE.acidDark}"/>
    <circle cx="14.0" cy="13.2" r="0.8" fill="${PALETTE.acidCore}"/>
    <circle cx="3.0" cy="14.2" r="0.7" fill="${PALETTE.acid}"/>
  `;

  return {
    name: 'splat_acid_0',
    worldW: 16,
    worldH: 16,
    svg: svgDoc(16, 16, hiveDefs(), body),
  };
}

function genMusterFlag(): SpriteSpec {
  const body = `
    <!-- Organic pulsing magenta beacon ring at ground anchor -->
    <ellipse cx="10.5" cy="19.6" rx="8.4" ry="3.2"
      fill="none" stroke="${PALETTE.bioGlow}" stroke-width="1.35" stroke-opacity="0.9"/>
    <ellipse cx="10.5" cy="19.6" rx="4.8" ry="1.8"
      fill="url(#bioGrad)" fill-opacity="0.85" stroke="${PALETTE.hiveInk}" stroke-width="0.6"/>

    <!-- Unfurling luminous magenta pheromone-tendril pennant -->
    <path d="M 10.8 4.4 C 15.6 3.6, 19.6 5.4, 22.6 4.2 C 20.4 7.4, 19.2 8.2, 21.6 10.6 C 17.8 10.4, 14.8 11.8, 10.8 11.4 Z"
      fill="url(#bioGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.8" stroke-linejoin="round"/>
    <!-- Bright inner tendril veins -->
    <path d="M 11.4 6.6 Q 16.2 6.0 20.6 5.4 M 11.4 9.2 Q 15.8 8.8 19.4 9.6"
      fill="none" stroke="${PALETTE.bioCore}" stroke-width="0.85" stroke-linecap="round"/>

    <!-- Curved dark-teal & pearl-bone spined beacon stalk -->
    <path d="M 10.5 19.6 C 9.2 14.4, 9.4 8.6, 10.6 2.8"
      fill="none" stroke="${PALETTE.hiveInk}" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M 10.5 19.6 C 9.2 14.4, 9.4 8.6, 10.6 2.8"
      fill="none" stroke="url(#carapaceGrad)" stroke-width="1.75" stroke-linecap="round"/>

    <!-- Root bone claws gripping the beacon ring -->
    <path d="M 6.2 19.8 Q 8.4 17.4 10.5 18.6 Q 12.6 17.4 14.8 19.8"
      fill="none" stroke="${PALETTE.carapace}" stroke-width="1.2" stroke-linecap="round"/>

    <!-- Glowing spire tip node -->
    <circle cx="10.6" cy="2.8" r="2.1" fill="${PALETTE.bioGlow}" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
    <circle cx="10.4" cy="2.6" r="0.95" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: 'muster_flag_0',
    worldW: 24,
    worldH: 24,
    svg: svgDoc(24, 24, hiveDefs(), body),
  };
}

function genTargetMark(): SpriteSpec {
  const cx = 14;
  const cy = 14;

  // Four razor pearl-bone claws converging inward at 45°, 135°, 225°, 315°
  const claws: string[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const tipX = cx + Math.cos(a) * 4.4;
    const tipY = cy + Math.sin(a) * 4.4;
    const baseOutX = cx + Math.cos(a) * 12.8;
    const baseOutY = cy + Math.sin(a) * 12.8;
    const sideLX = cx + Math.cos(a - 0.34) * 11.4;
    const sideLY = cy + Math.sin(a - 0.34) * 11.4;
    const sideRX = cx + Math.cos(a + 0.34) * 11.4;
    const sideRY = cy + Math.sin(a + 0.34) * 11.4;
    const midX = cx + Math.cos(a) * 8.6;
    const midY = cy + Math.sin(a) * 8.6;

    claws.push(`
      <path d="M ${f(tipX)} ${f(tipY)} L ${f(sideLX)} ${f(sideLY)} Q ${f(baseOutX)} ${f(baseOutY)} ${f(sideRX)} ${f(sideRY)} L ${f(tipX)} ${f(tipY)} Z"
        fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.85" stroke-linejoin="round"/>
      <line x1="${f(tipX)}" y1="${f(tipY)}" x2="${f(midX)}" y2="${f(midY)}"
        stroke="${PALETTE.bioGlow}" stroke-width="1.0" stroke-linecap="round"/>
    `);
  }

  const body = `
    <!-- Delicate organic magenta convergence ring -->
    <circle cx="${cx}" cy="${cy}" r="9.4"
      fill="none" stroke="${PALETTE.bioGlow}" stroke-width="1.35" stroke-dasharray="5.2 4.2"/>
    <circle cx="${cx}" cy="${cy}" r="6.4"
      fill="none" stroke="${PALETTE.bioCore}" stroke-width="0.75" stroke-opacity="0.85"/>

    <!-- Four converging bone talons -->
    ${claws.join('')}

    <!-- Blazing magenta cross-pulse core -->
    <polygon points="14,10.2 15.2,12.8 17.8,14 15.2,15.2 14,17.8 12.8,15.2 10.2,14 12.8,12.8"
      fill="${PALETTE.bioGlow}" stroke="${PALETTE.hiveInk}" stroke-width="0.45"/>
    <circle cx="${cx}" cy="${cy}" r="1.45" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: 'target_mark_0',
    worldW: 28,
    worldH: 28,
    svg: svgDoc(28, 28, hiveDefs(), body),
  };
}

/**
 * Generate the canonical MAWFALL favicon SVG:
 * Toothed organic serif 'M' maw glyph in pearl-bone (#D8D2C0) & bio-glow (#FF2E88)
 * set over an obsidian (#0A0E10) circular disc.
 */
export function generateFaviconSvg(): string {
  const defs = `
    <linearGradient id="favBone" x1="12%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="${PALETTE.carapaceHighlight}"/>
      <stop offset="52%" stop-color="${PALETTE.carapace}"/>
      <stop offset="100%" stop-color="${PALETTE.carapaceShadow}"/>
    </linearGradient>
    <radialGradient id="favMaw" cx="50%" cy="56%" r="48%">
      <stop offset="0%" stop-color="${PALETTE.bioCore}"/>
      <stop offset="44%" stop-color="${PALETTE.bioGlow}"/>
      <stop offset="100%" stop-color="#3E0822" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="favDisc" cx="35%" cy="30%" r="72%">
      <stop offset="0%" stop-color="#142327"/>
      <stop offset="68%" stop-color="${PALETTE.panelDark}"/>
      <stop offset="100%" stop-color="#050809"/>
    </radialGradient>
  `;

  const body = `
    <!-- Dark obsidian emblem disc -->
    <circle cx="32" cy="32" r="30.5" fill="url(#favDisc)" stroke="${PALETTE.hiveFleshMid}" stroke-width="1.6"/>
    <circle cx="32" cy="32" r="27.2" fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.85" stroke-opacity="0.45"/>

    <!-- Bioluminescent throat glow inside the Maw cavity -->
    <ellipse cx="32" cy="35.5" rx="14.5" ry="13.5" fill="url(#favMaw)"/>

    <!-- Organic toothed serif 'M' maw glyph -->
    <path d="M 10.5 50.5
             L 14.2 46.8
             C 15.2 37.0, 15.0 26.2, 13.6 17.6
             L 10.4 14.0
             C 14.8 13.6, 18.8 14.2, 22.0 16.6
             C 24.8 22.4, 27.8 28.4, 32.0 34.4
             C 36.2 28.4, 39.2 22.4, 42.0 16.6
             C 45.2 14.2, 49.2 13.6, 53.6 14.0
             L 50.4 17.6
             C 49.0 26.2, 48.8 37.0, 49.8 46.8
             L 53.5 50.5
             C 49.0 51.0, 44.6 50.6, 41.2 49.2
             L 43.2 46.2
             C 43.4 39.2, 43.2 32.8, 42.4 27.6
             C 39.0 33.4, 35.6 38.8, 32.0 43.6
             C 28.4 38.8, 25.0 33.4, 21.6 27.6
             C 20.8 32.8, 20.6 39.2, 20.8 46.2
             L 22.8 49.2
             C 19.4 50.6, 15.0 51.0, 10.5 50.5 Z"
      fill="url(#favBone)" stroke="${PALETTE.hiveInk}" stroke-width="1.6" stroke-linejoin="round"/>

    <!-- Sharp organic fangs lining the inner maw valley -->
    <g fill="${PALETTE.carapaceHighlight}" stroke="${PALETTE.hiveInk}" stroke-width="0.9" stroke-linejoin="round">
      <!-- Upper left inner teeth -->
      <polygon points="23.2,19.4 27.8,22.4 25.4,24.4"/>
      <polygon points="26.4,25.2 30.8,27.2 28.6,29.5"/>
      <!-- Upper right inner teeth -->
      <polygon points="40.8,19.4 36.2,22.4 38.6,24.4"/>
      <polygon points="37.6,25.2 33.2,27.2 35.4,29.5"/>
      <!-- Lower jaw upward teeth guarding the throat -->
      <polygon points="22.8,44.6 26.8,38.8 27.2,44.4"/>
      <polygon points="41.2,44.6 37.2,38.8 36.8,44.4"/>
      <polygon points="29.4,48.0 32.0,43.0 34.6,48.0"/>
    </g>

    <!-- Blazing magenta eye-core suspended in the maw cleft -->
    <polygon points="32,14.8 35.6,21.0 32,27.4 28.4,21.0"
      fill="${PALETTE.bioGlow}" stroke="${PALETTE.hiveInk}" stroke-width="0.9"/>
    <ellipse cx="32" cy="21.0" rx="1.4" ry="3.2" fill="${PALETTE.bioCore}"/>
  `;

  return svgDoc(64, 64, defs, body);
}

export function generateMarkerSprites(): SpriteSpec[] {
  return [
    genSplatHive(),
    genSplatAcid(),
    genMusterFlag(),
    genTargetMark(),
  ];
}
