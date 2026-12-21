import { DefStructId, DefUnitId } from '../../sim/constants';
import type { PlanetDef } from '../../sim/types';
import { COMMANDERS } from '../text';

export const ORIEL_PLANET: PlanetDef = {
  id: 'oriel',
  name: 'Oriel',
  subtitle: 'Agri-World · Meridian Rim',
  biome: 'Agri-world: golden barley fields, orchards, a river delta',
  ruleSummary: 'Standard world — rich flora across meadows, barley fields, and orchards.',
  parSeconds: 12 * 60, // 12:00
  geneId: 'verdant_gut',
  unlocksText: 'Unlocks Bulwark, Delver & Murmur · Gene: Verdant Gut (+15% flora absorption)',
  commander: COMMANDERS.oriel,
  briefingComms:
    '[ORIEL AG 06:04 — WARDEN-MAGISTRATE YSOLDE FENN] Orbital watch reports dark bloom traces past the western meadows. Probably blight spores from a freighter hull — muster the crossing militia and keep the north uplink clear until Meridian Relay confirms.',
  briefingHive:
    'the soil is soft and heavy with grain. their guns are small and loud. root deep, hush their tower, and swallow every wall.',
  skyHex: '#9CC7E8',
  strongholdNames: ["Fenn's Crossing", 'Highbarley', 'Lowmere'],
  landingZones: [
    {
      id: 'west_meadows',
      name: 'West Meadows',
      nx: 0.11,
      ny: 0.48,
      richness: 'Rich',
      danger: 'Safe',
      intel: 'Broad golden meadows and barley fields west of the delta. Far from patrols with smooth room to root.',
    },
    {
      id: 'south_orchards',
      name: 'South Orchards',
      nx: 0.20,
      ny: 0.80,
      richness: 'Rich',
      danger: 'Moderate',
      intel: 'Dense fruit orchards (60 B/tile) near the southern bridge. Fastest early harvest, but militia patrol the road east.',
    },
    {
      id: 'north_hills',
      name: 'North Hills',
      nx: 0.16,
      ny: 0.16,
      richness: 'Medium',
      danger: 'Safe',
      intel: 'Sheltered northern woods overlooking the north ford. Quiet route to leapfrog Choir Spires toward the Uplink.',
    },
  ],
  structures: [
    // 3 Strongholds
    { type: DefStructId.Stronghold, nx: 0.55, ny: 0.50, label: "Fenn's Crossing" },
    { type: DefStructId.Stronghold, nx: 0.78, ny: 0.23, label: 'Highbarley' },
    { type: DefStructId.Stronghold, nx: 0.80, ny: 0.77, label: 'Lowmere' },

    // 6 Redoubt Turrets (2 guarding each Stronghold)
    { type: DefStructId.Redoubt, nx: 0.49, ny: 0.44 },
    { type: DefStructId.Redoubt, nx: 0.52, ny: 0.57 },
    { type: DefStructId.Redoubt, nx: 0.71, ny: 0.20 },
    { type: DefStructId.Redoubt, nx: 0.72, ny: 0.30 },
    { type: DefStructId.Redoubt, nx: 0.73, ny: 0.72 },
    { type: DefStructId.Redoubt, nx: 0.73, ny: 0.82 },

    // 2 Mortar Batteries
    { type: DefStructId.Mortar, nx: 0.63, ny: 0.50 },
    { type: DefStructId.Mortar, nx: 0.84, ny: 0.28 },

    // 1 Uplink Array (northern overlook — teaches Choir Spire Hush)
    { type: DefStructId.Uplink, nx: 0.61, ny: 0.24, label: 'North Relay' },

    // 1 Landing Pad
    { type: DefStructId.LandingPad, nx: 0.71, ny: 0.50 },

    // 1 Scorch Silo
    { type: DefStructId.ScorchSilo, nx: 0.88, ny: 0.52, label: 'East Silo' },
  ],
  squads: [
    // Militia patrols (squads of 6)
    { type: DefUnitId.Militia, nx: 0.34, ny: 0.79, count: 6, patrolNx: 0.45, patrolNy: 0.77 },
    { type: DefUnitId.Militia, nx: 0.47, ny: 0.50, count: 6, patrolNx: 0.53, patrolNy: 0.46 },
    { type: DefUnitId.Militia, nx: 0.46, ny: 0.24, count: 6, patrolNx: 0.58, patrolNy: 0.24 },
    { type: DefUnitId.Militia, nx: 0.74, ny: 0.26, count: 6, patrolNx: 0.68, patrolNy: 0.35 },
    { type: DefUnitId.Militia, nx: 0.74, ny: 0.76, count: 6, patrolNx: 0.66, patrolNy: 0.70 },

    // Gracer herds (free native biomass: 15 B each)
    { type: DefUnitId.Gracer, nx: 0.19, ny: 0.44, count: 8 },
    { type: DefUnitId.Gracer, nx: 0.27, ny: 0.58, count: 7 },
    { type: DefUnitId.Gracer, nx: 0.28, ny: 0.82, count: 7 },
    { type: DefUnitId.Gracer, nx: 0.26, ny: 0.22, count: 6 },
    { type: DefUnitId.Gracer, nx: 0.65, ny: 0.63, count: 6 },
  ],
};
