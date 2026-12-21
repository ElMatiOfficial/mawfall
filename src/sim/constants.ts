export const TILE_SIZE = 16;
export const MAP_W = 256;
export const MAP_H = 160;
export const MAP_TILES = MAP_W * MAP_H; // 40,960
export const WORLD_W = MAP_W * TILE_SIZE; // 4,096
export const WORLD_H = MAP_H * TILE_SIZE; // 2,560

export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;

export const MAX_HIVE = 30_000;
export const MAX_DEF_UNITS = 3_000;
export const MAX_HIVE_STRUCTS = 512;
export const MAX_DEF_STRUCTS = 512;
export const MAX_PROJECTILES = 512;
export const MAX_DROPSHIPS = 32;
export const MAX_WAVES = 128;
export const MAX_VISUAL_EVENTS = 4_096;
export const MAX_BLOOM_MOTES = 2_000;

export const HASH_CELL_SIZE = 32;
export const HASH_W = Math.ceil(WORLD_W / HASH_CELL_SIZE); // 128
export const HASH_H = Math.ceil(WORLD_H / HASH_CELL_SIZE); // 80
export const HASH_CELLS = HASH_W * HASH_H; // 10,240

export const FLOW_CACHE_SIZE = 16;
export const FLOW_IMPASSABLE = 255;
export const FLOW_WALL_COST = 35;

export const BLOOM_THRESHOLD = 128; // bloom byte >= 128 counts as active Bloom

export const TerrainId = {
  Meadow: 0,
  Field: 1,
  Orchard: 2,
  Forest: 3,
  Water: 4,
  Soil: 5,
  Snow: 6,
  Ice: 7,
  Rock: 8,
  Taiga: 9,
  KrillLake: 10,
  Glass: 11,
  Dune: 12,
  ChimeCoral: 13,
  Oasis: 14,
  Bridge: 15,
} as const;
export type TerrainType = (typeof TerrainId)[keyof typeof TerrainId];

export const StrainId = {
  Skitterling: 0,
  Scythejaw: 1,
  Retcher: 2,
  Bulwark: 3,
  Murmur: 4,
  Delver: 5,
  Cantor: 6,
} as const;
export type StrainType = (typeof StrainId)[keyof typeof StrainId];
export const STRAIN_COUNT = 7;

export const HiveStructId = {
  Broodheart: 0,
  BirthingPit: 1,
  GutPool: 2,
  ChoirSpire: 3,
  Breach: 4,
} as const;
export type HiveStructType = (typeof HiveStructId)[keyof typeof HiveStructId];

export const DefUnitId = {
  Militia: 0,
  TorchTrooper: 1,
  Gracer: 2,
} as const;
export type DefUnitType = (typeof DefUnitId)[keyof typeof DefUnitId];

export const DefStructId = {
  Stronghold: 0,
  Redoubt: 1,
  Mortar: 2,
  Flak: 3,
  Glasslance: 4,
  Rampart: 5,
  Gate: 6,
  ShieldMast: 7,
  Uplink: 8,
  ScorchSilo: 9,
  LandingPad: 10,
} as const;
export type DefStructType = (typeof DefStructId)[keyof typeof DefStructId];

export const DamageType = {
  Kinetic: 0,
  Thermal: 1,
  Explosive: 2,
  Energy: 3,
  Cold: 4,
} as const;
export type DamageKind = (typeof DamageType)[keyof typeof DamageType];
export const DAMAGE_TYPE_COUNT = 5;

export const HiveUnitState = {
  Muster: 0,
  March: 1,
  Charge: 2,
  Engage: 3,
  Recall: 4,
  Burrowed: 5,
} as const;
export type HiveUnitStateKind = (typeof HiveUnitState)[keyof typeof HiveUnitState];

export const DefUnitState = {
  Idle: 0,
  Patrol: 1,
  Garrison: 2,
  Sortie: 3,
  BurnBloom: 4,
  Graze: 5,
  Flee: 6,
} as const;
export type DefUnitStateKind = (typeof DefUnitState)[keyof typeof DefUnitState];

export const VisualEventKind = {
  Tracer: 0,
  AcidSpit: 1,
  MuzzleFlash: 2,
  FlameCone: 3,
  GlassBeam: 4,
  Splat: 5,
  SpawnSquirt: 6,
  Eruption: 7,
  ScorchBlast: 8,
  StructCollapse: 9,
  MortarExplosion: 10,
  FlakBurst: 11,
  ReleasePulse: 12,
  CantorPulse: 13,
  MoteSpawn: 14,
  SeedImpact: 15,
  ShieldHit: 16,
  HiveBite: 17,
} as const;
export type VisualEventType = (typeof VisualEventKind)[keyof typeof VisualEventKind];

export const ProjectileKind = {
  MortarShell: 0,
  ScorchMissile: 1,
  SeedCyst: 2,
} as const;
export type ProjectileType = (typeof ProjectileKind)[keyof typeof ProjectileKind];
