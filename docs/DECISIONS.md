# MAWFALL — Engineering & Design Decisions Log

## ADR-001: Direct WebGL2 Instanced Renderer over PixiJS v8
- **Decision**: Build `src/render/` on a custom WebGL2 instanced pipeline (`drawArraysInstanced`) instead of PixiJS v8 `ParticleContainer`.
- **Rationale**:
  1. Direct SoA-to-`Float32Array` packing eliminates 30,000 JS `Particle` object wrappers and garbage collection pressure, keeping 10,000 units under 1 ms render prep and enabling 25,000+ units smoothly at 60 fps.
  2. Custom GLSL shaders give direct first-class control over the organic Bloom vein-heartbeat shader, iridescent pearl-bone sheen, `<0.5×` zoom liquid-tide glow LOD, hex shield domes, and bruised-violet conquest color grading.
  3. Eliminates PixiJS v8 API churn and reduces production bundle size by ~400 KB.
  4. Includes clean graceful WebGL2 context validation and deterministic headless Playwright rendering via SwiftShader.
- **Tradeoff**: Slightly more explicit shader/buffer management in `src/render/`, mitigated by clean layered modules (`app`, `camera`, `layers`, `atlas`, `bloomShader`, `fx`, `lod`).

## ADR-002: Ramparts Use High Finite Flow-Field Cost Instead of Infinite Impassability
- **Decision**: On the 16 px Dijkstra flow field, truly impassable terrain (deep water, sheer cliffs) has cost `255` (blocked), while Rampart wall segments have finite high cost (`35` vs `1` for open ground) and open Gates have cost `1`.
- **Rationale**: On walled worlds like Rimeholt (rampart across 3 passes), marking sealed walls as strictly impassable leaves all tiles on the hive side with `dist = INF` and no gradient toward the Strongholds. With finite cost `35`, ground waves automatically detour around any open gate or freshly punched breach within ~30 tiles, and when every pass is sealed they march directly up to the nearest Rampart and break it open with Scythejaws and Bulwarks.

## ADR-003: Dense Active Lists inside SoA Entity Pools
- **Decision**: Maintain compact `activeList: Int32Array` with O(1) swap-remove alongside the 30,000-slot hive and 3,000-slot defender SoA pools.
- **Rationale**: Early-game ticks with 100 units iterate 100 elements instead of scanning 30,000 slots; late-game ticks with 15,000 units avoid branch mispredictions on dead slots while preserving stable entity indices for targeting and free-list reuse.

## ADR-004: Self-Hosted SIL OFL Fonts via `@fontsource/*`
- **Decision**: Bundle `@fontsource/cormorant-garamond`, `@fontsource/inter`, and `@fontsource/ibm-plex-mono` into the Vite static bundle.
- **Rationale**: All three fonts are SIL Open Font License 1.1, self-hosted inside `dist/assets/` with zero third-party network calls at runtime, and automatically provide tabular-numerals weights needed for HUD counters.

## ADR-005: Pure-Node Atlas Composition (`@resvg/resvg-js` + `pngjs`)
- **Decision**: Rasterize parametric TypeScript SVGs at 2× resolution with `@resvg/resvg-js` and pack into `public/atlas.png`, `docs/art/contact-sheet.png`, and `docs/art/silhouette-sheet.png` using `pngjs`, emitting UV metadata to `src/render/atlasData.ts`.
- **Rationale**: Zero native image-magick/canvas build dependencies on Windows/Linux CI; deterministic shelf-packed PNGs and instant visual verification sheets.
