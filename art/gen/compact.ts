import {
  PALETTE,
  type SpriteSpec,
  compactDefs,
  f,
  hazardStripeBox,
  regularPolyPoints,
  rivetDots,
  svgDoc,
} from './common';

function genMilitia(frame: number): SpriteSpec {
  const step = frame === 1 ? 1.15 : -1.15;
  const sway = frame === 1 ? 0.35 : -0.35;

  const body = `
    <!-- Animated boots striding -->
    <rect x="${f(4.2 + step)}" y="2.0" width="2.5" height="1.8" rx="0.5"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <rect x="${f(4.2 - step)}" y="8.2" width="2.5" height="1.8" rx="0.5"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>

    <!-- Compact field pack on back -->
    <rect x="1.8" y="3.8" width="2.3" height="4.4" rx="0.4"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>

    <!-- Dark steel carbine rifle extending forward (+X) -->
    <rect x="6.0" y="${f(6.8 + sway * 0.4)}" width="5.3" height="1.3" rx="0.25"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.45"/>
    <rect x="6.5" y="${f(7.0 + sway * 0.4)}" width="3.8" height="0.5" fill="${PALETTE.compactSteel}"/>
    <rect x="10.4" y="${f(7.1 + sway * 0.4)}" width="1.1" height="0.7" fill="${PALETTE.compactSteelLight}"/>

    <!-- Angular olive armored shoulders & torso -->
    <polygon points="3.5,2.7 7.1,2.5 8.1,4.2 8.1,7.8 7.1,9.5 3.5,9.3 3.1,6.0"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65" stroke-linejoin="round"/>
    <!-- Left shoulder steel plate bevel -->
    <polygon points="3.8,3.1 6.8,3.0 7.4,4.2 3.8,4.3" fill="${PALETTE.compactOliveLight}"/>

    <!-- Faceted steel helmet -->
    <polygon points="3.9,4.2 6.8,3.7 8.4,4.8 8.4,7.2 6.8,8.3 3.9,7.8"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65" stroke-linejoin="round"/>
    <!-- Bright amber visor strip facing +X -->
    <polygon points="7.0,4.3 8.5,5.0 8.5,7.0 7.0,7.7"
      fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <line x1="7.5" y1="4.8" x2="7.5" y2="6.6" stroke="${PALETTE.hazardLight}" stroke-width="0.55" stroke-linecap="round"/>
  `;

  return {
    name: `militia_${frame}`,
    worldW: 12,
    worldH: 12,
    svg: svgDoc(12, 12, compactDefs(), body),
  };
}

function genTorchTrooper(frame: number): SpriteSpec {
  const step = frame === 1 ? 0.9 : -0.9;
  const flameLen = frame === 1 ? 2.5 : 1.7;
  const hazard = hazardStripeBox(1.4, 3.8, 2.7, 6.4, 1.1, 'torchTankClip');

  const body = `
    <!-- Heavy boots -->
    <rect x="${f(5.0 + step)}" y="2.0" width="2.6" height="1.8" rx="0.4"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <rect x="${f(5.0 - step)}" y="10.2" width="2.6" height="1.8" rx="0.4"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>

    <!-- Bulky twin-cylinder hazard-striped fuel backpack -->
    <rect x="1.2" y="3.5" width="3.1" height="7.0" rx="0.7"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    ${hazard.element}
    <line x1="1.3" y1="7.0" x2="4.2" y2="7.0" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>

    <!-- Armored fuel hose curving to flamer -->
    <path d="M 3.6 9.8 Q 6.4 11.4 8.8 9.2"
      fill="none" stroke="${PALETTE.compactDark}" stroke-width="1.0" stroke-linecap="round"/>

    <!-- Heavy flamer barrel & igniter nozzle (+X) -->
    <rect x="6.5" y="7.5" width="4.8" height="2.0" rx="0.3"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <rect x="7.0" y="7.9" width="3.6" height="0.7" fill="${PALETTE.compactSteelLight}"/>
    <rect x="10.7" y="7.2" width="0.9" height="2.6" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>

    <!-- Glowing orange-gold pilot flame at nozzle tip -->
    <path d="M 11.4 7.7 Q ${f(11.8 + flameLen * 0.6)} 7.2 ${f(11.6 + flameLen)} 8.5 Q ${f(11.8 + flameLen * 0.6)} 9.8 11.4 9.3 Z"
      fill="url(#fireGrad)"/>
    <ellipse cx="${f(11.8 + flameLen * 0.25)}" cy="8.5" rx="${f(flameLen * 0.35)}" ry="0.55"
      fill="${PALETTE.tracer}"/>

    <!-- Bulky olive-steel heat-shield torso & shoulders -->
    <polygon points="4.1,2.9 8.2,2.8 9.4,4.7 9.4,9.3 8.2,11.2 4.1,11.1"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7" stroke-linejoin="round"/>
    <rect x="4.5" y="3.3" width="3.5" height="1.7" fill="${PALETTE.compactSteel}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="4.5" y="9.0" width="3.5" height="1.7" fill="${PALETTE.compactSteelDark}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>

    <!-- Reinforced heat-visor helmet -->
    <polygon points="4.8,4.7 8.1,4.3 9.7,5.5 9.7,8.5 8.1,9.7 4.8,9.3"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65" stroke-linejoin="round"/>
    <polygon points="8.1,5.1 9.6,5.8 9.6,8.2 8.1,8.9"
      fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <line x1="8.6" y1="5.7" x2="8.6" y2="7.6" stroke="${PALETTE.hazardLight}" stroke-width="0.55" stroke-linecap="round"/>
  `;

  return {
    name: `torch_trooper_${frame}`,
    worldW: 14,
    worldH: 14,
    svg: svgDoc(14, 14, compactDefs() + hazard.clipDef, body),
  };
}

function genGracer(frame: number): SpriteSpec {
  const walk = frame === 1 ? 1.1 : -1.1;
  const headBob = frame === 1 ? 0.35 : -0.25;

  const body = `
    <!-- Graceful four slender herbivore legs -->
    <g fill="none" stroke="${PALETTE.faunaInk}" stroke-width="1.35" stroke-linecap="round">
      <line x1="8.8" y1="6.2" x2="${f(9.6 + walk)}" y2="3.4"/>
      <line x1="4.8" y1="6.3" x2="${f(4.0 - walk)}" y2="3.6"/>
      <line x1="8.8" y1="9.8" x2="${f(9.6 - walk)}" y2="12.6"/>
      <line x1="4.8" y1="9.7" x2="${f(4.0 + walk)}" y2="12.4"/>
    </g>
    <g fill="none" stroke="${PALETTE.faunaMid}" stroke-width="0.65" stroke-linecap="round">
      <line x1="8.8" y1="6.2" x2="${f(9.6 + walk)}" y2="3.4"/>
      <line x1="4.8" y1="6.3" x2="${f(4.0 - walk)}" y2="3.6"/>
      <line x1="8.8" y1="9.8" x2="${f(9.6 - walk)}" y2="12.6"/>
      <line x1="4.8" y1="9.7" x2="${f(4.0 + walk)}" y2="12.4"/>
    </g>

    <!-- Tufted ivory herbivore tail -->
    <path d="M 3.0 8 Q 1.6 ${f(7.5 + headBob)} 1.3 ${f(8.2 - headBob)}"
      fill="none" stroke="${PALETTE.faunaInk}" stroke-width="1.2" stroke-linecap="round"/>
    <circle cx="1.6" cy="${f(8 - headBob * 0.4)}" r="0.85" fill="${PALETTE.faunaLight}" stroke="${PALETTE.faunaInk}" stroke-width="0.45"/>

    <!-- Warm ochre-ivory streamlined herbivore torso -->
    <ellipse cx="6.7" cy="8" rx="4.2" ry="2.65"
      fill="url(#faunaGrad)" stroke="${PALETTE.faunaInk}" stroke-width="0.7"/>
    <!-- Gentle fawn speckles along back -->
    <circle cx="5.2" cy="7.2" r="0.55" fill="${PALETTE.faunaSpot}"/>
    <circle cx="7.0" cy="6.8" r="0.65" fill="${PALETTE.faunaSpot}"/>
    <circle cx="6.2" cy="9.0" r="0.5" fill="${PALETTE.faunaSpot}"/>
    <!-- Top-left sunlit fleece highlight -->
    <path d="M 4.0 6.8 Q 6.4 5.7 9.1 6.5" fill="none" stroke="${PALETTE.faunaLight}" stroke-width="0.75" stroke-linecap="round"/>

    <!-- Slender neck & gentle elongated muzzle facing +X -->
    <path d="M 9.6 6.8 C 11.4 6.5, 13.6 6.9, ${f(14.8 + headBob * 0.4)} 8 C 13.6 9.1, 11.4 9.5, 9.6 9.2 Z"
      fill="url(#faunaGrad)" stroke="${PALETTE.faunaInk}" stroke-width="0.65"/>
    <!-- Soft dark herbivore eyes -->
    <circle cx="12.6" cy="7.35" r="0.42" fill="${PALETTE.faunaInk}"/>
    <circle cx="12.6" cy="8.65" r="0.42" fill="${PALETTE.faunaInk}"/>

    <!-- Distinctive branching Oriel antler-fronds sweeping gracefully back -->
    <g fill="none" stroke="${PALETTE.faunaInk}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 11.3 6.9 Q 11.8 3.6 9.6 1.8 M 11.3 4.6 L 13.2 3.1 M 10.7 3.2 L 8.5 3.1"/>
      <path d="M 11.3 9.1 Q 11.8 12.4 9.6 14.2 M 11.3 11.4 L 13.2 12.9 M 10.7 12.8 L 8.5 12.9"/>
    </g>
    <g fill="none" stroke="${PALETTE.faunaLight}" stroke-width="0.62" stroke-linecap="round" stroke-linejoin="round">
      <path d="M 11.3 6.9 Q 11.8 3.6 9.6 1.8 M 11.3 4.6 L 13.2 3.1 M 10.7 3.2 L 8.5 3.1"/>
      <path d="M 11.3 9.1 Q 11.8 12.4 9.6 14.2 M 11.3 11.4 L 13.2 12.9 M 10.7 12.8 L 8.5 12.9"/>
    </g>
  `;

  return {
    name: `gracer_${frame}`,
    worldW: 16,
    worldH: 16,
    svg: svgDoc(16, 16, compactDefs(), body),
  };
}

function genDropship(frame: number): SpriteSpec {
  const pulse = frame === 1;
  const jetLen = pulse ? 6.8 : 4.2;
  const rampHazard = hazardStripeBox(7.2, 13.5, 4.2, 13.0, 2.0, 'dropRampClip');

  const body = `
    <!-- Thruster exhaust plumes behind dual VTOL pods -->
    <polygon points="10.2,4.5 ${f(10.2 - jetLen)},6.8 10.2,9.1" fill="url(#energyGrad)" fill-opacity="${pulse ? '0.98' : '0.78'}"/>
    <polygon points="10.2,30.9 ${f(10.2 - jetLen)},33.2 10.2,35.5" fill="url(#energyGrad)" fill-opacity="${pulse ? '0.98' : '0.78'}"/>
    <polygon points="10.2,5.6 ${f(10.2 - jetLen * 0.55)},6.8 10.2,8.0" fill="${PALETTE.energyCore}"/>
    <polygon points="10.2,32.0 ${f(10.2 - jetLen * 0.55)},33.2 10.2,34.4" fill="${PALETTE.energyCore}"/>

    <!-- Structural stubby swept outrigger cross-wings -->
    <polygon points="13.5,12.5 17.5,7.5 29.0,7.5 27.0,12.5"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round"/>
    <polygon points="13.5,27.5 17.5,32.5 29.0,32.5 27.0,27.5"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round"/>

    <!-- Top boxy VTOL thruster pod -->
    <polygon points="10.2,3.4 29.8,2.6 32.8,4.6 32.8,9.0 29.8,11.0 10.2,10.2"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0" stroke-linejoin="round"/>
    <rect x="13.5" y="4.5" width="14.0" height="4.6" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <!-- Intake louvres -->
    <line x1="29.6" y1="3.8" x2="29.6" y2="9.8" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <line x1="31.2" y1="4.4" x2="31.2" y2="9.2" stroke="${PALETTE.compactDark}" stroke-width="0.8"/>

    <!-- Bottom boxy VTOL thruster pod -->
    <polygon points="10.2,29.8 29.8,29.0 32.8,31.0 32.8,35.4 29.8,37.4 10.2,36.6"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0" stroke-linejoin="round"/>
    <rect x="13.5" y="30.9" width="14.0" height="4.6" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <line x1="29.6" y1="30.2" x2="29.6" y2="36.2" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <line x1="31.2" y1="30.8" x2="31.2" y2="35.6" stroke="${PALETTE.compactDark}" stroke-width="0.8"/>

    <!-- Boxy angular central cargo fuselage -->
    <polygon points="6.4,12.2 35.8,11.0 44.8,14.8 45.6,20.0 44.8,25.2 35.8,29.0 6.4,27.8 5.2,24.5 5.2,15.5"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.1" stroke-linejoin="round"/>

    <!-- Armored olive dorsal cargo plating -->
    <polygon points="12.2,13.6 34.4,12.8 36.2,15.5 36.2,24.5 34.4,27.2 12.2,26.4"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85" stroke-linejoin="round"/>
    <!-- Dorsal cargo hatch ribs -->
    <rect x="14.8" y="15.8" width="17.6" height="8.4" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>
    <line x1="20.6" y1="15.8" x2="20.6" y2="24.2" stroke="${PALETTE.compactSteel}" stroke-width="0.8"/>
    <line x1="26.6" y1="15.8" x2="26.6" y2="24.2" stroke="${PALETTE.compactSteel}" stroke-width="0.8"/>
    <line x1="15.2" y1="20.0" x2="32.0" y2="20.0" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>

    <!-- Rear cargo ramp hazard stripes -->
    ${rampHazard.element}

    <!-- Faceted cockpit canopy (+X nose) -->
    <polygon points="36.8,15.2 42.6,16.5 43.2,20.0 42.6,23.5 36.8,24.8 37.8,20.0"
      fill="url(#energyGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85" stroke-linejoin="round"/>
    <line x1="39.8" y1="16.0" x2="39.8" y2="24.0" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <path d="M 38.0 16.4 L 41.8 17.3" stroke="${PALETTE.energyCore}" stroke-width="0.85" stroke-linecap="round"/>

    <!-- Wingtip & nose strobes -->
    <circle cx="31.6" cy="4.0" r="${pulse ? '1.2' : '0.85'}" fill="${pulse ? PALETTE.hazardLight : PALETTE.hazard}"/>
    <circle cx="31.6" cy="36.0" r="${pulse ? '1.2' : '0.85'}" fill="${pulse ? PALETTE.beaconRed : '#8C221E'}"/>
    <circle cx="44.2" cy="20.0" r="${pulse ? '1.1' : '0.75'}" fill="${PALETTE.tracer}"/>
  `;

  return {
    name: `dropship_${frame}`,
    worldW: 48,
    worldH: 40,
    svg: svgDoc(48, 40, compactDefs() + rampHazard.clipDef, body),
  };
}

function genStronghold(frame: number): SpriteSpec {
  const pulse = frame === 1;
  const hzTop = hazardStripeBox(24, 17, 48, 5, 3.2, 'shHzTop');
  const hzBot = hazardStripeBox(24, 74, 48, 5, 3.2, 'shHzBot');

  // Four octagonal corner armored bastions
  const corners: Array<[number, number]> = [
    [13, 13],
    [83, 13],
    [13, 83],
    [83, 83],
  ];
  const bastions = corners
    .map(
      ([bx, by], idx) => `
      <g>
        <polygon points="${regularPolyPoints(bx, by, 11.2, 8, 22.5)}"
          fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.2" stroke-linejoin="round"/>
        <polygon points="${regularPolyPoints(bx, by, 7.6, 8, 22.5)}"
          fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>
        <rect x="${f(bx - 3.2)}" y="${f(by - 3.2)}" width="6.4" height="6.4"
          fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>
        <circle cx="${bx}" cy="${by}" r="${pulse && idx % 2 === 0 ? '1.9' : !pulse && idx % 2 === 1 ? '1.9' : '1.3'}"
          fill="${(pulse && idx % 2 === 0) || (!pulse && idx % 2 === 1) ? PALETTE.hazardLight : PALETTE.hazardDark}"/>
      </g>
    `,
    )
    .join('');

  // Perimeter battlements along all 4 outer fortress walls
  const crenellations: string[] = [];
  for (let i = 0; i < 6; i++) {
    const pos = 26 + i * 8.2;
    crenellations.push(
      `<rect x="${f(pos)}" y="5.5" width="4.4" height="3.2" fill="${PALETTE.compactSteelLight}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>`,
      `<rect x="${f(pos)}" y="87.3" width="4.4" height="3.2" fill="${PALETTE.compactSteelDark}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>`,
      `<rect x="5.5" y="${f(pos)}" width="3.2" height="4.4" fill="${PALETTE.compactSteelLight}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>`,
      `<rect x="87.3" y="${f(pos)}" width="3.2" height="4.4" fill="${PALETTE.compactSteelDark}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>`,
    );
  }

  const body = `
    <!-- Imposing outer concrete/steel compound apron -->
    <polygon points="10,4 86,4 92,10 92,86 86,92 10,92 4,86 4,10"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.4" stroke-linejoin="round"/>

    <!-- Perimeter fortress wall ring -->
    <rect x="11" y="11" width="74" height="74"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.15"/>
    ${crenellations.join('')}

    <!-- Cardinal armored gates / approaches -->
    <rect x="41" y="4.5" width="14" height="7.5" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <rect x="41" y="84" width="14" height="7.5" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <rect x="4.5" y="41" width="7.5" height="14" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <rect x="84" y="41" width="7.5" height="14" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>

    <!-- Recessed paved tactical courtyard -->
    <rect x="17" y="17" width="62" height="62"
      fill="${PALETTE.compactDark}" stroke="${PALETTE.compactSteelDark}" stroke-width="0.9"/>
    <!-- Courtyard grid seams -->
    <g stroke="${PALETTE.compactHull}" stroke-width="0.8">
      <line x1="17" y1="33" x2="79" y2="33"/>
      <line x1="17" y1="63" x2="79" y2="63"/>
      <line x1="33" y1="17" x2="33" y2="79"/>
      <line x1="63" y1="17" x2="63" y2="79"/>
    </g>

    <!-- Hazard-striped courtyard staging lanes -->
    ${hzTop.element}
    ${hzBot.element}

    <!-- Integrated Compact chevron tactical markings on courtyard flanks -->
    <g fill="none" stroke="${PALETTE.hazard}" stroke-width="1.8" stroke-linecap="square" stroke-opacity="0.88">
      <polyline points="20,42 25,48 20,54"/>
      <polyline points="76,42 71,48 76,54"/>
    </g>

    <!-- Four armored corner bastions -->
    ${bastions}

    <!-- Central raised fortified Command Bunker -->
    <polygon points="33,27 63,27 69,33 69,63 63,69 33,69 27,63 27,33"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.35" stroke-linejoin="round"/>
    <!-- Inner armored roof deck (olive) -->
    <polygon points="36,31 60,31 65,36 65,60 60,65 36,65 31,60 31,36"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0"/>
    <!-- Top-left beveled steel trim on command keep -->
    <polyline points="32,59 32,36 36,32 59,32"
      fill="none" stroke="${PALETTE.compactOliveLight}" stroke-width="1.3"/>

    <!-- Bunker observation slit windows glowing amber -->
    <rect x="41" y="28.2" width="14" height="2.0" fill="${pulse ? PALETTE.hazardLight : PALETTE.hazard}"/>
    <rect x="41" y="65.8" width="14" height="2.0" fill="${pulse ? PALETTE.hazardLight : PALETTE.hazard}"/>
    <rect x="28.2" y="41" width="2.0" height="14" fill="${PALETTE.hazard}"/>
    <rect x="65.8" y="41" width="2.0" height="14" fill="${PALETTE.hazard}"/>

    <!-- Central armored cupola + rotating comms/sensor bar -->
    <rect x="38" y="38" width="20" height="20" rx="1.5"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0"/>
    <!-- Compact geometric emblem (original double-bar meridian diamond) -->
    <polygon points="48,40.5 55.5,48 48,55.5 40.5,48"
      fill="none" stroke="${PALETTE.hazard}" stroke-width="1.4"/>
    <line x1="43.5" y1="48" x2="52.5" y2="48" stroke="${PALETTE.compactSteelLight}" stroke-width="1.4"/>
    <!-- Sweeping command radar bar -->
    <g transform="rotate(${pulse ? '38' : '-18'} 48 48)">
      <line x1="41" y1="48" x2="55" y2="48" stroke="${PALETTE.compactWhiteSteel}" stroke-width="1.7" stroke-linecap="square"/>
      <circle cx="48" cy="48" r="2.2" fill="${pulse ? PALETTE.energy : PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>
    </g>

    <!-- Steel rivets on command roof -->
    ${rivetDots(
      [
        [35, 35],
        [61, 35],
        [35, 61],
        [61, 61],
      ],
      0.85,
    )}
  `;

  return {
    name: `stronghold_${frame}`,
    worldW: 96,
    worldH: 96,
    svg: svgDoc(96, 96, compactDefs() + hzTop.clipDef + hzBot.clipDef, body),
  };
}

function genRedoubt(frame: number): SpriteSpec {
  const recoil = frame === 1 ? -1.4 : 0;
  const flash = frame === 1;
  const bx = 13.0;

  const body = `
    <!-- Heavy octagonal steel turret foundation (offset slightly left so twin barrels break silhouette boldly) -->
    <polygon points="${regularPolyPoints(bx, 16, 11.8, 8, 22.5)}"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.1" stroke-linejoin="round"/>
    <!-- Bolted olive armor trim plates -->
    <polygon points="${regularPolyPoints(bx, 16, 9.2, 8, 22.5)}"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <!-- Amber warning corner brackets -->
    <rect x="4.6" y="14.7" width="2.0" height="2.6" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="11.7" y="7.8" width="2.6" height="2.0" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="11.7" y="22.2" width="2.6" height="2.0" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>

    <!-- Circular armored turret ring -->
    <circle cx="${bx}" cy="16" r="7.4" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85"/>

    <!-- Bold projecting twin heavy kinetic autocannon barrels (+X) -->
    <rect x="${f(16.8 + recoil)}" y="11.4" width="14.2" height="3.0" rx="0.4"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.75"/>
    <rect x="${f(16.8 + recoil)}" y="17.6" width="14.2" height="3.0" rx="0.4"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.75"/>
    <!-- Top highlight along barrels + heavy muzzle brakes -->
    <line x1="${f(17.4 + recoil)}" y1="12.2" x2="${f(30.2 + recoil)}" y2="12.2" stroke="${PALETTE.compactSteelLight}" stroke-width="0.8"/>
    <line x1="${f(17.4 + recoil)}" y1="18.4" x2="${f(30.2 + recoil)}" y2="18.4" stroke="${PALETTE.compactSteelLight}" stroke-width="0.8"/>
    <rect x="${f(28.5 + recoil)}" y="11.0" width="2.7" height="3.8" fill="${PALETTE.compactSteel}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <rect x="${f(28.5 + recoil)}" y="17.2" width="2.7" height="3.8" fill="${PALETTE.compactSteel}" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    ${
      flash
        ? `<circle cx="30.6" cy="12.9" r="1.25" fill="${PALETTE.tracer}"/>
           <circle cx="30.6" cy="19.1" r="1.25" fill="${PALETTE.hazardLight}"/>`
        : ''
    }

    <!-- Chamfered rotating armored turret housing -->
    <polygon points="7.6,10.5 17.6,10.0 20.0,12.4 20.0,19.6 17.6,22.0 7.6,21.5 6.0,18.8 6.0,13.2"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round"/>
    <rect x="8.2" y="12.2" width="7.8" height="7.6" rx="0.8"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>
    <!-- Side ammo drum & targeting optic -->
    <rect x="9.8" y="14.2" width="4.4" height="3.6" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <circle cx="17.6" cy="16.0" r="1.15" fill="${flash ? PALETTE.hazardLight : PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    ${rivetDots(
      [
        [7.6, 12.2],
        [7.6, 19.8],
        [17.0, 11.4],
        [17.0, 20.6],
      ],
      0.55,
    )}
  `;

  return {
    name: `redoubt_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, compactDefs(), body),
  };
}

function genMortar(frame: number): SpriteSpec {
  const armed = frame === 1;
  const tubeShift = armed ? -0.9 : 0;

  // Stacked rectangular sandbag berm around the firing pit
  const bags: Array<[number, number, number, number]> = [
    // Top row
    [3.0, 2.6, 6.8, 3.8],
    [9.4, 2.4, 6.8, 3.8],
    [15.8, 2.4, 6.8, 3.8],
    [22.2, 2.6, 6.8, 3.8],
    // Bottom row
    [3.0, 25.6, 6.8, 3.8],
    [9.4, 25.8, 6.8, 3.8],
    [15.8, 25.8, 6.8, 3.8],
    [22.2, 25.6, 6.8, 3.8],
    // Left wall
    [2.4, 6.0, 3.8, 6.6],
    [2.4, 12.6, 3.8, 6.8],
    [2.4, 19.4, 3.8, 6.6],
    // Right wall (lower opening toward +X)
    [25.8, 6.0, 3.8, 5.4],
    [25.8, 20.6, 3.8, 5.4],
  ];

  const body = `
    <!-- Recessed steel artillery firing pit floor -->
    <rect x="4.5" y="4.5" width="23.0" height="23.0" rx="1.5"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>

    <!-- Stacked olive ammo crates & brass-tipped mortar shells in pit corners -->
    <rect x="7.2" y="7.2" width="5.4" height="3.6" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>
    <line x1="7.4" y1="9.0" x2="12.4" y2="9.0" stroke="${PALETTE.hazard}" stroke-width="0.65"/>
    <rect x="7.2" y="21.0" width="5.4" height="3.6" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>
    <!-- Shells lined up -->
    <circle cx="15.0" cy="8.5" r="1.15" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.45"/>
    <circle cx="17.8" cy="8.5" r="1.15" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.45"/>

    <!-- Sandbagged rectangular berm -->
    ${bags
      .map(
        ([x, y, w, h]) =>
          `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="1.5" fill="url(#sandbagGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>`,
      )
      .join('')}

    <!-- Heavy steel turntable baseplate -->
    <circle cx="16" cy="16.5" r="7.4" fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>
    <circle cx="16" cy="16.5" r="5.2" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>

    <!-- Recoil hydraulic struts -->
    <rect x="11.4" y="12.6" width="5.2" height="1.5" fill="${PALETTE.compactSteelLight}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>
    <rect x="11.4" y="18.9" width="5.2" height="1.5" fill="${PALETTE.compactSteelLight}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>

    <!-- Heavy elevated mortar tube (angled 3/4 up-right) -->
    <g transform="translate(${f(tubeShift)}, ${f(-tubeShift * 0.3)})">
      <path d="M 12.6 14.0 L 23.8 11.4 L 25.0 17.6 L 13.8 19.8 Z"
        fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round"/>
      <!-- Steel reinforcement collar -->
      <line x1="18.4" y1="12.6" x2="19.5" y2="18.7" stroke="${PALETTE.hazard}" stroke-width="1.4"/>
      <line x1="14.5" y1="14.6" x2="22.8" y2="12.6" stroke="${PALETTE.compactWhiteSteel}" stroke-width="0.85" stroke-linecap="round"/>
      <!-- Bore opening (dark mouth or glowing hot breech in frame 1) -->
      <ellipse cx="24.4" cy="14.5" rx="2.0" ry="3.2" transform="rotate(-12 24.4 14.5)"
        fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.85"/>
      <ellipse cx="24.4" cy="14.5" rx="1.15" ry="2.0" transform="rotate(-12 24.4 14.5)"
        fill="${armed ? PALETTE.fire : '#07090C'}"/>
      ${armed ? `<circle cx="24.4" cy="14.5" r="0.75" fill="${PALETTE.fireCore}"/>` : ''}
    </g>

    <!-- Status ready lamp -->
    <circle cx="9.6" cy="16.5" r="1.1" fill="${armed ? PALETTE.hazardLight : PALETTE.hazardDark}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
  `;

  return {
    name: `mortar_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, compactDefs(), body),
  };
}

function genFlak(frame: number): SpriteSpec {
  const dishRot = frame === 1 ? 36 : -14;
  const lampBright = frame === 1;
  const cx = 13.0;

  const body = `
    <!-- Cross-legged armored anti-air spider-stabilizer outriggers -->
    <g stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round">
      <polygon points="2.2,4.4 7.0,2.2 13.0,11.0 9.4,13.4" fill="url(#steelGrad)"/>
      <polygon points="2.2,27.6 7.0,29.8 13.0,21.0 9.4,18.6" fill="url(#steelGrad)"/>
      <polygon points="23.8,4.4 19.0,2.2 13.0,11.0 16.6,13.4" fill="url(#steelGrad)"/>
      <polygon points="23.8,27.6 19.0,29.8 13.0,21.0 16.6,18.6" fill="url(#steelGrad)"/>
    </g>
    <!-- Hazard stabilizer feet -->
    <rect x="3.2" y="4.2" width="2.4" height="2.4" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="3.2" y="25.4" width="2.4" height="2.4" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="20.2" y="4.2" width="2.4" height="2.4" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="20.2" y="25.4" width="2.4" height="2.4" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>

    <!-- Rotating circular anti-air turret well -->
    <circle cx="${cx}" cy="16" r="8.6" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>

    <!-- Quad parallel anti-air autocannon barrels projecting boldly (+X) -->
    <g stroke="${PALETTE.compactInk}" stroke-width="0.55">
      <rect x="16.4" y="9.8" width="14.6" height="1.9" fill="url(#steelGrad)"/>
      <rect x="16.4" y="12.6" width="14.6" height="1.9" fill="url(#steelGrad)"/>
      <rect x="16.4" y="17.5" width="14.6" height="1.9" fill="url(#steelGrad)"/>
      <rect x="16.4" y="20.3" width="14.6" height="1.9" fill="url(#steelGrad)"/>
    </g>
    <!-- Muzzle flash suppressors -->
    <g fill="${PALETTE.compactSteelLight}">
      <rect x="29.4" y="9.7" width="1.7" height="2.1"/>
      <rect x="29.4" y="12.5" width="1.7" height="2.1"/>
      <rect x="29.4" y="17.4" width="1.7" height="2.1"/>
      <rect x="29.4" y="20.2" width="1.7" height="2.1"/>
    </g>

    <!-- Central gun carriage -->
    <rect x="6.4" y="9.6" width="11.4" height="12.8" rx="1.4"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>

    <!-- Twin searchlight housings & glowing lenses projecting from flanks -->
    <rect x="13.8" y="5.8" width="4.4" height="3.4" rx="0.6"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <ellipse cx="18.0" cy="7.5" rx="1.15" ry="1.45"
      fill="${lampBright ? PALETTE.tracer : PALETTE.energy}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>
    <rect x="13.8" y="22.8" width="4.4" height="3.4" rx="0.6"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <ellipse cx="18.0" cy="24.5" rx="1.15" ry="1.45"
      fill="${lampBright ? PALETTE.tracer : PALETTE.energy}" stroke="${PALETTE.compactInk}" stroke-width="0.4"/>

    <!-- Rotating radar dish mounted atop rear turret -->
    <g transform="rotate(${dishRot} 10.2 16)">
      <path d="M 8.0 10.6 C 5.2 13.0, 5.2 19.0, 8.0 21.4 L 10.0 20.0 C 8.0 18.0, 8.0 14.0, 10.0 12.0 Z"
        fill="url(#whiteSteelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>
      <line x1="8.0" y1="16" x2="12.2" y2="16" stroke="${PALETTE.compactSteelLight}" stroke-width="0.8"/>
      <circle cx="12.2" cy="16" r="1.05" fill="${lampBright ? PALETTE.hazardLight : PALETTE.hazard}"/>
    </g>
  `;

  return {
    name: `flak_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, compactDefs(), body),
  };
}

function genGlasslance(frame: number): SpriteSpec {
  const charge = frame === 1;

  const body = `
    <!-- Sculpted angular dark-hull rear stabilizer base (distinct forked emitter silhouette!) -->
    <polygon points="3.5,11 9,4.5 23,4.5 28,9.5 23,13.5 14,13.5 14,22.5 23,22.5 28,26.5 23,31.5 9,31.5 3.5,25"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.2" stroke-linejoin="round"/>

    <!-- High-tech angular white-steel twin focusing cradle -->
    <polygon points="5.5,12 10.5,6.8 22.5,6.8 34.5,12.2 34.5,15.4 20.5,13.2 12.5,13.8 12.5,22.2 20.5,22.8 34.5,20.6 34.5,23.8 22.5,29.2 10.5,29.2 5.5,24"
      fill="url(#whiteSteelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0" stroke-linejoin="round"/>

    <!-- Recessed cooling fins on flanks -->
    <g stroke="${PALETTE.compactDark}" stroke-width="1.0">
      <line x1="11" y1="9.2" x2="21" y2="9.2"/>
      <line x1="11" y1="26.8" x2="21" y2="26.8"/>
    </g>
    <!-- Cyan power conduits -->
    <path d="M 7.5 18 L 13 18 M 14 11.0 L 18.5 14.0 M 14 25.0 L 18.5 22.0"
      fill="none" stroke="${PALETTE.energy}" stroke-width="${charge ? '1.35' : '0.95'}" stroke-linecap="round"/>

    <!-- Luminous faceted crystal-focus prism nestled between the open prongs -->
    <polygon points="13.5,18 20.2,13.2 29.8,18 20.2,22.8"
      fill="url(#energyGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85" stroke-linejoin="round"/>
    <!-- Internal crystal prism facets -->
    <polygon points="16.4,18 20.5,15.0 26.8,18 20.5,21.0"
      fill="${PALETTE.energyCore}" fill-opacity="${charge ? '0.96' : '0.75'}"/>
    <line x1="13.5" y1="18" x2="29.8" y2="18" stroke="#FFFFFF" stroke-width="${charge ? '1.15' : '0.7'}"/>
    <line x1="20.2" y1="13.2" x2="20.2" y2="22.8" stroke="${PALETTE.energyDark}" stroke-width="0.6" stroke-opacity="0.65"/>

    <!-- Focusing energy arc between forward prong tips -->
    <circle cx="32.2" cy="18" r="${charge ? '2.5' : '1.45'}" fill="${PALETTE.energy}" fill-opacity="${charge ? '0.92' : '0.68'}"/>
    <circle cx="32.2" cy="18" r="${charge ? '1.2' : '0.65'}" fill="#FFFFFF"/>
  `;

  return {
    name: `glasslance_${frame}`,
    worldW: 36,
    worldH: 36,
    svg: svgDoc(36, 36, compactDefs(), body),
  };
}

function genRampart(frame: number): SpriteSpec {
  const pulse = frame === 1;

  const body = `
    <!-- Armored modular steel wall block (tileable edge-to-edge) -->
    <rect x="0.4" y="1.4" width="15.2" height="13.2" rx="0.8"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>

    <!-- Top-left beveled steel parapet face -->
    <rect x="1.2" y="2.2" width="13.6" height="5.4"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <line x1="1.6" y1="2.8" x2="14.4" y2="2.8" stroke="${PALETTE.compactSteelLight}" stroke-width="0.9"/>

    <!-- Central modular seam & buttress ribs -->
    <line x1="8.0" y1="1.8" x2="8.0" y2="14.2" stroke="${PALETTE.compactDark}" stroke-width="0.75"/>
    <rect x="1.2" y="8.2" width="13.6" height="5.6"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>

    <!-- Crisp amber warning stripe along firing step -->
    <rect x="1.4" y="11.2" width="13.2" height="1.9" fill="${PALETTE.hazard}"/>
    <rect x="5.8" y="11.2" width="4.4" height="1.9" fill="${PALETTE.compactDark}"/>

    <!-- Riveted steel plating detail -->
    ${rivetDots(
      [
        [2.6, 4.0],
        [6.4, 4.0],
        [9.6, 4.0],
        [13.4, 4.0],
        [2.6, 9.6],
        [13.4, 9.6],
      ],
      0.52,
    )}

    <!-- Status diode -->
    <circle cx="8.0" cy="9.6" r="0.7" fill="${pulse ? PALETTE.hazardLight : PALETTE.hazardDark}"/>
  `;

  return {
    name: `rampart_${frame}`,
    worldW: 16,
    worldH: 16,
    svg: svgDoc(16, 16, compactDefs(), body),
  };
}

function genGate(frame: number): SpriteSpec {
  const open = frame === 1;
  const hzClosed = hazardStripeBox(5.8, 3.0, 20.4, 10.0, 2.5, 'gateHazClip');

  const doors = open
    ? `
      <!-- Recessed armored threshold track exposed when gate is retracted OPEN -->
      <rect x="5.2" y="2.4" width="21.6" height="11.2"
        fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.75"/>
      <!-- Steel floor treads -->
      <g stroke="${PALETTE.compactSteelDark}" stroke-width="0.75">
        <line x1="8.5" y1="3.0" x2="8.5" y2="13.0"/>
        <line x1="12.2" y1="3.0" x2="12.2" y2="13.0"/>
        <line x1="16.0" y1="3.0" x2="16.0" y2="13.0"/>
        <line x1="19.8" y1="3.0" x2="19.8" y2="13.0"/>
        <line x1="23.5" y1="3.0" x2="23.5" y2="13.0"/>
      </g>
      <!-- Open clearance cyan guide strips -->
      <rect x="6.4" y="3.2" width="19.2" height="1.2" fill="${PALETTE.energy}"/>
      <rect x="6.4" y="11.6" width="19.2" height="1.2" fill="${PALETTE.energy}"/>
      <!-- Retracted door edges peeking from inside left/right pylons -->
      <rect x="5.2" y="3.6" width="2.2" height="8.8" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>
      <rect x="24.6" y="3.6" width="2.2" height="8.8" fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>
    `
    : `
      <!-- Heavy interlocking CLOSED blast doors with diagonal black/amber hazard stripes -->
      ${hzClosed.element}
      <!-- Steel armor crossbeam & central hydraulic lock clamp -->
      <rect x="5.8" y="6.6" width="20.4" height="2.8" fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
      <line x1="16.0" y1="2.8" x2="16.0" y2="13.2" stroke="${PALETTE.compactInk}" stroke-width="1.05"/>
      <rect x="13.4" y="5.6" width="5.2" height="4.8" rx="0.6"
        fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.7"/>
      <circle cx="16.0" cy="8.0" r="1.15" fill="${PALETTE.beaconRed}"/>
    `;

  const body = `
    ${doors}

    <!-- Left heavy armored gate pylon -->
    <rect x="0.4" y="0.8" width="5.4" height="14.4" rx="0.7"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85"/>
    <rect x="1.4" y="2.4" width="3.4" height="11.2" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <circle cx="3.1" cy="8.0" r="1.05" fill="${open ? PALETTE.energy : PALETTE.hazard}"/>

    <!-- Right heavy armored gate pylon -->
    <rect x="26.2" y="0.8" width="5.4" height="14.4" rx="0.7"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.85"/>
    <rect x="27.2" y="2.4" width="3.4" height="11.2" fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.55"/>
    <circle cx="28.9" cy="8.0" r="1.05" fill="${open ? PALETTE.energy : PALETTE.hazard}"/>
  `;

  return {
    name: `gate_${frame}`,
    worldW: 32,
    worldH: 16,
    svg: svgDoc(32, 16, compactDefs() + (open ? '' : hzClosed.clipDef), body),
  };
}

function genShieldMast(frame: number): SpriteSpec {
  const pulse = frame === 1;
  const hexRot = pulse ? 30 : 0;

  const body = `
    <!-- Heavy angular steel anchor plinth + 4 diagonal stabilizer legs -->
    <g stroke="${PALETTE.compactInk}" stroke-width="0.95" stroke-linejoin="round">
      <polygon points="4,4 11,4 15,12 12,15 4,11" fill="url(#steelGrad)"/>
      <polygon points="28,4 21,4 17,12 20,15 28,11" fill="url(#steelGrad)"/>
      <polygon points="4,28 11,28 15,20 12,17 4,21" fill="url(#steelGrad)"/>
      <polygon points="28,28 21,28 17,20 20,17 28,21" fill="url(#steelGrad)"/>
    </g>

    <!-- Plinth octagon core -->
    <polygon points="${regularPolyPoints(16, 16, 10.6, 8, 22.5)}"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0"/>
    <!-- Amber warning tabs -->
    <rect x="6.0" y="6.0" width="2.2" height="2.2" fill="${PALETTE.hazard}"/>
    <rect x="23.8" y="6.0" width="2.2" height="2.2" fill="${PALETTE.hazard}"/>
    <rect x="6.0" y="23.8" width="2.2" height="2.2" fill="${PALETTE.hazard}"/>
    <rect x="23.8" y="23.8" width="2.2" height="2.2" fill="${PALETTE.hazard}"/>

    <!-- Outer glowing hexagonal energy capacitor ring -->
    <polygon points="${regularPolyPoints(16, 16, pulse ? 10.2 : 9.4, 6, hexRot)}"
      fill="none" stroke="${PALETTE.energy}" stroke-width="${pulse ? '2.1' : '1.6'}" stroke-linejoin="miter"/>
    <polygon points="${regularPolyPoints(16, 16, pulse ? 10.2 : 9.4, 6, hexRot)}"
      fill="none" stroke="${PALETTE.energyCore}" stroke-width="0.65" stroke-linejoin="miter"/>

    <!-- Angular steel obelisk pylon (3/4 raised column) -->
    <polygon points="10.2,19.5 12.6,10.5 19.4,10.5 21.8,19.5 18.6,22.4 13.4,22.4"
      fill="url(#whiteSteelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9" stroke-linejoin="round"/>
    <!-- Inner capacitor hex ring crowning the obelisk -->
    <polygon points="${regularPolyPoints(16, 15.2, 5.6, 6, hexRot + 30)}"
      fill="url(#energyGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.8"/>
    <polygon points="${regularPolyPoints(16, 15.2, 3.2, 6, hexRot)}"
      fill="${PALETTE.energyCore}" fill-opacity="${pulse ? '0.98' : '0.82'}"/>
    <circle cx="16" cy="15.2" r="${pulse ? '1.8' : '1.2'}" fill="#FFFFFF"/>
  `;

  return {
    name: `shield_mast_${frame}`,
    worldW: 32,
    worldH: 32,
    svg: svgDoc(32, 32, compactDefs(), body),
  };
}

function genUplink(frame: number): SpriteSpec {
  const blink = frame === 1;
  const dishAngle = blink ? 22 : -18;
  const baseHz = hazardStripeBox(6.5, 41.2, 19.0, 3.0, 2.2, 'uplinkHzClip');

  const body = `
    <!-- Reinforced ground bunker base (y=32..46) -->
    <polygon points="4,34 8,31 24,31 28,34 28,45 4,45"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.05" stroke-linejoin="round"/>
    <rect x="6.5" y="33.2" width="19.0" height="7.4"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.75"/>
    ${baseHz.element}

    <!-- Tall tapered cross-braced industrial steel lattice comms mast -->
    <g stroke="${PALETTE.compactInk}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">
      <line x1="9.5" y1="35" x2="14.0" y2="7.5"/>
      <line x1="22.5" y1="35" x2="18.0" y2="7.5"/>
      <line x1="16.0" y1="35" x2="16.0" y2="4.0"/>
    </g>
    <g stroke="${PALETTE.compactSteelLight}" stroke-width="0.85" stroke-linecap="round">
      <line x1="9.5" y1="35" x2="14.0" y2="7.5"/>
      <line x1="22.5" y1="35" x2="18.0" y2="7.5"/>
      <line x1="16.0" y1="35" x2="16.0" y2="4.0"/>
    </g>
    <!-- Lattice X cross-bracing struts -->
    <g stroke="${PALETTE.compactSteel}" stroke-width="0.75">
      <line x1="10.4" y1="31.5" x2="21.0" y2="25.5"/>
      <line x1="21.6" y1="31.5" x2="11.0" y2="25.5"/>
      <line x1="11.4" y1="25.5" x2="20.0" y2="19.5"/>
      <line x1="20.6" y1="25.5" x2="12.0" y2="19.5"/>
      <line x1="12.4" y1="19.5" x2="19.0" y2="13.5"/>
      <line x1="19.6" y1="19.5" x2="13.0" y2="13.5"/>
      <line x1="13.4" y1="13.5" x2="18.2" y2="8.5"/>
      <line x1="18.6" y1="13.5" x2="13.8" y2="8.5"/>
    </g>

    <!-- Sweeping parabolic satellite dish near upper mast -->
    <g transform="rotate(${dishAngle} 16 14.5)">
      <path d="M 8.0 10.2 C 9.2 17.6, 22.8 17.6, 24.0 10.2 L 21.8 9.2 C 20.4 14.8, 11.6 14.8, 10.2 9.2 Z"
        fill="url(#whiteSteelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9" stroke-linejoin="round"/>
      <!-- Dish signal ribs & focal horn -->
      <line x1="16" y1="14.2" x2="16" y2="8.2" stroke="${PALETTE.compactDark}" stroke-width="0.9"/>
      <line x1="10.5" y1="11.8" x2="16" y2="8.4" stroke="${PALETTE.compactSteelDark}" stroke-width="0.6"/>
      <line x1="21.5" y1="11.8" x2="16" y2="8.4" stroke="${PALETTE.compactSteelDark}" stroke-width="0.6"/>
      <circle cx="16" cy="8.2" r="1.25" fill="${blink ? PALETTE.hazardLight : PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.45"/>
    </g>

    <!-- Apex blinking warning beacon -->
    <circle cx="16" cy="3.6" r="${blink ? '3.0' : '1.5'}"
      fill="${blink ? PALETTE.beaconRed : PALETTE.hazardDark}" fill-opacity="${blink ? '0.45' : '0.8'}"/>
    <circle cx="16" cy="3.6" r="${blink ? '1.75' : '1.15'}"
      fill="${blink ? PALETTE.beaconRed : PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.5"/>
    ${blink ? `<circle cx="15.6" cy="3.2" r="0.7" fill="${PALETTE.tracer}"/>` : ''}
  `;

  return {
    name: `uplink_${frame}`,
    worldW: 32,
    worldH: 48,
    svg: svgDoc(32, 48, compactDefs() + baseHz.clipDef, body),
  };
}

function genScorchSilo(frame: number): SpriteSpec {
  const armed = frame === 1;
  const cx = 24;
  const cy = 24;
  const doorGap = armed ? 4.4 : 0.4;

  // 8 perimeter thermal arming indicator lights
  const lights: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8;
    const lx = cx + Math.cos(a) * 18.2;
    const ly = cy + Math.sin(a) * 18.2;
    lights.push(`
      <circle cx="${f(lx)}" cy="${f(ly)}" r="${armed ? '1.75' : '1.15'}"
        fill="${armed ? PALETTE.fire : PALETTE.hazardDark}" stroke="${PALETTE.compactInk}" stroke-width="0.45"/>
      ${armed ? `<circle cx="${f(lx)}" cy="${f(ly)}" r="0.75" fill="${PALETTE.fireCore}"/>` : ''}
    `);
  }

  const body = `
    <!-- Massive reinforced octagonal concrete/hull blast apron -->
    <polygon points="${regularPolyPoints(cx, cy, 22.6, 8, 22.5)}"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.3" stroke-linejoin="round"/>

    <!-- Bold amber hazard chevrons at cardinal blast vents -->
    <g fill="${PALETTE.hazard}" stroke="${PALETTE.compactInk}" stroke-width="0.55">
      <polygon points="19,3.5 29,3.5 27,6.5 21,6.5"/>
      <polygon points="19,44.5 29,44.5 27,41.5 21,41.5"/>
      <polygon points="3.5,19 3.5,29 6.5,27 6.5,21"/>
      <polygon points="44.5,19 44.5,29 41.5,27 41.5,21"/>
    </g>

    <!-- Heavy riveted steel octagonal silo collar -->
    <polygon points="${regularPolyPoints(cx, cy, 18.8, 8, 22.5)}"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.15" stroke-linejoin="round"/>
    <circle cx="${cx}" cy="${cy}" r="14.8" fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.0"/>

    <!-- Inner missile bay: blazing thermal glow & warhead nose when armed (frame 1)! -->
    <circle cx="${cx}" cy="${cy}" r="12.6" fill="${armed ? 'url(#fireGrad)' : PALETTE.compactDark}"/>
    ${
      armed
        ? `<circle cx="${cx}" cy="${cy}" r="6.5" fill="${PALETTE.fireCore}"/>
           <circle cx="${cx}" cy="${cy}" r="3.4" fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.75"/>
           <circle cx="${cx}" cy="${cy}" r="1.4" fill="${PALETTE.beaconRed}"/>`
        : ''
    }

    <!-- Split semicircular armored blast doors (sealed on frame 0, parted on frame 1!) -->
    <path d="M ${f(cx - doorGap)} 11.4 A 12.6 12.6 0 0 0 ${f(cx - doorGap)} 36.6 Z"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.05" stroke-linejoin="round"/>
    <path d="M ${f(cx + doorGap)} 11.4 A 12.6 12.6 0 0 1 ${f(cx + doorGap)} 36.6 Z"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.05" stroke-linejoin="round"/>

    <!-- Olive armor panels & hazard lip on each blast door -->
    <rect x="${f(cx - doorGap - 6.8)}" y="18.2" width="4.4" height="11.6" rx="0.6"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <rect x="${f(cx + doorGap + 2.4)}" y="18.2" width="4.4" height="11.6" rx="0.6"
      fill="url(#oliveGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.65"/>
    <line x1="${f(cx - doorGap - 1.0)}" y1="13.2" x2="${f(cx - doorGap - 1.0)}" y2="34.8"
      stroke="${PALETTE.hazard}" stroke-width="1.2"/>
    <line x1="${f(cx + doorGap + 1.0)}" y1="13.2" x2="${f(cx + doorGap + 1.0)}" y2="34.8"
      stroke="${PALETTE.hazard}" stroke-width="1.2"/>

    <!-- Perimeter thermal arming beacons -->
    ${lights.join('')}
  `;

  return {
    name: `scorch_silo_${frame}`,
    worldW: 48,
    worldH: 48,
    svg: svgDoc(48, 48, compactDefs(), body),
  };
}

function genLandingPad(frame: number): SpriteSpec {
  const pulse = frame === 1;
  const beacons: Array<[number, number]> = [
    [5.8, 5.8],
    [42.2, 5.8],
    [5.8, 42.2],
    [42.2, 42.2],
  ];

  const body = `
    <!-- Chamfered steel-rimmed reinforced concrete VTOL pad -->
    <polygon points="7,2 41,2 46,7 46,41 41,46 7,46 2,41 2,7"
      fill="url(#steelGrad)" stroke="${PALETTE.compactInk}" stroke-width="1.25" stroke-linejoin="round"/>
    <polygon points="9,5 39,5 43,9 43,39 39,43 9,43 5,39 5,9"
      fill="url(#hullGrad)" stroke="${PALETTE.compactInk}" stroke-width="0.9"/>

    <!-- Concrete slab panel seams -->
    <g stroke="${PALETTE.compactDark}" stroke-width="0.8">
      <line x1="24" y1="5.5" x2="24" y2="42.5"/>
      <line x1="5.5" y1="24" x2="42.5" y2="24"/>
      <line x1="14" y1="5.5" x2="14" y2="42.5" stroke-opacity="0.55"/>
      <line x1="34" y1="5.5" x2="34" y2="42.5" stroke-opacity="0.55"/>
    </g>

    <!-- Subtle central VTOL thruster scorch ring -->
    <circle cx="24" cy="24" r="14.2" fill="${PALETTE.compactDark}" fill-opacity="0.45"/>

    <!-- Crisp amber perimeter alignment brackets & corner chevrons -->
    <g fill="none" stroke="${PALETTE.hazard}" stroke-width="1.6" stroke-linecap="square">
      <polyline points="9.5,15.5 9.5,9.5 15.5,9.5"/>
      <polyline points="32.5,9.5 38.5,9.5 38.5,15.5"/>
      <polyline points="9.5,32.5 9.5,38.5 15.5,38.5"/>
      <polyline points="32.5,38.5 38.5,38.5 38.5,32.5"/>
    </g>

    <!-- Crisp amber landing circle & iconic H marking -->
    <circle cx="24" cy="24" r="12.2" fill="none" stroke="${PALETTE.hazard}" stroke-width="1.4" stroke-dasharray="6.4 3.2"/>
    <g fill="${PALETTE.hazard}">
      <rect x="17.2" y="15.2" width="3.0" height="17.6"/>
      <rect x="27.8" y="15.2" width="3.0" height="17.6"/>
      <rect x="19.8" y="22.4" width="8.4" height="3.2"/>
    </g>

    <!-- Four corner landing beacons pulsing cleanly -->
    ${beacons
      .map(
        ([bx, by]) => `
      <circle cx="${f(bx)}" cy="${f(by)}" r="2.2" fill="${PALETTE.compactDark}" stroke="${PALETTE.compactInk}" stroke-width="0.6"/>
      <circle cx="${f(bx)}" cy="${f(by)}" r="${pulse ? '1.45' : '0.95'}"
        fill="${pulse ? PALETTE.hazardLight : PALETTE.energy}"/>
    `,
      )
      .join('')}
  `;

  return {
    name: `landing_pad_${frame}`,
    worldW: 48,
    worldH: 48,
    svg: svgDoc(48, 48, compactDefs(), body),
  };
}

export function generateCompactSprites(): SpriteSpec[] {
  const sprites: SpriteSpec[] = [];
  for (let i = 0; i < 2; i++) sprites.push(genMilitia(i));
  for (let i = 0; i < 2; i++) sprites.push(genTorchTrooper(i));
  for (let i = 0; i < 2; i++) sprites.push(genGracer(i));
  for (let i = 0; i < 2; i++) sprites.push(genDropship(i));
  for (let i = 0; i < 2; i++) sprites.push(genStronghold(i));
  for (let i = 0; i < 2; i++) sprites.push(genRedoubt(i));
  for (let i = 0; i < 2; i++) sprites.push(genMortar(i));
  for (let i = 0; i < 2; i++) sprites.push(genFlak(i));
  for (let i = 0; i < 2; i++) sprites.push(genGlasslance(i));
  for (let i = 0; i < 2; i++) sprites.push(genRampart(i));
  for (let i = 0; i < 2; i++) sprites.push(genGate(i));
  for (let i = 0; i < 2; i++) sprites.push(genShieldMast(i));
  for (let i = 0; i < 2; i++) sprites.push(genUplink(i));
  for (let i = 0; i < 2; i++) sprites.push(genScorchSilo(i));
  for (let i = 0; i < 2; i++) sprites.push(genLandingPad(i));
  return sprites;
}
