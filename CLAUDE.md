# CLAUDE.md — MAWFALL v0.1 Engineering Guide

## Commands
- `npm run dev` — Vite dev server (`http://localhost:5173`)
- `npm run build` — TypeScript check + Vite static production bundle (`base: /mawfall/`)
- `npm run preview` — Preview production build locally
- `npm test` — Vitest unit tests (`tests/sim/**/*.test.ts`, pure Node sim)
- `npm run test:e2e` — Playwright end-to-end tests + visual verification screenshots
- `npm run bench` — Headless Node sim benchmark (10,000 units + 400 defenders for 30s sim = 900 ticks; plus 25,000 stretch check)
- `npm run art` — Parametric SVG generation (`art/gen/*.ts`) -> 2× Resvg rasterization -> packed texture atlas (`public/atlas.png`, `src/render/atlasData.ts`) + contact & silhouette sheets (`docs/art/`)
- `npm run lint` — Strict TypeScript check (`tsc --noEmit`)

*(On Windows PowerShell with restricted execution policy, run via `npm.cmd` / `npx.cmd`.)*

## Architecture
- `src/sim/` — Pure TypeScript deterministic simulation (30 Hz fixed tick, mulberry32 RNG, zero DOM/WebGL imports).
  - Preallocated Structure-of-Arrays (SoA) with dense active lists & free lists for up to 30,000 hive units and 3,000 defender entities.
  - Counting-sort spatial hash (32 px cells, 6-neighbor separation cap).
  - Bucket-queued Dijkstra flow fields on the 256×160 tile grid (16-entry LRU cache; finite high traversal cost on Ramparts so ground waves flow around breaches/open gates and automatically attack sealed walls).
  - Visual/audio event ring buffers consumed by `src/render` and `src/audio` each frame.
- `src/render/` — Custom WebGL2 instanced renderer (zero per-unit JS wrappers; direct SoA Float32Array packing into instanced GPU buffers):
  - Pre-baked terrain texture, custom GLSL Bloom shader (noise-dithered frontier, 1.2s vein heartbeat toward nearest source, consumed desaturation, Scorch ash craters), instanced decals, instanced atlas sprites (with shadow pass & iridescent sheen), combat FX & 2,000 biomass motes, Hush rings, hex shield domes, conquest violet grading, and `<0.5×` zoom LOD liquid-tide glow shader.
- `src/data/` — All game balance numbers, strains, structures, defenders, adaptations, genes, lore/comms/hints text, and planet layouts/generators (Oriel, Rimeholt, Vitrine). Balance tuning lives exclusively here.
- `src/ui/` — Plain DOM & CSS HUD, screens (Title, Galaxy Map, Briefing, Landing, Silence, Tally, Archive, Pause, Settings), input handler, event feed, onboarding hints, F3 debug overlay.
- `src/audio/` — Procedural Web Audio synthesis: 6–24 voice vowel-formant choir scaling with `log10(swarm)`, release swell, voice-capped SFX merged into rain/chatter textures, Hush static glitches, Scorch ducking.
- `src/game/` — Campaign state machine, versioned `localStorage` save/load, headless autoplayer per planet.
- `art/gen/` — Parametric SVG sprite generators + key art + favicon; rasterized by `scripts/build-atlas.ts` with `@resvg/resvg-js`.

## Conventions
- **Strict Originality**: Zero names, designs, terms, or iconography from any external franchise.
- **No third-party art/audio**: 100% parametric SVG, WebGL2 shaders, procedural VFX, Web Audio synthesis, self-hosted SIL OFL fonts (`@fontsource/*`).
- **Determinism**: All gameplay randomness flows strictly through `world.rng` (mulberry32). Never call `Math.random()` inside `src/sim/`.
- **Zero per-tick allocations**: Hot loops in `src/sim/` operate solely on preallocated typed arrays.

## Debug Query Parameters
- `?debug=1` — Enables F3 telemetry overlay and debug toolbar (add biomass, spawn units, reveal/jump, instant win/loss, 10× speed).
- `?seed=<int>` — Fixed RNG seed for reproducible runs.
- `?planet=oriel|rimeholt|vitrine` — Jump straight to planet landing/play.
- `?autoplay=1` — Runs the scripted autoplayer live in browser.
- `?stress=1` — Launches the 10,000-unit stress sandbox directly.

## Milestone Status
- [x] M0 Foundation — complete (2.12 ms/tick @ 10k units, 4.72 ms/tick @ 25k units)
- [ ] M1 Oriel vertical slice + Art pipeline — in progress (art pipeline & atlas complete)
- [ ] M2 Death-Learning + Rimeholt + Campaign meta
- [ ] M3 Spectacle + Audio + LOD + Deploy
- [ ] M4 Vitrine + Cantor (stretch)
