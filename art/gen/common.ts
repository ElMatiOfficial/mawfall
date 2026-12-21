export interface SpriteSpec {
  name: string;
  worldW: number;
  worldH: number;
  svg: string;
}

export const PALETTE = {
  // Hive (The Susurrus)
  hiveInk: '#081317',
  hiveFleshDark: '#12262B',
  hiveFleshMid: '#1F4A4F',
  hiveFleshLight: '#2E6A6F',
  carapaceDeep: '#7C7768',
  carapaceShadow: '#A69F8D',
  carapace: '#D8D2C0',
  carapaceHighlight: '#ECE8DA',
  sheenTeal: '#9FE6D4',
  sheenViolet: '#C49BFF',
  bioGlowDark: '#99114E',
  bioGlow: '#FF2E88',
  bioCore: '#FFC2DD',
  acidDark: '#7BA614',
  acidDeep: '#4B6B0A',
  acid: '#D7FF3A',
  acidCore: '#F4FFAE',
  bloomBase: '#16302F',
  soilDark: '#3B2B18',
  soilMid: '#6B4F2A',
  soilLight: '#9C784A',

  // Compact (The Meridian Compact)
  compactInk: '#0E1217',
  compactDark: '#1A1E24',
  compactHull: '#2B2F36',
  compactSteelDark: '#474F5A',
  compactSteel: '#6B7480',
  compactSteelLight: '#9FAAB7',
  compactWhiteSteel: '#D6DCE3',
  compactWhiteHi: '#F0F4F8',
  compactOliveDark: '#3E4725',
  compactOlive: '#5E6B3A',
  compactOliveLight: '#829453',
  hazardDark: '#B36F09',
  hazard: '#FFB020',
  hazardLight: '#FFD97A',
  energyDark: '#2678B3',
  energy: '#7FD4FF',
  energyCore: '#E4F7FF',
  fireDark: '#C93E0A',
  fire: '#FF7A1A',
  fireCore: '#FFD15C',
  tracer: '#FFF6D5',
  sandbagDark: '#6A5B43',
  sandbag: '#9C8A6A',
  sandbagLight: '#C5B392',
  beaconRed: '#FF3B30',

  // Oriel Native Fauna (Gracer)
  faunaInk: '#38291A',
  faunaDark: '#967A52',
  faunaMid: '#D4BC93',
  faunaLight: '#F0E4CA',
  faunaHorn: '#6E5032',
  faunaSpot: '#B39364',

  // UI / Ground reference
  panelDark: '#0A0E10',
  parchment: '#EDE6D6',
  meadow: '#7FA34B',
} as const;

/** Format a coordinate cleanly for compact SVG paths. */
export function f(n: number): string {
  const rounded = Math.round(n * 100) / 100;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

/** Wrap SVG definitions and elements in a complete standalone SVG document. */
export function svgDoc(
  worldW: number,
  worldH: number,
  defs: string,
  body: string,
): string {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${worldW}" height="${worldH}" viewBox="0 0 ${worldW} ${worldH}">`,
    defs ? `<defs>${defs}</defs>` : '',
    body,
    `</svg>`,
  ].join('');
}

/** Shared top-left directional lighting gradients for Hive sprites. */
export function hiveDefs(): string {
  return `
    <linearGradient id="carapaceGrad" x1="12%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="${PALETTE.carapaceHighlight}"/>
      <stop offset="45%" stop-color="${PALETTE.carapace}"/>
      <stop offset="85%" stop-color="${PALETTE.carapaceShadow}"/>
      <stop offset="100%" stop-color="${PALETTE.carapaceDeep}"/>
    </linearGradient>
    <linearGradient id="carapaceSheen" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${PALETTE.sheenTeal}" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="${PALETTE.carapaceHighlight}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${PALETTE.sheenViolet}" stop-opacity="0.5"/>
    </linearGradient>
    <linearGradient id="fleshGrad" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.hiveFleshLight}"/>
      <stop offset="48%" stop-color="${PALETTE.hiveFleshMid}"/>
      <stop offset="100%" stop-color="${PALETTE.hiveFleshDark}"/>
    </linearGradient>
    <radialGradient id="bioGrad" cx="38%" cy="35%" r="65%">
      <stop offset="0%" stop-color="${PALETTE.bioCore}"/>
      <stop offset="42%" stop-color="${PALETTE.bioGlow}"/>
      <stop offset="100%" stop-color="${PALETTE.bioGlowDark}"/>
    </radialGradient>
    <radialGradient id="bioSoft" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${PALETTE.bioCore}" stop-opacity="0.95"/>
      <stop offset="45%" stop-color="${PALETTE.bioGlow}" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="${PALETTE.bioGlow}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="acidGrad" cx="34%" cy="30%" r="70%">
      <stop offset="0%" stop-color="${PALETTE.acidCore}"/>
      <stop offset="38%" stop-color="${PALETTE.acid}"/>
      <stop offset="82%" stop-color="${PALETTE.acidDark}"/>
      <stop offset="100%" stop-color="${PALETTE.acidDeep}"/>
    </radialGradient>
    <radialGradient id="pitCavity" cx="50%" cy="50%" r="55%">
      <stop offset="0%" stop-color="${PALETTE.bioCore}"/>
      <stop offset="32%" stop-color="${PALETTE.bioGlow}"/>
      <stop offset="72%" stop-color="#4A0D2B"/>
      <stop offset="100%" stop-color="${PALETTE.hiveInk}"/>
    </radialGradient>
    <linearGradient id="soilGrad" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.soilLight}"/>
      <stop offset="52%" stop-color="${PALETTE.soilMid}"/>
      <stop offset="100%" stop-color="${PALETTE.soilDark}"/>
    </linearGradient>
  `;
}

/** Shared top-left directional lighting gradients for Compact sprites & Oriel fauna. */
export function compactDefs(): string {
  return `
    <linearGradient id="steelGrad" x1="10%" y1="8%" x2="90%" y2="92%">
      <stop offset="0%" stop-color="${PALETTE.compactSteelLight}"/>
      <stop offset="45%" stop-color="${PALETTE.compactSteel}"/>
      <stop offset="100%" stop-color="${PALETTE.compactSteelDark}"/>
    </linearGradient>
    <linearGradient id="whiteSteelGrad" x1="10%" y1="8%" x2="90%" y2="92%">
      <stop offset="0%" stop-color="${PALETTE.compactWhiteHi}"/>
      <stop offset="50%" stop-color="${PALETTE.compactWhiteSteel}"/>
      <stop offset="100%" stop-color="${PALETTE.compactSteel}"/>
    </linearGradient>
    <linearGradient id="oliveGrad" x1="12%" y1="10%" x2="88%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.compactOliveLight}"/>
      <stop offset="48%" stop-color="${PALETTE.compactOlive}"/>
      <stop offset="100%" stop-color="${PALETTE.compactOliveDark}"/>
    </linearGradient>
    <linearGradient id="hullGrad" x1="12%" y1="10%" x2="88%" y2="90%">
      <stop offset="0%" stop-color="#404650"/>
      <stop offset="50%" stop-color="${PALETTE.compactHull}"/>
      <stop offset="100%" stop-color="${PALETTE.compactDark}"/>
    </linearGradient>
    <linearGradient id="hazardGrad" x1="10%" y1="10%" x2="90%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.hazardLight}"/>
      <stop offset="48%" stop-color="${PALETTE.hazard}"/>
      <stop offset="100%" stop-color="${PALETTE.hazardDark}"/>
    </linearGradient>
    <radialGradient id="energyGrad" cx="35%" cy="32%" r="68%">
      <stop offset="0%" stop-color="${PALETTE.energyCore}"/>
      <stop offset="45%" stop-color="${PALETTE.energy}"/>
      <stop offset="100%" stop-color="${PALETTE.energyDark}"/>
    </radialGradient>
    <radialGradient id="fireGrad" cx="35%" cy="40%" r="68%">
      <stop offset="0%" stop-color="${PALETTE.tracer}"/>
      <stop offset="38%" stop-color="${PALETTE.fireCore}"/>
      <stop offset="72%" stop-color="${PALETTE.fire}"/>
      <stop offset="100%" stop-color="${PALETTE.fireDark}"/>
    </radialGradient>
    <linearGradient id="sandbagGrad" x1="10%" y1="10%" x2="90%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.sandbagLight}"/>
      <stop offset="52%" stop-color="${PALETTE.sandbag}"/>
      <stop offset="100%" stop-color="${PALETTE.sandbagDark}"/>
    </linearGradient>
    <linearGradient id="faunaGrad" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="${PALETTE.faunaLight}"/>
      <stop offset="50%" stop-color="${PALETTE.faunaMid}"/>
      <stop offset="100%" stop-color="${PALETTE.faunaDark}"/>
    </linearGradient>
  `;
}

/** Generate vertex string for a regular polygon (e.g. octagon/hexagon). */
export function regularPolyPoints(
  cx: number,
  cy: number,
  radius: number,
  sides: number,
  rotDeg = 0,
): string {
  const pts: string[] = [];
  const radOffset = (rotDeg * Math.PI) / 180;
  for (let i = 0; i < sides; i++) {
    const a = radOffset + (i * Math.PI * 2) / sides;
    pts.push(`${f(cx + Math.cos(a) * radius)},${f(cy + Math.sin(a) * radius)}`);
  }
  return pts.join(' ');
}

/** Render a rectangle filled with crisp diagonal black/amber hazard stripes. */
export function hazardStripeBox(
  x: number,
  y: number,
  w: number,
  h: number,
  stripeW: number,
  clipId: string,
): { clipDef: string; element: string } {
  const clipDef = `<clipPath id="${clipId}"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/></clipPath>`;
  const stripes: string[] = [];
  const span = w + h + stripeW * 4;
  for (let offset = -h - stripeW * 2; offset < span; offset += stripeW * 2) {
    const x0 = x + offset;
    stripes.push(
      `<polygon points="${f(x0)},${f(y + h)} ${f(x0 + stripeW)},${f(y + h)} ${f(x0 + h + stripeW)},${f(y)} ${f(x0 + h)},${f(y)}" fill="${PALETTE.compactDark}"/>`,
    );
  }
  const element = `
    <g clip-path="url(#${clipId})">
      <rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${PALETTE.hazard}"/>
      ${stripes.join('')}
    </g>
    <rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>
  `;
  return { clipDef, element };
}

/** Generate small metallic rivet dots along a list of [x, y] pairs. */
export function rivetDots(
  coords: ReadonlyArray<readonly [number, number]>,
  r = 0.55,
  color: string = PALETTE.compactSteelLight,
): string {
  return coords
    .map(
      ([cx, cy]) =>
        `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="${color}" stroke="${PALETTE.compactDark}" stroke-width="0.25"/>`,
    )
    .join('');
}
