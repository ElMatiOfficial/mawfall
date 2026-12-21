# MAWFALL — Engineering & Design Decisions Log

## ADR-001: Direct WebGL2 Instanced Renderer over PixiJS v8
- **Decision**: Build `src/render/` on a custom WebGL2 instanced pipeline (`drawArraysInstanced`) instead of PixiJS v8 `ParticleContainer`.
- **Rationale**:
  1. Direct SoA-to-`Float32Array` packing eliminates 30,000 JS `Particle` object wrappers and GC pressure, keeping render prep ~1.5 ms at 10,435 live units and enabling 25,000+ units smoothly.
  2. Custom GLSL shaders give direct first-class control over the 3-octave fBm organic Bloom vein-heartbeat shader, iridescent pearl-bone sheen, `<0.5×` zoom liquid-tide glow LOD, hexagonal Shield Mast domes, and bruised-violet conquest color grading.
  3. Eliminates PixiJS v8 API churn and reduces total production JS bundle to ~122 KB gzipped.
- **Tradeoff**: Explicit shader/buffer management in `src/render/`, mitigated by clean modular layers (`app`, `camera`, `layers`, `atlas`, `bloomShader`, `fx`, `lod`, `terrainBaker`).

## ADR-002: Ramparts Use High Finite Flow-Field Cost Instead of Infinite Impassability
- **Decision**: On the 16 px Dijkstra flow field, water/cliffs have cost `255` (impassable), while Rampart wall segments have finite high cost (`35` vs `1` for open ground) and open Gates have cost `1`.
- **Rationale**: On Rimeholt's 3-pass Spine Wall, strictly impassable Ramparts leave hive-side tiles with `dist = INF` and no gradient toward Strongholds. Finite cost `35` routes waves naturally through open gates or freshly punched breaches within ~30 tiles, and straight into sealed walls to chew them down when all passes are closed.

## ADR-003: Dense Active Lists inside SoA Entity Pools
- **Decision**: Maintain compact `activeList: Int32Array` with O(1) swap-remove alongside the 30,000-slot hive and 3,000-slot defender SoA pools.
- **Rationale**: Early ticks iterate hundreds of active indices instead of scanning 30,000 slots; late-game ticks avoid branch mispredictions on dead slots while preserving stable slot IDs for targeting and free-list recycling.

## ADR-004: Self-Hosted SIL OFL Fonts via `@fontsource/*`
- **Decision**: Bundle `@fontsource/cormorant-garamond`, `@fontsource/inter`, and `@fontsource/ibm-plex-mono` directly into the Vite static bundle.
- **Rationale**: SIL Open Font License 1.1, zero runtime third-party network calls, full tabular-numeral support.

## ADR-005: Pure-Node Atlas Composition (`@resvg/resvg-js` + `pngjs`)
- **Decision**: Rasterize parametric TypeScript SVGs at 2× with `@resvg/resvg-js` and shelf-pack into `public/atlas.png` (1024×512, 78 frames), `docs/art/contact-sheet.png`, and `docs/art/silhouette-sheet.png` using `pngjs`, emitting UV coordinates to `src/render/atlasData.ts`.
- **Rationale**: Deterministic pure-Node builds on Windows & Linux CI with zero native canvas/ImageMagick dependencies.

## ADR-006: Balance Tuning via Headless Autoplayer (`src/data/` & Scorch Protocol)
- **Context**: Initial GDD starting values (`baseAbsorptionPerSec = 0.02`, `Stronghold HP = 3,000`, `Redoubt HP = 400`, unrestricted global Scorch targeting) caused Oriel to finish in `03:55` at only ~1,200 peak swarm while cross-map Scorch blasts sniped the starting Broodheart on Rimeholt at `04:31`.
- **Decision**:
  1. **Economy & Spawn Scaling (`src/data/structures.ts`, `src/data/strains.ts`)**: Tuned `baseAbsorptionPerSec` `0.02 → 0.05` and Skitterling batch `10 / 2.5 s → 14 / 2.2 s`, allowing an expanded 10–16 Choir Spire factory to fund 30–50 Birthing Pits and reach **10,000–15,000 living units** at the climax while keeping the opening 100-unit wave timing (~13 s) intact.
  2. **Fortress Durability (`src/data/defenders.ts`)**: Tuned `Stronghold HP` `3,000 → 56,000`, `Redoubt` `400 → 2,400 HP / 20 dmg / 0.20 s`, `Mortar` `250 → 650 HP / 45 dmg / r55 / 2.4 s`, `Rampart` `800 → 1,800`, `Glasslance` `700 → 2,400 HP / 60 dmg`, `Shield Mast` `800 → 2,400`. Defenders now mow down hive units by the thousands and hold Oriel/Rimeholt/Vitrine cleanly into the 8–12 min climax window.
  3. **Scorch Protocol Targeting (`src/sim/alarm.ts`, `src/sim/combat.ts`)**: Scorch Silos prioritize dense forward Bloom and attacking armies outside a `240 px` core buffer around the Broodheart (and deal `0.25×` damage to the subterranean Broodheart core) so Scorch Protocol fulfills its scorched-earth role—vaporizing waves, burning biomass, and threatening the 90% preservation star—without unfairly insta-sniping the starting Broodheart from 3,000 px away.
  4. **HUD Layout Refinement (`src/styles.css`, `src/ui/feed.ts`)**: After visual inspection of Playwright screenshots, anchored `.hud-build-palette` to bottom-left (`bottom: 14px; left: 10px`), capped top-left event feed to 5 items, and gave `.hud-right-dock` flex scroll bounds above the Tactical Minimap so zero panels overlap at 1440×900 or smaller viewports.

## ADR-007: Zero Synthesized Music — Pure Unpitched SFX & Human Soundtrack Cue Sheet
- **Decision**: Removed all pitched musical chord synthesis from `src/audio/choir.ts` (replacing the 24-voice D minor choir drone with an unpitched organic swarm-rustle & air-rumble ambience SFX + rush/thump wave release) and replaced the 5-note musical chord in `src/audio/sfx.ts` (`playEvolveChime`) with an unpitched biological mutation SFX.
- **Rationale**: Music will be composed by a human artist and integrated later. Removing every pitched chord/drone ensures zero synthesized music is shipped and guarantees SFX never clash harmonically with the human soundtrack regardless of key. Full cue list logged in `docs/AUDIO_MUSIC_BRIEF.md`.

## ADR-008: Global Hive-Wide Structure Evolutions & Visual Bilingual Hive Codex Hub
- **Decision**:
  1. Replaced individual per-building upgrades for Birthing Pits, Gut Pools, and Choir Spires with **global hive-wide evolutions** (`world.structUpgraded[kind]`):
     - **Dilated Pits** (`450 B`): upgrades **all** existing and future Birthing Pits (`+50%` batch size).
     - **Deep Guts** (`500 B`): upgrades **all** existing and future Gut Pools (`+100%` flora absorption).
     - **Resonant Spires** (`600 B`): upgrades **all** existing and future Choir Spires (`Hush r18`, `Bloom r10`).
  2. Individual structure selection now focuses purely on switching the spawned **strain** of each Birthing Pit (plus quick access to its global evolution and the Codex).
  3. Added a 4-tab bilingual illustrated **Bestiary** (`src/ui/codex.ts`, accessible from the Main Menu, Pause Menu, Galaxy Map, HUD Top Bar, Structure Inspector, and hotkey `G`) featuring an **ALL (28)** animated sprite gallery plus detailed `Strains (7)`, `Structures (6, including Seed-Cyst + live Global Evolutions)`, and `Compact Foes (15, including VTOL Dropship + Hive Counters)` tabs.
- **Rationale**: Late-game hives place 30–50 Birthing Pits and 10–15 Choir Spires; clicking each structure individually turned economic scaling into tedious micro against Pillar 2 ("the hive is a machine you tune"). Higher-cost global evolutions preserve economic tension while keeping all 3 Act I worlds 3★ winnable under par (`Oriel 11:33`, `Rimeholt 08:56`, `Vitrine 06:11`), and the Codex gives new players a clean visual hub without cluttering the live HUD.
