import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const SHOTS_DIR = path.resolve(process.cwd(), 'docs/screenshots');

function ensureShotsDir(): void {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
}

interface DebugWindow extends Window {
  __MAWFALL__?: {
    world: {
      tick: number;
      phase: string;
      biomass: number;
      alarm: number;
      willCap: number;
      hive: { activeCount: number };
      stats: { peakSwarm: number; totalSpawned: number };
      musterX: number;
      musterY: number;
      targetX: number;
      targetY: number;
    };
    session: {
      screen: string;
      autoplayEnabled: boolean;
      debugEnabled: boolean;
      save: {
        conqueredPlanets: string[];
        essence: number;
        hasStarted: boolean;
      };
    };
    renderer: {
      atlasReady: Promise<void>;
      camera: {
        focusOn: (wx: number, wy: number, zoom?: number, instant?: boolean) => void;
        clearCinematicTarget: () => void;
      };
    };
    advanceSimSeconds: (seconds: number) => void;
    startAutoplayPlanet: (planetId: 'oriel' | 'rimeholt' | 'vitrine', seed?: number) => void;
    setF3Visible: (visible: boolean) => void;
    setSimFreeze: (frozen: boolean) => void;
  };
}

async function waitFrames(page: Page, count = 2): Promise<void> {
  await page.evaluate(
    (n) =>
      new Promise<void>((resolve) => {
        let left = n;
        const step = () => {
          if (--left <= 0) resolve();
          else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    count
  );
}

async function snap(page: Page, filename: string): Promise<void> {
  await page.evaluate(() => (window as DebugWindow).__MAWFALL__?.setSimFreeze(true));
  await waitFrames(page, 2);
  await page.screenshot({ path: path.join(SHOTS_DIR, filename), animations: 'disabled' });
  await page.evaluate(() => (window as DebugWindow).__MAWFALL__?.setSimFreeze(false));
}

test.describe('MAWFALL v0.1 End-to-End Campaign & Visual Verification', () => {
  test.beforeAll(() => {
    ensureShotsDir();
  });

  test('full campaign flow (Title -> Galaxy -> Briefing -> Landing -> Oriel 0/2/6/climax/LOD -> Tally -> Archive -> Continue) with zero console errors', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(`console.error: ${msg.text()}`);
      }
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    // Clear prior localStorage cleanly before loading
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('mawfall_e2e_init')) {
        localStorage.removeItem('mawfall_save_v1');
        sessionStorage.setItem('mawfall_e2e_init', '1');
      }
    });

    // 1. Title Screen
    await page.goto('/?debug=1&seed=1337');
    await page.evaluate(async () => {
      const m = (window as DebugWindow).__MAWFALL__;
      if (m) await m.renderer.atlasReady;
    });
    await expect(page.getByTestId('btn-begin')).toBeVisible();
    await snap(page, '01-title.png');

    // 2. Galaxy Map
    await page.getByTestId('btn-begin').click();
    await expect(page.getByTestId('planet-oriel')).toBeVisible();
    await snap(page, '02-galaxy.png');

    // 3. Oriel Briefing
    await page.getByTestId('planet-oriel').click();
    await expect(page.getByTestId('btn-descend')).toBeVisible();
    await snap(page, '03-briefing.png');

    // 4. Landing (The Whisper)
    await page.getByTestId('btn-descend').click();
    await expect(page.getByTestId('btn-drop-cysts')).toBeVisible();
    await snap(page, '04-landing.png');

    // 5. Drop Seed-Cysts & enable Autoplay for deterministic progression
    await page.getByTestId('btn-drop-cysts').click();
    await expect(page.getByTestId('hud-biomass')).toBeVisible();
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.session.autoplayEnabled = true;
      m.setF3Visible(false);
      // Let 4s seed-cyst descent complete + 8s opening build
      m.advanceSimSeconds(12);
      m.renderer.camera.clearCinematicTarget();
      m.renderer.camera.focusOn(Math.max(820, m.world.musterX), m.world.musterY, 0.92, true);
    });
    await snap(page, '05-oriel-0min.png');

    // 6. Oriel at 2 sim-minutes
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.advanceSimSeconds(108);
      m.renderer.camera.clearCinematicTarget();
      m.renderer.camera.focusOn(m.world.musterX + 180, m.world.musterY, 0.80, true);
    });
    await snap(page, '06-oriel-2min.png');

    // 7. Oriel at 6 sim-minutes
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.advanceSimSeconds(240);
      m.renderer.camera.clearCinematicTarget();
      const fx = m.world.musterX * 0.45 + m.world.targetX * 0.55;
      const fy = m.world.musterY * 0.45 + m.world.targetY * 0.55;
      m.renderer.camera.focusOn(fx, fy, 0.62, true);
    });
    await snap(page, '07-oriel-6min.png');

    // 8. Advance in chunks to capture 10,000+ climax swarm with F3 overlay & LOD zoom-out
    const climaxInfo = await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      let capturedHigh = false;
      for (let step = 0; step < 36; step++) {
        if (m.world.phase !== 'play') break;
        m.advanceSimSeconds(10);
        if (m.world.hive.activeCount >= 10_000) {
          capturedHigh = true;
          break;
        }
      }
      m.setF3Visible(true);
      m.renderer.camera.clearCinematicTarget();
      const cx = m.world.musterX * 0.5 + m.world.targetX * 0.5;
      const cy = m.world.musterY * 0.5 + m.world.targetY * 0.5;
      m.renderer.camera.focusOn(cx, cy, 0.58, true);
      return {
        capturedHigh,
        activeCount: m.world.hive.activeCount,
        peakSwarm: m.world.stats.peakSwarm,
        phase: m.world.phase,
      };
    });
    expect(climaxInfo.peakSwarm).toBeGreaterThanOrEqual(8_000);
    await expect(page.getByTestId('f3-overlay')).toBeVisible();
    await snap(page, '08-oriel-climax-f3.png');

    // 9. Zoom below 0.5x to capture liquid-tide LOD shader
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.setF3Visible(false);
      m.renderer.camera.focusOn(2048, 1280, 0.34, true);
    });
    await snap(page, '09-lod-tide.png');

    // 10. Advance to victory -> Silence -> Tally screen
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      for (let i = 0; i < 60; i++) {
        if (m.world.phase === 'victory' || m.world.phase === 'defeat') break;
        m.advanceSimSeconds(15);
      }
    });
    await expect(page.getByTestId('tally-screen')).toBeVisible();
    // Allow 950 ms counter roll-up animation to settle completely before screenshot
    await page.waitForTimeout(1150);
    await snap(page, '10-tally.png');

    // 11. Enter The Archive, purchase an upgrade, verify persistence across reload
    await page.getByTestId('btn-tally-archive').click();
    await expect(page.getByTestId('archive-screen')).toBeVisible();
    const buyBtn = page.locator('[data-upgrade-id]:not([disabled])').first();
    await expect(buyBtn).toBeVisible();
    await buyBtn.click();
    await snap(page, '11-archive.png');

    // Reload page and verify Continue restores conquered Oriel & unlocks Rimeholt
    await page.reload();
    await expect(page.getByTestId('btn-continue')).toBeVisible();
    await page.getByTestId('btn-continue').click();
    await expect(page.getByTestId('planet-rimeholt')).toBeVisible();
    await expect(page.getByTestId('planet-rimeholt')).not.toHaveClass(/locked/);

    // 12. Quick visual capture of Rimeholt & Vitrine biomes
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.startAutoplayPlanet('rimeholt', 1337);
      m.advanceSimSeconds(90);
      m.renderer.camera.clearCinematicTarget();
      m.renderer.camera.focusOn(1650, 720, 0.65, true);
    });
    await snap(page, '12-rimeholt.png');

    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.startAutoplayPlanet('vitrine', 1337);
      m.advanceSimSeconds(90);
      m.renderer.camera.clearCinematicTarget();
      m.renderer.camera.focusOn(2500, 1280, 0.62, true);
    });
    await snap(page, '13-vitrine.png');

    expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('interactive human controls: build placement, selection, target/muster, Space release, pause & settings', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.goto('/?planet=oriel&seed=777');
    await expect(page.getByTestId('btn-drop-cysts')).toBeVisible();
    await page.getByTestId('btn-drop-cysts').click();
    await expect(page.getByTestId('hud-biomass')).toBeVisible();

    // Let 4s seed-cyst landing complete and focus directly on Broodheart
    const coords = await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.advanceSimSeconds(6);
      m.renderer.camera.clearCinematicTarget();
      const hs = (m.world as unknown as { hiveStructs: { activeList: Int32Array; x: Float32Array; y: Float32Array } }).hiveStructs;
      const bid = hs.activeList[0];
      const bx = hs.x[bid];
      const by = hs.y[bid];
      m.renderer.camera.focusOn(bx, by, 1.0, true);
      const cam = m.renderer.camera as unknown as {
        worldToScreen: (wx: number, wy: number) => { x: number; y: number };
      };
      return {
        pitPos: cam.worldToScreen(bx + 56, by),
        gutPos: cam.worldToScreen(bx - 56, by),
        targetPos: cam.worldToScreen(bx + 260, by),
        musterPos: cam.worldToScreen(bx + 90, by + 32),
      };
    });
    await waitFrames(page, 2);

    // Press '1' for Birthing Pit, place on Bloom right beside Broodheart
    await page.keyboard.press('Digit1');
    await page.mouse.move(coords.pitPos.x, coords.pitPos.y);
    await page.mouse.click(coords.pitPos.x, coords.pitPos.y);

    // Press '2' for Gut Pool, place on Bloom to the west of Broodheart
    await page.keyboard.press('Digit2');
    await page.mouse.move(coords.gutPos.x, coords.gutPos.y);
    await page.mouse.click(coords.gutPos.x, coords.gutPos.y);

    // Click placed Birthing Pit to open bottom Structure Inspector
    await page.mouse.click(coords.pitPos.x, coords.pitPos.y);
    await expect(page.getByTestId('hud-inspector')).toBeVisible();

    // Right-click target & Shift+Right-click muster point
    await page.mouse.click(coords.targetPos.x, coords.targetPos.y, { button: 'right' });
    await page.keyboard.down('Shift');
    await page.mouse.click(coords.musterPos.x, coords.musterPos.y, { button: 'right' });
    await page.keyboard.up('Shift');

    // Advance 15 sim-seconds so placed Birthing Pit spawns Skitterlings, then press Space to release!
    await page.evaluate(() => {
      (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(15);
    });
    await page.keyboard.press('Space');
    await waitFrames(page, 2);

    const afterUnits = await page.evaluate(
      () => (window as DebugWindow).__MAWFALL__!.world.hive.activeCount
    );
    expect(afterUnits).toBeGreaterThan(20);

    // Verify Pause modal ('P') and Resume, plus Mute ('M') and Settings
    await page.keyboard.press('KeyP');
    await expect(page.getByTestId('pause-modal')).toBeVisible();
    await page.getByTestId('btn-resume').click();
    await expect(page.getByTestId('pause-modal')).toBeHidden();
    await page.keyboard.press('KeyM');

    expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
  });

  test('Spanish/English toggle, 7-step interactive tutorial, controls popover, and decluttered HUD', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('pageerror', (err) => {
      errors.push(`pageerror: ${err.message}`);
    });

    await page.addInitScript(() => {
      localStorage.removeItem('mawfall_save_v1');
    });

    // 1. Title screen -> verify Main Menu Bestiary (all 28 units & buildings with sprites), then switch to ES
    await page.goto('/?seed=9001');
    await page.evaluate(async () => {
      const m = (window as DebugWindow).__MAWFALL__;
      if (m) await m.renderer.atlasReady;
    });
    await expect(page.getByTestId('btn-title-bestiary')).toBeVisible();
    await page.getByTestId('btn-title-bestiary').click();
    await expect(page.getByTestId('codex-modal')).toBeVisible();
    await expect(page.getByTestId('bestiary-tile-skitterling')).toBeVisible();
    await expect(page.getByTestId('bestiary-tile-seed_cyst')).toBeVisible();
    await expect(page.getByTestId('bestiary-tile-dropship')).toBeVisible();
    await expect(page.getByTestId('bestiary-tile-stronghold')).toBeVisible();
    await snap(page, '21-title-bestiary.png');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('codex-modal')).toBeHidden();

    await expect(page.getByTestId('lang-es')).toBeVisible();
    await page.getByTestId('lang-es').click();
    await expect(page.getByTestId('btn-tutorial')).toContainText(/TUTORIAL/i);
    await expect(page.getByTestId('btn-title-bestiary')).toContainText(/BESTIARIO/i);
    await snap(page, '14-title-es.png');

    // 2. Check Galaxy Map in Spanish
    await page.getByTestId('btn-begin').click();
    await expect(page.getByTestId('planet-oriel')).toBeVisible();
    await snap(page, '15-galaxy-es.png');

    // 3. Launch Tutorial from Galaxy Map in Spanish
    await page.getByTestId('btn-galaxy-tutorial').click();
    await expect(page.getByTestId('btn-drop-cysts')).toBeVisible();
    await page.getByTestId('btn-drop-cysts').click();
    await expect(page.getByTestId('hud-biomass')).toBeVisible();

    // Advance 6s so Seed-Cysts finish landing -> Step 0 (Birthing Pit) active
    const coords = await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.advanceSimSeconds(6);
      m.renderer.camera.clearCinematicTarget();
      const hs = (m.world as unknown as { hiveStructs: { activeList: Int32Array; x: Float32Array; y: Float32Array } }).hiveStructs;
      const bid = hs.activeList[0];
      const bx = hs.x[bid];
      const by = hs.y[bid];
      m.renderer.camera.focusOn(bx + 120, by, 0.95, true);
      const cam = m.renderer.camera as unknown as {
        worldToScreen: (wx: number, wy: number) => { x: number; y: number };
      };
      return {
        pitPos: cam.worldToScreen(bx + 56, by),
        gutPos: cam.worldToScreen(bx - 56, by),
        spirePos: cam.worldToScreen(bx + 88, by - 56),
        targetPos: cam.worldToScreen(bx + 420, by),
      };
    });

    await expect(page.getByTestId('tutorial-banner')).toBeVisible();
    await expect(page.getByTestId('tutorial-banner')).toContainText('1/7');
    await snap(page, '16-tutorial-es.png');

    // Step 0 -> Place Birthing Pit
    await page.keyboard.press('Digit1');
    await page.mouse.move(coords.pitPos.x, coords.pitPos.y);
    await page.mouse.click(coords.pitPos.x, coords.pitPos.y);
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(1));
    await expect(page.getByTestId('tutorial-banner')).toContainText('2/7');

    // Step 1 -> Place Gut Pool
    await page.keyboard.press('Digit2');
    await page.mouse.move(coords.gutPos.x, coords.gutPos.y);
    await page.mouse.click(coords.gutPos.x, coords.gutPos.y);
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(10));
    await expect(page.getByTestId('tutorial-banner')).toContainText('3/7');

    // Step 2 -> Release Wave with Space
    await page.keyboard.press('Space');
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(1));
    await expect(page.getByTestId('tutorial-banner')).toContainText('4/7');

    // Step 3 -> Right-click to set target
    await page.mouse.click(coords.targetPos.x, coords.targetPos.y, { button: 'right' });
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(2));
    await expect(page.getByTestId('tutorial-banner')).toContainText('5/7');

    // Step 4 -> Place Choir Spire (grant enough time for 120 B & place NE)
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(12));
    await page.keyboard.press('Digit3');
    await page.mouse.move(coords.spirePos.x, coords.spirePos.y);
    await page.mouse.click(coords.spirePos.x, coords.spirePos.y);
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(10));
    await expect(page.getByTestId('tutorial-banner')).toContainText('6/7');

    // Open '?' Controls popover and verify English switch live mid-game
    await page.getByTestId('btn-controls').click();
    await expect(page.getByTestId('controls-popover')).toBeVisible();
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      (m.session as unknown as { setLanguage: (l: 'en' | 'es') => void }).setLanguage('en');
    });
    await snap(page, '17-tutorial-en.png');
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('controls-popover')).toBeHidden();

    // Step 5 -> Evolve Chitin Lattice Rank I -> Step 6 (Consume Outpost)
    const evolveBtn = page.locator('.btn-evolve:visible').first();
    await expect(evolveBtn).toBeVisible();
    await evolveBtn.click();
    await page.evaluate(() => (window as DebugWindow).__MAWFALL__!.advanceSimSeconds(1));
    await expect(page.getByTestId('tutorial-banner')).toContainText('7/7');

    // Verify Global Upgrade from Left Build Palette (Dilated Pits 450 B) & Hive Codex Hub (EN + ES)
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      m.world.biomass = Math.max(m.world.biomass, 1200);
    });
    await waitFrames(page, 2);
    await expect(page.getByTestId('upgrade-all-birthing_pit')).toBeVisible();
    await page.getByTestId('upgrade-all-birthing_pit').click();
    await waitFrames(page, 2);

    // Open Hive Codex via 'G' hotkey -> Strains tab -> Structures tab (showing live global evolve!) -> Defenders tab in ES
    await page.keyboard.press('KeyG');
    await expect(page.getByTestId('codex-modal')).toBeVisible();
    await snap(page, '18-codex-strains.png');

    await page.getByTestId('codex-tab-structures').click();
    await snap(page, '19-codex-structures.png');

    // Click live global Deep Guts evolution directly from Codex Structures tab!
    const codexGutEvolve = page.getByTestId('codex-evolve-gut_pool');
    await expect(codexGutEvolve).toBeVisible();
    await codexGutEvolve.click();
    await waitFrames(page, 2);

    // Switch to Spanish while Codex is open and verify Defenders tab with counters
    await page.evaluate(() => {
      const m = (window as DebugWindow).__MAWFALL__!;
      (m.session as unknown as { setLanguage: (l: 'en' | 'es') => void }).setLanguage('es');
    });
    await page.getByTestId('codex-tab-defenders').click();
    await snap(page, '20-codex-defenders-es.png');

    // Close Codex with Escape (should NOT trigger Pause modal)
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('codex-modal')).toBeHidden();
    await expect(page.getByTestId('pause-modal')).toBeHidden();

    expect(errors, `Unexpected browser errors:\n${errors.join('\n')}`).toEqual([]);
  });
});
