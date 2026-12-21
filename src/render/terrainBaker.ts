import { MAP_H, MAP_W, TerrainId } from '../sim/constants';
import type { PlanetId } from '../sim/types';

export const TERRAIN_PX_PER_TILE = 8;
export const TERRAIN_TEX_W = MAP_W * TERRAIN_PX_PER_TILE; // 2048
export const TERRAIN_TEX_H = MAP_H * TERRAIN_PX_PER_TILE; // 1280

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function hash2i(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2i(xi, yi, seed);
  const b = hash2i(xi + 1, yi, seed);
  const c = hash2i(xi, yi + 1, seed);
  const d = hash2i(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm2(x: number, y: number, seed: number): number {
  return (
    valueNoise(x, y, seed) * 0.65 +
    valueNoise(x * 2.13 + 11.7, y * 2.13 + 5.3, seed + 19) * 0.35
  );
}

function isWaterLike(t: number): boolean {
  return t === TerrainId.Water || t === TerrainId.KrillLake || t === TerrainId.Oasis;
}

function isSolidWallTerrain(t: number): boolean {
  return t === TerrainId.Rock;
}

function isBlendablePair(a: number, b: number): boolean {
  if (a === b) return true;
  if (a === TerrainId.Bridge || b === TerrainId.Bridge) return false;
  if (isWaterLike(a) || isWaterLike(b)) return false;
  if (isSolidWallTerrain(a) || isSolidWallTerrain(b)) return false;
  return true;
}

/**
 * Sample base RGB color (0..255) for a given terrain tile at baked pixel coordinates (px, py).
 * Writes into out[0..2] to keep zero per-pixel heap allocations.
 */
function sampleTerrainColor(
  planetId: PlanetId,
  t: number,
  px: number,
  py: number,
  floraRatio: number,
  nLow: number,
  nHigh: number,
  seed: number,
  out: Float32Array
): void {
  let r = 120;
  let g = 140;
  let b = 90;

  switch (t) {
    case TerrainId.Meadow: {
      // Oriel lush meadow #7FA34B with gentle grass variation & clover richness
      const lush = 0.88 + floraRatio * 0.18;
      const v = (nLow - 0.5) * 20 + (nHigh - 0.5) * 14;
      r = (127 + v * 0.9) * lush;
      g = (163 + v * 1.1) * lush;
      b = (75 + v * 0.55) * lush;
      // Subtle wildflower / dandelion speckles
      if (nHigh > 0.87 && nLow > 0.52) {
        r += 34;
        g += 28;
        b += 6;
      }
      break;
    }

    case TerrainId.Field: {
      // Golden barley #E3C565 with plowed directional row stripes varying by plot
      const plotAngle = hash2i(px >> 6, py >> 6, seed + 77) > 0.5 ? 0.14 : -0.18;
      const stripeCoord = py * Math.cos(plotAngle) + px * Math.sin(plotAngle);
      const stripe = Math.sin(stripeCoord * 1.65) * 0.5 + 0.5;
      const grain = (nHigh - 0.5) * 16 + (nLow - 0.5) * 14;
      r = 216 + stripe * 22 + grain;
      g = 184 + stripe * 24 + grain * 0.9;
      b = 88 + stripe * 22 + grain * 0.5;
      break;
    }

    case TerrainId.Orchard: {
      // Rich orchard grass & turned earth floor beneath tree canopies
      const v = (nLow - 0.5) * 18 + (nHigh - 0.5) * 12;
      r = 104 + v;
      g = 142 + v * 1.05;
      b = 62 + v * 0.6;
      break;
    }

    case TerrainId.Forest: {
      // Deep woodland floor under canopy pass
      const v = (nLow - 0.5) * 16 + (nHigh - 0.5) * 10;
      r = 69 + v * 0.8;
      g = 99 + v;
      b = 45 + v * 0.6;
      break;
    }

    case TerrainId.Water: {
      // Oriel river #3E7CB1 with current bands & specular shimmer
      const flow = Math.sin(px * 0.08 + py * 0.12 + nLow * 5.0) * 0.5 + 0.5;
      const v = (nLow - 0.5) * 16 + (flow - 0.5) * 12;
      r = 56 + v * 0.7;
      g = 120 + v * 0.9;
      b = 176 + v * 1.0;
      break;
    }

    case TerrainId.Soil: {
      // Rich soil #6B4F2A with clod grain
      const v = (nLow - 0.5) * 18 + (nHigh - 0.5) * 18;
      r = 107 + v;
      g = 79 + v * 0.82;
      b = 42 + v * 0.58;
      break;
    }

    case TerrainId.Snow: {
      // Rimeholt crisp snow #EEF3F7 with wind-sculpted sastrugi drifts
      const drift = Math.sin(px * 0.055 - py * 0.035 + nLow * 3.8) * 0.5 + 0.5;
      const shade = (drift - 0.5) * 20 + (nHigh - 0.5) * 8;
      r = 232 + shade * 0.95;
      g = 239 + shade * 0.88;
      b = 245 + shade * 0.65;
      break;
    }

    case TerrainId.Ice: {
      // Rimeholt glazed blue ice #A8D4E6 with crystalline refraction bands
      const sheen = Math.sin(px * 0.07 + py * 0.09 + nLow * 4.5) * 0.5 + 0.5;
      const v = (nHigh - 0.5) * 14 + (sheen - 0.5) * 20;
      r = 164 + v * 0.9;
      g = 211 + v * 0.85;
      b = 230 + v * 0.6;
      break;
    }

    case TerrainId.Rock: {
      if (planetId === 'vitrine') {
        // Vitrine amethyst-slate crystal outcrop base (#8A6FA8 -> #B49CC8)
        const strata = Math.sin((px * 0.11 + py * 0.16) + nLow * 3.0) * 12;
        const v = (nHigh - 0.5) * 18 + strata;
        r = 136 + v;
        g = 114 + v * 0.9;
        b = 162 + v * 1.05;
      } else {
        // Rimeholt dark slate rock #5A6470 with fractured striations
        const strata = Math.sin(px * 0.14 - py * 0.11 + nLow * 4.0) * 10;
        const v = (nHigh - 0.5) * 18 + strata;
        r = 90 + v;
        g = 100 + v;
        b = 112 + v * 1.08;
      }
      break;
    }

    case TerrainId.Taiga: {
      // Snow-dusted pine taiga ground beneath dark conifer clusters
      const v = (nLow - 0.5) * 16 + (nHigh - 0.5) * 10;
      r = 196 + v;
      g = 210 + v;
      b = 218 + v;
      break;
    }

    case TerrainId.KrillLake: {
      // Deep frozen-rim abyssal krill lake with subtle warm bio-rich krill shimmer
      const swirl = Math.sin(px * 0.09 - py * 0.07 + nLow * 5.2) * 0.5 + 0.5;
      const krill = swirl > 0.72 ? (swirl - 0.72) * 2.5 : 0;
      r = 34 + nLow * 26 + krill * 115;
      g = 86 + nLow * 36 + krill * 34;
      b = 122 + nLow * 42 + krill * 24;
      break;
    }

    case TerrainId.Glass: {
      // Vitrine fused glass flats (#EAD9A8 -> #D9CCB8) with subtle crystal glints
      const facet = Math.sin(px * 0.12 + py * 0.08 + Math.floor(nLow * 5) * 1.3);
      const glint = facet > 0.82 ? 26 : 0;
      const v = (nLow - 0.5) * 18 + (nHigh - 0.5) * 12;
      r = 224 + v + glint;
      g = 212 + v * 0.92 + glint * 0.9;
      b = 192 + v * 0.8 + glint * 1.15;
      break;
    }

    case TerrainId.Dune: {
      // Vitrine pale-gold glass dunes #EAD9A8 with sunlit #FFF4D1 crests & #8A6FA8 lavender shadows
      const ridge = Math.sin(px * 0.065 + py * 0.048 + nLow * 4.2);
      if (ridge >= 0) {
        // Sunlit top-left crest toward #FFF4D1 (255, 244, 209)
        const tCrest = ridge * ridge;
        r = 234 + (255 - 234) * tCrest + (nHigh - 0.5) * 8;
        g = 217 + (244 - 217) * tCrest + (nHigh - 0.5) * 8;
        b = 168 + (209 - 168) * tCrest + (nHigh - 0.5) * 8;
      } else {
        // Violet-tinted shadow trough toward #8A6FA8 (138, 111, 168)
        const tShadow = Math.min(1, -ridge * 0.62);
        r = 234 + (138 - 234) * tShadow + (nHigh - 0.5) * 8;
        g = 217 + (111 - 217) * tShadow + (nHigh - 0.5) * 8;
        b = 168 + (168 - 168) * tShadow + (nHigh - 0.5) * 8;
      }
      break;
    }

    case TerrainId.ChimeCoral: {
      // Vitrine pale luminous glass bed beneath crystal chime-coral clusters
      const v = (nLow - 0.5) * 16 + (nHigh - 0.5) * 12;
      r = 226 + v;
      g = 208 + v * 0.9;
      b = 206 + v * 1.1;
      break;
    }

    case TerrainId.Oasis: {
      // Vivid turquoise oasis water
      const ripple = Math.sin(px * 0.14 + py * 0.1 + nLow * 4.0) * 0.5 + 0.5;
      r = 46 + ripple * 28;
      g = 168 + ripple * 36;
      b = 172 + ripple * 32;
      break;
    }

    case TerrainId.Bridge: {
      if (planetId === 'rimeholt') {
        r = 108 + (nHigh - 0.5) * 14;
        g = 118 + (nHigh - 0.5) * 14;
        b = 128 + (nHigh - 0.5) * 14;
      } else if (planetId === 'vitrine') {
        r = 198 + (nHigh - 0.5) * 14;
        g = 184 + (nHigh - 0.5) * 14;
        b = 164 + (nHigh - 0.5) * 14;
      } else {
        r = 144 + (nHigh - 0.5) * 16;
        g = 124 + (nHigh - 0.5) * 14;
        b = 96 + (nHigh - 0.5) * 12;
      }
      break;
    }

    default:
      break;
  }

  out[0] = r;
  out[1] = g;
  out[2] = b;
}

export function bakeTerrainCanvas(
  planetId: PlanetId,
  terrain: Uint8Array,
  floraMax: Float32Array,
  seed: number
): HTMLCanvasElement {
  const biomePlanet: PlanetId = planetId === 'tutorial' ? 'oriel' : planetId;
  const canvas = document.createElement('canvas');
  canvas.width = TERRAIN_TEX_W;
  canvas.height = TERRAIN_TEX_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const img = ctx.createImageData(TERRAIN_TEX_W, TERRAIN_TEX_H);
  const data = img.data;
  const colA = new Float32Array(3);
  const colB = new Float32Array(3);

  // Pass 1: Synthesize crisp multi-scale pixel terrain with soft organic ground transitions & 3/4 cliff/shoreline bevels
  for (let py = 0; py < TERRAIN_TEX_H; py++) {
    const ty = py >> 3;
    const fy = (py & 7) / 8;
    const rowOff = ty * MAP_W;

    for (let px = 0; px < TERRAIN_TEX_W; px++) {
      const tx = px >> 3;
      const fx = (px & 7) / 8;
      const tileIdx = rowOff + tx;
      const t = terrain[tileIdx];

      const nLow = fbm2(px * 0.035, py * 0.035, seed);
      const nHigh = valueNoise(px * 0.24, py * 0.24, seed + 131);

      const fMax = floraMax[tileIdx];
      const floraRatio = fMax > 0 ? Math.min(1, fMax / 60) : 0;

      sampleTerrainColor(biomePlanet, t, px, py, floraRatio, nLow, nHigh, seed, colA);
      let r = colA[0];
      let g = colA[1];
      let b = colA[2];

      // Organic neighbor edge blending for non-water/non-cliff terrain transitions
      const jitterX = (nLow - 0.5) * 0.35;
      const jitterY = (nHigh - 0.5) * 0.35;
      const nx = fx + jitterX < 0.28 ? tx - 1 : fx + jitterX > 0.72 ? tx + 1 : tx;
      const ny = fy + jitterY < 0.28 ? ty - 1 : fy + jitterY > 0.72 ? ty + 1 : ty;
      if (nx >= 0 && nx < MAP_W && ny >= 0 && ny < MAP_H && (nx !== tx || ny !== ty)) {
        const nt = terrain[ny * MAP_W + nx];
        if (nt !== t && isBlendablePair(t, nt)) {
          const dx = nx < tx ? 1 - fx / 0.35 : nx > tx ? (fx - 0.65) / 0.35 : 0;
          const dy = ny < ty ? 1 - fy / 0.35 : ny > ty ? (fy - 0.65) / 0.35 : 0;
          const blend = Math.max(0, Math.min(0.48, Math.max(dx, dy) * 0.5));
          if (blend > 0.01) {
            const nfMax = floraMax[ny * MAP_W + nx];
            sampleTerrainColor(
              biomePlanet,
              nt,
              px,
              py,
              nfMax > 0 ? Math.min(1, nfMax / 60) : 0,
              nLow,
              nHigh,
              seed,
              colB
            );
            r += (colB[0] - r) * blend;
            g += (colB[1] - g) * blend;
            b += (colB[2] - b) * blend;
          }
        }
      }

      // 3/4 top-left directional bevel shading for Rock / crystal cliffs
      if (t === TerrainId.Rock) {
        const upEmpty = ty > 0 && terrain[(ty - 1) * MAP_W + tx] !== TerrainId.Rock;
        const leftEmpty = tx > 0 && terrain[rowOff + tx - 1] !== TerrainId.Rock;
        const downEmpty = ty < MAP_H - 1 && terrain[(ty + 1) * MAP_W + tx] !== TerrainId.Rock;
        const rightEmpty = tx < MAP_W - 1 && terrain[rowOff + tx + 1] !== TerrainId.Rock;

        if ((upEmpty && fy < 0.42) || (leftEmpty && fx < 0.42)) {
          // Top-left crisp rim highlight
          const hi = biomePlanet === 'vitrine' ? 58 : 44;
          r += hi;
          g += hi;
          b += hi * 1.08;
        } else if ((downEmpty && fy > 0.58) || (rightEmpty && fx > 0.58)) {
          // Bottom-right cliff shadow
          r *= 0.62;
          g *= 0.62;
          b *= 0.68;
        }
      } else if (!isWaterLike(t) && t !== TerrainId.Bridge) {
        // Cast ground shadow onto tiles directly south-east of Rock outcrops
        const rockUp = ty > 0 && terrain[(ty - 1) * MAP_W + tx] === TerrainId.Rock;
        const rockLeft = tx > 0 && terrain[rowOff + tx - 1] === TerrainId.Rock;
        const rockUpLeft =
          tx > 0 && ty > 0 && terrain[(ty - 1) * MAP_W + tx - 1] === TerrainId.Rock;
        if ((rockUp && fy < 0.55) || (rockLeft && fx < 0.55) || (rockUpLeft && fx < 0.45 && fy < 0.45)) {
          const shadow = 0.68;
          r *= shadow;
          g *= shadow;
          b *= biomePlanet === 'vitrine' ? 0.82 : shadow * 1.04;
        }
      }

      // Shoreline shallow glow & bank rim on Water / KrillLake / Oasis
      if (isWaterLike(t)) {
        const landUp = ty > 0 && !isWaterLike(terrain[(ty - 1) * MAP_W + tx]);
        const landDown = ty < MAP_H - 1 && !isWaterLike(terrain[(ty + 1) * MAP_W + tx]);
        const landLeft = tx > 0 && !isWaterLike(terrain[rowOff + tx - 1]);
        const landRight = tx < MAP_W - 1 && !isWaterLike(terrain[rowOff + tx + 1]);
        const nearBank =
          (landUp && fy < 0.45) ||
          (landDown && fy > 0.55) ||
          (landLeft && fx < 0.45) ||
          (landRight && fx > 0.55);
        if (nearBank) {
          if (t === TerrainId.KrillLake) {
            // Frozen translucent ice rim around krill lakes
            r += 54;
            g += 62;
            b += 54;
          } else if (t === TerrainId.Oasis) {
            // Bright turquoise shallow rim
            r += 48;
            g += 46;
            b += 38;
          } else {
            // Oriel sandy-foam shallow river edge
            r += 28;
            g += 30;
            b += 20;
          }
          // Subtle bank shadow from top-left land overhang
          if ((landUp && fy < 0.25) || (landLeft && fx < 0.25)) {
            r *= 0.72;
            g *= 0.74;
            b *= 0.78;
          }
        }
      }

      const outIdx = (py * TERRAIN_TEX_W + px) << 2;
      data[outIdx] = clampByte(r);
      data[outIdx + 1] = clampByte(g);
      data[outIdx + 2] = clampByte(b);
      data[outIdx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Pass 2: Handcrafted 3/4-shaded environmental details (trees, pines, ice cracks, crystal spires, chime-coral, ripples, bridges)
  drawEnvironmentalDetails(ctx, biomePlanet, terrain, seed);

  return canvas;
}

function drawEnvironmentalDetails(
  ctx: CanvasRenderingContext2D,
  planetId: PlanetId,
  terrain: Uint8Array,
  seed: number
): void {
  const S = TERRAIN_PX_PER_TILE; // 8 px per tile

  for (let ty = 0; ty < MAP_H; ty++) {
    const rowOff = ty * MAP_W;
    const cyBase = ty * S;

    for (let tx = 0; tx < MAP_W; tx++) {
      const t = terrain[rowOff + tx];
      const cxBase = tx * S;
      const h0 = hash2i(tx, ty, seed + 401);
      const h1 = hash2i(tx, ty, seed + 809);
      const h2 = hash2i(tx, ty, seed + 1223);

      switch (t) {
        case TerrainId.Orchard: {
          // Neat orchard rows with lush round canopies, top-left sunlit crown & soft offset shadow
          const rx = cxBase + 3.2 + (h0 - 0.5) * 1.4;
          const ry = cyBase + 3.4 + (h1 - 0.5) * 1.4;
          const rad = 2.7 + h2 * 1.0;

          // Cast shadow (bottom-right)
          ctx.fillStyle = 'rgba(30, 48, 20, 0.42)';
          ctx.beginPath();
          ctx.arc(rx + 1.8, ry + 1.8, rad, 0, Math.PI * 2);
          ctx.fill();

          // Dark underside canopy
          ctx.fillStyle = '#3E6925';
          ctx.beginPath();
          ctx.arc(rx, ry, rad, 0, Math.PI * 2);
          ctx.fill();

          // Mid foliage
          ctx.fillStyle = '#5B8F36';
          ctx.beginPath();
          ctx.arc(rx - 0.4, ry - 0.4, rad * 0.84, 0, Math.PI * 2);
          ctx.fill();

          // Top-left sunlit crown
          ctx.fillStyle = '#88BA50';
          ctx.beginPath();
          ctx.arc(rx - 1.0, ry - 1.0, rad * 0.46, 0, Math.PI * 2);
          ctx.fill();

          // Occasional warm golden orchard fruit/blossom flecks
          if (h0 > 0.45) {
            ctx.fillStyle = '#F2CF6B';
            ctx.fillRect(rx - 0.7, ry + 0.3, 1, 1);
            ctx.fillRect(rx + 0.8, ry - 0.6, 1, 1);
          }
          break;
        }

        case TerrainId.Forest: {
          // Overlapping dense woodland canopies
          const count = h0 > 0.4 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const ox = i === 0 ? 2.5 + h1 * 3.0 : 5.2 - h2 * 2.6;
            const oy = i === 0 ? 2.5 + h2 * 3.0 : 5.4 - h1 * 2.6;
            const rx = cxBase + ox;
            const ry = cyBase + oy;
            const rad = 2.6 + (i === 0 ? h0 : h1) * 1.5;

            ctx.fillStyle = 'rgba(18, 32, 16, 0.45)';
            ctx.beginPath();
            ctx.arc(rx + 1.6, ry + 1.8, rad, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#2B4D24';
            ctx.beginPath();
            ctx.arc(rx, ry, rad, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#406F32';
            ctx.beginPath();
            ctx.arc(rx - 0.5, ry - 0.5, rad * 0.78, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#5F8F44';
            ctx.beginPath();
            ctx.arc(rx - 1.1, ry - 1.1, rad * 0.42, 0, Math.PI * 2);
            ctx.fill();
          }
          break;
        }

        case TerrainId.Taiga: {
          // Rimeholt black-pine conifers (#1E3A2F) with cast shadows and snow-dusted top-left tips
          const pines = h0 > 0.3 ? 2 : 1;
          for (let i = 0; i < pines; i++) {
            const rx = cxBase + 2.0 + (i === 0 ? h1 : h2) * 4.5;
            const ry = cyBase + 2.0 + (i === 0 ? h2 : h0) * 4.5;
            const rad = 2.5 + (i === 0 ? h0 : h1) * 1.1;

            // Long crisp Arctic cast shadow
            ctx.fillStyle = 'rgba(32, 48, 66, 0.34)';
            ctx.beginPath();
            ctx.ellipse(rx + 2.2, ry + 2.0, rad * 1.1, rad * 0.72, 0.5, 0, Math.PI * 2);
            ctx.fill();

            // Star-layered pine boughs (#1E3A2F)
            ctx.fillStyle = '#152B22';
            ctx.beginPath();
            ctx.arc(rx, ry, rad, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#1E3A2F';
            ctx.beginPath();
            ctx.arc(rx - 0.4, ry - 0.4, rad * 0.82, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#325A49';
            ctx.beginPath();
            ctx.arc(rx - 0.9, ry - 0.9, rad * 0.48, 0, Math.PI * 2);
            ctx.fill();

            // Snow cap fleck on crown
            if (h1 > 0.35) {
              ctx.fillStyle = '#E5EFF6';
              ctx.fillRect(rx - 1.1, ry - 1.1, 1.3, 1.3);
            }
          }
          break;
        }

        case TerrainId.Ice: {
          // Cracked blue ice veins & specular glints
          if (h0 > 0.72) {
            const x0 = cxBase + h1 * S;
            const y0 = cyBase + h2 * S;
            const ang = h0 * Math.PI * 2;
            const len = 6 + h1 * 10;
            const x1 = x0 + Math.cos(ang) * len;
            const y1 = y0 + Math.sin(ang) * len;
            ctx.strokeStyle = 'rgba(72, 126, 154, 0.42)';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(x0, y0);
            ctx.lineTo((x0 + x1) * 0.5 + (h2 - 0.5) * 3, (y0 + y1) * 0.5 + (h1 - 0.5) * 3);
            ctx.lineTo(x1, y1);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(236, 250, 255, 0.55)';
            ctx.beginPath();
            ctx.moveTo(x0 - 0.6, y0 - 0.6);
            ctx.lineTo(x1 - 0.6, y1 - 0.6);
            ctx.stroke();
          }
          break;
        }

        case TerrainId.Water:
        case TerrainId.Oasis: {
          // Specular water ripples
          if (h0 > 0.64) {
            const rx = cxBase + h1 * 5;
            const ry = cyBase + 2 + h2 * 4;
            const len = 3 + h0 * 4;
            ctx.fillStyle =
              t === TerrainId.Oasis ? 'rgba(210, 252, 246, 0.48)' : 'rgba(176, 220, 245, 0.36)';
            ctx.fillRect(rx, ry, len, 1);
          }
          break;
        }

        case TerrainId.KrillLake: {
          // Subtle luminous submerged krill streaks + ice sheen
          if (h0 > 0.68) {
            ctx.fillStyle = 'rgba(212, 114, 136, 0.28)';
            ctx.beginPath();
            ctx.ellipse(
              cxBase + 4,
              cyBase + 4,
              2.2 + h1 * 2.2,
              1.1 + h2 * 0.9,
              h0 * 3.14,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          break;
        }

        case TerrainId.ChimeCoral: {
          // Vitrine singing chime-coral magenta-gold crystalline clusters (#F3E9FF, #E87BB5, #F6D27A)
          const rx = cxBase + 2.5 + h0 * 3.0;
          const ry = cyBase + 2.5 + h1 * 3.0;

          // Amethyst shadow
          ctx.fillStyle = 'rgba(138, 111, 168, 0.45)';
          ctx.beginPath();
          ctx.ellipse(rx + 2.0, ry + 2.2, 3.2, 2.0, 0.4, 0, Math.PI * 2);
          ctx.fill();

          // Three resonant crystal prongs
          const colors = ['#E87BB5', '#F6D27A', '#F3E9FF'];
          for (let p = 0; p < 3; p++) {
            const pa = -2.3 + p * 0.85 + (h2 - 0.5) * 0.4;
            const plen = 3.2 + ((p + (h0 > 0.5 ? 1 : 0)) % 2) * 1.4;
            ctx.strokeStyle = colors[p];
            ctx.lineWidth = 1.4;
            ctx.beginPath();
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx + Math.cos(pa) * plen, ry + Math.sin(pa) * plen);
            ctx.stroke();
          }
          // Bright crystal core
          ctx.fillStyle = '#FFF7FF';
          ctx.fillRect(rx - 0.8, ry - 0.8, 1.6, 1.6);
          break;
        }

        case TerrainId.Rock: {
          // Vitrine crystal spires rising from rock ridges
          if (planetId === 'vitrine' && h0 > 0.62) {
            const rx = cxBase + 2.5 + h1 * 3.0;
            const ry = cyBase + 2.5 + h2 * 3.0;
            const size = 2.6 + h0 * 2.2;

            // Cast violet shadow
            ctx.fillStyle = 'rgba(98, 72, 130, 0.48)';
            ctx.beginPath();
            ctx.moveTo(rx, ry);
            ctx.lineTo(rx + size * 1.6, ry + size * 1.5);
            ctx.lineTo(rx + size * 0.6, ry + size * 1.9);
            ctx.closePath();
            ctx.fill();

            // Lit top-left crystal facet (#F3E9FF)
            ctx.fillStyle = '#F3E9FF';
            ctx.beginPath();
            ctx.moveTo(rx - size * 0.7, ry - size * 0.9);
            ctx.lineTo(rx + size * 0.4, ry - size * 0.2);
            ctx.lineTo(rx - size * 0.2, ry + size * 0.5);
            ctx.closePath();
            ctx.fill();

            // Shaded facet (#B69CD4)
            ctx.fillStyle = '#B69CD4';
            ctx.beginPath();
            ctx.moveTo(rx + size * 0.4, ry - size * 0.2);
            ctx.lineTo(rx + size * 0.9, ry + size * 0.7);
            ctx.lineTo(rx - size * 0.2, ry + size * 0.5);
            ctx.closePath();
            ctx.fill();
          }
          break;
        }

        case TerrainId.Bridge: {
          // Determine bridge orientation from adjacent water tiles
          const waterH =
            (tx > 0 && isWaterLike(terrain[rowOff + tx - 1])) ||
            (tx < MAP_W - 1 && isWaterLike(terrain[rowOff + tx + 1]));
          const waterV =
            (ty > 0 && isWaterLike(terrain[(ty - 1) * MAP_W + tx])) ||
            (ty < MAP_H - 1 && isWaterLike(terrain[(ty + 1) * MAP_W + tx]));

          // Plank / expansion joints
          ctx.fillStyle = 'rgba(24, 20, 16, 0.32)';
          if (waterH && !waterV) {
            ctx.fillRect(cxBase, cyBase + 2, S, 1);
            ctx.fillRect(cxBase, cyBase + 5, S, 1);
            // Side rails
            ctx.fillStyle = 'rgba(255, 248, 232, 0.45)';
            ctx.fillRect(cxBase, cyBase, 1.5, S);
            ctx.fillStyle = 'rgba(30, 26, 22, 0.55)';
            ctx.fillRect(cxBase + S - 1.5, cyBase, 1.5, S);
          } else {
            ctx.fillRect(cxBase + 2, cyBase, 1, S);
            ctx.fillRect(cxBase + 5, cyBase, 1, S);
            // Top-left lit rail & bottom-right shadow rail
            ctx.fillStyle = 'rgba(255, 248, 232, 0.45)';
            ctx.fillRect(cxBase, cyBase, S, 1.5);
            ctx.fillStyle = 'rgba(30, 26, 22, 0.55)';
            ctx.fillRect(cxBase, cyBase + S - 1.5, S, 1.5);
          }
          break;
        }

        default:
          break;
      }
    }
  }
}
