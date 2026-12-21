# MAWFALL v0.1

> *first, the whisper. then, the hush. then, the roar. then — nothing.*

A browser-based real-time swarm-optimization game where you are a budded **Will** of **the Susurrus**, tuning a living factory on rim colonies until tens of thousands of organisms flood the planet.

You are not a general. You are an appetite with a plan.

![MAWFALL Title Screen](docs/screenshots/01-title.png)

## Features (v0.1 — Act I: The Meridian Rim)
- **Sheer Numbers**: Structure-of-Arrays (SoA) deterministic 30 Hz simulation handling **10,000–25,000+ organisms** simultaneously (`2.12 ms/tick` @ 10k units, `4.72 ms/tick` @ 25k units), paired with a custom WebGL2 instanced renderer and `<0.5×` zoom liquid-tide glow LOD.
- **Living Hive Factory**: Spread the organic **Bloom** shader (pulsing veins on a 1.2 s heartbeat) from the Broodheart and leapfrogging Choir Spires; accelerate flora digestion with **Gut Pools**, jam planetary Uplinks with **the Hush**, and scale **Birthing Pits** across **6 strains + the Cantor hero**.
- **Death-Learning**: The Susurrus remembers how its broods die—accumulating Insight across Kinetic, Thermal, Explosive, Energy, and Cold damage to evolve **Chitin Lattice**, **Ash-Hide**, **Scatter Reflex** (swarms ripple around telegraphed mortar shells), **Mirror Scales**, and **Rime Blood**.
- **Three Playable Worlds + Interactive Tutorial**:
  - **Cinder-Zero (Tutorial)** — Guided 7-step training outpost teaching Bloom growth, economy, waves, Hush jamming, and Death-Learning.
  - **Oriel** — Golden agri-world of barley fields, orchards, river deltas, Colonial Militia, Redoubts, Mortars, and a Scorch Silo.
  - **Rimeholt** — Frozen mining world split by a 3-pass fortified Spine Wall Rampart, Torch Troopers burning the Bloom, Flak Towers, and sub-zero off-Bloom cold rules.
  - **Vitrine** — Pale-gold glass desert where singing chime-coral answers the hive, defended by piercing 16-angle **Glasslances** and **Shield Masts**.
- **Global Structure Evolutions & Illustrated Bestiary (`G` / Main Menu)**: Upgrade all existing & future Birthing Pits (`450 B`), Gut Pools (`500 B`), or Choir Spires (`600 B`) at once from the Build Palette or **Bestiary**; click individual Birthing Pits only to switch their spawned strain. Browse all 28 units & buildings with animated sprites directly from the Main Menu, Pause Menu, Galaxy Map, or HUD (`G`). Full **English & Spanish (`EN | ES`)** localization included.
- **100% Original In-Repo Art & Pure Procedural SFX**: 78 animated frames across 33 parametric TypeScript SVG sprites rasterized at 2× via `@resvg/resvg-js`, animated SVG Hollowmoon key art, self-hosted SIL OFL fonts, and unpitched procedural Web Audio SFX & swarm ambience (zero synthesized music; human soundtrack cue sheet in [docs/AUDIO_MUSIC_BRIEF.md](docs/AUDIO_MUSIC_BRIEF.md)).

## Screenshots

| 10,435-Unit Climax (F3 Telemetry) | `<0.5×` Liquid-Tide LOD |
| :---: | :---: |
| ![Oriel Climax](docs/screenshots/08-oriel-climax-f3.png) | ![LOD Tide](docs/screenshots/09-lod-tide.png) |

| Rimeholt (Spine Wall & Torch Troopers) | Vitrine (Glass Desert & Glasslances) |
| :---: | :---: |
| ![Rimeholt](docs/screenshots/12-rimeholt.png) | ![Vitrine](docs/screenshots/13-vitrine.png) |

| Harvest Tally | The Archive |
| :---: | :---: |
| ![Tally](docs/screenshots/10-tally.png) | ![Archive](docs/screenshots/11-archive.png) |

## Quick Start

```bash
npm ci
npm run dev
```

Open `http://localhost:5173` in a modern desktop browser (Chrome, Firefox, or Safari with WebGL2).

### Commands
- `npm run dev` — Start Vite dev server
- `npm run build` — Type-check & produce static bundle in `dist/` (configured for `/mawfall/` Pages base)
- `npm run preview` — Preview production build
- `npm test` — Run 39 Vitest simulation unit & determinism tests
- `npm run test:e2e` — Run full Playwright campaign E2E + screenshot verification
- `npm run bench` — Run headless Node 10,000-unit & 25,000-unit simulation benchmark
- `npm run art` — Regenerate parametric SVG atlas (`public/atlas.png`) and QA sheets (`docs/art/`)
- `npx tsx scripts/balance-check.ts` — Run headless autoplayer balance sweep across Oriel, Rimeholt, and Vitrine

### URL Flags
- `?debug=1` — Enable F3 telemetry overlay and debug toolbar
- `?seed=1337` — Pin deterministic RNG seed
- `?planet=oriel|rimeholt|vitrine` — Jump directly to a planet's landing phase
- `?autoplay=1` — Run the built-in scripted macro autoplayer live
- `?stress=1` — Boot directly into the 10,000-unit stress sandbox

## Controls

| Action | Input |
| --- | --- |
| Pan camera | `WASD`, Arrow keys, screen edge, or Middle-drag |
| Zoom | Mouse wheel (`0.25×`–`2.0×`) |
| Select or place structure | Left click (`Shift + Left click` keeps placing) |
| Set wave target | Right click |
| Move muster point | `Shift + Right click` |
| Release all mustered units | `Space` (or click a strain chip to release only that strain) |
| Recall all waves | `C` |
| Cycle auto-release threshold | `R` (`Off / 50 / 250 / 1k / 5k`) |
| Build hotkeys | `1` Birthing Pit · `2` Gut Pool · `3` Choir Spire · `4` Birth Cantor |
| Toggle Adaptations panel | `A` |
| Open Bestiary / Field Guide | `G` |
| Quick Controls Reference | `?` |
| Game speed | `+` / `-` (`1×`, `2×`, `3×`) |
| Pause / Cancel build | `P` or `Esc` |
| Mute audio | `M` |
| Toggle onboarding hints | `H` |
| Telemetry overlay | `F3` |

## Documentation
- [docs/GDD.md](docs/GDD.md) — Verbatim v0.1 build brief & design spec
- [docs/LORE.md](docs/LORE.md) — The Susurrus, Hollowmoons, Meridian Compact
- [docs/ART_BIBLE.md](docs/ART_BIBLE.md) — Canonical palette, sprite specs & SVG pipeline
- [docs/DECISIONS.md](docs/DECISIONS.md) — Architecture & balance tuning decisions
- [docs/ROADMAP.md](docs/ROADMAP.md) — Act II+ roadmap worlds & strains
- [CHANGELOG.md](CHANGELOG.md) — Release history
