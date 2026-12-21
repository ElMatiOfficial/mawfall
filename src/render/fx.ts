import { DEF_STRUCTURES } from '../data/defenders';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import {
  BLOOM_THRESHOLD,
  DefStructId,
  HiveStructId,
  MAP_H,
  MAP_W,
  MAX_BLOOM_MOTES,
  ProjectileKind,
  StrainId,
  TILE_SIZE,
  VisualEventKind,
  type DefStructType,
  type HiveStructType,
} from '../sim/constants';
import type { SimWorld } from '../sim/world';
import { DECAL_SPLAT_ACID, DECAL_SPLAT_HIVE } from './atlas';
import type { Camera, CameraBounds } from './camera';
import type { SpriteBatcher } from './layers';

export interface PlacementGhostState {
  structType: HiveStructType;
  worldX: number;
  worldY: number;
  valid: boolean;
  footprint: number; // tiles
  bloomRadius: number; // tiles
  hushRadius: number; // tiles
  gutRadius: number; // tiles
}

export interface LandingZoneMarker {
  id: string;
  name: string;
  worldX: number;
  worldY: number;
  hovered?: boolean;
  selected?: boolean;
  danger?: 'Safe' | 'Moderate' | 'Hot';
}

const MAX_DECALS = 4_000;
const MAX_LINES = 2_048;
const MAX_ARCS = 1_024;
const MAX_CONES = 512;
const MAX_RINGS = 512;
const MAX_SPARKS = 4_096;

const MAX_FX_VERTS = 120_000; // 20,000 quads per pass
const FLOATS_PER_VERT = 10;
const STRIDE_BYTES = FLOATS_PER_VERT * 4;

const FX_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec4 aColor;
layout(location = 2) in vec4 aParam; // u, v, mode, thickness

uniform mat3 uViewProj;

out vec4 vColor;
out vec4 vParam;

void main() {
  vColor = aColor;
  vParam = aParam;
  vec3 clip = uViewProj * vec3(aPos, 1.0);
  gl_Position = vec4(clip.xy, 0.0, 1.0);
}
`;

const FX_FRAG = `#version 300 es
precision highp float;

in vec4 vColor;
in vec4 vParam;

uniform float uTime;

out vec4 fragColor;

void main() {
  vec2 uv = vParam.xy;
  float mode = vParam.z;
  float thick = vParam.w;
  vec4 col = vColor;

  if (mode < 0.5) {
    // Mode 0: Crisp solid quad (health bars, plates)
    fragColor = col;
    return;
  }

  if (mode < 1.5) {
    // Mode 1: Soft glowing circle / disc (motes, flashes, shadows, cores)
    float r2 = dot(uv, uv);
    if (r2 >= 1.0) discard;
    float r = sqrt(r2);
    float edge = mix(exp(-r2 * 4.2) * (1.0 - r2), 1.0 - smoothstep(0.68, 1.0, r), clamp(thick, 0.0, 1.0));
    // Hot core highlight for bright particles
    vec3 rgb = mix(col.rgb, vec3(1.0, 0.94, 0.96), exp(-r2 * 14.0) * 0.45 * (1.0 - clamp(thick, 0.0, 1.0)));
    fragColor = vec4(rgb, col.a * edge);
    return;
  }

  if (mode < 2.5) {
    // Mode 2: Anti-aliased ring (Hush, Scorch, Eruption, Release, Placement radii, Reticle)
    float r = length(uv);
    if (r > 1.0) discard;
    float w = max(abs(thick), 0.015);
    float center = 1.0 - w * 0.5;
    float dist = abs(r - center);
    float ring = 1.0 - smoothstep(w * 0.25, w * 0.55, dist);
    // Optional faint inner fill if thick < 0
    float innerFill = thick < 0.0 ? (1.0 - smoothstep(0.0, 1.0, r)) * 0.14 : 0.0;
    float a = clamp(ring + innerFill, 0.0, 1.0) * col.a;
    if (a < 0.005) discard;
    fragColor = vec4(col.rgb, a);
    return;
  }

  if (mode < 3.5) {
    // Mode 3: Hexagonal Shield Mast Dome (#7FD4FF energy hex grid + Fresnel rim)
    float r = length(uv);
    if (r > 1.0) discard;
    // Slight spherical projection warp for dome curvature
    float domeWarp = 1.0 / (1.0 + (1.0 - r * r) * 0.25);
    vec2 hp = uv * domeWarp * 7.2;
    const vec2 s = vec2(1.0, 1.7320508);
    vec2 ha = mod(hp, s) - s * 0.5;
    vec2 hb = mod(hp - s * 0.5, s) - s * 0.5;
    vec2 gv = dot(ha, ha) < dot(hb, hb) ? ha : hb;
    vec2 ag = abs(gv);
    float hexD = max(dot(ag, vec2(0.5, 0.8660254)), ag.x);
    float hexLine = smoothstep(0.42, 0.495, hexD);
    float fresnel = pow(r, 3.2);
    float rim = 1.0 - smoothstep(0.0, 0.055, abs(r - 0.97));
    float scan = 0.78 + 0.22 * sin(uv.y * 9.0 - uTime * 3.4 + r * 4.0);
    float pattern = (0.08 + hexLine * 0.44 + fresnel * 0.42 + rim * 0.85) * scan;
    vec3 rgb = mix(col.rgb, vec3(0.92, 0.98, 1.0), clamp(rim * 0.7 + hexLine * 0.25, 0.0, 0.85));
    fragColor = vec4(rgb, col.a * clamp(pattern, 0.0, 1.0));
    return;
  }

  if (mode < 4.5) {
    // Mode 4: Glowing line / tracer / Glasslance beam capsule (u in [0..1], v in [-1..1])
    float av = abs(uv.y);
    if (av > 1.0) discard;
    float endFade = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(0.90, 1.0, uv.x));
    float core = exp(-av * av * 11.0);
    float halo = (1.0 - av) * (1.0 - av) * 0.65;
    vec3 rgb = mix(col.rgb, vec3(1.0, 0.98, 0.96), core * clamp(thick, 0.0, 0.85));
    float a = (core + halo) * endFade * col.a;
    if (a < 0.005) discard;
    fragColor = vec4(rgb, a);
    return;
  }

  // Mode 5: Turbulent Flame Cone (u in [0..1] along cone, v in [-1..1] across width)
  float av = abs(uv.y);
  float wave = sin(uv.x * 16.0 - uTime * 28.0 + thick * 12.0) * 0.14 +
               cos(uv.x * 9.0 - uTime * 19.0 - uv.y * 5.0) * 0.10;
  float edgeMask = 1.0 - smoothstep(0.45, 1.0, av + abs(wave) * 0.35);
  float lenMask = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(0.55, 1.0, uv.x));
  float flicker = 0.75 + 0.25 * sin(uv.x * 22.0 - uTime * 34.0 + uv.y * 7.0);
  // Color gradient: hot #FFF2B2 -> #FFD15C -> #FF7A1A -> deep ember
  vec3 hotCore = vec3(1.0, 0.95, 0.72);
  vec3 midGold = vec3(1.0, 0.820, 0.361); // #FFD15C
  vec3 outerFire = vec3(1.0, 0.478, 0.102); // #FF7A1A
  vec3 rgb = mix(hotCore, midGold, smoothstep(0.0, 0.35, uv.x + av * 0.4));
  rgb = mix(rgb, outerFire, smoothstep(0.28, 0.82, uv.x + av * 0.55));
  float a = edgeMask * lenMask * flicker * col.a;
  if (a < 0.005) discard;
  fragColor = vec4(rgb, a);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Failed to create FX shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? 'unknown error';
    gl.deleteShader(s);
    throw new Error(`FX shader compile failed: ${log}`);
  }
  return s;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  if (!p) throw new Error('Failed to create FX program');
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) ?? 'unknown link error';
    gl.deleteProgram(p);
    throw new Error(`FX program link failed: ${log}`);
  }
  return p;
}

export class FxSystem {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uTime: WebGLUniformLocation | null;

  private readonly verts = new Float32Array(MAX_FX_VERTS * FLOATS_PER_VERT);
  private vertCount = 0;

  reduceMotion = false;
  private lastConsumedTick = -1;
  private fxRngState = 0x9e3779b9;
  private moteSampleCursor = 0;

  // 1. Decals ring buffer (4,000 fading hive/acid splats sinking over 3s)
  private readonly decalX = new Float32Array(MAX_DECALS);
  private readonly decalY = new Float32Array(MAX_DECALS);
  private readonly decalRot = new Float32Array(MAX_DECALS);
  private readonly decalScale = new Float32Array(MAX_DECALS);
  private readonly decalAge = new Float32Array(MAX_DECALS);
  private readonly decalLife = new Float32Array(MAX_DECALS);
  private readonly decalKind = new Uint8Array(MAX_DECALS); // 0 = hive, 1 = acid
  private decalHead = 0;
  private decalActive = 0;

  // 2. Biomass motes pool (up to 2,000 magenta sparks streaming to Gut Pool / Broodheart)
  private readonly moteX = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteY = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteTx = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteTy = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteAge = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteLife = new Float32Array(MAX_BLOOM_MOTES);
  private readonly motePhase = new Float32Array(MAX_BLOOM_MOTES);
  private readonly moteSize = new Float32Array(MAX_BLOOM_MOTES);
  private moteCount = 0;

  // 3. Timed lines & beams (tracers, Glasslance beams, hive bites)
  private readonly lineX0 = new Float32Array(MAX_LINES);
  private readonly lineY0 = new Float32Array(MAX_LINES);
  private readonly lineX1 = new Float32Array(MAX_LINES);
  private readonly lineY1 = new Float32Array(MAX_LINES);
  private readonly lineWidth = new Float32Array(MAX_LINES);
  private readonly lineR = new Float32Array(MAX_LINES);
  private readonly lineG = new Float32Array(MAX_LINES);
  private readonly lineB = new Float32Array(MAX_LINES);
  private readonly lineCore = new Float32Array(MAX_LINES);
  private readonly lineAge = new Float32Array(MAX_LINES);
  private readonly lineLife = new Float32Array(MAX_LINES);
  private lineCount = 0;

  // 4. Parabolic arcs (acid spit arcs, spawn squirt arcs)
  private readonly arcX0 = new Float32Array(MAX_ARCS);
  private readonly arcY0 = new Float32Array(MAX_ARCS);
  private readonly arcX1 = new Float32Array(MAX_ARCS);
  private readonly arcY1 = new Float32Array(MAX_ARCS);
  private readonly arcPeak = new Float32Array(MAX_ARCS);
  private readonly arcSize = new Float32Array(MAX_ARCS);
  private readonly arcR = new Float32Array(MAX_ARCS);
  private readonly arcG = new Float32Array(MAX_ARCS);
  private readonly arcB = new Float32Array(MAX_ARCS);
  private readonly arcAge = new Float32Array(MAX_ARCS);
  private readonly arcLife = new Float32Array(MAX_ARCS);
  private arcCount = 0;

  // 5. Flame cones (Torch Trooper 60-deg thermal cones)
  private readonly coneX = new Float32Array(MAX_CONES);
  private readonly coneY = new Float32Array(MAX_CONES);
  private readonly coneAngle = new Float32Array(MAX_CONES);
  private readonly coneLen = new Float32Array(MAX_CONES);
  private readonly coneHalfAng = new Float32Array(MAX_CONES);
  private readonly coneSeed = new Float32Array(MAX_CONES);
  private readonly coneAge = new Float32Array(MAX_CONES);
  private readonly coneLife = new Float32Array(MAX_CONES);
  private coneCount = 0;

  // 6. Expanding shockwave rings (Scorch, Mortar, Eruption, Release, Cantor Dirge, Collapse, ShieldHit)
  private readonly ringX = new Float32Array(MAX_RINGS);
  private readonly ringY = new Float32Array(MAX_RINGS);
  private readonly ringR0 = new Float32Array(MAX_RINGS);
  private readonly ringR1 = new Float32Array(MAX_RINGS);
  private readonly ringThick = new Float32Array(MAX_RINGS);
  private readonly ringRed = new Float32Array(MAX_RINGS);
  private readonly ringGrn = new Float32Array(MAX_RINGS);
  private readonly ringBlu = new Float32Array(MAX_RINGS);
  private readonly ringAge = new Float32Array(MAX_RINGS);
  private readonly ringLife = new Float32Array(MAX_RINGS);
  private ringCount = 0;

  // 7. Sparks & impact flashes (muzzle flashes, embers, splashes, debris)
  private readonly sparkX = new Float32Array(MAX_SPARKS);
  private readonly sparkY = new Float32Array(MAX_SPARKS);
  private readonly sparkVx = new Float32Array(MAX_SPARKS);
  private readonly sparkVy = new Float32Array(MAX_SPARKS);
  private readonly sparkSize = new Float32Array(MAX_SPARKS);
  private readonly sparkR = new Float32Array(MAX_SPARKS);
  private readonly sparkG = new Float32Array(MAX_SPARKS);
  private readonly sparkB = new Float32Array(MAX_SPARKS);
  private readonly sparkAge = new Float32Array(MAX_SPARKS);
  private readonly sparkLife = new Float32Array(MAX_SPARKS);
  private sparkCount = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, FX_VERT, FX_FRAG);
    this.uViewProj = gl.getUniformLocation(this.program, 'uViewProj');
    this.uTime = gl.getUniformLocation(this.program, 'uTime');

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create FxSystem buffers');
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.verts.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, STRIDE_BYTES, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE_BYTES, 8);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE_BYTES, 24);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  reset(): void {
    this.decalHead = 0;
    this.decalActive = 0;
    this.decalLife.fill(0);
    this.moteCount = 0;
    this.lineCount = 0;
    this.arcCount = 0;
    this.coneCount = 0;
    this.ringCount = 0;
    this.sparkCount = 0;
    this.lastConsumedTick = -1;
    this.moteSampleCursor = 0;
  }

  private nextRand(): number {
    let x = this.fxRngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.fxRngState = x;
    return ((x >>> 0) & 0xffffff) / 16777216;
  }

  addDecal(x: number, y: number, kind: number, scale = 1.0, rot?: number): void {
    const idx = this.decalHead;
    this.decalX[idx] = x;
    this.decalY[idx] = y;
    this.decalRot[idx] = rot !== undefined ? rot : this.nextRand() * Math.PI * 2;
    this.decalScale[idx] = scale;
    this.decalAge[idx] = 0;
    this.decalLife[idx] = 3.0;
    this.decalKind[idx] = kind;
    this.decalHead = (idx + 1) % MAX_DECALS;
    if (this.decalActive < MAX_DECALS) this.decalActive++;
  }

  private addLine(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    width: number,
    r: number,
    g: number,
    b: number,
    life: number,
    core = 0.7
  ): void {
    if (this.lineCount >= MAX_LINES) return;
    const i = this.lineCount++;
    this.lineX0[i] = x0;
    this.lineY0[i] = y0;
    this.lineX1[i] = x1;
    this.lineY1[i] = y1;
    this.lineWidth[i] = width;
    this.lineR[i] = r;
    this.lineG[i] = g;
    this.lineB[i] = b;
    this.lineCore[i] = core;
    this.lineAge[i] = 0;
    this.lineLife[i] = life;
  }

  private addArc(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    peak: number,
    size: number,
    r: number,
    g: number,
    b: number,
    life: number
  ): void {
    if (this.arcCount >= MAX_ARCS) return;
    const i = this.arcCount++;
    this.arcX0[i] = x0;
    this.arcY0[i] = y0;
    this.arcX1[i] = x1;
    this.arcY1[i] = y1;
    this.arcPeak[i] = peak;
    this.arcSize[i] = size;
    this.arcR[i] = r;
    this.arcG[i] = g;
    this.arcB[i] = b;
    this.arcAge[i] = 0;
    this.arcLife[i] = life;
  }

  private addCone(
    x: number,
    y: number,
    angle: number,
    len: number,
    halfAng: number,
    life: number
  ): void {
    if (this.coneCount >= MAX_CONES) return;
    const i = this.coneCount++;
    this.coneX[i] = x;
    this.coneY[i] = y;
    this.coneAngle[i] = angle;
    this.coneLen[i] = len;
    this.coneHalfAng[i] = halfAng;
    this.coneSeed[i] = this.nextRand() * 10;
    this.coneAge[i] = 0;
    this.coneLife[i] = life;
  }

  private addRing(
    x: number,
    y: number,
    r0: number,
    r1: number,
    thick: number,
    r: number,
    g: number,
    b: number,
    life: number
  ): void {
    if (this.ringCount >= MAX_RINGS) return;
    const i = this.ringCount++;
    this.ringX[i] = x;
    this.ringY[i] = y;
    this.ringR0[i] = r0;
    this.ringR1[i] = r1;
    this.ringThick[i] = thick;
    this.ringRed[i] = r;
    this.ringGrn[i] = g;
    this.ringBlu[i] = b;
    this.ringAge[i] = 0;
    this.ringLife[i] = life;
  }

  private addSpark(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    r: number,
    g: number,
    b: number,
    life: number
  ): void {
    const cap = this.reduceMotion ? MAX_SPARKS >> 1 : MAX_SPARKS;
    if (this.sparkCount >= cap) return;
    const i = this.sparkCount++;
    this.sparkX[i] = x;
    this.sparkY[i] = y;
    this.sparkVx[i] = vx;
    this.sparkVy[i] = vy;
    this.sparkSize[i] = size;
    this.sparkR[i] = r;
    this.sparkG[i] = g;
    this.sparkB[i] = b;
    this.sparkAge[i] = 0;
    this.sparkLife[i] = life;
  }

  private addMote(x: number, y: number, tx: number, ty: number): void {
    const cap = this.reduceMotion ? MAX_BLOOM_MOTES >> 1 : MAX_BLOOM_MOTES;
    if (this.moteCount >= cap) return;
    const i = this.moteCount++;
    this.moteX[i] = x;
    this.moteY[i] = y;
    this.moteTx[i] = tx;
    this.moteTy[i] = ty;
    this.moteAge[i] = 0;
    const dist = Math.hypot(tx - x, ty - y);
    this.moteLife[i] = Math.max(0.8, Math.min(4.2, dist / 95 + 0.5));
    this.motePhase[i] = this.nextRand() * Math.PI * 2;
    this.moteSize[i] = 2.6 + this.nextRand() * 2.2;
  }

  /** Find nearest Gut Pool or Broodheart for a biomass mote to stream toward. */
  private findNearestSink(world: SimWorld, x: number, y: number, outPos: Float32Array): boolean {
    const hs = world.hiveStructs;
    const list = hs.activeList;
    const count = hs.activeCount;
    let bestD2 = Infinity;
    let bx = 0;
    let by = 0;
    let found = false;

    for (let i = 0; i < count; i++) {
      const id = list[i];
      const k = hs.kind[id];
      if (k !== HiveStructId.GutPool && k !== HiveStructId.Broodheart) continue;
      const sx = hs.x[id];
      const sy = hs.y[id];
      const dx = sx - x;
      const dy = sy - y;
      // Slightly prefer Gut Pools within range
      const d2 = (dx * dx + dy * dy) * (k === HiveStructId.GutPool ? 0.72 : 1.0);
      if (d2 < bestD2) {
        bestD2 = d2;
        bx = sx;
        by = sy;
        found = true;
      }
    }

    if (found) {
      outPos[0] = bx;
      outPos[1] = by;
    }
    return found;
  }

  private readonly sinkScratch = new Float32Array(2);

  /** Drain simulation visual events into GPU-ready procedural FX pools. */
  consumeEvents(world: SimWorld, camera: Camera): void {
    if (world.tick === this.lastConsumedTick) return;
    this.lastConsumedTick = world.tick;

    const ev = world.events;
    const count = ev.count;
    const burstScale = this.reduceMotion ? 0.5 : 1.0;

    for (let i = 0; i < count; i++) {
      const kind = ev.kind[i];
      const x0 = ev.x0[i];
      const y0 = ev.y0[i];
      const x1 = ev.x1[i];
      const y1 = ev.y1[i];
      const param = ev.param[i];

      switch (kind) {
        case VisualEventKind.Tracer: {
          // Crisp warm tracer streak (#FFF6D5) + muzzle glint
          this.addLine(x0, y0, x1, y1, 2.2, 1.0, 0.965, 0.835, 0.11, 0.85);
          this.addSpark(x0, y0, 0, 0, 5.5, 1.0, 0.965, 0.835, 0.07);
          break;
        }

        case VisualEventKind.MuzzleFlash: {
          this.addSpark(x0, y0, 0, 0, Math.max(6, param * 6), 1.0, 0.94, 0.76, 0.09);
          break;
        }

        case VisualEventKind.AcidSpit: {
          // Vivid chartreuse (#D7FF3A) parabolic arc + splash
          const dist = Math.hypot(x1 - x0, y1 - y0);
          this.addArc(x0, y0, x1, y1, Math.min(28, dist * 0.24 + 6), 4.0, 0.843, 1.0, 0.227, 0.22);
          this.addSpark(x1, y1, (this.nextRand() - 0.5) * 35, (this.nextRand() - 0.5) * 35, 4.5, 0.843, 1.0, 0.227, 0.18);
          break;
        }

        case VisualEventKind.FlameCone: {
          const ang = Math.atan2(y1 - y0, x1 - x0);
          const dist = Math.max(48, Math.min(90, Math.hypot(x1 - x0, y1 - y0) + 18));
          this.addCone(x0, y0, ang, dist, Math.PI / 6, 0.24);
          break;
        }

        case VisualEventKind.GlassBeam: {
          // Piercing #7FD4FF cyan energy beam (320 px lance) + impact flare
          this.addLine(x0, y0, x1, y1, 10.0, 0.498, 0.831, 1.0, 0.36, 0.95);
          this.addLine(x0, y0, x1, y1, 4.2, 0.88, 0.98, 1.0, 0.28, 1.0);
          this.addSpark(x0, y0, 0, 0, 14, 0.498, 0.831, 1.0, 0.22);
          this.addSpark(x1, y1, 0, 0, 16, 0.498, 0.831, 1.0, 0.26);
          camera.addShake(2.2);
          break;
        }

        case VisualEventKind.Splat: {
          // param >= 1 -> chartreuse acid splat; otherwise hive dark-magenta splat
          const decalType = param >= 1.5 ? 1 : 0;
          const sc = 0.75 + this.nextRand() * 0.55;
          this.addDecal(x0, y0, decalType, sc);
          if (this.nextRand() < 0.45 * burstScale) {
            const ang = this.nextRand() * Math.PI * 2;
            const spd = 25 + this.nextRand() * 45;
            if (decalType === 1) {
              this.addSpark(x0, y0, Math.cos(ang) * spd, Math.sin(ang) * spd, 4.0, 0.843, 1.0, 0.227, 0.25);
            } else {
              this.addSpark(x0, y0, Math.cos(ang) * spd, Math.sin(ang) * spd, 3.8, 1.0, 0.18, 0.533, 0.24);
            }
          }
          break;
        }

        case VisualEventKind.SpawnSquirt: {
          // Wet bio-squirt arc out of Birthing Pit
          this.addArc(x0, y0, x1, y1, 14 + this.nextRand() * 8, 3.8, 1.0, 0.38, 0.68, 0.28);
          break;
        }

        case VisualEventKind.Eruption: {
          // Delver subterranean eruption ring + soil/chitin spray
          const rad = param > 8 ? param : 42;
          this.addRing(x0, y0, 6, rad * 1.25, 0.22, 0.624, 0.902, 0.831, 0.48);
          this.addRing(x0, y0, 4, rad * 0.85, 0.16, 1.0, 0.18, 0.533, 0.36);
          const n = Math.max(4, Math.round(12 * burstScale));
          for (let k = 0; k < n; k++) {
            const a = (k / n) * Math.PI * 2 + this.nextRand() * 0.4;
            const spd = 40 + this.nextRand() * 85;
            this.addSpark(x0, y0, Math.cos(a) * spd, Math.sin(a) * spd, 5.5, 0.85, 0.82, 0.75, 0.42);
          }
          camera.addShake(6.5);
          break;
        }

        case VisualEventKind.ScorchBlast: {
          // Massive Scorch thermal shockwave (#FF7A1A -> #FFD15C, r120)
          const rad = param > 20 ? param : ECONOMY_CONFIG.siloBlastRadius;
          this.addRing(x0, y0, 12, rad * 1.15, 0.26, 1.0, 0.478, 0.102, 0.78);
          this.addRing(x0, y0, 8, rad * 0.92, 0.18, 1.0, 0.82, 0.361, 0.55);
          this.addSpark(x0, y0, 0, 0, rad * 0.85, 1.0, 0.78, 0.32, 0.45);
          const embers = Math.max(8, Math.round(28 * burstScale));
          for (let k = 0; k < embers; k++) {
            const a = this.nextRand() * Math.PI * 2;
            const spd = 50 + this.nextRand() * 170;
            this.addSpark(x0, y0, Math.cos(a) * spd, Math.sin(a) * spd, 6 + this.nextRand() * 5, 1.0, 0.48, 0.10, 0.75);
          }
          camera.addShake(16);
          break;
        }

        case VisualEventKind.MortarExplosion: {
          const rad = param > 10 ? param : 42;
          this.addRing(x0, y0, 4, rad * 1.12, 0.22, 1.0, 0.69, 0.125, 0.44);
          this.addSpark(x0, y0, 0, 0, rad * 0.7, 1.0, 0.84, 0.45, 0.24);
          const n = Math.max(4, Math.round(10 * burstScale));
          for (let k = 0; k < n; k++) {
            const a = this.nextRand() * Math.PI * 2;
            const spd = 40 + this.nextRand() * 90;
            this.addSpark(x0, y0, Math.cos(a) * spd, Math.sin(a) * spd, 4.5, 1.0, 0.55, 0.18, 0.35);
          }
          camera.addShake(4.2);
          break;
        }

        case VisualEventKind.FlakBurst: {
          const rad = param > 8 ? param : 30;
          this.addRing(x0, y0, 3, rad, 0.24, 1.0, 0.86, 0.55, 0.24);
          this.addSpark(x0, y0, 0, 0, rad * 0.55, 1.0, 0.76, 0.35, 0.18);
          break;
        }

        case VisualEventKind.StructCollapse: {
          const rad = param > 12 ? param : 52;
          this.addRing(x0, y0, 8, rad * 1.35, 0.24, 1.0, 0.69, 0.125, 0.62);
          this.addRing(x0, y0, 4, rad * 0.9, 0.16, 1.0, 0.28, 0.56, 0.48);
          this.addDecal(x0, y0, 0, 2.2);
          const debris = Math.max(6, Math.round(18 * burstScale));
          for (let k = 0; k < debris; k++) {
            const a = this.nextRand() * Math.PI * 2;
            const spd = 45 + this.nextRand() * 130;
            this.addSpark(x0, y0, Math.cos(a) * spd, Math.sin(a) * spd, 6.0, 1.0, 0.68, 0.22, 0.55);
          }
          camera.addShake(8.5);
          break;
        }

        case VisualEventKind.ReleasePulse: {
          // Wave release dramatic magenta shockwave ring + subtle push toward target
          this.addRing(x0, y0, 14, 155, 0.14, 1.0, 0.18, 0.533, 0.65);
          this.addRing(x0, y0, 8, 95, 0.18, 1.0, 0.76, 0.867, 0.45);
          const dx = world.targetX - x0;
          const dy = world.targetY - y0;
          const len = Math.hypot(dx, dy);
          if (len > 1) {
            camera.addImpulse((dx / len) * 14, (dy / len) * 14);
          }
          camera.addShake(3.2);
          break;
        }

        case VisualEventKind.CantorPulse: {
          const rad = param > 20 ? param : 160;
          this.addRing(x0, y0, 18, rad, 0.11, 1.0, 0.18, 0.533, 0.95);
          this.addRing(x0, y0, 12, rad * 0.75, 0.08, 0.769, 0.608, 1.0, 0.80);
          break;
        }

        case VisualEventKind.MoteSpawn: {
          if (x1 > 0 || y1 > 0) {
            this.addMote(x0, y0, x1, y1);
          } else if (this.findNearestSink(world, x0, y0, this.sinkScratch)) {
            this.addMote(x0, y0, this.sinkScratch[0], this.sinkScratch[1]);
          }
          break;
        }

        case VisualEventKind.SeedImpact: {
          this.addRing(x0, y0, 8, 96, 0.22, 1.0, 0.18, 0.533, 0.68);
          this.addRing(x0, y0, 6, 54, 0.20, 1.0, 0.88, 0.94, 0.42);
          this.addSpark(x0, y0, 0, 0, 38, 1.0, 0.55, 0.78, 0.32);
          camera.addShake(7.5);
          break;
        }

        case VisualEventKind.ShieldHit: {
          this.addRing(x0, y0, 8, 42, 0.24, 0.498, 0.831, 1.0, 0.28);
          this.addSpark(x0, y0, 0, 0, 12, 0.68, 0.92, 1.0, 0.18);
          break;
        }

        case VisualEventKind.HiveBite: {
          this.addLine(x0, y0, x1, y1, 2.0, 1.0, 0.76, 0.867, 0.09, 0.6);
          break;
        }

        default:
          break;
      }
    }
  }

  /** Advance all FX particle lifetimes, decals, and ambient Bloom biomass motes. */
  update(dt: number, world: SimWorld): void {
    const safeDt = dt < 0 ? 0 : dt > 0.1 ? 0.1 : dt;

    // 1. Age decals
    const dActive = this.decalActive;
    for (let i = 0; i < dActive; i++) {
      const life = this.decalLife[i];
      if (life > 0) {
        const age = this.decalAge[i] + safeDt;
        this.decalAge[i] = age;
        if (age >= life) {
          this.decalLife[i] = 0;
        }
      }
    }

    // 2. Spawn ambient Bloom biomass motes streaming toward nearest Gut Pool / Broodheart
    if (world.phase === 'play' || world.phase === 'silence') {
      const moteCap = this.reduceMotion ? MAX_BLOOM_MOTES >> 1 : MAX_BLOOM_MOTES;
      const samples = this.reduceMotion ? 16 : 36;
      const bloom = world.bloom;
      const flora = world.flora;
      let cursor = this.moteSampleCursor;

      for (let s = 0; s < samples && this.moteCount < moteCap; s++) {
        cursor = (cursor + 97) % (MAP_W * MAP_H);
        if (bloom[cursor] >= BLOOM_THRESHOLD && flora[cursor] > 0.05) {
          const tx = cursor % MAP_W;
          const ty = (cursor / MAP_W) | 0;
          const wx = (tx + 0.2 + this.nextRand() * 0.6) * TILE_SIZE;
          const wy = (ty + 0.2 + this.nextRand() * 0.6) * TILE_SIZE;
          if (this.findNearestSink(world, wx, wy, this.sinkScratch)) {
            this.addMote(wx, wy, this.sinkScratch[0], this.sinkScratch[1]);
          }
        }
      }
      this.moteSampleCursor = cursor;
    }

    // 3. Steer biomass motes smoothly along organic curved streams toward their sink
    for (let i = this.moteCount - 1; i >= 0; i--) {
      const age = this.moteAge[i] + safeDt;
      const life = this.moteLife[i];
      const dx = this.moteTx[i] - this.moteX[i];
      const dy = this.moteTy[i] - this.moteY[i];
      const dist = Math.hypot(dx, dy);

      if (age >= life || dist < 10) {
        const last = --this.moteCount;
        if (i !== last) {
          this.moteX[i] = this.moteX[last];
          this.moteY[i] = this.moteY[last];
          this.moteTx[i] = this.moteTx[last];
          this.moteTy[i] = this.moteTy[last];
          this.moteAge[i] = this.moteAge[last];
          this.moteLife[i] = this.moteLife[last];
          this.motePhase[i] = this.motePhase[last];
          this.moteSize[i] = this.moteSize[last];
        }
      } else {
        this.moteAge[i] = age;
        const inv = 1 / dist;
        const dirX = dx * inv;
        const dirY = dy * inv;
        const sway = Math.sin(age * 5.2 + this.motePhase[i]) * 26;
        const spd = 88 + (age / life) * 55;
        this.moteX[i] += (dirX * spd - dirY * sway) * safeDt;
        this.moteY[i] += (dirY * spd + dirX * sway) * safeDt;
      }
    }

    // 4. Age timed lines
    for (let i = this.lineCount - 1; i >= 0; i--) {
      const age = this.lineAge[i] + safeDt;
      if (age >= this.lineLife[i]) {
        const last = --this.lineCount;
        if (i !== last) {
          this.lineX0[i] = this.lineX0[last];
          this.lineY0[i] = this.lineY0[last];
          this.lineX1[i] = this.lineX1[last];
          this.lineY1[i] = this.lineY1[last];
          this.lineWidth[i] = this.lineWidth[last];
          this.lineR[i] = this.lineR[last];
          this.lineG[i] = this.lineG[last];
          this.lineB[i] = this.lineB[last];
          this.lineCore[i] = this.lineCore[last];
          this.lineAge[i] = this.lineAge[last];
          this.lineLife[i] = this.lineLife[last];
        }
      } else {
        this.lineAge[i] = age;
      }
    }

    // 5. Age parabolic arcs
    for (let i = this.arcCount - 1; i >= 0; i--) {
      const age = this.arcAge[i] + safeDt;
      if (age >= this.arcLife[i]) {
        const last = --this.arcCount;
        if (i !== last) {
          this.arcX0[i] = this.arcX0[last];
          this.arcY0[i] = this.arcY0[last];
          this.arcX1[i] = this.arcX1[last];
          this.arcY1[i] = this.arcY1[last];
          this.arcPeak[i] = this.arcPeak[last];
          this.arcSize[i] = this.arcSize[last];
          this.arcR[i] = this.arcR[last];
          this.arcG[i] = this.arcG[last];
          this.arcB[i] = this.arcB[last];
          this.arcAge[i] = this.arcAge[last];
          this.arcLife[i] = this.arcLife[last];
        }
      } else {
        this.arcAge[i] = age;
      }
    }

    // 6. Age flame cones
    for (let i = this.coneCount - 1; i >= 0; i--) {
      const age = this.coneAge[i] + safeDt;
      if (age >= this.coneLife[i]) {
        const last = --this.coneCount;
        if (i !== last) {
          this.coneX[i] = this.coneX[last];
          this.coneY[i] = this.coneY[last];
          this.coneAngle[i] = this.coneAngle[last];
          this.coneLen[i] = this.coneLen[last];
          this.coneHalfAng[i] = this.coneHalfAng[last];
          this.coneSeed[i] = this.coneSeed[last];
          this.coneAge[i] = this.coneAge[last];
          this.coneLife[i] = this.coneLife[last];
        }
      } else {
        this.coneAge[i] = age;
      }
    }

    // 7. Age shockwave rings
    for (let i = this.ringCount - 1; i >= 0; i--) {
      const age = this.ringAge[i] + safeDt;
      if (age >= this.ringLife[i]) {
        const last = --this.ringCount;
        if (i !== last) {
          this.ringX[i] = this.ringX[last];
          this.ringY[i] = this.ringY[last];
          this.ringR0[i] = this.ringR0[last];
          this.ringR1[i] = this.ringR1[last];
          this.ringThick[i] = this.ringThick[last];
          this.ringRed[i] = this.ringRed[last];
          this.ringGrn[i] = this.ringGrn[last];
          this.ringBlu[i] = this.ringBlu[last];
          this.ringAge[i] = this.ringAge[last];
          this.ringLife[i] = this.ringLife[last];
        }
      } else {
        this.ringAge[i] = age;
      }
    }

    // 8. Age & integrate sparks
    const drag = Math.exp(-3.6 * safeDt);
    for (let i = this.sparkCount - 1; i >= 0; i--) {
      const age = this.sparkAge[i] + safeDt;
      if (age >= this.sparkLife[i]) {
        const last = --this.sparkCount;
        if (i !== last) {
          this.sparkX[i] = this.sparkX[last];
          this.sparkY[i] = this.sparkY[last];
          this.sparkVx[i] = this.sparkVx[last];
          this.sparkVy[i] = this.sparkVy[last];
          this.sparkSize[i] = this.sparkSize[last];
          this.sparkR[i] = this.sparkR[last];
          this.sparkG[i] = this.sparkG[last];
          this.sparkB[i] = this.sparkB[last];
          this.sparkAge[i] = this.sparkAge[last];
          this.sparkLife[i] = this.sparkLife[last];
        }
      } else {
        this.sparkAge[i] = age;
        this.sparkX[i] += this.sparkVx[i] * safeDt;
        this.sparkY[i] += this.sparkVy[i] * safeDt;
        this.sparkVx[i] *= drag;
        this.sparkVy[i] *= drag;
      }
    }
  }

  /** Emit live sinking decals into the shared SpriteBatcher decal sub-layer. */
  pushDecalsToBatcher(batcher: SpriteBatcher, bounds: CameraBounds): void {
    const pad = 28;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    const dActive = this.decalActive;
    for (let i = 0; i < dActive; i++) {
      const life = this.decalLife[i];
      if (life <= 0) continue;
      const x = this.decalX[i];
      const y = this.decalY[i];
      if (x < minX || x > maxX || y < minY || y > maxY) continue;

      const t = this.decalAge[i] / life;
      const alpha = (1 - t) * (1 - t) * 0.78;
      if (alpha < 0.02) continue;

      // Gradually sinks into the Bloom over 3s
      const sinkScale = this.decalScale[i] * (1.0 - t * 0.25);
      const frame = this.decalKind[i] === 1 ? DECAL_SPLAT_ACID : DECAL_SPLAT_HIVE;
      batcher.push(
        x,
        y,
        this.decalRot[i],
        frame.worldW * sinkScale,
        frame.worldH * sinkScale,
        frame.u0,
        frame.v0,
        frame.u1,
        frame.v1,
        alpha,
        0,
        0
      );
    }
  }

  // ---- Geometry emission helpers (zero allocations) ----

  private pushVert(
    x: number,
    y: number,
    r: number,
    g: number,
    b: number,
    a: number,
    u: number,
    v: number,
    mode: number,
    thick: number
  ): void {
    const o = this.vertCount * FLOATS_PER_VERT;
    const arr = this.verts;
    arr[o] = x;
    arr[o + 1] = y;
    arr[o + 2] = r;
    arr[o + 3] = g;
    arr[o + 4] = b;
    arr[o + 5] = a;
    arr[o + 6] = u;
    arr[o + 7] = v;
    arr[o + 8] = mode;
    arr[o + 9] = thick;
    this.vertCount++;
  }

  private pushCenteredQuad(
    cx: number,
    cy: number,
    halfW: number,
    halfH: number,
    r: number,
    g: number,
    b: number,
    a: number,
    mode: number,
    thick: number
  ): void {
    if (this.vertCount + 6 > MAX_FX_VERTS) return;
    const x0 = cx - halfW;
    const x1 = cx + halfW;
    const y0 = cy - halfH;
    const y1 = cy + halfH;
    this.pushVert(x0, y0, r, g, b, a, -1, -1, mode, thick);
    this.pushVert(x1, y0, r, g, b, a, 1, -1, mode, thick);
    this.pushVert(x1, y1, r, g, b, a, 1, 1, mode, thick);
    this.pushVert(x0, y0, r, g, b, a, -1, -1, mode, thick);
    this.pushVert(x1, y1, r, g, b, a, 1, 1, mode, thick);
    this.pushVert(x0, y1, r, g, b, a, -1, 1, mode, thick);
  }

  private pushLineQuad(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    halfWidth: number,
    r: number,
    g: number,
    b: number,
    a: number,
    core = 0.75
  ): void {
    if (this.vertCount + 6 > MAX_FX_VERTS) return;
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy);
    if (len < 0.5) return;
    const nx = (-dy / len) * halfWidth;
    const ny = (dx / len) * halfWidth;

    this.pushVert(x0 + nx, y0 + ny, r, g, b, a, 0, -1, 4, core);
    this.pushVert(x1 + nx, y1 + ny, r, g, b, a, 1, -1, 4, core);
    this.pushVert(x1 - nx, y1 - ny, r, g, b, a, 1, 1, 4, core);
    this.pushVert(x0 + nx, y0 + ny, r, g, b, a, 0, -1, 4, core);
    this.pushVert(x1 - nx, y1 - ny, r, g, b, a, 1, 1, 4, core);
    this.pushVert(x0 - nx, y0 - ny, r, g, b, a, 0, 1, 4, core);
  }

  private pushConeQuad(
    ox: number,
    oy: number,
    angle: number,
    len: number,
    halfAngle: number,
    alpha: number,
    seed: number
  ): void {
    if (this.vertCount + 6 > MAX_FX_VERTS) return;
    const ca = Math.cos(angle);
    const sa = Math.sin(angle);
    const px = -sa;
    const py = ca;
    const endX = ox + ca * len;
    const endY = oy + sa * len;
    const nearW = 4.0;
    const farW = Math.tan(halfAngle) * len;

    this.pushVert(ox + px * nearW, oy + py * nearW, 1, 0.7, 0.25, alpha, 0, -1, 5, seed);
    this.pushVert(endX + px * farW, endY + py * farW, 1, 0.5, 0.12, alpha, 1, -1, 5, seed);
    this.pushVert(endX - px * farW, endY - py * farW, 1, 0.5, 0.12, alpha, 1, 1, 5, seed);
    this.pushVert(ox + px * nearW, oy + py * nearW, 1, 0.7, 0.25, alpha, 0, -1, 5, seed);
    this.pushVert(endX - px * farW, endY - py * farW, 1, 0.5, 0.12, alpha, 1, 1, 5, seed);
    this.pushVert(ox - px * nearW, oy - py * nearW, 1, 0.7, 0.25, alpha, 0, 1, 5, seed);
  }

  private flushBatch(camera: Camera, timeSec: number, additive: boolean): void {
    if (this.vertCount === 0) return;
    const gl = this.gl;

    gl.enable(gl.BLEND);
    if (additive) {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    } else {
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    }

    gl.useProgram(this.program);
    gl.uniformMatrix3fv(this.uViewProj, false, camera.getViewProjectionMatrix());
    gl.uniform1f(this.uTime, timeSec);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.verts.subarray(0, this.vertCount * FLOATS_PER_VERT)
    );
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    this.vertCount = 0;
  }

  /**
   * Pass 1 (Under units & structures):
   * Hush concentric rings, Mortar/Scorch warning ground shadows, Placement ghost radii,
   * Selected/Hovered structure range rings, Landing zone rings, Muster/Target rally rings.
   */
  renderGroundPass(
    camera: Camera,
    world: SimWorld,
    timeSec: number,
    ghostState?: PlacementGhostState | null,
    selectedStructId?: number | null,
    hoveredDefStructId?: number | null,
    landingZones?: readonly LandingZoneMarker[]
  ): void {
    this.vertCount = 0;

    // --- Alpha-blended ground overlays (shadows, warning zones, footprint frames) ---

    // 1. Mortar & Scorch incoming warning ground shadows (1.2s pulsing warning)
    const proj = world.projectiles;
    for (let i = 0; i < proj.activeCount; i++) {
      const id = proj.activeList[i];
      const kind = proj.kind[id];
      if (kind !== ProjectileKind.MortarShell && kind !== ProjectileKind.ScorchMissile) continue;
      const tx = proj.targetX[id];
      const ty = proj.targetY[id];
      const rad = proj.radius[id] > 0 ? proj.radius[id] : kind === ProjectileKind.ScorchMissile ? 120 : 40;
      const p = Math.max(0, Math.min(1, proj.progress[id]));
      const pulse = 0.55 + 0.45 * Math.sin(timeSec * 16.0);

      // Dark ground shadow disc
      this.pushCenteredQuad(tx, ty, rad * (0.35 + p * 0.65), rad * (0.35 + p * 0.65), 0.04, 0.03, 0.05, 0.34, 1, 0.7);
      // Outer splash boundary ring (#FFB020 for mortar, #FF5020 for Scorch)
      const isScorch = kind === ProjectileKind.ScorchMissile;
      const rr = 1.0;
      const gg = isScorch ? 0.34 : 0.69;
      const bb = isScorch ? 0.12 : 0.125;
      this.pushCenteredQuad(tx, ty, rad, rad, rr, gg, bb, 0.55 + pulse * 0.35, 2, isScorch ? -0.045 : -0.075);
      // Shrinking impact timer ring
      const innerR = Math.max(4, rad * (1 - p));
      this.pushCenteredQuad(tx, ty, innerR, innerR, 1.0, 0.88, 0.55, 0.75, 2, 0.10);
    }

    // 2. Placement ghost footprint box & Bloom/Hush/Gut radius previews
    if (ghostState) {
      const gx = ghostState.worldX;
      const gy = ghostState.worldY;
      const halfFoot = (ghostState.footprint * TILE_SIZE) * 0.5;
      const vr = ghostState.valid ? 0.25 : 1.0;
      const vg = ghostState.valid ? 0.95 : 0.24;
      const vb = ghostState.valid ? 0.62 : 0.34;

      // Footprint fill
      this.pushCenteredQuad(gx, gy, halfFoot, halfFoot, vr, vg, vb, 0.24, 0, 0);
      // Crisp border bars
      const bW = 1.8;
      this.pushCenteredQuad(gx, gy - halfFoot, halfFoot, bW * 0.5, vr, vg, vb, 0.85, 0, 0);
      this.pushCenteredQuad(gx, gy + halfFoot, halfFoot, bW * 0.5, vr, vg, vb, 0.85, 0, 0);
      this.pushCenteredQuad(gx - halfFoot, gy, bW * 0.5, halfFoot, vr, vg, vb, 0.85, 0, 0);
      this.pushCenteredQuad(gx + halfFoot, gy, bW * 0.5, halfFoot, vr, vg, vb, 0.85, 0, 0);

      if (ghostState.bloomRadius > 0) {
        const rPx = ghostState.bloomRadius * TILE_SIZE;
        this.pushCenteredQuad(gx, gy, rPx, rPx, 0.25, 0.85, 0.75, ghostState.valid ? 0.58 : 0.35, 2, -0.025);
      }
      if (ghostState.hushRadius > 0) {
        const rPx = ghostState.hushRadius * TILE_SIZE;
        this.pushCenteredQuad(gx, gy, rPx, rPx, 1.0, 0.18, 0.533, ghostState.valid ? 0.62 : 0.32, 2, -0.022);
      }
      if (ghostState.gutRadius > 0) {
        const rPx = ghostState.gutRadius * TILE_SIZE;
        this.pushCenteredQuad(gx, gy, rPx, rPx, 0.843, 1.0, 0.227, ghostState.valid ? 0.65 : 0.35, 2, -0.028);
      }
    }

    // 3. Selected Hive Structure radii & selection ring
    if (selectedStructId !== undefined && selectedStructId !== null && selectedStructId >= 0) {
      const hs = world.hiveStructs;
      if (selectedStructId < hs.capacity && hs.alive[selectedStructId] === 1) {
        const sx = hs.x[selectedStructId];
        const sy = hs.y[selectedStructId];
        const kind = hs.kind[selectedStructId] as HiveStructType;
        const upgraded = hs.upgraded[selectedStructId] > 0;
        const def = HIVE_STRUCTURES[kind];
        const selR = hs.footprint[selectedStructId] * TILE_SIZE * 0.68;

        this.pushCenteredQuad(sx, sy, selR, selR, 1.0, 0.76, 0.867, 0.82, 2, 0.08);
        if (def) {
          const bloomR =
            kind === HiveStructId.ChoirSpire && upgraded
              ? ECONOMY_CONFIG.resonantSpireBloomRadius
              : def.bloomRadius;
          const hushR =
            kind === HiveStructId.ChoirSpire && upgraded
              ? ECONOMY_CONFIG.resonantSpireHushRadius
              : def.hushRadius;
          if (bloomR > 0) {
            const px = bloomR * TILE_SIZE;
            this.pushCenteredQuad(sx, sy, px, px, 0.22, 0.82, 0.72, 0.42, 2, 0.018);
          }
          if (hushR > 0) {
            const px = hushR * TILE_SIZE;
            this.pushCenteredQuad(sx, sy, px, px, 1.0, 0.18, 0.533, 0.52, 2, -0.018);
          }
          if (def.gutRadius > 0) {
            const px = def.gutRadius * TILE_SIZE;
            this.pushCenteredQuad(sx, sy, px, px, 0.843, 1.0, 0.227, 0.55, 2, -0.022);
          }
        }
      }
    }

    // 4. Hovered Defender Structure threat / weapon range ring
    if (hoveredDefStructId !== undefined && hoveredDefStructId !== null && hoveredDefStructId >= 0) {
      const ds = world.defStructs;
      if (hoveredDefStructId < ds.capacity && ds.alive[hoveredDefStructId] === 1) {
        const sx = ds.x[hoveredDefStructId];
        const sy = ds.y[hoveredDefStructId];
        const kind = ds.kind[hoveredDefStructId] as DefStructType;
        const def = DEF_STRUCTURES[kind];
        const selR = ds.footprint[hoveredDefStructId] * TILE_SIZE * 0.72;
        this.pushCenteredQuad(sx, sy, selR, selR, 1.0, 0.69, 0.125, 0.85, 2, 0.08);

        if (def && def.range > 0) {
          const isEnergy = kind === DefStructId.ShieldMast || kind === DefStructId.Glasslance;
          const cr = isEnergy ? 0.498 : 1.0;
          const cg = isEnergy ? 0.831 : 0.69;
          const cb = isEnergy ? 1.0 : 0.125;
          this.pushCenteredQuad(sx, sy, def.range, def.range, cr, cg, cb, 0.48, 2, -0.015);
          if (def.minRange && def.minRange > 0) {
            this.pushCenteredQuad(sx, sy, def.minRange, def.minRange, cr, cg, cb, 0.35, 2, 0.035);
          }
        }
      }
    }

    // 5. Landing Zone rings (during Landing phase)
    if (landingZones && landingZones.length > 0) {
      for (let i = 0; i < landingZones.length; i++) {
        const lz = landingZones[i];
        const pulse = 0.6 + 0.4 * Math.sin(timeSec * 3.4 + i * 1.3);
        const r = lz.danger === 'Hot' ? 1.0 : lz.danger === 'Moderate' ? 1.0 : 0.624;
        const g = lz.danger === 'Hot' ? 0.32 : lz.danger === 'Moderate' ? 0.69 : 0.902;
        const b = lz.danger === 'Hot' ? 0.45 : lz.danger === 'Moderate' ? 0.125 : 0.831;
        const outer = lz.hovered || lz.selected ? 116 : 96;
        this.pushCenteredQuad(lz.worldX, lz.worldY, outer, outer, r, g, b, (lz.hovered ? 0.88 : 0.56) * pulse, 2, -0.045);
        const inner = 36 + ((timeSec * 42 + i * 24) % 58);
        this.pushCenteredQuad(lz.worldX, lz.worldY, inner, inner, 1.0, 0.18, 0.533, (1 - (inner - 36) / 58) * 0.65, 2, 0.05);
      }
    }

    this.flushBatch(camera, timeSec, false);

    // --- Additive ground glow rings (Hush concentric rings, Cantor Dirge, Muster/Target markers) ---

    // 6. Concentric pulsing Hush rings from Choir Spires
    const hs = world.hiveStructs;
    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      if (hs.kind[id] !== HiveStructId.ChoirSpire) continue;
      const sx = hs.x[id];
      const sy = hs.y[id];
      const maxR =
        (hs.upgraded[id] > 0
          ? ECONOMY_CONFIG.resonantSpireHushRadius
          : HIVE_STRUCTURES[HiveStructId.ChoirSpire].hushRadius) * TILE_SIZE;

      // Outer faint static Hush boundary
      this.pushCenteredQuad(sx, sy, maxR, maxR, 1.0, 0.18, 0.533, 0.22, 2, 0.015);

      // Two outward-rippling concentric Hush harmonic rings
      const p1 = (timeSec * 0.38 + id * 0.31) % 1;
      const p2 = (p1 + 0.5) % 1;
      const r1 = 16 + p1 * (maxR - 16);
      const r2 = 16 + p2 * (maxR - 16);
      this.pushCenteredQuad(sx, sy, r1, r1, 1.0, 0.18, 0.533, (1 - p1) * 0.28, 2, 0.025);
      this.pushCenteredQuad(sx, sy, r2, r2, 1.0, 0.18, 0.533, (1 - p2) * 0.28, 2, 0.025);
    }

    // 7. Cantor mobile Hush & Dirge rings
    const hive = world.hive;
    for (let i = 0; i < hive.activeCount; i++) {
      const id = hive.activeList[i];
      if (hive.strain[id] !== StrainId.Cantor) continue;
      const cx = hive.x[id];
      const cy = hive.y[id];
      const hushR = 12 * TILE_SIZE;
      const dirgeR = 160;
      const p = (timeSec * 0.45 + id * 0.2) % 1;
      this.pushCenteredQuad(cx, cy, hushR, hushR, 1.0, 0.18, 0.533, 0.24, 2, 0.016);
      this.pushCenteredQuad(cx, cy, dirgeR, dirgeR, 0.769, 0.608, 1.0, 0.30, 2, 0.022);
      const rippleR = 24 + p * (dirgeR - 24);
      this.pushCenteredQuad(cx, cy, rippleR, rippleR, 1.0, 0.32, 0.68, (1 - p) * 0.42, 2, 0.035);
    }

    // 8. Muster point rally ring & Wave target reticle (during play)
    if (world.phase === 'play' || world.phase === 'silence') {
      const musterPulse = 0.65 + 0.35 * Math.sin(timeSec * 3.0);
      this.pushCenteredQuad(world.musterX, world.musterY, 34, 34, 1.0, 0.18, 0.533, 0.35 * musterPulse, 2, -0.07);
      this.pushCenteredQuad(world.musterX, world.musterY, 18, 18, 1.0, 0.76, 0.867, 0.42, 2, 0.09);

      const tx = world.targetX;
      const ty = world.targetY;
      const tgtPulse = 0.72 + 0.28 * Math.sin(timeSec * 4.5);
      const outerT = 30 + Math.sin(timeSec * 3.2) * 3;
      this.pushCenteredQuad(tx, ty, outerT, outerT, 1.0, 0.69, 0.125, 0.52 * tgtPulse, 2, 0.08);
      // Crisp 4-spoke reticle ticks
      this.pushLineQuad(tx - 38, ty, tx - 20, ty, 1.8, 1.0, 0.69, 0.125, 0.72, 0.5);
      this.pushLineQuad(tx + 20, ty, tx + 38, ty, 1.8, 1.0, 0.69, 0.125, 0.72, 0.5);
      this.pushLineQuad(tx, ty - 38, tx, ty - 20, 1.8, 1.0, 0.69, 0.125, 0.72, 0.5);
      this.pushLineQuad(tx, ty + 20, tx, ty + 38, 1.8, 1.0, 0.69, 0.125, 0.72, 0.5);
    }

    this.flushBatch(camera, timeSec, true);
  }

  /**
   * Pass 2 (Over units & structures):
   * Biomass motes, tracers, acid arcs, flame cones, Glasslance beams, parabolic Mortar/Scorch/Seed arcs,
   * hexagonal Shield Mast domes, jammed Uplink static crackles, shockwaves, sparks, structure health bars.
   */
  renderOverPass(camera: Camera, world: SimWorld, timeSec: number): void {
    const bounds = camera.getVisibleBounds();
    const pad = 220;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // --- Additive FX pass (motes, combat beams/tracers/flames, hex domes, shockwaves, arcs) ---
    this.vertCount = 0;

    // 1. Hexagonal Shield Mast Domes (#7FD4FF, r140 px)
    const ds = world.defStructs;
    for (let i = 0; i < ds.activeCount; i++) {
      const id = ds.activeList[i];
      const kind = ds.kind[id];
      const sx = ds.x[id];
      const sy = ds.y[id];
      if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;

      if (kind === DefStructId.ShieldMast) {
        const rad = DEF_STRUCTURES[DefStructId.ShieldMast].shieldRadius ?? 140;
        const hitBoost = ds.hitFlash[id] > 0 ? 0.35 : 0;
        this.pushCenteredQuad(sx, sy, rad, rad, 0.498, 0.831, 1.0, 0.54 + hitBoost, 3, 0);
      } else if (kind === DefStructId.Uplink && ds.jammed[id] > 0) {
        // Jammed Uplink crackling Hush static bolts & interference ring
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 14.0 + id * 3.1);
        this.pushCenteredQuad(sx, sy, 26, 26, 1.0, 0.18, 0.533, 0.38 + pulse * 0.25, 2, 0.12);
        const a0 = timeSec * 11.0 + id * 2.3;
        const a1 = a0 + 2.1;
        this.pushLineQuad(
          sx + Math.cos(a0) * 18,
          sy + Math.sin(a0) * 18,
          sx + Math.cos(a1) * 16,
          sy + Math.sin(a1) * 16,
          2.0,
          1.0,
          0.45,
          0.78,
          0.75,
          0.8
        );
      } else if (kind === DefStructId.ScorchSilo && world.alarm >= 75) {
        // Arming / armed Scorch Silo pulsing warning strobe
        const freq = world.alarm >= 100 ? 12.0 : 5.5;
        const strobe = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(timeSec * freq + id));
        this.pushCenteredQuad(sx, sy, 32, 32, 1.0, 0.38, 0.10, strobe * 0.65, 2, 0.12);
        this.pushCenteredQuad(sx, sy, 14, 14, 1.0, 0.68, 0.18, strobe * 0.55, 1, 0.2);
      }
    }

    // 2. Biomass Motes (#FF2E88 magenta sparks streaming toward Gut Pool / Broodheart)
    for (let i = 0; i < this.moteCount; i++) {
      const mx = this.moteX[i];
      const my = this.moteY[i];
      if (mx < minX || mx > maxX || my < minY || my > maxY) continue;
      const t = this.moteAge[i] / this.moteLife[i];
      const fade = Math.min(1, t * 4) * Math.min(1, (1 - t) * 4);
      const sz = this.moteSize[i];
      this.pushCenteredQuad(mx, my, sz, sz, 1.0, 0.18, 0.533, fade * 0.85, 1, 0.18);
    }

    // 3. Parabolic Projectiles (Mortar shells, Scorch missiles, Seed-Cysts)
    const proj = world.projectiles;
    for (let i = 0; i < proj.activeCount; i++) {
      const id = proj.activeList[i];
      const kind = proj.kind[id];
      const p = Math.max(0, Math.min(1, proj.progress[id]));
      const x0 = proj.startX[id];
      const y0 = proj.startY[id];
      const x1 = proj.targetX[id];
      const y1 = proj.targetY[id];

      const peak =
        kind === ProjectileKind.SeedCyst
          ? 240
          : kind === ProjectileKind.ScorchMissile
            ? 220
            : 115;

      const curX = x0 + (x1 - x0) * p;
      const curY = y0 + (y1 - y0) * p - 4 * p * (1 - p) * peak;

      const pPrev = Math.max(0, p - (kind === ProjectileKind.SeedCyst ? 0.18 : 0.08));
      const prevX = x0 + (x1 - x0) * pPrev;
      const prevY = y0 + (y1 - y0) * pPrev - 4 * pPrev * (1 - pPrev) * peak;

      if (kind === ProjectileKind.SeedCyst) {
        // Blazing magenta-pearl atmospheric entry comet tail
        this.pushLineQuad(prevX, prevY, curX, curY, 9.0, 1.0, 0.22, 0.58, 0.88, 0.9);
        this.pushCenteredQuad(curX, curY, 12, 12, 1.0, 0.82, 0.90, 0.95, 1, 0.25);
      } else if (kind === ProjectileKind.ScorchMissile) {
        // Scorch Protocol blazing thermal missile arc
        this.pushLineQuad(prevX, prevY, curX, curY, 7.5, 1.0, 0.45, 0.10, 0.92, 0.85);
        this.pushCenteredQuad(curX, curY, 11, 11, 1.0, 0.82, 0.36, 0.98, 1, 0.3);
      } else {
        // Mortar shell parabolic tracer arc + bright shell head
        this.pushLineQuad(prevX, prevY, curX, curY, 3.2, 1.0, 0.72, 0.25, 0.78, 0.7);
        this.pushCenteredQuad(curX, curY, 5.5, 5.5, 1.0, 0.94, 0.78, 0.95, 1, 0.4);
      }
    }

    // 4. Timed Tracers, Glasslance Beams & Hive Bites
    for (let i = 0; i < this.lineCount; i++) {
      const t = this.lineAge[i] / this.lineLife[i];
      const a = 1 - t;
      this.pushLineQuad(
        this.lineX0[i],
        this.lineY0[i],
        this.lineX1[i],
        this.lineY1[i],
        this.lineWidth[i] * (0.5 + 0.5 * a),
        this.lineR[i],
        this.lineG[i],
        this.lineB[i],
        a * 0.95,
        this.lineCore[i]
      );
    }

    // 5. Acid Spit Arcs & Spawn Squirt Arcs
    for (let i = 0; i < this.arcCount; i++) {
      const t = this.arcAge[i] / this.arcLife[i];
      const tPrev = Math.max(0, t - 0.24);
      const x0 = this.arcX0[i];
      const y0 = this.arcY0[i];
      const x1 = this.arcX1[i];
      const y1 = this.arcY1[i];
      const pk = this.arcPeak[i];
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t - 4 * t * (1 - t) * pk;
      const px = x0 + (x1 - x0) * tPrev;
      const py = y0 + (y1 - y0) * tPrev - 4 * tPrev * (1 - tPrev) * pk;
      const sz = this.arcSize[i];
      const r = this.arcR[i];
      const g = this.arcG[i];
      const b = this.arcB[i];
      this.pushLineQuad(px, py, cx, cy, sz * 0.65, r, g, b, 0.85, 0.65);
      this.pushCenteredQuad(cx, cy, sz, sz, r, g, b, 0.95, 1, 0.35);
    }

    // 6. Torch Trooper Flame Cones
    for (let i = 0; i < this.coneCount; i++) {
      const t = this.coneAge[i] / this.coneLife[i];
      const fade = Math.sin(Math.min(1, t) * Math.PI);
      this.pushConeQuad(
        this.coneX[i],
        this.coneY[i],
        this.coneAngle[i],
        this.coneLen[i] * (0.7 + 0.3 * Math.min(1, t * 2.5)),
        this.coneHalfAng[i],
        fade * 0.92,
        this.coneSeed[i]
      );
    }

    // 7. Expanding Shockwave Rings
    for (let i = 0; i < this.ringCount; i++) {
      const t = this.ringAge[i] / this.ringLife[i];
      const ease = 1 - (1 - t) * (1 - t);
      const rad = this.ringR0[i] + (this.ringR1[i] - this.ringR0[i]) * ease;
      const a = (1 - t) * (1 - t) * 0.92;
      this.pushCenteredQuad(
        this.ringX[i],
        this.ringY[i],
        rad,
        rad,
        this.ringRed[i],
        this.ringGrn[i],
        this.ringBlu[i],
        a,
        2,
        this.ringThick[i]
      );
    }

    // 8. Sparks & Impact Flashes
    for (let i = 0; i < this.sparkCount; i++) {
      const t = this.sparkAge[i] / this.sparkLife[i];
      const a = (1 - t) * 0.92;
      const sz = this.sparkSize[i] * (1 - t * 0.35);
      this.pushCenteredQuad(
        this.sparkX[i],
        this.sparkY[i],
        sz,
        sz,
        this.sparkR[i],
        this.sparkG[i],
        this.sparkB[i],
        a,
        1,
        0.22
      );
    }

    this.flushBatch(camera, timeSec, true);

    // --- Alpha-blended UI-crisp World Overlays (Structure Health Bars) ---
    this.vertCount = 0;
    this.emitHealthBars(world, bounds);
    this.flushBatch(camera, timeSec, false);
  }

  private emitHealthBars(world: SimWorld, bounds: CameraBounds): void {
    const pad = 64;
    const minX = bounds.minX - pad;
    const maxX = bounds.maxX + pad;
    const minY = bounds.minY - pad;
    const maxY = bounds.maxY + pad;

    // Damaged Hive Structures
    const hs = world.hiveStructs;
    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      const hp = hs.hp[id];
      const maxHp = hs.maxHp[id];
      if (hp >= maxHp - 0.5 || maxHp <= 0) continue;
      const sx = hs.x[id];
      const sy = hs.y[id];
      if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;

      const ratio = Math.max(0, Math.min(1, hp / maxHp));
      const bw = Math.max(24, hs.footprint[id] * TILE_SIZE * 0.85);
      const bh = 4.0;
      const by = sy - hs.footprint[id] * TILE_SIZE * 0.55 - 7;

      // Dark membrane backplate
      this.pushCenteredQuad(sx, by, bw * 0.5 + 1, bh * 0.5 + 1, 0.04, 0.055, 0.063, 0.85, 0, 0);
      // Fill bar (#FF2E88 healthy -> #FFB020 low)
      const fillW = bw * ratio;
      const fillCx = sx - bw * 0.5 + fillW * 0.5;
      this.pushCenteredQuad(fillCx, by, fillW * 0.5, bh * 0.5, 1.0, 0.18 + (1 - ratio) * 0.35, 0.533 * ratio, 0.95, 0, 0);
    }

    // Damaged Defender Structures
    const ds = world.defStructs;
    for (let i = 0; i < ds.activeCount; i++) {
      const id = ds.activeList[i];
      const hp = ds.hp[id];
      const maxHp = ds.maxHp[id];
      if (hp >= maxHp - 0.5 || maxHp <= 0) continue;
      const sx = ds.x[id];
      const sy = ds.y[id];
      if (sx < minX || sx > maxX || sy < minY || sy > maxY) continue;

      const ratio = Math.max(0, Math.min(1, hp / maxHp));
      const bw = Math.max(18, ds.footprint[id] * TILE_SIZE * 0.85);
      const bh = 4.0;
      const by = sy - ds.footprint[id] * TILE_SIZE * 0.55 - 7;

      this.pushCenteredQuad(sx, by, bw * 0.5 + 1, bh * 0.5 + 1, 0.04, 0.055, 0.063, 0.85, 0, 0);
      const fillW = bw * ratio;
      const fillCx = sx - bw * 0.5 + fillW * 0.5;
      // Shielded tint cyan, otherwise Compact amber -> crimson
      if (ds.shielded[id] > 0) {
        this.pushCenteredQuad(fillCx, by, fillW * 0.5, bh * 0.5, 0.498, 0.831, 1.0, 0.95, 0, 0);
      } else {
        this.pushCenteredQuad(fillCx, by, fillW * 0.5, bh * 0.5, 1.0, 0.22 + ratio * 0.47, 0.125, 0.95, 0, 0);
      }
    }
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
