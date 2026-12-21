import {
  DEF_UNITS,
  DROPSHIP_PAYLOAD,
  MILITIA_SQUAD_SIZE,
} from '../data/defenders';
import { ECONOMY_CONFIG } from '../data/structures';
import { VOICE_LINES } from '../data/text';
import {
  BLOOM_THRESHOLD,
  DefStructId,
  DefUnitId,
  DefUnitState,
  DT,
  FLOW_IMPASSABLE,
  HiveUnitState,
  MAP_H,
  MAP_W,
  MAX_DEF_STRUCTS,
  StrainId,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  type DefUnitType,
  type DefUnitStateKind,
} from './constants';
import type { SimWorld } from './world';

const INV_TILE = 1 / TILE_SIZE;
const GARRISON_COUNTS_SCRATCH = new Int32Array(MAX_DEF_STRUCTS);

const DEF_UNIT_SPEED = new Float32Array([
  DEF_UNITS[DefUnitId.Militia].speed,
  DEF_UNITS[DefUnitId.TorchTrooper].speed,
  DEF_UNITS[DefUnitId.Gracer].speed,
]);

function isTilePassableForDef(world: SimWorld, wx: number, wy: number): boolean {
  const tx = Math.max(0, Math.min(MAP_W - 1, (wx * INV_TILE) | 0));
  const ty = Math.max(0, Math.min(MAP_H - 1, (wy * INV_TILE) | 0));
  return world.terrainCost[ty * MAP_W + tx] !== FLOW_IMPASSABLE;
}

function moveDefUnit(world: SimWorld, id: number, vx: number, vy: number): void {
  const du = world.defUnits;
  const ux = du.x[id];
  const uy = du.y[id];
  let nx = ux + vx * DT;
  let ny = uy + vy * DT;

  if (nx < 10) nx = 10;
  else if (nx > WORLD_W - 10) nx = WORLD_W - 10;
  if (ny < 10) ny = 10;
  else if (ny > WORLD_H - 10) ny = WORLD_H - 10;

  if (!isTilePassableForDef(world, nx, ny)) {
    if (isTilePassableForDef(world, nx, uy)) {
      ny = uy;
    } else if (isTilePassableForDef(world, ux, ny)) {
      nx = ux;
    } else {
      nx = ux;
      ny = uy;
    }
  }

  du.x[id] = nx;
  du.y[id] = ny;
  du.vx[id] = (nx - ux) / DT;
  du.vy[id] = (ny - uy) / DT;
  if (vx * vx + vy * vy > 4) {
    du.rot[id] = Math.atan2(vy, vx);
  }
}

/**
 * Spawns a defender squad cleanly around (cx, cy) on passable ground.
 */
export function spawnDefenderSquad(
  world: SimWorld,
  kind: DefUnitType,
  cx: number,
  cy: number,
  count: number,
  patrolX: number,
  patrolY: number,
  state: DefUnitStateKind,
  homeStructId = -1,
): number {
  const def = DEF_UNITS[kind];
  const squadId = world.nextSquadId++;
  const rng = world.rng;
  let spawned = 0;

  for (let i = 0; i < count; i++) {
    let sx = cx;
    let sy = cy;
    for (let attempt = 0; attempt < 8; attempt++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + rng.range(-0.35, 0.35);
      const rad = rng.range(10, 34);
      const candX = Math.max(16, Math.min(WORLD_W - 16, cx + Math.cos(ang) * rad));
      const candY = Math.max(16, Math.min(WORLD_H - 16, cy + Math.sin(ang) * rad));
      if (isTilePassableForDef(world, candX, candY)) {
        sx = candX;
        sy = candY;
        break;
      }
    }

    const id = world.defUnits.spawn(kind, sx, sy, def.hp, Math.PI, squadId);
    if (id === -1) break;
    world.defUnits.state[id] = state;
    world.defUnits.homeX[id] = cx;
    world.defUnits.homeY[id] = cy;
    world.defUnits.patrolX[id] = patrolX;
    world.defUnits.patrolY[id] = patrolY;
    world.defUnits.targetX[id] = patrolX;
    world.defUnits.targetY[id] = patrolY;
    world.defUnits.animPhase[id] = rng.range(0, 6.283185);
    world.defUnitHomeStruct[id] = homeStructId;
    spawned++;
  }

  return spawned;
}

function findNearestHiveStructure(world: SimWorld, wx: number, wy: number): number {
  const hs = world.hiveStructs;
  let bestId = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < hs.activeCount; i++) {
    const id = hs.activeList[i];
    const dx = hs.x[id] - wx;
    const dy = hs.y[id] - wy;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestId = id;
    }
  }
  return bestId;
}

/**
 * Triggers a Militia sortie from each alive Stronghold toward the nearest Hive structure.
 */
export function triggerStrongholdSortie(world: SimWorld): void {
  const ds = world.defStructs;
  const du = world.defUnits;
  let dispatchedAny = false;

  for (let i = 0; i < ds.activeCount; i++) {
    const sid = ds.activeList[i];
    if (ds.kind[sid] !== DefStructId.Stronghold) continue;

    const sx = ds.x[sid];
    const sy = ds.y[sid];
    const hiveTargetId = findNearestHiveStructure(world, sx, sy);
    const tx = hiveTargetId !== -1 ? world.hiveStructs.x[hiveTargetId] : world.musterX;
    const ty = hiveTargetId !== -1 ? world.hiveStructs.y[hiveTargetId] : world.musterY;

    let sent = 0;
    for (let j = 0; j < du.activeCount && sent < MILITIA_SQUAD_SIZE; j++) {
      const did = du.activeList[j];
      if (du.kind[did] !== DefUnitId.Militia) continue;
      if (du.state[did] === DefUnitState.Sortie) continue;
      const belongs = world.defUnitHomeStruct[did] === sid;
      const dx = du.x[did] - sx;
      const dy = du.y[did] - sy;
      if (belongs || dx * dx + dy * dy <= 280 * 280) {
        du.state[did] = DefUnitState.Sortie;
        du.targetX[did] = tx;
        du.targetY[did] = ty;
        sent++;
        dispatchedAny = true;
      }
    }
  }

  if (dispatchedAny) {
    world.pushFeed('hive', VOICE_LINES.sortie.hive);
    if (VOICE_LINES.sortie.comms) {
      world.pushFeed('comms', VOICE_LINES.sortie.comms);
    }
  }
}

/**
 * Spawns an inbound reinforcement Dropship flying from the nearest map edge to a LandingPad.
 */
export function spawnDropshipToPad(world: SimWorld, padX: number, padY: number): number {
  const dLeft = padX;
  const dRight = WORLD_W - padX;
  const dTop = padY;
  const dBottom = WORLD_H - padY;

  let startX = padX;
  let startY = -64;
  const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
  if (minEdge === dLeft) {
    startX = -64;
    startY = padY;
  } else if (minEdge === dRight) {
    startX = WORLD_W + 64;
    startY = padY;
  } else if (minEdge === dBottom) {
    startX = padX;
    startY = WORLD_H + 64;
  }

  return world.dropships.spawn(startX, startY, padX, padY);
}

/**
 * Searches for the nearest active Bloom tile within ~450 px of a Torch Trooper's home anchor.
 * Writes world coordinates into outPos[0..1] and returns true if found.
 */
const BLOOM_TARGET_SCRATCH = new Float32Array(2);

function findNearestBloomEdge(
  world: SimWorld,
  homeX: number,
  homeY: number,
  unitX: number,
  unitY: number,
  maxRadiusPx: number,
): boolean {
  const bloom = world.bloom;
  const maxTiles = Math.ceil(maxRadiusPx * INV_TILE);
  const hTx = Math.max(0, Math.min(MAP_W - 1, (homeX * INV_TILE) | 0));
  const hTy = Math.max(0, Math.min(MAP_H - 1, (homeY * INV_TILE) | 0));
  const minTx = Math.max(0, hTx - maxTiles);
  const maxTx = Math.min(MAP_W - 1, hTx + maxTiles);
  const minTy = Math.max(0, hTy - maxTiles);
  const maxTy = Math.min(MAP_H - 1, hTy + maxTiles);
  const homeR2 = maxRadiusPx * maxRadiusPx;

  let bestD2 = Infinity;
  let bestWx = 0;
  let bestWy = 0;
  let found = false;

  // Stride 2 tiles for fast scan across 450px radius (~28x28 = 784 tile checks)
  for (let ty = minTy; ty <= maxTy; ty += 2) {
    const wy = (ty + 0.5) * TILE_SIZE;
    const hdy = wy - homeY;
    const hdy2 = hdy * hdy;
    const udy = wy - unitY;
    const udy2 = udy * udy;
    const row = ty * MAP_W;

    for (let tx = minTx; tx <= maxTx; tx += 2) {
      if (bloom[row + tx] < BLOOM_THRESHOLD) continue;
      const wx = (tx + 0.5) * TILE_SIZE;
      const hdx = wx - homeX;
      if (hdx * hdx + hdy2 > homeR2) continue;

      const udx = wx - unitX;
      const d2 = udx * udx + udy2;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestWx = wx;
        bestWy = wy;
        found = true;
      }
    }
  }

  if (found) {
    BLOOM_TARGET_SCRATCH[0] = bestWx;
    BLOOM_TARGET_SCRATCH[1] = bestWy;
  }
  return found;
}

/**
 * Runs one fixed-step Defender AI tick:
 * - Stronghold garrison spawning (+1 squad per 30s, cap 4)
 * - Dropship flight, unloading (6 Militia + 2 Torch Troopers), and outbound departure
 * - Rampart Gate automatic open/close for friendly defenders
 * - Militia patrol/garrison/sortie, Torch Trooper Bloom-edge burning, Gracer grazing/fleeing
 * - Rout toward map edges during the Silence phase
 */
export function stepDefenderAI(world: SimWorld): void {
  const ds = world.defStructs;
  const du = world.defUnits;
  const hive = world.hive;

  // 1. Stronghold garrison spawning (play phase only)
  if (world.phase === 'play') {
    GARRISON_COUNTS_SCRATCH.fill(0);
    for (let i = 0; i < du.activeCount; i++) {
      const did = du.activeList[i];
      if (du.kind[did] !== DefUnitId.Militia) continue;
      const homeSid = world.defUnitHomeStruct[did];
      if (homeSid >= 0 && homeSid < MAX_DEF_STRUCTS) {
        GARRISON_COUNTS_SCRATCH[homeSid]++;
      }
    }

    const maxGarrisonUnits = ECONOMY_CONFIG.strongholdMaxSquads * MILITIA_SQUAD_SIZE;
    const garrisonInterval = ECONOMY_CONFIG.strongholdGarrisonIntervalSec;

    for (let i = 0; i < ds.activeCount; i++) {
      const sid = ds.activeList[i];
      if (ds.kind[sid] !== DefStructId.Stronghold) continue;
      const aliveUnits = GARRISON_COUNTS_SCRATCH[sid];
      ds.garrisonCount[sid] = Math.ceil(aliveUnits / MILITIA_SQUAD_SIZE);

      if (aliveUnits < maxGarrisonUnits) {
        const nextT = ds.garrisonTimer[sid] + DT;
        if (nextT >= garrisonInterval) {
          ds.garrisonTimer[sid] = 0;
          spawnDefenderSquad(
            world,
            DefUnitId.Militia,
            ds.x[sid],
            ds.y[sid],
            MILITIA_SQUAD_SIZE,
            ds.x[sid],
            ds.y[sid],
            DefUnitState.Garrison,
            sid,
          );
        } else {
          ds.garrisonTimer[sid] = nextT;
        }
      }
    }
  }

  // 2. Dropship inbound -> unload -> outbound lifecycle
  const ships = world.dropships;
  for (let i = ships.activeCount - 1; i >= 0; i--) {
    const id = ships.activeList[i];
    const phase = ships.phase[id];
    const sx = ships.startX[id];
    const sy = ships.startY[id];
    const px = ships.padX[id];
    const py = ships.padY[id];

    if (phase === 0) {
      const p = ships.progress[id] + DT / 4.0;
      if (p >= 1) {
        ships.x[id] = px;
        ships.y[id] = py;
        ships.progress[id] = 0;
        ships.phase[id] = 1;
      } else {
        ships.progress[id] = p;
        ships.x[id] = sx + (px - sx) * p;
        ships.y[id] = sy + (py - sy) * p;
      }
    } else if (phase === 1) {
      const p = ships.progress[id] + DT / 1.5;
      ships.x[id] = px;
      ships.y[id] = py;
      if (ships.unloaded[id] === 0 && p >= 0.35) {
        ships.unloaded[id] = 1;
        const hiveTarget = findNearestHiveStructure(world, px, py);
        const tx = hiveTarget !== -1 ? world.hiveStructs.x[hiveTarget] : world.musterX;
        const ty = hiveTarget !== -1 ? world.hiveStructs.y[hiveTarget] : world.musterY;
        spawnDefenderSquad(
          world,
          DefUnitId.Militia,
          px,
          py,
          DROPSHIP_PAYLOAD.militia,
          tx,
          ty,
          DefUnitState.Sortie,
          -1,
        );
        spawnDefenderSquad(
          world,
          DefUnitId.TorchTrooper,
          px,
          py,
          DROPSHIP_PAYLOAD.torchTroopers,
          tx,
          ty,
          DefUnitState.BurnBloom,
          -1,
        );
      }
      if (p >= 1) {
        ships.progress[id] = 0;
        ships.phase[id] = 2;
      } else {
        ships.progress[id] = p;
      }
    } else {
      const p = ships.progress[id] + DT / 4.0;
      if (p >= 1) {
        ships.kill(id);
      } else {
        ships.progress[id] = p;
        ships.x[id] = px + (sx - px) * p;
        ships.y[id] = py + (sy - py) * p;
      }
    }
  }

  // 3. Rampart Gates: open for friendly defenders when no ground hive melee is on the gate
  if ((world.tick % 5) === 0) {
    for (let i = 0; i < ds.activeCount; i++) {
      const gid = ds.activeList[i];
      if (ds.kind[gid] !== DefStructId.Gate) continue;
      const gx = ds.x[gid];
      const gy = ds.y[gid];

      const nearDef = world.defHash.queryNearest(
        gx,
        gy,
        56,
        du.x,
        du.y,
        (did) => du.kind[did] !== DefUnitId.Gracer,
      );
      let shouldOpen = 0;
      if (nearDef !== -1) {
        const nearHive = world.hiveHash.queryNearest(
          gx,
          gy,
          40,
          hive.x,
          hive.y,
          (hid) =>
            hive.strain[hid] !== StrainId.Murmur && hive.state[hid] !== HiveUnitState.Burrowed,
        );
        if (nearHive === -1) shouldOpen = 1;
      }

      if (ds.gateOpen[gid] !== shouldOpen) {
        ds.gateOpen[gid] = shouldOpen;
        world.flowDirty = true;
        world.bloomDirty = true;
      }
    }
  }

  // 4. Individual defender & fauna AI movement
  const isSilence = world.phase === 'silence';
  const dList = du.activeList;
  const dCount = du.activeCount;

  for (let i = 0; i < dCount; i++) {
    const id = dList[i];
    const ux = du.x[id];
    const uy = du.y[id];
    du.prevX[id] = ux;
    du.prevY[id] = uy;
    du.animPhase[id] += DT * 5;

    const kind = du.kind[id];
    const speed = DEF_UNIT_SPEED[kind];

    if (isSilence) {
      du.state[id] = DefUnitState.Flee;
      // Rout toward nearest map edge
      const dL = ux;
      const dR = WORLD_W - ux;
      const dT = uy;
      const dB = WORLD_H - uy;
      const m = Math.min(dL, dR, dT, dB);
      let vx = 0;
      let vy = 0;
      if (m === dL) vx = -speed * 1.15;
      else if (m === dR) vx = speed * 1.15;
      else if (m === dT) vy = -speed * 1.15;
      else vy = speed * 1.15;
      moveDefUnit(world, id, vx, vy);
      continue;
    }

    // Gracer native fauna: gently graze, flee briefly when Hive approaches
    if (kind === DefUnitId.Gracer) {
      const threat = world.hiveHash.queryNearest(
        ux,
        uy,
        110,
        hive.x,
        hive.y,
        (hid) => hive.state[hid] !== HiveUnitState.Burrowed,
      );
      if (threat !== -1) {
        du.state[id] = DefUnitState.Flee;
        const dx = ux - hive.x[threat];
        const dy = uy - hive.y[threat];
        const dist = Math.hypot(dx, dy);
        if (dist > 0.1) {
          moveDefUnit(world, id, (dx / dist) * speed, (dy / dist) * speed);
        }
      } else {
        du.state[id] = DefUnitState.Graze;
        const hdx = du.homeX[id] - ux;
        const hdy = du.homeY[id] - uy;
        const hd = Math.hypot(hdx, hdy);
        const driftAngle = (world.tick * 0.015 + id * 1.7) % 6.283185;
        let vx = Math.cos(driftAngle) * speed * 0.25;
        let vy = Math.sin(driftAngle) * speed * 0.25;
        if (hd > 64) {
          vx += (hdx / hd) * speed * 0.55;
          vy += (hdy / hd) * speed * 0.55;
        }
        moveDefUnit(world, id, vx, vy);
      }
      continue;
    }

    // Torch Trooper: burn nearest Bloom edge within ~450px of base, or flame close hive units
    if (kind === DefUnitId.TorchTrooper) {
      const nearHive = world.hiveHash.queryNearest(
        ux,
        uy,
        80,
        hive.x,
        hive.y,
        (hid) => hive.state[hid] !== HiveUnitState.Burrowed,
      );
      if (nearHive !== -1) {
        const dx = hive.x[nearHive] - ux;
        const dy = hive.y[nearHive] - uy;
        const dist = Math.hypot(dx, dy);
        du.rot[id] = Math.atan2(dy, dx);
        if (dist > 56) {
          moveDefUnit(world, id, (dx / dist) * speed, (dy / dist) * speed);
        }
        continue;
      }

      // Periodically scan for nearest Bloom edge within 450px of home
      if (((id + world.tick) % 15) === 0) {
        if (findNearestBloomEdge(world, du.homeX[id], du.homeY[id], ux, uy, 450)) {
          du.state[id] = DefUnitState.BurnBloom;
          du.targetX[id] = BLOOM_TARGET_SCRATCH[0];
          du.targetY[id] = BLOOM_TARGET_SCRATCH[1];
        } else if (du.state[id] === DefUnitState.BurnBloom) {
          du.state[id] = DefUnitState.Patrol;
          du.targetX[id] = du.patrolX[id];
          du.targetY[id] = du.patrolY[id];
        }
      }

      if (du.state[id] === DefUnitState.BurnBloom) {
        const tx = du.targetX[id];
        const ty = du.targetY[id];
        const dx = tx - ux;
        const dy = ty - uy;
        const d2 = dx * dx + dy * dy;
        if (d2 > 46 * 46) {
          const inv = 1 / Math.sqrt(d2);
          moveDefUnit(world, id, dx * inv * speed, dy * inv * speed);
        } else {
          du.rot[id] = Math.atan2(dy, dx);
        }
        continue;
      }
    }

    // Militia (and Torch Troopers with no Bloom nearby): engage, sortie, patrol, or garrison
    const engageRange = kind === DefUnitId.TorchTrooper ? 70 : DEF_UNITS[DefUnitId.Militia].range;
    const nearHive = world.hiveHash.queryNearest(
      ux,
      uy,
      engageRange,
      hive.x,
      hive.y,
      (hid) => hive.state[hid] !== HiveUnitState.Burrowed,
    );
    if (nearHive !== -1) {
      du.rot[id] = Math.atan2(hive.y[nearHive] - uy, hive.x[nearHive] - ux);
      continue;
    }

    const st = du.state[id];
    if (st === DefUnitState.Sortie) {
      const dx = du.targetX[id] - ux;
      const dy = du.targetY[id] - uy;
      const d2 = dx * dx + dy * dy;
      if (d2 > 44 * 44) {
        const inv = 1 / Math.sqrt(d2);
        moveDefUnit(world, id, dx * inv * speed, dy * inv * speed);
      } else {
        const nextStruct = findNearestHiveStructure(world, ux, uy);
        if (nextStruct !== -1) {
          du.targetX[id] = world.hiveStructs.x[nextStruct];
          du.targetY[id] = world.hiveStructs.y[nextStruct];
        } else {
          du.state[id] = DefUnitState.Patrol;
        }
      }
    } else if (st === DefUnitState.Patrol) {
      const tx = du.targetX[id];
      const ty = du.targetY[id];
      const dx = tx - ux;
      const dy = ty - uy;
      const d2 = dx * dx + dy * dy;
      if (d2 > 18 * 18) {
        const inv = 1 / Math.sqrt(d2);
        moveDefUnit(world, id, dx * inv * speed * 0.78, dy * inv * speed * 0.78);
      } else {
        // Flip between home and patrol anchor
        const atPatrol = Math.hypot(tx - du.patrolX[id], ty - du.patrolY[id]) < 24;
        if (atPatrol) {
          du.targetX[id] = du.homeX[id];
          du.targetY[id] = du.homeY[id];
        } else {
          du.targetX[id] = du.patrolX[id];
          du.targetY[id] = du.patrolY[id];
        }
      }
    } else {
      // Garrison / Idle: hold near home post, stepping out slightly if hive approaches
      const hdx = du.homeX[id] - ux;
      const hdy = du.homeY[id] - uy;
      const hd2 = hdx * hdx + hdy * hdy;
      if (hd2 > 56 * 56) {
        const inv = 1 / Math.sqrt(hd2);
        moveDefUnit(world, id, hdx * inv * speed * 0.7, hdy * inv * speed * 0.7);
      }
    }
  }
}
