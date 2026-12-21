import type { Camera } from './camera';

export const MAX_SPRITE_INSTANCES = 36_000;
const FLOATS_PER_INSTANCE = 12;
const STRIDE_BYTES = FLOATS_PER_INSTANCE * 4;

const SPRITE_VERT = `#version 300 es
precision highp float;

layout(location = 0) in vec2 aCorner; // [-0.5 .. 0.5]
layout(location = 1) in vec4 aTrans;  // x, y, rot, alpha
layout(location = 2) in vec4 aRect;   // w, h, u0, v0
layout(location = 3) in vec4 aMeta;   // u1, v1, hitFlash, sheenMode

uniform mat3 uViewProj;
uniform vec2 uShadowOffset;
uniform float uShadowPass;

out vec2 vUv;
out float vAlpha;
out float vHitFlash;
out float vSheenMode;
out float vPhase;

void main() {
  vec2 size = aRect.xy;
  if (uShadowPass > 0.5) {
    size *= vec2(1.03, 0.96);
  }

  vec2 local = aCorner * size;
  float c = cos(aTrans.z);
  float s = sin(aTrans.z);
  vec2 worldPos = aTrans.xy + vec2(local.x * c - local.y * s, local.x * s + local.y * c);
  if (uShadowPass > 0.5) {
    worldPos += uShadowOffset;
  }

  vec2 uvFrac = aCorner + 0.5;
  vUv = mix(aRect.zw, aMeta.xy, uvFrac);
  vAlpha = aTrans.w;
  vHitFlash = aMeta.z;
  vSheenMode = aMeta.w;
  vPhase = aTrans.z * 1.7 + (aTrans.x + aTrans.y) * 0.018;

  vec3 clip = uViewProj * vec3(worldPos, 1.0);
  gl_Position = vec4(clip.xy, 0.0, 1.0);
}
`;

const SPRITE_FRAG = `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;
in float vHitFlash;
in float vSheenMode;
in float vPhase;

uniform sampler2D uAtlasTex;
uniform float uShadowPass;
uniform float uTime;
uniform float uConquest;

out vec4 fragColor;

void main() {
  vec4 tex = texture(uAtlasTex, vUv);
  float alpha = tex.a * vAlpha;
  if (alpha < 0.015) discard;

  if (uShadowPass > 0.5) {
    // Soft top-left directional cast ground shadow
    fragColor = vec4(0.03, 0.05, 0.06, alpha * 0.36);
    return;
  }

  vec3 col = tex.rgb;

  // Pearl-bone iridescent oil-slick sheen (#9FE6D4 -> #C49BFF) for Hive organisms
  if (vSheenMode > 0.5) {
    float maxC = max(col.r, max(col.g, col.b));
    float minC = min(col.r, min(col.g, col.b));
    float sat = maxC > 0.001 ? (maxC - minC) / maxC : 0.0;
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    // Target bright low-saturation pearl-bone carapace (#D8D2C0)
    float boneMask = smoothstep(0.58, 0.84, luma) * (1.0 - smoothstep(0.10, 0.34, sat));
    if (boneMask > 0.01) {
      float wave = 0.5 + 0.5 * sin(vPhase + uTime * 1.85 + vUv.x * 16.0 - vUv.y * 12.0);
      vec3 oilAqua = vec3(0.624, 0.902, 0.831);   // #9FE6D4
      vec3 oilOrchid = vec3(0.769, 0.608, 1.000); // #C49BFF
      vec3 sheenCol = mix(oilAqua, oilOrchid, wave);
      col = mix(col, mix(col, sheenCol, 0.55) * 1.08, boneMask * 0.34 * vSheenMode);
    }
  } else if (vSheenMode < -1.5) {
    // Invalid placement ghost tint (red)
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(0.95, 0.20, 0.30), vec3(1.0, 0.45, 0.50), luma);
  } else if (vSheenMode < -0.5) {
    // Valid placement ghost tint (bio-mint green)
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(vec3(0.18, 0.88, 0.58), vec3(0.65, 1.0, 0.84), luma);
  }

  // Damage hit flash (crisp white-magenta impact flare)
  if (vHitFlash > 0.01) {
    vec3 flashCol = vec3(1.0, 0.90, 0.96);
    col = mix(col, flashCol, clamp(vHitFlash * 0.85, 0.0, 0.92));
  }

  // Match conquest atmospheric grading softly so sprites sit inside the world
  if (uConquest > 0.001 && vSheenMode >= 0.0) {
    float luma = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, vec3(luma), uConquest * 0.24);
    col = mix(col, col * vec3(0.92, 0.82, 0.98), uConquest * 0.45);
  }

  fragColor = vec4(col, alpha);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const s = gl.createShader(type);
  if (!s) throw new Error('Failed to create sprite shader');
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(s) ?? 'unknown error';
    gl.deleteShader(s);
    throw new Error(`Sprite shader compile failed: ${log}`);
  }
  return s;
}

function createProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const p = gl.createProgram();
  if (!p) throw new Error('Failed to create sprite program');
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(p) ?? 'unknown link error';
    gl.deleteProgram(p);
    throw new Error(`Sprite program link failed: ${log}`);
  }
  return p;
}

export class SpriteBatcher {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly quadVbo: WebGLBuffer;
  private readonly instanceVbo: WebGLBuffer;

  private readonly uViewProj: WebGLUniformLocation | null;
  private readonly uAtlasTex: WebGLUniformLocation | null;
  private readonly uShadowOffset: WebGLUniformLocation | null;
  private readonly uShadowPass: WebGLUniformLocation | null;
  private readonly uTime: WebGLUniformLocation | null;
  private readonly uConquest: WebGLUniformLocation | null;

  private readonly data = new Float32Array(MAX_SPRITE_INSTANCES * FLOATS_PER_INSTANCE);
  private count = 0;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.program = createProgram(gl, SPRITE_VERT, SPRITE_FRAG);

    this.uViewProj = gl.getUniformLocation(this.program, 'uViewProj');
    this.uAtlasTex = gl.getUniformLocation(this.program, 'uAtlasTex');
    this.uShadowOffset = gl.getUniformLocation(this.program, 'uShadowOffset');
    this.uShadowPass = gl.getUniformLocation(this.program, 'uShadowPass');
    this.uTime = gl.getUniformLocation(this.program, 'uTime');
    this.uConquest = gl.getUniformLocation(this.program, 'uConquest');

    const vao = gl.createVertexArray();
    const quadVbo = gl.createBuffer();
    const instanceVbo = gl.createBuffer();
    if (!vao || !quadVbo || !instanceVbo) {
      throw new Error('Failed to create SpriteBatcher GPU buffers');
    }
    this.vao = vao;
    this.quadVbo = quadVbo;
    this.instanceVbo = instanceVbo;

    gl.bindVertexArray(vao);

    // Static unit quad corners as TRIANGLE_STRIP
    const corners = new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadVbo);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 8, 0);
    gl.vertexAttribDivisor(0, 0);

    // Preallocated dynamic instance buffer (36,000 * 48 bytes = 1.72 MB)
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceVbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);

    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE_BYTES, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE_BYTES, 16);
    gl.vertexAttribDivisor(2, 1);

    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE_BYTES, 32);
    gl.vertexAttribDivisor(3, 1);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  beginFrame(): void {
    this.count = 0;
  }

  getInstanceCount(): number {
    return this.count;
  }

  /**
   * Push one sprite instance into the preallocated batch buffer.
   * sheenMode: 0 = standard, >0 = hive pearl-bone oil-slick sheen, -1 = valid ghost, -2 = invalid ghost.
   */
  push(
    x: number,
    y: number,
    rot: number,
    w: number,
    h: number,
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    alpha = 1.0,
    hitFlash = 0.0,
    sheenMode = 0.0
  ): void {
    if (this.count >= MAX_SPRITE_INSTANCES) return;
    const o = this.count * FLOATS_PER_INSTANCE;
    const d = this.data;
    d[o] = x;
    d[o + 1] = y;
    d[o + 2] = rot;
    d[o + 3] = alpha;
    d[o + 4] = w;
    d[o + 5] = h;
    d[o + 6] = u0;
    d[o + 7] = v0;
    d[o + 8] = u1;
    d[o + 9] = v1;
    d[o + 10] = hitFlash;
    d[o + 11] = sheenMode;
    this.count++;
  }

  /** Upload all queued instances for the frame in a single GPU transfer. */
  upload(): void {
    if (this.count === 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    gl.bufferSubData(
      gl.ARRAY_BUFFER,
      0,
      this.data.subarray(0, this.count * FLOATS_PER_INSTANCE)
    );
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  /**
   * Render a contiguous range [start .. start + rangeCount) from the uploaded instance buffer.
   * Optionally draws a top-left directional offset shadow pass first from the exact same GPU data.
   */
  drawRange(
    start: number,
    rangeCount: number,
    atlasTex: WebGLTexture,
    camera: Camera,
    timeSec: number,
    conquestProgress: number,
    drawShadow: boolean,
    shadowOffsetX = 3.0,
    shadowOffsetY = 3.5
  ): void {
    if (rangeCount <= 0) return;
    const gl = this.gl;

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.program);

    gl.uniformMatrix3fv(this.uViewProj, false, camera.getViewProjectionMatrix());
    gl.uniform1f(this.uTime, timeSec);
    gl.uniform1f(this.uConquest, conquestProgress);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTex);
    gl.uniform1i(this.uAtlasTex, 0);

    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instanceVbo);
    const byteOff = start * STRIDE_BYTES;
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, STRIDE_BYTES, byteOff);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, STRIDE_BYTES, byteOff + 16);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, STRIDE_BYTES, byteOff + 32);

    // Pass 1: Offset soft ground shadow
    if (drawShadow) {
      gl.uniform2f(this.uShadowOffset, shadowOffsetX, shadowOffsetY);
      gl.uniform1f(this.uShadowPass, 1.0);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rangeCount);
    }

    // Pass 2: Lit atlas sprite
    gl.uniform2f(this.uShadowOffset, 0.0, 0.0);
    gl.uniform1f(this.uShadowPass, 0.0);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rangeCount);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  destroy(): void {
    const gl = this.gl;
    gl.deleteBuffer(this.quadVbo);
    gl.deleteBuffer(this.instanceVbo);
    gl.deleteVertexArray(this.vao);
    gl.deleteProgram(this.program);
  }
}
