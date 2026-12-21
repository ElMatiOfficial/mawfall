import { MAP_H, MAP_TILES, MAP_W, WORLD_H, WORLD_W } from '../sim/constants';
import type { Camera } from './camera';

const BLOOM_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aPos;
layout(location = 1) in vec2 aUv;

uniform mat3 uViewProj;

out vec2 vUv;
out vec2 vWorldPos;

void main() {
  vUv = aUv;
  vWorldPos = aPos;
  vec3 clip = uViewProj * vec3(aPos, 1.0);
  gl_Position = vec4(clip.xy, 0.0, 1.0);
}
`;

const BLOOM_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in vec2 vWorldPos;

uniform sampler2D uTerrainTex;
uniform sampler2D uBloomDataTex;
uniform sampler2D uExtraDataTex;
uniform float uTime;
uniform float uConquest;
uniform float uAlarm;

out vec4 fragColor;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.55;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    v += a * vnoise(p);
    p = rot * p * 2.04 + vec2(17.1, 9.7);
    a *= 0.45;
  }
  return v;
}

void main() {
  vec3 terrain = texture(uTerrainTex, vUv).rgb;
  vec4 bData = texture(uBloomDataTex, vUv);
  vec2 eData = texture(uExtraDataTex, vUv).rg;

  float bloomRaw = bData.r;
  float floraRatio = bData.g;
  float ashRaw = bData.b;
  float sourceDist = bData.a; // 0..1 representing distance to nearest Bloom source
  float gutRaw = eData.r;
  float hushRaw = eData.g;

  // Multi-octave world-space organic noise for webbed edges, veins, and ash
  vec2 wp = vWorldPos;
  float nMacro = fbm3(wp * 0.032);
  float nDetail = fbm3(wp * 0.115 + vec2(4.2, 7.9));
  float nMicro = vnoise(wp * 0.34);

  // 1. Flora consumption desaturation toward #3A3330 with faint magenta capillaries
  float consumed = clamp(1.0 - floraRatio, 0.0, 1.0);
  vec3 consumedCol = vec3(0.227, 0.200, 0.188); // #3A3330
  float capRidge = 1.0 - abs(vnoise(wp * 0.11 + vec2(nMacro * 1.8)) * 2.0 - 1.0);
  float faintCap = pow(clamp(capRidge, 0.0, 1.0), 6.0) * consumed;
  vec3 groundCol = mix(terrain, consumedCol, consumed * 0.78);
  groundCol += vec3(1.0, 0.180, 0.533) * faintCap * 0.24;

  // 2. Organic noise-dithered Bloom frontier (wet webbed tendrils, zero blocky squares)
  float edgeWarp = (nMacro - 0.5) * 0.34 + (nDetail - 0.5) * 0.16;
  float warpedBloom = bloomRaw + edgeWarp;

  // Core fleshy carpet + delicate creeping filament fringe
  float bloomCore = smoothstep(0.45, 0.60, warpedBloom);
  float tendrilPattern = smoothstep(0.46, 0.66, nDetail * 0.65 + (1.0 - abs(nMacro - 0.5) * 2.0) * 0.50);
  float bloomFringe = smoothstep(0.27, 0.50, warpedBloom) * tendrilPattern * (1.0 - bloomCore);
  float bloomMask = clamp(bloomCore + bloomFringe * 0.85, 0.0, 1.0);

  // Base living Bloom flesh (#16302F) with dark crevices (#0D2021) and wet top-left sheen (#1F4A4F)
  vec3 bloomDark = vec3(0.055, 0.130, 0.135);
  vec3 bloomBase = vec3(0.086, 0.188, 0.184); // #16302F
  vec3 bloomWet  = vec3(0.122, 0.290, 0.310); // #1F4A4F
  float ridgeHeight = nMacro * 0.65 + nDetail * 0.35;
  vec3 bloomCol = mix(bloomDark, bloomBase, smoothstep(0.22, 0.62, ridgeHeight));
  // Subtle wet directional sheen biased top-left
  float wetSpec = smoothstep(0.68, 0.88, nDetail + (nMacro - 0.5) * 0.4);
  bloomCol = mix(bloomCol, bloomWet, wetSpec * 0.55);

  // Branching bioluminescent vein network
  float vField1 = 1.0 - abs(vnoise(wp * 0.068 + vec2(nMacro * 2.4, -nMacro * 1.9)) * 2.0 - 1.0);
  float vField2 = 1.0 - abs(vnoise(wp * 0.145 + vec2(-nDetail * 1.6, nMacro * 2.1)) * 2.0 - 1.0);
  float veins = max(pow(clamp(vField1, 0.0, 1.0), 6.0), pow(clamp(vField2, 0.0, 1.0), 8.5) * 0.65);

  // 1.2s heartbeat pulse traveling INWARD along sourceDist toward nearest source (sourceDist -> 0)
  float beatArg = fract(sourceDist * 3.6 + uTime / 1.2);
  // Double-peak systolic/diastolic cardiac pulse
  float beatMain = exp(-pow((beatArg - 0.18) / 0.11, 2.0));
  float beatEcho = exp(-pow((beatArg - 0.42) / 0.13, 2.0)) * 0.45;
  float heartbeat = clamp(beatMain + beatEcho, 0.0, 1.0);

  vec3 bioMagenta = vec3(1.0, 0.180, 0.533); // #FF2E88
  vec3 bioCore    = vec3(1.0, 0.761, 0.867); // #FFC2DD
  vec3 acidGlow   = vec3(0.843, 1.0, 0.227); // #D7FF3A

  // Veins glow at ~60% magenta baseline and surge bright with #FFC2DD core on each 1.2s pulse
  float veinIntensity = veins * (0.42 + heartbeat * 0.82);
  vec3 veinCol = mix(bioMagenta, bioCore, heartbeat * 0.55 * veins);
  // Subtle chartreuse acid capillary enrichment inside Gut Pool radii
  if (gutRaw > 0.02) {
    float gutVein = pow(clamp(vField2, 0.0, 1.0), 5.0) * gutRaw;
    veinCol = mix(veinCol, acidGlow, clamp(gutRaw * 0.35, 0.0, 0.42));
    bloomCol += acidGlow * gutVein * 0.22;
  }
  bloomCol += veinCol * veinIntensity * 0.78;
  // Subtle fleshy rim glow along the creeping frontier
  float frontierEdge = smoothstep(0.32, 0.52, warpedBloom) * (1.0 - smoothstep(0.52, 0.72, warpedBloom));
  bloomCol += bioMagenta * frontierEdge * (0.14 + heartbeat * 0.14);

  vec3 col = mix(groundCol, bloomCol, bloomMask);

  // Subtle Hush harmonic tint across jammed ground
  if (hushRaw > 0.02) {
    float hushWave = sin(wp.x * 0.025 + wp.y * 0.025 - uTime * 2.2) * 0.5 + 0.5;
    col = mix(col, col * vec3(0.94, 0.86, 1.04) + vec3(0.06, 0.01, 0.07), hushRaw * (0.16 + hushWave * 0.08));
  }

  // 3. Scorch ash craters (#181415 charred earth + flickering #FF7A1A smoldering ember flecks)
  if (ashRaw > 0.01) {
    float ashMask = smoothstep(0.08, 0.36, ashRaw + (nMacro - 0.5) * 0.22);
    vec3 ashChar = vec3(0.094, 0.078, 0.082) * (0.78 + nDetail * 0.42); // #181415
    float crackMask = pow(clamp(1.0 - abs(nDetail * 2.0 - 1.0), 0.0, 1.0), 7.0);
    float emberFlicker = 0.55 + 0.45 * sin(uTime * 5.2 + nMicro * 24.0 + wp.x * 0.11);
    float emberFlecks = smoothstep(0.76, 0.92, nMicro * 0.7 + crackMask * 0.55) * ashRaw * emberFlicker;
    vec3 emberCol = mix(vec3(1.0, 0.478, 0.102), vec3(1.0, 0.820, 0.361), emberFlicker); // #FF7A1A -> #FFD15C
    vec3 scorched = ashChar + emberCol * emberFlecks * 1.15;
    col = mix(col, scorched, ashMask * 0.94);
  }

  // 4. Conquest color grading: drop saturation up to 40% & shift atmosphere toward bruised violet #3B2140 + drifting spore haze
  float conq = clamp(uConquest, 0.0, 1.0);
  if (conq > 0.001) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(luma), conq * 0.40);

    vec3 bruisedViolet = vec3(0.231, 0.129, 0.251); // #3B2140
    col = mix(col, col * vec3(0.88, 0.74, 0.94) * 0.88 + bruisedViolet * 0.26, conq * 0.72);

    // Drifting multi-layer atmospheric spore haze
    float haze1 = fbm3(wp * 0.0065 + vec2(uTime * 0.032, -uTime * 0.014));
    float haze2 = fbm3(wp * 0.0135 + vec2(-uTime * 0.022, uTime * 0.028));
    float haze = smoothstep(0.32, 0.82, haze1 * 0.65 + haze2 * 0.35);
    vec3 sporeCol = mix(bruisedViolet, vec3(0.58, 0.20, 0.45), haze2 * 0.45);
    col = mix(col, sporeCol, haze * conq * 0.34);
  }

  // Subtle amber-red atmospheric tension edge when Alarm reaches Scorch Protocol (>= 75%)
  if (uAlarm > 0.75) {
    float aFactor = (uAlarm - 0.75) * 4.0;
    float edgeDist = length((vUv - 0.5) * vec2(1.4, 1.0));
    float alarmPulse = 0.5 + 0.5 * sin(uTime * 4.2);
    col += vec3(0.18, 0.05, 0.02) * smoothstep(0.45, 0.95, edgeDist) * aFactor * (0.25 + alarmPulse * 0.25);
  }

  fragColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Failed to create WebGL2 shader');
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader) ?? 'unknown shader error';
    gl.deleteShader(shader);
    throw new Error(`Bloom shader compile failed: ${info}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  if (!prog) throw new Error('Failed to create WebGL2 program');
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(prog) ?? 'unknown link error';
    gl.deleteProgram(prog);
    throw new Error(`Bloom program link failed: ${info}`);
  }
  return prog;
}

export class BloomRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly vbo: WebGLBuffer;
  private readonly terrainTex: WebGLTexture;
  private readonly bloomDataTex: WebGLTexture;
  private readonly extraDataTex: WebGLTexture;

  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uTerrainTex: WebGLUniformLocation | null;
  private readonly uBloomDataTex: WebGLUniformLocation | null;
  private readonly uExtraDataTex: WebGLUniformLocation | null;
  private readonly uTime: WebGLUniformLocation | null;
  private readonly uConquest: WebGLUniformLocation | null;
  private readonly uAlarm: WebGLUniformLocation | null;

  // Preallocated CPU staging buffers (zero per-frame allocations)
  private readonly bloomPixels = new Uint8Array(MAP_TILES * 4);
  private readonly extraPixels = new Uint8Array(MAP_TILES * 2);
  private lastUploadedTick = -1;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, BLOOM_VERT, BLOOM_FRAG);

    this.uViewProj = gl.getUniformLocation(this.program, 'uViewProj');
    this.uTerrainTex = gl.getUniformLocation(this.program, 'uTerrainTex');
    this.uBloomDataTex = gl.getUniformLocation(this.program, 'uBloomDataTex');
    this.uExtraDataTex = gl.getUniformLocation(this.program, 'uExtraDataTex');
    this.uTime = gl.getUniformLocation(this.program, 'uTime');
    this.uConquest = gl.getUniformLocation(this.program, 'uConquest');
    this.uAlarm = gl.getUniformLocation(this.program, 'uAlarm');

    // Full-world quad (x, y, u, v) as TRIANGLE_STRIP
    const quadData = new Float32Array([
      0, 0, 0, 0,
      WORLD_W, 0, 1, 0,
      0, WORLD_H, 0, 1,
      WORLD_W, WORLD_H, 1, 1,
    ]);

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    if (!vao || !vbo) throw new Error('Failed to create Bloom quad VAO/VBO');
    this.vao = vao;
    this.vbo = vbo;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, quadData, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 16, 8);
    gl.bindVertexArray(null);

    // 1. Baked terrain texture (1x1 fallback until onPlanetLoaded)
    this.terrainTex = this.createLinearTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.terrainTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([36, 48, 42, 255])
    );

    // 2. Bloom/Flora/Ash/SourceDist 256x160 RGBA8 texture
    this.bloomDataTex = this.createLinearTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.bloomDataTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      MAP_W,
      MAP_H,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.bloomPixels
    );

    // 3. Extra gutBoost + hushMask 256x160 RG8 texture
    this.extraDataTex = this.createLinearTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.extraDataTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RG8,
      MAP_W,
      MAP_H,
      0,
      gl.RG,
      gl.UNSIGNED_BYTE,
      this.extraPixels
    );

    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  private createLinearTexture(): WebGLTexture {
    const gl = this.gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create WebGL2 texture');
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  setTerrainCanvas(canvas: HTMLCanvasElement): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.terrainTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.bindTexture(gl.TEXTURE_2D, null);
    this.lastUploadedTick = -1;
  }

  markDirty(): void {
    this.lastUploadedTick = -1;
  }

  updateBloomData(
    tick: number,
    bloom: Uint8Array,
    flora: Float32Array,
    floraMax: Float32Array,
    ashTimer: Float32Array,
    bloomSourceDist: Uint8Array,
    gutBoost: Uint8Array,
    hushMask: Uint8Array
  ): void {
    if (tick === this.lastUploadedTick) return;
    this.lastUploadedTick = tick;

    const bp = this.bloomPixels;
    const ep = this.extraPixels;

    for (let i = 0; i < MAP_TILES; i++) {
      const o4 = i << 2;
      bp[o4] = bloom[i];

      const fMax = floraMax[i];
      if (fMax > 0.001) {
        const ratio = flora[i] / fMax;
        bp[o4 + 1] = ratio <= 0 ? 0 : ratio >= 1 ? 255 : (ratio * 255) | 0;
      } else {
        bp[o4 + 1] = 255;
      }

      const ash = ashTimer[i];
      if (ash > 0.01) {
        const aVal = 48 + (ash / 90) * 207;
        bp[o4 + 2] = aVal > 255 ? 255 : aVal | 0;
      } else {
        bp[o4 + 2] = 0;
      }

      // Scale tile source distance smoothly into 0..255 so 1.2s heartbeat waves flow inward cleanly
      const distScaled = bloomSourceDist[i] * 12;
      bp[o4 + 3] = distScaled > 255 ? 255 : distScaled;

      const o2 = i << 1;
      const gBoost = gutBoost[i] * 85;
      ep[o2] = gBoost > 255 ? 255 : gBoost;
      ep[o2 + 1] = hushMask[i] > 0 ? 255 : 0;
    }

    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomDataTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAP_W, MAP_H, gl.RGBA, gl.UNSIGNED_BYTE, bp);

    gl.bindTexture(gl.TEXTURE_2D, this.extraDataTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MAP_W, MAP_H, gl.RG, gl.UNSIGNED_BYTE, ep);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  render(camera: Camera, timeSec: number, conquestProgress: number, alarm01: number): void {
    const gl = this.gl;
    gl.disable(gl.BLEND);
    gl.useProgram(this.program);

    gl.uniformMatrix3fv(this.uViewProj, false, camera.getViewProjectionMatrix());
    gl.uniform1f(this.uTime, timeSec);
    gl.uniform1f(this.uConquest, conquestProgress);
    gl.uniform1f(this.uAlarm, alarm01);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.terrainTex);
    gl.uniform1i(this.uTerrainTex, 0);

    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomDataTex);
    gl.uniform1i(this.uBloomDataTex, 1);

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.extraDataTex);
    gl.uniform1i(this.uExtraDataTex, 2);

    gl.bindVertexArray(this.vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteTexture(this.terrainTex);
    gl.deleteTexture(this.bloomDataTex);
    gl.deleteTexture(this.extraDataTex);
    gl.deleteBuffer(this.vbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
