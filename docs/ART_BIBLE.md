# MAWFALL — Art Bible

## Visual Direction
Top-down 2D with a subtle 3/4 shading cue (directional key light from top-left, soft offset ground shadows).
- **The Susurrus**: Wet, curved, asymmetric, chitinous pearl-bone plates over dark teal-slate flesh, pulsing magenta bioluminescence, and vivid chartreuse acid sacs.
- **The Meridian Compact**: Hard-edged, octagonal/rectangular steel and olive plating, amber hazard stripes, stark searchlights, and clinical energy cyan.

## Canonical Palette
- **Hive Flesh (dark / mid)**: `#12262B` / `#1F4A4F`
- **Carapace (pearl-bone + sheen)**: `#D8D2C0`, sheen `#9FE6D4` → `#C49BFF`
- **Bio-Glow (eyes, veins, Will, Hush)**: `#FF2E88`, core `#FFC2DD`
- **Acid (Retcher, Gut Pools)**: `#D7FF3A`
- **Bloom**: `#16302F` base with `#FF2E88` pulsing veins (60%)
- **Compact Steel / Olive / Hull**: `#6B7480` / `#5E6B3A` / `#2B2F36`
- **Hazard / Tracers / Energy / Fire**: `#FFB020` / `#FFF6D5` / `#7FD4FF` / `#FF7A1A`→`#FFD15C`
- **UI**: Panel `rgba(10, 14, 16, 0.85)`, Text `#EDE6D6`, Secondary `#8FA3A0`
- **Consumed Ground**: Lerp toward `#3A3330` with faint magenta capillaries

## Parametric SVG Pipeline
Every unit, structure, projectile, and prop is authored as pure TypeScript parametric SVG in `art/gen/*.ts` (2–4 animation frames per animated sprite). Running `npm run art` rasterizes all frames at 2× scale via `@resvg/resvg-js`, packs them into `public/atlas.png` + `src/render/atlasData.ts`, and outputs visual QA sheets:
- `docs/art/contact-sheet.png` — All sprites at 1× and 2× on neutral and Bloom backgrounds.
- `docs/art/silhouette-sheet.png` — Pure black silhouettes at 1× and 2× to verify instant silhouette readability.
