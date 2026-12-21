import {
  DefStructId,
  HiveStructId,
  HiveUnitState,
  ProjectileKind,
  StrainId,
  WORLD_H,
  WORLD_W,
} from '../sim/constants';
import type { SimWorld } from '../sim/world';
import {
  AtlasManager,
  DEF_STRUCT_FRAMES,
  DEF_UNIT_FRAMES,
  DELVER_BURROW_FRAMES,
  DROPSHIP_FRAMES,
  HIVE_STRAIN_FRAMES,
  HIVE_STRUCT_FRAMES,
  MARKER_MUSTER_FLAG,
  MARKER_TARGET_MARK,
  SEED_CYST_FRAMES,
} from './atlas';
import { BloomRenderer } from './bloomShader';
import { Camera } from './camera';
import { FxSystem, type LandingZoneMarker, type PlacementGhostState } from './fx';
import { SpriteBatcher } from './layers';
import { getLodGlowAlpha, getLodSpriteAlpha, LodTideRenderer } from './lod';
import { bakeTerrainCanvas } from './terrainBaker';

export type { LandingZoneMarker, PlacementGhostState };

// Preallocated LOD color/size lookup tables indexed by StrainId (0..6)
const HIVE_LOD_R = new Float32Array([1.0, 1.0, 0.843, 0.88, 0.86, 0.624, 1.0]);
const HIVE_LOD_G = new Float32Array([0.18, 0.36, 1.0, 0.85, 0.45, 0.902, 0.24]);
const HIVE_LOD_B = new Float32Array([0.533, 0.66, 0.227, 0.78, 1.0, 0.831, 0.62]);
const HIVE_LOD_CORE = new Float32Array([2.2, 2.6, 2.8, 4.4, 2.5, 3.2, 6.0]);
const HIVE_LOD_HALO = new Float32Array([8.5, 9.5, 10.0, 14.5, 9.2, 11.2, 22.0]);

// Preallocated LOD color/size lookup tables indexed by DefUnitId (0..2)
const DEF_LOD_R = new Float32Array([1.0, 1.0, 0.62]);
const DEF_LOD_G = new Float32Array([0.69, 0.478, 0.90]);
const DEF_LOD_B = new Float32Array([0.125, 0.102, 0.80]);
const DEF_LOD_CORE = new Float32Array([2.4, 2.8, 2.4]);
const DEF_LOD_HALO = new Float32Array([8.0, 9.5, 7.5]);

function isRotatingDefStruct(kind: number): boolean {
  return (
    kind === DefStructId.Redoubt ||
    kind === DefStructId.Flak ||
    kind === DefStructId.Glasslance ||
    kind === DefStructId.Mortar
  );
}

export class GameRenderer {
  readonly canvas: HTMLCanvasElement;
  readonly camera: Camera;
  readonly webglSupported: boolean;

  lastRenderMs = 0;

  private readonly gl: WebGL2RenderingContext | null;
  private readonly atlas: AtlasManager | null = null;
  private readonly bloom: BloomRenderer | null = null;
  private readonly sprites: SpriteBatcher | null = null;
  private readonly lod: LodTideRenderer | null = null;
  private readonly fx: FxSystem | null = null;

  private _reduceMotion = false;
  private elapsedSec = 0;
  private dpr = 1;
  private cssW = 1280;
  private cssH = 720;
  private resizeObserver: ResizeObserver | null = null;
  private landingZones: readonly LandingZoneMarker[] | undefined = undefined;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, atlasUrl?: string) {
    this.canvas = canvas;
    const rect = canvas.getBoundingClientRect();
    this.cssW = Math.max(1, Math.round(rect.width || window.innerWidth || 1280));
    this.cssH = Math.max(1, Math.round(rect.height || window.innerHeight || 720));
    this.camera = new Camera(this.cssW, this.cssH);

    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      this.gl = null;
      this.webglSupported = false;
      this.renderFallback2D();
      return;
    }

    this.gl = gl;
    this.webglSupported = true;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);

    this.atlas = new AtlasManager(gl, atlasUrl);
    this.bloom = new BloomRenderer(gl);
    this.sprites = new SpriteBatcher(gl);
    this.lod = new LodTideRenderer(gl);
    this.fx = new FxSystem(gl);

    this.resize();

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        if (!this.destroyed) this.resize();
      });
      this.resizeObserver.observe(canvas);
    }
  }

  get reduceMotion(): boolean {
    return this._reduceMotion;
  }

  set reduceMotion(value: boolean) {
    this._reduceMotion = value;
    this.camera.reduceMotion = value;
    if (this.fx) this.fx.reduceMotion = value;
  }

  get atlasReady(): Promise<void> {
    return this.atlas ? this.atlas.ready : Promise.resolve();
  }

  setLandingZones(zones: readonly LandingZoneMarker[] | undefined): void {
    this.landingZones = zones;
  }

  resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || this.canvas.clientWidth || window.innerWidth || 1280));
    const h = Math.max(1, Math.round(rect.height || this.canvas.clientHeight || window.innerHeight || 720));
    const dpr = Math.min(typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1, 2);

    const targetW = Math.max(1, Math.round(w * dpr));
    const targetH = Math.max(1, Math.round(h * dpr));

    if (this.canvas.width !== targetW || this.canvas.height !== targetH || this.cssW !== w || this.cssH !== h) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.cssW = w;
      this.cssH = h;
      this.dpr = dpr;
      this.camera.setViewport(w, h);
    }

    if (this.gl) {
      this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  private renderFallback2D(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    this.canvas.width = this.cssW;
    this.canvas.height = this.cssH;
    ctx.fillStyle = '#0A0E10';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    ctx.fillStyle = '#FF2E88';
    ctx.font = '600 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('MAWFALL requires WebGL2', this.cssW * 0.5, this.cssH * 0.5 - 12);
    ctx.fillStyle = '#EDE6D6';
    ctx.font = '14px sans-serif';
    ctx.fillText(
      'Hardware-accelerated WebGL2 is unavailable in this browser context.',
      this.cssW * 0.5,
      this.cssH * 0.5 + 18
    );
  }

  /** Bake planet terrain texture & reset transient FX buffers when entering a new planet. */
  onPlanetLoaded(world: SimWorld): void {
    if (!this.gl || !this.bloom || !this.fx) return;
    const terrainCanvas = bakeTerrainCanvas(
      world.planetId,
      world.terrain,
      world.floraMax,
      world.seed
    );
    this.bloom.setTerrainCanvas(terrainCanvas);
    this.bloom.markDirty();
    this.fx.reset();
    this.camera.focusOn(WORLD_W * 0.5, WORLD_H * 0.5, 0.52, true);
  }

  /** Optional per-tick visual event consumer when stepping multiple ticks per frame (2x/3x speed). */
  consumeEvents(world: SimWorld): void {
    if (!this.fx) return;
    this.fx.consumeEvents(world, this.camera);
  }

  render(
    world: SimWorld,
    alpha: number,
    dt: number,
    ghostState?: PlacementGhostState | null,
    selectedStructId?: number | null,
    hoveredDefStructId?: number | null,
    landingZones?: readonly LandingZoneMarker[]
  ): void {
    if (this.destroyed || !this.gl || !this.bloom || !this.sprites || !this.lod || !this.fx || !this.atlas) {
      return;
    }

    const tStart = performance.now();
    const safeDt = dt < 0 ? 0 : dt > 0.1 ? 0.1 : dt;
    const clampedAlpha = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
    this.elapsedSec += safeDt;
    const timeSec = this.elapsedSec;

    // Keep viewport synced if layout resized before observer fired
    const rectW = this.canvas.clientWidth;
    const rectH = this.canvas.clientHeight;
    if (rectW > 0 && rectH > 0 && (rectW !== this.cssW || rectH !== this.cssH)) {
      this.resize();
    }

    this.camera.update(safeDt);
    this.fx.consumeEvents(world, this.camera);
    this.fx.update(safeDt, world);

    const gl = this.gl;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);

    // Clear outer void with conquest-shifted cosmic violet-black
    const conq = Math.max(0, Math.min(1, world.conquestProgress));
    gl.clearColor(
      0.031 + conq * 0.085,
      0.043 + conq * 0.020,
      0.055 + conq * 0.080,
      1.0
    );
    gl.clear(gl.COLOR_BUFFER_BIT);

    // 1. Terrain + Living Bloom Shader + Consumed Desaturation + Ash + Conquest Atmosphere
    this.bloom.updateBloomData(
      world.tick,
      world.bloom,
      world.flora,
      world.floraMax,
      world.ashTimer,
      world.bloomSourceDist,
      world.gutBoost,
      world.hushMask
    );
    this.bloom.render(this.camera, timeSec, conq, Math.max(0, Math.min(1, world.alarm * 0.01)));

    // 2. Ground FX Pass (Hush rings, Mortar/Scorch warning shadows, Placement preview radii, Landing zones, Muster/Target rings)
    this.fx.renderGroundPass(
      this.camera,
      world,
      timeSec,
      ghostState,
      selectedStructId,
      hoveredDefStructId,
      landingZones ?? this.landingZones
    );

    // 3. Pack all Instanced Atlas Sprites into ONE GPU upload, drawn in crisp back-to-front sub-layers
    const batch = this.sprites;
    batch.beginFrame();

    const bounds = this.camera.getVisibleBounds();
    const zoom = this.camera.zoom;
    const spriteUnitAlpha = getLodSpriteAlpha(zoom);
    const lodGlowAlpha = getLodGlowAlpha(zoom);

    // Sub-layer 3a: Sinking splat decals (no shadow)
    const decalStart = batch.getInstanceCount();
    this.fx.pushDecalsToBatcher(batch, bounds);
    const decalCount = batch.getInstanceCount() - decalStart;

    // Sub-layer 3b: Structures (Hive + Defender + Placement Ghost)
    const structStart = batch.getInstanceCount();
    this.packStructures(world, batch, bounds, timeSec, ghostState);
    const structCount = batch.getInstanceCount() - structStart;

    // Sub-layer 3c: Ground Units (interpolated, frustum-culled)
    const groundStart = batch.getInstanceCount();
    this.packGroundUnits(world, batch, bounds, clampedAlpha, spriteUnitAlpha);
    const groundCount = batch.getInstanceCount() - groundStart;

    // Sub-layer 3d: Air Units (Murmurs + Dropships + Seed-Cysts, elevated cast shadow)
    const airStart = batch.getInstanceCount();
    this.packAirUnits(world, batch, bounds, clampedAlpha, spriteUnitAlpha, timeSec);
    const airCount = batch.getInstanceCount() - airStart;

    // Sub-layer 3e: World Markers (Muster flag & Wave target mark)
    const markerStart = batch.getInstanceCount();
    if (world.phase === 'play' || world.phase === 'silence') {
      const mf = MARKER_MUSTER_FLAG;
      const sway = Math.sin(timeSec * 3.6) * 0.08;
      batch.push(
        world.musterX,
        world.musterY - mf.worldH * 0.25,
        sway,
        mf.worldW,
        mf.worldH,
        mf.u0,
        mf.v0,
        mf.u1,
        mf.v1,
        0.95,
        0,
        0
      );

      const tm = MARKER_TARGET_MARK;
      const spin = timeSec * 0.65;
      batch.push(
        world.targetX,
        world.targetY,
        spin,
        tm.worldW,
        tm.worldH,
        tm.u0,
        tm.v0,
        tm.u1,
        tm.v1,
        0.95,
        0,
        0
      );
    }
    const markerCount = batch.getInstanceCount() - markerStart;

    // Single GPU buffer transfer for every sprite layer
    batch.upload();
    const atlasTex = this.atlas.texture;

    batch.drawRange(decalStart, decalCount, atlasTex, this.camera, timeSec, conq, false);
    batch.drawRange(structStart, structCount, atlasTex, this.camera, timeSec, conq, true, 4.5, 5.5);
    batch.drawRange(groundStart, groundCount, atlasTex, this.camera, timeSec, conq, true, 2.5, 3.0);
    batch.drawRange(airStart, airCount, atlasTex, this.camera, timeSec, conq, true, 11.0, 14.0);
    batch.drawRange(markerStart, markerCount, atlasTex, this.camera, timeSec, conq, false);

    // 4. <0.5x Zoom Liquid-Tide Additive Glow LOD Pass
    if (lodGlowAlpha > 0.005) {
      this.packAndDrawLodTide(world, bounds, clampedAlpha, lodGlowAlpha, timeSec);
    }

    // 5. Over-Unit Combat FX, Motes, Hex Shield Domes, Beams, Arcs & Structure Health Bars
    this.fx.renderOverPass(this.camera, world, timeSec);

    const frameMs = performance.now() - tStart;
    this.lastRenderMs = this.lastRenderMs === 0 ? frameMs : this.lastRenderMs * 0.85 + frameMs * 0.15;
  }

  private packStructures(
    world: SimWorld,
    batch: SpriteBatcher,
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    timeSec: number,
    ghostState?: PlacementGhostState | null
  ): void {
    const pad = 96;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // Hive Structures
    const hs = world.hiveStructs;
    const hList = hs.activeList;
    const hCount = hs.activeCount;
    const beatPhase = Math.sin((timeSec * Math.PI * 2) / 1.2);
    const beatFrame = ((timeSec / 0.6) | 0) & 1;

    for (let i = 0; i < hCount; i++) {
      const id = hList[i];
      const x = hs.x[id];
      const y = hs.y[id];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const kind = hs.kind[id];
      const strip = HIVE_STRUCT_FRAMES[kind];
      if (!strip) continue;

      let frameIdx = 0;
      let scale = 1.0;
      if (kind === HiveStructId.Broodheart) {
        frameIdx = beatFrame;
        scale = 1.0 + beatPhase * 0.035;
      } else if (kind === HiveStructId.BirthingPit) {
        frameIdx = hs.pulseTimer[id] > 0.05 ? 1 : 0;
        scale = hs.pulseTimer[id] > 0.05 ? 1.06 : 1.0;
      } else if (kind === HiveStructId.GutPool) {
        frameIdx = (((timeSec * 2.4 + id) | 0) & 1);
      } else if (kind === HiveStructId.ChoirSpire) {
        frameIdx = (((timeSec * 1.8 + id) | 0) & 1);
        scale = hs.upgraded[id] > 0 ? 1.12 : 1.0;
      } else {
        frameIdx = (((timeSec * 1.5 + id) | 0) & 1);
      }

      const f = strip[frameIdx] ?? strip[0];
      const flash = hs.hitFlash[id] > 0 ? Math.min(1, hs.hitFlash[id] * 8) : 0;
      const yOffset = kind === HiveStructId.ChoirSpire ? -f.worldH * 0.25 : 0;
      batch.push(
        x,
        y + yOffset,
        0,
        f.worldW * scale,
        f.worldH * scale,
        f.u0,
        f.v0,
        f.u1,
        f.v1,
        1.0,
        flash,
        1.0
      );
    }

    // Defender Structures
    const ds = world.defStructs;
    const dList = ds.activeList;
    const dCount = ds.activeCount;
    const alarmArmed = world.alarm >= 75;

    for (let i = 0; i < dCount; i++) {
      const id = dList[i];
      const x = ds.x[id];
      const y = ds.y[id];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const kind = ds.kind[id];
      const strip = DEF_STRUCT_FRAMES[kind];
      if (!strip) continue;

      let frameIdx = 0;
      if (kind === DefStructId.Gate) {
        frameIdx = ds.gateOpen[id] > 0 ? 1 : 0;
      } else if (kind === DefStructId.ScorchSilo) {
        frameIdx = alarmArmed ? 1 : 0;
      } else if (kind === DefStructId.Uplink) {
        frameIdx = ds.jammed[id] > 0 ? 1 : (((timeSec * 2.0 + id) | 0) & 1);
      } else if (kind === DefStructId.ShieldMast) {
        frameIdx = (((timeSec * 2.5 + id) | 0) & 1);
      } else if (isRotatingDefStruct(kind)) {
        frameIdx = ds.attackCd[id] > 0.01 && ds.attackCd[id] < 0.14 ? 1 : 0;
      }

      const f = strip[frameIdx] ?? strip[0];
      const rot = isRotatingDefStruct(kind) ? ds.aimAngle[id] : 0;
      const flash = ds.hitFlash[id] > 0 ? Math.min(1, ds.hitFlash[id] * 8) : 0;
      const yOffset = kind === DefStructId.Uplink ? -8 : 0;
      batch.push(x, y + yOffset, rot, f.worldW, f.worldH, f.u0, f.v0, f.u1, f.v1, 1.0, flash, 0.0);
    }

    // Placement Ghost Sprite Preview
    if (ghostState) {
      const strip = HIVE_STRUCT_FRAMES[ghostState.structType];
      if (strip) {
        const f = strip[0];
        const yOffset = ghostState.structType === HiveStructId.ChoirSpire ? -f.worldH * 0.25 : 0;
        batch.push(
          ghostState.worldX,
          ghostState.worldY + yOffset,
          0,
          f.worldW,
          f.worldH,
          f.u0,
          f.v0,
          f.u1,
          f.v1,
          0.74,
          0,
          ghostState.valid ? -1.0 : -2.0
        );
      }
    }
  }

  private packGroundUnits(
    world: SimWorld,
    batch: SpriteBatcher,
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    alpha: number,
    spriteUnitAlpha: number
  ): void {
    const pad = 48;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // Hive ground units
    const hive = world.hive;
    const hList = hive.activeList;
    const hCount = hive.activeCount;
    const hx = hive.x;
    const hy = hive.y;
    const hpx = hive.prevX;
    const hpy = hive.prevY;
    const hRot = hive.rot;
    const hStrain = hive.strain;
    const hState = hive.state;
    const hAnim = hive.animPhase;
    const hFlash = hive.hitFlash;

    for (let i = 0; i < hCount; i++) {
      const id = hList[i];
      const strain = hStrain[id];
      if (strain === StrainId.Murmur) continue; // rendered in Air layer

      const isCantor = strain === StrainId.Cantor;
      if (!isCantor && spriteUnitAlpha <= 0.02) continue;

      const x = hpx[id] + (hx[id] - hpx[id]) * alpha;
      const y = hpy[id] + (hy[id] - hpy[id]) * alpha;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const frameIdx = (hAnim[id] | 0) & 3;
      const burrowed = strain === StrainId.Delver && hState[id] === HiveUnitState.Burrowed;
      const f = burrowed
        ? DELVER_BURROW_FRAMES[frameIdx]
        : HIVE_STRAIN_FRAMES[strain][frameIdx];

      const flash = hFlash[id] > 0 ? Math.min(1, hFlash[id] * 8) : 0;
      const unitAlpha = isCantor ? 1.0 : spriteUnitAlpha;
      const sheen = burrowed ? 0.0 : 1.0;

      batch.push(
        x,
        y,
        hRot[id],
        f.worldW,
        f.worldH,
        f.u0,
        f.v0,
        f.u1,
        f.v1,
        unitAlpha,
        flash,
        sheen
      );
    }

    // Defender ground units
    if (spriteUnitAlpha <= 0.02) return;
    const def = world.defUnits;
    const dList = def.activeList;
    const dCount = def.activeCount;
    const dx = def.x;
    const dy = def.y;
    const dpx = def.prevX;
    const dpy = def.prevY;
    const dRot = def.rot;
    const dKind = def.kind;
    const dAnim = def.animPhase;
    const dFlash = def.hitFlash;

    for (let i = 0; i < dCount; i++) {
      const id = dList[i];
      const x = dpx[id] + (dx[id] - dpx[id]) * alpha;
      const y = dpy[id] + (dy[id] - dpy[id]) * alpha;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const kind = dKind[id];
      const strip = DEF_UNIT_FRAMES[kind];
      if (!strip) continue;
      const f = strip[(dAnim[id] | 0) & 1];
      const flash = dFlash[id] > 0 ? Math.min(1, dFlash[id] * 8) : 0;

      batch.push(
        x,
        y,
        dRot[id],
        f.worldW,
        f.worldH,
        f.u0,
        f.v0,
        f.u1,
        f.v1,
        spriteUnitAlpha,
        flash,
        0.0
      );
    }
  }

  private packAirUnits(
    world: SimWorld,
    batch: SpriteBatcher,
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    alpha: number,
    spriteUnitAlpha: number,
    timeSec: number
  ): void {
    const pad = 72;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // 1. Murmur flyers
    if (spriteUnitAlpha > 0.02) {
      const hive = world.hive;
      const hList = hive.activeList;
      const hCount = hive.activeCount;
      const hx = hive.x;
      const hy = hive.y;
      const hpx = hive.prevX;
      const hpy = hive.prevY;
      const hRot = hive.rot;
      const hStrain = hive.strain;
      const hAnim = hive.animPhase;
      const hFlash = hive.hitFlash;
      const murmurStrip = HIVE_STRAIN_FRAMES[StrainId.Murmur];

      for (let i = 0; i < hCount; i++) {
        const id = hList[i];
        if (hStrain[id] !== StrainId.Murmur) continue;
        const x = hpx[id] + (hx[id] - hpx[id]) * alpha;
        const y = hpy[id] + (hy[id] - hpy[id]) * alpha;
        if (x < minX || x > maxX || y < minY || y > maxY) continue;

        const f = murmurStrip[((hAnim[id] * 1.6) | 0) & 3];
        const flash = hFlash[id] > 0 ? Math.min(1, hFlash[id] * 8) : 0;
        batch.push(
          x,
          y,
          hRot[id],
          f.worldW,
          f.worldH,
          f.u0,
          f.v0,
          f.u1,
          f.v1,
          spriteUnitAlpha,
          flash,
          1.0
        );
      }
    }

    // 2. Compact VTOL Dropships (always visible at every zoom)
    const ships = world.dropships;
    for (let i = 0; i < ships.activeCount; i++) {
      const id = ships.activeList[i];
      const x = ships.x[id];
      const y = ships.y[id];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const phase = ships.phase[id];
      const rot =
        phase < 1.5
          ? Math.atan2(ships.padY[id] - ships.startY[id], ships.padX[id] - ships.startX[id])
          : Math.atan2(ships.startY[id] - ships.padY[id], ships.startX[id] - ships.padX[id]);
      const altScale = phase === 1 ? 0.96 : 1.0 + Math.sin(ships.progress[id] * Math.PI) * 0.14;
      const f = DROPSHIP_FRAMES[((timeSec * 8 + id) | 0) & 1];

      batch.push(
        x,
        y,
        rot,
        f.worldW * altScale,
        f.worldH * altScale,
        f.u0,
        f.v0,
        f.u1,
        f.v1,
        1.0,
        0,
        0.0
      );
    }

    // 3. Streaking Seed-Cysts during Landing
    const proj = world.projectiles;
    for (let i = 0; i < proj.activeCount; i++) {
      const id = proj.activeList[i];
      if (proj.kind[id] !== ProjectileKind.SeedCyst) continue;
      const p = Math.max(0, Math.min(1, proj.progress[id]));
      const x0 = proj.startX[id];
      const y0 = proj.startY[id];
      const x1 = proj.targetX[id];
      const y1 = proj.targetY[id];
      const cx = x0 + (x1 - x0) * p;
      const cy = y0 + (y1 - y0) * p - 4 * p * (1 - p) * 240;
      // seed_cyst nose points +Y in atlas; subtract PI/2 to align nose along velocity vector
      const rot = Math.atan2(y1 - y0 + (8 * p - 4) * 240, x1 - x0) - Math.PI * 0.5;
      const f = SEED_CYST_FRAMES[((timeSec * 12 + id) | 0) & 1];

      batch.push(cx, cy, rot, f.worldW, f.worldH, f.u0, f.v0, f.u1, f.v1, 1.0, 0, 1.0);
    }
  }

  private packAndDrawLodTide(
    world: SimWorld,
    bounds: { minX: number; minY: number; maxX: number; maxY: number },
    alpha: number,
    lodGlowAlpha: number,
    timeSec: number
  ): void {
    const lod = this.lod;
    if (!lod) return;
    lod.begin();

    const pad = 64;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // Pack all active Hive units into additive liquid-tide glow points
    const hive = world.hive;
    const hList = hive.activeList;
    const hCount = hive.activeCount;
    const hx = hive.x;
    const hy = hive.y;
    const hpx = hive.prevX;
    const hpy = hive.prevY;
    const hStrain = hive.strain;
    const hAnim = hive.animPhase;

    for (let i = 0; i < hCount; i++) {
      const id = hList[i];
      const x = hpx[id] + (hx[id] - hpx[id]) * alpha;
      const y = hpy[id] + (hy[id] - hpy[id]) * alpha;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const s = hStrain[id];
      lod.push(
        x,
        y,
        HIVE_LOD_CORE[s],
        HIVE_LOD_HALO[s],
        HIVE_LOD_R[s],
        HIVE_LOD_G[s],
        HIVE_LOD_B[s],
        hAnim[id]
      );
    }

    // Pack Defender units as crisp warm amber/cyan specks against the magenta tide
    const def = world.defUnits;
    const dList = def.activeList;
    const dCount = def.activeCount;
    const dx = def.x;
    const dy = def.y;
    const dpx = def.prevX;
    const dpy = def.prevY;
    const dKind = def.kind;
    const dAnim = def.animPhase;

    for (let i = 0; i < dCount; i++) {
      const id = dList[i];
      const x = dpx[id] + (dx[id] - dpx[id]) * alpha;
      const y = dpy[id] + (dy[id] - dpy[id]) * alpha;
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const k = dKind[id];
      lod.push(
        x,
        y,
        DEF_LOD_CORE[k],
        DEF_LOD_HALO[k],
        DEF_LOD_R[k],
        DEF_LOD_G[k],
        DEF_LOD_B[k],
        dAnim[id]
      );
    }

    lod.flush(this.camera, lodGlowAlpha, timeSec);
  }

  getDevicePixelRatio(): number {
    return this.dpr;
  }

  destroy(): void {
    this.destroyed = true;
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    this.atlas?.destroy();
    this.bloom?.destroy();
    this.sprites?.destroy();
    this.lod?.destroy();
    this.fx?.destroy();
  }
}
