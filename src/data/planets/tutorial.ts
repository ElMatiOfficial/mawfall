import { DefStructId, DefUnitId } from '../../sim/constants';
import type { PlanetDef } from '../../sim/types';

export const TUTORIAL_PLANET: PlanetDef = {
  id: 'tutorial',
  isTutorial: true,
  name: 'Cinder-Zero',
  subtitle: 'Tutorial · Relay Outpost',
  biome: 'Agri-outpost: sunlit meadows, golden barley fields, quiet orchards',
  ruleSummary: 'Guided training outpost — learn Bloom, swarms, Hush, and Death-Learning.',
  parSeconds: 5 * 60, // 5:00
  geneId: 'verdant_gut',
  unlocksText: 'Guided Tutorial · Master the 4 Movements before conquering Oriel',
  commander: 'Relay-Warden Halen Voss',
  briefingComms:
    '[CINDER-ZERO 05:40 — RELAY-WARDEN HALEN VOSS] Perimeter sensors caught a small bio-bloom west of the relay clearing. Keep the Outpost Relay transmitting and hold the central lane until Oriel answers.',
  briefingHive:
    'a small, sunlit clearing with one quiet relay and a fragile bastion. root deep, practice our song, and swallow the outpost whole.',
  skyHex: '#9CC7E8',
  strongholdNames: ['Relay Bastion'],
  landingZones: [
    {
      id: 'west_clearing',
      name: 'West Clearing',
      nx: 0.24,
      ny: 0.50,
      richness: 'Rich',
      danger: 'Safe',
      intel:
        'Open golden barley and fruit orchards with wide flat terrain. Plenty of room to root your first structures and release waves east.',
    },
  ],
  structures: [
    // 1 light Stronghold (HP overridden to 6,500 in loadPlanet)
    { type: DefStructId.Stronghold, nx: 0.62, ny: 0.50, label: 'Relay Bastion' },

    // 1 Redoubt Turret guarding the central lane (HP overridden to 700 in loadPlanet)
    { type: DefStructId.Redoubt, nx: 0.52, ny: 0.50 },

    // 1 Uplink Array placed just northeast of the starting Bloom so ONE Choir Spire
    // rooted near the northeast edge immediately Hushes it (hushRadius = 12 tiles)
    { type: DefStructId.Uplink, nx: 0.295, ny: 0.44, label: 'Outpost Relay' },
  ],
  squads: [
    // Friendly Gracer herd right along the east lane — easy first feast (15 B each)
    { type: DefUnitId.Gracer, nx: 0.35, ny: 0.48, count: 6 },

    // Small Militia patrol on the central lane — teaches wave release & Kinetic Insight
    { type: DefUnitId.Militia, nx: 0.43, ny: 0.50, count: 5, patrolNx: 0.46, patrolNy: 0.50 },
  ],
};
