# CLAUDE.md — MAWFALL v0.1 Engineering Guide

## Commands
- `npm run dev` — Vite dev server (`http://localhost:5173`)
- `npm run build` — TypeScript check + Vite static production bundle (`base: /mawfall/`)
- `npm run preview` — Preview production build locally
- `npm test` — Vitest unit tests (`tests/sim/**/*.test.ts`, 39 tests, pure Node sim)
- `npm run test:e2e` — Playwright end-to-end campaign, tutorial, EN/ES, global upgrade & Hive Codex visual verification tests (`docs/screenshots/`)
- `npm run bench` — Headless Node sim benchmark (10,000 units + 400 defenders for 30s sim = 900 ticks; plus 25,000 stretch check)
- `npm run art` — Parametric SVG generation (`art/gen/*.ts`) -> 2× Resvg rasterization -> packed texture atlas (`public/atlas.png`, `src/render/atlasData.ts`) + contact & silhouette sheets (`docs/art/`)
- `npx tsx scripts/balance-check.ts` — Headless campaign autoplayer verification across Oriel, Rimeholt, and Vitrine
- `npm run lint` — Strict TypeScript check (`tsc --noEmit`)

*(On Windows PowerShell with restricted execution policy, run via `npm.cmd` / `npx.cmd`.)*

## Architecture
- `src/sim/` — Pure TypeScript deterministic simulation (30 Hz fixed tick, mulberry32 RNG, zero DOM/WebGL imports):
  - `entities.ts`: Preallocated Structure-of-Arrays (SoA) with O(1) swap-remove dense active lists & free lists for up to 30,000 hive units and 3,000 defender entities.
  - `spatialHash.ts`: Zero-allocation counting-sort spatial hash (32 px cells, 6-neighbor separation cap).
  - `flowField.ts`: Bucketed Dial's algorithm Dijkstra flow fields on the 256×160 tile grid (16-entry LRU cache; finite high cost `35` on Ramparts so ground waves detour through breaches/open gates and automatically attack sealed walls).
  - `bloom.ts`, `economy.ts`, `adaptation.ts`, `alarm.ts`, `combat.ts`, `defenderAI.ts`, `swarmControl.ts`, `simulation.ts`, `world.ts`: Full gameplay simulation + visual/audio event ring buffer.
- `src/render/` — Custom WebGL2 instanced renderer (`drawArraysInstanced`, zero per-unit JS wrappers):
  - Pre-baked 2048×1280 terrain texture (`terrainBaker.ts`), custom GLSL Bloom shader (`bloomShader.ts`: 3-octave fBm frontier dithering, 1.2s cardiac vein heartbeat toward nearest source, consumed desaturation, Scorch ash embers, conquest bruised-violet grading & spore haze), instanced atlas sprite batcher (`layers.ts`), `<0.5×` zoom liquid-tide additive glow LOD (`lod.ts`), unified 6-mode SDF FX batcher (`fx.ts`: tracers, acid spits, flame cones, mortar arcs + 1.2s shadows, Glasslance beams, hex Shield Mast domes, concentric Hush rings, Scorch shockwaves, 2,000 biomass motes, sinking splat decals).
- `src/data/` — All tunable balance data: strains, structures (including hive-wide global evolutions), defenders, adaptations, Archive upgrades, genes, lore/comms/hints text, EN/ES localization (`i18n.ts`), and seeded Tutorial/Oriel/Rimeholt/Vitrine layouts.
- `src/ui/` — Pure DOM & CSS HUD, animated SVG Hollowmoon key art & toothed-maw wordmark (`keyArt.ts`), diff-updated event feed + onboarding hints (`feed.ts`), HUD + interactive 12 Hz minimap + global upgrade palette strips + per-pit strain inspector + F3 overlay (`hud.ts`), 4-tab bilingual illustrated Bestiary with 28 animated sprites (`codex.ts`), campaign screens & Main/Pause/Settings modals (`screens.ts`), desktop input controller (`input.ts`).
- `src/audio/` — Pure Web Audio procedural SFX & unpitched swarm ambience (`choir.ts` unpitched swarm rustle/rumble + wave release rush/thump, `sfx.ts` voice-capped combat/UI/mutation SFX + Scorch ducking, `mixer.ts`; zero synthesized music — see `docs/AUDIO_MUSIC_BRIEF.md`).
- `src/game/` — Versioned `localStorage` persistence (`save.ts`), campaign state machine (`stateMachine.ts`), deterministic per-planet macro autoplayer (`autoplayer.ts`).
- `art/gen/` — Parametric SVG generators for all 33 sprite types (78 animated frames) + favicon; packed by `scripts/build-atlas.ts` with `@resvg/resvg-js`.

## Conventions
- **Strict Originality**: Zero names, designs, terms, or iconography from any external franchise.
- **No third-party art/audio**: 100% parametric SVG, WebGL2 shaders, procedural VFX, Web Audio synthesis, self-hosted SIL OFL fonts (`@fontsource/*`).
- **Determinism**: All gameplay randomness flows strictly through `world.rng` (mulberry32). Never call `Math.random()` inside `src/sim/`.
- **Zero per-tick allocations**: Hot loops in `src/sim/` operate solely on preallocated typed arrays.

## Debug Query Parameters
- `?debug=1` — Enables F3 telemetry overlay and debug toolbar (`+1,000 B`, `+500 Skitterlings`, `Instant Win`, `Instant Loss`, `10× Speed`).
- `?seed=<int>` — Fixed RNG seed for reproducible runs.
- `?planet=oriel|rimeholt|vitrine` — Jump straight to planet landing/play.
- `?autoplay=1` — Runs the scripted autoplayer live in browser.
- `?stress=1` — Launches the 10,000-unit stress sandbox directly.

## Milestone Status
- [x] M0 Foundation — complete (`2.12 ms/tick` @ 10k units, `4.72 ms/tick` @ 25k units)
- [x] M1 Oriel vertical slice + Art pipeline — complete (78 frames / 1024×512 atlas, full Oriel playable loop)
- [x] M2 Death-Learning + Rimeholt + Campaign meta — complete (5 adaptations, Bulwark/Delver/Murmur, Spine Wall, Galaxy Map, Archive, localStorage Continue)
- [x] M3 Spectacle + Audio + LOD + Deploy — complete (24-voice Choir + SFX, Hollowmoon SVG key art, 20s Silence, `<0.5×` LOD liquid tide, Settings, GitHub Pages workflow)
- [x] M4 Vitrine + Cantor (stretch) — complete (Glass rules, chime-coral, 16-angle Glasslances, Shield Masts, Mirror Scales reflection, Cantor hero)
