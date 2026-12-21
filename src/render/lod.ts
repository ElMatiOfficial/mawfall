import { MAX_DEF_UNITS, MAX_HIVE } from '../sim/constants';
import type { Camera } from './camera';

export const LOD_START_ZOOM = 0.55;
export const LOD_FULL_ZOOM = 0.36;
export const MAX_LOD_UNITS = MAX_HIVE + MAX_DEF_UNITS + 1024;

const FLOATS_PER_UNIT = 8;
const STRIDE_BYTES = FLOATS_PER_UNIT * 4;

export function getLodGlowAlpha(zoom: number): number {
  if (zoom >= LOD_START_ZOOM) return 0;
  if (zoom <= LOD_FULL_ZOOM) return 1;
  const t = (LOD_START_ZOOM - zoom) / (LOD_START_ZOOM - LOD_FULL_ZOOM);
  return t * t * (3 - 2 * t);
}

export function getLodSpriteAlpha(zoom: number): number {
  if (zoom >= LOD_START_ZOOM) return 1;
  if (zoom <= 0.33) return 0;
  const t = (zoom - 0.33) / (LOD_START_ZOOM - 0.33);
  return t * t * (3 - 2 * t);
}

const LOD_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner;     // [-1 .. 1]
layout(location = 1) in vec4 aPosSize;    // worldX, worldY, corePx, haloPx
layout(location = 2) in vec4 aColorPhase; // r, g, b, shimmerPhase

uniform mat3 uViewProj;
uniform vec2 uViewport;

out vec2 vLocal;
out vec3 vColor;
out float vCoreRatio;
out float vPhase;

void main() {
  vec3 centerClip = uViewProj * vec3(aPosSize.xy, 1.0);
  float haloPx = aPosSize.w;
  vec2 offsetNdc = aCorner * haloPx * (2.0 / uViewport);

  vLocal = aCorner;
  vColor = aColorPhase.rgb;
  vCoreRatio = clamp(aPosSize.z / max(haloPx, 0.5), 0.12, 0.9);
  vPhase = aColorPhase.w;

  gl_Position = vec4(centerClip.xy + offsetNdc, 0.0, 1.0);
}
`;

const LOD_FRAG = `#version 300 es
precision highp float;

in vec2 vLocal;
in vec3 vColor;
in float vCoreRatio;
in float vPhase;

uniform float uLodAlpha;
uniform float uTime;

out vec4 fragColor;

void main() {
  float r2 = dot(vLocal, vLocal);
  if (r2 >= 1.0) discard;

  float shimmer = 0.84 + 0.16 * sin(uTime * 4.5 + vPhase);

  // Soft wide density-pooling aura (fuses dense waves into a living bioluminescent liquid tide)
  float halo = exp(-r2 * 3.4) * (1.0 - r2) * 0.15;

  // Crisp 2-4 px bio-spark + pearl-bone core
  float coreFalloff = max(vCoreRatio * vCoreRatio * 0.45, 0.012);
  float core = exp(-r2 / coreFalloff) * 0.72;

  vec3 pearlCore = vec3(0.96, 0.91, 0.88);
  vec3 rgb = mix(vColor, pearlCore, clamp(core * 0.68, 0.0, 0.75));
  float alpha = clamp((halo + core) * shimmer * uLodAlpha, 0.0, 1.0);

  fragColor = vec4(rgb, alpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Failed to create LOD shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? 'unknown error';
    gl.deleteShader(s);
    throw new Error(`LOD shader compile failed: ${log}`);
  }
  return s;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  if (!p) throw new Error('Failed to create LOD program');
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) ?? 'unknown link error';
    gl.deleteProgram(p);
    throw new Error(`LOD program link failed: ${log}`);
  }
  return p;
}

export class LodTideRenderer {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly quadVbo: WebGLBuffer;
  private readonly instanceVbo: WebGLBuffer;

  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uViewport: WebGLUniformLocation | null;
  private readonly uLodAlpha: WebGLUniformLocation | null;
  private readonly uTime: WebGLUniformLocation | null;

  private readonly data = new Float32Array(MAX_LOD_UNITS * FLOATS_PER_UNIT);
  private count = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, LOD_VERT, LOD_FRAG);

    this.uViewProj = gl.getUniformLocation(this.program, 'uViewProj');
    this.uViewport = gl.getUniformLocation(this.program, 'uViewport');
    this.uLodAlpha = gl.getUniformLocation(this.program, 'uLodAlpha');
    this.uTime = gl.getUniformLocation(this.program, 'uTime');

    const vao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const instanceVbo = gl.createBuffer();
    if (!vao || !quadVbo || !instanceVbo) {
      throw new Error('Failed to create LodTideRenderer buffers');
    }
    this.vao = vao;
    this.quadVbo = quadVbo;
    this.instanceVbo = instanceVbo;

    gl.bindVertexArray(vao);

    const corners = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instanceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE_BYTES, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE_BYTES, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  begin(): void {
    this.count = 0;
  }

  push(
    x: number,
    y: number,
    corePx: number,
    haloPx: number,
    r: number,
    g: number,
    b: number,
    phase: number
  ): void {
    if (this.count >= MAX_LOD_UNITS) return;
    const o = this.count * FLOATS_PER_UNIT;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = corePx;
    d[o + 3] = haloPx;
    d[o + 4] = r;
    d[o + 5] = g;
    d[o + 6] = b;
    d[o + 7] = phase;
    this.count++;
  }

  flush(camera: Camera, lodAlpha: number, timeSec: number): void {
    if (this.count === 0 || lodAlpha <= 0.005) return;
    const gl = this.gl;

    gl.enable(gl.BLEND);
    // Additive blending creates living bioluminescent density pooling as thousands converge
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.useProgram(this.program);

    const params = camera.getUniformParams();
    gl.uniformMatrix3fv(this.uViewProj, false, camera.getViewProjectionMatrix());
    gl.uniform2f(this.uViewport, params.viewW, params.viewH);
    gl.uniform1f(this.uLodAlpha, lodAlpha);
    gl.uniform1f(this.uTime, timeSec);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data.subarray(0, this.count * FLOATS_PER_UNIT));

    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.count);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.quadVbo);
    gl.deleteBuffer(this.instanceVbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
