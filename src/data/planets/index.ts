import type { PlanetDef, PlanetId } from '../../sim/types';
import { ORIEL_PLANET } from './oriel';
import { RIMEHOLT_PLANET } from './rimeholt';
import { VITRINE_PLANET } from './vitrine';

export { ORIEL_PLANET } from './oriel';
export { RIMEHOLT_PLANET } from './rimeholt';
export { VITRINE_PLANET } from './vitrine';
export { generatePlanetTerrain } from './terrainGen';

export const PLANETS: Record<PlanetId, PlanetDef> = {
  oriel: ORIEL_PLANET,
  rimeholt: RIMEHOLT_PLANET,
  vitrine: VITRINE_PLANET,
};

export const PLANET_LIST: PlanetDef[] = [ORIEL_PLANET, RIMEHOLT_PLANET, VITRINE_PLANET];

export function getPlanet(id: PlanetId): PlanetDef {
  return PLANETS[id];
}
