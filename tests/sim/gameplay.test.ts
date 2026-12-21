import { describe, expect, it } from 'vitest';
import { ADAPTATION_COSTS, ADAPTATION_THRESHOLDS } from '../../src/data/adaptations';
import { DEF_STRUCTURES } from '../../src/data/defenders';
import { getPlanet, PLANET_LIST } from '../../src/data/planets/index';
import { STRAINS } from '../../src/data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../../src/data/structures';
import {
  evolveAdaptation,
  getBloomBurnMult,
  getColdSlowFactor,
  getEnergyReflectFraction,
  hasScatterSidestep,
  recordColdInsight,
  recordDeathInsight,
} from '../../src/sim/adaptation';
import { stepAlarm } from '../../src/sim/alarm';
import {
  burnBloomAt,
  paintBloomDisc,
  recomputeStructureFields,
  scorchArea,
  stepBloom,
} from '../../src/sim/bloom';
import {
  applyDamageToDefStruct,
  applyDamageToDefUnit,
  applyDamageToHive,
  computeHitDamage,
  stepCombat,
  updateCombatAuras,
} from '../../src/sim/combat';
import {
  BLOOM_THRESHOLD,
  DamageType,
  DefStructId,
  DefUnitId,
  HiveStructId,
  HiveUnitState,
  MAP_W,
  ProjectileKind,
  StrainId,
  TerrainId,
  TICK_RATE,
  TILE_SIZE,
} from '../../src/sim/constants';
import {
  awardKillBiomass,
  awardReclamation,
  birthCantor,
  canPlaceStructure,
  placeStructure,
  recomputeWill,
  setPitStrain,
  stepEconomy,
  upgradeStructure,
} from '../../src/sim/economy';
import {
  canEvolveAdaptation,
  canUpgradeStructureType,
  computeTallyReport,
  cycleAutoRelease,
  debugAddBiomass,
  debugInstantLoss,
  debugInstantWin,
  debugSpawnUnits,
  findDefStructAt,
  findDefUnitAt,
  findHiveStructAt,
  getAdaptationCost,
  getAdaptationThreshold,
  getMusterCounts,
  isStructureTypeUpgraded,
  loadPlanet,
  recallAllWaves,
  releaseWave,
  selectLandingZone,
  setAutoRelease,
  setWaveTarget,
  stepGameplayTick,
  TUTORIAL_STEP_COUNT,
  TUTORIAL_STEPS,
  upgradeStructureType,
} from '../../src/sim/simulation';
import { TUTORIAL_EVOLVE_COST, TUTORIAL_INSIGHT_THRESHOLD } from '../../src/sim/tutorial';
import { createDefaultBonuses, SimWorld } from '../../src/sim/world';

function createCleanPlayWorld(seed = 1001): SimWorld {
  const w = new SimWorld(seed);
  w.phase = 'play';
  w.terrain.fill(TerrainId.Meadow);
  w.terrainCost.fill(10);
  w.costGrid.fill(10);
  w.flora.fill(30);
  w.floraMax.fill(30);
  w.initialPlanetFlora = 30 * w.flora.length;
  w.biomass = 1000;
  w.bonuses = {
    ...createDefaultBonuses(),
    unlockedStrains: [
      StrainId.Skitterling,
      StrainId.Scythejaw,
      StrainId.Retcher,
      StrainId.Bulwark,
      StrainId.Murmur,
      StrainId.Delver,
      StrainId.Cantor,
    ],
  };
  const brood = HIVE_STRUCTURES[HiveStructId.Broodheart];
  w.hiveStructs.spawn(
    HiveStructId.Broodheart,
    20,
    80,
    (20 + 2) * TILE_SIZE,
    (80 + 2) * TILE_SIZE,
    brood.hp,
    brood.armor,
    brood.footprint,
  );
  paintBloomDisc(w, 22, 82, 12);
  recomputeWill(w);
  recomputeStructureFields(w);
  w.bloomDirty = false;
  w.flowDirty = false;
  w.stepHook = stepGameplayTick;
  return w;
}

function tileIdx(tx: number, ty: number): number {
  return ty * MAP_W + tx;
}

describe('Combat math, armor shred, Rend, Shellwall, Shield Mast, Frenzy', () => {
  it('computes canonical damage formula max(hit - armor, hit * 0.15) * (1 - resistance)', () => {
    // Normal armor subtraction
    expect(computeHitDamage(10, 3, 0)).toBeCloseTo(7, 6);
    // 15% floor when armor exceeds 85% of hit
    expect(computeHitDamage(10, 12, 0)).toBeCloseTo(1.5, 6);
    expect(computeHitDamage(1.5, 8, 0)).toBeCloseTo(0.225, 6);
    // Resistance scaling
    expect(computeHitDamage(40, 0, 0.45)).toBeCloseTo(22, 6);
    expect(computeHitDamage(20, 5, 0.2)).toBeCloseTo(12, 6);
    // Negative armor (from Corrode) amplifies incoming hit
    expect(computeHitDamage(5, -6, 0)).toBeCloseTo(11, 6);
    // Full resistance clamps at 0
    expect(computeHitDamage(100, 0, 1.0)).toBe(0);
  });

  it('applies Retcher Corrode armor shred down to -6 and decays after 6s', () => {
    const w = createCleanPlayWorld();
    const sid = w.defStructs.spawn(
      DefStructId.Redoubt,
      100,
      80,
      101 * TILE_SIZE,
      81 * TILE_SIZE,
      5000,
      5,
      2,
    );

    // Hit 1: armor 5 -> 5 - 5 = 0 -> floor 5 * 0.15 = 0.75, armorMod becomes -1
    const d1 = applyDamageToDefStruct(w, sid, 5, false, true, false);
    expect(d1).toBeCloseTo(0.75, 5);
    expect(w.defStructs.armorMod[sid]).toBe(-1);

    // Apply 10 more corrosive hits; armorMod must clamp at -6
    for (let i = 0; i < 10; i++) {
      applyDamageToDefStruct(w, sid, 5, false, true, false);
    }
    expect(w.defStructs.armorMod[sid]).toBe(-6);

    // Effective armor is 5 + (-6) = -1, so a 5-dmg hit now deals 6 damage!
    const dShredded = applyDamageToDefStruct(w, sid, 5, false, false, false);
    expect(dShredded).toBeCloseTo(6, 5);

    // Advance 6.1s of combat ticks -> armorModTimer expires and armorMod resets to 0
    for (let t = 0; t < Math.ceil(6.1 * TICK_RATE); t++) {
      stepCombat(w);
    }
    expect(w.defStructs.armorMod[sid]).toBe(0);
  });

  it('applies Scythejaw Rend 2.5x damage against structures', () => {
    const w = createCleanPlayWorld();
    const sid = w.defStructs.spawn(
      DefStructId.Rampart,
      100,
      80,
      100.5 * TILE_SIZE,
      80.5 * TILE_SIZE,
      800,
      10,
      1,
    );
    // Base Scythejaw hit = 6. With Rend 2.5x -> hit = 15. vs armor 10 -> 15 - 10 = 5.
    const dmg = applyDamageToDefStruct(w, sid, STRAINS[StrainId.Scythejaw].damage, true, false, false);
    expect(dmg).toBeCloseTo(5, 5);

    // Without Rend: hit = 6 vs armor 10 -> floor 6 * 0.15 = 0.9
    const dmgNoRend = applyDamageToDefStruct(w, sid, STRAINS[StrainId.Scythejaw].damage, false, false, false);
    expect(dmgNoRend).toBeCloseTo(0.9, 5);
  });

  it('applies Bulwark Shellwall -40% to ranged/splash within 60px only', () => {
    const w = createCleanPlayWorld();
    const bulwark = w.hive.spawn(StrainId.Bulwark, 500, 500, 600);
    const nearAlly = w.hive.spawn(StrainId.Skitterling, 540, 500, 100); // 40px away
    const farAlly = w.hive.spawn(StrainId.Skitterling, 600, 500, 100); // 100px away
    expect(bulwark).toBeGreaterThanOrEqual(0);

    // Ranged hit on near ally: 10 * (1 - 0.4) = 6
    const nearRanged = applyDamageToHive(w, nearAlly, 10, DamageType.Kinetic, true);
    expect(nearRanged).toBeCloseTo(6, 5);

    // Melee hit on near ally: no Shellwall reduction -> 10
    const nearMelee = applyDamageToHive(w, nearAlly, 10, DamageType.Kinetic, false);
    expect(nearMelee).toBeCloseTo(10, 5);

    // Ranged hit on far ally (> 60px): full 10
    const farRanged = applyDamageToHive(w, farAlly, 10, DamageType.Kinetic, true);
    expect(farRanged).toBeCloseTo(10, 5);
  });

  it('applies Shield Mast -75% reduction on nearby defender structures within 140px and does not self-shield', () => {
    const w = createCleanPlayWorld();
    const mast = w.defStructs.spawn(DefStructId.ShieldMast, 100, 80, 1616, 1296, 800, 4, 2);
    const covered = w.defStructs.spawn(DefStructId.Stronghold, 105, 80, 1712, 1312, 3000, 0, 4); // ~97px away
    const uncovered = w.defStructs.spawn(DefStructId.Stronghold, 130, 80, 2112, 1312, 3000, 0, 4); // ~496px away

    updateCombatAuras(w);
    expect(w.defStructs.shielded[mast]).toBe(0);
    expect(w.defStructs.shielded[covered]).toBe(1);
    expect(w.defStructs.shielded[uncovered]).toBe(0);

    const dmgCovered = applyDamageToDefStruct(w, covered, 100, false, false, false);
    const dmgUncovered = applyDamageToDefStruct(w, uncovered, 100, false, false, false);
    expect(dmgCovered).toBeCloseTo(25, 5);
    expect(dmgUncovered).toBeCloseTo(100, 5);
  });

  it('triggers Skitterling Frenzy (+50% speed & attack rate for 3s) on nearby kill within 40px', () => {
    const w = createCleanPlayWorld();
    const nearSkit = w.hive.spawn(StrainId.Skitterling, 500, 500, 8);
    const farSkit = w.hive.spawn(StrainId.Skitterling, 600, 500, 8);
    const militia = w.defUnits.spawn(DefUnitId.Militia, 520, 500, 5);

    applyDamageToDefUnit(w, militia, 20, false, false);
    expect(w.defUnits.alive[militia]).toBe(0);
    expect(w.hive.frenzyTimer[nearSkit]).toBeCloseTo(3, 5);
    expect(w.hive.frenzyTimer[farSkit]).toBe(0);
  });
});

describe('Bloom spread, terrain multipliers, cold/glass rules, Ash-Hide burn slow, Scorch', () => {
  it('spreads faster on Field than Meadow, slower on Snow/Ice (0.75x) and Glass (0.5x), never on Water', () => {
    function measureGrowth(terrainType: number, cold: boolean, glass: boolean): number {
      const w = createCleanPlayWorld(7777);
      w.coldPlanet = cold;
      w.glassPlanet = glass;
      w.terrain.fill(terrainType);
      w.bloom.fill(0);
      // Seed only center 4x4 of Broodheart at (20..23, 80..83)
      for (let ty = 80; ty < 84; ty++) {
        for (let tx = 20; tx < 24; tx++) {
          w.bloom[tileIdx(tx, ty)] = 255;
        }
      }
      recomputeStructureFields(w);
      w.bloomDirty = false;
      for (let t = 0; t < 15 * 40; t++) {
        stepBloom(w);
      }
      let count = 0;
      for (let i = 0; i < w.bloom.length; i++) {
        if (w.bloom[i] >= BLOOM_THRESHOLD) count++;
      }
      return count - 16;
    }

    const fieldGrowth = measureGrowth(TerrainId.Field, false, false);
    const meadowGrowth = measureGrowth(TerrainId.Meadow, false, false);
    const snowGrowth = measureGrowth(TerrainId.Snow, true, false);
    const glassGrowth = measureGrowth(TerrainId.Glass, false, true);
    const waterGrowth = measureGrowth(TerrainId.Water, false, false);

    expect(waterGrowth).toBe(0);
    expect(fieldGrowth).toBeGreaterThan(meadowGrowth);
    expect(meadowGrowth).toBeGreaterThan(snowGrowth);
    expect(snowGrowth).toBeGreaterThan(glassGrowth);
    expect(glassGrowth).toBeGreaterThan(20);
  });

  it('recedes outside every source radius and blocks growth while ashTimer > 0', () => {
    const w = createCleanPlayWorld(4242);
    // Paint orphan Bloom far from Broodheart (outside r10)
    const ox = 150;
    const oy = 80;
    paintBloomDisc(w, ox, oy, 3);
    recomputeStructureFields(w);
    expect(w.bloomSourceDist[tileIdx(ox, oy)]).toBe(255);

    let before = 0;
    for (let ty = oy - 4; ty <= oy + 4; ty++) {
      for (let tx = ox - 4; tx <= ox + 4; tx++) {
        if (w.bloom[tileIdx(tx, ty)] >= BLOOM_THRESHOLD) before++;
      }
    }
    expect(before).toBeGreaterThan(15);

    for (let t = 0; t < 15 * 80; t++) {
      stepBloom(w);
    }

    let after = 0;
    for (let ty = oy - 4; ty <= oy + 4; ty++) {
      for (let tx = ox - 4; tx <= ox + 4; tx++) {
        if (w.bloom[tileIdx(tx, ty)] >= BLOOM_THRESHOLD) after++;
      }
    }
    expect(after).toBeLessThan(before);

    // Scorch right next to Broodheart -> clears Bloom, sets 90s ashTimer, logs lost flora, prevents regrowth
    const sx = 25 * TILE_SIZE;
    const sy = 82 * TILE_SIZE;
    scorchArea(w, sx, sy, 48);
    expect(w.scorchedFloraLost).toBeGreaterThan(0);
    expect(w.bloom[tileIdx(25, 82)]).toBe(0);
    expect(w.ashTimer[tileIdx(25, 82)]).toBeCloseTo(90, 3);
    expect(w.flora[tileIdx(25, 82)]).toBe(0);

    // Step 10 seconds -> ashTimer drops to ~80 and Bloom still cannot regrow there
    for (let t = 0; t < 10 * TICK_RATE; t++) {
      stepBloom(w);
    }
    expect(w.ashTimer[tileIdx(25, 82)]).toBeCloseTo(80, 1);
    expect(w.bloom[tileIdx(25, 82)]).toBe(0);
  });

  it('slows Bloom burning by 50% with Ash-Hide Rank II+', () => {
    const w = createCleanPlayWorld();
    const wx = 22.5 * TILE_SIZE;
    const wy = 82.5 * TILE_SIZE;
    const idx = tileIdx(22, 82);

    w.bloom[idx] = 255;
    expect(getBloomBurnMult(w)).toBe(1.0);
    burnBloomAt(w, wx, wy, 20, 60);
    const burnedNoAdapt = 255 - w.bloom[idx];
    expect(burnedNoAdapt).toBe(60);

    w.bloom[idx] = 255;
    w.adaptationRank[DamageType.Thermal] = 2;
    expect(getBloomBurnMult(w)).toBe(0.5);
    burnBloomAt(w, wx, wy, 20, 60);
    const burnedAshHide2 = 255 - w.bloom[idx];
    expect(burnedAshHide2).toBe(30);
  });
});

describe('Economy: Gut Pool stacking, silicon flora, Will cap, placement & upgrades', () => {
  it('stacks Gut Pools at 1, 2, 3, caps at 3, and applies Deep Gut +100%', () => {
    const w = createCleanPlayWorld();
    // Isolate a single Bloom tile with flora at (25, 82)
    w.bloom.fill(0);
    w.flora.fill(0);
    paintBloomDisc(w, 22, 82, 10);
    const testIdx = tileIdx(22, 82);
    w.flora.fill(0);
    w.flora[testIdx] = 50;
    w.floraMax[testIdx] = 50;
    w.biomass = 5000;

    // 0 Gut Pools -> mult 1.0
    recomputeStructureFields(w);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(1.0, 5);

    // 1 regular Gut Pool within r7 -> mult 1.5
    const g1 = placeStructure(w, HiveStructId.GutPool, 18, 80);
    expect(g1).toBeGreaterThanOrEqual(0);
    expect(w.gutStacks[testIdx]).toBe(1);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(1.5, 5);

    // 2 regular Gut Pools -> mult 2.0
    const g2 = placeStructure(w, HiveStructId.GutPool, 24, 80);
    expect(g2).toBeGreaterThanOrEqual(0);
    expect(w.gutStacks[testIdx]).toBe(2);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(2.0, 5);

    // 3 regular Gut Pools -> mult 2.5
    const g3 = placeStructure(w, HiveStructId.GutPool, 20, 77);
    expect(g3).toBeGreaterThanOrEqual(0);
    expect(w.gutStacks[testIdx]).toBe(3);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(2.5, 5);

    // 4th regular Gut Pool within r7 -> capped at 3 stacks -> stays 2.5!
    const g4 = placeStructure(w, HiveStructId.GutPool, 20, 85);
    expect(g4).toBeGreaterThanOrEqual(0);
    expect(w.gutStacks[testIdx]).toBe(3);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(2.5, 5);

    // Global Deep Guts upgrade via upgradeStructure(w, g4) upgrades ALL Gut Pools (+100% each)!
    // Top 3 stacks are now 3 × +100% = +300% -> 4.0× multiplier!
    expect(upgradeStructure(w, g4)).toBe(true);
    expect(isStructureTypeUpgraded(w, HiveStructId.GutPool)).toBe(true);
    expect(w.hiveStructs.upgraded[g1]).toBe(1);
    expect(w.hiveStructs.upgraded[g2]).toBe(1);
    expect(w.hiveStructs.upgraded[g3]).toBe(1);
    expect(w.hiveStructs.upgraded[g4]).toBe(1);
    expect(w.gutStacks[testIdx]).toBe(3);
    expect(w.gutBonusMult[testIdx]).toBeCloseTo(4.0, 5);

    // Verify actual absorbed biomass per second on that tile matches baseAbsorptionPerSec * 4.0
    const floraBefore = w.flora[testIdx];
    for (let t = 0; t < TICK_RATE; t++) {
      stepEconomy(w);
    }
    expect(floraBefore - w.flora[testIdx]).toBeCloseTo(ECONOMY_CONFIG.baseAbsorptionPerSec * 4.0, 4);
  });

  it('applies global hive-wide evolutions to all existing AND future Birthing Pits, Choir Spires, and Gut Pools', () => {
    const w = createCleanPlayWorld();
    paintBloomDisc(w, 22, 82, 16);
    paintBloomDisc(w, 60, 82, 6);
    w.biomass = 100;

    // Non-upgradeable types cannot be upgraded
    expect(canUpgradeStructureType(w, HiveStructId.Broodheart)).toBe(false);
    expect(upgradeStructureType(w, HiveStructId.Broodheart)).toBe(false);
    expect(canUpgradeStructureType(w, HiveStructId.Breach)).toBe(false);
    expect(upgradeStructureType(w, HiveStructId.Breach)).toBe(false);

    // Insufficient biomass blocks global upgrade
    expect(canUpgradeStructureType(w, HiveStructId.BirthingPit)).toBe(false);
    expect(upgradeStructureType(w, HiveStructId.BirthingPit)).toBe(false);

    w.biomass = 4000;

    // --- 1. Dilated Pits (450 B): upgrades all existing Pits AND future Pits spawn 1.5x batches ---
    const pit1 = placeStructure(w, HiveStructId.BirthingPit, 14, 78, StrainId.Scythejaw);
    const pit2 = placeStructure(w, HiveStructId.BirthingPit, 14, 82, StrainId.Scythejaw);
    expect(pit1).toBeGreaterThanOrEqual(0);
    expect(pit2).toBeGreaterThanOrEqual(0);
    expect(w.hiveStructs.upgraded[pit1]).toBe(0);
    expect(w.hiveStructs.upgraded[pit2]).toBe(0);

    expect(canUpgradeStructureType(w, HiveStructId.BirthingPit)).toBe(true);
    const bioBeforePits = w.biomass;
    expect(upgradeStructureType(w, HiveStructId.BirthingPit)).toBe(true);
    expect(w.biomass).toBe(bioBeforePits - 450);
    expect(isStructureTypeUpgraded(w, HiveStructId.BirthingPit)).toBe(true);
    expect(canUpgradeStructureType(w, HiveStructId.BirthingPit)).toBe(false);
    expect(upgradeStructureType(w, HiveStructId.BirthingPit)).toBe(false); // once per planet
    expect(w.hiveStructs.upgraded[pit1]).toBe(1);
    expect(w.hiveStructs.upgraded[pit2]).toBe(1);
    expect(w.hiveStructs.pulseTimer[pit1]).toBeCloseTo(0.8, 4);
    expect(w.hiveStructs.pulseTimer[pit2]).toBeCloseTo(0.8, 4);
    expect(w.feed.some((m) => m.category === 'alert' && m.text.includes('DILATED PITS EVOLVED'))).toBe(
      true,
    );

    // Remove existing pits so we isolate the newly placed post-upgrade Pit's exact batch spawn count
    w.hiveStructs.kill(pit1);
    w.hiveStructs.kill(pit2);

    const futurePit = placeStructure(w, HiveStructId.BirthingPit, 14, 86, StrainId.Scythejaw);
    expect(futurePit).toBeGreaterThanOrEqual(0);
    expect(w.hiveStructs.upgraded[futurePit]).toBe(1);

    const unitsBefore = w.hive.activeCount;
    for (let t = 0; t < Math.ceil(4.1 * TICK_RATE); t++) {
      stepEconomy(w);
    }
    // Scythejaw base batch 4 × 1.5 = 6 units from the post-upgrade Birthing Pit!
    expect(w.hive.activeCount - unitsBefore).toBe(6);

    // --- 2. Resonant Spires (600 B): upgrades all existing Spires AND future Spires get Hush r18 & Bloom r10 ---
    const spire1 = placeStructure(w, HiveStructId.ChoirSpire, 26, 76);
    const spire2 = placeStructure(w, HiveStructId.ChoirSpire, 26, 88);
    expect(spire1).toBeGreaterThanOrEqual(0);
    expect(spire2).toBeGreaterThanOrEqual(0);
    expect(w.hiveStructs.upgraded[spire1]).toBe(0);
    expect(w.hiveStructs.upgraded[spire2]).toBe(0);
    // Before Resonant Spires, r12 Hush does NOT reach 16 tiles away
    expect(w.hushMask[tileIdx(26 + 16, 76)]).toBe(0);
    expect(w.hushMask[tileIdx(26 + 16, 88)]).toBe(0);

    const bioBeforeSpires = w.biomass;
    expect(upgradeStructureType(w, HiveStructId.ChoirSpire)).toBe(true);
    expect(w.biomass).toBe(bioBeforeSpires - 600);
    expect(isStructureTypeUpgraded(w, HiveStructId.ChoirSpire)).toBe(true);
    expect(w.hiveStructs.upgraded[spire1]).toBe(1);
    expect(w.hiveStructs.upgraded[spire2]).toBe(1);
    expect(w.hiveStructs.pulseTimer[spire1]).toBeCloseTo(0.8, 4);
    expect(w.hiveStructs.pulseTimer[spire2]).toBeCloseTo(0.8, 4);
    expect(w.hushMask[tileIdx(26 + 16, 76)]).toBe(1);
    expect(w.hushMask[tileIdx(26 + 16, 88)]).toBe(1);
    expect(
      w.feed.some((m) => m.category === 'alert' && m.text.includes('RESONANT SPIRES EVOLVED')),
    ).toBe(true);

    // Choir Spire placed AFTER Resonant Spires automatically inherits upgraded === 1, Hush r18, Bloom r10
    const futureSpire = placeStructure(w, HiveStructId.ChoirSpire, 60, 82);
    expect(futureSpire).toBeGreaterThanOrEqual(0);
    expect(w.hiveStructs.upgraded[futureSpire]).toBe(1);
    expect(w.hushMask[tileIdx(60 + 17, 82)]).toBe(1);
    expect(w.bloomSourceDist[tileIdx(60 + 10, 82)]).toBeLessThan(255);

    // --- 3. Deep Guts (500 B): future Gut Pool automatically inherits upgraded === 1 (+100% absorption) ---
    const bioBeforeGuts = w.biomass;
    expect(upgradeStructureType(w, HiveStructId.GutPool)).toBe(true);
    expect(w.biomass).toBe(bioBeforeGuts - 500);
    expect(isStructureTypeUpgraded(w, HiveStructId.GutPool)).toBe(true);
    expect(w.feed.some((m) => m.category === 'alert' && m.text.includes('DEEP GUTS EVOLVED'))).toBe(
      true,
    );

    const futureGut = placeStructure(w, HiveStructId.GutPool, 58, 80);
    expect(futureGut).toBeGreaterThanOrEqual(0);
    expect(w.hiveStructs.upgraded[futureGut]).toBe(1);
    expect(w.gutBonusMult[tileIdx(59, 81)]).toBeCloseTo(2.0, 5);
  });

  it('penalizes Vitrine Chime-Coral to 25% without Glass Gut and restores 100% with Glass Gut', () => {
    const w = createCleanPlayWorld();
    w.glassPlanet = true;
    w.bonuses.hasGlassGut = false;
    w.flora.fill(0);
    const idx = tileIdx(22, 82);
    w.terrain[idx] = TerrainId.ChimeCoral;
    w.flora[idx] = 60;
    w.bloom[idx] = 255;

    for (let t = 0; t < TICK_RATE; t++) stepEconomy(w);
    const absorbedNoGene = 60 - w.flora[idx];
    expect(absorbedNoGene).toBeCloseTo(ECONOMY_CONFIG.baseAbsorptionPerSec * 0.25, 4);

    w.bonuses.hasGlassGut = true;
    w.flora[idx] = 60;
    for (let t = 0; t < TICK_RATE; t++) stepEconomy(w);
    const absorbedWithGene = 60 - w.flora[idx];
    expect(absorbedWithGene).toBeCloseTo(ECONOMY_CONFIG.baseAbsorptionPerSec * 1.0, 4);
    expect(absorbedWithGene / absorbedNoGene).toBeCloseTo(4.0, 1);
  });

  it('pauses Birthing Pits at Will cap and resumes when a Choir Spire adds +1000 Will', () => {
    const w = createCleanPlayWorld();
    w.biomass = 5000;
    expect(w.willCap).toBe(1500);

    const pit = placeStructure(w, HiveStructId.BirthingPit, 17, 80, StrainId.Skitterling);
    expect(pit).toBeGreaterThanOrEqual(0);

    // Fill Will right up to cap (1495 used, Skitterling batch needs 10 Will -> paused!)
    debugSpawnUnits(w, StrainId.Bulwark, 186); // 186 * 8 = 1488
    debugSpawnUnits(w, StrainId.Skitterling, 7); // +7 = 1495
    expect(w.willUsed).toBe(1495);

    const countBefore = w.hive.activeCount;
    for (let t = 0; t < 4 * TICK_RATE; t++) {
      stepEconomy(w);
    }
    // Pit must remain paused because 1495 + 10 > 1500
    expect(w.hive.activeCount).toBe(countBefore);

    // Place Choir Spire (+1000 Will -> 2500 cap) -> Pit immediately resumes spawning!
    const spire = placeStructure(w, HiveStructId.ChoirSpire, 25, 80);
    expect(spire).toBeGreaterThanOrEqual(0);
    expect(w.willCap).toBe(2500);

    stepEconomy(w);
    expect(w.hive.activeCount).toBe(countBefore + STRAINS[StrainId.Skitterling].batch);
  });

  it('validates placement clearance, upgrades Dilated Pit & Resonant Spire, and awards Bloom kill/reclaim bonuses', () => {
    const w = createCleanPlayWorld();
    w.biomass = 2000;

    // Place a Defender Redoubt at (25, 80) footprint 2 (tiles 25..26, 80..81)
    w.defStructs.spawn(DefStructId.Redoubt, 25, 80, 26 * TILE_SIZE, 81 * TILE_SIZE, 400, 5, 2);
    // Adjacent (tile 27, 80) has 0-tile clearance -> forbidden
    expect(canPlaceStructure(w, HiveStructId.ChoirSpire, 27, 80)).toBe(false);
    // 1-tile clearance (tile 28, 80) -> allowed
    expect(canPlaceStructure(w, HiveStructId.ChoirSpire, 28, 80)).toBe(true);

    const spire = placeStructure(w, HiveStructId.ChoirSpire, 28, 80);
    expect(spire).toBeGreaterThanOrEqual(0);
    expect(upgradeStructure(w, spire)).toBe(true);
    // Resonant Spire extends Hush to r18 (tile 28 + 16 = 44 should be hushed)
    expect(w.hushMask[tileIdx(44, 80)]).toBe(1);

    // Pit strain switching resets spawnTimer and Dilated Pit spawns 1.5x batch
    const pit = placeStructure(w, HiveStructId.BirthingPit, 17, 80, StrainId.Skitterling);
    w.hiveStructs.spawnTimer[pit] = 2.0;
    expect(setPitStrain(w, pit, StrainId.Scythejaw)).toBe(true);
    expect(w.hiveStructs.spawnTimer[pit]).toBe(0);
    expect(upgradeStructure(w, pit)).toBe(true); // Dilated Pit: Scythejaw batch 4 -> 6
    const beforeUnits = w.hive.activeCount;
    for (let t = 0; t < Math.ceil(4.1 * TICK_RATE); t++) stepEconomy(w);
    expect(w.hive.activeCount - beforeUnits).toBe(6);

    // Kill biomass & Reclamation: 1.0x on Bloom vs 0.5x off Bloom; Reclamation only on Bloom
    const onX = 22.5 * TILE_SIZE;
    const onY = 82.5 * TILE_SIZE;
    const offX = 180.5 * TILE_SIZE;
    const offY = 80.5 * TILE_SIZE;
    expect(awardKillBiomass(w, onX, onY, 100)).toBeCloseTo(100, 5);
    expect(awardKillBiomass(w, offX, offY, 100)).toBeCloseTo(50, 5);
    expect(awardReclamation(w, onX, onY, 50)).toBeCloseTo(15, 5);
    expect(awardReclamation(w, offX, offY, 50)).toBe(0);
  });
});

describe('Alarm, Hush jamming, thresholds 25/50/75/100, Dropships, Scorch Silos', () => {
  it('gains +0.35%/s per un-jammed Uplink after first contact, jams via Hush, decays at -0.15%/s, and adds +2% on struct death', () => {
    const w = createCleanPlayWorld();
    const u1 = w.defStructs.spawn(DefStructId.Uplink, 30, 80, 31 * TILE_SIZE, 81 * TILE_SIZE, 600, 4, 2);
    const u2 = w.defStructs.spawn(DefStructId.Uplink, 100, 80, 101 * TILE_SIZE, 81 * TILE_SIZE, 600, 4, 2);
    w.hiveHash.rebuild(w.hive.activeList, w.hive.activeCount, w.hive.x, w.hive.y);

    // Broodheart is at (22, 82) -> 9 tiles = 144 px from u1 -> triggers first contact!
    stepAlarm(w);
    expect(w.firstContactTick).toBeGreaterThanOrEqual(0);
    expect(w.totalUplinks).toBe(2);
    expect(w.unJammedUplinks).toBe(2);

    // Step 10 seconds with 2 un-jammed Uplinks: +0.70%/s * 10 = +7.0%
    w.alarm = 10;
    for (let t = 0; t < 10 * TICK_RATE; t++) stepAlarm(w);
    expect(w.alarm).toBeCloseTo(17.0, 2);

    // Place Choir Spires covering BOTH Uplinks -> emits UPLINK JAMMED + decays -0.15%/s
    paintBloomDisc(w, 34, 80, 3);
    paintBloomDisc(w, 104, 80, 3);
    expect(placeStructure(w, HiveStructId.ChoirSpire, 34, 80)).toBeGreaterThanOrEqual(0);
    expect(placeStructure(w, HiveStructId.ChoirSpire, 104, 80)).toBeGreaterThanOrEqual(0);

    stepAlarm(w);
    expect(w.defStructs.jammed[u1]).toBe(1);
    expect(w.defStructs.jammed[u2]).toBe(1);
    expect(w.unJammedUplinks).toBe(0);
    expect(w.feed.some((m) => m.category === 'alert' && m.text.includes('UPLINK JAMMED'))).toBe(true);
    expect(w.feed.some((m) => m.category === 'comms' && m.jammed === true)).toBe(true);

    const alarmAtJam = w.alarm;
    for (let t = 0; t < 10 * TICK_RATE; t++) stepAlarm(w);
    expect(w.alarm).toBeCloseTo(alarmAtJam - 1.5, 2);

    // Destroying a defender structure adds +2% Alarm
    const beforeDestroy = w.alarm;
    const targetTurret = w.defStructs.spawn(DefStructId.Redoubt, 120, 80, 121 * TILE_SIZE, 81 * TILE_SIZE, 10, 0, 2);
    applyDamageToDefStruct(w, targetTurret, 50, false, false, false);
    expect(w.alarm).toBeCloseTo(beforeDestroy + 2, 2);
  });

  it('triggers thresholds 25/50/75/100 including Dropships and Scorch Missile ash creation', () => {
    const w = createCleanPlayWorld();
    // Add Stronghold, Uplink, LandingPad, and ScorchSilo
    w.defStructs.spawn(DefStructId.Stronghold, 120, 80, 122 * TILE_SIZE, 82 * TILE_SIZE, 3000, 8, 4);
    w.defStructs.spawn(DefStructId.Uplink, 110, 60, 111 * TILE_SIZE, 61 * TILE_SIZE, 600, 4, 2);
    const pad = w.defStructs.spawn(DefStructId.LandingPad, 115, 90, 116.5 * TILE_SIZE, 91.5 * TILE_SIZE, 500, 4, 3);
    w.landingPadTimers[pad] = 0.05;
    const silo = w.defStructs.spawn(DefStructId.ScorchSilo, 60, 80, 61.5 * TILE_SIZE, 81.5 * TILE_SIZE, 900, 6, 3);
    w.defStructs.siloTimer[silo] = 0;

    w.firstContactTick = 0;
    w.alarm = 52;
    stepAlarm(w);
    stepAlarm(w);
    expect(w.sortieTriggered[0]).toBe(true);
    expect(w.sortieTriggered[1]).toBe(true);
    expect(w.dropships.activeCount).toBe(1);

    // 75% arms Silos and updates siloCountdownSec
    w.alarm = 76;
    stepAlarm(w);
    expect(w.sortieTriggered[2]).toBe(true);
    expect(w.siloCountdownSec).toBeGreaterThan(0);

    // 100% launches Scorch Missile which detonates into 90s ash crater destroying flora
    w.alarm = 100;
    w.hiveHash.rebuild(w.hive.activeList, w.hive.activeCount, w.hive.x, w.hive.y);
    stepAlarm(w);
    expect(w.projectiles.activeCount).toBe(1);
    expect(w.projectiles.kind[w.projectiles.activeList[0]]).toBe(ProjectileKind.ScorchMissile);
    expect(w.defStructs.siloTimer[silo]).toBeCloseTo(25, 2);

    // Step combat for 2.1s -> Scorch Missile detonates and ashes Bloom
    for (let t = 0; t < Math.ceil(2.1 * TICK_RATE); t++) {
      stepCombat(w);
    }
    expect(w.scorchedFloraLost).toBeGreaterThan(0);
    expect(w.hasActiveAsh).toBe(true);
  });
});

describe('Adaptations: death-learning, cold insight, evolution, Scatter Reflex, Mirror Scales', () => {
  it('accumulates combat & cold insight, notifies once per threshold, and evolves at 100/300/800 B', () => {
    const w = createCleanPlayWorld();
    w.coldPlanet = true;
    w.biomass = 2000;

    // Combat death insight
    recordDeathInsight(w, DamageType.Kinetic, 149);
    expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(false);
    const feedBefore = w.feed.length;
    recordDeathInsight(w, DamageType.Kinetic, 1);
    expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    expect(w.feed.length).toBe(feedBefore + 1);
    // Repeated insight before evolving must NOT spam duplicate notifications
    recordDeathInsight(w, DamageType.Kinetic, 10);
    expect(w.feed.length).toBe(feedBefore + 1);

    // Evolve Rank I (100 B)
    const bio0 = w.biomass;
    expect(evolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    expect(w.adaptationRank[DamageType.Kinetic]).toBe(1);
    expect(w.biomass).toBe(bio0 - ADAPTATION_COSTS[0]);

    // Rank II (600 insight, 300 B) and Rank III (2000 insight, 800 B)
    recordDeathInsight(w, DamageType.Kinetic, ADAPTATION_THRESHOLDS[1]);
    expect(evolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    expect(w.adaptationRank[DamageType.Kinetic]).toBe(2);
    expect(w.biomass).toBe(bio0 - ADAPTATION_COSTS[0] - ADAPTATION_COSTS[1]);

    recordDeathInsight(w, DamageType.Kinetic, ADAPTATION_THRESHOLDS[2]);
    expect(evolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    expect(w.adaptationRank[DamageType.Kinetic]).toBe(3);
    expect(w.biomass).toBe(bio0 - ADAPTATION_COSTS[0] - ADAPTATION_COSTS[1] - ADAPTATION_COSTS[2]);
    expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(false);

    // Cold insight: 10 unit-seconds -> 1 Cold insight
    recordColdInsight(w, 25);
    expect(w.insight[DamageType.Cold]).toBe(2);
    recordColdInsight(w, 5);
    expect(w.insight[DamageType.Cold]).toBe(3);

    // Cold slow factor with Frostmarrow & Rime Blood
    expect(getColdSlowFactor(w)).toBeCloseTo(0.65, 4);
    w.bonuses.hasFrostmarrow = true;
    expect(getColdSlowFactor(w)).toBeCloseTo(0.825, 4);
    w.adaptationRank[DamageType.Cold] = 3;
    expect(getColdSlowFactor(w)).toBeCloseTo(1.0, 4);
  });

  it('sidesteps telegraphed Mortar shells with Scatter Reflex Rank II+', () => {
    function runMortarTest(scatterRank: number): number {
      const w = createCleanPlayWorld(555);
      w.adaptationRank[DamageType.Explosive] = scatterRank;
      // Spawn 30 Skitterlings clustered tightly at (1000, 1000)
      for (let i = 0; i < 30; i++) {
        const ang = (i / 30) * Math.PI * 2;
        const r = (i % 3) * 5;
        const id = w.hive.spawn(StrainId.Skitterling, 1000 + Math.cos(ang) * r, 1000 + Math.sin(ang) * r, 8);
        w.hive.state[id] = HiveUnitState.Muster;
      }
      w.musterX = 1000;
      w.musterY = 1000;
      w.projectiles.spawn(
        ProjectileKind.MortarShell,
        700,
        1000,
        1000,
        1000,
        1.2,
        40,
        30,
        DamageType.Explosive,
        -1,
      );
      for (let t = 0; t < Math.ceil(1.3 * TICK_RATE); t++) {
        stepGameplayTick(w);
      }
      return w.hive.activeCount;
    }

    const survivorsRank0 = runMortarTest(0);
    const survivorsRank2 = runMortarTest(2);
    expect(hasScatterSidestep({ adaptationRank: new Uint8Array([0, 0, 2, 0, 0]) } as SimWorld)).toBe(true);
    expect(survivorsRank2).toBeGreaterThan(survivorsRank0 + 10);
  });

  it('reflects 10% of Glasslance beams back onto the firing Glasslance at Mirror Scales Rank III', () => {
    const w = createCleanPlayWorld(321);
    w.adaptationRank[DamageType.Energy] = 3;
    expect(getEnergyReflectFraction(w)).toBeCloseTo(0.1, 5);

    const lance = w.defStructs.spawn(DefStructId.Glasslance, 80, 80, 81 * TILE_SIZE, 81 * TILE_SIZE, 700, 6, 2);
    const lx = w.defStructs.x[lance];
    const ly = w.defStructs.y[lance];

    // Place a line of 12 Bulwarks directly east of the Glasslance within 320px
    for (let i = 0; i < 12; i++) {
      w.hive.spawn(StrainId.Bulwark, lx + 40 + i * 20, ly, 600);
    }
    w.hiveHash.rebuild(w.hive.activeList, w.hive.activeCount, w.hive.x, w.hive.y);

    stepCombat(w);
    const lanceDmg = DEF_STRUCTURES[DefStructId.Glasslance].damage;
    const rawReflect = 12 * lanceDmg * 0.1;
    const expectedNet = Math.max(rawReflect - 6, rawReflect * 0.15);
    expect(w.defStructs.hp[lance]).toBeLessThan(700);
    expect(w.defStructs.hp[lance]).toBeCloseTo(700 - expectedNet, 1);
  });
});

describe('Special strains: Delver eruption + Breach, Murmur Dive x3, Flak air-only, Cantor Dirge + mobile Hush', () => {
  it('burrows Delver untargetable to wave target, erupts for 200 dmg in 40px, and spawns a free Breach', () => {
    const w = createCleanPlayWorld(888);
    // Build a Rampart barrier between Delver and target Stronghold
    for (let ty = 70; ty <= 90; ty++) {
      w.defStructs.spawn(DefStructId.Rampart, 40, ty, 40.5 * TILE_SIZE, (ty + 0.5) * TILE_SIZE, 800, 10, 1);
    }
    const targetSh = w.defStructs.spawn(DefStructId.Stronghold, 46, 80, 48 * TILE_SIZE, 82 * TILE_SIZE, 3000, 8, 4);
    const guardMilitia = w.defUnits.spawn(DefUnitId.Militia, 47 * TILE_SIZE, 82 * TILE_SIZE, 20);

    recomputeStructureFields(w);
    w.bloomDirty = false;
    w.flowDirty = true;

    const delverId = w.hive.spawn(StrainId.Delver, 35 * TILE_SIZE, 82 * TILE_SIZE, 160);
    w.hive.state[delverId] = HiveUnitState.Muster;
    setWaveTarget(w, w.defStructs.x[targetSh], w.defStructs.y[targetSh], targetSh);
    expect(releaseWave(w, StrainId.Delver)).toBe(1);
    expect(w.hive.state[delverId]).toBe(HiveUnitState.Burrowed);

    // While burrowed, Delver takes 0 damage
    expect(applyDamageToHive(w, delverId, 999, DamageType.Kinetic, true)).toBe(0);

    // Step until Delver tunnels past the Rampart and erupts at the Stronghold
    for (let t = 0; t < 6 * TICK_RATE; t++) {
      stepGameplayTick(w);
      if (w.hive.state[delverId] !== HiveUnitState.Burrowed) break;
    }

    expect(w.hive.state[delverId]).not.toBe(HiveUnitState.Burrowed);
    // Stronghold took >= 192 damage from 200-dmg eruption (200 - 8 armor = 192)
    expect(w.defStructs.hp[targetSh]).toBeLessThanOrEqual(3000 - 192);
    // Militia standing on Stronghold killed by eruption
    expect(w.defUnits.alive[guardMilitia]).toBe(0);

    // A free Breach radiating r5 Bloom was spawned
    let hasBreach = false;
    for (let i = 0; i < w.hiveStructs.activeCount; i++) {
      if (w.hiveStructs.kind[w.hiveStructs.activeList[i]] === HiveStructId.Breach) {
        hasBreach = true;
      }
    }
    expect(hasBreach).toBe(true);
  });

  it('deals Murmur Dive 3x on first hit per target and Flak targets flyers only', () => {
    const w = createCleanPlayWorld(999);
    const mortar = w.defStructs.spawn(DefStructId.Mortar, 50, 80, 51 * TILE_SIZE, 81 * TILE_SIZE, 250, 0, 2);
    const mx = w.defStructs.x[mortar];
    const my = w.defStructs.y[mortar];

    // Spawn 1 Murmur right next to Mortar in Charge state
    const mId = w.hive.spawn(StrainId.Murmur, mx - 20, my, 14);
    w.hive.state[mId] = HiveUnitState.Charge;
    w.targetX = mx;
    w.targetY = my;
    w.targetStructId = mortar;
    w.hiveHash.rebuild(w.hive.activeList, w.hive.activeCount, w.hive.x, w.hive.y);

    // First attack: Dive 3x -> 4 * 3 = 12 damage!
    stepCombat(w);
    expect(w.defStructs.hp[mortar]).toBeCloseTo(250 - 12, 4);

    // Advance cooldown (0.6s) -> second attack on SAME target is normal 1x = 4 damage!
    for (let t = 0; t < Math.ceil(0.65 * TICK_RATE); t++) {
      stepCombat(w);
    }
    expect(w.defStructs.hp[mortar]).toBeCloseTo(250 - 12 - 4, 4);

    // Verify Flak ignores ground Skitterlings and shoots Murmur flyers
    const w2 = createCleanPlayWorld(1000);
    const flak = w2.defStructs.spawn(DefStructId.Flak, 60, 80, 61 * TILE_SIZE, 81 * TILE_SIZE, 450, 4, 2);
    const fx = w2.defStructs.x[flak];
    const fy = w2.defStructs.y[flak];
    const ground = w2.hive.spawn(StrainId.Skitterling, fx + 40, fy, 8);
    w2.hiveHash.rebuild(w2.hive.activeList, w2.hive.activeCount, w2.hive.x, w2.hive.y);
    stepCombat(w2);
    expect(w2.hive.hp[ground]).toBe(8); // Untouched!

    const flyer = w2.hive.spawn(StrainId.Murmur, fx + 50, fy, 14);
    w2.hiveHash.rebuild(w2.hive.activeList, w2.hive.activeCount, w2.hive.x, w2.hive.y);
    stepCombat(w2);
    expect(w2.hive.hp[flyer]).toBeLessThan(14); // Hit by Flak!
  });

  it('applies Cantor Dirge (0.6x defender fire rate), +500 Will, and mobile Hush jamming Uplinks', () => {
    const w = createCleanPlayWorld(1234);
    w.biomass = 1000;
    const baseCap = w.willCap;
    expect(birthCantor(w)).toBe(true);
    expect(w.willCap).toBe(baseCap + 500);
    // Max 1 Cantor by default
    expect(birthCantor(w)).toBe(false);

    // Move Cantor right next to an Uplink and a Redoubt
    let cantorId = -1;
    for (let i = 0; i < w.hive.activeCount; i++) {
      const id = w.hive.activeList[i];
      if (w.hive.strain[id] === StrainId.Cantor) cantorId = id;
    }
    expect(cantorId).toBeGreaterThanOrEqual(0);

    const uplink = w.defStructs.spawn(DefStructId.Uplink, 90, 80, 91 * TILE_SIZE, 81 * TILE_SIZE, 600, 4, 2);
    const redoubt = w.defStructs.spawn(DefStructId.Redoubt, 94, 80, 95 * TILE_SIZE, 81 * TILE_SIZE, 400, 5, 2);
    w.hive.x[cantorId] = w.defStructs.x[uplink];
    w.hive.y[cantorId] = w.defStructs.y[uplink];
    recomputeStructureFields(w);

    stepAlarm(w);
    expect(w.defStructs.jammed[uplink]).toBe(1);

    // Redoubt within 160px of Cantor gets Dirge slow -> cooldown = 0.35 / 0.6 = 0.5833s
    w.hiveHash.rebuild(w.hive.activeList, w.hive.activeCount, w.hive.x, w.hive.y);
    stepCombat(w);
    expect(w.defStructDirge[redoubt]).toBe(1);
    expect(w.defStructs.attackCd[redoubt]).toBeCloseTo(
      DEF_STRUCTURES[DefStructId.Redoubt].cooldown / 0.6,
      3,
    );
  });

  it('supports auto-release, muster counts, wave pacing, and recall', () => {
    const w = createCleanPlayWorld(4321);
    expect(cycleAutoRelease(w)).toBe(50);
    expect(cycleAutoRelease(w)).toBe(250);
    setAutoRelease(w, 50);

    debugSpawnUnits(w, StrainId.Skitterling, 40);
    debugSpawnUnits(w, StrainId.Bulwark, 10);
    const countsObj = getMusterCounts(w);
    expect(countsObj.total).toBe(50);
    expect(countsObj.byStrain[StrainId.Skitterling]).toBe(40);
    expect(countsObj.byStrain[StrainId.Bulwark]).toBe(10);

    const scratch = new Int32Array(7);
    expect(getMusterCounts(w, scratch)).toBe(50);
    expect(scratch[StrainId.Bulwark]).toBe(10);

    // Stepping triggers auto-release at >= 50 mustered
    stepGameplayTick(w);
    expect(w.lastReleaseCount).toBe(50);
    expect(getMusterCounts(w).total).toBe(0);

    recallAllWaves(w);
    expect(getMusterCounts(w).total).toBe(50);

    // Mixed wave paces at slowest ground unit (Bulwark = 38) while > 250px out, then flips to Charge
    const wPace = createCleanPlayWorld(4322);
    const sh = wPace.defStructs.spawn(
      DefStructId.Stronghold,
      100,
      80,
      102 * TILE_SIZE,
      82 * TILE_SIZE,
      3000,
      8,
      4,
    );
    wPace.musterX = 40 * TILE_SIZE;
    wPace.musterY = 82 * TILE_SIZE;
    const skit = wPace.hive.spawn(StrainId.Skitterling, wPace.musterX, wPace.musterY, 8);
    const bulw = wPace.hive.spawn(StrainId.Bulwark, wPace.musterX, wPace.musterY + 12, 600);
    wPace.hive.state[skit] = HiveUnitState.Muster;
    wPace.hive.state[bulw] = HiveUnitState.Muster;
    setWaveTarget(wPace, wPace.defStructs.x[sh], wPace.defStructs.y[sh], sh);
    releaseWave(wPace);
    stepGameplayTick(wPace);
    const wId = wPace.hive.waveId[skit];
    expect(wPace.waves.slowestSpeed[wId]).toBe(STRAINS[StrainId.Bulwark].speed);
    expect(wPace.hive.state[skit]).toBe(HiveUnitState.March);

    // Move Skitterling within 250px of target -> flips to Charge!
    wPace.hive.x[skit] = wPace.defStructs.x[sh] - 200;
    stepGameplayTick(wPace);
    expect(wPace.hive.state[skit]).toBe(HiveUnitState.Charge);

    // Query & debug helpers
    expect(findDefStructAt(wPace, wPace.defStructs.x[sh], wPace.defStructs.y[sh])).toBe(sh);
    expect(findHiveStructAt(wPace, 22 * TILE_SIZE, 82 * TILE_SIZE)).toBeGreaterThanOrEqual(0);
    const mil = wPace.defUnits.spawn(DefUnitId.Militia, 500, 500, 20);
    expect(findDefUnitAt(wPace, 505, 505, 20)).toBe(mil);

    debugInstantWin(wPace);
    expect(wPace.phase).toBe('victory');
    debugInstantLoss(wPace);
    expect(wPace.phase).toBe('defeat');
  });
});

describe('Win (Stronghold -> Silence -> Victory & Tally), Loss (Broodheart -> Defeat), and Landing', () => {
  it('completes 4s Seed-Cyst landing, runs Silence to Victory, computes accurate 3-star Tally, and detects Defeat', () => {
    const w = new SimWorld();
    loadPlanet(w, 'oriel', 2026);
    expect(w.phase).toBe('landing');
    expect(w.totalStrongholds).toBe(3);
    expect(w.strongholdsRemaining).toBe(3);
    expect(w.totalUplinks).toBe(1);

    // Select West Meadows with full 4-second descent
    selectLandingZone(w, 0, false);
    expect(w.landingTimer).toBeCloseTo(4, 4);
    for (let t = 0; t < 4 * TICK_RATE; t++) {
      w.step();
    }
    expect(w.phase).toBe('play');
    expect(w.biomass).toBeGreaterThanOrEqual(ECONOMY_CONFIG.startingBiomass);
    expect(w.willCap).toBe(1500);

    // Destroy all 3 Strongholds -> transitions to 20s Silence
    for (let i = w.defStructs.activeCount - 1; i >= 0; i--) {
      const sid = w.defStructs.activeList[i];
      if (w.defStructs.kind[sid] === DefStructId.Stronghold) {
        w.defStructs.kill(sid);
      }
    }
    w.step();
    expect(w.phase).toBe('silence');
    expect(w.silenceTimer).toBeCloseTo(20, 2);

    // Advance full 20s Silence (600 ticks) -> harvests remaining flora -> Victory!
    for (let t = 0; t < 20 * TICK_RATE; t++) {
      w.step();
    }
    expect(w.phase).toBe('victory');
    expect(w.conquestProgress).toBe(1);
    expect(w.totalBiomassHarvested).toBeGreaterThan(100_000);

    const tally = computeTallyReport(w, 0);
    expect(tally.victory).toBe(true);
    expect(tally.starsEarned).toBe(3);
    expect(tally.starBreakdown.conquered).toBe(true);
    expect(tally.starBreakdown.underPar).toBe(true);
    expect(tally.starBreakdown.preserved90).toBe(true);
    expect(tally.essenceHarvest).toBe(Math.floor(w.totalBiomassHarvested / 20_000));
    expect(tally.essenceStars).toBe(30);
    expect(tally.essenceTotal).toBe(tally.essenceHarvest + 30);

    // Replaying with previousBestStars = 2 only grants 10 newly-earned star Essence
    const replayTally = computeTallyReport(w, 2);
    expect(replayTally.essenceStars).toBe(10);

    // Scorching >10% flora loses the 90% preservation star
    w.scorchedFloraLost = w.initialPlanetFlora * 0.15;
    const scorchedTally = computeTallyReport(w, 0);
    expect(scorchedTally.starBreakdown.preserved90).toBe(false);
    expect(scorchedTally.starsEarned).toBe(2);

    // Defeat test: Broodheart destroyed -> phase === 'defeat'
    const wLoss = new SimWorld();
    loadPlanet(wLoss, 'oriel', 2026);
    selectLandingZone(wLoss, 0, true);
    for (let i = wLoss.hiveStructs.activeCount - 1; i >= 0; i--) {
      const id = wLoss.hiveStructs.activeList[i];
      if (wLoss.hiveStructs.kind[id] === HiveStructId.Broodheart) {
        wLoss.hiveStructs.kill(id);
      }
    }
    wLoss.step();
    expect(wLoss.phase).toBe('defeat');
  });

  it('loads Rimeholt Rampart wall lines + Gates and Vitrine Shield Masts + Glasslances cleanly', () => {
    const rime = new SimWorld();
    loadPlanet(rime, 'rimeholt', 101);
    let ramparts = 0;
    let gates = 0;
    for (let i = 0; i < rime.defStructs.activeCount; i++) {
      const k = rime.defStructs.kind[rime.defStructs.activeList[i]];
      if (k === DefStructId.Rampart) ramparts++;
      else if (k === DefStructId.Gate) gates++;
    }
    expect(ramparts).toBeGreaterThan(100);
    expect(gates).toBe(2);
    expect(rime.coldPlanet).toBe(true);

    const vit = new SimWorld();
    loadPlanet(vit, 'vitrine', 202);
    let masts = 0;
    let lances = 0;
    for (let i = 0; i < vit.defStructs.activeCount; i++) {
      const k = vit.defStructs.kind[vit.defStructs.activeList[i]];
      if (k === DefStructId.ShieldMast) masts++;
      else if (k === DefStructId.Glasslance) lances++;
    }
    expect(masts).toBe(3);
    expect(lances).toBe(6);
    expect(vit.glassPlanet).toBe(true);
  });
});

describe('Full Oriel 300-tick gameplay determinism hash verification', () => {
  function runOrielScript(seed: number): SimWorld {
    const w = new SimWorld();
    loadPlanet(w, 'oriel', seed);
    selectLandingZone(w, 0, true);

    // Find Broodheart center tile to place starter structures cleanly
    const broodId = w.hiveStructs.activeList[0];
    const btx = w.hiveStructs.tileX[broodId];
    const bty = w.hiveStructs.tileY[broodId];

    debugAddBiomass(w, 250);
    expect(placeStructure(w, HiveStructId.BirthingPit, btx - 3, bty, StrainId.Skitterling)).toBeGreaterThanOrEqual(0);
    expect(placeStructure(w, HiveStructId.GutPool, btx, bty - 3)).toBeGreaterThanOrEqual(0);
    expect(placeStructure(w, HiveStructId.ChoirSpire, btx + 5, bty)).toBeGreaterThanOrEqual(0);

    for (let t = 0; t < 300; t++) {
      if (t === 150) {
        releaseWave(w);
      }
      w.step();
    }
    return w;
  }

  it('produces identical state hashes across two runs with the same seed and diverges on a different seed', () => {
    const a = runOrielScript(202601);
    const b = runOrielScript(202601);
    const c = runOrielScript(202602);

    expect(a.tick).toBe(300);
    expect(a.hive.activeCount).toBeGreaterThan(0);
    expect(a.computeStateHash()).toBe(b.computeStateHash());
    expect(a.computeStateHash()).not.toBe(c.computeStateHash());

    const ta = a.getTelemetry();
    const tb = b.getTelemetry();
    expect(ta.biomass).toBe(tb.biomass);
    expect(ta.alarm).toBe(tb.alarm);
    expect(ta.hiveCount).toBe(tb.hiveCount);
    expect(ta.defUnitCount).toBe(tb.defUnitCount);
    expect(ta.flowCacheHits).toBe(tb.flowCacheHits);
  });
});

describe('Interactive Tutorial (Cinder-Zero) 7-step progression & campaign threshold invariance', () => {
  it('progresses monotonically through all 7 steps (pit -> gut -> release -> target -> spire -> evolve -> consume -> victory)', () => {
    expect(TUTORIAL_STEP_COUNT).toBe(7);
    expect(TUTORIAL_STEPS).toEqual([
      'pit',
      'gut',
      'release',
      'target',
      'spire',
      'evolve',
      'consume',
    ]);
    // Act I campaign planet list must remain untouched (Oriel, Rimeholt, Vitrine only)
    expect(PLANET_LIST.map((p) => p.id)).toEqual(['oriel', 'rimeholt', 'vitrine']);
    expect(getPlanet('tutorial').isTutorial).toBe(true);

    const w = new SimWorld();
    loadPlanet(w, 'tutorial', 2026);
    expect(w.phase).toBe('landing');
    expect(w.tutorialStep).toBe(0);
    expect(w.totalStrongholds).toBe(1);
    expect(w.totalUplinks).toBe(1);

    // Verify tutorial structure HP overrides & absence of Scorch Silos / Mortars / Landing Pads
    let strongholdId = -1;
    let redoubtId = -1;
    let uplinkId = -1;
    for (let i = 0; i < w.defStructs.activeCount; i++) {
      const sid = w.defStructs.activeList[i];
      const k = w.defStructs.kind[sid];
      if (k === DefStructId.Stronghold) strongholdId = sid;
      else if (k === DefStructId.Redoubt) redoubtId = sid;
      else if (k === DefStructId.Uplink) uplinkId = sid;
      expect(k).not.toBe(DefStructId.ScorchSilo);
      expect(k).not.toBe(DefStructId.Mortar);
      expect(k).not.toBe(DefStructId.LandingPad);
    }
    expect(strongholdId).toBeGreaterThanOrEqual(0);
    expect(redoubtId).toBeGreaterThanOrEqual(0);
    expect(uplinkId).toBeGreaterThanOrEqual(0);
    expect(w.defStructs.hp[strongholdId]).toBe(6500);
    expect(w.defStructs.maxHp[strongholdId]).toBe(6500);
    expect(w.defStructs.hp[redoubtId]).toBe(700);
    expect(w.defStructs.maxHp[redoubtId]).toBe(700);

    // Verify open, unblocked east-west attack lane (no Water or Rock in nx: 0.20..0.68, ny: 0.30..0.70)
    for (let ty = Math.floor(0.30 * 160); ty <= Math.floor(0.70 * 160); ty++) {
      for (let tx = Math.floor(0.20 * 256); tx <= Math.floor(0.68 * 256); tx++) {
        const t = w.terrain[tileIdx(tx, ty)];
        expect(t).not.toBe(TerrainId.Water);
        expect(t).not.toBe(TerrainId.Rock);
      }
    }

    // Land at West Clearing -> 260 starting biomass, Oriel activeHint disabled
    selectLandingZone(w, 0, true);
    expect(w.phase).toBe('play');
    expect(w.biomass).toBe(ECONOMY_CONFIG.startingBiomass + 60);
    expect(w.tutorialStep).toBe(0);
    expect(w.activeHint).toBeNull();

    const broodId = w.hiveStructs.activeList[0];
    const btx = w.hiveStructs.tileX[broodId];
    const bty = w.hiveStructs.tileY[broodId];

    // Step 0 ('pit'): root a Birthing Pit
    const pitId = placeStructure(w, HiveStructId.BirthingPit, btx - 3, bty, StrainId.Skitterling);
    expect(pitId).toBeGreaterThanOrEqual(0);
    w.step();
    expect(w.tutorialStep).toBe(1); // 'gut'
    expect(w.activeHint).toBeNull();

    // Step 1 ('gut'): sink a Gut Pool
    const gutId = placeStructure(w, HiveStructId.GutPool, btx, bty + 5);
    expect(gutId).toBeGreaterThanOrEqual(0);
    w.step();
    expect(w.tutorialStep).toBe(2); // 'release'

    // Step 2 ('release'): wait for first Skitterling batch (~4.1s) then release wave
    for (let t = 0; t < Math.ceil(4.2 * TICK_RATE); t++) {
      w.step();
    }
    expect(w.hive.activeCount).toBeGreaterThanOrEqual(10);
    expect(releaseWave(w)).toBeGreaterThan(0);
    w.step();
    expect(w.tutorialStep).toBe(3); // 'target'

    // Step 3 ('target'): aim wave at the Redoubt
    setWaveTarget(w, w.defStructs.x[redoubtId], w.defStructs.y[redoubtId], redoubtId);
    expect(w.playerSetTargetTick).toBeGreaterThan(0);
    w.step();
    expect(w.tutorialStep).toBe(4); // 'spire'

    // Step 4 ('spire'): place ONE Choir Spire on the northeast edge of starter Bloom -> immediately Hushes Uplink!
    const spireId = placeStructure(w, HiveStructId.ChoirSpire, btx + 7, bty - 3);
    expect(spireId).toBeGreaterThanOrEqual(0);
    w.step();
    expect(w.tutorialStep).toBe(5); // 'evolve'
    expect(w.defStructs.jammed[uplinkId]).toBe(1);
    expect(w.unJammedUplinks).toBe(0);

    // Step 5 ('evolve'): verify lowered tutorial Rank I thresholds & 8s grace grant
    expect(getAdaptationThreshold(w, 0)).toBe(TUTORIAL_INSIGHT_THRESHOLD);
    expect(getAdaptationCost(w, 0)).toBe(TUTORIAL_EVOLVE_COST);
    expect(getAdaptationThreshold(w, 1)).toBe(ADAPTATION_THRESHOLDS[1]);
    expect(getAdaptationCost(w, 1)).toBe(ADAPTATION_COSTS[1]);

    for (let t = 0; t < 8 * TICK_RATE + 2; t++) {
      w.step();
    }
    expect(w.insight[DamageType.Kinetic]).toBeGreaterThanOrEqual(TUTORIAL_INSIGHT_THRESHOLD);
    if (w.biomass < TUTORIAL_EVOLVE_COST) debugAddBiomass(w, TUTORIAL_EVOLVE_COST);
    expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(true);

    const bioBeforeEvolve = w.biomass;
    expect(evolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    expect(w.adaptationRank[DamageType.Kinetic]).toBe(1);
    expect(w.biomass).toBeCloseTo(bioBeforeEvolve - TUTORIAL_EVOLVE_COST, 4);
    w.step();
    expect(w.tutorialStep).toBe(6); // 'consume'
    expect(w.activeHint).toBeNull();

    // Step 6 ('consume'): destroy Relay Bastion Stronghold -> Silence -> Victory!
    w.defStructs.kill(strongholdId);
    w.step();
    expect(w.phase).toBe('silence');
    for (let t = 0; t < 20 * TICK_RATE; t++) {
      w.step();
    }
    expect(w.phase).toBe('victory');
    expect(w.tutorialStep).toBe(6);

    // Verify early insight grant on Step 5 when >= 5 units have been lost (no 8s wait needed)
    const wLossGrant = new SimWorld();
    loadPlanet(wLossGrant, 'tutorial', 2027);
    selectLandingZone(wLossGrant, 0, true);
    wLossGrant.tutorialStep = 5;
    wLossGrant.tutorialStepEnteredTick = wLossGrant.tick;
    wLossGrant.stats.totalLost = 5;
    wLossGrant.step();
    expect(wLossGrant.insight[DamageType.Kinetic]).toBe(TUTORIAL_INSIGHT_THRESHOLD);
  });

  it('keeps Oriel, Rimeholt, and Vitrine adaptation thresholds & costs 100% unchanged', () => {
    const campaignPlanets = ['oriel', 'rimeholt', 'vitrine'] as const;
    for (const pid of campaignPlanets) {
      const w = new SimWorld();
      loadPlanet(w, pid, 505);
      selectLandingZone(w, 0, true);
      expect(w.tutorialStep).toBe(-1);
      expect(w.biomass).toBe(ECONOMY_CONFIG.startingBiomass);

      for (let rank = 0; rank < 3; rank++) {
        expect(getAdaptationThreshold(w, rank)).toBe(ADAPTATION_THRESHOLDS[rank]);
        expect(getAdaptationCost(w, rank)).toBe(ADAPTATION_COSTS[rank]);
      }

      // Tutorial threshold (35 insight / 50 B) must NOT unlock evolution on campaign worlds
      w.insight[DamageType.Kinetic] = TUTORIAL_INSIGHT_THRESHOLD;
      w.biomass = TUTORIAL_EVOLVE_COST;
      expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(false);

      w.insight[DamageType.Kinetic] = ADAPTATION_THRESHOLDS[0];
      w.biomass = ADAPTATION_COSTS[0];
      expect(canEvolveAdaptation(w, DamageType.Kinetic)).toBe(true);
    }
  });
});
