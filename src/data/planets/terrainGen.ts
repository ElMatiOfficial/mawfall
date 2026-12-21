import { MAP_H, MAP_TILES, MAP_W, TerrainId, type TerrainType } from '../../sim/constants';
import type { PlanetDef, PlanetId } from '../../sim/types';
import { DEF_STRUCTURES } from '../defenders';
import { ECONOMY_CONFIG } from '../structures';
import { ORIEL_PLANET } from './oriel';
import { RIMEHOLT_PLANET } from './rimeholt';
import { TUTORIAL_PLANET } from './tutorial';
import { VITRINE_PLANET } from './vitrine';

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = smoothstep(x - ix);
  const fy = smoothstep(y - iy);
  const a = hash2D(ix, iy, seed);
  const b = hash2D(ix + 1, iy, seed);
  const c = hash2D(ix, iy + 1, seed);
  const d = hash2D(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm2D(x: number, y: number, seed: number): number {
  return (
    valueNoise2D(x, y, seed) * 0.55 +
    valueNoise2D(x * 2.03 + 17.1, y * 2.03 - 9.4, seed + 101) * 0.30 +
    valueNoise2D(x * 4.11 - 31.7, y * 4.11 + 23.2, seed + 211) * 0.15
  );
}

function clampTileX(tx: number): number {
  return tx < 0 ? 0 : tx >= MAP_W ? MAP_W - 1 : tx;
}

function clampTileY(ty: number): number {
  return ty < 0 ? 0 : ty >= MAP_H ? MAP_H - 1 : ty;
}

function paintDisc(
  terrain: Uint8Array,
  cx: number,
  cy: number,
  radius: number,
  tile: TerrainType,
  onlyImpassable = false
): void {
  const r2 = radius * radius;
  const minX = clampTileX(Math.floor(cx - radius));
  const maxX = clampTileX(Math.ceil(cx + radius));
  const minY = clampTileY(Math.floor(cy - radius));
  const maxY = clampTileY(Math.ceil(cy + radius));
  for (let y = minY; y <= maxY; y++) {
    const dy = y - cy;
    const row = y * MAP_W;
    for (let x = minX; x <= maxX; x++) {
      const dx = x - cx;
      if (dx * dx + dy * dy <= r2) {
        const idx = row + x;
        if (onlyImpassable) {
          const cur = terrain[idx];
          if (cur !== TerrainId.Water && cur !== TerrainId.Rock) continue;
        }
        terrain[idx] = tile;
      }
    }
  }
}

function paintBridgeSpan(
  terrain: Uint8Array,
  x0: number,
  x1: number,
  cy: number,
  halfHeight: number,
  approachTile: TerrainType
): void {
  const minX = clampTileX(Math.floor(x0));
  const maxX = clampTileX(Math.ceil(x1));
  const minY = clampTileY(Math.floor(cy - halfHeight));
  const maxY = clampTileY(Math.ceil(cy + halfHeight));
  for (let y = minY; y <= maxY; y++) {
    const row = y * MAP_W;
    for (let x = minX; x <= maxX; x++) {
      const idx = row + x;
      if (terrain[idx] === TerrainId.Water) {
        terrain[idx] = TerrainId.Bridge;
      } else if (terrain[idx] === TerrainId.Rock) {
        terrain[idx] = approachTile;
      }
    }
  }
}

function generateOriel(terrain: Uint8Array, seed: number): void {
  for (let y = 0; y < MAP_H; y++) {
    const ny = y / MAP_H;
    const row = y * MAP_W;
    for (let x = 0; x < MAP_W; x++) {
      const nx = x / MAP_W;
      const n1 = fbm2D(nx * 9.0, ny * 6.0, seed + 11);
      const n2 = fbm2D(nx * 18.0 + 4.3, ny * 12.0 - 2.1, seed + 73);

      let t: TerrainType = TerrainId.Meadow;

      // Regional agricultural biomes across Oriel
      if (nx < 0.36 && ny > 0.66) {
        // South Orchards
        t = n1 > 0.36 ? TerrainId.Orchard : n2 > 0.48 ? TerrainId.Field : TerrainId.Meadow;
      } else if (nx < 0.38 && ny < 0.30) {
        // North Hills timber & meadows
        t = n1 > 0.47 ? TerrainId.Forest : n2 > 0.56 ? TerrainId.Field : TerrainId.Meadow;
      } else if (nx > 0.54 && ny < 0.44) {
        // Highbarley golden plains
        t = n1 > 0.38 ? TerrainId.Field : n2 > 0.62 ? TerrainId.Orchard : TerrainId.Meadow;
      } else if (nx > 0.62 && ny > 0.62) {
        // Lowmere lush orchard & field basin
        t = n1 > 0.54 ? TerrainId.Orchard : n1 > 0.36 ? TerrainId.Field : TerrainId.Meadow;
      } else {
        // Central & western golden meadows, barley strips, and copse belts
        if (n1 > 0.66) {
          t = TerrainId.Forest;
        } else if (n1 > 0.44) {
          t = TerrainId.Field;
        } else if (n2 > 0.68) {
          t = TerrainId.Orchard;
        } else {
          t = TerrainId.Meadow;
        }
      }

      // River delta: main trunk north -> fork at ny=0.50 -> west & east delta branches
      const meander = (fbm2D(nx * 4.0, ny * 7.5, seed + 307) - 0.5) * 0.045;
      const mainCenter = 0.425 + Math.sin(ny * Math.PI * 2.1) * 0.018 + meander;
      let inRiver = false;

      if (ny <= 0.50) {
        const halfWidth = 0.011 + 0.003 * ny;
        if (Math.abs(nx - mainCenter) < halfWidth) {
          inRiver = true;
        }
      } else {
        const branchT = (ny - 0.50) / 0.50;
        const westBranch = mainCenter - branchT * 0.045 + Math.sin(branchT * Math.PI * 2.0) * 0.012;
        const eastBranch = mainCenter + branchT * 0.185 + Math.cos(branchT * Math.PI * 1.5) * 0.014;
        const halfWidth = 0.010 + branchT * 0.004;
        if (Math.abs(nx - westBranch) < halfWidth || Math.abs(nx - eastBranch) < halfWidth) {
          inRiver = true;
        }
      }

      terrain[row + x] = inRiver ? TerrainId.Water : t;
    }
  }

  // Stamp wide crossable bridges across all river channels so every LZ & stronghold stays connected
  paintBridgeSpan(terrain, 0.34 * MAP_W, 0.52 * MAP_W, 0.24 * MAP_H, 4, TerrainId.Meadow);
  paintBridgeSpan(terrain, 0.35 * MAP_W, 0.52 * MAP_W, 0.50 * MAP_H, 5, TerrainId.Meadow);
  paintBridgeSpan(terrain, 0.31 * MAP_W, 0.50 * MAP_W, 0.78 * MAP_H, 4, TerrainId.Meadow);
  paintBridgeSpan(terrain, 0.48 * MAP_W, 0.68 * MAP_W, 0.78 * MAP_H, 4, TerrainId.Meadow);
  paintBridgeSpan(terrain, 0.44 * MAP_W, 0.60 * MAP_W, 0.64 * MAP_H, 4, TerrainId.Meadow);

  // Reinforce South Orchards and West Meadows signature flora right around landing zones
  paintDisc(terrain, 0.20 * MAP_W, 0.80 * MAP_H, 11, TerrainId.Orchard);
  paintDisc(terrain, 0.11 * MAP_W, 0.48 * MAP_H, 10, TerrainId.Meadow, true);
}

function generateRimeholt(terrain: Uint8Array, seed: number): void {
  const krillLakes: ReadonlyArray<[number, number, number]> = [
    [0.19 * MAP_W, 0.26 * MAP_H, 10.5],
    [0.21 * MAP_W, 0.74 * MAP_H, 11.5],
    [0.29 * MAP_W, 0.50 * MAP_H, 10.0],
    [0.65 * MAP_W, 0.16 * MAP_H, 8.5],
    [0.66 * MAP_W, 0.85 * MAP_H, 8.5],
  ];

  for (let y = 0; y < MAP_H; y++) {
    const ny = y / MAP_H;
    const row = y * MAP_W;
    for (let x = 0; x < MAP_W; x++) {
      const nx = x / MAP_W;
      const n1 = fbm2D(nx * 8.5, ny * 6.5, seed + 41);
      const n2 = fbm2D(nx * 17.0 - 5.2, ny * 11.5 + 3.7, seed + 139);

      let t: TerrainType = n1 > 0.57 ? TerrainId.Ice : TerrainId.Snow;

      // Clustered black-pine taiga on western tundra and eastern valleys
      if (nx < 0.38 && n1 > 0.43 && n2 > 0.49) {
        t = TerrainId.Taiga;
      } else if (nx > 0.52 && n1 > 0.48 && n2 > 0.52) {
        t = TerrainId.Taiga;
      }

      // Dramatic north-to-south mountain spine at nx ~ 0.412..0.468 broken by 3 clean passes
      const spineJitter = (n2 - 0.5) * 0.018;
      const spineMin = 0.412 + spineJitter;
      const spineMax = 0.468 + spineJitter;
      const inNorthPass = y >= 14 && y <= 53;
      const inCenterPass = y >= 62 && y <= 101;
      const inSouthPass = y >= 110 && y <= 147;
      const inAnyPass = inNorthPass || inCenterPass || inSouthPass;

      if (nx >= spineMin && nx <= spineMax && !inAnyPass) {
        t = TerrainId.Rock;
      }

      // Natural cliff framing along extreme top/bottom ridge borders
      if ((y <= 3 || y >= MAP_H - 4) && nx > 0.34 && nx < 0.55) {
        t = TerrainId.Rock;
      }

      terrain[row + x] = t;
    }
  }

  // Stamp rich frozen Krill Lakes (walkable 70 B/tile frozen basins)
  for (let i = 0; i < krillLakes.length; i++) {
    const [cx, cy, r] = krillLakes[i];
    const minX = clampTileX(Math.floor(cx - r - 2));
    const maxX = clampTileX(Math.ceil(cx + r + 2));
    const minY = clampTileY(Math.floor(cy - r - 2));
    const maxY = clampTileY(Math.ceil(cy + r + 2));
    for (let y = minY; y <= maxY; y++) {
      const row = y * MAP_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const wobble = (fbm2D(x * 0.14, y * 0.14, seed + 503 + i * 17) - 0.5) * 3.2;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist <= r + wobble && terrain[row + x] !== TerrainId.Rock) {
          terrain[row + x] = TerrainId.KrillLake;
        }
      }
    }
  }

  // Ensure crisp taiga shelter directly around both western landing zones
  paintDisc(terrain, 0.15 * MAP_W, 0.20 * MAP_H, 7, TerrainId.Taiga);
  paintDisc(terrain, 0.15 * MAP_W, 0.80 * MAP_H, 7, TerrainId.Taiga);
}

function generateVitrine(terrain: Uint8Array, seed: number): void {
  const oases: ReadonlyArray<[number, number, number]> = [
    [0.84 * MAP_W, 0.50 * MAP_H, 11.5], // East Oasis Rim
    [0.62 * MAP_W, 0.20 * MAP_H, 9.0], // North Oasis
    [0.57 * MAP_W, 0.50 * MAP_H, 9.0], // Central Cistern
    [0.65 * MAP_W, 0.78 * MAP_H, 10.0], // South Oasis
    [0.24 * MAP_W, 0.50 * MAP_H, 7.0], // Citadel Cistern
  ];

  const coralGroves: ReadonlyArray<[number, number, number]> = [
    [0.75 * MAP_W, 0.42 * MAP_H, 7.5],
    [0.75 * MAP_W, 0.58 * MAP_H, 7.5],
    [0.74 * MAP_W, 0.24 * MAP_H, 7.0],
    [0.46 * MAP_W, 0.24 * MAP_H, 7.0],
    [0.46 * MAP_W, 0.76 * MAP_H, 7.0],
    [0.38 * MAP_W, 0.50 * MAP_H, 6.5],
    [0.72 * MAP_W, 0.84 * MAP_H, 8.0],
    [0.86 * MAP_W, 0.73 * MAP_H, 8.5],
  ];

  for (let y = 0; y < MAP_H; y++) {
    const ny = y / MAP_H;
    const row = y * MAP_W;
    for (let x = 0; x < MAP_W; x++) {
      const nx = x / MAP_W;
      const n1 = fbm2D(nx * 9.5, ny * 6.5, seed + 89);
      const n2 = fbm2D(nx * 19.0 + 7.1, ny * 13.0 - 4.8, seed + 193);

      // Sweeping glass flats along corridors, pale-gold dunes across open plains
      const inCorridor =
        Math.abs(ny - 0.50) < 0.11 || Math.abs(ny - 0.20) < 0.08 || Math.abs(ny - 0.80) < 0.08;
      let t: TerrainType = inCorridor
        ? n1 > 0.34
          ? TerrainId.Glass
          : TerrainId.Dune
        : n1 > 0.56
          ? TerrainId.Glass
          : TerrainId.Dune;

      // Crystal spire ridges sculpting the 3 Glasslance corridors (with cross-corridor breaches)
      const ridgeWave = (n2 - 0.5) * 0.022;
      const inNorthRidgeX = (nx >= 0.36 && nx <= 0.52) || (nx >= 0.62 && nx <= 0.72);
      const inSouthRidgeX = (nx >= 0.36 && nx <= 0.52) || (nx >= 0.62 && nx <= 0.72);
      const inNorthRidgeY = Math.abs(ny - (0.34 + ridgeWave)) < 0.032;
      const inSouthRidgeY = Math.abs(ny - (0.66 + ridgeWave)) < 0.032;

      if ((inNorthRidgeX && inNorthRidgeY) || (inSouthRidgeX && inSouthRidgeY)) {
        t = TerrainId.Rock;
      }

      terrain[row + x] = t;
    }
  }

  // Stamp singing Chime-Coral groves
  for (let i = 0; i < coralGroves.length; i++) {
    const [cx, cy, r] = coralGroves[i];
    const minX = clampTileX(Math.floor(cx - r - 2));
    const maxX = clampTileX(Math.ceil(cx + r + 2));
    const minY = clampTileY(Math.floor(cy - r - 2));
    const maxY = clampTileY(Math.ceil(cy + r + 2));
    for (let y = minY; y <= maxY; y++) {
      const row = y * MAP_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const wobble = (fbm2D(x * 0.16, y * 0.16, seed + 701 + i * 23) - 0.5) * 2.8;
        if (Math.sqrt(dx * dx + dy * dy) <= r + wobble && terrain[row + x] !== TerrainId.Rock) {
          terrain[row + x] = TerrainId.ChimeCoral;
        }
      }
    }
  }

  // Stamp fertile Oases
  for (let i = 0; i < oases.length; i++) {
    const [cx, cy, r] = oases[i];
    const minX = clampTileX(Math.floor(cx - r - 2));
    const maxX = clampTileX(Math.ceil(cx + r + 2));
    const minY = clampTileY(Math.floor(cy - r - 2));
    const maxY = clampTileY(Math.ceil(cy + r + 2));
    for (let y = minY; y <= maxY; y++) {
      const row = y * MAP_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const dy = y - cy;
        const wobble = (fbm2D(x * 0.15, y * 0.15, seed + 911 + i * 29) - 0.5) * 2.4;
        if (Math.sqrt(dx * dx + dy * dy) <= r + wobble && terrain[row + x] !== TerrainId.Rock) {
          terrain[row + x] = TerrainId.Oasis;
        }
      }
    }
  }
}

function generateTutorial(terrain: Uint8Array, seed: number): void {
  for (let y = 0; y < MAP_H; y++) {
    const ny = y / MAP_H;
    const row = y * MAP_W;
    for (let x = 0; x < MAP_W; x++) {
      const nx = x / MAP_W;
      const n1 = fbm2D(nx * 8.0, ny * 5.5, seed + 29);
      const n2 = fbm2D(nx * 16.0 + 3.1, ny * 11.0 - 1.7, seed + 83);

      let t: TerrainType = TerrainId.Meadow;

      const inMainCorridor = nx >= 0.18 && nx <= 0.70 && ny >= 0.28 && ny <= 0.72;
      const inOuterRim = nx < 0.10 || nx > 0.82 || ny < 0.14 || ny > 0.86;

      if (inMainCorridor) {
        // Bright open agri-meadow with golden barley strips and orchard clusters — zero blocking water/rock
        if (n1 > 0.56) {
          t = TerrainId.Field;
        } else if (n2 > 0.66 && (ny < 0.42 || ny > 0.58)) {
          t = TerrainId.Orchard;
        } else {
          t = TerrainId.Meadow;
        }
      } else if (inOuterRim) {
        // Soft sunlit woodland border framing the training valley
        t = n1 > 0.42 ? TerrainId.Forest : n2 > 0.55 ? TerrainId.Orchard : TerrainId.Meadow;
      } else {
        // Rolling outer fields, orchards, and light groves
        if (n1 > 0.66) {
          t = TerrainId.Forest;
        } else if (n1 > 0.46) {
          t = TerrainId.Field;
        } else if (n2 > 0.62) {
          t = TerrainId.Orchard;
        } else {
          t = TerrainId.Meadow;
        }
      }

      terrain[row + x] = t;
    }
  }

  // Lush orchard groves framing the West Clearing for rapid early Gut Pool harvest
  paintDisc(terrain, 0.20 * MAP_W, 0.58 * MAP_H, 7.5, TerrainId.Orchard);
  paintDisc(terrain, 0.25 * MAP_W, 0.60 * MAP_H, 6.5, TerrainId.Orchard);
  paintDisc(terrain, 0.21 * MAP_W, 0.39 * MAP_H, 6.5, TerrainId.Orchard);

  // Golden barley fields sweeping around the clearing and east lane
  paintDisc(terrain, 0.26 * MAP_W, 0.50 * MAP_H, 8.0, TerrainId.Field);
  paintDisc(terrain, 0.38 * MAP_W, 0.52 * MAP_H, 9.0, TerrainId.Field);
  paintDisc(terrain, 0.46 * MAP_W, 0.44 * MAP_H, 8.0, TerrainId.Field);

  // Clear flat sunlit ground around the landing zone, Uplink, Redoubt, and Stronghold
  paintDisc(terrain, 0.24 * MAP_W, 0.50 * MAP_H, 6.5, TerrainId.Meadow);
  paintDisc(terrain, 0.295 * MAP_W, 0.44 * MAP_H, 5.0, TerrainId.Meadow);
  paintDisc(terrain, 0.52 * MAP_W, 0.50 * MAP_H, 6.0, TerrainId.Meadow);
  paintDisc(terrain, 0.62 * MAP_W, 0.50 * MAP_H, 9.0, TerrainId.Meadow);
}

function getPlanetDef(planetId: PlanetId): PlanetDef {
  switch (planetId) {
    case 'tutorial':
      return TUTORIAL_PLANET;
    case 'oriel':
      return ORIEL_PLANET;
    case 'rimeholt':
      return RIMEHOLT_PLANET;
    case 'vitrine':
      return VITRINE_PLANET;
  }
}

function getFallbackGround(planetId: PlanetId): TerrainType {
  switch (planetId) {
    case 'tutorial':
    case 'oriel':
      return TerrainId.Meadow;
    case 'rimeholt':
      return TerrainId.Snow;
    case 'vitrine':
      return TerrainId.Glass;
  }
}

function enforceClearZones(planet: PlanetDef, terrain: Uint8Array): void {
  const ground = getFallbackGround(planet.id);

  // Clear landing zones (radius 12 tiles so Broodheart, muster, and starter pits always fit cleanly)
  for (const lz of planet.landingZones) {
    paintDisc(terrain, lz.nx * MAP_W, lz.ny * MAP_H, 12, ground, true);
  }

  // Clear every defender structure & rampart wall line so nothing spawns inside rock or water
  for (const st of planet.structures) {
    const def = DEF_STRUCTURES[st.type];
    if (st.wallToNx !== undefined && st.wallToNy !== undefined) {
      const x0 = st.nx * MAP_W;
      const y0 = st.ny * MAP_H;
      const x1 = st.wallToNx * MAP_W;
      const y1 = st.wallToNy * MAP_H;
      const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const cx = Math.round(x0 + (x1 - x0) * t);
        const cy = Math.round(y0 + (y1 - y0) * t);
        // Clear along the wall face laterally (preserving rock cliff anchors at wall endpoints)
        const row = clampTileY(cy) * MAP_W;
        for (let dx = -2; dx <= 2; dx++) {
          const tx = clampTileX(cx + dx);
          const idx = row + tx;
          if (terrain[idx] === TerrainId.Water || terrain[idx] === TerrainId.Rock) {
            terrain[idx] = ground;
          }
        }
      }
    } else {
      const clearRadius = Math.ceil(def.footprint * 0.5) + 4;
      paintDisc(terrain, st.nx * MAP_W, st.ny * MAP_H, clearRadius, ground, true);
    }
  }

  // Clear squad spawns & patrol endpoints
  for (const sq of planet.squads) {
    paintDisc(terrain, sq.nx * MAP_W, sq.ny * MAP_H, 3.5, ground, true);
    if (sq.patrolNx !== undefined && sq.patrolNy !== undefined) {
      paintDisc(terrain, sq.patrolNx * MAP_W, sq.patrolNy * MAP_H, 3.5, ground, true);
    }
  }
}

/**
 * Deterministically generates terrain types, flora capacity, and flow-field movement costs
 * for the given planet and seed into preallocated SoA typed arrays.
 */
export function generatePlanetTerrain(
  planetId: PlanetId,
  seed: number,
  terrainOut: Uint8Array,
  floraOut: Float32Array,
  floraMaxOut: Float32Array,
  terrainCostOut: Uint8Array
): void {
  const s = seed | 0;
  switch (planetId) {
    case 'tutorial':
      generateTutorial(terrainOut, s);
      break;
    case 'oriel':
      generateOriel(terrainOut, s);
      break;
    case 'rimeholt':
      generateRimeholt(terrainOut, s);
      break;
    case 'vitrine':
      generateVitrine(terrainOut, s);
      break;
  }

  enforceClearZones(getPlanetDef(planetId), terrainOut);

  const floraTable = ECONOMY_CONFIG.terrainFlora;
  const costTable = ECONOMY_CONFIG.terrainMoveCost;

  for (let i = 0; i < MAP_TILES; i++) {
    const t = terrainOut[i] as TerrainType;
    const f = floraTable[t];
    floraOut[i] = f;
    floraMaxOut[i] = f;
    terrainCostOut[i] = costTable[t];
  }
}
