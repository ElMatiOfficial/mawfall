import { performance } from 'node:perf_hooks';
import { ADAPTATIONS } from '../src/data/adaptations';
import { computeCampaignBonuses } from '../src/data/genes';
import { getPlanet } from '../src/data/planets/index';
import { Autoplayer } from '../src/game/autoplayer';
import {
  applyTallyToSave,
  buyArchiveUpgrade,
  createDefaultSave,
  getBonusesFromSave,
  type SaveData,
} from '../src/game/save';
import {
  DAMAGE_TYPE_COUNT,
  DefStructId,
  TICK_RATE,
  type DamageKind,
} from '../src/sim/constants';
import {
  computeTallyReport,
  loadPlanet,
  stepGameplayTick,
} from '../src/sim/simulation';
import type { CampaignBonuses, PlanetId, TallyReport } from '../src/sim/types';
import { SimWorld } from '../src/sim/world';

const MAX_SIM_MINUTES = 22;
const MAX_TICKS = MAX_SIM_MINUTES * 60 * TICK_RATE; // 39,600 ticks

const ARCHIVE_BUY_ORDER: readonly string[] = [
  'seed_reserve',
  'deep_roots',
  'quickening',
  'wider_will',
  'hardened_broods',
  'swift_bloom',
  'reclamation',
  'deep_roots',
  'quickening',
  'seed_reserve',
  'wider_will',
  'hardened_broods',
] as const;

interface PlanetRunSummary {
  planetId: PlanetId;
  outcome: 'VICTORY' | 'DEFEAT' | 'TIMEOUT';
  tally: TallyReport;
  wallMs: number;
  finalAlarm: number;
  strongholdsLeft: number;
  peakWillCap: number;
  adaptationDetails: string[];
  bonusesLabel: string;
}

function formatTime(sec: number): string {
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function countRemainingStrongholds(world: SimWorld): number {
  const ds = world.defStructs;
  let count = 0;
  for (let i = 0; i < ds.activeCount; i++) {
    if (ds.kind[ds.activeList[i]] === DefStructId.Stronghold) {
      count++;
    }
  }
  return count;
}

function formatAdaptations(world: SimWorld): string[] {
  const out: string[] = [];
  for (let d = 0; d < DAMAGE_TYPE_COUNT; d++) {
    const rank = world.adaptationRank[d];
    if (rank > 0) {
      const def = ADAPTATIONS[d as DamageKind];
      out.push(`${def.name} R${rank}`);
    }
  }
  return out;
}

function formatRanks(ranks: Record<string, number>): string {
  const entries = Object.entries(ranks).filter(([, r]) => r > 0);
  if (entries.length === 0) return 'none';
  return entries.map(([k, r]) => `${k}:${r}`).join(', ');
}

function spendEssenceRealistically(save: SaveData): void {
  for (const upgradeId of ARCHIVE_BUY_ORDER) {
    buyArchiveUpgrade(save, upgradeId);
  }
}

function runPlanetSimulation(
  planetId: PlanetId,
  seed: number,
  bonuses: CampaignBonuses,
  bonusesLabel: string,
): PlanetRunSummary {
  const world = new SimWorld(seed);
  loadPlanet(world, planetId, seed, bonuses);

  const autoplayer = new Autoplayer(planetId);
  let peakWillCap = world.willCap;
  let silenceTicks = 0;

  const t0 = performance.now();
  for (let i = 0; i < MAX_TICKS; i++) {
    autoplayer.step(world);
    stepGameplayTick(world);

    if (world.willCap > peakWillCap) {
      peakWillCap = world.willCap;
    }

    if (world.phase === 'victory' || world.phase === 'defeat') {
      break;
    }

    if (world.phase === 'silence') {
      silenceTicks++;
      // Safety cap above the 20 s Silence duration in case silence doesn't auto-transition
      if (silenceTicks >= 25 * TICK_RATE) {
        break;
      }
    }
  }
  const wallMs = performance.now() - t0;

  const tally = computeTallyReport(world, 0);
  const won = tally.victory || world.phase === 'victory' || world.phase === 'silence';
  const lost = world.phase === 'defeat';
  const outcome: 'VICTORY' | 'DEFEAT' | 'TIMEOUT' = won
    ? 'VICTORY'
    : lost
      ? 'DEFEAT'
      : 'TIMEOUT';

  return {
    planetId,
    outcome,
    tally,
    wallMs,
    finalAlarm: world.alarm,
    strongholdsLeft: countRemainingStrongholds(world),
    peakWillCap,
    adaptationDetails: formatAdaptations(world),
    bonusesLabel,
  };
}

function printPlanetSummary(r: PlanetRunSummary): void {
  const planet = getPlanet(r.planetId);
  const t = r.tally;
  const parDelta = t.timeSec - t.parSec;
  const deltaSign = parDelta <= 0 ? '-' : '+';
  const starStr =
    r.outcome === 'VICTORY'
      ? `${'★'.repeat(t.starsEarned)}${'☆'.repeat(Math.max(0, 3 - t.starsEarned))} (${t.starsEarned}/3)`
      : '☆☆☆ (0/3)';
  const adaptStr =
    r.adaptationDetails.length > 0
      ? `${t.adaptationsEvolved} (${r.adaptationDetails.join(', ')})`
      : `${t.adaptationsEvolved} (none)`;

  console.log(`\n============================================================`);
  console.log(`  ${planet.name.toUpperCase()} (${planet.subtitle}) — ${r.outcome}`);
  console.log(`============================================================`);
  console.log(`  Campaign Loadout : ${r.bonusesLabel}`);
  console.log(
    `  Time vs Par      : ${formatTime(t.timeSec)} / ${formatTime(t.parSec)} (${deltaSign}${formatTime(Math.abs(parDelta))})`,
  );
  console.log(`  Peak Swarm       : ${t.peakSwarm.toLocaleString()} (Peak Will Cap: ${r.peakWillCap.toLocaleString()})`);
  console.log(
    `  Spawned / Lost   : ${t.totalSpawned.toLocaleString()} spawned / ${t.totalLost.toLocaleString()} lost (Defenders consumed: ${t.defendersConsumed.toLocaleString()})`,
  );
  console.log(
    `  Biomass Preserved: ${(t.biomassPreservedRatio * 100).toFixed(1)}% (Harvested: ${Math.round(t.biomassHarvested).toLocaleString()} B)`,
  );
  console.log(
    `  Stars Earned     : ${starStr} [conquered=${t.starBreakdown.conquered}, underPar=${t.starBreakdown.underPar}, preserved90=${t.starBreakdown.preserved90}]`,
  );
  console.log(`  Adaptations      : ${adaptStr}`);
  console.log(
    `  Essence / Alarm  : +${t.essenceTotal} Essence | Final Alarm: ${r.finalAlarm.toFixed(1)}% | Strongholds Left: ${r.strongholdsLeft}`,
  );
  console.log(`  Headless Runtime : ${(r.wallMs / 1000).toFixed(2)} s`);
}

function parseCliArgs(argv: string[]): { seed: number; filterPlanet: PlanetId | null } {
  let seed = 1337;
  let filterPlanet: PlanetId | null = null;
  for (const arg of argv) {
    if (arg.startsWith('--seed=')) {
      const parsed = Number.parseInt(arg.slice('--seed='.length), 10);
      if (Number.isFinite(parsed) && !Number.isNaN(parsed)) {
        seed = parsed >>> 0;
      }
    } else if (arg.startsWith('--planet=')) {
      const val = arg.slice('--planet='.length).toLowerCase();
      if (val === 'oriel' || val === 'rimeholt' || val === 'vitrine') {
        filterPlanet = val;
      }
    }
  }
  return { seed, filterPlanet };
}

function main(): void {
  const { seed, filterPlanet } = parseCliArgs(process.argv.slice(2));

  console.log(`MAWFALL v0.1 Headless Campaign Balance Check (seed=${seed}, max=${MAX_SIM_MINUTES}m/planet)`);

  const results: PlanetRunSummary[] = [];
  const campaignSave = createDefaultSave();

  // 1. Oriel — fresh campaign bonuses
  if (!filterPlanet || filterPlanet === 'oriel') {
    const orielBonuses = computeCampaignBonuses({}, []);
    const orielRes = runPlanetSimulation('oriel', seed, orielBonuses, 'Fresh campaign (0 upgrades)');
    results.push(orielRes);
    printPlanetSummary(orielRes);

    if (orielRes.outcome === 'VICTORY') {
      applyTallyToSave(campaignSave, orielRes.tally);
      spendEssenceRealistically(campaignSave);
    } else {
      campaignSave.conqueredPlanets = ['oriel'];
      campaignSave.archiveRanks = { seed_reserve: 1, deep_roots: 1, quickening: 1 };
    }
  } else {
    campaignSave.conqueredPlanets = ['oriel'];
    campaignSave.archiveRanks = { seed_reserve: 1, deep_roots: 1, quickening: 1 };
  }

  // 2. Rimeholt — post-Oriel bonuses + realistic Archive upgrades
  if (!filterPlanet || filterPlanet === 'rimeholt') {
    const rimeBonuses = getBonusesFromSave(campaignSave);
    const label = `Post-Oriel (Verdant Gut, upgrades: ${formatRanks(campaignSave.archiveRanks)})`;
    const rimeRes = runPlanetSimulation('rimeholt', seed + 1, rimeBonuses, label);
    results.push(rimeRes);
    printPlanetSummary(rimeRes);

    if (rimeRes.outcome === 'VICTORY') {
      applyTallyToSave(campaignSave, rimeRes.tally);
      spendEssenceRealistically(campaignSave);
    } else {
      if (!campaignSave.conqueredPlanets.includes('rimeholt')) {
        campaignSave.conqueredPlanets.push('rimeholt');
      }
      campaignSave.archiveRanks = {
        seed_reserve: 2,
        deep_roots: 1,
        quickening: 1,
        wider_will: 1,
        hardened_broods: 1,
      };
    }
  } else if (filterPlanet === 'vitrine') {
    campaignSave.conqueredPlanets = ['oriel', 'rimeholt'];
    campaignSave.archiveRanks = {
      seed_reserve: 2,
      deep_roots: 1,
      quickening: 1,
      wider_will: 1,
      hardened_broods: 1,
    };
  }

  // 3. Vitrine — post-Rimeholt bonuses + realistic Archive upgrades
  if (!filterPlanet || filterPlanet === 'vitrine') {
    const vitrineBonuses = getBonusesFromSave(campaignSave);
    const label = `Post-Rimeholt (Verdant Gut + Frostmarrow, upgrades: ${formatRanks(campaignSave.archiveRanks)})`;
    const vitrineRes = runPlanetSimulation('vitrine', seed + 2, vitrineBonuses, label);
    results.push(vitrineRes);
    printPlanetSummary(vitrineRes);
  }

  // Compact summary footer
  console.log(`\n============================================================`);
  console.log(`  SUMMARY`);
  console.log(`============================================================`);
  let allWon = true;
  for (const r of results) {
    if (r.outcome !== 'VICTORY') allWon = false;
    console.log(
      `  ${r.planetId.padEnd(9)} | ${r.outcome.padEnd(7)} | ${formatTime(r.tally.timeSec)} / ${formatTime(r.tally.parSec)} | Peak ${String(r.tally.peakSwarm).padStart(6)} | Preserved ${(r.tally.biomassPreservedRatio * 100).toFixed(1).padStart(5)}% | ${r.tally.starsEarned}★ | ${r.tally.adaptationsEvolved} adapt`,
    );
  }

  if (!allWon) {
    console.error(`\nBALANCE CHECK FAILED: one or more planets did not achieve victory within ${MAX_SIM_MINUTES} sim-minutes.`);
    process.exit(1);
  }
  console.log(`\nBALANCE CHECK PASSED: all simulated Act I planets conquered.`);
}

main();
