/// <reference types="vite/client" />

import {
  DefStructId,
  DefUnitId,
  HiveStructId,
  StrainId,
} from '../sim/constants';
import {
  ATLAS_FRAMES,
  ATLAS_HEIGHT,
  ATLAS_WIDTH,
  type AtlasFrame,
} from './atlasData';

export type { AtlasFrame };
export { ATLAS_WIDTH, ATLAS_HEIGHT, ATLAS_FRAMES };

const FALLBACK_FRAME: AtlasFrame = {
  x: 0,
  y: 0,
  w: 16,
  h: 16,
  u0: 0,
  v0: 0,
  u1: 1,
  v1: 1,
  worldW: 16,
  worldH: 16,
};

function lookupFrame(key: string, fallbackWorldSize = 16): AtlasFrame {
  const f = ATLAS_FRAMES[key];
  if (f) return f;
  return {
    ...FALLBACK_FRAME,
    worldW: fallbackWorldSize,
    worldH: fallbackWorldSize,
  };
}

function buildFrameStrip(prefix: string, count: number, fallbackSize = 16): AtlasFrame[] {
  const out: AtlasFrame[] = new Array(count);
  const f0 = lookupFrame(`${prefix}_0`, fallbackSize);
  for (let i = 0; i < count; i++) {
    out[i] = ATLAS_FRAMES[`${prefix}_${i}`] ?? f0;
  }
  return out;
}

// Pre-indexed zero-allocation frame tables keyed directly by numeric sim IDs
export const HIVE_STRAIN_FRAMES: readonly (readonly AtlasFrame[])[] = (() => {
  const table: AtlasFrame[][] = [];
  table[StrainId.Skitterling] = buildFrameStrip('skitterling', 4, 10);
  table[StrainId.Scythejaw] = buildFrameStrip('scythejaw', 4, 16);
  table[StrainId.Retcher] = buildFrameStrip('retcher', 4, 16);
  table[StrainId.Bulwark] = buildFrameStrip('bulwark', 4, 34);
  table[StrainId.Murmur] = buildFrameStrip('murmur', 4, 14);
  table[StrainId.Delver] = buildFrameStrip('delver', 4, 20);
  table[StrainId.Cantor] = buildFrameStrip('cantor', 4, 56);
  return table;
})();

export const DELVER_BURROW_FRAMES: readonly AtlasFrame[] = buildFrameStrip('delver_burrow', 4, 20);

export const HIVE_STRUCT_FRAMES: readonly (readonly AtlasFrame[])[] = (() => {
  const table: AtlasFrame[][] = [];
  table[HiveStructId.Broodheart] = buildFrameStrip('broodheart', 2, 64);
  table[HiveStructId.BirthingPit] = buildFrameStrip('birthing_pit', 2, 32);
  table[HiveStructId.GutPool] = buildFrameStrip('gut_pool', 2, 32);
  table[HiveStructId.ChoirSpire] = buildFrameStrip('choir_spire', 2, 48);
  table[HiveStructId.Breach] = buildFrameStrip('breach', 2, 32);
  return table;
})();

export const SEED_CYST_FRAMES: readonly AtlasFrame[] = buildFrameStrip('seed_cyst', 2, 16);

export const DEF_UNIT_FRAMES: readonly (readonly AtlasFrame[])[] = (() => {
  const table: AtlasFrame[][] = [];
  table[DefUnitId.Militia] = buildFrameStrip('militia', 2, 12);
  table[DefUnitId.TorchTrooper] = buildFrameStrip('torch_trooper', 2, 14);
  table[DefUnitId.Gracer] = buildFrameStrip('gracer', 2, 16);
  return table;
})();

export const DROPSHIP_FRAMES: readonly AtlasFrame[] = buildFrameStrip('dropship', 2, 48);

export const DEF_STRUCT_FRAMES: readonly (readonly AtlasFrame[])[] = (() => {
  const table: AtlasFrame[][] = [];
  table[DefStructId.Stronghold] = buildFrameStrip('stronghold', 2, 72);
  table[DefStructId.Redoubt] = buildFrameStrip('redoubt', 2, 32);
  table[DefStructId.Mortar] = buildFrameStrip('mortar', 2, 32);
  table[DefStructId.Flak] = buildFrameStrip('flak', 2, 32);
  table[DefStructId.Glasslance] = buildFrameStrip('glasslance', 2, 36);
  table[DefStructId.Rampart] = buildFrameStrip('rampart', 2, 18);
  table[DefStructId.Gate] = buildFrameStrip('gate', 2, 32);
  table[DefStructId.ShieldMast] = buildFrameStrip('shield_mast', 2, 36);
  table[DefStructId.Uplink] = buildFrameStrip('uplink', 2, 36);
  table[DefStructId.ScorchSilo] = buildFrameStrip('scorch_silo', 2, 48);
  table[DefStructId.LandingPad] = buildFrameStrip('landing_pad', 2, 52);
  return table;
})();

export const DECAL_SPLAT_HIVE: AtlasFrame = lookupFrame('splat_hive_0', 14);
export const DECAL_SPLAT_ACID: AtlasFrame = lookupFrame('splat_acid_0', 14);
export const MARKER_MUSTER_FLAG: AtlasFrame = lookupFrame('muster_flag_0', 24);
export const MARKER_TARGET_MARK: AtlasFrame = lookupFrame('target_mark_0', 28);

export class AtlasManager {
  private readonly gl: WebGL2RenderingContext;
  readonly texture: WebGLTexture;
  loaded = false;
  readonly ready: Promise<void>;
  private destroyed = false;

  readonly hiveStrainFrames = HIVE_STRAIN_FRAMES;
  readonly delverBurrowFrames = DELVER_BURROW_FRAMES;
  readonly hiveStructFrames = HIVE_STRUCT_FRAMES;
  readonly seedCystFrames = SEED_CYST_FRAMES;
  readonly defUnitFrames = DEF_UNIT_FRAMES;
  readonly dropshipFrames = DROPSHIP_FRAMES;
  readonly defStructFrames = DEF_STRUCT_FRAMES;

  constructor(gl: WebGL2RenderingContext, atlasUrl?: string) {
    this.gl = gl;
    const tex = gl.createTexture();
    if (!tex) throw new Error('Failed to create atlas WebGL2 texture');
    this.texture = tex;

    // Initialize 1x1 transparent-safe fallback texture so rendering never stalls before image load
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA8,
      1,
      1,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array([216, 210, 192, 255])
    );
    gl.bindTexture(gl.TEXTURE_2D, null);

    const baseUrl =
      typeof import.meta !== 'undefined' &&
      import.meta.env &&
      typeof import.meta.env.BASE_URL === 'string'
        ? import.meta.env.BASE_URL
        : '/';
    const resolvedUrl = atlasUrl ?? `${baseUrl}atlas.png`;

    this.ready = this.loadImage(resolvedUrl);
  }

  private loadImage(url: string): Promise<void> {
    return new Promise<void>((resolve) => {
      if (typeof Image === 'undefined') {
        resolve();
        return;
      }

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.destroyed) {
          resolve();
          return;
        }
        const gl = this.gl;
        gl.bindTexture(gl.TEXTURE_2D, this.texture);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, 0);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
        // WebGL2 supports mipmaps on NPOT textures: eliminates shimmer on 0.5x-1x zoom while keeping 2x crisp
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, null);
        this.loaded = true;
        resolve();
      };
      img.onerror = () => {
        // Keep fallback texture silently so app never crashes if atlas is temporarily absent
        resolve();
      };
      img.src = url;
    });
  }

  destroy(): void {
    this.destroyed = true;
    this.gl.deleteTexture(this.texture);
  }
}
