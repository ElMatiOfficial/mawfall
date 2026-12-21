import { PALETTE, type SpriteSpec, f, hiveDefs, svgDoc } from './common';

function genSkitterling(frame: number): SpriteSpec {
  const phase = (frame * Math.PI) / 2;
  const swingA = Math.sin(phase) * 1.15;
  const swingB = -swingA;
  const tailWag = Math.cos(phase) * 0.45;

  // Alternating tripod gait:
  // Tripod A: front-top, mid-bottom, rear-top
  // Tripod B: front-bottom, mid-top, rear-bottom
  const legs = [
    // Top legs (y < 6)
    `M 7.6 4.4 Q ${f(8.5 + swingA * 0.5)} 2.5 ${f(9.7 + swingA)} 1.5`,
    `M 5.8 4.2 Q ${f(5.7 + swingB * 0.5)} 2.3 ${f(6.1 + swingB)} 1.1`,
    `M 4.1 4.6 Q ${f(3.2 + swingA * 0.5)} 3.0 ${f(2.4 + swingA)} 2.0`,
    // Bottom legs (y > 6)
    `M 7.6 7.6 Q ${f(8.5 + swingB * 0.5)} 9.5 ${f(9.7 + swingB)} 10.5`,
    `M 5.8 7.8 Q ${f(5.7 + swingA * 0.5)} 9.7 ${f(6.1 + swingA)} 10.9`,
    `M 4.1 7.4 Q ${f(3.2 + swingB * 0.5)} 9.0 ${f(2.4 + swingB)} 10.0`,
  ];

  const body = `
    <!-- Six chitin legs -->
    <g fill="none" stroke="${PALETTE.hiveInk}" stroke-width="1.35" stroke-linecap="round">
      ${legs.map((d) => `<path d="${d}"/>`).join('')}
    </g>
    <g fill="none" stroke="${PALETTE.hiveFleshMid}" stroke-width="0.65" stroke-linecap="round">
      ${legs.map((d) => `<path d="${d}"/>`).join('')}
    </g>

    <!-- Forward feeler jaws -->
    <path d="M 9.6 5.1 Q 10.9 4.5 11.4 5.2 M 9.6 6.9 Q 10.9 7.5 11.4 6.8"
      fill="none" stroke="${PALETTE.hiveInk}" stroke-width="1.0" stroke-linecap="round"/>
    <path d="M 9.7 5.1 Q 10.7 4.7 11.2 5.2 M 9.7 6.9 Q 10.7 7.3 11.2 6.8"
      fill="none" stroke="${PALETTE.carapace}" stroke-width="0.48" stroke-linecap="round"/>

    <!-- Dark teal teardrop underbody -->
    <path d="M ${f(1.2)} ${f(6 + tailWag)} C 2.4 3.6, 6.2 3.1, 8.9 4.0 C 10.2 4.5, 10.6 5.4, 10.6 6 C 10.6 6.6, 10.2 7.5, 8.9 8.0 C 6.2 8.9, 2.4 8.4, ${f(1.2)} ${f(6 + tailWag)} Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.75"/>

    <!-- Pearl-bone dorsal carapace teardrop cap -->
    <path d="M 3.0 ${f(6 + tailWag * 0.4)} C 4.0 4.0, 6.9 3.8, 9.2 4.8 C 9.9 5.2, 10.0 6.8, 9.2 7.2 C 6.9 8.2, 4.0 8.0, 3.0 ${f(6 + tailWag * 0.4)} Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>
    <!-- Iridescent top-left rim sheen -->
    <path d="M 3.7 5.5 C 4.8 4.4, 6.8 4.2, 8.7 4.9"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.65" stroke-linecap="round"/>
    <path d="M 4.4 6.5 C 5.8 7.3, 7.3 7.3, 8.5 6.8"
      fill="none" stroke="${PALETTE.sheenTeal}" stroke-width="0.45" stroke-opacity="0.75" stroke-linecap="round"/>

    <!-- Single glowing magenta eye-dot -->
    <circle cx="9.1" cy="6" r="1.15" fill="${PALETTE.bioGlow}"/>
    <circle cx="9.2" cy="5.85" r="0.52" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: `skitterling_${frame}`,
    worldW: 12,
    worldH: 12,
    svg: svgDoc(12, 12, hiveDefs(), body),
  };
}

function genScythejaw(frame: number): SpriteSpec {
  // Snap cycle: wide open -> wider -> snapped shut -> recoil
  const jawOpen = [0.65, 1.0, -0.32, 0.25][frame] ?? 0;
  const gait = Math.sin((frame * Math.PI) / 2) * 1.1;
  const tailSway = Math.cos((frame * Math.PI) / 2) * 0.55;

  // Mandible tip offsets for snap animation
  const tipTopY = 5.4 - jawOpen * 2.1;
  const tipBotY = 12.6 + jawOpen * 2.1;
  const elbowTopY = 3.2 - jawOpen * 1.1;
  const elbowBotY = 14.8 + jawOpen * 1.1;
  const tipX = 16.5 - Math.abs(jawOpen) * 0.6;

  const legPaths = [
    `M 8.2 6.0 Q ${f(8.9 + gait * 0.6)} 3.2 ${f(10.4 + gait)} 2.0`,
    `M 5.4 6.4 Q ${f(4.6 - gait * 0.6)} 3.7 ${f(3.3 - gait)} 2.7`,
    `M 8.2 12.0 Q ${f(8.9 - gait * 0.6)} 14.8 ${f(10.4 - gait)} 16.0`,
    `M 5.4 11.6 Q ${f(4.6 + gait * 0.6)} 14.3 ${f(3.3 + gait)} 15.3`,
  ];

  const body = `
    <!-- Heavy splayed chitin legs -->
    <g fill="none" stroke="${PALETTE.hiveInk}" stroke-width="1.8" stroke-linecap="round">
      ${legPaths.map((d) => `<path d="${d}"/>`).join('')}
    </g>
    <g fill="none" stroke="${PALETTE.hiveFleshLight}" stroke-width="0.85" stroke-linecap="round">
      ${legPaths.map((d) => `<path d="${d}"/>`).join('')}
    </g>

    <!-- Oversized snapping pearl-bone scythe mandibles -->
    <path d="M 10.6 6.2 C 12.6 ${f(elbowTopY)}, 15.6 ${f(elbowTopY + 0.5)}, ${f(tipX)} ${f(tipTopY)} C 14.7 ${f(tipTopY + 0.2)}, 13.4 ${f(elbowTopY + 1.8)}, 11.2 7.5 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linejoin="round"/>
    <path d="M 10.6 11.8 C 12.6 ${f(elbowBotY)}, 15.6 ${f(elbowBotY - 0.5)}, ${f(tipX)} ${f(tipBotY)} C 14.7 ${f(tipBotY - 0.2)}, 13.4 ${f(elbowBotY - 1.8)}, 11.2 10.5 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linejoin="round"/>
    <!-- Razor highlight on upper scythe -->
    <path d="M 11.4 5.9 C 13.1 ${f(elbowTopY + 0.4)}, 14.8 ${f(elbowTopY + 0.9)}, ${f(tipX - 0.3)} ${f(tipTopY + 0.1)}"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.55" stroke-linecap="round"/>

    <!-- Tapered dark teal muscular abdomen & thorax -->
    <path d="M 1.2 ${f(9 + tailSway)} C 2.4 6.6, 5.4 5.4, 8.8 5.2 L 11.8 6.4 L 12.1 9 L 11.8 11.6 L 8.8 12.8 C 5.4 12.6, 2.4 11.4, 1.2 ${f(9 + tailSway)} Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.8"/>

    <!-- Segmented pearl-bone dorsal spine ridge -->
    <polygon points="2.2,${f(9 + tailSway * 0.7)} 4.4,7.6 5.2,9 4.4,10.4"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.5"/>
    <polygon points="4.3,9 6.7,7.0 7.7,9 6.7,11.0"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>

    <!-- Aggressive wedge armored head carapace -->
    <path d="M 6.4 9 L 8.8 4.9 L 12.3 5.9 L 11.6 9 L 12.3 12.1 L 8.8 13.1 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65" stroke-linejoin="round"/>
    <path d="M 6.8 9 L 8.9 5.3 L 11.9 6.1 L 10.9 8.7 Z"
      fill="url(#carapaceSheen)"/>
    <!-- Crisp ridge crease -->
    <line x1="7.1" y1="9" x2="11.4" y2="9" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.65"/>

    <!-- Fierce magenta eyes -->
    <ellipse cx="10.7" cy="7.3" rx="0.95" ry="0.6" transform="rotate(-18 10.7 7.3)" fill="${PALETTE.bioGlow}"/>
    <circle cx="10.8" cy="7.2" r="0.38" fill="${PALETTE.bioCore}"/>
    <ellipse cx="10.7" cy="10.7" rx="0.95" ry="0.6" transform="rotate(18 10.7 10.7)" fill="${PALETTE.bioGlow}"/>
    <circle cx="10.8" cy="10.8" r="0.38" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: `scythejaw_${frame}`,
    worldW: 18,
    worldH: 18,
    svg: svgDoc(18, 18, hiveDefs(), body),
  };
}

function genRetcher(frame: number): SpriteSpec {
  // Squish/pulse cycle: bloat -> swell -> compress-spit -> recover
  const squishX = [0.96, 1.02, 1.1, 1.0][frame] ?? 1;
  const squishY = [1.06, 1.0, 0.88, 0.98][frame] ?? 1;
  const nozzleExt = [0, 0.4, 1.1, 0.3][frame] ?? 0;
  const acidDropR = [0.55, 0.85, 1.35, 0.7][frame] ?? 0.7;
  const legWobble = Math.sin((frame * Math.PI) / 2) * 0.75;

  const sacRx = 5.2 * squishX;
  const sacRy = 5.0 * squishY;
  const nozzleEnd = 15.6 + nozzleExt;

  const body = `
    <!-- Four stumpy gripping legs -->
    <g fill="none" stroke="${PALETTE.hiveInk}" stroke-width="1.8" stroke-linecap="round">
      <path d="M 10.4 6.2 L ${f(11.6 + legWobble)} 3.1"/>
      <path d="M 6.5 5.4 L ${f(5.5 - legWobble)} 2.8"/>
      <path d="M 10.4 11.8 L ${f(11.6 - legWobble)} 14.9"/>
      <path d="M 6.5 12.6 L ${f(5.5 + legWobble)} 15.2"/>
    </g>
    <g fill="none" stroke="${PALETTE.hiveFleshMid}" stroke-width="0.85" stroke-linecap="round">
      <path d="M 10.4 6.2 L ${f(11.6 + legWobble)} 3.1"/>
      <path d="M 6.5 5.4 L ${f(5.5 - legWobble)} 2.8"/>
      <path d="M 10.4 11.8 L ${f(11.6 - legWobble)} 14.9"/>
      <path d="M 6.5 12.6 L ${f(5.5 + legWobble)} 15.2"/>
    </g>

    <!-- Muscular tubular forward mouth-nozzle -->
    <path d="M 10.6 7.0 L ${f(nozzleEnd)} 7.6 L ${f(nozzleEnd + 0.5)} 9 L ${f(nozzleEnd)} 10.4 L 10.6 11.0 Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7"/>
    <!-- Bone flange ring at nozzle mouth -->
    <ellipse cx="${f(nozzleEnd - 0.1)}" cy="9" rx="0.95" ry="1.65"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>
    <!-- Glowing chartreuse acid bead at tip -->
    <circle cx="${f(nozzleEnd + 0.55)}" cy="9" r="${f(acidDropR)}" fill="${PALETTE.acid}"/>
    <circle cx="${f(nozzleEnd + 0.45)}" cy="8.75" r="${f(acidDropR * 0.45)}" fill="${PALETTE.acidCore}"/>

    <!-- Dark teal front thorax & carapace collar -->
    <ellipse cx="10.4" cy="9" rx="3.1" ry="3.4"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7"/>
    <path d="M 8.6 5.9 C 10.5 5.6, 12.2 6.8, 12.4 9 C 12.2 11.2, 10.5 12.4, 8.6 12.1 C 9.7 10.8, 9.7 7.2, 8.6 5.9 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>

    <!-- Swollen translucent chartreuse acid bladder -->
    <ellipse cx="6.4" cy="9" rx="${f(sacRx)}" ry="${f(sacRy)}"
      fill="url(#acidGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.8"/>

    <!-- Dark organic veins crisscrossing the bladder -->
    <g fill="none" stroke="${PALETTE.hiveFleshDark}" stroke-width="0.65" stroke-opacity="0.78" stroke-linecap="round">
      <path d="M 2.3 7.6 Q 5.1 7.2 8.2 8.2 Q 9.5 8.5 10.4 7.8"/>
      <path d="M 2.5 10.6 Q 5.4 10.9 8.4 9.9 Q 9.6 9.5 10.4 10.2"/>
      <path d="M 5.6 ${f(9 - sacRy + 0.6)} Q 6.4 8.2 5.4 9.5 Q 4.9 10.8 6.0 ${f(9 + sacRy - 0.6)}"/>
      <path d="M 7.8 ${f(9 - sacRy + 0.9)} Q 7.2 9.0 8.1 ${f(9 + sacRy - 0.9)}"/>
    </g>

    <!-- Ribbed bone straps hugging the rear bladder -->
    <path d="M 3.6 ${f(9 - sacRy * 0.72)} Q 2.4 9 3.6 ${f(9 + sacRy * 0.72)}"
      fill="none" stroke="${PALETTE.carapace}" stroke-width="0.95" stroke-linecap="round"/>

    <!-- Wet specular acid gloss highlight (top-left) -->
    <ellipse cx="4.8" cy="${f(9 - sacRy * 0.38)}" rx="2.1" ry="1.05" transform="rotate(-18 4.8 ${f(9 - sacRy * 0.38)})"
      fill="${PALETTE.acidCore}" fill-opacity="0.72"/>
    <circle cx="7.4" cy="${f(9 - sacRy * 0.35)}" r="0.6" fill="${PALETTE.acidCore}" fill-opacity="0.65"/>

    <!-- Small flanking magenta eyes -->
    <circle cx="11.6" cy="7.4" r="0.7" fill="${PALETTE.bioGlow}"/>
    <circle cx="11.6" cy="7.35" r="0.3" fill="${PALETTE.bioCore}"/>
    <circle cx="11.6" cy="10.6" r="0.7" fill="${PALETTE.bioGlow}"/>
    <circle cx="11.6" cy="10.55" r="0.3" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: `retcher_${frame}`,
    worldW: 18,
    worldH: 18,
    svg: svgDoc(18, 18, hiveDefs(), body),
  };
}

function genBulwark(frame: number): SpriteSpec {
  const phase = (frame * Math.PI) / 2;
  const stepL = Math.sin(phase) * 2.1; // top foreleg
  const stepR = -stepL; // bottom foreleg
  const heave = Math.cos(phase) * 0.45;

  const body = `
    <!-- Four heavy armored pillar rear/mid legs -->
    <g stroke="${PALETTE.hiveInk}" stroke-width="1.1" stroke-linejoin="round">
      <!-- Top rear & mid -->
      <path d="M 10.5 9.5 L ${f(8.5 - stepL * 0.6)} 4.5 L ${f(12.2 - stepL * 0.4)} 4.2 L 13.8 8.8 Z" fill="url(#fleshGrad)"/>
      <path d="M 17.2 7.5 L ${f(16.6 + stepR * 0.6)} 3.0 L ${f(21.0 + stepR * 0.5)} 3.4 L 20.8 7.8 Z" fill="url(#fleshGrad)"/>
      <!-- Bottom rear & mid -->
      <path d="M 10.5 26.5 L ${f(8.5 - stepR * 0.6)} 31.5 L ${f(12.2 - stepR * 0.4)} 31.8 L 13.8 27.2 Z" fill="url(#fleshGrad)"/>
      <path d="M 17.2 28.5 L ${f(16.6 + stepL * 0.6)} 33.0 L ${f(21.0 + stepL * 0.5)} 32.6 L 20.8 28.2 Z" fill="url(#fleshGrad)"/>
    </g>

    <!-- Heavy clawed forelegs stepping across 4 frames -->
    <g stroke="${PALETTE.hiveInk}" stroke-width="1.1" stroke-linejoin="round">
      <!-- Top crusher arm -->
      <path d="M 22.5 9.2 L ${f(26.5 + stepL)} 4.6 L ${f(31.8 + stepL)} 5.6 L ${f(33.4 + stepL)} 8.6 L ${f(29.8 + stepL)} 8.2 L ${f(28.5 + stepL)} 10.8 L 24.4 11.4 Z"
        fill="url(#carapaceGrad)"/>
      <path d="M ${f(29.8 + stepL)} 8.2 L ${f(33.2 + stepL)} 10.8 L ${f(30.4 + stepL)} 11.5 L ${f(28.2 + stepL)} 10.2 Z"
        fill="${PALETTE.carapaceShadow}"/>
      <!-- Bottom crusher arm -->
      <path d="M 22.5 26.8 L ${f(26.5 + stepR)} 31.4 L ${f(31.8 + stepR)} 30.4 L ${f(33.4 + stepR)} 27.4 L ${f(29.8 + stepR)} 27.8 L ${f(28.5 + stepR)} 25.2 L 24.4 24.6 Z"
        fill="url(#carapaceGrad)"/>
      <path d="M ${f(29.8 + stepR)} 27.8 L ${f(33.2 + stepR)} 25.2 L ${f(30.4 + stepR)} 24.5 L ${f(28.2 + stepR)} 25.8 Z"
        fill="${PALETTE.carapaceShadow}"/>
    </g>

    <!-- Broad muscular dark teal underbody -->
    <path d="M 3.2 18 C 3.6 10.2, 10.5 6.4, 19.2 6.6 C 25.8 6.8, 30.6 10.6, 31.2 18 C 30.6 25.4, 25.8 29.2, 19.2 29.4 C 10.5 29.6, 3.6 25.8, 3.2 18 Z"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.2"/>

    <!-- Bioluminescent seam glow peeking between armor tiers -->
    <g stroke="${PALETTE.bioGlow}" stroke-width="0.9" fill="none" stroke-opacity="0.72">
      <path d="M 10.4 10.8 Q 9.1 18 10.4 25.2"/>
      <path d="M 16.4 9.0 Q 14.8 18 16.4 27.0"/>
      <path d="M 22.6 9.4 Q 21.1 18 22.6 26.6"/>
    </g>

    <!-- Overlapping pearl-bone dome plates (pillbug/crab carapace tiers, back to front) -->
    <!-- Rear tail plate -->
    <path d="M 4.4 18 C 4.9 12.2, 8.2 9.4, 12.2 9.2 C 10.6 14.5, 10.6 21.5, 12.2 26.8 C 8.2 26.6, 4.9 23.8, 4.4 18 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.9"/>
    <!-- Mid-rear dome tier -->
    <path d="M 9.6 18 C 9.8 11.4, 12.5 8.0, 17.8 7.8 C 16.0 13.8, 16.0 22.2, 17.8 28.2 C 12.5 28.0, 9.8 24.6, 9.6 18 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>
    <!-- Main thoracic dome plate -->
    <path d="M 15.2 18 C 15.4 10.8, 18.8 7.2, 24.8 8.0 C 22.8 14.0, 22.8 22.0, 24.8 28.0 C 18.8 28.8, 15.4 25.2, 15.2 18 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.0"/>
    <!-- Iridescent oil-slick sheen across dorsal dome -->
    <path d="M 16.0 16.5 C 16.5 11.2, 19.2 8.2, 23.8 8.7 C 22.4 12.4, 22.0 15.5, 22.1 18.2 C 19.8 17.8, 17.8 17.4, 16.0 16.5 Z"
      fill="url(#carapaceSheen)"/>

    <!-- Central dorsal bone keel -->
    <path d="M 5.8 18 L 24.0 18" stroke="${PALETTE.carapaceHighlight}" stroke-width="1.3" stroke-linecap="round"/>

    <!-- Massive scarred armored brow shield (battering-ram head plate) -->
    <path d="M ${f(22.4 + heave)} 10.4 C ${f(26.6 + heave)} 9.2, ${f(30.6 + heave)} 11.4, ${f(32.0 + heave)} 18 C ${f(30.6 + heave)} 24.6, ${f(26.6 + heave)} 26.8, ${f(22.4 + heave)} 25.6 C ${f(24.0 + heave)} 21.4, ${f(24.0 + heave)} 14.6, ${f(22.4 + heave)} 10.4 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05" stroke-linejoin="round"/>
    <!-- Top-left bright rim on brow -->
    <path d="M ${f(23.8 + heave)} 11.2 C ${f(27.0 + heave)} 10.6, ${f(29.8 + heave)} 12.4, ${f(31.0 + heave)} 16.5"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="1.15" stroke-linecap="round"/>
    <!-- Battle scars etched into the brow plate -->
    <g stroke="${PALETTE.hiveInk}" stroke-width="0.75" stroke-linecap="round">
      <line x1="${f(25.2 + heave)}" y1="13.0" x2="${f(28.8 + heave)}" y2="15.4"/>
      <line x1="${f(26.2 + heave)}" y1="12.2" x2="${f(28.5 + heave)}" y2="13.8"/>
      <line x1="${f(24.8 + heave)}" y1="20.6" x2="${f(28.6 + heave)}" y2="19.3"/>
    </g>

    <!-- Fierce narrow magenta slit eyes tucked under the brow overhang -->
    <path d="M ${f(28.6 + heave)} 13.8 L ${f(30.9 + heave)} 14.7 L ${f(29.3 + heave)} 15.6 Z" fill="${PALETTE.bioGlow}"/>
    <line x1="${f(29.1 + heave)}" y1="14.5" x2="${f(30.4 + heave)}" y2="14.9" stroke="${PALETTE.bioCore}" stroke-width="0.55"/>
    <path d="M ${f(28.6 + heave)} 22.2 L ${f(30.9 + heave)} 21.3 L ${f(29.3 + heave)} 20.4 Z" fill="${PALETTE.bioGlow}"/>
    <line x1="${f(29.1 + heave)}" y1="21.5" x2="${f(30.4 + heave)}" y2="21.1" stroke="${PALETTE.bioCore}" stroke-width="0.55"/>
  `;

  return {
    name: `bulwark_${frame}`,
    worldW: 36,
    worldH: 36,
    svg: svgDoc(36, 36, hiveDefs(), body),
  };
}

function genMurmur(frame: number): SpriteSpec {
  // Full 4-frame wing flap cycle: wide dramatic spread -> mid stroke -> tucked sweep -> recovery
  const spanScale = [1.0, 0.72, 0.42, 0.78][frame] ?? 1.0;
  const sweepBack = [0, 0.9, 1.9, 0.75][frame] ?? 0;

  const wy = (offsetFromMid: number) => 9 + offsetFromMid * spanScale;
  const wx = (x: number, sweepMult: number) => x - sweepBack * sweepMult;

  // Dramatic sculpted three-lobed organic moth wings with clear silhouette notches
  const wingPath = (side: -1 | 1) => {
    const y = (d: number) => f(wy(side * d));
    const x = (v: number, m: number) => f(wx(v, m));
    return [
      `M 11.8 ${y(0.7)}`,
      // Lobe 1: sweeping leading forewing blade reaching wide span
      `C ${x(13.2, 0.45)} ${y(4.6)}, ${x(12.2, 0.75)} ${y(8.0)}, ${x(9.4, 1.0)} ${y(8.3)}`,
      `C ${x(8.1, 0.95)} ${y(8.2)}, ${x(7.6, 0.7)} ${y(5.8)}, ${x(8.2, 0.45)} ${y(4.2)}`,
      // Deep notch + Lobe 2: flared middle moth lobe
      `C ${x(6.8, 0.75)} ${y(6.8)}, ${x(4.4, 0.9)} ${y(7.3)}, ${x(3.7, 0.9)} ${y(5.6)}`,
      `C ${x(3.4, 0.75)} ${y(4.3)}, ${x(5.2, 0.45)} ${y(3.1)}, ${x(6.2, 0.35)} ${y(2.4)}`,
      // Deep notch + Lobe 3: slender trailing moth tail-lobe
      `C ${x(3.8, 0.7)} ${y(3.9)}, ${x(1.4, 0.85)} ${y(3.6)}, ${x(1.7, 0.8)} ${y(2.1)}`,
      `C ${x(2.2, 0.5)} ${y(1.1)}, 5.2 ${y(0.8)}, 7.5 ${y(0.7)} Z`,
    ].join(' ');
  };

  const veins = (side: -1 | 1) => {
    const y = (d: number) => f(wy(side * d));
    const x = (v: number, m: number) => f(wx(v, m));
    return `
      <path d="M 10.6 ${y(0.9)} Q ${x(11.2, 0.6)} ${y(4.7)} ${x(9.5, 0.95)} ${y(7.6)}"
        fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.82" stroke-linecap="round"/>
      <path d="M 9.3 ${y(1.2)} Q ${x(6.6, 0.6)} ${y(4.2)} ${x(4.4, 0.85)} ${y(5.6)}"
        fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.68" stroke-linecap="round"/>
      <path d="M 7.8 ${y(1.0)} Q ${x(4.9, 0.55)} ${y(2.2)} ${x(2.4, 0.75)} ${y(2.5)}"
        fill="none" stroke="${PALETTE.bioGlow}" stroke-width="0.56" stroke-linecap="round"/>
      <circle cx="${x(9.6, 0.92)}" cy="${y(7.2)}" r="0.6" fill="${PALETTE.bioCore}"/>
      <circle cx="${x(4.5, 0.82)}" cy="${y(5.4)}" r="0.5" fill="${PALETTE.bioCore}"/>
    `;
  };

  const body = `
    <!-- Three-lobed upper & lower moth wings -->
    <path d="${wingPath(-1)}" fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.78" stroke-linejoin="round"/>
    <path d="${wingPath(1)}" fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.78" stroke-linejoin="round"/>

    <!-- Subtle bone-sheen leading wing rim -->
    <path d="M 11.6 ${f(wy(-1.0))} C ${f(wx(12.6, 0.45))} ${f(wy(-4.5))}, ${f(wx(11.7, 0.75))} ${f(wy(-7.3))}, ${f(wx(9.6, 0.95))} ${f(wy(-7.9))}"
      fill="none" stroke="${PALETTE.carapace}" stroke-width="0.6" stroke-linecap="round"/>
    <path d="M 11.6 ${f(wy(1.0))} C ${f(wx(12.6, 0.45))} ${f(wy(4.5))}, ${f(wx(11.7, 0.75))} ${f(wy(7.3))}, ${f(wx(9.6, 0.95))} ${f(wy(7.9))}"
      fill="none" stroke="${PALETTE.carapaceShadow}" stroke-width="0.5" stroke-linecap="round"/>

    <!-- Bioluminescent glowing magenta wing veins -->
    ${veins(-1)}
    ${veins(1)}

    <!-- Forked trailing sensory filaments -->
    <path d="M 3.5 8.8 L 1.0 8.0 M 3.5 9.2 L 1.0 10.0"
      fill="none" stroke="${PALETTE.carapaceShadow}" stroke-width="0.55" stroke-linecap="round"/>

    <!-- Sleek dart spine body -->
    <path d="M 2.8 9 L 8.2 7.5 L 14.2 8.1 L 16.9 9 L 14.2 9.9 L 8.2 10.5 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.68" stroke-linejoin="round"/>
    <line x1="5.0" y1="9" x2="15.5" y2="9" stroke="${PALETTE.carapaceHighlight}" stroke-width="0.55"/>

    <!-- Glowing eyes on dart head -->
    <circle cx="13.6" cy="8.35" r="0.58" fill="${PALETTE.bioGlow}"/>
    <circle cx="13.6" cy="9.65" r="0.58" fill="${PALETTE.bioGlow}"/>
    <circle cx="13.7" cy="8.35" r="0.26" fill="${PALETTE.bioCore}"/>
    <circle cx="13.7" cy="9.65" r="0.26" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: `murmur_${frame}`,
    worldW: 18,
    worldH: 18,
    svg: svgDoc(18, 18, hiveDefs(), body),
  };
}

function genDelver(frame: number): SpriteSpec {
  const phase = (frame * Math.PI) / 2;
  const grinderRot = frame * 22.5; // rotates cleanly across 4 frames (8 teeth = 45° symmetry -> 22.5° half-step spin!)

  // 6 sinuous undulating worm segments from tail (0) to neck (5)
  const segCount = 6;
  const segments: string[] = [];
  for (let i = 0; i < segCount; i++) {
    const t = i / (segCount - 1); // 0 = tail, 1 = neck
    const cx = 2.6 + t * 11.4;
    const amp = 1.65 * (1 - t * 0.45);
    const cy = 11 + Math.sin(phase - i * 0.95) * amp;
    const rx = 1.45 + t * 1.15;
    const ry = 1.7 + t * 1.75;

    // Digging bristles + dark teal flesh ring + curved pearl-bone dorsal plate
    segments.push(`
      <g>
        <line x1="${f(cx)}" y1="${f(cy - ry - 0.8)}" x2="${f(cx - 0.8)}" y2="${f(cy - ry - 1.5)}"
          stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linecap="round"/>
        <line x1="${f(cx)}" y1="${f(cy + ry + 0.8)}" x2="${f(cx - 0.8)}" y2="${f(cy + ry + 1.5)}"
          stroke="${PALETTE.hiveInk}" stroke-width="0.7" stroke-linecap="round"/>
        <ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(rx)}" ry="${f(ry)}"
          fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.7"/>
        <path d="M ${f(cx - rx * 0.45)} ${f(cy - ry * 0.82)} C ${f(cx + rx * 0.55)} ${f(cy - ry * 0.88)}, ${f(cx + rx * 0.85)} ${f(cy - ry * 0.2)}, ${f(cx + rx * 0.85)} ${f(cy)} C ${f(cx + rx * 0.85)} ${f(cy + ry * 0.2)}, ${f(cx + rx * 0.55)} ${f(cy + ry * 0.88)}, ${f(cx - rx * 0.45)} ${f(cy + ry * 0.82)} C ${f(cx + rx * 0.1)} ${f(cy + ry * 0.35)}, ${f(cx + rx * 0.1)} ${f(cy - ry * 0.35)}, ${f(cx - rx * 0.45)} ${f(cy - ry * 0.82)} Z"
          fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.5"/>
        <circle cx="${f(cx + rx * 0.3)}" cy="${f(cy)}" r="0.45" fill="${PALETTE.bioGlow}" fill-opacity="0.85"/>
      </g>
    `);
  }

  // Rotating radial bone grinder crown at front head (cx=16.5, cy=11)
  const headX = 16.4;
  const headY = 11 + Math.sin(phase - 5.4) * 0.45;
  const teeth: string[] = [];
  const toothCount = 8;
  for (let i = 0; i < toothCount; i++) {
    const aDeg = grinderRot + (i * 360) / toothCount;
    const a = (aDeg * Math.PI) / 180;
    const aL = ((aDeg - 17) * Math.PI) / 180;
    const aR = ((aDeg + 17) * Math.PI) / 180;
    const rIn = 2.0;
    const rOut = 4.45;
    const x0 = headX + Math.cos(aL) * rIn;
    const y0 = headY + Math.sin(aL) * rIn;
    const xTip = headX + Math.cos(a + 0.18) * rOut;
    const yTip = headY + Math.sin(a + 0.18) * rOut;
    const x1 = headX + Math.cos(aR) * rIn;
    const y1 = headY + Math.sin(aR) * rIn;
    teeth.push(
      `<polygon points="${f(x0)},${f(y0)} ${f(xTip)},${f(yTip)} ${f(x1)},${f(y1)}" fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.55" stroke-linejoin="round"/>`,
    );
  }

  const body = `
    <!-- Undulating armored worm body -->
    ${segments.join('')}

    <!-- Rotating radial bone grinder ring -->
    <circle cx="${f(headX)}" cy="${f(headY)}" r="3.4"
      fill="url(#fleshGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.85"/>
    ${teeth.join('')}
    <!-- Glowing subterranean gullet center -->
    <circle cx="${f(headX)}" cy="${f(headY)}" r="2.1"
      fill="url(#pitCavity)" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>
    <circle cx="${f(headX + 0.25)}" cy="${f(headY)}" r="0.85" fill="${PALETTE.bioCore}"/>
  `;

  return {
    name: `delver_${frame}`,
    worldW: 22,
    worldH: 22,
    svg: svgDoc(22, 22, hiveDefs(), body),
  };
}

function genDelverBurrow(frame: number): SpriteSpec {
  const pulse = Math.sin((frame * Math.PI) / 2);
  const shift = (frame % 4) * 0.85;
  const spineBoost = [0, 0.6, 1.15, 0.5][frame] ?? 0;

  const body = `
    <!-- Jagged directional V-chevron plowed earth wake (+X) -->
    <polygon points="1.4,4.4 9.8,4.0 16.4,6.4 ${f(20.6 + pulse * 0.4)},11 16.4,15.6 9.8,18.0 1.4,17.6 5.6,14.2 3.2,11 5.6,7.8"
      fill="url(#soilGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.95" stroke-linejoin="round"/>

    <!-- Forward churning earth pressure wave -->
    <path d="M ${f(11.4 + pulse * 0.6)} 5.6 L 16.2 7.4 L ${f(19.6 + pulse * 0.4)} 11 L 16.2 14.6 L ${f(11.4 + pulse * 0.6)} 16.4"
      fill="none" stroke="${PALETTE.soilLight}" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>

    <!-- Scattered flying dirt clods breaking the outer wake silhouette -->
    <polygon points="${f(6.6 - shift * 0.5)},3.0 ${f(8.8 - shift * 0.5)},1.6 ${f(9.6 - shift * 0.5)},3.8"
      fill="${PALETTE.soilMid}" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>
    <polygon points="${f(6.8 - shift * 0.4)},19.0 ${f(9.2 - shift * 0.4)},18.0 ${f(8.6 - shift * 0.4)},20.4"
      fill="${PALETTE.soilMid}" stroke="${PALETTE.hiveInk}" stroke-width="0.55"/>
    <polygon points="${f(13.2 - shift * 0.3)},3.8 ${f(15.2 - shift * 0.3)},2.6 ${f(15.8 - shift * 0.3)},4.8"
      fill="${PALETTE.soilLight}" stroke="${PALETTE.hiveInk}" stroke-width="0.5"/>
    <polygon points="${f(13.2 - shift * 0.3)},18.2 ${f(15.4 - shift * 0.3)},17.2 ${f(15.0 - shift * 0.3)},19.6"
      fill="${PALETTE.soilDark}" stroke="${PALETTE.hiveInk}" stroke-width="0.5"/>

    <!-- Cracked dark trench & glowing magenta fissure -->
    <path d="M 4.4 11 L 8.2 9.8 L 12.2 11.7 L 16.2 10.0 L 18.8 11 L 16.2 12.2 L 12.0 12.6 L 8.0 11.8 Z"
      fill="${PALETTE.hiveInk}"/>
    <path d="M 5.4 11 L 8.6 10.5 L 12.2 11.4 L 17.4 11"
      fill="none" stroke="${PALETTE.bioGlow}" stroke-width="1.3" stroke-linecap="round"/>

    <!-- Bold protruding bone & magenta dorsal spine fins piercing the churned wake -->
    <polygon points="${f(5.6 + shift * 0.25)},11 ${f(7.2 + shift * 0.25)},${f(7.6 - spineBoost * 0.6)} ${f(8.6 + shift * 0.25)},11"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.6"/>
    <polygon points="${f(9.6 + shift * 0.25)},11 ${f(11.6 + shift * 0.25)},${f(6.4 - spineBoost)} ${f(13.2 + shift * 0.25)},11"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>
    <polygon points="${f(13.8 + shift * 0.25)},11 ${f(15.8 + shift * 0.25)},${f(7.2 - spineBoost * 0.8)} ${f(17.2 + shift * 0.25)},11"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="0.65"/>

    <!-- Glowing magenta bio-tips gleaming on cresting spines -->
    <circle cx="${f(7.2 + shift * 0.25)}" cy="${f(8.2 - spineBoost * 0.5)}" r="0.65" fill="${PALETTE.bioGlow}"/>
    <circle cx="${f(11.6 + shift * 0.25)}" cy="${f(7.2 - spineBoost * 0.85)}" r="0.95" fill="${PALETTE.bioGlow}"/>
    <circle cx="${f(11.6 + shift * 0.25)}" cy="${f(7.1 - spineBoost * 0.85)}" r="0.42" fill="${PALETTE.bioCore}"/>
    <circle cx="${f(15.8 + shift * 0.25)}" cy="${f(7.9 - spineBoost * 0.65)}" r="0.8" fill="${PALETTE.bioGlow}"/>
  `;

  return {
    name: `delver_burrow_${frame}`,
    worldW: 22,
    worldH: 22,
    svg: svgDoc(22, 22, hiveDefs(), body),
  };
}

function genCantor(frame: number): SpriteSpec {
  // Majestic smooth breathing/resonance cycle across 4 frames
  const breath = [0.92, 1.0, 1.13, 1.02][frame] ?? 1.0;
  const chimeSway = Math.sin((frame * Math.PI) / 2) * 0.9;
  const sacOpacity = [0.85, 0.92, 1.0, 0.92][frame] ?? 0.9;

  // Curved acoustic rib-chimes flaring symmetrically around the stalk
  const ribPairs = [-1, 1]
    .map((dir) => {
      const yBase = 28;
      return `
        <path d="M 22 ${f(yBase + dir * 4)} C 17 ${f(yBase + dir * 13)}, 24 ${f(yBase + dir * 22)}, ${f(34 + chimeSway * 0.4)} ${f(yBase + dir * 21.5)} C 28 ${f(yBase + dir * 18.5)}, 25 ${f(yBase + dir * 11)}, 27 ${f(yBase + dir * 5)} Z"
          fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.1" stroke-linejoin="round"/>
        <path d="M 28 ${f(yBase + dir * 5)} C 31 ${f(yBase + dir * 13)}, 38 ${f(yBase + dir * 19.5)}, ${f(46 + chimeSway * 0.6)} ${f(yBase + dir * 16.5)} C 40 ${f(yBase + dir * 14.5)}, 35 ${f(yBase + dir * 9)}, 34 ${f(yBase + dir * 4.5)} Z"
          fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.05" stroke-linejoin="round"/>
        <path d="M 15 ${f(yBase + dir * 3)} C 10 ${f(yBase + dir * 11)}, 13 ${f(yBase + dir * 17)}, ${f(19 - chimeSway * 0.4)} ${f(yBase + dir * 18)} C 16 ${f(yBase + dir * 13)}, 16 ${f(yBase + dir * 7)}, 19 ${f(yBase + dir * 3.5)} Z"
          fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.0" stroke-linejoin="round"/>
      `;
    })
    .join('');

  // Translucent inflating magenta resonance sacs cradled between the ribs
  const mainSacR = 8.4 * breath;
  const sideSacRx = 6.2 * breath;
  const sideSacRy = 4.6 * breath;

  const body = `
    <!-- Grounded stalked base & radiating dark-teal anchor tendrils -->
    <g stroke="${PALETTE.hiveInk}" stroke-width="1.2" stroke-linejoin="round">
      <path d="M 6 28 C 9 20, 17 15, 27 14 C 38 13, 47 19, 49 28 C 47 37, 38 43, 27 42 C 17 41, 9 36, 6 28 Z"
        fill="url(#fleshGrad)"/>
      <!-- Trailing resonance mantle fronds -->
      <path d="M 12 22 C 6 19, 3 23, 5 28 C 3 33, 6 37, 12 34 Z" fill="${PALETTE.hiveFleshDark}"/>
    </g>

    <!-- Pulsing bioluminescent floor veins on base skirt -->
    <g fill="none" stroke="${PALETTE.bioGlow}" stroke-width="1.0" stroke-opacity="0.72" stroke-linecap="round">
      <path d="M 10 28 L 22 28"/>
      <path d="M 14 21 Q 22 23 28 28"/>
      <path d="M 14 35 Q 22 33 28 28"/>
      <path d="M 30 17 Q 36 22 44 25"/>
      <path d="M 30 39 Q 36 34 44 31"/>
    </g>

    <!-- Curved pearl-bone rib-chimes -->
    ${ribPairs}

    <!-- Iridescent oil-slick sheen on upper rib-chimes -->
    <path d="M 22 21 C 21 15, 25 9, 33 8 C 28 11, 26 16, 26 22 Z" fill="url(#carapaceSheen)"/>
    <path d="M 30 22 C 33 16, 38 12, 44 12.5 C 39 15, 36 18, 34 22 Z" fill="url(#carapaceSheen)"/>

    <!-- Inflating flanking magenta resonance sacs -->
    <ellipse cx="26" cy="${f(16.2 - (breath - 1) * 4)}" rx="${f(sideSacRx)}" ry="${f(sideSacRy)}"
      transform="rotate(-16 26 ${f(16.2 - (breath - 1) * 4)})"
      fill="url(#bioGrad)" fill-opacity="${f(sacOpacity)}" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>
    <ellipse cx="26" cy="${f(39.8 + (breath - 1) * 4)}" rx="${f(sideSacRx)}" ry="${f(sideSacRy)}"
      transform="rotate(16 26 ${f(39.8 + (breath - 1) * 4)})"
      fill="url(#bioGrad)" fill-opacity="${f(sacOpacity)}" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>
    <!-- Rear harmonic lung sac -->
    <ellipse cx="16.5" cy="28" rx="${f(4.8 * breath)}" ry="${f(6.6 * breath)}"
      fill="url(#bioGrad)" fill-opacity="${f(sacOpacity * 0.92)}" stroke="${PALETTE.hiveInk}" stroke-width="0.95"/>

    <!-- Central towering resonance crown bladder -->
    <circle cx="29" cy="28" r="${f(mainSacR)}"
      fill="url(#bioGrad)" fill-opacity="${f(sacOpacity)}" stroke="${PALETTE.hiveInk}" stroke-width="1.1"/>
    <!-- Delicate inner organic web-veins across central sac -->
    <g fill="none" stroke="${PALETTE.bioCore}" stroke-width="0.7" stroke-opacity="0.75">
      <circle cx="29" cy="28" r="${f(mainSacR * 0.58)}"/>
      <path d="M ${f(29 - mainSacR * 0.75)} 28 Q 29 25 ${f(29 + mainSacR * 0.75)} 28"/>
      <path d="M 29 ${f(28 - mainSacR * 0.75)} Q 32 28 29 ${f(28 + mainSacR * 0.75)}"/>
    </g>
    <!-- Blazing harmonic core -->
    <circle cx="28.2" cy="27.2" r="${f(3.3 * breath)}" fill="${PALETTE.bioCore}" fill-opacity="0.9"/>

    <!-- Tall arched pearl-bone crest prow sweeping forward (+X) -->
    <path d="M 19 28 C 23 22.5, 32 20.5, 43.5 22.5 C 48.5 23.6, 52.2 26.0, 53.0 28 C 52.2 30.0, 48.5 32.4, 43.5 33.5 C 32 35.5, 23 33.5, 19 28 Z"
      fill="none"/>
    <path d="M 33.5 22.5 C 40.5 21.6, 48.8 24.4, 52.6 28 C 48.8 31.6, 40.5 34.4, 33.5 33.5 C 37.5 30.8, 37.5 25.2, 33.5 22.5 Z"
      fill="url(#carapaceGrad)" stroke="${PALETTE.hiveInk}" stroke-width="1.15" stroke-linejoin="round"/>
    <!-- Crest ridge & sheen -->
    <path d="M 35.8 24.1 C 41.2 23.6, 46.8 25.3, 50.8 27.6"
      fill="none" stroke="${PALETTE.carapaceHighlight}" stroke-width="1.2" stroke-linecap="round"/>
    <path d="M 35.8 31.9 C 41.2 32.4, 46.8 30.7, 50.8 28.4"
      fill="none" stroke="${PALETTE.sheenViolet}" stroke-width="0.9" stroke-opacity="0.7" stroke-linecap="round"/>

    <!-- Twin resonant choir eyes on the prow crest -->
    <circle cx="44.2" cy="25.8" r="1.45" fill="${PALETTE.bioGlow}"/>
    <circle cx="44.4" cy="25.6" r="0.65" fill="${PALETTE.bioCore}"/>
    <circle cx="44.2" cy="30.2" r="1.45" fill="${PALETTE.bioGlow}"/>
    <circle cx="44.4" cy="30.4" r="0.65" fill="${PALETTE.bioCore}"/>
    <!-- Acoustic shimmer nodes along chime tips -->
    <circle cx="${f(34 + chimeSway * 0.4)}" cy="6.8" r="${f(1.0 * breath)}" fill="${PALETTE.bioCore}"/>
    <circle cx="${f(34 + chimeSway * 0.4)}" cy="49.2" r="${f(1.0 * breath)}" fill="${PALETTE.bioCore}"/>
    <circle cx="${f(45.5 + chimeSway * 0.6)}" cy="11.8" r="${f(0.95 * breath)}" fill="${PALETTE.bioGlow}"/>
    <circle cx="${f(45.5 + chimeSway * 0.6)}" cy="44.2" r="${f(0.95 * breath)}" fill="${PALETTE.bioGlow}"/>
  `;

  return {
    name: `cantor_${frame}`,
    worldW: 56,
    worldH: 56,
    svg: svgDoc(56, 56, hiveDefs(), body),
  };
}

export function generateHiveUnitSprites(): SpriteSpec[] {
  const sprites: SpriteSpec[] = [];
  for (let i = 0; i < 4; i++) sprites.push(genSkitterling(i));
  for (let i = 0; i < 4; i++) sprites.push(genScythejaw(i));
  for (let i = 0; i < 4; i++) sprites.push(genRetcher(i));
  for (let i = 0; i < 4; i++) sprites.push(genBulwark(i));
  for (let i = 0; i < 4; i++) sprites.push(genMurmur(i));
  for (let i = 0; i < 4; i++) sprites.push(genDelver(i));
  for (let i = 0; i < 4; i++) sprites.push(genDelverBurrow(i));
  for (let i = 0; i < 4; i++) sprites.push(genCantor(i));
  return sprites;
}
