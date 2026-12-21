# Changelog

All notable changes to MAWFALL are documented in this file.

## [0.1.1] - 2026-12-21
### Quality-of-Life, Localization, Tutorial & Codex
- **Global Hive-Wide Structure Evolutions**: Upgraded Birthing Pits (`Dilated Pits`, 450 B), Gut Pools (`Deep Guts`, 500 B), and Choir Spires (`Resonant Spires`, 600 B) now evolve **all existing and future** structures of that type in one click from the Left Build Palette, Structure Inspector, or Hive Codex. Individual selection is now only needed to assign each Birthing Pit's strain.
- **Bilingual Illustrated Bestiary (`G` / Main Menu / Pause Menu / Galaxy Map)**: Added a 4-tab visual Bestiary (`ALL 28`, `Strains 7`, `Structures 6`, `Compact Foes 15`) with animated multi-frame sprites from `atlas.png` for every unit, fauna, orbital Seed-Cyst, VTOL Dropship, Hive building, and Compact fortification, complete with stat pills, live Global Evolution buttons, and enemy counterplay tips.
- **English / Spanish (`EN | ES`) Support**: Added full runtime localization across Title, Galaxy Map, Briefings, Landing, HUD, Event Feed, Tutorial, Codex, Archive, Tally, Settings, and Controls.
- **Interactive 7-Step Tutorial (`Cinder-Zero`)**: Added a fast-paced training moon with guided step banners and pulsing HUD highlights, plus a `?` Controls popover and decluttered HUD.
- **Pure SFX Audio (Zero Synthesized Music)**: Removed all pitched musical chords/drones in favor of unpitched swarm rustle/rumble ambience and combat/UI SFX, paired with a human-composer soundtrack cue sheet (`docs/AUDIO_MUSIC_BRIEF.md`).

## [0.1.0] - 2026-12-20
### M0 — Foundation
- Saved verbatim v0.1 brief as `docs/GDD.md`; created `CLAUDE.md`, `docs/DECISIONS.md`, `docs/LORE.md`, `docs/ART_BIBLE.md`, `docs/ROADMAP.md`, and CI workflow.
- Built zero-allocation deterministic 30 Hz simulation core (`src/sim/`): Mulberry32 RNG, 30k-slot Hive & 3k-slot Defender SoA pools with O(1) dense active lists, 32 px counting-sort spatial hashes, and 16-slot LRU bucketed Dial's Dijkstra flow fields.
- Built custom WebGL2 instanced rendering engine (`src/render/`) and verified headless benchmark at **2.12 ms/tick** (10,000 units) and **4.72 ms/tick** (25,000 units).

### M1 — Parametric Art Pipeline & Oriel Vertical Slice
- Authored parametric TypeScript SVG generators (`art/gen/*.ts`) for all 33 sprite types (78 animated frames), toothed-maw SVG favicon, 2× Resvg packed 1024×512 atlas, and visual QA contact & silhouette sheets (`docs/art/`).
- Implemented full Bloom spread/recession/vein-heartbeat shader, economy absorption + Gut Pool stacking + biomass motes, all structures & upgrades, Skitterling/Scythejaw/Retcher combat & abilities, wave Muster/March-then-Charge/Release/Recall, Oriel defenders, Alarm/Hush/Scorch Protocol, onboarding hints, Silence, and Tally.

### M2 — Death-Learning, Rimeholt & Campaign Meta
- Implemented full 5-axis Death-Learning (Chitin Lattice, Ash-Hide, Scatter Reflex telegraphed mortar sidestepping, Mirror Scales reflection, Rime Blood cold mitigation).
- Implemented Bulwark (Shellwall), Delver (burrowing + eruption + free Breach), Murmur (boid flocking + Dive ×3), Ramparts/Gates, Torch Troopers burning Bloom, Flak Towers, and Rimeholt cold rules.
- Built Galaxy Map (Act I Meridian Rim chart, Gestation %, 5 Act II+ roadmap teasers), commander Briefings, Landing Zone picker, The Archive (8 Essence upgrades + 3 Absorbed Genes), and versioned `localStorage` Continue persistence.

### M3 — Spectacle, Procedural Audio, LOD & Deploy
- Built pure Web Audio API procedural synthesis (`src/audio/`): 6–24 voice vowel-formant Hive Choir scaling with `log10(swarm)`, release crescendos, voice-capped SFX merged into rain textures, Hush static glitches, and Scorch master ducking.
- Built animated SVG Hollowmoon eclipsing planet Title Key Art and custom toothed-maw `MAWFALL` SVG wordmark.
- Added `<0.5×` zoom additive liquid-tide LOD shader, conquest desaturation & bruised-violet spore haze grading, Settings modal (volumes, UI scale 90–150%, Reduce Motion, hints), and GitHub Pages deployment workflow (`.github/workflows/deploy.yml`).

### M4 — Vitrine & Cantor (Stretch)
- Shipped full Vitrine glass desert planet with 50% glass Bloom slow, 25% silicon chime-coral yield (100% with Glass Gut), 16-angle optimal piercing Glasslances, 75% hex-domed Shield Masts, and the chime-coral story beat.
- Shipped the **Cantor** hero organism (Dirge −40% defender fire rate, mobile Hush r12, Will +500, mobile Bloom trail).
- Tuned economy and defense durability via headless autoplayer so Oriel, Rimeholt, and Vitrine are all conquerable 3★ near par with 10,000+ climax swarms; verified end-to-end via 36 Vitest tests and Playwright Chromium E2E with zero console errors.
