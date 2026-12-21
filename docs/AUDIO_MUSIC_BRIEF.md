# MAWFALL v0.1 — Human Soundtrack Cue Sheet

All synthesized musical tones and pitched choir chords have been removed from code. The in-game audio engine currently plays **pure unpitched SFX and organic swarm ambience only** (completely key-agnostic), ready to layer cleanly with human-composed tracks.

## Delivery Format Recommendations
- **Format**: `.ogg` (Opus/Vorbis) or `.mp3` (192–256 kbps stereo, 48 kHz) — `.wav` masters also welcome; we can transcode to web-ready `.ogg` + `.mp3` fallback.
- **Loudness**: Master around **-14 to -16 LUFS** (true peak ≤ -1 dBTP) so combat SFX and Scorch booms cut through cleanly without fighting the score.
- **Seamless Loops**: All gameplay and menu cues should loop seamlessly (tail baked into intro or clean bar-aligned loop points).

---

## Core Track List (Minimum Viable Soundtrack — 7 Tracks)

| # | Cue ID / Filename | Where It Plays | Loop? | Target Length | Vibe & Musical Direction |
|---|---|---|---|---|---|
| 1 | `01_title_hollowmoon` | Title screen (eclipsing Hollowmoon) | Loop | 1:30–2:30 | Vast, ominous, awe-inspiring cosmic dread; slow organic pulse, ghostly choir/strings/sub-bass representing the awakening Susurrus. |
| 2 | `02_galaxy_archive` | Galaxy Map, Briefings, The Archive | Loop | 2:00–3:00 | Quiet, ritualistic, brooding contemplation between feedings ("the mother that comes after"). Sparse, hypnotic, patient. |
| 3 | `03_whisper_landing` | Landing zone selection (The Whisper) & opening 1–2 min root phase | Loop | 1:30–2:00 | Tense quiet infiltration—low pulse, eerie expectancy before first contact. |
| 4 | `04_oriel_roar` | Oriel main invasion (agri-world) | Loop | 2:30–3:30 | Relentless momentum: starts warm/eerie and builds into an unstoppable swelling tide; organic percussion + driving low ostinato. |
| 5 | `05_rimeholt_roar` | Rimeholt main invasion (frozen mining world) | Loop | 2:30–3:30 | Cold, brittle, industrial siege energy—metallic percussion, icy textures, heavy grinding push against the Spine Wall. |
| 6 | `06_vitrine_roar` | Vitrine main invasion (glass desert) | Loop | 2:30–3:30 | Crystalline, shimmering, alien beauty with an uncanny harmonic call-and-response ("the chime-coral sings back"). |
| 7 | `07_scorch_climax` | High Alarm (75–100%, Scorch Protocol) on any planet | Loop | 2:00–2:30 | Urgent, apocalyptic climax—frantic desperation of the Meridian Compact burning their world while 10,000+ organisms overwhelm them. |

---

## Short Stingers / Transitions (3 One-Shots)

| # | Cue ID / Filename | Where It Plays | Loop? | Target Length | Vibe & Musical Direction |
|---|---|---|---|---|---|
| 8 | `08_silence_victory` | The 20-second **Silence** sequence → Tally screen | One-shot (or 20s swell + gentle loop tail) | 0:25–0:45 | Majestic, eerie catharsis—war noise gives way to solemn beauty as the planet desaturates and is lifted into the Hollowmoon ("oriel is remembered"). |
| 9 | `09_tally_remembered` | Tally screen (optional if `08_silence_victory` doesn't loop) | Loop | 1:00–1:30 | Quiet, reflective, slightly triumphant alien stillness after the feast. |
| 10 | `10_defeat_quiet` | Defeat screen ("this will is quiet") | One-shot | 0:10–0:20 | Hollow, dying cadence—a brief dark descent into silence. |

---

## Optional Bonus (If You Want Interactive Layering Later)
If the composer prefers **adaptive stems** instead of separate tracks for `04/05/06` + `07`, sharing **2 synced layers per planet** (exact same BPM & bar count) lets us smoothly crossfade in real time with Alarm & Swarm Size:
- `*_calm` (Root / early spread, 0–25% Alarm)
- `*_intense` (Full Roar / heavy combat / 50–100% Alarm)

*(Completely optional — standalone stereo tracks for cues 1–10 already give MAWFALL a full, cinema-grade soundtrack!)*
