import { PALETTE, type SpriteSpec, f, hiveDefs, svgDoc } from './common';

function genBroodheart(frame: number): SpriteSpec {
  const beat = frame === 1 ? 1.14 : 0.96;
  const cx = 32;
  const cy = 32;

  // 6 organic curved bone ribs arching from outer perimeter toward the central core
  const arches: string[] = [];
  const vents: string[] = [];
  const rootVeins: string[] = [];

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6;
    const aMid = a + Math.PI / 6;
    const xOut = cx + Math.cos(a) * 28.5;
    const yOut = cy + Math.sin(a) * 28.5;
    const xCtrlL = cx + Math.cos(a - 0.28) * 20;
    const yCtrlL = cy + Math.sin(a - 0.28) * 20;
    const xCtrlR = cx + Math.cos(a + 0.22) * 18;
    const yCtrlR = cy + Math.sin(a + 0.22) * 18;
    const xInL = cx + Math.cos(a - 0.2) * 11.2;
    const yInL = cy + Math.sin(a - 0.2) * 11.2;
    const xInR = cx + Math.cos(a + 0.16) * 11.2;
    const yInR = cy + Math.sin(a + 0.16) * 11.2;

    arches.push(`
      <path d="M ${f(xOut)} ${f(yOut)} Q ${f(xCtrlL)} ${f(yCtrlL)} ${f(xInL)} ${f(yInL)} L ${f(xInR)} ${f(yInR)} Q ${f(xCtrlR)} ${f(yCtrlR)} ${f(xOut)} ${f(yOut)} Z"
        fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.1" stroke-linejoin="round"/>
      <path d="M ${f(cx + Math.cos(a - 0.04) * 25.5)} ${f(cy + Math.sin(a - 0.04) * 25.5)} Q ${f(cx + Math.cos(a - 0.18) * 19)} ${f(cy + Math.sin(a - 0.18) * 19)} ${f(cx + Math.cos(a - 0.1) * 12.2)} ${f(cy + Math.sin(a - 0.1) * 12.2)}"
        fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.9" stroke-linecap="round"/>
    `);

    // Radial respiratory vent nestled between ribs
    const vx = cx + Math.cos(aMid) * 19.6;
    const vy = cy + Math.sin(aMid) * 19.6;
    const ventR = frame === 1 ? 3.2 : 2.6;
    vents.push(`
      <g>
        <circle cx="${f(vx)}" cy="${f(vy)}" r="${f(ventR + 1.2)}"
          fill="${PALETTE.hiveFleshDark}" stroke="${PALETTE.hiveInk}" stroke-width="0.9"/>
        <circle cx="${f(vx)}" cy="${f(vy)}" r="${f(ventR)}"
          fill="url(#pitCavity)"/>
        <circle cx="${f(vx - 0.4)}" cy="${f(vy - 0.4)}" r="${f(ventR * 0.42)}"
          fill="${PALETTE.bioCore}" fill-opacity="${frame === 1 ? '0.95' : '0.65'}"/>
      </g>
    `);

    // Glowing Bloom root veins pulsing from core outward
    const rx = cx + Math.cos(aMid) * 27.5;
    const ry = cy + Math.sin(aMid) * 27.5;
    rootVeins.push(
      `<path d="M ${f(cx + Math.cos(aMid) * 11)} ${f(cy + Math.sin(aMid) * 11)} Q ${f(cx + Math.cos(aMid + 0.12) * 19)} ${f(cy + Math.sin(aMid + 0.12) * 19)} ${f(rx)} ${f(ry)}" fill="none" stroke="${PALETTE.bioGlow}" stroke-width="${frame === 1 ? '1.35' : '1.0'}" stroke-opacity="${frame === 1 ? '0.9' : '0.65'}" stroke-linecap="round"/>`,
    );
  }

  // Asymmetric organic 12-lobed mound perimeter
  const moundPts: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const r = i % 2 === 0 ? 29.8 : 25.4 + (i % 3 === 1 ? 1.2 : -0.6);
    moundPts.push(`${f(cx + Math.cos(a) * r)},${f(cy + Math.sin(a) * r)}`);
  }

  const body = `
    <!-- Organic lobed heart-mound base -->
    <polygon points="${moundPts.join(' ')}"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.35" stroke-linejoin="round"/>
    <circle cx="${cx}" cy="${cy}" r="24.5"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.0"/>

    <!-- Pulsing magenta capillary veins -->
    ${rootVeins.join('')}

    <!-- Radial respiratory vents -->
    ${vents.join('')}

    <!-- Six vaulted pearl-bone arches -->
    ${arches.join('')}

    <!-- Central beating fleshy collar & bone crown ring -->
    <circle cx="${cx}" cy="${cy}" r="${f(12.2 * (frame === 1 ? 1.04 : 0.99))}"
      fill="${PALETTE.hiveFleshDark}" stroke="${PALETTE.hiveInk}" stroke-width="1.15"/>
    <circle cx="${cx}" cy="${cy}" r="${f(10.8 * (frame === 1 ? 1.04 : 0.99))}"
      fill="none" stroke="url(#carapaceGrad)" stroke-width="2.1"/>
    <circle cx="${cx}" cy="${cy}" r="${f(10.8 * (frame === 1 ? 1.04 : 0.99))}"
      fill="none" stroke="url(#carapaceSheen)" stroke-width="1.3"/>

    <!-- Beating magenta core cavity -->
    <circle cx="${cx}" cy="${cy}" r="${f(8.9 * beat)}" fill="url(#pitCavity)"/>
    <circle cx="${cx}" cy="${cy}" r="${f(6.2 * beat)}" fill="url(#bioGrad)"/>
    <!-- Inner fleshy heartbeat ridges -->
    <path d="M ${f(cx - 4.5 * beat)} ${cy} Q ${cx} ${f(cy - 3.6 * beat)} ${f(cx + 4.5 * beat)} ${cy} Q ${cx} ${f(cy + 3.6 * beat)} ${f(cx - 4.5 * beat)} ${cy} Z"
      fill="${PALETTE.bioCore}" fill-opacity="${frame === 1 ? '0.96' : '0.78'}"/>
    <circle cx="${cx - 1.2}" cy="${cy - 1.2}" r="${f(2.4 * beat)}" fill="#FFFFFF" fill-opacity="${frame === 1 ? '0.88' : '0.55'}"/>
  `;

  return {
    name: `broodheart_${frame}`,
    worldW: 64,
    worldH: 64,
    svg: svgDoc(64, 64, hiveDefs(), body),
  };
}

function genBirthingPit(frame: number): SpriteSpec {
  const cx = 16;
  const cy = 16;
  const open = frame === 1;
  const innerGap = open ? 6.8 : 2.3;

  // 5 bone spurs framing the sunken crater rim
  const rimSpurs: string[] = [];
  const petals: string[] = [];

  for (let i = 0; i < 5; i++) {
    const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
    const aNext = ((i + 1) * Math.PI * 2) / 5 - Math.PI / 2;
    const aMid = (a + aNext) / 2;

    // Outer bone flange horn-spurs forming an iconic 5-pointed organic flower silhouette
    const bx0 = cx + Math.cos(a - 0.34) * 11.2;
    const by0 = cy + Math.sin(a - 0.34) * 11.2;
    const bxTip = cx + Math.cos(a) * 15.5;
    const byTip = cy + Math.sin(a) * 15.5;
    const bx1 = cx + Math.cos(a + 0.34) * 11.2;
    const by1 = cy + Math.sin(a + 0.34) * 11.2;
    const bxIn = cx + Math.cos(a) * 8.8;
    const byIn = cy + Math.sin(a) * 8.8;

    rimSpurs.push(`
      <path d="M ${f(bx0)} ${f(by0)} Q ${f(bxTip)} ${f(byTip)} ${f(bx1)} ${f(by1)} L ${f(bxIn)} ${f(byIn)} Z"
        fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.9" stroke-linejoin="round"/>
    `);

    // 5 petal-like fleshy lips that flex wide open in frame 1
    const baseR = open ? 11.6 : 10.6;
    const pBase0X = cx + Math.cos(aMid - 0.52) * baseR;
    const pBase0Y = cy + Math.sin(aMid - 0.52) * baseR;
    const pBase1X = cx + Math.cos(aMid + 0.52) * baseR;
    const pBase1Y = cy + Math.sin(aMid + 0.52) * baseR;
    const pTipX = cx + Math.cos(aMid) * innerGap;
    const pTipY = cy + Math.sin(aMid) * innerGap;
    const pCtrl0X = cx + Math.cos(aMid - 0.25) * (open ? 9.8 : 6.4);
    const pCtrl0Y = cy + Math.sin(aMid - 0.25) * (open ? 9.8 : 6.4);
    const pCtrl1X = cx + Math.cos(aMid + 0.25) * (open ? 9.8 : 6.4);
    const pCtrl1Y = cy + Math.sin(aMid + 0.25) * (open ? 9.8 : 6.4);

    petals.push(`
      <path d="M ${f(pBase0X)} ${f(pBase0Y)} Q ${f(pCtrl0X)} ${f(pCtrl0Y)} ${f(pTipX)} ${f(pTipY)} Q ${f(pCtrl1X)} ${f(pCtrl1Y)} ${f(pBase1X)} ${f(pBase1Y)} Z"
        fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.85" stroke-linejoin="round"/>
      <path d="M ${f(cx + Math.cos(aMid) * (baseR - 1.2))} ${f(cy + Math.sin(aMid) * (baseR - 1.2))} L ${f(cx + Math.cos(aMid) * (innerGap + 0.9))} ${f(cy + Math.sin(aMid) * (innerGap + 0.9))}"
        stroke="${PALETTE.bioGlow}" stroke-width="0.7" stroke-opacity="${open ? '0.95' : '0.55'}" stroke-linecap="round"/>
    `);
  }

  const body = `
    <!-- Dark fleshy crater mound (tighter core so 5 bone petals define outer silhouette) -->
    <circle cx="${cx}" cy="${cy}" r="11.6" fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05"/>

    <!-- Knobby pearl-bone rim spurs -->
    ${rimSpurs.join('')}

    <!-- Sunken wet rim bevel -->
    <circle cx="${cx}" cy="${cy}" r="10.4" fill="${PALETTE.hiveFleshDark}" stroke="${PALETTE.carapace}" stroke-width="1.35"/>

    <!-- Deep glowing magenta birthing abyss -->
    <circle cx="${cx}" cy="${cy}" r="${open ? '9.2' : '8.2'}" fill="url(#pitCavity)"/>
    ${
      open
        ? `<circle cx="${cx}" cy="${cy}" r="5.6" fill="url(#bioGrad)"/>
           <circle cx="14.6" cy="14.8" r="1.7" fill="${PALETTE.bioCore}" fill-opacity="0.9"/>
           <circle cx="17.8" cy="16.5" r="1.4" fill="${PALETTE.carapaceHighlight}" fill-opacity="0.85"/>
           <circle cx="15.5" cy="18.2" r="1.2" fill="${PALETTE.bioCore}" fill-opacity="0.8"/>`
        : `<circle cx="${cx}" cy="${cy}" r="2.6" fill="${PALETTE.bioCore}" fill-opacity="0.75"/>`
    }

    <!-- Five flexing petal lips -->
    ${petals.join('')}

    <!-- Top-left wet rim gleam -->
    <path d="M 8.2 9.4 A 11.2 11.2 0 0 1 18.8 5.2"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="1.05" stroke-linecap="round"/>
  `;

  return {
    name: `birthing_pit_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, hiveDefs(), body),
  };
}

function genGutPool(frame: number): SpriteSpec {
  const cx = 16;
  const cy = 16;
  const alt = frame === 1;

  // 8 curved bone ribs cradling the wide oval digestive basin
  const ribs: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.22;
    const rx0 = cx + Math.cos(a) * 15.2;
    const ry0 = cy + Math.sin(a) * 11.4;
    const rx1 = cx + Math.cos(a) * 10.2;
    const ry1 = cy + Math.sin(a) * 7.6;
    const aL = a - 0.19;
    const aR = a + 0.19;
    ribs.push(`
      <path d="M ${f(cx + Math.cos(aL) * 14.0)} ${f(cy + Math.sin(aL) * 10.5)} Q ${f(rx0)} ${f(ry0)} ${f(cx + Math.cos(aR) * 14.0)} ${f(cy + Math.sin(aR) * 10.5)} L ${f(rx1)} ${f(ry1)} Z"
        fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.78" stroke-linejoin="round"/>
    `);
  }

  // Animated acid bubbles between frame 0 and frame 1
  const bubbles = alt
    ? `
      <circle cx="15.8" cy="15.5" r="3.4" fill="${PALETTE.acid}" stroke="${PALETTE.acidCore}" stroke-width="0.8"/>
      <circle cx="14.7" cy="14.4" r="1.1" fill="${PALETTE.acidCore}"/>
      <circle cx="10.8" cy="18.2" r="1.7" fill="${PALETTE.acidCore}" fill-opacity="0.85" stroke="${PALETTE.acidDark}" stroke-width="0.45"/>
      <circle cx="21.0" cy="13.2" r="2.0" fill="${PALETTE.acid}" stroke="${PALETTE.acidCore}" stroke-width="0.65"/>
      <circle cx="20.4" cy="12.6" r="0.65" fill="${PALETTE.acidCore}"/>
      <circle cx="19.6" cy="19.4" r="1.2" fill="${PALETTE.acidCore}" fill-opacity="0.8"/>
      <circle cx="11.6" cy="12.6" r="1.5" fill="none" stroke="${PALETTE.acidCore}" stroke-width="0.6" stroke-opacity="0.8"/>
    `
    : `
      <circle cx="12.2" cy="13.8" r="2.5" fill="${PALETTE.acid}" stroke="${PALETTE.acidCore}" stroke-width="0.7"/>
      <circle cx="11.5" cy="13.0" r="0.85" fill="${PALETTE.acidCore}"/>
      <circle cx="19.4" cy="17.8" r="2.6" fill="${PALETTE.acid}" stroke="${PALETTE.acidCore}" stroke-width="0.7"/>
      <circle cx="18.6" cy="17.0" r="0.85" fill="${PALETTE.acidCore}"/>
      <circle cx="16.2" cy="12.4" r="1.25" fill="${PALETTE.acidCore}" fill-opacity="0.85"/>
      <circle cx="14.6" cy="19.4" r="1.6" fill="none" stroke="${PALETTE.acidCore}" stroke-width="0.6" stroke-opacity="0.75"/>
    `;

  const body = `
    <!-- Wide organic fleshy oval cauldron hull -->
    <ellipse cx="${cx}" cy="${cy}" rx="14.6" ry="10.8"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05"/>

    <!-- Magenta feeder capillaries reaching into basin -->
    <g fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.95" stroke-opacity="0.82">
      <path d="M 2.4 16 L 6.2 16"/>
      <path d="M 25.8 16 L 29.6 16"/>
      <path d="M 16 5.6 L 16 8.2"/>
      <path d="M 16 23.8 L 16 26.4"/>
    </g>

    <!-- Brimming glowing chartreuse digestive acid vat -->
    <ellipse cx="${cx}" cy="${cy}" rx="11.8" ry="8.4"
      fill="url(#acidGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.0"/>

    <!-- Swirling darker digestive eddies -->
    <path d="M 8.5 15.5 C 10.5 11.2, 18.5 10.4, 22.8 14.2"
      fill="none" stroke="${PALETTE.acidDark}" stroke-width="1.2" stroke-opacity="0.55" stroke-linecap="round"/>
    <path d="M 9.6 19.2 C 13.8 22.4, 21.2 21.0, 23.8 17.0"
      fill="none" stroke="${PALETTE.acidDeep}" stroke-width="1.1" stroke-opacity="0.55" stroke-linecap="round"/>

    <!-- Bubbling acid animation -->
    ${bubbles}

    <!-- Curved bone ribs gripping the basin edge -->
    ${ribs.join('')}

    <!-- Gloss highlight along top-left rim -->
    <path d="M 8.0 10.6 C 10.4 7.8, 15.2 6.8, 19.6 7.8"
      fill="none" stroke="${PALETTE.acidCore}" stroke-width="0.85" stroke-opacity="0.7" stroke-linecap="round"/>
  `;

  return {
    name: `gut_pool_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, hiveDefs(), body),
  };
}

function genChoirSpire(frame: number): SpriteSpec {
  const pulse = frame === 1;
  const holeScale = pulse ? 1.18 : 0.94;

  // 5 resonance flute-holes along the twisted horn shaft
  const holes: Array<[number, number, number]> = [
    [11.4, 33.0, 2.0],
    [13.4, 26.8, 1.85],
    [10.8, 20.6, 1.7],
    [13.0, 14.8, 1.45],
    [11.6, 9.6, 1.15],
  ];

  const body = `
    <!-- Grounded organic flesh pedestal & clinging bone roots -->
    <ellipse cx="12" cy="41.8" rx="9.8" ry="5.0"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05"/>
    <!-- Radiating magenta Hush root veins -->
    <g fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.95" stroke-opacity="${pulse ? '0.95' : '0.68'}" stroke-linecap="round">
      <path d="M 4.4 42.8 Q 8.0 41.2 11.2 40.5"/>
      <path d="M 19.6 42.8 Q 16.0 41.2 12.8 40.5"/>
      <path d="M 12 45.6 L 12 41.0"/>
    </g>
    <!-- Clinging pearl-bone buttress claws -->
    <path d="M 4.5 41.6 C 5.8 36.2, 8.2 34.4, 10.2 33.8 L 9.8 40.8 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.85" stroke-linejoin="round"/>
    <path d="M 19.5 41.6 C 18.2 36.2, 15.8 34.4, 13.8 33.8 L 14.2 40.8 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.85" stroke-linejoin="round"/>

    <!-- Twisted organic pearl-bone spire-horn (tall 3/4 silhouette) -->
    <path d="M 6.8 40.5 C 6.2 34.2, 7.2 28.0, 8.6 22.8 C 9.8 18.0, 8.4 12.6, 11.0 5.4 L 12.5 1.8 C 14.8 6.4, 15.8 11.8, 15.6 17.0 C 15.4 22.4, 17.4 28.2, 17.2 40.5 C 14.6 42.6, 9.4 42.6, 6.8 40.5 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05" stroke-linejoin="round"/>

    <!-- Helical fluted twist grooves & sheen -->
    <path d="M 7.8 36.5 C 10.8 32.8, 14.6 29.8, 16.6 26.2"
      fill="none" stroke="${PALETTE.hiveInk}" stroke-width="0.85" stroke-linecap="round"/>
    <path d="M 8.2 26.2 C 11.0 22.8, 13.8 19.8, 15.6 16.2"
      fill="none" stroke="${PALETTE.hiveInk}" stroke-width="0.8" stroke-linecap="round"/>
    <path d="M 9.2 16.6 C 11.4 13.8, 13.4 11.4, 14.6 8.4"
      fill="none" stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linecap="round"/>
    <path d="M 8.4 38.6 C 7.9 31.8, 9.2 24.4, 10.2 18.0 C 10.9 12.8, 10.5 8.8, 12.1 3.6"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="1.15" stroke-linecap="round"/>
    <path d="M 15.2 37.8 C 15.8 30.8, 14.5 23.4, 14.4 16.6 C 14.4 12.0, 14.1 8.4, 13.0 4.5"
      fill="none" stroke="url(#carapaceSheen)" stroke-width="1.35" stroke-linecap="round"/>

    <!-- Glowing magenta resonance holes along the horn -->
    ${holes
      .map(
        ([hx, hy, hr]) => `
      <ellipse cx="${f(hx)}" cy="${f(hy)}" rx="${f(hr * 0.85 * holeScale)}" ry="${f(hr * 1.15 * holeScale)}"
        fill="url(#pitCavity)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
      <ellipse cx="${f(hx - 0.2)}" cy="${f(hy - 0.2)}" rx="${f(hr * 0.42 * holeScale)}" ry="${f(hr * 0.6 * holeScale)}"
        fill="${PALETTE.bioCore}" fill-opacity="${pulse ? '0.98' : '0.78'}"/>
    `,
      )
      .join('')}

    <!-- Subtle acoustic crest gleam at horn tip -->
    ${
      pulse
        ? `<circle cx="12.4" cy="3.0" r="1.8" fill="${PALETTE.bioGlow}" fill-opacity="0.85"/>
           <circle cx="12.4" cy="3.0" r="0.85" fill="${PALETTE.bioCore}"/>`
        : `<circle cx="12.4" cy="3.0" r="1.0" fill="${PALETTE.bioGlow}" fill-opacity="0.7"/>`
    }
  `;

  return {
    name: `choir_spire_${frame}`,
    worldW: 24,
    worldH: 48,
    svg: svgDoc(24, 48, hiveDefs(), body),
  };
}

function genBreach(frame: number): SpriteSpec {
  const cx = 16;
  const cy = 16;
  const pulse = frame === 1;
  const reach = pulse ? 1.0 : 0.88;

  // Radiating dark Bloom tendrils & magenta veins crawling far outward from the rupture
  const tendrilAngles = [0.18, 1.02, 1.92, 2.84, 3.68, 4.62, 5.48];
  const tendrils = tendrilAngles
    .map((a, idx) => {
      const len = (idx % 2 === 0 ? 15.1 : 14.0) * reach;
      const x1 = cx + Math.cos(a - 0.2) * (len * 0.56);
      const y1 = cy + Math.sin(a - 0.2) * (len * 0.56);
      const x2 = cx + Math.cos(a + 0.14) * len;
      const y2 = cy + Math.sin(a + 0.14) * len;
      return `
        <path d="M ${f(cx + Math.cos(a) * 6)} ${f(cy + Math.sin(a) * 6)} Q ${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)}"
          fill="none" stroke="${PALETTE.hiveInk}" stroke-width="3.0" stroke-linecap="round"/>
        <path d="M ${f(cx + Math.cos(a) * 6)} ${f(cy + Math.sin(a) * 6)} Q ${f(x1)} ${f(y1)} ${f(x2)} ${f(y2)}"
          fill="none" stroke="${PALETTE.bloomBase}" stroke-width="1.9" stroke-linecap="round"/>
        <path d="M ${f(cx + Math.cos(a) * 6.5)} ${f(cy + Math.sin(a) * 6.5)} Q ${f(x1)} ${f(y1)} ${f(cx + Math.cos(a + 0.12) * (len * 0.88))} ${f(cy + Math.sin(a + 0.12) * (len * 0.88))}"
          fill="none" stroke="${PALETTE.bioGlow}" stroke-width="${pulse ? '0.95' : '0.7'}" stroke-opacity="${pulse ? '0.95' : '0.72'}" stroke-linecap="round"/>
      `;
    })
    .join('');

  const body = `
    <!-- Radiating Bloom tendrils -->
    ${tendrils}

    <!-- Torn jagged soil crater rim (compact & jagged so tendrils define star-crack silhouette) -->
    <polygon points="16,5.2 20.6,6.6 24.8,10.2 26.0,15.6 24.4,21.4 19.8,25.6 14.6,26.2 9.4,24.2 6.0,19.4 5.8,13.6 8.8,8.4 12.6,6.0"
      fill="url(#soilGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.0" stroke-linejoin="round"/>

    <!-- Ragged fleshy dark-teal inner lips -->
    <path d="M 16 6.2 C 21.8 6.4, 25.8 10.6, 25.4 16.2 C 25.0 22.0, 20.6 25.8, 15.4 25.4 C 9.8 25.0, 6.2 20.8, 6.8 15.2 C 7.4 9.8, 11.4 6.0, 16 6.2 Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>

    <!-- Deep glowing subterranean shaft -->
    <ellipse cx="${cx}" cy="${cy}" rx="${pulse ? '7.6' : '6.8'}" ry="${pulse ? '6.8' : '6.1'}"
      fill="url(#pitCavity)"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${pulse ? '4.2' : '3.4'}" ry="${pulse ? '3.5' : '2.8'}"
      fill="url(#bioGrad)"/>
    <circle cx="${cx}" cy="${cy}" r="${pulse ? '1.9' : '1.3'}" fill="${PALETTE.bioCore}"/>

    <!-- Erupting jagged bone fangs around the torn lips -->
    <g fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linejoin="round">
      <polygon points="13.5,7.2 15.6,10.6 18.0,7.0"/>
      <polygon points="24.2,13.0 21.0,15.5 24.4,18.2"/>
      <polygon points="18.2,24.4 15.8,21.0 13.0,24.2"/>
      <polygon points="7.8,18.4 11.0,15.8 7.8,12.8"/>
    </g>
  `;

  return {
    name: `breach_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, hiveDefs(), body),
  };
}

function genSeedCyst(frame: number): SpriteSpec {
  const flicker = frame === 1;
  const tailShift = flicker ? 0.9 : -0.7;

  const body = `
    <!-- Glowing comet-like magenta impact tail streaming upward -->
    <path d="M 8 13 C 4.2 10.4, 3.6 6.2, ${f(5.4 + tailShift)} 1.4 C 6.6 4.6, 7.3 5.2, 8 1.0 C 8.9 5.0, 9.6 4.6, ${f(10.8 - tailShift)} 1.8 C 12.6 6.4, 11.8 10.6, 8 13 Z"
      fill="url(#bioGrad)" stroke="${PALETTE.bioGlowDark}" stroke-width="0.45"/>
    <path d="M 8 13.5 C 6.2 10.5, 6.4 6.5, ${f(8 + tailShift * 0.4)} 2.8 C 9.6 6.5, 9.8 10.5, 8 13.5 Z"
      fill="${PALETTE.bioCore}" fill-opacity="${flicker ? '0.95' : '0.82'}"/>
    <!-- Trailing spore embers -->
    <circle cx="${f(4.6 + tailShift * 0.6)}" cy="${flicker ? '5.2' : '6.8'}" r="0.85" fill="${PALETTE.bioGlow}"/>
    <circle cx="${f(11.6 - tailShift * 0.6)}" cy="${flicker ? '7.4' : '4.8'}" r="0.75" fill="${PALETTE.bioCore}"/>

    <!-- Heavy armored teardrop impact pod (nose pointing down +Y) -->
    <path d="M 8 22.8 C 4.6 20.6, 3.0 17.2, 3.4 13.8 C 3.8 11.0, 5.6 9.6, 8 9.6 C 10.4 9.6, 12.2 11.0, 12.6 13.8 C 13.0 17.2, 11.4 20.6, 8 22.8 Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>

    <!-- Glowing magenta core fissures peeking between longitudinal bone ribs -->
    <path d="M 5.6 12.2 C 5.4 16.0, 6.4 19.0, 8 21.4 C 9.6 19.0, 10.6 16.0, 10.4 12.2"
      fill="none" stroke="${PALETTE.bioGlow}" stroke-width="${flicker ? '1.35' : '1.05'}" stroke-linecap="round"/>

    <!-- Longitudinal pearl-bone armor ribs -->
    <path d="M 4.1 14.0 C 4.0 17.4, 5.4 20.4, 7.6 22.2 C 6.2 19.2, 5.7 16.2, 6.0 11.6 C 5.0 11.8, 4.3 12.7, 4.1 14.0 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
    <path d="M 11.9 14.0 C 12.0 17.4, 10.6 20.4, 8.4 22.2 C 9.8 19.2, 10.3 16.2, 10.0 11.6 C 11.0 11.8, 11.7 12.7, 11.9 14.0 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
    <!-- Central dorsal bone keel -->
    <path d="M 8 10.2 C 6.8 12.8, 6.8 17.8, 8 22.4 C 9.2 17.8, 9.2 12.8, 8 10.2 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
    <line x1="7.6" y1="11.6" x2="7.6" y2="20.4" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.65" stroke-linecap="round"/>
  `;

  return {
    name: `seed_cyst_${frame}`,
    worldW: 16,
    worldH: 24,
    svg: svgDoc(16, 24, hiveDefs(), body),
  };
}

export function generateHiveStructureSprites(): SpriteSpec[] {
  const sprites: SpriteSpec[] = [];
  for (let i = 0; i < 2; i++) sprites.push(genBroodheart(i));
  for (let i = 0; i < 2; i++) sprites.push(genBirthingPit(i));
  for (let i = 0; i < 2; i++) sprites.push(genGutPool(i));
  for (let i = 0; i < 2; i++) sprites.push(genChoirSpire(i));
  for (let i = 0; i < 2; i++) sprites.push(genBreach(i));
  for (let i = 0; i < 2; i++) sprites.push(genSeedCyst(i));
  return sprites;
}
