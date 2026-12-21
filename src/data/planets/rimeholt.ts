import { DefStructId, DefUnitId } from '../../sim/constants';
import type { PlanetDef } from '../../sim/types';
import { COMMANDERS } from '../text';

export const RIMEHOLT_PLANET: PlanetDef = {
  id: 'rimeholt',
  name: 'Rimeholt',
  subtitle: 'Frozen Mining World · Meridian Rim',
  biome: 'Frozen mining world: ice sheets, black-pine taiga, frozen krill lakes, mountain passes',
  ruleSummary: 'Cold: off-Bloom hive units move 35% slower; Bloom spreads 25% slower on snow and ice.',
  parSeconds: 14 * 60, // 14:00
  geneId: 'frostmarrow',
  unlocksText: 'Unlocks Cantor · Gene: Frostmarrow (cold slow halved permanently)',
  commander: COMMANDERS.rimeholt,
  briefingComms:
    '[RIMEHOLT GUARD — FOREMAN-MARSHAL IVO HALVARD] Oriel went dead three cycles ago. Lock every gate on the Spine Wall, fuel the Torch squads, and keep both ridge uplinks hot. Nothing gets past three passes of hardened steel and sub-zero wind.',
  briefingHive:
    'the air bites. their iron wall splits the stone. carry warmth in the bloom, burrow under their gates, and learn from their flame.',
  coldPlanet: true,
  skyHex: '#C9D6E2',
  strongholdNames: ['Deepcut', "Halvard's Shaft", 'Coldiron'],
  landingZones: [
    {
      id: 'north_tundra',
      name: 'North Tundra',
      nx: 0.11,
      ny: 0.24,
      richness: 'Medium',
      danger: 'Safe',
      intel: 'Black-pine taiga and a frozen krill lake (70 B/tile) close by. Sheltered staging toward the North Pass.',
    },
    {
      id: 'south_tundra',
      name: 'South Tundra',
      nx: 0.12,
      ny: 0.76,
      richness: 'Medium',
      danger: 'Moderate',
      intel: 'Wide krill basin and pine ridges with heavy biomass, closer to Torch Trooper patrols sweeping the southern ice.',
    },
  ],
  structures: [
    // Rampart Spine Wall across all 3 mountain passes (~114 Rampart segments + 2 Gates = 118 tiles)
    {
      type: DefStructId.Rampart,
      nx: 0.4375,
      ny: 0.0875,
      wallToNx: 0.4375,
      wallToNy: 0.33125,
      gateAtT: [0.5],
      label: 'North Pass Wall',
    },
    {
      type: DefStructId.Rampart,
      nx: 0.4375,
      ny: 0.3875,
      wallToNx: 0.4375,
      wallToNy: 0.63125,
      gateAtT: [0.5],
      label: 'Center Pass Wall',
    },
    {
      type: DefStructId.Rampart,
      nx: 0.4375,
      ny: 0.6875,
      wallToNx: 0.4375,
      wallToNy: 0.91875,
      label: 'South Pass Wall',
    },

    // 10 Redoubts backing the Rampart across the 3 passes
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.15 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.22 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.29 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.43 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.49 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.55 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.60 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.73 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.80 },
    { type: DefStructId.Redoubt, nx: 0.48, ny: 0.87 },

    // 2 Mortar Batteries behind the wall
    { type: DefStructId.Mortar, nx: 0.58, ny: 0.26 },
    { type: DefStructId.Mortar, nx: 0.58, ny: 0.74 },

    // 2 Flak Towers covering artillery and strongholds against Murmurs
    { type: DefStructId.Flak, nx: 0.62, ny: 0.34 },
    { type: DefStructId.Flak, nx: 0.62, ny: 0.66 },

    // 2 Uplinks on north & south ridges
    { type: DefStructId.Uplink, nx: 0.56, ny: 0.12, label: 'North Ridge Uplink' },
    { type: DefStructId.Uplink, nx: 0.56, ny: 0.88, label: 'South Ridge Uplink' },

    // 2 Scorch Silos
    { type: DefStructId.ScorchSilo, nx: 0.84, ny: 0.32, label: 'North Silo' },
    { type: DefStructId.ScorchSilo, nx: 0.84, ny: 0.68, label: 'South Silo' },

    // 2 Landing Pads
    { type: DefStructId.LandingPad, nx: 0.70, ny: 0.28 },
    { type: DefStructId.LandingPad, nx: 0.70, ny: 0.72 },

    // 3 Strongholds
    { type: DefStructId.Stronghold, nx: 0.79, ny: 0.18, label: 'Deepcut' },
    { type: DefStructId.Stronghold, nx: 0.76, ny: 0.50, label: "Halvard's Shaft" },
    { type: DefStructId.Stronghold, nx: 0.79, ny: 0.82, label: 'Coldiron' },
  ],
  squads: [
    // 6 Torch Trooper squads of 4 (3 forward Bloom-sweepers, 3 bastion reserves)
    { type: DefUnitId.TorchTrooper, nx: 0.39, ny: 0.21, count: 4, patrolNx: 0.30, patrolNy: 0.23 },
    { type: DefUnitId.TorchTrooper, nx: 0.39, ny: 0.51, count: 4, patrolNx: 0.30, patrolNy: 0.51 },
    { type: DefUnitId.TorchTrooper, nx: 0.39, ny: 0.80, count: 4, patrolNx: 0.30, patrolNy: 0.78 },
    { type: DefUnitId.TorchTrooper, nx: 0.71, ny: 0.20, count: 4, patrolNx: 0.63, patrolNy: 0.20 },
    { type: DefUnitId.TorchTrooper, nx: 0.67, ny: 0.50, count: 4, patrolNx: 0.56, patrolNy: 0.50 },
    { type: DefUnitId.TorchTrooper, nx: 0.71, ny: 0.80, count: 4, patrolNx: 0.63, patrolNy: 0.80 },

    // Mining Guard militia patrols behind the wall
    { type: DefUnitId.Militia, nx: 0.54, ny: 0.21, count: 6, patrolNx: 0.64, patrolNy: 0.20 },
    { type: DefUnitId.Militia, nx: 0.54, ny: 0.50, count: 6, patrolNx: 0.64, patrolNy: 0.50 },
    { type: DefUnitId.Militia, nx: 0.54, ny: 0.79, count: 6, patrolNx: 0.64, patrolNy: 0.80 },
  ],
};
