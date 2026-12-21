import { DefStructId, DefUnitId } from '../../sim/constants';
import type { PlanetDef } from '../../sim/types';
import { COMMANDERS } from '../text';

export const VITRINE_PLANET: PlanetDef = {
  id: 'vitrine',
  name: 'Vitrine',
  subtitle: 'Glass Desert · Meridian Rim',
  biome: 'Glass desert with silicon life: pale-gold glass dunes, crystal spires, singing chime-coral groves',
  ruleSummary: 'Glass: Bloom spreads 50% slower on glass and dunes; silicon chime-coral yields 25% without Glass Gut.',
  parSeconds: 15 * 60, // 15:00
  geneId: 'glass_gut',
  unlocksText: 'Act I Finale · Gene: Glass Gut (silicon flora 100% yield, +10% energy resistance)',
  commander: COMMANDERS.vitrine,
  briefingComms:
    '[VITRINE CITADEL — LANCER-PRIME SEREN VALE] The eastern horizon is dark with falling cysts. Align all six Glasslances down the crystal corridors and raise the Shield Masts. Let them starve on bare silica while we cut their tide in half.',
  briefingHive:
    'pale glass starves the bloom. seek the wet oases, drink their defenders, hush the corridor with our cantor — and listen. the coral sings back.',
  glassPlanet: true,
  skyHex: '#C8A8E0',
  strongholdNames: ['Citadel Lumen', 'North Foundry', 'South Foundry'],
  landingZones: [
    {
      id: 'east_oasis_rim',
      name: 'East Oasis Rim',
      nx: 0.87,
      ny: 0.50,
      richness: 'Medium',
      danger: 'Moderate',
      intel: 'Lush oasis basin (50 B/tile) bordering chime-coral shelves. Best opening food, directly aligned with the central Glasslance corridor.',
    },
    {
      id: 'open_dunes',
      name: 'Open Dunes',
      nx: 0.82,
      ny: 0.18,
      richness: 'Scarce',
      danger: 'Safe',
      intel: 'Pale-gold dunes far from prism fire. Scarce soil forces early raids on the northern oasis and flanking vectors onto North Foundry.',
    },
  ],
  structures: [
    // 3 Strongholds
    { type: DefStructId.Stronghold, nx: 0.16, ny: 0.50, label: 'Citadel Lumen' },
    { type: DefStructId.Stronghold, nx: 0.28, ny: 0.20, label: 'North Foundry' },
    { type: DefStructId.Stronghold, nx: 0.28, ny: 0.80, label: 'South Foundry' },

    // 3 Shield Masts (placed within 140 px of each Stronghold & adjacent bastion turrets)
    { type: DefStructId.ShieldMast, nx: 0.19, ny: 0.50, label: 'Lumen Shield' },
    { type: DefStructId.ShieldMast, nx: 0.305, ny: 0.22, label: 'North Shield' },
    { type: DefStructId.ShieldMast, nx: 0.305, ny: 0.78, label: 'South Shield' },

    // 6 Glasslances along the crystal corridors
    { type: DefStructId.Glasslance, nx: 0.52, ny: 0.20 },
    { type: DefStructId.Glasslance, nx: 0.33, ny: 0.22 },
    { type: DefStructId.Glasslance, nx: 0.50, ny: 0.45 },
    { type: DefStructId.Glasslance, nx: 0.50, ny: 0.55 },
    { type: DefStructId.Glasslance, nx: 0.215, ny: 0.50 },
    { type: DefStructId.Glasslance, nx: 0.33, ny: 0.78 },

    // 4 Flak Towers guarding corridors and Shield Masts
    { type: DefStructId.Flak, nx: 0.31, ny: 0.175 },
    { type: DefStructId.Flak, nx: 0.43, ny: 0.44 },
    { type: DefStructId.Flak, nx: 0.43, ny: 0.56 },
    { type: DefStructId.Flak, nx: 0.31, ny: 0.825 },

    // 2 Redoubts holding forward oasis choke points
    { type: DefStructId.Redoubt, nx: 0.63, ny: 0.48 },
    { type: DefStructId.Redoubt, nx: 0.56, ny: 0.78 },

    // 2 Uplinks on outer crystal shelves
    { type: DefStructId.Uplink, nx: 0.42, ny: 0.14, label: 'North Prism Uplink' },
    { type: DefStructId.Uplink, nx: 0.42, ny: 0.86, label: 'South Prism Uplink' },

    // 2 Scorch Silos
    { type: DefStructId.ScorchSilo, nx: 0.13, ny: 0.28, label: 'West-North Silo' },
    { type: DefStructId.ScorchSilo, nx: 0.13, ny: 0.72, label: 'West-South Silo' },

    // 2 Landing Pads
    { type: DefStructId.LandingPad, nx: 0.24, ny: 0.36 },
    { type: DefStructId.LandingPad, nx: 0.24, ny: 0.64 },
  ],
  squads: [
    // Glasswarden militia patrols
    { type: DefUnitId.Militia, nx: 0.67, ny: 0.50, count: 6, patrolNx: 0.58, patrolNy: 0.50 },
    { type: DefUnitId.Militia, nx: 0.62, ny: 0.20, count: 6, patrolNx: 0.54, patrolNy: 0.20 },
    { type: DefUnitId.Militia, nx: 0.64, ny: 0.78, count: 6, patrolNx: 0.54, patrolNy: 0.78 },
    { type: DefUnitId.Militia, nx: 0.36, ny: 0.50, count: 6, patrolNx: 0.26, patrolNy: 0.50 },

    // Torch squads protecting central oasis and Citadel approaches
    { type: DefUnitId.TorchTrooper, nx: 0.57, ny: 0.52, count: 4, patrolNx: 0.65, patrolNy: 0.52 },
    { type: DefUnitId.TorchTrooper, nx: 0.30, ny: 0.50, count: 4, patrolNx: 0.38, patrolNy: 0.48 },
  ],
};
