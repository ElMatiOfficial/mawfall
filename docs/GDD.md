# Hive invasion game – build prompt (v0.1)

20 dic 2026 · @Juan Sebastian Mateus Perdomo

## Mission & working rules

Build MAWFALL v0.1: a browser game where you are the directing mind of a devouring alien swarm, tuning a living factory until tens of thousands of organisms flood a planet. Ship a first playable that already feels like an unstoppable invasion.

• Your role. Lead engineer, game designer and artist. The decisions in this brief are made; don’t re-ask them. Where it is silent, pick the simplest option that serves the pillars and log it in docs/DECISIONS.md.
• Repo. Create a new GitHub repo named mawfall under my account: gh repo create mawfall --private --source=. --remote=origin --push. Keep it private. GitHub Pages on a free plan needs a public repo, so ask me before changing visibility. If gh is missing or not signed in, give me the exact command to run and keep working locally.
• Source of truth. Read the whole brief before coding. Your first commit saves it verbatim as docs/GDD.md. Keep CLAUDE.md current (commands, architecture, conventions, milestone status) so a future session can pick up cold.
• Originality (hard rule). The inspiration is an invasion pattern (infiltrate, isolate, invade, adapt, consume), not anyone’s designs. Use no names, terms, unit designs, iconography or lore from Warhammer 40,000, Alien, Halo, StarCraft or any other franchise. Every name in this brief is original; any you add must be too.
• Assets. All art and audio are made in the repo: parametric SVG, shaders, procedural effects, Web Audio synthesis. No downloaded, stock or third-party assets. Fonts only under the SIL Open Font License, self-hosted.
• Milestones. Work through the milestones section in order, with a task list. Each milestone ends playable, tested, committed and pushed, in small descriptive commits.
• Verify, don’t assume. Run the tests, the sim benchmark and the Playwright screenshots, then look at the screenshots and fix what looks wrong. Tune balance in src/data with the autoplayer and note big changes in DECISIONS.md.
• Autonomy. Ask me only when truly blocked (credentials, repo visibility). Otherwise decide, log it and keep going.

## Vision & pillars

MAWFALL is a real-time swarm-optimization game: grow a living factory on a planet, tune its throughput, and release tides of thousands against defenses built to stop dozens. Desktop browser, mouse and keyboard, 10–15 minutes per planet.

The fantasy: you are not a general. You are an appetite with a plan.

1. Sheer numbers. The swarm is the hero: hundreds by minute 3, thousands by minute 8, 10,000+ at the climax. Performance is a design requirement, not polish.
2. The hive is a machine you tune. Skill is economic: growth rate, conversion, production mix, wave timing. Bottlenecks are always visible on screen.
3. Adapt or starve. Each world counters you differently. The hive learns from its dead and absorbs the genes of what it eats.
4. Every world is a different puzzle. Planets change the rules: terrain, climate, defender doctrine, where the food is.

Out of scope for v0.1: unit micro, multiplayer, playing the defenders, and cutscenes beyond text and the victory sequence.

## Lore & world

The hive is the Susurrus: one mind spread across trillions of bodies, named for the whisper its swarms make before they arrive. It ate its home galaxy long ago, drifted for an age through the starless gulf between galaxies, and has just woken at the rim of ours, starving.

• Hollowmoons. The Susurrus travels in living vessels the size of moons, ribbed and hollowed by the long hunger. Each is a womb and a stomach. Seed-cysts fall from them like hail.
• The Remembering. The Susurrus doesn’t believe it destroys. Everything it eats is folded into its living archive: every genome, every song. To be eaten is to be remembered. That is why it adapts: it fights with the memory of everything it has consumed, and of everything that has killed it.
• The Gestation. It isn’t only feeding. Somewhere in the void it is growing something from every world it remembers, which it calls only “the mother that comes after”. Nobody knows what happened to the last one. This is the campaign arc; v0.1 shows a Gestation % on the galaxy map.
• The Will (the player). A mind that vast can’t attend to one world, so it buds Wills: directing intelligences sent with a Hollowmoon to a feeding ground. You are a newborn Will at the edge of the Meridian Rim. Feed well and the Susurrus grants you more of itself (meta progression).
• The Meridian Compact. Rim colonies three centuries from the core: farmers, miners, glass-cutters. Their militias were built for pirates and storms. Their desperate answer, invented after the first world goes quiet, is the Scorch Protocol: burn your own world before it can be eaten.

Every level follows the four movements of a feeding:
1. Whisper. Scouts slip ahead unseen (landing-site intel).
2. Hush. The Hollowmoon’s hum drowns every signal and a world goes quiet (Alarm suppression).
3. Roar. Seed-cysts fall, the Bloom takes root, the tide rises (main phase).
4. Silence. The world is digested and lifted into the Hollowmoon (victory and harvest).

Opening crawl and tagline: first, the whisper. then, the hush. then, the roar. then — nothing.

Voice. The hive speaks in lowercase, plural “we”, no question marks, short lines, rendered as doubled offset text so it reads like a choir. Defenders speak in timestamped monospace comms that break into static when jammed. Keep every screen to a few lines.

| Moment | Hive | Defender comms |
| --- | --- | --- |
| Landing | we have arrived. the ground is warm. the ground is full. | [ORIEL AG 06:12] Lights over the high barley. Probably meteor season. Will advise. |
| First kill | small. warm. remembered. | [MILITIA 06:31] They’re coming out of the ground — out of the — |
| Adaptation | we have tasted fire. we will not burn the same way twice. | [RIMEHOLT CTRL] The torches aren’t — they aren’t burning anymore. |
| Walls | the walls are tall. we are many. | [RIMEHOLT WALL 3] Wall’s held a hundred winters. It’ll hold. |
| Hush | we sing over their small songs. | [MERIDIAN RELAY] Oriel, respond. Oriel. //STATIC// |
| Scorch | they burn their world rather than be remembered. wasteful. | [MERIDIAN RELAY] Scorch Protocol authorized. Burn it. All of it. |
| Victory | oriel is remembered. | — |
| Defeat | this will is quiet. another will come. | — |

Named voices for briefings: Warden-Magistrate Ysolde Fenn (Oriel), Foreman-Marshal Ivo Halvard (Rimeholt), Lancer-Prime Seren Vale (Vitrine), and Meridian Relay, the Compact’s command net.

## Core loop & level flow

The loop is grow, spend, release, consume, grow faster: every Bloom tile and every kill feeds the next wave.

• Second to second: watch the tide, set targets, release waves, answer threats.
• Minute to minute: place structures on the Bloom, balance income against spawning, evolve adaptations, break one defensive layer at a time.

A level, in order:
1. Briefing. Intercepted transmission, planet rules, objectives, newly unlocked strains.
2. Landing (the Whisper). Pick one of 2–3 landing zones; scout intel shows each zone’s biomass richness and nearest defenses. Seed-cysts streak down (4 s), the Broodheart erupts and the Bloom starts spreading. Start with 200 biomass.
3. Root (0–2 min). Build Birthing Pits and a Gut Pool; the first waves clear fauna and patrols.
4. Spread (2–6 min). Leapfrog Choir Spires to grow the Bloom, raise the Will cap and Hush the Uplinks; evolve the first adaptation.
5. Break (6–12 min). Alarm escalates into reinforcements, then Scorch. Crack walls, artillery and shields with the right strain mix and destroy every Stronghold.
6. Silence (about 20 s). Defenders rout, the Bloom floods the map, the camera pulls back to planet scale and the world desaturates: “oriel is remembered.”
7. Tally. Time, peak swarm, spawned and lost, biomass harvested and preserved, stars, Essence.

Campaign: galaxy map → briefing → level → tally → the Archive (upgrades) → next planet, or replay for stars.

## Hive economy, Bloom & structures

Biomass (B) is the only in-level currency. It comes from the Bloom digesting the planet, from kills and from your own dead, and it goes into structures, spawns and adaptations.

Units: 1 tile = 16 px; maps are 256 × 160 tiles; the sim runs at 30 ticks/s. Every number here is a starting value that lives in src/data, tuned by testing, never hard-coded.

The Bloom is the hive’s living carpet: territory, logistics and stomach in one.
• It spreads from sources: Broodheart r10 tiles, Choir Spire r8, Breach r5, Cantor trail r4. Every 0.5 s, each frontier tile inside a source radius converts with p = 0.15 × terrain multiplier.
• Terrain multipliers: field 1.2, meadow 1.0, forest 0.8, snow and ice 0.75, rock 0.5, glass 0.5, water 0.
• Bloom outside every source radius recedes from its edges (p = 0.05 per 0.5 s).
• On the Bloom, hive units move 20% faster and regenerate 2% max HP/s. Structures can only be placed on it.
• Torch Troopers burn it away. Scorch blasts turn tiles to ash: no Bloom for 90 s, and their flora is destroyed.

### Income

| Source | Rule |
| --- | --- |
| Absorption | Each Bloom tile digests its flora at 0.02 B/s until empty; its color drains toward “consumed” as it goes |
| Gut Pools | +50% absorption on Bloom tiles within r7 (up to 3 stacks) |
| Orbit feed | The Broodheart adds a flat 2 B/s, so the hive can never fully stall |
| Kills | Defender units and structures drop their biomass value (×1.0 on the Bloom, ×0.5 off it) |
| Reclamation | Hive units that die on the Bloom return 30% of their cost |
| Fauna | Native creatures are free food (Oriel’s gracers: 15 B each) |

Flora per tile (B): Oriel orchard 60, field 50, forest 40, meadow 30. Rimeholt krill lake 70, taiga 40, snow 8. Vitrine chime-coral 60 (25% yield without Glass Gut), oasis 50, dunes 4. Rock and water hold nothing.

Show the economy instead of only counting it: biomass motes, tiny magenta sparks, stream along the Bloom toward the nearest Gut Pool or the Broodheart. They are visual only, capped at 2,000.

Will (unit cap). Broodheart +1,500, each Choir Spire +1,000, Cantor +500. Bulwarks cost 8 Will, Delvers 4, everything else 1. At the cap, pits pause. A late-game Oriel should sit around 10,000–15,000 Will.

### Structures

| Structure | Cost (B) | HP / armor | Footprint | Effect | In-level upgrade |
| --- | --- | --- | --- | --- | --- |
| Broodheart | — | 3,000 / 6 | 4×4 | Bloom source r10, Will +1,500, orbit feed, births the Cantor. Lose if it dies | — |
| Birthing Pit | 60 | 400 / 2 | 2×2 | Produces one strain on loop; switch any time (progress resets) | Dilated Pit, 150 B: batch +50% |
| Gut Pool | 80 | 350 / 1 | 2×2 | +50% absorption within r7 | Deep Gut, 200 B: +100% instead |
| Choir Spire | 120 | 600 / 3 | 1×1 | Bloom source r8, Hush r12, Will +1,000 | Resonant Spire, 250 B: Hush r18, Bloom r10 |
| Breach | Free (made by Delvers) | 300 / 2 | 2×2 | Bloom source r5 behind enemy lines | — |

Placement: on the Bloom, no overlap, at least 1 tile from defender structures. The ghost preview shows Bloom, Hush and Gut radii and turns red when invalid.

The opening should feel like this: 200 B buys 2 Skitterling pits and 1 Gut Pool, income catches up with their 8 B/s draw within about 30 s, and the first 100-strong wave is out in about 13 s.

## Strains (units)

v0.1 has six strains plus the Cantor as a stretch hero, each with its own role, silhouette and signature ability. There is no unit micro: strains act on their own priorities inside a wave.

| Strain | Role | Cost (B) | Batch / interval | Will | HP / armor | Hit / cooldown | Range | Speed (px/s) | Ability |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Skitterling | Fodder tide, infantry killer | 1 | 10 / 2.5 s | 1 | 8 / 0 | 1.5 / 0.5 s | Melee | 95 | Frenzy: a kill within 40 px gives +50% speed and attack for 3 s |
| Scythejaw | Wall and turret breaker | 5 | 4 / 4 s | 1 | 40 / 1 | 6 / 0.8 s | Melee | 65 | Rend: ×2.5 damage to structures and walls |
| Retcher | Ranged armor shredder | 7 | 3 / 5 s | 1 | 24 / 0 | 5 / 1.0 s | 110 px | 55 | Corrode: each hit strips 1 armor (down to −6) for 6 s |
| Bulwark | Tank, living cover | 45 | 1 / 9 s | 8 | 600 / 6 | 14 / 1.0 s | Melee | 38 | Shellwall: allies within 60 px take 40% less ranged and splash damage |
| Murmur | Flyer, artillery hunter | 6 | 6 / 4 s | 1 | 14 / 0 | 4 / 0.6 s | Melee | 120 | Dive: first hit on each new target ×3; flies over walls and terrain |
| Delver | Tunneler, Bloom seeder | 30 | 1 / 10 s | 4 | 160 / 3 | 10 / 0.8 s | Melee | 45 (55 burrowed) | Undermine: burrows to the target untargetable, erupts for 200 damage in 40 px, leaves a Breach |
| Cantor (stretch) | Hero, mobile Hush | 300 | Broodheart only, max 1 | 0 | 1,500 / 4 | — | — | 32 | Dirge: defenders within 160 px fire 40% slower. Hush r12 tiles, Will +500, grows Bloom where it walks |

Damage math: damage per hit = max(hit − armor, hit × 0.15) × (1 − resistance). Armor makes Skitterlings nearly useless against turrets until Retchers strip it: that lesson is intended.

Target priorities. Skitterling: nearest enemy, units first. Scythejaw and Bulwark: nearest structure. Retcher: highest armor in range. Murmur: mortars, flak, Shield Masts and Uplinks within 300 px of the wave target, else nearest. Delver: the wave target itself.

Unlocks. Start with Skitterling, Scythejaw and Retcher. Conquering Oriel unlocks Bulwark, Delver and Murmur; conquering Rimeholt unlocks the Cantor.

Roadmap strains (not v0.1): the Gall, a drifting acid bladder that ruptures on contact, and the Requiem, a titan that walks through walls and digests buildings whole.

## Swarm control

The player commands the tide, never a single unit: one muster point, one target, one big button.

• Muster. New spawns walk to the muster point (a flag, by default 6 tiles in front of the Broodheart) and churn there in a writhing blob that visibly grows. Shift + right-click moves it.
• Target. Right-click a point or a defender structure. The default target is the nearest Stronghold.
• Release (Space). Every mustered unit becomes a wave heading for the target, with a counter (“4,812 released”), an audio swell and a slight camera push. Clicking a strain chip on the Muster panel releases only that strain.
• Auto-release (R cycles it). Off, 50, 250, 1,000 or 5,000. Small frequent waves die to armor; huge waves die to mortars. Finding the right size is an optimization in itself.
• March, then charge. A wave moves at its slowest member’s speed until 250 px from the target, then every unit charges at full speed. Murmurs and Delvers travel on their own. This is the signature moment: a tide that rolls, then breaks.
• Engagement. Units attack enemies within 120 px by their priorities. When the target dies, the wave retargets the nearest defender structure within 500 px; otherwise it hunts the nearest Stronghold.
• Home guard. Mustered units attack anything within 150 px of the muster point.
• Recall (C). Every living wave flows back to the muster point.

## Defenders, Alarm, Hush & Scorch Protocol

The Meridian Compact defends with static layers placed per planet, plus responses driven by Alarm. They should kill hive units by the hundreds and still lose.

| Defender | HP / armor | Attack (damage type) | Range (px) | Behavior | Biomass |
| --- | --- | --- | --- | --- | --- |
| Militia squad (6) | 20 / 0 each | 3 per 0.6 s (kinetic) | 120 | Patrols, garrisons, sorties | 6 each |
| Torch Trooper | 35 / 1 | 60° cone, 8 per 0.25 s to everything inside (thermal) | 70 | Pushes out to burn the Bloom’s edge near its base | 8 |
| Redoubt Turret | 400 / 5 | 9 per 0.35 s (kinetic) | 200 | Nearest target | 60 |
| Mortar Battery | 250 / 3 | 30 splash r40 px per 3.5 s (explosive) | 80–420 | Shells the densest 40 px cell; 1.2 s ground-shadow warning | 50 |
| Flak Tower | 450 / 4 | 10 splash r30 px per 0.5 s (explosive) | 220 | Air units only | 50 |
| Glasslance | 700 / 6 | 40 per 2 s, piercing 320 px beam (energy) | 320 | Aims along the line that hits the most units (16 angles sampled) | 70 |
| Rampart | 800 / 10 | — | — | Wall segment that blocks ground paths; gates open for sorties | 10 |
| Shield Mast | 800 / 4 | — | — | Defender structures within 140 px take 75% less damage | 80 |
| Uplink Array | 600 / 4 | — | — | Raises Alarm, calls dropships | 80 |
| Scorch Silo | 900 / 6 | 400 thermal blast r120 px per 25 s | 900 | Arms at 75% Alarm; at 100% fires at the largest mass of Bloom and swarm | 120 |
| Stronghold | 3,000 / 8 | — | — | Garrison of 3 squads, +1 squad per 30 s (cap 4). Destroy every one to win | 400 |
| Dropship | — | — | — | Lands 6 militia and 2 Torch Troopers on a pad | — |

Alarm (0–100%) is the planet’s awareness.
• It starts at first contact: a defender sees a hive unit or structure within 260 px.
• It gains 0.35%/s per un-jammed Uplink and 2% per defender structure destroyed. It decays 0.15%/s while no un-jammed Uplink remains.
• 25%, High Alert: defender fire rate +20%.
• 50%, Reinforcements: a dropship every 45 s per landing pad while any Uplink transmits.
• 75%, Silos arm: warning lights and a countdown in the HUD.
• 100%, Scorch Protocol: every Silo fires every 25 s. Each blast kills almost everything in range and turns those tiles to ash, destroying their biomass.

The Hush is the Susurrus’ jamming hum. Uplinks inside any Hush radius (Choir Spires, the Cantor) transmit nothing and show a jammed icon, and their comms in the feed dissolve into static. Placing spires near Uplinks is the stealth game inside the swarm game.

Defender AI is doctrine, not cleverness: the targeting rules above, Torch Troopers pushing against the Bloom, sorties from Strongholds toward the nearest hive structure at 25, 50 and 75% Alarm, and dropships at pads.

## Death-Learning, scoring & meta progression

The hive learns from how it dies. Each hive death adds Insight to the damage type that killed it, equal to the unit’s biomass cost. On cold worlds, every 10 unit-seconds spent off the Bloom adds 1 cold Insight. At each threshold the player can evolve a rank for biomass.

| Killed by | Adaptation | Rank I / II / III |
| --- | --- | --- |
| Kinetic | Chitin Lattice | −15% / −30% / −45% kinetic damage |
| Thermal | Ash-Hide | −20% / −40% / −60% thermal; from II the Bloom burns 50% slower |
| Explosive | Scatter Reflex | −15% / −30% / −45% splash; from II units sidestep telegraphed shells, so the swarm parts like a ripple |
| Energy | Mirror Scales | −15% / −30% / −45% energy; III reflects 10% of beams |
| Cold | Rime Blood | Cold slow reduced by 33% / 66% / 100% |

Thresholds are 150, 600 and 2,000 Insight; ranks cost 100, 300 and 800 B. Adaptations reset each level. When one unlocks, the feed announces it in the hive voice (“we have tasted fire…”) and the Adaptation panel pulses.

### Win, lose, stars

• Win: destroying every Stronghold starts the Silence, which harvests all remaining planet biomass, then the tally.
• Lose: the Broodheart dies. “this will is quiet.” Retry or return to the galaxy map.
• Stars: ★ conquer · ★ beat par time · ★ preserve at least 90% of the planet’s biomass (scorched tiles count as lost).
• Essence, the meta currency: 1 per 20,000 B harvested plus 10 per newly earned star. Replays pay the harvest part only.

The Archive is where the Susurrus grants a proven Will more of itself. Spend Essence between planets:

| Upgrade | Per rank | Ranks | Essence per rank |
| --- | --- | --- | --- |
| Deep Roots | +10% absorption | 3 | 10 / 20 / 40 |
| Quickening | −8% spawn interval | 3 | 10 / 20 / 40 |
| Wider Will | +15% Will cap | 3 | 15 / 30 / 60 |
| Seed Reserve | +100 starting biomass | 3 | 5 / 10 / 20 |
| Hardened Broods | +10% HP for all strains | 3 | 15 / 30 / 60 |
| Swift Bloom | +15% Bloom spread | 3 | 10 / 20 / 40 |
| Reclamation | +10% biomass back from deaths on the Bloom | 2 | 15 / 30 |
| Second Voice | +1 Cantor | 1 | 60 |

Absorbed genes are permanent and come from conquest: Oriel gives Verdant Gut (+15% flora absorption), Rimeholt gives Frostmarrow (cold slow halved for good), Vitrine gives Glass Gut (silicon flora at full yield, +10% energy resistance).

Tally screen: big rolling counters (time, peak swarm, spawned, lost, defenders consumed, biomass harvested and preserved, adaptations), a swarm-size-over-time line, stars and Essence. The last line reads “[planet] is remembered.”

## Planets

v0.1 ships Act I, “The Meridian Rim”: Oriel and Rimeholt are required, Vitrine is the stretch level. Each planet is a seeded terrain generator plus a hand-authored layout file holding regions, landing zones and defenses in normalized coordinates.

| | Oriel | Rimeholt | Vitrine (stretch) |
| --- | --- | --- | --- |
| Biome | Agri-world: golden barley fields, orchards, a river delta | Frozen mining world: ice sheets, black-pine taiga, frozen krill lakes, mountain passes | Glass desert with silicon life: pale-gold glass dunes, crystal spires, singing chime-coral groves |
| Rule | None (tutorial) | Cold: off-Bloom hive units −35% speed; Bloom spreads 25% slower on snow and ice | Glass: Bloom spreads 50% slower on glass; silicon flora yields 25% |
| Food | Rich and everywhere | Medium, clustered in taiga and lakes | Scarce; kills and oases matter |
| Doctrine | Colonial militia: 3 Strongholds (Fenn’s Crossing, Highbarley, Lowmere), 6 Redoubts, 2 Mortar Batteries, 1 Uplink, 1 Scorch Silo, patrols, gracer herds | Mining Guard: a rampart across 3 passes (about 120 segments, 2 gates) with 10 Redoubts; behind it 2 Mortar Batteries, 2 Flak Towers, 2 Silos and 3 Strongholds (Deepcut, Halvard’s Shaft, Coldiron); 6 Torch squads of 4; 2 Uplinks on ridges | Glasswardens: 6 Glasslances along the corridors, 3 Shield Masts, 4 Flak Towers, 2 Redoubts, 2 Uplinks, 2 Silos, 3 Strongholds (Citadel Lumen, North Foundry, South Foundry) |
| Landing zones | West Meadows (safe), South Orchards (rich, near patrols), North Hills (far, sheltered) | Western tundra, north or south | East oasis rim or the open dunes |
| Teaches | Economy, muster and release, armor, the Hush, a first adaptation, one Silo | Walls, tunnels, flyers against flak, fire and cold adaptation | Scarcity, shields, specialists, energy adaptation, the Cantor |
| Par time | 12:00 | 14:00 | 15:00 |
| Gene | Verdant Gut | Frostmarrow | Glass Gut |
| Unlocks | Bulwark, Delver, Murmur | Cantor | — |

Vitrine’s story beat: the chime-coral sings back. “this world answers our song.” It is the first thing the Susurrus has ever heard that it cannot fully remember, and the hook for Act II.

Galaxy map teasers (locked, roadmap): Pelagos, an ocean world of floating arcologies. Cinderwake, a volcanic forge world where everything burns. Verdigris, a jungle death-world whose megafauna fights both sides. Meridian Prime, the Compact capital, a city-planet under orbital lances. Lethe, already silent: “something remembered it first.”

## Art bible

The look is top-down 2D with a light 3/4 shading cue: light from the top-left, soft offset shadows. The hive is wet, curved, asymmetric and bioluminescent; the Compact is hard-edged, rectangular and hazard-striped. Silhouettes must read at actual size, and the palette keeps the swarm legible on every terrain.

### Palette

| Use | Color |
| --- | --- |
| Hive flesh, dark / mid | #12262B / #1F4A4F |
| Carapace (pearl-bone) | #D8D2C0, oil-slick sheen #9FE6D4 → #C49BFF |
| Bio-glow (eyes, veins, Will, Hush) | #FF2E88, core #FFC2DD |
| Acid (attacks, Gut Pools) | #D7FF3A |
| Bloom | #16302F base, #FF2E88 veins at 60% |
| Compact steel / olive / hull | #6B7480 / #5E6B3A / #2B2F36 |
| Hazard and warnings | #FFB020 |
| Tracers, muzzle flash | #FFF6D5 |
| Energy, shields | #7FD4FF |
| Fire | #FF7A1A → #FFD15C |
| UI panel / text / secondary | #0A0E10 at 85% / #EDE6D6 / #8FA3A0 |
| Oriel | Meadow #7FA34B, barley #E3C565, river #3E7CB1, soil #6B4F2A, sky #9CC7E8 |
| Rimeholt | Snow #EEF3F7, ice #A8D4E6, rock #5A6470, pine #1E3A2F, sky #C9D6E2 |
| Vitrine | Glass #EAD9A8, highlight #FFF4D1, crystal #F3E9FF, shadow #8A6FA8, sky #C8A8E0 |
| Consumed ground | Lerp toward #3A3330 with faint magenta veins |

### Sprites (size at 1× zoom)

| Sprite | Size | Silhouette and features |
| --- | --- | --- |
| Skitterling | 10 px | Six-legged teardrop; pearl cap over a dark body; one magenta eye-dot |
| Scythejaw | 16 px | Wedge head with two scythe mandibles that snap; bone ridge down the spine |
| Retcher | 16 px | Swollen chartreuse acid sac on its back; forward tube-mouth; squishes when it fires |
| Bulwark | 34 px | Overlapping dome plates, part pillbug, part crab; scarred brow plate; dust on every footfall |
| Murmur | 14 px span | Three-lobed moth wings with magenta veins; dart body; flocks like starlings |
| Delver | 20 px | Segmented worm with a radial grinder ring; underground it is a moving ripple of soil |
| Cantor | 56 px | Tall stalked body crowned with inflating resonance sacs; emits slow magenta rings |
| Broodheart | 64 px | Ribbed heart-mound with vents; its core light beats |
| Birthing Pit | 32 px | Crater orifice whose petal lips open on each spawn |
| Gut Pool | 32 px | Ribbed pool of bubbling chartreuse acid |
| Choir Spire | 16 × 48 px | Twisted spine-horn pierced with resonance holes |
| Breach | 32 px | Torn crater with fleshy lips and Bloom tendrils |
| Seed-cyst | 12 px + trail | Comet-like pod with a glowing tail |
| Compact | 10–96 px | Militia in amber helmets; Torch Troopers with tank packs and pilot lights; hex-based twin-barrel Redoubts; sandbagged mortars; quad-barrel flak with searchlights; crystal-focus Glasslances; panel-lined ramparts with striped gates; lattice Uplink masts with blinking dishes; domed Silos with arming lights; obelisk Shield Masts with hex domes; compound Strongholds with landing pads; boxy VTOL dropships |

Pipeline. Parametric SVG generators in TypeScript (art/gen/*.ts) output every sprite, with 2–4 animation frames made by moving parts (legs, mandibles, wings, lips). npm run art rasterizes them at 2× into one texture atlas with @resvg/resvg-js; tints come from the shader. Every art change regenerates a contact sheet and a black silhouette sheet in docs/art/: open them and confirm each strain is distinguishable at actual size.

### Effects

• Bloom shader on a low-res tile texture: noise-dithered organic edges, veins pulsing toward the nearest source on a 1.2 s heartbeat.
• Deaths leave a splat decal that sinks into the Bloom over 3 s. Spawns squirt out of pits in a short arc.
• Combat: tracers, muzzle flashes, mortar arcs with ground shadows, flame cones, Glasslance beams, hexagonal shield domes, Scorch shock rings that leave ash.
• Hush: faint concentric rings; jammed Uplinks crackle with static.
• Conquest grade: as conquest rises, saturation drops 40%, the sky shifts toward bruised violet #3B2140 and spore haze thickens.
• LOD: below 0.5× zoom, units become 2–3 px additive glow points over a density glow, so the tide reads as a living liquid.
• Subtle screen shake on big events, off under Reduce Motion.

Key art. An SVG title screen: a Hollowmoon, ribbed and organic with a glowing magenta crater-maw, eclipses a pale planet while seed-cysts streak down, with slow parallax drift. The MAWFALL wordmark is drawn as SVG paths, an organic serif whose M is a toothed maw; the maw glyph is also the favicon. Fonts (OFL, self-hosted): Cormorant Garamond for titles and the hive voice, Inter with tabular figures for UI, IBM Plex Mono for Compact comms.

## Audio

Numbers must be audible. Everything is synthesized with the Web Audio API, with no samples in v0.1. Audio starts on the first click; master, SFX and drone volume plus mute (M) live in Settings.

• The choir (signature sound). A drone of 6–24 voices: detuned saw and sine oscillators through vowel formant filters drifting from “oo” to “ah”. Voice count and gain scale with log10(swarm size), the filter opens with combat intensity, and pitch rises two semitones at 100% Alarm. A big swarm should sound like a cathedral; a dying one, like a few people humming.
• Release swell: a 1.5 s crescendo and a sub thump on every wave release.
• SFX, capped at 8 voices per type with the excess merged into textures: spawn squelch, death pops that blur into rain at high rates, bites, acid spits, turret rattle, mortar thump and whistle, flame whoosh, Glasslance hum and zap, Scorch boom with ducking, structure collapse, wet UI clicks.
• Hush: jammed comms in the feed glitch with short static bursts.
• Adaptive music is roadmap, not v0.1.

## UI, controls & onboarding

The flow is Title → Galaxy map (Act I, with the Gestation %) → Briefing → Landing → Play → Silence → Tally → the Archive → Galaxy map, plus Pause and Settings. The HUD is DOM over the canvas: dark translucent membrane panels, magenta accents, bone-colored text, and big numbers formatted as 12.4k with tabular figures.

### HUD

• Top bar: biomass with income per second (hover for the breakdown), swarm / Will, the Alarm meter with ticks at 25/50/75/100 and a jam icon, timer, speed 1×/2×/3×.
• Left: build palette with costs and hotkeys.
• Right: Muster panel (count per strain, release chips, auto-release size) and Adaptation panel (five Insight bars, Evolve buttons).
• Bottom center: the selected structure (pit strain picker, upgrade).
• Bottom right: minimap with Bloom, defenders, muster point, target and Hush rings; click to jump.
• Top left: event feed with hive lines, intercepted comms and alerts such as “UPLINK JAMMED” or “DROPSHIP INBOUND”.
• Hovering a defender shows its damage type, range and threat.

### Controls

| Action | Input |
| --- | --- |
| Pan | WASD, arrows, screen edge, middle-drag |
| Zoom | Mouse wheel (0.25×–2×) |
| Select or place | Left click |
| Set wave target | Right click |
| Move muster point | Shift + right click |
| Release all | Space |
| Recall | C |
| Cycle auto-release | R |
| Build | 1 Birthing Pit · 2 Gut Pool · 3 Choir Spire · 4 Cantor (at the Broodheart) |
| Adaptations | A |
| Game speed | + and − |
| Pause | P or Esc |
| Mute | M |
| Hints on or off | H |
| Debug overlay | F3 (with ?debug=1) |

Onboarding. Oriel teaches through hive-voice hints triggered by game state, one at a time and never blocking: build a pit, place a Gut Pool, release, set a target, Hush the Uplink, evolve, beware the Silo. Each fires once; H toggles them.

Accessibility. Damage types use icons and shapes, not only color. UI scale runs 90–150%. Reduce Motion removes shake and halves particles.

## Tech architecture & performance

The stack is TypeScript (strict), Vite, PixiJS (current major; check its docs, since ParticleContainer changed in v8), Vitest, Playwright, and @resvg/resvg-js for the atlas. No UI framework: DOM and CSS for the HUD. Target desktop Chrome, Firefox and Safari.

Simulation lives in src/sim: pure TypeScript with no DOM or Pixi imports, so it runs in Node.
• Fixed 30 Hz tick; rendering interpolates. Deterministic with a seeded RNG (mulberry32): the same seed and inputs give the same state hash.
• Structure of arrays: preallocated typed arrays (x, y, vx, vy, hp, type, state, target, wave) for 30,000 hive and 3,000 defender entities, with free lists and no per-tick allocation.
• Spatial hash with 32 px cells, rebuilt each tick by counting sort; separation checks at most 6 neighbors.
• Flow fields: Dijkstra on the 16 px grid with terrain costs and impassable walls. Cache up to 16 targets (LRU), recompute when walls or structures change, and spread the work over several ticks if it exceeds 4 ms.
• Murmurs use boids (high cohesion, no flow field); burrowed Delvers skip collisions.
• Target scans are staggered: each unit rescans every 4th tick by id. Most attacks are instant hits drawn as tracers; only mortar shells and Silo blasts are simulated projectiles.
• Speeds 2× and 3× run more ticks per frame, capped so input stays responsive.

Rendering lives in src/render. Pixi layers, bottom to top: pre-rendered terrain chunks, the Bloom shader, decals, structures, ground units (one atlas, particle batching), air units, effects. The LOD swap happens below 0.5× zoom.

Threading. Keep the sim on the main thread until profiling says otherwise. If it moves to a Worker, pass transferable ArrayBuffers: GitHub Pages can’t send COOP/COEP headers, so SharedArrayBuffer is unavailable.

Data and saves. Strains, structures, defenders, adaptations, genes, planets and text live in src/data; balance changes touch data only. Saves go to localStorage with a versioned schema, wrapped in try/catch.

Performance budget (a v0.1 gate): 10,000 hive units plus 400 defender entities at no more than 8 ms per sim tick on average and 60 fps on an integrated-GPU laptop (M1 or Ryzen 5 class). Stretch: 25,000 units at 45 fps or better. The F3 overlay shows fps, sim ms, render ms, entity counts and flow-field cache hits.

### Repo layout

```
mawfall/
  src/
    sim/      world, entities, spatialHash, flowField, combat, bloom, economy, alarm, adaptation, defenderAI, rng
    render/   app, camera, layers, atlas, bloomShader, fx, lod
    ui/       hud, screens, input, feed
    audio/    choir, sfx, mixer
    data/     strains, structures, defenders, adaptations, genes, text, planets/
    game/     stateMachine, save, autoplayer
  art/        gen/ (SVG generators), build/ (atlas output)
  scripts/    build-atlas.ts, bench.ts
  tests/      sim/ (Vitest), e2e/ (Playwright)
  docs/       GDD.md, LORE.md, ART_BIBLE.md, DECISIONS.md, ROADMAP.md, art/, screenshots/
  .github/workflows/deploy.yml
  CLAUDE.md, README.md, CHANGELOG.md
```

Scripts: dev, build, preview, test, test:e2e, bench (Node, sim only: 10,000 units for 30 s of sim time, reporting average and max ms per tick), art, lint.

Deploy: a GitHub Actions workflow on push to main runs the tests, builds and publishes to GitHub Pages, with Vite’s base set to /mawfall/.

Debug flags: ?debug=1 (F3 overlay, add biomass, spawn N units, reveal map, instant win or loss, speed ×10), ?seed=, ?planet=, ?autoplay=1.

## Milestones, scope & definition of done

Build in this order. Each milestone ends playable, tested, committed and pushed.

1. M0 Foundation. Repo and scaffolding, docs/GDD.md and CLAUDE.md, the sim core (arrays, spatial hash, flow field, RNG), a 10,000-unit stress scene, a passing bench, CI running tests.
2. M1 Oriel vertical slice. Bloom, absorption and motes; the four structures; Skitterling, Scythejaw and Retcher; muster, release and march-then-charge; Oriel’s defenders; Alarm, Hush and Scorch; win and loss; a basic Silence; tally; hints. Final art for everything in it. Playable start to finish.
3. M2 Adapt + Rimeholt. Death-Learning; Bulwark, Delver with Breach, Murmur; ramparts, Torch Troopers, flak, cold; galaxy map, briefings, the Archive, genes, save and continue.
4. M3 Spectacle. Procedural audio, title key art, the full Silence sequence, LOD tide rendering, a juice pass, settings, performance hardening toward 25,000 units, the deploy workflow.
5. M4 Vitrine + Cantor (stretch). Glass rules, Glasslances, Shield Masts, Mirror Scales, the Cantor.

Cut line. If time runs short, ship M0–M2 polished (two planets, final art, no placeholders) rather than everything half-done, and log the rest in docs/ROADMAP.md.

## Verification

• Vitest covers armor math, Bloom spread and terrain multipliers, absorption and Gut Pool stacking, the Will cap, Alarm gain, jamming, decay and thresholds, adaptation thresholds and effects, win and loss, and the determinism hash.
• The autoplayer is a scripted build order per planet that runs headless at max speed and reports win time, peak swarm and losses. Tune data until each planet is winnable around par.
• Playwright boots the game, starts Oriel with a fixed seed and autoplay, and screenshots it at 0, 2 and 6 sim-minutes and at the tally. Look at the screenshots and fix what’s wrong.
• npm run bench meets the performance budget.

## Definition of done (v0.1)

- [ ] npm ci && npm run dev runs, npm run build produces a static site, and the Pages workflow exists.
- [ ] The full flow works, from title through galaxy map, briefing, landing, play, Silence, tally and the Archive to the next planet, and Continue restores progress.
- [ ] The autoplayer wins Oriel and Rimeholt near par.
- [ ] Oriel reaches 10,000+ hive units at 60 fps, with bench output and an F3 screenshot as evidence.
- [ ] All visuals and audio are original and follow the art bible, with no placeholder shapes in shipped levels.
- [ ] Unit and e2e tests pass with no console errors.
- [ ] README (pitch, how to play, controls, screenshots), docs and CHANGELOG are current.

Final report at the end of the session: what shipped per milestone, how to run and play, the Pages URL if public, bench numbers, screenshots, known issues, balance notes, and the three next things to build.
