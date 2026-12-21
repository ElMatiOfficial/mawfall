import {
  DefUnitState,
  HiveUnitState,
  MAX_DEF_STRUCTS,
  MAX_DEF_UNITS,
  MAX_DROPSHIPS,
  MAX_HIVE,
  MAX_HIVE_STRUCTS,
  MAX_PROJECTILES,
  MAX_VISUAL_EVENTS,
  MAX_WAVES,
} from './constants';

export const TargetKind = {
  None: 0,
  DefUnit: 1,
  DefStruct: 2,
  Point: 3,
} as const;
export type TargetKindType = (typeof TargetKind)[keyof typeof TargetKind];

/**
 * Zero-allocation Structure-of-Arrays (SoA) pool for Hive swarm units.
 */
export class HivePool {
  readonly capacity = MAX_HIVE;

  readonly alive = new Uint8Array(MAX_HIVE);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_HIVE);
  readonly slotInActive = new Int32Array(MAX_HIVE);
  readonly freeList = new Int32Array(MAX_HIVE);
  freeTop = 0;

  readonly x = new Float32Array(MAX_HIVE);
  readonly y = new Float32Array(MAX_HIVE);
  readonly prevX = new Float32Array(MAX_HIVE);
  readonly prevY = new Float32Array(MAX_HIVE);
  readonly vx = new Float32Array(MAX_HIVE);
  readonly vy = new Float32Array(MAX_HIVE);
  readonly hp = new Float32Array(MAX_HIVE);
  readonly maxHp = new Float32Array(MAX_HIVE);
  readonly rot = new Float32Array(MAX_HIVE);

  readonly strain = new Uint8Array(MAX_HIVE);
  readonly state = new Uint8Array(MAX_HIVE);
  readonly waveId = new Uint16Array(MAX_HIVE);

  readonly attackCd = new Float32Array(MAX_HIVE);
  readonly frenzyTimer = new Float32Array(MAX_HIVE);
  readonly armorMod = new Float32Array(MAX_HIVE);
  readonly armorModTimer = new Float32Array(MAX_HIVE);
  readonly animPhase = new Float32Array(MAX_HIVE);
  readonly hitFlash = new Float32Array(MAX_HIVE);
  readonly burrowDist = new Float32Array(MAX_HIVE);

  readonly targetKind = new Uint8Array(MAX_HIVE);
  readonly targetIdx = new Int32Array(MAX_HIVE);
  readonly targetX = new Float32Array(MAX_HIVE);
  readonly targetY = new Float32Array(MAX_HIVE);

  readonly hasDived = new Uint8Array(MAX_HIVE);
  readonly lastTargetIdx = new Int32Array(MAX_HIVE);

  constructor() {
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  spawn(strain: number, x: number, y: number, hp: number, rot = 0): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.x[id] = x;
    this.y[id] = y;
    this.prevX[id] = x;
    this.prevY[id] = y;
    this.vx[id] = 0;
    this.vy[id] = 0;
    this.hp[id] = hp;
    this.maxHp[id] = hp;
    this.rot[id] = rot;

    this.strain[id] = strain;
    this.state[id] = HiveUnitState.Muster;
    this.waveId[id] = 0;

    this.attackCd[id] = 0;
    this.frenzyTimer[id] = 0;
    this.armorMod[id] = 0;
    this.armorModTimer[id] = 0;
    this.animPhase[id] = 0;
    this.hitFlash[id] = 0;
    this.burrowDist[id] = 0;

    this.targetKind[id] = TargetKind.None;
    this.targetIdx[id] = -1;
    this.targetX[id] = x;
    this.targetY[id] = y;

    this.hasDived[id] = 0;
    this.lastTargetIdx[id] = -1;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Zero-allocation SoA pool for planetary defender units and fauna.
 */
export class DefUnitPool {
  readonly capacity = MAX_DEF_UNITS;

  readonly alive = new Uint8Array(MAX_DEF_UNITS);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_DEF_UNITS);
  readonly slotInActive = new Int32Array(MAX_DEF_UNITS);
  readonly freeList = new Int32Array(MAX_DEF_UNITS);
  freeTop = 0;

  readonly x = new Float32Array(MAX_DEF_UNITS);
  readonly y = new Float32Array(MAX_DEF_UNITS);
  readonly prevX = new Float32Array(MAX_DEF_UNITS);
  readonly prevY = new Float32Array(MAX_DEF_UNITS);
  readonly vx = new Float32Array(MAX_DEF_UNITS);
  readonly vy = new Float32Array(MAX_DEF_UNITS);
  readonly hp = new Float32Array(MAX_DEF_UNITS);
  readonly maxHp = new Float32Array(MAX_DEF_UNITS);
  readonly rot = new Float32Array(MAX_DEF_UNITS);
  readonly attackCd = new Float32Array(MAX_DEF_UNITS);
  readonly armorMod = new Float32Array(MAX_DEF_UNITS);
  readonly armorModTimer = new Float32Array(MAX_DEF_UNITS);
  readonly animPhase = new Float32Array(MAX_DEF_UNITS);
  readonly hitFlash = new Float32Array(MAX_DEF_UNITS);
  readonly homeX = new Float32Array(MAX_DEF_UNITS);
  readonly homeY = new Float32Array(MAX_DEF_UNITS);
  readonly patrolX = new Float32Array(MAX_DEF_UNITS);
  readonly patrolY = new Float32Array(MAX_DEF_UNITS);
  readonly targetX = new Float32Array(MAX_DEF_UNITS);
  readonly targetY = new Float32Array(MAX_DEF_UNITS);

  readonly kind = new Uint8Array(MAX_DEF_UNITS);
  readonly state = new Uint8Array(MAX_DEF_UNITS);
  readonly squadId = new Uint16Array(MAX_DEF_UNITS);
  readonly targetIdx = new Int32Array(MAX_DEF_UNITS);

  constructor() {
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  spawn(kind: number, x: number, y: number, hp: number, rot = 0, squadId = 0): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.x[id] = x;
    this.y[id] = y;
    this.prevX[id] = x;
    this.prevY[id] = y;
    this.vx[id] = 0;
    this.vy[id] = 0;
    this.hp[id] = hp;
    this.maxHp[id] = hp;
    this.rot[id] = rot;
    this.attackCd[id] = 0;
    this.armorMod[id] = 0;
    this.armorModTimer[id] = 0;
    this.animPhase[id] = 0;
    this.hitFlash[id] = 0;
    this.homeX[id] = x;
    this.homeY[id] = y;
    this.patrolX[id] = x;
    this.patrolY[id] = y;
    this.targetX[id] = x;
    this.targetY[id] = y;

    this.kind[id] = kind;
    this.state[id] = DefUnitState.Idle;
    this.squadId[id] = squadId;
    this.targetIdx[id] = -1;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Zero-allocation SoA pool for Hive structures.
 */
export class HiveStructPool {
  readonly capacity = MAX_HIVE_STRUCTS;

  readonly alive = new Uint8Array(MAX_HIVE_STRUCTS);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_HIVE_STRUCTS);
  readonly slotInActive = new Int32Array(MAX_HIVE_STRUCTS);
  readonly freeList = new Int32Array(MAX_HIVE_STRUCTS);
  freeTop = 0;

  readonly kind = new Uint8Array(MAX_HIVE_STRUCTS);
  readonly tileX = new Int16Array(MAX_HIVE_STRUCTS);
  readonly tileY = new Int16Array(MAX_HIVE_STRUCTS);

  readonly x = new Float32Array(MAX_HIVE_STRUCTS);
  readonly y = new Float32Array(MAX_HIVE_STRUCTS);
  readonly hp = new Float32Array(MAX_HIVE_STRUCTS);
  readonly maxHp = new Float32Array(MAX_HIVE_STRUCTS);
  readonly armor = new Float32Array(MAX_HIVE_STRUCTS);
  readonly spawnTimer = new Float32Array(MAX_HIVE_STRUCTS);
  readonly pulseTimer = new Float32Array(MAX_HIVE_STRUCTS);
  readonly hitFlash = new Float32Array(MAX_HIVE_STRUCTS);

  readonly footprint = new Uint8Array(MAX_HIVE_STRUCTS);
  readonly upgraded = new Uint8Array(MAX_HIVE_STRUCTS);
  readonly spawnStrain = new Uint8Array(MAX_HIVE_STRUCTS);
  readonly builtTick = new Int32Array(MAX_HIVE_STRUCTS);

  constructor() {
    this.reset();
  }

  get count(): number {
    return this.activeCount;
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  spawn(
    kind: number,
    tileX: number,
    tileY: number,
    x: number,
    y: number,
    hp: number,
    armor: number,
    footprint: number,
    builtTick = 0,
    spawnStrain = 0,
  ): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.kind[id] = kind;
    this.tileX[id] = tileX;
    this.tileY[id] = tileY;
    this.x[id] = x;
    this.y[id] = y;
    this.hp[id] = hp;
    this.maxHp[id] = hp;
    this.armor[id] = armor;
    this.spawnTimer[id] = 0;
    this.pulseTimer[id] = 0;
    this.hitFlash[id] = 0;

    this.footprint[id] = footprint;
    this.upgraded[id] = 0;
    this.spawnStrain[id] = spawnStrain;
    this.builtTick[id] = builtTick;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Zero-allocation SoA pool for planetary defender structures.
 */
export class DefStructPool {
  readonly capacity = MAX_DEF_STRUCTS;

  readonly alive = new Uint8Array(MAX_DEF_STRUCTS);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_DEF_STRUCTS);
  readonly slotInActive = new Int32Array(MAX_DEF_STRUCTS);
  readonly freeList = new Int32Array(MAX_DEF_STRUCTS);
  freeTop = 0;

  readonly kind = new Uint8Array(MAX_DEF_STRUCTS);
  readonly tileX = new Int16Array(MAX_DEF_STRUCTS);
  readonly tileY = new Int16Array(MAX_DEF_STRUCTS);

  readonly x = new Float32Array(MAX_DEF_STRUCTS);
  readonly y = new Float32Array(MAX_DEF_STRUCTS);
  readonly hp = new Float32Array(MAX_DEF_STRUCTS);
  readonly maxHp = new Float32Array(MAX_DEF_STRUCTS);
  readonly armor = new Float32Array(MAX_DEF_STRUCTS);
  readonly armorMod = new Float32Array(MAX_DEF_STRUCTS);
  readonly armorModTimer = new Float32Array(MAX_DEF_STRUCTS);
  readonly attackCd = new Float32Array(MAX_DEF_STRUCTS);
  readonly garrisonTimer = new Float32Array(MAX_DEF_STRUCTS);
  readonly siloTimer = new Float32Array(MAX_DEF_STRUCTS);
  readonly hitFlash = new Float32Array(MAX_DEF_STRUCTS);
  readonly aimAngle = new Float32Array(MAX_DEF_STRUCTS);

  readonly footprint = new Uint8Array(MAX_DEF_STRUCTS);
  readonly jammed = new Uint8Array(MAX_DEF_STRUCTS);
  readonly shielded = new Uint8Array(MAX_DEF_STRUCTS);
  readonly gateOpen = new Uint8Array(MAX_DEF_STRUCTS);
  readonly garrisonCount = new Uint8Array(MAX_DEF_STRUCTS);

  readonly labels: string[] = new Array<string>(MAX_DEF_STRUCTS).fill('');

  constructor() {
    this.reset();
  }

  get count(): number {
    return this.activeCount;
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
      this.labels[i] = '';
    }
    this.freeTop = cap;
  }

  spawn(
    kind: number,
    tileX: number,
    tileY: number,
    x: number,
    y: number,
    hp: number,
    armor: number,
    footprint: number,
    label = '',
  ): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.kind[id] = kind;
    this.tileX[id] = tileX;
    this.tileY[id] = tileY;
    this.x[id] = x;
    this.y[id] = y;
    this.hp[id] = hp;
    this.maxHp[id] = hp;
    this.armor[id] = armor;
    this.armorMod[id] = 0;
    this.armorModTimer[id] = 0;
    this.attackCd[id] = 0;
    this.garrisonTimer[id] = 0;
    this.siloTimer[id] = 0;
    this.hitFlash[id] = 0;
    this.aimAngle[id] = 0;

    this.footprint[id] = footprint;
    this.jammed[id] = 0;
    this.shielded[id] = 0;
    this.gateOpen[id] = 0;
    this.garrisonCount[id] = 0;
    this.labels[id] = label;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    this.labels[id] = '';
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Zero-allocation SoA pool for ballistic/arcing projectiles.
 */
export class ProjectilePool {
  readonly capacity = MAX_PROJECTILES;

  readonly alive = new Uint8Array(MAX_PROJECTILES);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_PROJECTILES);
  readonly slotInActive = new Int32Array(MAX_PROJECTILES);
  readonly freeList = new Int32Array(MAX_PROJECTILES);
  freeTop = 0;

  readonly kind = new Uint8Array(MAX_PROJECTILES);
  readonly x = new Float32Array(MAX_PROJECTILES);
  readonly y = new Float32Array(MAX_PROJECTILES);
  readonly startX = new Float32Array(MAX_PROJECTILES);
  readonly startY = new Float32Array(MAX_PROJECTILES);
  readonly targetX = new Float32Array(MAX_PROJECTILES);
  readonly targetY = new Float32Array(MAX_PROJECTILES);
  readonly progress = new Float32Array(MAX_PROJECTILES);
  readonly duration = new Float32Array(MAX_PROJECTILES);
  readonly radius = new Float32Array(MAX_PROJECTILES);
  readonly damage = new Float32Array(MAX_PROJECTILES);
  readonly damageType = new Uint8Array(MAX_PROJECTILES);
  readonly sourceStructId = new Int32Array(MAX_PROJECTILES);

  constructor() {
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  spawn(
    kind: number,
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    duration: number,
    radius: number,
    damage: number,
    damageType: number,
    sourceStructId = -1,
  ): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.kind[id] = kind;
    this.x[id] = startX;
    this.y[id] = startY;
    this.startX[id] = startX;
    this.startY[id] = startY;
    this.targetX[id] = targetX;
    this.targetY[id] = targetY;
    this.progress[id] = 0;
    this.duration[id] = duration > 0 ? duration : 0.001;
    this.radius[id] = radius;
    this.damage[id] = damage;
    this.damageType[id] = damageType;
    this.sourceStructId[id] = sourceStructId;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Zero-allocation SoA pool for defender reinforcement dropships.
 * phase: 0 = inbound, 1 = unload, 2 = outbound
 */
export class DropshipPool {
  readonly capacity = MAX_DROPSHIPS;

  readonly alive = new Uint8Array(MAX_DROPSHIPS);
  activeCount = 0;
  readonly activeList = new Int32Array(MAX_DROPSHIPS);
  readonly slotInActive = new Int32Array(MAX_DROPSHIPS);
  readonly freeList = new Int32Array(MAX_DROPSHIPS);
  freeTop = 0;

  readonly x = new Float32Array(MAX_DROPSHIPS);
  readonly y = new Float32Array(MAX_DROPSHIPS);
  readonly startX = new Float32Array(MAX_DROPSHIPS);
  readonly startY = new Float32Array(MAX_DROPSHIPS);
  readonly padX = new Float32Array(MAX_DROPSHIPS);
  readonly padY = new Float32Array(MAX_DROPSHIPS);
  readonly progress = new Float32Array(MAX_DROPSHIPS);
  readonly phase = new Float32Array(MAX_DROPSHIPS);
  readonly unloaded = new Uint8Array(MAX_DROPSHIPS);

  constructor() {
    this.reset();
  }

  reset(): void {
    this.alive.fill(0);
    this.slotInActive.fill(-1);
    this.activeCount = 0;
    const cap = this.capacity;
    for (let i = 0; i < cap; i++) {
      this.freeList[i] = cap - 1 - i;
    }
    this.freeTop = cap;
  }

  spawn(startX: number, startY: number, padX: number, padY: number): number {
    if (this.freeTop <= 0) return -1;
    const id = this.freeList[--this.freeTop];
    this.alive[id] = 1;
    const slot = this.activeCount++;
    this.activeList[slot] = id;
    this.slotInActive[id] = slot;

    this.x[id] = startX;
    this.y[id] = startY;
    this.startX[id] = startX;
    this.startY[id] = startY;
    this.padX[id] = padX;
    this.padY[id] = padY;
    this.progress[id] = 0;
    this.phase[id] = 0;
    this.unloaded[id] = 0;

    return id;
  }

  kill(id: number): void {
    if (id < 0 || id >= this.capacity || this.alive[id] === 0) return;
    this.alive[id] = 0;
    const slot = this.slotInActive[id];
    const lastSlot = --this.activeCount;
    if (slot !== lastSlot) {
      const movedId = this.activeList[lastSlot];
      this.activeList[slot] = movedId;
      this.slotInActive[movedId] = slot;
    }
    this.slotInActive[id] = -1;
    this.freeList[this.freeTop++] = id;
  }
}

/**
 * Fixed-capacity table of released swarm waves.
 * Slot 0 is reserved as "no wave" so valid wave IDs are 1..MAX_WAVES-1.
 */
export class WaveTable {
  readonly capacity = MAX_WAVES;

  readonly active = new Uint8Array(MAX_WAVES);
  readonly targetX = new Float32Array(MAX_WAVES);
  readonly targetY = new Float32Array(MAX_WAVES);
  readonly slowestSpeed = new Float32Array(MAX_WAVES);
  readonly centroidX = new Float32Array(MAX_WAVES);
  readonly centroidY = new Float32Array(MAX_WAVES);
  readonly memberCount = new Int32Array(MAX_WAVES);
  readonly charging = new Uint8Array(MAX_WAVES);
  readonly targetStructId = new Int32Array(MAX_WAVES);

  nextWaveId = 1;

  constructor() {
    this.reset();
  }

  reset(): void {
    this.active.fill(0);
    this.targetX.fill(0);
    this.targetY.fill(0);
    this.slowestSpeed.fill(0);
    this.centroidX.fill(0);
    this.centroidY.fill(0);
    this.memberCount.fill(0);
    this.charging.fill(0);
    this.targetStructId.fill(-1);
    this.nextWaveId = 1;
  }

  createWave(tx: number, ty: number, targetStructId = -1): number {
    const usable = MAX_WAVES - 1;
    let chosen = -1;
    for (let i = 0; i < usable; i++) {
      const candidate = ((this.nextWaveId - 1 + i) % usable) + 1;
      if (this.active[candidate] === 0) {
        chosen = candidate;
        break;
      }
    }
    if (chosen === -1) {
      // Fallback: reclaim nextWaveId if every slot is active
      chosen = ((this.nextWaveId - 1) % usable) + 1;
    }
    this.nextWaveId = (chosen % usable) + 1;

    this.active[chosen] = 1;
    this.targetX[chosen] = tx;
    this.targetY[chosen] = ty;
    this.slowestSpeed[chosen] = 0;
    this.centroidX[chosen] = tx;
    this.centroidY[chosen] = ty;
    this.memberCount[chosen] = 0;
    this.charging[chosen] = 0;
    this.targetStructId[chosen] = targetStructId;

    return chosen;
  }

  releaseWave(id: number): void {
    if (id <= 0 || id >= MAX_WAVES) return;
    this.active[id] = 0;
    this.memberCount[id] = 0;
    this.charging[id] = 0;
    this.targetStructId[id] = -1;
  }
}

/**
 * Zero-allocation visual/audio event buffer drained by renderer/audio each frame.
 */
export class VisualEventQueue {
  readonly capacity = MAX_VISUAL_EVENTS;

  count = 0;
  readonly kind = new Uint8Array(MAX_VISUAL_EVENTS);
  readonly x0 = new Float32Array(MAX_VISUAL_EVENTS);
  readonly y0 = new Float32Array(MAX_VISUAL_EVENTS);
  readonly x1 = new Float32Array(MAX_VISUAL_EVENTS);
  readonly y1 = new Float32Array(MAX_VISUAL_EVENTS);
  readonly param = new Float32Array(MAX_VISUAL_EVENTS);
  readonly color = new Uint32Array(MAX_VISUAL_EVENTS);

  push(
    kind: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    param: number,
    color: number,
  ): void {
    const idx = this.count;
    if (idx >= MAX_VISUAL_EVENTS) return;
    this.kind[idx] = kind;
    this.x0[idx] = x0;
    this.y0[idx] = y0;
    this.x1[idx] = x1;
    this.y1[idx] = y1;
    this.param[idx] = param;
    this.color[idx] = color >>> 0;
    this.count = idx + 1;
  }

  clear(): void {
    this.count = 0;
  }
}
