import type { PlanetId } from '../sim/types';

export const GAME_TITLE = 'MAWFALL';

export const TAGLINE = 'first, the whisper. then, the hush. then, the roar. then — nothing.';

export const OPENING_CRAWL: readonly string[] = [
  'we drifted across the starless gulf inside ribbed moons hollowed by hunger.',
  'now the rim is warm. worlds hum with water, iron, grain, and bone.',
  'we do not destroy. every pulse we swallow enters the archive. to be eaten is to be remembered.',
  'you are a newborn will woken at the edge of the meridian rim. feed well, and the susurrus grants you more of itself.',
  'somewhere in the dark, from every world we remember, the mother that comes after is growing.',
];

export interface MovementDef {
  step: number;
  name: string;
  desc: string;
}

export const FOUR_MOVEMENTS: readonly MovementDef[] = [
  { step: 1, name: 'Whisper', desc: 'Scouts slip ahead unseen to read the soil and defenses.' },
  { step: 2, name: 'Hush', desc: 'The Hollowmoon hum drowns their relays and a world goes quiet.' },
  { step: 3, name: 'Roar', desc: 'Seed-cysts fall, the Bloom takes root, and the tide rises.' },
  { step: 4, name: 'Silence', desc: 'The world is digested, remembered, and lifted into the dark.' },
];

export type VoiceMoment =
  | 'landing'
  | 'firstKill'
  | 'adaptation'
  | 'walls'
  | 'hush'
  | 'scorch'
  | 'victory'
  | 'defeat'
  | 'vitrineChime'
  | 'dropship'
  | 'sortie';

export interface VoiceEntry {
  hive: string;
  comms?: string;
}

export const VOICE_LINES: Record<VoiceMoment, VoiceEntry> = {
  landing: {
    hive: 'we have arrived. the ground is warm. the ground is full.',
    comms: '[ORIEL AG 06:12] Lights over the high barley. Probably meteor season. Will advise.',
  },
  firstKill: {
    hive: 'small. warm. remembered.',
    comms: '[MILITIA 06:31] They’re coming out of the ground — out of the —',
  },
  adaptation: {
    hive: 'we have tasted fire. we will not burn the same way twice.',
    comms: '[RIMEHOLT CTRL] The torches aren’t — they aren’t burning anymore.',
  },
  walls: {
    hive: 'the walls are tall. we are many.',
    comms: '[RIMEHOLT WALL 3] Wall’s held a hundred winters. It’ll hold.',
  },
  hush: {
    hive: 'we sing over their small songs.',
    comms: '[MERIDIAN RELAY] Oriel, respond. Oriel. //STATIC//',
  },
  scorch: {
    hive: 'they burn their world rather than be remembered. wasteful.',
    comms: '[MERIDIAN RELAY] Scorch Protocol authorized. Burn it. All of it.',
  },
  victory: {
    hive: 'oriel is remembered.',
  },
  defeat: {
    hive: 'this will is quiet. another will come.',
  },
  vitrineChime: {
    hive: 'this world answers our song.',
    comms: '[VITRINE ARRAY] Coral reefs are resonating in counter-phase with the orbital hum.',
  },
  dropship: {
    hive: 'metal seeds drop from their sky. more warmth for the bloom.',
    comms: '[MERIDIAN RELAY] Dropship descending on pad. Hold the perimeter until reinforcement.',
  },
  sortie: {
    hive: 'they step out from behind their stone. we welcome them.',
    comms: '[GARRISON CTRL] Sortie away! Burn that carpet back from the wire!',
  },
};

export const PLANET_LANDING_COMMS: Record<PlanetId, string> = {
  tutorial: '[CINDER-ZERO 05:40] Bio-bloom west of the relay clearing. Keep Outpost Relay hot until Oriel answers.',
  oriel: '[ORIEL AG 06:12] Lights over the high barley. Probably meteor season. Will advise.',
  rimeholt: '[RIMEHOLT WATCH 04:08] Falling sparks west of the wall. No beacon transponders. Wake the Guard.',
  vitrine: '[VITRINE LANCE 19:44] Atmospheric entry past the eastern glass rim. All prism batteries to standby.',
};

export const PLANET_HUSH_COMMS: Record<PlanetId, string> = {
  tutorial: '[MERIDIAN RELAY] Cinder-Zero, respond. Outpost Relay lost — //STATIC//',
  oriel: '[MERIDIAN RELAY] Oriel, respond. Oriel. //STATIC//',
  rimeholt: '[MERIDIAN RELAY] Rimeholt ridge uplink lost — carrier drowned in low-band — //STATIC//',
  vitrine: '[MERIDIAN RELAY] Vitrine relay fading — harmonic interference across all — //STATIC//',
};

export function formatVictoryLine(planetName: string): string {
  return `${planetName.toLowerCase()} is remembered.`;
}

export const COMMANDERS = {
  tutorial: 'Relay-Warden Halen Voss',
  oriel: 'Warden-Magistrate Ysolde Fenn',
  rimeholt: 'Foreman-Marshal Ivo Halvard',
  vitrine: 'Lancer-Prime Seren Vale',
  relay: 'Meridian Relay',
} as const;

export type OnboardingHintId = 'pit' | 'gut' | 'release' | 'target' | 'hush' | 'evolve' | 'silo';

export interface OnboardingHintDef {
  id: OnboardingHintId;
  order: number;
  title: string;
  hiveText: string;
}

export const ONBOARDING_HINTS: Record<OnboardingHintId, OnboardingHintDef> = {
  pit: {
    id: 'pit',
    order: 1,
    title: 'Birthing Pit',
    hiveText: 'we need mouths to spill forth. press 1 and root a birthing pit on the bloom.',
  },
  gut: {
    id: 'gut',
    order: 2,
    title: 'Gut Pool',
    hiveText: 'the soil beneath us is thick with grain. press 2 to sink a gut pool and drink faster.',
  },
  release: {
    id: 'release',
    order: 3,
    title: 'Release the Tide',
    hiveText: 'our children churn at the muster flag. press space to loose the wave, or r for auto-release.',
  },
  target: {
    id: 'target',
    order: 4,
    title: 'Aim the Swarm',
    hiveText: 'point our hunger. right-click a stronghold or turret to aim the tide. shift + right-click moves muster.',
  },
  hush: {
    id: 'hush',
    order: 5,
    title: 'The Hush',
    hiveText: 'their metal tower cries to the sky. press 3 to raise a choir spire near the uplink and drown its song.',
  },
  evolve: {
    id: 'evolve',
    order: 6,
    title: 'Death-Learning',
    hiveText: 'our dead have taught us how they strike. press a or click evolve in the adaptation panel.',
  },
  silo: {
    id: 'silo',
    order: 7,
    title: 'Scorch Silo',
    hiveText: 'a scorch silo wakes on the rim. break it before alarm reaches full, or they will burn the harvest.',
  },
};

export const ONBOARDING_HINT_LIST: OnboardingHintDef[] = [
  ONBOARDING_HINTS.pit,
  ONBOARDING_HINTS.gut,
  ONBOARDING_HINTS.release,
  ONBOARDING_HINTS.target,
  ONBOARDING_HINTS.hush,
  ONBOARDING_HINTS.evolve,
  ONBOARDING_HINTS.silo,
];

export interface RoadmapPlanetDef {
  id: string;
  name: string;
  act: string;
  biome: string;
  teaser: string;
  hiveNote: string;
  gx: number; // normalized galaxy map position 0..1
  gy: number;
  colorHex: string;
}

export const ROADMAP_PLANETS: readonly RoadmapPlanetDef[] = [
  {
    id: 'pelagos',
    name: 'Pelagos',
    act: 'Act II · Locked',
    biome: 'Ocean world of floating arcologies',
    teaser: 'Endless dark water bridged by tethered sea-spires and skimmer patrols.',
    hiveNote: 'deep water holds no roots. we must learn to float.',
    gx: 0.56,
    gy: 0.24,
    colorHex: '#3E7CB1',
  },
  {
    id: 'cinderwake',
    name: 'Cinderwake',
    act: 'Act II · Locked',
    biome: 'Volcanic forge world where everything burns',
    teaser: 'Tectonic foundries ringed by magma canals and orbital slag-kilns.',
    hiveNote: 'smoke and slag. even fire can be swallowed.',
    gx: 0.68,
    gy: 0.62,
    colorHex: '#FF7A1A',
  },
  {
    id: 'verdigris',
    name: 'Verdigris',
    act: 'Act II · Locked',
    biome: 'Jungle death-world whose megafauna fights both sides',
    teaser: 'Towering canopy hives where apex beasts hunt Compact patrols and our tides alike.',
    hiveNote: 'ancient teeth beneath green leaves. rich marrow.',
    gx: 0.77,
    gy: 0.34,
    colorHex: '#4F9E5B',
  },
  {
    id: 'meridian_prime',
    name: 'Meridian Prime',
    act: 'Act III · Locked',
    biome: 'Compact capital — a city-planet under orbital lances',
    teaser: 'Billions behind concentric shield walls beneath a ring of firing moons.',
    hiveNote: 'the loudest world in the rim. when it falls, the choir will be complete.',
    gx: 0.87,
    gy: 0.50,
    colorHex: '#7FD4FF',
  },
  {
    id: 'lethe',
    name: 'Lethe',
    act: 'Unknown · Locked',
    biome: 'Silent world at the dark edge',
    teaser: 'No beacons. No wreckage. Bare ash stripped down to bedrock.',
    hiveNote: 'something remembered it first.',
    gx: 0.92,
    gy: 0.22,
    colorHex: '#8A6FA8',
  },
];
