import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';
import { PNG } from 'pngjs';
import { PALETTE, type SpriteSpec } from '../art/gen/common';
import { generateCompactSprites } from '../art/gen/compact';
import { generateHiveStructureSprites } from '../art/gen/hiveStructures';
import { generateHiveUnitSprites } from '../art/gen/hiveUnits';
import { generateFaviconSvg, generateMarkerSprites } from '../art/gen/markers';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ROOT = resolve(__dirname, '..');

const SCALE_2X = 2;
const PADDING = 2; // 2px transparent padding around every sprite to avoid bilinear bleeding

interface RasterSprite {
  spec: SpriteSpec;
  png: PNG;
}

interface PackedSprite {
  spec: SpriteSpec;
  png: PNG;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface SheetCategory {
  title: string;
  baseNames: string[];
}

function rasterizeSvg(svg: string, widthPx: number, heightPx: number): PNG {
  const resvg = new Resvg(svg, {
    fitTo: { mode: 'width', value: widthPx },
    font: { loadSystemFonts: false },
    shapeRendering: 2,
  });
  const rendered = resvg.render();
  const png = PNG.sync.read(rendered.asPng());
  if (png.width !== widthPx || png.height !== heightPx) {
    throw new Error(
      `Raster dimension mismatch: expected ${widthPx}x${heightPx}, got ${png.width}x${png.height}`,
    );
  }
  return png;
}

function tryShelfPack(
  items: RasterSprite[],
  atlasW: number,
  atlasH: number,
): PackedSprite[] | null {
  // Tallest-first ordering yields compact shelf utilization.
  const sorted = [...items].sort((a, b) => {
    if (b.png.height !== a.png.height) return b.png.height - a.png.height;
    if (b.png.width !== a.png.width) return b.png.width - a.png.width;
    return a.spec.name.localeCompare(b.spec.name);
  });

  const packed: PackedSprite[] = [];
  let cursorX = PADDING;
  let cursorY = PADDING;
  let shelfH = 0;

  for (const item of sorted) {
    const w = item.png.width;
    const h = item.png.height;

    if (w + PADDING * 2 > atlasW || h + PADDING * 2 > atlasH) {
      return null;
    }

    if (cursorX + w + PADDING > atlasW) {
      cursorX = PADDING;
      cursorY += shelfH + PADDING;
      shelfH = 0;
    }

    if (cursorY + h + PADDING > atlasH) {
      return null;
    }

    packed.push({
      spec: item.spec,
      png: item.png,
      x: cursorX,
      y: cursorY,
      w,
      h,
    });

    cursorX += w + PADDING;
    if (h > shelfH) shelfH = h;
  }

  return packed;
}

function packOptimalPot(items: RasterSprite[]): {
  width: number;
  height: number;
  packed: PackedSprite[];
} {
  const potSizes = [256, 512, 1024, 2048, 4096];
  const candidates: Array<{ w: number; h: number }> = [];
  for (const w of potSizes) {
    for (const h of potSizes) {
      candidates.push({ w, h });
    }
  }
  // Prefer smallest area; break ties toward squarer / wider-than-tall layouts.
  candidates.sort((a, b) => {
    const areaDiff = a.w * a.h - b.w * b.h;
    if (areaDiff !== 0) return areaDiff;
    const ratioA = Math.max(a.w / a.h, a.h / a.w);
    const ratioB = Math.max(b.w / b.h, b.h / b.w);
    if (ratioA !== ratioB) return ratioA - ratioB;
    return b.w - a.w;
  });

  for (const cand of candidates) {
    const packed = tryShelfPack(items, cand.w, cand.h);
    if (packed) {
      return { width: cand.w, height: cand.h, packed };
    }
  }
  throw new Error('Failed to pack sprites into a 4096x4096 atlas');
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}

function fillRect(
  dst: PNG,
  x0: number,
  y0: number,
  w: number,
  h: number,
  rgb: [number, number, number],
  alpha = 255,
): void {
  const xStart = Math.max(0, Math.floor(x0));
  const yStart = Math.max(0, Math.floor(y0));
  const xEnd = Math.min(dst.width, Math.floor(x0 + w));
  const yEnd = Math.min(dst.height, Math.floor(y0 + h));
  const [r, g, b] = rgb;
  for (let y = yStart; y < yEnd; y++) {
    for (let x = xStart; x < xEnd; x++) {
      const idx = (y * dst.width + x) * 4;
      dst.data[idx] = r;
      dst.data[idx + 1] = g;
      dst.data[idx + 2] = b;
      dst.data[idx + 3] = alpha;
    }
  }
}

function strokeRect(
  dst: PNG,
  x: number,
  y: number,
  w: number,
  h: number,
  rgb: [number, number, number],
): void {
  fillRect(dst, x, y, w, 1, rgb);
  fillRect(dst, x, y + h - 1, w, 1, rgb);
  fillRect(dst, x, y, 1, h, rgb);
  fillRect(dst, x + w - 1, y, 1, h, rgb);
}

/** Alpha-blend a sprite onto destination PNG, optionally forcing pure black silhouette. */
function compositeSprite(
  dst: PNG,
  src: PNG,
  dstX: number,
  dstY: number,
  forceSilhouetteRgb?: [number, number, number],
): void {
  for (let sy = 0; sy < src.height; sy++) {
    const ty = dstY + sy;
    if (ty < 0 || ty >= dst.height) continue;
    for (let sx = 0; sx < src.width; sx++) {
      const tx = dstX + sx;
      if (tx < 0 || tx >= dst.width) continue;
      const sIdx = (sy * src.width + sx) * 4;
      const sa = src.data[sIdx + 3];
      if (sa === 0) continue;

      const sr = forceSilhouetteRgb ? forceSilhouetteRgb[0] : src.data[sIdx];
      const sg = forceSilhouetteRgb ? forceSilhouetteRgb[1] : src.data[sIdx + 1];
      const sb = forceSilhouetteRgb ? forceSilhouetteRgb[2] : src.data[sIdx + 2];

      const dIdx = (ty * dst.width + tx) * 4;
      const a = sa / 255;
      const invA = 1 - a;

      dst.data[dIdx] = Math.round(sr * a + dst.data[dIdx] * invA);
      dst.data[dIdx + 1] = Math.round(sg * a + dst.data[dIdx + 1] * invA);
      dst.data[dIdx + 2] = Math.round(sb * a + dst.data[dIdx + 2] * invA);
      dst.data[dIdx + 3] = 255;
    }
  }
}

// Compact 5x7 uppercase/numeric bitmap font for crisp dependency-free QA sheet labels.
const GLYPHS_5X7: Record<string, string[]> = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '&': ['01100', '10010', '10100', '01000', '10101', '10010', '01101'],
  '(': ['00010', '00100', '01000', '01000', '01000', '00100', '00010'],
  ')': ['01000', '00100', '00010', '00010', '00010', '00100', '01000'],
  ':': ['00000', '00100', '00100', '00000', '00100', '00100', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function drawText(
  dst: PNG,
  text: string,
  x: number,
  y: number,
  rgb: [number, number, number],
  scale = 1,
): void {
  const upper = text.toUpperCase();
  let cx = x;
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i];
    const glyph = GLYPHS_5X7[ch] ?? GLYPHS_5X7[' '];
    for (let row = 0; row < 7; row++) {
      const line = glyph[row];
      for (let col = 0; col < 5; col++) {
        if (line[col] === '1') {
          fillRect(dst, cx + col * scale, y + row * scale, scale, scale, rgb);
        }
      }
    }
    cx += 6 * scale;
  }
}

interface SheetCard {
  baseName: string;
  worldW: number;
  worldH: number;
  img1x: PNG;
  img2x: PNG;
  swatch1W: number;
  swatch1H: number;
  swatch2W: number;
  swatch2H: number;
  cardW: number;
  cardH: number;
}

function buildQaSheet(
  categories: SheetCategory[],
  frame0Map: Map<string, { spec: SpriteSpec; img1x: PNG; img2x: PNG }>,
  mode: 'contact' | 'silhouette',
): PNG {
  const SHEET_W = 1480;
  const MARGIN = 24;
  const GAP = 14;
  const CARD_PAD = 10;
  const LABEL_H = 26;
  const SUB_H = 12;

  const isContact = mode === 'contact';
  const bgRgb = hexToRgb(isContact ? '#101518' : PALETTE.parchment);
  const headerRgb = hexToRgb(isContact ? PALETTE.parchment : PALETTE.compactDark);
  const accentRgb = hexToRgb(isContact ? PALETTE.bioGlow : '#5A5040');
  const cardBgRgb = hexToRgb(isContact ? '#182024' : '#E3DAC6');
  const borderRgb = hexToRgb(isContact ? '#2F3D42' : '#BEB39D');
  const meadowRgb = hexToRgb(PALETTE.meadow);
  const bloomRgb = hexToRgb(PALETTE.bloomBase);
  const parchmentRgb = hexToRgb(PALETTE.parchment);
  const textRgb = hexToRgb(isContact ? PALETTE.parchment : '#14171A');
  const dimTextRgb = hexToRgb(isContact ? '#8FA3A0' : '#585247');
  const blackRgb: [number, number, number] = [0, 0, 0];

  interface PlacedCard extends SheetCard {
    x: number;
    y: number;
  }

  interface PlacedSection {
    title: string;
    titleY: number;
    cards: PlacedCard[];
  }

  const sections: PlacedSection[] = [];
  let cursorY = MARGIN + 40; // Reserve space for top banner

  for (const cat of categories) {
    const titleY = cursorY;
    cursorY += 26;

    const cards: SheetCard[] = cat.baseNames.map((baseName) => {
      const entry = frame0Map.get(baseName);
      if (!entry) throw new Error(`Missing frame _0 for ${baseName}`);
      const { spec, img1x, img2x } = entry;
      const swatch1W = Math.max(44, spec.worldW + 16);
      const swatch1H = Math.max(44, spec.worldH + 16);
      const swatch2W = Math.max(56, img2x.width + 18);
      const swatch2H = Math.max(56, img2x.height + 18);
      const swatchRowH = Math.max(swatch1H, swatch2H);
      const minTextW = Math.max(baseName.length * 6 + 10, 116);
      const cardW = Math.max(
        minTextW,
        CARD_PAD * 2 + swatch1W + 10 + swatch2W,
      );
      const cardH = CARD_PAD + LABEL_H + swatchRowH + SUB_H + CARD_PAD;
      return {
        baseName,
        worldW: spec.worldW,
        worldH: spec.worldH,
        img1x,
        img2x,
        swatch1W,
        swatch1H: swatchRowH,
        swatch2W,
        swatch2H: swatchRowH,
        cardW,
        cardH,
      };
    });

    // Flow cards into rows inside SHEET_W - MARGIN * 2
    const placed: PlacedCard[] = [];
    let rowX = MARGIN;
    let rowY = cursorY;
    let rowMaxH = 0;

    for (const card of cards) {
      if (rowX + card.cardW > SHEET_W - MARGIN && rowX > MARGIN) {
        rowX = MARGIN;
        rowY += rowMaxH + GAP;
        rowMaxH = 0;
      }
      placed.push({ ...card, x: rowX, y: rowY });
      rowX += card.cardW + GAP;
      if (card.cardH > rowMaxH) rowMaxH = card.cardH;
    }

    sections.push({ title: cat.title, titleY, cards: placed });
    cursorY = rowY + rowMaxH + 26;
  }

  const totalH = cursorY + MARGIN;
  const out = new PNG({ width: SHEET_W, height: totalH });
  fillRect(out, 0, 0, SHEET_W, totalH, bgRgb);

  // Top sheet title banner
  const titleText = isContact
    ? 'MAWFALL V0.1 - CONTACT SHEET (1X & 2X ON SPLIT MEADOW / BLOOM)'
    : 'MAWFALL V0.1 - SILHOUETTE SHEET (1X & 2X PURE BLACK ON PARCHMENT)';
  drawText(out, titleText, MARGIN, MARGIN, headerRgb, 2);
  fillRect(out, MARGIN, MARGIN + 22, SHEET_W - MARGIN * 2, 2, accentRgb);

  for (const sec of sections) {
    drawText(out, sec.title, MARGIN, sec.titleY, accentRgb, 2);
    fillRect(out, MARGIN, sec.titleY + 18, SHEET_W - MARGIN * 2, 1, borderRgb);

    for (const card of sec.cards) {
      fillRect(out, card.x, card.y, card.cardW, card.cardH, cardBgRgb);
      strokeRect(out, card.x, card.y, card.cardW, card.cardH, borderRgb);

      // Sprite name and world pixel dimensions
      drawText(out, card.baseName, card.x + CARD_PAD, card.y + CARD_PAD, textRgb, 1);
      drawText(
        out,
        `${card.worldW}X${card.worldH}`,
        card.x + CARD_PAD,
        card.y + CARD_PAD + 11,
        dimTextRgb,
        1,
      );

      const sY = card.y + CARD_PAD + LABEL_H;
      const s1X = card.x + CARD_PAD;
      const s2X = s1X + card.swatch1W + 10;

      if (isContact) {
        // Split Meadow (#7FA34B) / Bloom (#16302F) swatch tiles
        const half1 = Math.floor(card.swatch1W / 2);
        fillRect(out, s1X, sY, half1, card.swatch1H, meadowRgb);
        fillRect(out, s1X + half1, sY, card.swatch1W - half1, card.swatch1H, bloomRgb);
        strokeRect(out, s1X, sY, card.swatch1W, card.swatch1H, borderRgb);

        const half2 = Math.floor(card.swatch2W / 2);
        fillRect(out, s2X, sY, half2, card.swatch2H, meadowRgb);
        fillRect(out, s2X + half2, sY, card.swatch2W - half2, card.swatch2H, bloomRgb);
        strokeRect(out, s2X, sY, card.swatch2W, card.swatch2H, borderRgb);
      } else {
        // Clean pale parchment swatch tiles
        fillRect(out, s1X, sY, card.swatch1W, card.swatch1H, parchmentRgb);
        strokeRect(out, s1X, sY, card.swatch1W, card.swatch1H, borderRgb);

        fillRect(out, s2X, sY, card.swatch2W, card.swatch2H, parchmentRgb);
        strokeRect(out, s2X, sY, card.swatch2W, card.swatch2H, borderRgb);
      }

      // Composite 1x and 2x sprites centered in their swatch tiles
      const c1X = s1X + Math.floor((card.swatch1W - card.img1x.width) / 2);
      const c1Y = sY + Math.floor((card.swatch1H - card.img1x.height) / 2);
      compositeSprite(out, card.img1x, c1X, c1Y, isContact ? undefined : blackRgb);

      const c2X = s2X + Math.floor((card.swatch2W - card.img2x.width) / 2);
      const c2Y = sY + Math.floor((card.swatch2H - card.img2x.height) / 2);
      compositeSprite(out, card.img2x, c2X, c2Y, isContact ? undefined : blackRgb);

      // Tiny scale indicators
      drawText(out, '1X', s1X + 2, sY + card.swatch1H + 4, dimTextRgb, 1);
      drawText(out, '2X', s2X + 2, sY + card.swatch2H + 4, dimTextRgb, 1);
    }
  }

  return out;
}

function generateAtlasDataTs(
  atlasW: number,
  atlasH: number,
  packed: PackedSprite[],
): string {
  const ordered = [...packed].sort((a, b) => a.spec.name.localeCompare(b.spec.name));
  const lines: string[] = [
    '// Auto-generated by scripts/build-atlas.ts — DO NOT EDIT MANUALLY.',
    '',
    'export interface AtlasFrame {',
    '  x: number;',
    '  y: number;',
    '  w: number;',
    '  h: number;',
    '  u0: number;',
    '  v0: number;',
    '  u1: number;',
    '  v1: number;',
    '  worldW: number;',
    '  worldH: number;',
    '}',
    '',
    `export const ATLAS_WIDTH: number = ${atlasW};`,
    `export const ATLAS_HEIGHT: number = ${atlasH};`,
    '',
    'export const ATLAS_FRAMES: Record<string, AtlasFrame> = {',
  ];

  for (const p of ordered) {
    const u0 = +(p.x / atlasW).toFixed(6);
    const v0 = +(p.y / atlasH).toFixed(6);
    const u1 = +((p.x + p.w) / atlasW).toFixed(6);
    const v1 = +((p.y + p.h) / atlasH).toFixed(6);
    lines.push(
      `  ${JSON.stringify(p.spec.name)}: { x: ${p.x}, y: ${p.y}, w: ${p.w}, h: ${p.h}, u0: ${u0}, v0: ${v0}, u1: ${u1}, v1: ${v1}, worldW: ${p.spec.worldW}, worldH: ${p.spec.worldH} },`,
    );
  }

  lines.push('};', '');
  return lines.join('\n');
}

function main(): void {
  const hiveUnits = generateHiveUnitSprites();
  const hiveStructures = generateHiveStructureSprites();
  const compactSprites = generateCompactSprites();
  const markerSprites = generateMarkerSprites();

  const allSpecs: SpriteSpec[] = [
    ...hiveUnits,
    ...hiveStructures,
    ...compactSprites,
    ...markerSprites,
  ];

  // Validate uniqueness of every frame name
  const seen = new Set<string>();
  for (const spec of allSpecs) {
    if (seen.has(spec.name)) {
      throw new Error(`Duplicate sprite name detected: ${spec.name}`);
    }
    seen.add(spec.name);
  }

  // Rasterize all sprites at 2x for the texture atlas
  const raster2x: RasterSprite[] = allSpecs.map((spec) => {
    const pxW = Math.round(spec.worldW * SCALE_2X);
    const pxH = Math.round(spec.worldH * SCALE_2X);
    const png = rasterizeSvg(spec.svg, pxW, pxH);
    return { spec, png };
  });

  // Pack into smallest power-of-two RGBA PNG with 2px transparent padding
  const { width: atlasW, height: atlasH, packed } = packOptimalPot(raster2x);
  const atlasPng = new PNG({ width: atlasW, height: atlasH });
  atlasPng.data.fill(0);

  for (const item of packed) {
    PNG.bitblt(item.png, atlasPng, 0, 0, item.w, item.h, item.x, item.y);
  }

  const publicAtlasPath = resolve(ROOT, 'public/atlas.png');
  const buildAtlasPath = resolve(ROOT, 'art/build/atlas.png');
  const atlasDataPath = resolve(ROOT, 'src/render/atlasData.ts');
  const faviconPath = resolve(ROOT, 'public/favicon.svg');
  const contactSheetPath = resolve(ROOT, 'docs/art/contact-sheet.png');
  const silhouetteSheetPath = resolve(ROOT, 'docs/art/silhouette-sheet.png');

  for (const filePath of [
    publicAtlasPath,
    buildAtlasPath,
    atlasDataPath,
    faviconPath,
    contactSheetPath,
    silhouetteSheetPath,
  ]) {
    mkdirSync(dirname(filePath), { recursive: true });
  }

  // Write packed 2x atlas to public/atlas.png and copy to art/build/atlas.png
  const atlasBuf = PNG.sync.write(atlasPng, { colorType: 6 });
  writeFileSync(publicAtlasPath, atlasBuf);
  copyFileSync(publicAtlasPath, buildAtlasPath);

  // Write TypeScript UV table
  const atlasDataSrc = generateAtlasDataTs(atlasW, atlasH, packed);
  writeFileSync(atlasDataPath, atlasDataSrc, 'utf8');

  // Write favicon SVG
  writeFileSync(faviconPath, generateFaviconSvg(), 'utf8');

  // Build visual verification QA sheets from frame _0 of every sprite
  const raster2xByName = new Map<string, RasterSprite>();
  for (const r of raster2x) {
    raster2xByName.set(r.spec.name, r);
  }

  const frame0Map = new Map<string, { spec: SpriteSpec; img1x: PNG; img2x: PNG }>();
  for (const spec of allSpecs) {
    if (!spec.name.endsWith('_0')) continue;
    const baseName = spec.name.slice(0, -2);
    const r2 = raster2xByName.get(spec.name);
    if (!r2) continue;
    const img1x = rasterizeSvg(spec.svg, spec.worldW, spec.worldH);
    frame0Map.set(baseName, { spec, img1x, img2x: r2.png });
  }

  const categories: SheetCategory[] = [
    {
      title: 'HIVE UNITS',
      baseNames: [
        'skitterling',
        'scythejaw',
        'retcher',
        'bulwark',
        'murmur',
        'delver',
        'delver_burrow',
        'cantor',
      ],
    },
    {
      title: 'HIVE STRUCTURES & PODS',
      baseNames: [
        'broodheart',
        'birthing_pit',
        'gut_pool',
        'choir_spire',
        'breach',
        'seed_cyst',
      ],
    },
    {
      title: 'COMPACT UNITS & ORIEL FAUNA',
      baseNames: ['militia', 'torch_trooper', 'gracer', 'dropship'],
    },
    {
      title: 'COMPACT STRUCTURES',
      baseNames: [
        'stronghold',
        'redoubt',
        'mortar',
        'flak',
        'glasslance',
        'rampart',
        'gate',
        'shield_mast',
        'uplink',
        'scorch_silo',
        'landing_pad',
      ],
    },
    {
      title: 'MARKERS & DECALS',
      baseNames: ['splat_hive', 'splat_acid', 'muster_flag', 'target_mark'],
    },
  ];

  // Verify every frame _0 sprite is represented on the QA sheets
  const listedCount = categories.reduce((acc, c) => acc + c.baseNames.length, 0);
  if (listedCount !== frame0Map.size) {
    throw new Error(
      `QA sheet category mismatch: listed ${listedCount}, generated ${frame0Map.size} unique sprites`,
    );
  }

  const contactPng = buildQaSheet(categories, frame0Map, 'contact');
  writeFileSync(contactSheetPath, PNG.sync.write(contactPng, { colorType: 6 }));

  const silhouettePng = buildQaSheet(categories, frame0Map, 'silhouette');
  writeFileSync(silhouetteSheetPath, PNG.sync.write(silhouettePng, { colorType: 6 }));

  const usedPx = packed.reduce((sum, p) => sum + p.w * p.h, 0);
  const fillPct = ((usedPx / (atlasW * atlasH)) * 100).toFixed(1);

  console.log(
    `[art] Built ${packed.length} frames (${frame0Map.size} unique sprites) into ${atlasW}x${atlasH} atlas (${fillPct}% fill)`,
  );
  console.log(`[art] Wrote: public/atlas.png, art/build/atlas.png, src/render/atlasData.ts`);
  console.log(`[art] Wrote: public/favicon.svg, docs/art/contact-sheet.png, docs/art/silhouette-sheet.png`);
}

main();
