import {
  BLOOM_THRESHOLD,
  DAMAGE_TYPE_COUNT,
  DefStructId,
  DefUnitId,
  DefUnitState,
  DT,
  FLOW_IMPASSABLE,
  FLOW_WALL_COST,
  HASH_CELL_SIZE,
  HASH_H,
  HASH_W,
  HiveStructId,
  HiveUnitState,
  MAP_H,
  MAP_TILES,
  MAP_W,
  MAX_DEF_STRUCTS,
  MAX_DEF_UNITS,
  MAX_DROPSHIPS,
  MAX_HIVE,
  MAX_WAVES,
  StrainId,
  TerrainId,
  TILE_SIZE,
  VisualEventKind,
  WORLD_H,
  WORLD_W,
} from './constants';
import {
  DefStructPool,
  DefUnitPool,
  DropshipPool,
  HivePool,
  HiveStructPool,
  ProjectilePool,
  TargetKind,
  VisualEventQueue,
  WaveTable,
} from './entities';
import { FlowFieldCache, type FlowFieldEntry } from './flowField';
import { Mulberry32 } from './rng';
import { SpatialHash } from './spatialHash';
import type {
  CampaignBonuses,
  FeedCategory,
  FeedMessage,
  IncomeBreakdown,
  PlanetId,
  TelemetrySnapshot,
} from './types';

export type SimPhase = 'landing' | 'play' | 'silence' | 'victory' | 'defeat';
export type AutoReleaseThreshold = 0 | 50 | 250 | 1000 | 5000;

export interface SimStats {
  peakSwarm: number;
  totalSpawned: number;
  totalLost: number;
  defendersConsumed: number;
  swarmTimeline: number[];
  income: IncomeBreakdown;
}

const INV_TILE = 1 / TILE_SIZE;
const INV_HASH_CELL = 1 / HASH_CELL_SIZE;
const INV_127 = 1 / 127;

const SEP_RADIUS = 13;
const SEP_RADIUS_SQ = SEP_RADIUS * SEP_RADIUS;
const SEP_STRENGTH = 58;

// Preallocated strain stats for stress sandbox (indexed by StrainId 0..6)
const STRESS_STRAIN_SPEED = new Float32Array([92, 80, 68, 52, 118, 66, 48]);
const STRESS_STRAIN_RANGE_SQ = new Float32Array([
  18 * 18,
  22 * 22,
  84 * 84,
  20 * 20,
  20 * 20,
  22 * 22,
  24 * 24,
]);
const STRESS_STRAIN_DMG = new Float32Array([6, 16, 11, 14, 15, 18, 8]);
const STRESS_STRAIN_CD = new Float32Array([0.65, 0.75, 1.15, 1.0, 0.8, 0.9, 1.2]);
const STRESS_STRAIN_HP = new Float32Array([26, 68, 42, 165, 45, 90, 140]);

const MAX_FEED_MESSAGES = 120;

const FNV_OFFSET = 2166136261;
const FNV_PRIME = 16777619;

function fnvMix(hash: number, value: number): number {
  return Math.imul((hash ^ (value | 0)) >>> 0, FNV_PRIME) >>> 0;
}

export function createDefaultBonuses(): CampaignBonuses {
  return {
    absorptionMult: 1,
    spawnIntervalMult: 1,
    willCapMult: 1,
    extraStartBiomass: 0,
    hiveHpMult: 1,
    bloomSpreadMult: 1,
    reclamationRate: 0.3,
    maxCantors: 1,
    hasFrostmarrow: false,
    hasGlassGut: false,
    unlockedStrains: [
      StrainId.Skitterling,
      StrainId.Scythejaw,
      StrainId.Retcher,
      StrainId.Bulwark,
    ],
  };
}

function createDefaultIncome(): IncomeBreakdown {
  return {
    absorptionPerSec: 0,
    orbitPerSec: 0,
    killsRecentPerSec: 0,
    reclamationRecentPerSec: 0,
    totalPerSec: 0,
    spendRatePerSec: 0,
  };
}

/**
 * Core deterministic simulation world for MAWFALL v0.1.
 * Pure TypeScript with zero DOM/WebGL imports and zero per-tick allocations in hot paths.
 */
export class SimWorld {
  seed = 1337;
  rng = new Mulberry32(1337);
  tick = 0;
  planetId: PlanetId = 'oriel';
  phase: SimPhase = 'landing';

  // Tile grids (256 x 160 = 40,960 tiles each)
  readonly terrain = new Uint8Array(MAP_TILES);
  readonly flora = new Float32Array(MAP_TILES);
  readonly floraMax = new Float32Array(MAP_TILES);
  readonly bloom = new Uint8Array(MAP_TILES);
  readonly bloomSourceDist = new Uint8Array(MAP_TILES);
  readonly gutBoost = new Uint8Array(MAP_TILES);
  readonly gutStacks = new Uint8Array(MAP_TILES);
  readonly gutBonusMult = new Float32Array(MAP_TILES);
  readonly ashTimer = new Float32Array(MAP_TILES);
  readonly hushMask = new Uint8Array(MAP_TILES);
  readonly costGrid = new Uint8Array(MAP_TILES);
  readonly terrainCost = new Uint8Array(MAP_TILES);

  // Zero-allocation SoA entity pools
  readonly hive = new HivePool();
  readonly defUnits = new DefUnitPool();
  readonly hiveStructs = new HiveStructPool();
  readonly defStructs = new DefStructPool();
  readonly projectiles = new ProjectilePool();
  readonly dropships = new DropshipPool();
  readonly waves = new WaveTable();
  readonly events = new VisualEventQueue();

  // Spatial hashes & flow-field LRU cache
  readonly hiveHash = new SpatialHash(MAX_HIVE);
  readonly defHash = new SpatialHash(MAX_DEF_UNITS);
  readonly flowCache = new FlowFieldCache();

  // Economy / Swarm / Alarm / Adaptation state
  biomass = 0;
  totalBiomassHarvested = 0;
  initialPlanetFlora = 0;
  scorchedFloraLost = 0;
  willUsed = 0;
  willCap = 120;

  musterX = WORLD_W * 0.2;
  musterY = WORLD_H * 0.5;
  targetX = WORLD_W * 0.8;
  targetY = WORLD_H * 0.5;
  targetStructId = -1;
  autoReleaseThreshold: AutoReleaseThreshold = 0;

  alarm = 0;
  firstContactTick = -1;
  sortieTriggered: [boolean, boolean, boolean] = [false, false, false];
  readonly dropshipTimers = new Float32Array(MAX_DROPSHIPS);
  readonly landingPadTimers = new Float32Array(MAX_DEF_STRUCTS);
  readonly defUnitHomeStruct = new Int32Array(MAX_DEF_UNITS);
  readonly defStructDirge = new Uint8Array(MAX_DEF_STRUCTS);
  readonly defUnitDirge = new Uint8Array(MAX_DEF_UNITS);

  readonly insight = new Float32Array(DAMAGE_TYPE_COUNT);
  readonly adaptationRank = new Uint8Array(DAMAGE_TYPE_COUNT);
  readonly insightNotifiedRank = new Uint8Array(DAMAGE_TYPE_COUNT);
  readonly structUpgraded = new Uint8Array(5);
  coldUnitSecAccum = 0;
  totalAdaptationsEvolved = 0;

  // HUD-friendly gameplay summaries
  unJammedUplinks = 0;
  totalUplinks = 0;
  strongholdsRemaining = 0;
  totalStrongholds = 0;
  siloCountdownSec = -1;
  lastReleaseCount = 0;
  lastReleaseTick = -1;
  playerSetTargetTick = -1;
  tutorialStep = -1;
  tutorialStepEnteredTick = 0;
  activeHint: string | null = null;
  shownHints: Set<string> = new Set();

  // Gameplay narrative / timer / rolling economy internals (zero-alloc)
  bloomTickAccum = 0;
  hasActiveAsh = false;
  cantorFieldTick = 0;
  landingTargetX = 0;
  landingTargetY = 0;
  nextSquadId = 1;
  firstKillTriggered = false;
  wallsLineTriggered = false;
  vitrineChimeTriggered = false;
  highAlertTriggered = false;
  reinforcementsTriggered = false;
  silosArmedTriggered = false;
  scorchAlertTriggered = false;
  lastTimelineSampleTick = 0;
  moteCursor = 0;

  // Rolling 5-second circular buckets for recent kills, reclamation, and spend rates
  readonly killIncomeBuckets = new Float32Array(5);
  readonly reclaimIncomeBuckets = new Float32Array(5);
  readonly spendBuckets = new Float32Array(5);
  incomeBucketIdx = 0;
  incomeBucketTicks = 0;
  incomeElapsedSecs = 0;

  // Preallocated scratch buffers shared across sim subsystems
  readonly bloomQueue = new Int32Array(MAP_TILES);
  readonly bloomScratch = new Uint8Array(MAP_TILES);
  readonly bloomVisit = new Uint16Array(MAP_TILES);
  bloomVisitEpoch = 0;

  stats: SimStats = {
    peakSwarm: 0,
    totalSpawned: 0,
    totalLost: 0,
    defendersConsumed: 0,
    swarmTimeline: [],
    income: createDefaultIncome(),
  };

  feed: FeedMessage[] = [];
  nextFeedId = 1;
  silenceTimer = 0;
  landingTimer = 0;
  selectedLandingZoneIdx = 0;
  conquestProgress = 0;

  bonuses: CampaignBonuses = createDefaultBonuses();
  coldPlanet = false;
  glassPlanet = false;

  bloomDirty = true;
  flowDirty = true;
  lastSimMs = 0;
  stressMode = false;

  /** Optional pluggable step handler used by full gameplay simulation loop (M1+). */
  stepHook: ((world: SimWorld) => void) | null = null;

  // Preallocated hot-loop scratch buffers (zero per-tick heap allocations)
  private readonly waveFields: (FlowFieldEntry | null)[] = new Array<FlowFieldEntry | null>(
    MAX_WAVES,
  ).fill(null);
  private readonly deadHiveScratch = new Int32Array(MAX_HIVE);
  private readonly deadHiveMark = new Uint8Array(MAX_HIVE);
  private readonly deadDefScratch = new Int32Array(MAX_DEF_UNITS);
  private readonly deadDefMark = new Uint8Array(MAX_DEF_UNITS);

  // Stress sandbox bookkeeping
  private stressTargetHive = 10_000;
  private stressTargetDef = 400;
  private stressStrongholdCount = 0;
  private readonly stressStrongholdIds = new Int32Array(8);
  private stressWaveA = 1;
  private stressWaveB = 2;

  constructor(seed = 1337) {
    this.reset(seed);
  }

  reset(seed: number): void {
    this.seed = seed >>> 0;
    this.rng = new Mulberry32(this.seed);
    this.tick = 0;
    this.planetId = 'oriel';
    this.phase = 'landing';

    this.terrain.fill(TerrainId.Meadow);
    this.flora.fill(0);
    this.floraMax.fill(0);
    this.bloom.fill(0);
    this.bloomSourceDist.fill(255);
    this.gutBoost.fill(0);
    this.gutStacks.fill(0);
    this.gutBonusMult.fill(1);
    this.ashTimer.fill(0);
    this.hushMask.fill(0);
    this.costGrid.fill(1);
    this.terrainCost.fill(1);

    this.hive.reset();
    this.defUnits.reset();
    this.hiveStructs.reset();
    this.defStructs.reset();
    this.projectiles.reset();
    this.dropships.reset();
    this.waves.reset();
    this.events.clear();
    this.flowCache.reset();

    this.biomass = 0;
    this.totalBiomassHarvested = 0;
    this.initialPlanetFlora = 0;
    this.scorchedFloraLost = 0;
    this.willUsed = 0;
    this.willCap = 120;

    this.musterX = WORLD_W * 0.2;
    this.musterY = WORLD_H * 0.5;
    this.targetX = WORLD_W * 0.8;
    this.targetY = WORLD_H * 0.5;
    this.targetStructId = -1;
    this.autoReleaseThreshold = 0;

    this.alarm = 0;
    this.firstContactTick = -1;
    this.sortieTriggered = [false, false, false];
    this.dropshipTimers.fill(0);
    this.landingPadTimers.fill(0);
    this.defUnitHomeStruct.fill(-1);
    this.defStructDirge.fill(0);
    this.defUnitDirge.fill(0);

    this.insight.fill(0);
    this.adaptationRank.fill(0);
    this.insightNotifiedRank.fill(0);
    this.structUpgraded.fill(0);
    this.coldUnitSecAccum = 0;
    this.totalAdaptationsEvolved = 0;

    this.unJammedUplinks = 0;
    this.totalUplinks = 0;
    this.strongholdsRemaining = 0;
    this.totalStrongholds = 0;
    this.siloCountdownSec = -1;
    this.lastReleaseCount = 0;
    this.lastReleaseTick = -1;
    this.playerSetTargetTick = -1;
    this.tutorialStep = -1;
    this.tutorialStepEnteredTick = 0;
    this.activeHint = null;
    this.shownHints.clear();

    this.bloomTickAccum = 0;
    this.hasActiveAsh = false;
    this.cantorFieldTick = 0;
    this.landingTargetX = 0;
    this.landingTargetY = 0;
    this.nextSquadId = 1;
    this.firstKillTriggered = false;
    this.wallsLineTriggered = false;
    this.vitrineChimeTriggered = false;
    this.highAlertTriggered = false;
    this.reinforcementsTriggered = false;
    this.silosArmedTriggered = false;
    this.scorchAlertTriggered = false;
    this.lastTimelineSampleTick = 0;
    this.moteCursor = 0;

    this.killIncomeBuckets.fill(0);
    this.reclaimIncomeBuckets.fill(0);
    this.spendBuckets.fill(0);
    this.incomeBucketIdx = 0;
    this.incomeBucketTicks = 0;
    this.incomeElapsedSecs = 0;
    this.bloomVisit.fill(0);
    this.bloomVisitEpoch = 0;

    this.stats = {
      peakSwarm: 0,
      totalSpawned: 0,
      totalLost: 0,
      defendersConsumed: 0,
      swarmTimeline: [],
      income: createDefaultIncome(),
    };

    this.feed = [];
    this.nextFeedId = 1;
    this.silenceTimer = 0;
    this.landingTimer = 0;
    this.selectedLandingZoneIdx = 0;
    this.conquestProgress = 0;

    this.bonuses = createDefaultBonuses();
    this.coldPlanet = false;
    this.glassPlanet = false;
    this.bloomDirty = true;
    this.flowDirty = true;
    this.lastSimMs = 0;
    this.stressMode = false;

    this.waveFields.fill(null);
    this.deadHiveMark.fill(0);
    this.deadDefMark.fill(0);
    this.stressStrongholdCount = 0;
    this.stressStrongholdIds.fill(-1);
  }

  /**
   * Builds a deterministic high-density stress sandbox with realistic terrain,
   * river bridges, rock ridges, a Rampart wall corridor with two open Gates,
   * active Bloom, 2 defender Strongholds, defensive Redoubts, moving waves,
   * and configurable Hive/Defender counts (default 10,000 Hive + 400 Defenders).
   */
  initStressScene(seed = 1337, hiveCount = 10_000, defCount = 400): void {
    this.reset(seed);
    this.stressMode = true;
    this.phase = 'play';
    this.stressTargetHive = hiveCount > MAX_HIVE ? MAX_HIVE : hiveCount;
    this.stressTargetDef = defCount > MAX_DEF_UNITS ? MAX_DEF_UNITS : defCount;
    this.willCap = Math.max(this.stressTargetHive + 2000, 12000);
    this.biomass = 1200;
    this.alarm = 45;

    const terrain = this.terrain;
    const terrainCost = this.terrainCost;
    const costGrid = this.costGrid;
    const flora = this.flora;
    const floraMax = this.floraMax;
    const bloom = this.bloom;
    const bloomDist = this.bloomSourceDist;

    // 1. Realistic terrain: meadows, forests, central river with 3 bridges, rock ridges
    let totalFlora = 0;
    for (let y = 0; y < MAP_H; y++) {
      const row = y * MAP_W;
      for (let x = 0; x < MAP_W; x++) {
        const idx = row + x;
        let t: number = TerrainId.Meadow;
        let c = 1;
        let fl = 2.0;

        // Forest patches
        const wavePattern = ((x * 7 + y * 13) ^ (x * 3 - y * 5)) & 31;
        if (wavePattern < 5 && x > 24 && x < 232) {
          t = TerrainId.Forest;
          c = 2;
          fl = 4.0;
        }

        // Winding north-south river around tx ~ 112 with three wide bridges
        const riverCenter = 112 + Math.round(Math.sin(y * 0.08) * 6);
        if (Math.abs(x - riverCenter) <= 2) {
          const isBridge =
            (y >= 34 && y <= 44) || (y >= 75 && y <= 85) || (y >= 116 && y <= 126);
          if (isBridge) {
            t = TerrainId.Bridge;
            c = 1;
            fl = 0;
          } else {
            t = TerrainId.Water;
            c = FLOW_IMPASSABLE;
            fl = 0;
          }
        }

        // Two rock mesas in the central plain
        const dx1 = x - 82;
        const dy1 = y - 48;
        const dx2 = x - 86;
        const dy2 = y - 114;
        if (dx1 * dx1 + dy1 * dy1 <= 36 || dx2 * dx2 + dy2 * dy2 <= 36) {
          t = TerrainId.Rock;
          c = FLOW_IMPASSABLE;
          fl = 0;
        }

        terrain[idx] = t;
        terrainCost[idx] = c;
        costGrid[idx] = c;
        flora[idx] = fl;
        floraMax[idx] = fl;
        totalFlora += fl;

        // Activate Bloom across the western basin up to the river
        const distFromHive = Math.hypot(x - 32, y - 80);
        if (distFromHive < 82) {
          bloom[idx] = 255;
          bloomDist[idx] = Math.min(254, distFromHive | 0);
        } else if (distFromHive < 90) {
          bloom[idx] = BLOOM_THRESHOLD;
          bloomDist[idx] = Math.min(254, distFromHive | 0);
        }
      }
    }
    this.initialPlanetFlora = totalFlora;

    // 2. Rampart wall corridor at tx = 166..167 with two wide open Gates
    const wallX = 166;
    for (let y = 12; y < MAP_H - 12; y++) {
      const isNorthGate = y >= 44 && y <= 52;
      const isSouthGate = y >= 108 && y <= 116;
      if (isNorthGate || isSouthGate) {
        costGrid[y * MAP_W + wallX] = 1;
        costGrid[y * MAP_W + wallX + 1] = 1;
        if (y === 48 || y === 112) {
          const gid = this.defStructs.spawn(
            DefStructId.Gate,
            wallX,
            y,
            (wallX + 0.5) * TILE_SIZE,
            (y + 0.5) * TILE_SIZE,
            900,
            6,
            2,
            y === 48 ? 'North Gate' : 'South Gate',
          );
          if (gid !== -1) this.defStructs.gateOpen[gid] = 1;
        }
      } else {
        costGrid[y * MAP_W + wallX] = FLOW_WALL_COST;
        costGrid[y * MAP_W + wallX + 1] = FLOW_WALL_COST;
      }
    }

    // 3. Hive Broodheart on west bank
    const broodTx = 30;
    const broodTy = 80;
    this.hiveStructs.spawn(
      HiveStructId.Broodheart,
      broodTx,
      broodTy,
      (broodTx + 1.5) * TILE_SIZE,
      (broodTy + 1.5) * TILE_SIZE,
      2500,
      4,
      3,
      0,
      StrainId.Skitterling,
    );
    this.musterX = 56 * TILE_SIZE;
    this.musterY = 80 * TILE_SIZE;

    // 4. Two Defender Strongholds + 4 flanking Redoubts behind the wall corridor
    const sh1Tx = 212;
    const sh1Ty = 48;
    const sh1Id = this.defStructs.spawn(
      DefStructId.Stronghold,
      sh1Tx,
      sh1Ty,
      (sh1Tx + 1.5) * TILE_SIZE,
      (sh1Ty + 1.5) * TILE_SIZE,
      4500,
      8,
      3,
      'Bastion North',
    );
    const sh2Tx = 212;
    const sh2Ty = 112;
    const sh2Id = this.defStructs.spawn(
      DefStructId.Stronghold,
      sh2Tx,
      sh2Ty,
      (sh2Tx + 1.5) * TILE_SIZE,
      (sh2Ty + 1.5) * TILE_SIZE,
      4500,
      8,
      3,
      'Bastion South',
    );

    this.stressStrongholdCount = 0;
    if (sh1Id !== -1) this.stressStrongholdIds[this.stressStrongholdCount++] = sh1Id;
    if (sh2Id !== -1) this.stressStrongholdIds[this.stressStrongholdCount++] = sh2Id;

    // Flanking Redoubts near the two gates
    const redoubtCoords: [number, number][] = [
      [172, 41],
      [172, 55],
      [172, 105],
      [172, 119],
    ];
    for (let i = 0; i < redoubtCoords.length; i++) {
      const [rx, ry] = redoubtCoords[i];
      this.defStructs.spawn(
        DefStructId.Redoubt,
        rx,
        ry,
        (rx + 1) * TILE_SIZE,
        (ry + 1) * TILE_SIZE,
        1200,
        5,
        2,
        `Redoubt ${i + 1}`,
      );
    }

    // 5. Two advancing waves aimed at the two Strongholds
    const sh1X = (sh1Tx + 1.5) * TILE_SIZE;
    const sh1Y = (sh1Ty + 1.5) * TILE_SIZE;
    const sh2X = (sh2Tx + 1.5) * TILE_SIZE;
    const sh2Y = (sh2Ty + 1.5) * TILE_SIZE;
    this.stressWaveA = this.waves.createWave(sh1X, sh1Y, sh1Id);
    this.stressWaveB = this.waves.createWave(sh2X, sh2Y, sh2Id);
    this.targetX = sh1X;
    this.targetY = sh1Y;
    this.targetStructId = sh1Id;

    // 6. Spawn Hive units across the advancing front & western basin
    for (let i = 0; i < this.stressTargetHive; i++) {
      this.spawnStressHiveUnit(false);
    }

    // 7. Spawn Defender units along the wall gates and stronghold perimeters
    for (let i = 0; i < this.stressTargetDef; i++) {
      this.spawnStressDefUnit();
    }

    this.willUsed = this.hive.activeCount;
    this.stats.peakSwarm = this.hive.activeCount;
    this.stats.totalSpawned = this.hive.activeCount;
    this.flowDirty = false;
    this.bloomDirty = true;

    // Warm spatial hashes & flow fields on initial state
    this.hiveHash.rebuild(this.hive.activeList, this.hive.activeCount, this.hive.x, this.hive.y);
    this.defHash.rebuild(
      this.defUnits.activeList,
      this.defUnits.activeCount,
      this.defUnits.x,
      this.defUnits.y,
    );
  }

  private spawnStressHiveUnit(atStagingEdge: boolean): number {
    const rng = this.rng;
    const roll = rng.next();
    let strain: number = StrainId.Skitterling;
    if (roll > 0.92) strain = StrainId.Bulwark;
    else if (roll > 0.76) strain = StrainId.Retcher;
    else if (roll > 0.52) strain = StrainId.Scythejaw;

    const toNorth = rng.next() < 0.5;
    let x = 0;
    let y = 0;

    // Pick a passable spawn tile
    for (let attempt = 0; attempt < 8; attempt++) {
      if (atStagingEdge) {
        x = rng.range(24 * TILE_SIZE, 96 * TILE_SIZE);
        y = toNorth
          ? rng.range(24 * TILE_SIZE, 78 * TILE_SIZE)
          : rng.range(82 * TILE_SIZE, 136 * TILE_SIZE);
      } else {
        // Initial spread from western basin right up to the eastern wall gates
        x = rng.range(36 * TILE_SIZE, 162 * TILE_SIZE);
        y = toNorth
          ? rng.range(20 * TILE_SIZE, 78 * TILE_SIZE)
          : rng.range(82 * TILE_SIZE, 140 * TILE_SIZE);
      }
      const tx = (x * INV_TILE) | 0;
      const ty = (y * INV_TILE) | 0;
      if (this.costGrid[ty * MAP_W + tx] < FLOW_WALL_COST) break;
    }

    const hp = STRESS_STRAIN_HP[strain];
    const id = this.hive.spawn(strain, x, y, hp, 0);
    if (id !== -1) {
      this.hive.state[id] = HiveUnitState.March;
      const wId = toNorth ? this.stressWaveA : this.stressWaveB;
      this.hive.waveId[id] = wId;
      this.hive.animPhase[id] = rng.range(0, 6.283185);
      this.hive.targetX[id] = this.waves.targetX[wId];
      this.hive.targetY[id] = this.waves.targetY[wId];
    }
    return id;
  }

  private spawnStressDefUnit(): number {
    const rng = this.rng;
    const kind = rng.next() < 0.25 ? DefUnitId.TorchTrooper : DefUnitId.Militia;
    const zone = rng.int(0, 4);
    let x = 0;
    let y = 0;
    if (zone === 0) {
      // North gate defense
      x = rng.range(168 * TILE_SIZE, 184 * TILE_SIZE);
      y = rng.range(36 * TILE_SIZE, 60 * TILE_SIZE);
    } else if (zone === 1) {
      // South gate defense
      x = rng.range(168 * TILE_SIZE, 184 * TILE_SIZE);
      y = rng.range(100 * TILE_SIZE, 124 * TILE_SIZE);
    } else if (zone === 2) {
      // North Stronghold perimeter
      x = rng.range(192 * TILE_SIZE, 224 * TILE_SIZE);
      y = rng.range(32 * TILE_SIZE, 66 * TILE_SIZE);
    } else {
      // South Stronghold perimeter
      x = rng.range(192 * TILE_SIZE, 224 * TILE_SIZE);
      y = rng.range(94 * TILE_SIZE, 128 * TILE_SIZE);
    }

    const hp = kind === DefUnitId.TorchTrooper ? 95 : 60;
    const id = this.defUnits.spawn(kind, x, y, hp, Math.PI, zone + 1);
    if (id !== -1) {
      this.defUnits.state[id] = DefUnitState.Patrol;
      this.defUnits.animPhase[id] = rng.range(0, 6.283185);
    }
    return id;
  }

  /**
   * Executes one full deterministic stress-benchmark tick:
   * - Spatial hash rebuilds for both Hive & Defenders
   * - Flow-field lookups via LRU cache
   * - 6-neighbor separation
   * - Staggered 1-in-4 target acquisition
   * - Movement + obstacle sliding + melee/turret combat
   * - Deterministic respawn to sustain target stress population
   */
  stepStressTick(): void {
    this.events.clear();
    const tick = ++this.tick;

    if (this.flowDirty) {
      this.flowCache.invalidateAll();
      this.flowDirty = false;
    }

    const hive = this.hive;
    const defUnits = this.defUnits;
    const defStructs = this.defStructs;
    const hiveHash = this.hiveHash;
    const defHash = this.defHash;
    const costGrid = this.costGrid;
    const events = this.events;

    // 1. Rebuild spatial hashes
    const hActive = hive.activeList;
    const hCount = hive.activeCount;
    const hx = hive.x;
    const hy = hive.y;
    hiveHash.rebuild(hActive, hCount, hx, hy);

    const dActive = defUnits.activeList;
    const dCount = defUnits.activeCount;
    const dxArr = defUnits.x;
    const dyArr = defUnits.y;
    defHash.rebuild(dActive, dCount, dxArr, dyArr);

    // 2. Resolve cached flow fields for active waves
    const waves = this.waves;
    const waveFields = this.waveFields;
    const wA = this.stressWaveA;
    const wB = this.stressWaveB;
    if (waves.active[wA]) {
      waveFields[wA] = this.flowCache.getOrCompute(
        (waves.targetX[wA] * INV_TILE) | 0,
        (waves.targetY[wA] * INV_TILE) | 0,
        costGrid,
        tick,
      );
    }
    if (waves.active[wB]) {
      waveFields[wB] = this.flowCache.getOrCompute(
        (waves.targetX[wB] * INV_TILE) | 0,
        (waves.targetY[wB] * INV_TILE) | 0,
        costGrid,
        tick,
      );
    }

    // 3. Hive update loop: staggered target scan, flow steering, 6-neighbor separation, combat
    const hPrevX = hive.prevX;
    const hPrevY = hive.prevY;
    const hVx = hive.vx;
    const hVy = hive.vy;
    const hHp = hive.hp;
    const hRot = hive.rot;
    const hStrain = hive.strain;
    const hWave = hive.waveId;
    const hAttackCd = hive.attackCd;
    const hAnim = hive.animPhase;
    const hHitFlash = hive.hitFlash;
    const hTargetKind = hive.targetKind;
    const hTargetIdx = hive.targetIdx;

    const hCellStart = hiveHash.cellStart;
    const hCellCount = hiveHash.cellCount;
    const hSorted = hiveHash.sortedIds;

    const defAlive = defUnits.alive;
    const defHp = defUnits.hp;
    const defHitFlash = defUnits.hitFlash;

    const dsAlive = defStructs.alive;
    const dsX = defStructs.x;
    const dsY = defStructs.y;
    const dsHp = defStructs.hp;
    const dsMaxHp = defStructs.maxHp;
    const dsHitFlash = defStructs.hitFlash;
    const shCount = this.stressStrongholdCount;
    const shIds = this.stressStrongholdIds;

    const deadDefScratch = this.deadDefScratch;
    const deadDefMark = this.deadDefMark;
    let deadDefCount = 0;

    for (let i = 0; i < hCount; i++) {
      const id = hActive[i];
      const ux = hx[id];
      const uy = hy[id];
      hPrevX[id] = ux;
      hPrevY[id] = uy;

      const cdNow = hAttackCd[id];
      if (cdNow > 0) hAttackCd[id] = cdNow - DT;
      const hfNow = hHitFlash[id];
      if (hfNow > 0) hHitFlash[id] = hfNow - DT;
      hAnim[id] += DT * 8;

      const strain = hStrain[id];
      const speed = STRESS_STRAIN_SPEED[strain];
      const rangeSq = STRESS_STRAIN_RANGE_SQ[strain];

      // Staggered 1-in-4 target acquisition
      if (((id + tick) & 3) === 0) {
        let tk = hTargetKind[id];
        let ti = hTargetIdx[id];
        let keep = false;

        if (tk === TargetKind.DefUnit && ti >= 0 && defAlive[ti] === 1) {
          const tdx = dxArr[ti] - ux;
          const tdy = dyArr[ti] - uy;
          if (tdx * tdx + tdy * tdy <= 128 * 128) {
            keep = true;
          }
        } else if (tk === TargetKind.DefStruct && ti >= 0 && dsAlive[ti] === 1) {
          const tdx = dsX[ti] - ux;
          const tdy = dsY[ti] - uy;
          if (tdx * tdx + tdy * tdy <= 140 * 140) {
            keep = true;
          }
        }

        if (!keep) {
          const foundDef = defHash.queryNearest(ux, uy, 96, dxArr, dyArr);
          if (foundDef !== -1) {
            hTargetKind[id] = TargetKind.DefUnit;
            hTargetIdx[id] = foundDef;
          } else {
            let foundStruct = -1;
            let bestS2 = 128 * 128;
            for (let s = 0; s < shCount; s++) {
              const sid = shIds[s];
              if (sid >= 0 && dsAlive[sid] === 1) {
                const sdx = dsX[sid] - ux;
                const sdy = dsY[sid] - uy;
                const sd2 = sdx * sdx + sdy * sdy;
                if (sd2 < bestS2) {
                  bestS2 = sd2;
                  foundStruct = sid;
                }
              }
            }
            if (foundStruct !== -1) {
              hTargetKind[id] = TargetKind.DefStruct;
              hTargetIdx[id] = foundStruct;
            } else {
              hTargetKind[id] = TargetKind.None;
              hTargetIdx[id] = -1;
            }
          }
        }
      }

      // Compute steering & perform melee/ranged attacks
      let steerX = 0;
      let steerY = 0;
      const tk = hTargetKind[id];
      const ti = hTargetIdx[id];

      if (tk === TargetKind.DefUnit && ti >= 0 && defAlive[ti] === 1) {
        const tdx = dxArr[ti] - ux;
        const tdy = dyArr[ti] - uy;
        const d2 = tdx * tdx + tdy * tdy;
        if (d2 <= rangeSq) {
          if (hAttackCd[id] <= 0) {
            hAttackCd[id] = STRESS_STRAIN_CD[strain];
            const rem = defHp[ti] - STRESS_STRAIN_DMG[strain];
            defHp[ti] = rem;
            defHitFlash[ti] = 0.12;
            if (rem <= 0 && deadDefMark[ti] === 0) {
              deadDefMark[ti] = 1;
              deadDefScratch[deadDefCount++] = ti;
            }
            if (events.count < 512) {
              events.push(
                strain === StrainId.Retcher ? VisualEventKind.AcidSpit : VisualEventKind.HiveBite,
                ux,
                uy,
                dxArr[ti],
                dyArr[ti],
                1,
                0xa855f7ff,
              );
            }
          }
        } else if (d2 > 0.01) {
          const inv = 1 / Math.sqrt(d2);
          steerX = tdx * inv;
          steerY = tdy * inv;
        }
      } else if (tk === TargetKind.DefStruct && ti >= 0 && dsAlive[ti] === 1) {
        const tdx = dsX[ti] - ux;
        const tdy = dsY[ti] - uy;
        const d2 = tdx * tdx + tdy * tdy;
        const structRange = Math.sqrt(rangeSq) + 28;
        if (d2 <= structRange * structRange) {
          if (hAttackCd[id] <= 0) {
            hAttackCd[id] = STRESS_STRAIN_CD[strain];
            const rem = dsHp[ti] - STRESS_STRAIN_DMG[strain];
            // Keep Strongholds alive during stress benchmark while still computing real damage
            dsHp[ti] = rem < dsMaxHp[ti] * 0.2 ? dsMaxHp[ti] * 0.5 : rem;
            dsHitFlash[ti] = 0.1;
          }
        } else if (d2 > 0.01) {
          const inv = 1 / Math.sqrt(d2);
          steerX = tdx * inv;
          steerY = tdy * inv;
        }
      } else {
        const field = waveFields[hWave[id]];
        if (field !== null) {
          let tx = ux <= 0 ? 0 : (ux * INV_TILE) | 0;
          if (tx >= MAP_W) tx = MAP_W - 1;
          let ty = uy <= 0 ? 0 : (uy * INV_TILE) | 0;
          if (ty >= MAP_H) ty = MAP_H - 1;
          const tIdx = ty * MAP_W + tx;
          steerX = field.dirX[tIdx] * INV_127;
          steerY = field.dirY[tIdx] * INV_127;
        }
      }

      // 6-neighbor capped spatial separation (center cell first, zero allocations)
      let sepX = 0;
      let sepY = 0;
      let cx = ux <= 0 ? 0 : (ux * INV_HASH_CELL) | 0;
      if (cx >= HASH_W) cx = HASH_W - 1;
      let cy = uy <= 0 ? 0 : (uy * INV_HASH_CELL) | 0;
      if (cy >= HASH_H) cy = HASH_H - 1;

      let pushed = 0;
      let checked = 0;
      const centerCell = cy * HASH_W + cx;
      const centerCnt = hCellCount[centerCell];
      if (centerCnt > 1) {
        const start = hCellStart[centerCell];
        const offset = centerCnt <= 6 ? 0 : (id + tick) % centerCnt;
        const limit = centerCnt < 9 ? centerCnt : 9;
        for (let k = 0; k < limit; k++) {
          let pos = offset + k;
          if (pos >= centerCnt) pos -= centerCnt;
          const oid = hSorted[start + pos];
          if (oid === id) continue;
          checked++;
          const ddx = ux - hx[oid];
          const ddy = uy - hy[oid];
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 > 0.001 && d2 < SEP_RADIUS_SQ) {
            const dist = Math.sqrt(d2);
            const w = (SEP_RADIUS - dist) / (dist * SEP_RADIUS);
            sepX += ddx * w;
            sepY += ddy * w;
            if (++pushed >= 6) break;
          }
          if (checked >= 8) break;
        }
      }

      if (pushed < 6 && checked < 8) {
        const yMin = cy > 0 ? cy - 1 : 0;
        const yMax = cy < HASH_H - 1 ? cy + 1 : HASH_H - 1;
        const xMin = cx > 0 ? cx - 1 : 0;
        const xMax = cx < HASH_W - 1 ? cx + 1 : HASH_W - 1;

        neighborLoop: for (let ny = yMin; ny <= yMax; ny++) {
          const rowBase = ny * HASH_W;
          for (let nx = xMin; nx <= xMax; nx++) {
            if (nx === cx && ny === cy) continue;
            const nCell = rowBase + nx;
            const nCnt = hCellCount[nCell];
            if (nCnt === 0) continue;
            const nStart = hCellStart[nCell];
            const nLimit = nCnt < 4 ? nCnt : 4;
            for (let k = 0; k < nLimit; k++) {
              const oid = hSorted[nStart + k];
              checked++;
              const ddx = ux - hx[oid];
              const ddy = uy - hy[oid];
              const d2 = ddx * ddx + ddy * ddy;
              if (d2 > 0.001 && d2 < SEP_RADIUS_SQ) {
                const dist = Math.sqrt(d2);
                const w = (SEP_RADIUS - dist) / (dist * SEP_RADIUS);
                sepX += ddx * w;
                sepY += ddy * w;
                if (++pushed >= 6) break neighborLoop;
              }
              if (checked >= 8) break neighborLoop;
            }
          }
        }
      }

      // Integrate velocity & clamp to passable world bounds
      let vx = steerX * speed + sepX * SEP_STRENGTH;
      let vy = steerY * speed + sepY * SEP_STRENGTH;
      const v2 = vx * vx + vy * vy;
      const maxSpd = speed * 1.15;
      if (v2 > maxSpd * maxSpd) {
        const inv = maxSpd / Math.sqrt(v2);
        vx *= inv;
        vy *= inv;
      }
      hVx[id] = vx;
      hVy[id] = vy;

      let nxPos = ux + vx * DT;
      let nyPos = uy + vy * DT;
      if (nxPos < 8) nxPos = 8;
      else if (nxPos > WORLD_W - 8) nxPos = WORLD_W - 8;
      if (nyPos < 8) nyPos = 8;
      else if (nyPos > WORLD_H - 8) nyPos = WORLD_H - 8;

      const ntx = (nxPos * INV_TILE) | 0;
      const nty = (nyPos * INV_TILE) | 0;
      const nCost = costGrid[nty * MAP_W + ntx];
      if (nCost >= FLOW_WALL_COST) {
        const curTx = (ux * INV_TILE) | 0;
        const curTy = (uy * INV_TILE) | 0;
        if (costGrid[curTy * MAP_W + ntx] < FLOW_WALL_COST) {
          nyPos = uy;
        } else if (costGrid[nty * MAP_W + curTx] < FLOW_WALL_COST) {
          nxPos = ux;
        } else {
          nxPos = ux;
          nyPos = uy;
        }
      }

      hx[id] = nxPos;
      hy[id] = nyPos;
      if (v2 > 4 && ((id + tick) & 1) === 0) {
        hRot[id] = Math.atan2(vy, vx);
      }
    }

    // 4. Defender units update & fire
    const dPrevX = defUnits.prevX;
    const dPrevY = defUnits.prevY;
    const dKind = defUnits.kind;
    const dRot = defUnits.rot;
    const dAttackCd = defUnits.attackCd;
    const dAnim = defUnits.animPhase;
    const dHomeX = defUnits.homeX;
    const dHomeY = defUnits.homeY;

    const deadHiveScratch = this.deadHiveScratch;
    const deadHiveMark = this.deadHiveMark;
    let deadHiveCount = 0;

    for (let i = 0; i < dCount; i++) {
      const id = dActive[i];
      if (deadDefMark[id] === 1) continue;
      const ux = dxArr[id];
      const uy = dyArr[id];
      dPrevX[id] = ux;
      dPrevY[id] = uy;

      const cd = dAttackCd[id];
      if (cd > 0) dAttackCd[id] = cd - DT;
      const hf = defHitFlash[id];
      if (hf > 0) defHitFlash[id] = hf - DT;
      dAnim[id] += DT * 5;

      const isTorch = dKind[id] === DefUnitId.TorchTrooper;
      const range = isTorch ? 92 : 168;
      const targetHive = hiveHash.queryNearest(ux, uy, range, hx, hy);
      if (targetHive !== -1) {
        dRot[id] = Math.atan2(hy[targetHive] - uy, hx[targetHive] - ux);
        if (dAttackCd[id] <= 0) {
          dAttackCd[id] = isTorch ? 0.55 : 0.48;
          const dmg = isTorch ? 22 : 14;
          const rem = hHp[targetHive] - dmg;
          hHp[targetHive] = rem;
          hHitFlash[targetHive] = 0.12;
          if (rem <= 0 && deadHiveMark[targetHive] === 0) {
            deadHiveMark[targetHive] = 1;
            deadHiveScratch[deadHiveCount++] = targetHive;
          }
          if (events.count < 512) {
            events.push(
              isTorch ? VisualEventKind.FlameCone : VisualEventKind.Tracer,
              ux,
              uy,
              hx[targetHive],
              hy[targetHive],
              1,
              isTorch ? 0xf97316ff : 0xfef08aff,
            );
          }
        }
      } else {
        // Gentle anchor return toward post
        const toHomeX = dHomeX[id] - ux;
        const toHomeY = dHomeY[id] - uy;
        if (toHomeX * toHomeX + toHomeY * toHomeY > 16) {
          const inv = 1 / Math.sqrt(toHomeX * toHomeX + toHomeY * toHomeY);
          dxArr[id] = ux + toHomeX * inv * 32 * DT;
          dyArr[id] = uy + toHomeY * inv * 32 * DT;
        }
      }
    }

    // 5. Defender structures (Strongholds & Redoubts) turret fire
    const dsActive = defStructs.activeList;
    const dsCount = defStructs.activeCount;
    const dsKind = defStructs.kind;
    const dsCd = defStructs.attackCd;
    const dsAim = defStructs.aimAngle;
    for (let i = 0; i < dsCount; i++) {
      const sid = dsActive[i];
      const k = dsKind[sid];
      if (k !== DefStructId.Stronghold && k !== DefStructId.Redoubt) continue;
      if (dsHitFlash[sid] > 0) dsHitFlash[sid] -= DT;
      if (dsCd[sid] > 0) {
        dsCd[sid] -= DT;
        continue;
      }
      const sx = dsX[sid];
      const sy = dsY[sid];
      const targetHive = hiveHash.queryNearest(sx, sy, 224, hx, hy);
      if (targetHive !== -1) {
        dsAim[sid] = Math.atan2(hy[targetHive] - sy, hx[targetHive] - sx);
        dsCd[sid] = k === DefStructId.Stronghold ? 0.25 : 0.4;
        const rem = hHp[targetHive] - 34;
        hHp[targetHive] = rem;
        hHitFlash[targetHive] = 0.14;
        if (rem <= 0 && deadHiveMark[targetHive] === 0) {
          deadHiveMark[targetHive] = 1;
          deadHiveScratch[deadHiveCount++] = targetHive;
        }
      }
    }

    // 6. Flush kills and respawn to maintain stress-test load
    for (let i = 0; i < deadHiveCount; i++) {
      const id = deadHiveScratch[i];
      deadHiveMark[id] = 0;
      hive.kill(id);
      this.stats.totalLost++;
      this.biomass += 0.5;
    }

    for (let i = 0; i < deadDefCount; i++) {
      const id = deadDefScratch[i];
      deadDefMark[id] = 0;
      defUnits.kill(id);
      this.stats.defendersConsumed++;
      this.biomass += 4;
      this.totalBiomassHarvested += 4;
    }

    while (hive.activeCount < this.stressTargetHive) {
      const id = this.spawnStressHiveUnit(true);
      if (id === -1) break;
      this.stats.totalSpawned++;
    }
    while (defUnits.activeCount < this.stressTargetDef) {
      const id = this.spawnStressDefUnit();
      if (id === -1) break;
    }

    this.willUsed = hive.activeCount;
    if (hive.activeCount > this.stats.peakSwarm) {
      this.stats.peakSwarm = hive.activeCount;
    }
  }

  /**
   * Advances simulation by one fixed 30Hz tick.
   */
  step(): void {
    const t0 = performance.now();
    if (this.stressMode) {
      this.stepStressTick();
    } else if (this.stepHook !== null) {
      this.stepHook(this);
    } else {
      this.events.clear();
      this.tick++;
      if (this.flowDirty) {
        this.flowCache.invalidateAll();
        this.flowDirty = false;
      }
      this.hiveHash.rebuild(this.hive.activeList, this.hive.activeCount, this.hive.x, this.hive.y);
      this.defHash.rebuild(
        this.defUnits.activeList,
        this.defUnits.activeCount,
        this.defUnits.x,
        this.defUnits.y,
      );
    }
    this.lastSimMs = performance.now() - t0;
  }

  /**
   * Fast deterministic FNV-1a 32-bit state hash across tick, economy, counts,
   * and quantized positions/HP of active Hive, Defender, and Structure pools.
   */
  computeStateHash(): number {
    let h = FNV_OFFSET;
    h = fnvMix(h, this.tick);
    h = fnvMix(h, Math.round(this.biomass * 100));
    h = fnvMix(h, Math.round(this.alarm * 100));
    h = fnvMix(h, this.hive.activeCount);
    h = fnvMix(h, this.defUnits.activeCount);
    h = fnvMix(h, this.hiveStructs.activeCount);
    h = fnvMix(h, this.defStructs.activeCount);

    const hive = this.hive;
    const hList = hive.activeList;
    const hCount = hive.activeCount;
    const hx = hive.x;
    const hy = hive.y;
    const hHp = hive.hp;
    const hStrain = hive.strain;
    const hState = hive.state;
    for (let i = 0; i < hCount; i++) {
      const id = hList[i];
      h = fnvMix(h, id);
      h = fnvMix(h, Math.round(hx[id] * 16));
      h = fnvMix(h, Math.round(hy[id] * 16));
      h = fnvMix(h, Math.round(hHp[id] * 16));
      h = fnvMix(h, (hStrain[id] << 4) | hState[id]);
    }

    const def = this.defUnits;
    const dList = def.activeList;
    const dCount = def.activeCount;
    const dx = def.x;
    const dy = def.y;
    const dHp = def.hp;
    const dKind = def.kind;
    const dState = def.state;
    for (let i = 0; i < dCount; i++) {
      const id = dList[i];
      h = fnvMix(h, id);
      h = fnvMix(h, Math.round(dx[id] * 16));
      h = fnvMix(h, Math.round(dy[id] * 16));
      h = fnvMix(h, Math.round(dHp[id] * 16));
      h = fnvMix(h, (dKind[id] << 4) | dState[id]);
    }

    const ds = this.defStructs;
    const dsList = ds.activeList;
    const dsCount = ds.activeCount;
    const dsHp = ds.hp;
    for (let i = 0; i < dsCount; i++) {
      const id = dsList[i];
      h = fnvMix(h, id);
      h = fnvMix(h, Math.round(dsHp[id] * 16));
    }

    return h >>> 0;
  }

  getTelemetry(): TelemetrySnapshot {
    return {
      tick: this.tick,
      simTimeSec: this.tick * DT,
      hiveCount: this.hive.activeCount,
      defUnitCount: this.defUnits.activeCount,
      defStructCount: this.defStructs.activeCount,
      hiveStructCount: this.hiveStructs.activeCount,
      willUsed: this.willUsed,
      willCap: this.willCap,
      biomass: this.biomass,
      alarm: this.alarm,
      flowCacheHits: this.flowCache.cacheHits,
      flowCacheMisses: this.flowCache.cacheMisses,
      lastSimMs: this.lastSimMs,
      peakSwarm: this.stats.peakSwarm,
    };
  }

  pushFeed(category: FeedCategory, text: string, speaker?: string, jammed?: boolean): void {
    this.feed.push({
      id: this.nextFeedId++,
      tick: this.tick,
      category,
      speaker,
      text,
      jammed,
    });
    if (this.feed.length > MAX_FEED_MESSAGES) {
      this.feed.splice(0, this.feed.length - MAX_FEED_MESSAGES);
    }
  }

  /** Records biomass spent this tick into the 5s rolling spend rate tracker. */
  recordSpend(amount: number): void {
    if (amount > 0) {
      this.spendBuckets[this.incomeBucketIdx] += amount;
    }
  }

  /** Records kill biomass gained this tick into the 5s rolling kills rate tracker. */
  recordKillIncome(amount: number): void {
    if (amount > 0) {
      this.killIncomeBuckets[this.incomeBucketIdx] += amount;
    }
  }

  /** Records Bloom death reclamation biomass into the 5s rolling reclamation rate tracker. */
  recordReclaimIncome(amount: number): void {
    if (amount > 0) {
      this.reclaimIncomeBuckets[this.incomeBucketIdx] += amount;
    }
  }
}
