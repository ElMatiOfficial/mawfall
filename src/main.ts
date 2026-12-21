import './styles.css';
import { AudioEngine } from './audio/mixer';
import { getPlanet } from './data/planets/index';
import { Autoplayer } from './game/autoplayer';
import { GameSession, parseLaunchOptions } from './game/stateMachine';
import { GameRenderer } from './render/app';
import { DT, WORLD_H, WORLD_W } from './sim/constants';
import {
  computeTallyReport,
  loadPlanet,
  selectLandingZone,
  stepGameplayTick,
} from './sim/simulation';
import type { PlanetId } from './sim/types';
import { SimWorld } from './sim/world';
import { CodexUI, type CodexTab } from './ui/codex';
import { EventFeedUI } from './ui/feed';
import { HudUI } from './ui/hud';
import { InputController } from './ui/input';
import { ScreensUI } from './ui/screens';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui-root') as HTMLDivElement;

const launchOpts = parseLaunchOptions(window.location.search);
const session = new GameSession(launchOpts);
const world = new SimWorld(session.seed);
const renderer = new GameRenderer(canvas);
const audio = new AudioEngine();
audio.applySettings(session.save.settings);
renderer.reduceMotion = session.save.settings.reduceMotion;

const feed = new EventFeedUI(uiRoot);
let codexRef: CodexUI | null = null;
const hud = new HudUI(uiRoot, session, audio, feed, (tab?: CodexTab) => {
  codexRef?.open(tab);
});
const autoplayer = new Autoplayer(session.activePlanetId);

let inStressMode = false;
let silenceHandled = false;
let outcomeHandled = false;
let landingCleared = false;
let simFrozenForCapture = false;
let needsFrozenFrame = false;

function focusOnLandingZone(planetId: PlanetId, zoneIdx: number, instant = false): void {
  const planet = getPlanet(planetId);
  const zone = planet.landingZones[zoneIdx] ?? planet.landingZones[0];
  if (!zone) return;
  renderer.camera.clearCinematicTarget();
  renderer.camera.focusOn(zone.nx * WORLD_W, zone.ny * WORLD_H, 0.72, instant);
}

function bootPlanet(planetId: PlanetId, seed: number): void {
  inStressMode = false;
  silenceHandled = false;
  outcomeHandled = false;
  landingCleared = false;
  world.stepHook = stepGameplayTick;
  loadPlanet(world, planetId, seed, session.getCampaignBonuses());
  autoplayer.reset(planetId);
  renderer.onPlanetLoaded(world);
  feed.reset();
  hud.setBuildMode(null);
  hud.selectStructure(-1);
  hud.invalidateMinimapTerrain();
  focusOnLandingZone(planetId, 0, true);
}

function triggerLandingDrop(zoneIdx: number, instantLand = false): void {
  const planet = getPlanet(world.planetId);
  const zone = planet.landingZones[zoneIdx] ?? planet.landingZones[0];
  selectLandingZone(world, zoneIdx, instantLand);
  session.chooseLandingZone(zoneIdx);
  if (zone) {
    renderer.camera.setCinematicTarget(zone.nx * WORLD_W, zone.ny * WORLD_H, 0.85, 3.2);
  }
  audio.playReleaseSwell(200);
}

function finalizeVictoryTally(): void {
  if (outcomeHandled) return;
  outcomeHandled = true;
  const prevBest = session.save.bestStars[world.planetId] ?? 0;
  const tally = computeTallyReport(world, prevBest);
  renderer.camera.clearCinematicTarget();
  session.finishSilence(tally);
}

const screens = new ScreensUI(uiRoot, session, audio, renderer.camera, {
  onStartPlanet(planetId: PlanetId) {
    session.startPlanet(planetId, session.seed);
    bootPlanet(planetId, session.seed);
    syncScreenVisibility();
  },
  onFocusLandingZone(zoneIdx: number) {
    focusOnLandingZone(world.planetId, zoneIdx, false);
  },
  onSelectLandingZone(zoneIdx: number) {
    triggerLandingDrop(zoneIdx, false);
  },
  onSkipSilence() {
    if (world.phase === 'silence') {
      world.phase = 'victory';
      finalizeVictoryTally();
    }
  },
  onRestartPlanet() {
    session.retryPlanet();
    bootPlanet(session.activePlanetId, session.seed);
    syncScreenVisibility();
  },
  onAbandonToGalaxy() {
    audio.stopWorldAudio();
    renderer.camera.clearCinematicTarget();
    hud.setBuildMode(null);
    hud.selectStructure(-1);
    session.goGalaxy();
  },
  onSettingsChanged(settings) {
    renderer.reduceMotion = settings.reduceMotion;
    audio.applySettings(settings);
  },
  onOpenCodex(tab?: CodexTab) {
    codex.open(tab);
  },
});

const codex = new CodexUI(uiRoot, session, world, audio, (open) => {
  if (open) {
    hud.setControlsOpen(false);
  }
});
codexRef = codex;

const input = new InputController(
  canvas,
  renderer.camera,
  world,
  session,
  hud,
  screens,
  audio,
  codex
);

function syncScreenVisibility(): void {
  screens.sync();
  if (codex.isOpen() && session.screen !== 'play' && session.screen !== 'galaxy') {
    codex.close();
  } else {
    codex.sync();
  }
  const showWorldHud = session.screen === 'play' || inStressMode;
  const showFeed = session.screen === 'play' || session.screen === 'silence';
  hud.setVisible(showWorldHud);
  feed.setVisible(showFeed);

  if (
    session.screen === 'title' ||
    session.screen === 'galaxy' ||
    session.screen === 'briefing' ||
    session.screen === 'archive' ||
    session.screen === 'tally' ||
    session.screen === 'defeat'
  ) {
    audio.stopWorldAudio();
  }
}

session.subscribe(() => {
  syncScreenVisibility();
});

// Handle direct launch query flags (?stress=1, ?planet=..., ?autoplay=1)
if (launchOpts.stress) {
  inStressMode = true;
  session.debugEnabled = true;
  hud.setDebugVisible(true);
  world.initStressScene(session.seed, 10_000, 400);
  renderer.onPlanetLoaded(world);
  renderer.camera.focusOn(1600, 1280, 0.55, true);
  session.screen = 'play';
  syncScreenVisibility();
} else if (launchOpts.planet) {
  session.startPlanet(launchOpts.planet, session.seed);
  bootPlanet(launchOpts.planet, session.seed);
  if (launchOpts.autoplay) {
    triggerLandingDrop(0, false);
  }
  syncScreenVisibility();
} else {
  // Pre-load Oriel terrain softly behind menus so transitions feel instant
  bootPlanet('oriel', session.seed);
  session.goTitle();
  syncScreenVisibility();
}

// Step one deterministic simulation tick and sync phase transitions
function stepOneTick(): void {
  if (!inStressMode && session.autoplayEnabled) {
    if (session.screen === 'landing') {
      triggerLandingDrop(0, false);
    } else if (world.phase === 'play') {
      autoplayer.step(world);
    }
  }

  world.step();

  // Clear landing cinematic lock reliably as soon as landing completes
  if (world.phase === 'play' && world.landingTimer <= 0 && !landingCleared) {
    landingCleared = true;
    renderer.camera.clearCinematicTarget();
  }

  // Transition play -> silence -> victory / defeat
  if (!inStressMode) {
    if (world.phase === 'silence' && !silenceHandled) {
      silenceHandled = true;
      hud.setBuildMode(null);
      hud.selectStructure(-1);
      session.enterSilence();
      renderer.camera.setCinematicTarget(WORLD_W * 0.5, WORLD_H * 0.5, 0.32, 0.45);
    } else if (world.phase === 'victory' && !outcomeHandled) {
      finalizeVictoryTally();
    } else if (world.phase === 'defeat' && !outcomeHandled) {
      outcomeHandled = true;
      const prevBest = session.save.bestStars[world.planetId] ?? 0;
      const tally = computeTallyReport(world, prevBest);
      renderer.camera.clearCinematicTarget();
      session.enterDefeat(tally);
    }
  }
}

// Expose deterministic inspection/testing API for Playwright verification
interface MawfallDebugHandle {
  world: SimWorld;
  session: GameSession;
  renderer: GameRenderer;
  hud: HudUI;
  codex: CodexUI;
  autoplayer: Autoplayer;
  advanceSimSeconds: (seconds: number) => void;
  startAutoplayPlanet: (planetId: PlanetId, seed?: number) => void;
  setF3Visible: (visible: boolean) => void;
  setSimFreeze: (frozen: boolean) => void;
}

(window as unknown as { __MAWFALL__?: MawfallDebugHandle }).__MAWFALL__ = {
  world,
  session,
  renderer,
  hud,
  codex,
  autoplayer,
  advanceSimSeconds(seconds: number) {
    const ticks = Math.max(1, Math.round(seconds / DT));
    for (let i = 0; i < ticks; i++) {
      if (world.phase === 'victory' || world.phase === 'defeat') break;
      stepOneTick();
      if (i % 6 === 0) renderer.consumeEvents(world);
    }
    renderer.consumeEvents(world);
    syncScreenVisibility();
  },
  startAutoplayPlanet(planetId: PlanetId, seed = 42) {
    session.autoplayEnabled = true;
    session.startPlanet(planetId, seed);
    bootPlanet(planetId, seed);
    triggerLandingDrop(0, true);
    syncScreenVisibility();
  },
  setF3Visible(visible: boolean) {
    hud.setDebugVisible(visible);
  },
  setSimFreeze(frozen: boolean) {
    simFrozenForCapture = frozen;
    if (frozen) needsFrozenFrame = true;
  },
};

let lastTime = performance.now();
let accumulator = 0;
let fps = 60;

function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  if (dt > 0.0005) {
    fps = fps * 0.9 + (1 / dt) * 0.1;
  }

  if (simFrozenForCapture && !needsFrozenFrame) {
    requestAnimationFrame(frame);
    return;
  }
  needsFrozenFrame = false;

  input.update(dt);

  const shouldSimulate =
    !simFrozenForCapture &&
    !codex.isOpen() &&
    (inStressMode ||
      ((session.screen === 'play' || session.screen === 'silence') &&
        !session.paused &&
        !session.settingsOpen));

  if (shouldSimulate) {
    const speedMult = session.screen === 'silence' ? 1 : session.speed;
    accumulator += dt * speedMult;
    const maxTicksPerFrame = speedMult >= 10 ? 12 : speedMult >= 3 ? 6 : 4;
    let steps = 0;
    while (accumulator >= DT && steps < maxTicksPerFrame) {
      stepOneTick();
      renderer.consumeEvents(world);
      audio.updateFromWorld(world, DT);
      accumulator -= DT;
      steps++;
    }
    if (accumulator > DT * 4) {
      accumulator = 0;
    }
  } else {
    accumulator = 0;
  }

  const shouldRenderWorld =
    inStressMode ||
    session.screen === 'landing' ||
    session.screen === 'play' ||
    session.screen === 'silence';

  canvas.style.display = shouldRenderWorld ? 'block' : 'none';

  if (shouldRenderWorld) {
    const alpha = shouldSimulate ? accumulator / DT : 1;
    const ghost = session.screen === 'play' ? input.getPlacementGhost() : null;
    const lzMarkers = session.screen === 'landing' ? input.getLandingZoneMarkers() : undefined;
    renderer.render(
      world,
      alpha,
      dt,
      ghost,
      hud.selectedStructId,
      input.hoveredDefStructId,
      lzMarkers
    );
  }

  if (session.screen === 'play' || inStressMode) {
    hud.update(world, session, fps, renderer.lastRenderMs, renderer.camera);
  }
  if (session.screen === 'play' || session.screen === 'silence') {
    feed.update(world, session.save.settings.hintsEnabled);
  }
  if (codex.isOpen()) {
    codex.sync();
    if (!simFrozenForCapture) {
      codex.animateSprites(now, session.save.settings.reduceMotion);
    }
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
