import { performance } from 'node:perf_hooks';
import { SimWorld } from '../src/sim/world';

interface BenchResult {
  label: string;
  hiveCount: number;
  defCount: number;
  ticks: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  flowHits: number;
  flowMisses: number;
  stateHash: string;
  totalLost: number;
  defendersConsumed: number;
}

function runScenario(
  label: string,
  seed: number,
  hiveCount: number,
  defCount: number,
  warmupTicks: number,
  measuredTicks: number,
): BenchResult {
  const world = new SimWorld(seed);
  world.initStressScene(seed, hiveCount, defCount);

  for (let i = 0; i < warmupTicks; i++) {
    world.step();
  }

  const samples = new Float64Array(measuredTicks);
  let sum = 0;
  let maxMs = 0;

  for (let i = 0; i < measuredTicks; i++) {
    const t0 = performance.now();
    world.step();
    const dt = performance.now() - t0;
    samples[i] = dt;
    sum += dt;
    if (dt > maxMs) maxMs = dt;
  }

  const sorted = Array.from(samples).sort((a, b) => a - b);
  const p95Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const avgMs = sum / measuredTicks;
  const p95Ms = sorted[p95Idx];
  const stateHash = '0x' + world.computeStateHash().toString(16).padStart(8, '0');

  return {
    label,
    hiveCount: world.hive.activeCount,
    defCount: world.defUnits.activeCount,
    ticks: measuredTicks,
    avgMs,
    p95Ms,
    maxMs,
    flowHits: world.flowCache.cacheHits,
    flowMisses: world.flowCache.cacheMisses,
    stateHash,
    totalLost: world.stats.totalLost,
    defendersConsumed: world.stats.defendersConsumed,
  };
}

function printResult(r: BenchResult): void {
  console.log(`\n=== ${r.label} ===`);
  console.log(`  Units:      ${r.hiveCount} hive + ${r.defCount} defenders (${r.ticks} ticks)`);
  console.log(`  Avg / tick: ${r.avgMs.toFixed(3)} ms`);
  console.log(`  P95 / tick: ${r.p95Ms.toFixed(3)} ms`);
  console.log(`  Max / tick: ${r.maxMs.toFixed(3)} ms`);
  console.log(`  Flow cache: ${r.flowHits} hits / ${r.flowMisses} misses`);
  console.log(`  Combat:     ${r.totalLost} hive lost / ${r.defendersConsumed} defenders consumed`);
  console.log(`  State hash: ${r.stateHash}`);
}

const PERF_GATE_MS = 8.0;

console.log('MAWFALL v0.1 Headless Simulation Benchmark');

const primary = runScenario(
  'Primary Gate (10,000 Hive + 400 Defenders, 30s sim)',
  1337,
  10_000,
  400,
  30,
  900,
);
printResult(primary);

const stretch = runScenario(
  'Stretch Load (25,000 Hive + 400 Defenders, 10s sim)',
  1337,
  25_000,
  400,
  20,
  300,
);
printResult(stretch);

if (primary.avgMs > PERF_GATE_MS) {
  console.error(
    `\nFAIL: Primary 10,000-unit average (${primary.avgMs.toFixed(3)} ms/tick) exceeded ${PERF_GATE_MS.toFixed(1)} ms/tick gate!`,
  );
  process.exit(1);
}

console.log(
  `\nPASS: Primary 10,000-unit average (${primary.avgMs.toFixed(3)} ms/tick) is within the ${PERF_GATE_MS.toFixed(1)} ms/tick gate.`,
);
