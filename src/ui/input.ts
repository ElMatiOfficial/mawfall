import type { AudioEngine } from '../audio/mixer';
import { getPlanet } from '../data/planets/index';
import { HIVE_STRUCTURES } from '../data/structures';
import type { GameSession } from '../game/stateMachine';
import type { LandingZoneMarker, PlacementGhostState } from '../render/app';
import type { Camera, Vec2 } from '../render/camera';
import {
  HiveStructId,
  MAP_H,
  MAP_W,
  StrainId,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  type HiveStructType,
} from '../sim/constants';
import {
  birthCantor,
  canPlaceStructure,
  cycleAutoRelease,
  findDefStructAt,
  findDefUnitAt,
  findHiveStructAt,
  placeStructure,
  recallAllWaves,
  releaseWave,
  setMusterPoint,
  setWaveTarget,
} from '../sim/simulation';
import type { SimWorld } from '../sim/world';
import type { CodexUI } from './codex';
import type { HudUI } from './hud';
import type { ScreensUI } from './screens';

const EDGE_PAN_MARGIN_PX = 20;
const EDGE_PAN_STRENGTH = 0.72;
const KEY_A_TAP_MAX_MS = 220;

export interface InputPlacementGhost extends PlacementGhostState {
  active: boolean;
  kind: HiveStructType;
  tileX: number;
  tileY: number;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

/**
 * Unified keyboard & mouse input controller for MAWFALL v0.1.
 * Handles camera pan/zoom, structure placement (with Shift repeat), selection,
 * wave target/muster commands, all GDD hotkeys, landing-zone picking,
 * live placement ghost validation, and defender hover picking.
 */
export class InputController {
  readonly placementGhost: InputPlacementGhost = {
    active: false,
    kind: HiveStructId.BirthingPit,
    structType: HiveStructId.BirthingPit,
    tileX: 0,
    tileY: 0,
    worldX: 0,
    worldY: 0,
    valid: false,
    footprint: 2,
    bloomRadius: 0,
    hushRadius: 0,
    gutRadius: 0,
  };

  hoveredDefStructId = -1;
  hoveredDefUnitId = -1;
  hoveredLandingZoneIdx = -1;

  private readonly canvas: HTMLCanvasElement;
  private readonly camera: Camera;
  private readonly world: SimWorld;
  private readonly session: GameSession;
  private readonly hud: HudUI;
  private readonly screens: ScreensUI | null;
  private readonly audio: AudioEngine | null;
  private readonly codex: CodexUI | null;

  private readonly keysDown = new Set<string>();
  private readonly worldScratch: Vec2 = { x: 0, y: 0 };
  private readonly lzMarkersCache: LandingZoneMarker[] = [];

  private pointerClientX = 0;
  private pointerClientY = 0;
  private pointerScreenX = 0;
  private pointerScreenY = 0;
  private pointerOverCanvas = false;
  private pointerInsideViewport = false;

  private middleDragging = false;
  private lastDragX = 0;
  private lastDragY = 0;

  private keyADownAtMs = -1;
  private keyACombinedWithPan = false;
  private destroyed = false;

  // Bound event listeners for clean teardown
  private readonly onKeyDownBound: (e: KeyboardEvent) => void;
  private readonly onKeyUpBound: (e: KeyboardEvent) => void;
  private readonly onBlurBound: () => void;
  private readonly onWheelBound: (e: WheelEvent) => void;
  private readonly onPointerDownBound: (e: PointerEvent) => void;
  private readonly onPointerMoveBound: (e: PointerEvent) => void;
  private readonly onPointerUpBound: (e: PointerEvent) => void;
  private readonly onPointerLeaveBound: () => void;
  private readonly onContextMenuBound: (e: MouseEvent) => void;
  private readonly onFirstGestureBound: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    camera: Camera,
    world: SimWorld,
    session: GameSession,
    hud: HudUI,
    screens?: ScreensUI | null,
    audio?: AudioEngine | null,
    codex?: CodexUI | null
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.world = world;
    this.session = session;
    this.hud = hud;
    this.screens = screens ?? null;
    this.audio = audio ?? null;
    this.codex = codex ?? null;

    this.onKeyDownBound = (e) => this.handleKeyDown(e);
    this.onKeyUpBound = (e) => this.handleKeyUp(e);
    this.onBlurBound = () => this.handleBlur();
    this.onWheelBound = (e) => this.handleWheel(e);
    this.onPointerDownBound = (e) => this.handlePointerDown(e);
    this.onPointerMoveBound = (e) => this.handlePointerMove(e);
    this.onPointerUpBound = (e) => this.handlePointerUp(e);
    this.onPointerLeaveBound = () => this.handlePointerLeave();
    this.onContextMenuBound = (e) => this.handleContextMenu(e);
    this.onFirstGestureBound = () => this.audio?.unlock();

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointerdown', this.onFirstGestureBound, { passive: true });
    document.addEventListener('pointerleave', this.onPointerLeaveBound);

    canvas.addEventListener('wheel', this.onWheelBound, { passive: false });
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    canvas.addEventListener('contextmenu', this.onContextMenuBound);
  }

  /**
   * Returns active PlacementGhostState for GameRenderer.render(), or null when not placing.
   */
  getPlacementGhost(): PlacementGhostState | null {
    return this.placementGhost.active ? this.placementGhost : null;
  }

  /**
   * Builds live LandingZoneMarker[] for GameRenderer during the 'landing' phase.
   */
  getLandingZoneMarkers(): readonly LandingZoneMarker[] | undefined {
    if (this.session.screen !== 'landing') return undefined;
    const planet = getPlanet(this.world.planetId);
    const zones = planet.landingZones;
    this.lzMarkersCache.length = 0;
    for (let i = 0; i < zones.length; i++) {
      const z = zones[i];
      this.lzMarkersCache.push({
        id: z.id,
        name: z.name,
        worldX: z.nx * WORLD_W,
        worldY: z.ny * WORLD_H,
        hovered: i === this.hoveredLandingZoneIdx,
        selected: i === this.session.selectedLandingZoneIdx,
        danger: z.danger,
      });
    }
    return this.lzMarkersCache;
  }

  private canControlCamera(): boolean {
    const s = this.session;
    if (s.settingsOpen || s.paused || this.codex?.isOpen()) return false;
    return s.screen === 'play' || s.screen === 'landing';
  }

  private canControlGameplay(): boolean {
    const s = this.session;
    return (
      s.screen === 'play' &&
      !s.paused &&
      !s.settingsOpen &&
      !this.codex?.isOpen() &&
      this.world.phase === 'play'
    );
  }

  private updateCanvasLocalCoords(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    this.pointerClientX = clientX;
    this.pointerClientY = clientY;
    this.pointerScreenX = clientX - rect.left;
    this.pointerScreenY = clientY - rect.top;
  }

  private handleBlur(): void {
    this.keysDown.clear();
    this.middleDragging = false;
    this.pointerOverCanvas = false;
    this.pointerInsideViewport = false;
    this.keyADownAtMs = -1;
    this.camera.setPanInput(0, 0);
  }

  private handlePointerLeave(): void {
    this.pointerOverCanvas = false;
    this.pointerInsideViewport = false;
  }

  private handleContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private handleWheel(e: WheelEvent): void {
    if (!this.canControlCamera()) return;
    e.preventDefault();
    this.updateCanvasLocalCoords(e.clientX, e.clientY);
    this.camera.zoomByWheel(e.deltaY, this.pointerScreenX, this.pointerScreenY);
  }

  private handlePointerDown(e: PointerEvent): void {
    this.audio?.unlock();
    this.updateCanvasLocalCoords(e.clientX, e.clientY);
    this.pointerOverCanvas = true;
    this.pointerInsideViewport = true;

    // Middle mouse drag -> inertial pan
    if (e.button === 1) {
      if (!this.canControlCamera()) return;
      e.preventDefault();
      this.middleDragging = true;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.canvas.setPointerCapture(e.pointerId);
      return;
    }

    const pos = this.camera.screenToWorld(this.pointerScreenX, this.pointerScreenY, this.worldScratch);

    // Landing phase: click directly on a landing zone marker on the live map
    if (this.session.screen === 'landing' && !this.session.paused && !this.session.settingsOpen) {
      if (e.button === 0) {
        const hitIdx = this.pickLandingZoneAt(pos.x, pos.y);
        if (hitIdx !== -1) {
          this.audio?.playUiClick(1.04);
          if (this.screens) {
            this.screens.selectLandingZoneIndex(hitIdx);
          } else {
            this.session.selectedLandingZoneIdx = hitIdx;
          }
        }
      }
      return;
    }

    if (!this.canControlGameplay()) return;

    // Left click: Place structure (if buildMode active) or select hive structure
    if (e.button === 0) {
      if (this.hud.buildMode !== null) {
        this.refreshPlacementGhost(pos.x, pos.y);
        const kind = this.hud.buildMode;
        const placedId = placeStructure(
          this.world,
          kind,
          this.placementGhost.tileX,
          this.placementGhost.tileY
        );
        if (placedId !== -1) {
          this.audio?.playUiClick(1.14);
          if (!e.shiftKey) {
            this.hud.setBuildMode(null);
          }
        } else {
          this.audio?.playUiClick(0.68);
        }
        return;
      }

      const hiveStructId = findHiveStructAt(this.world, pos.x, pos.y);
      this.hud.selectStructure(hiveStructId);
      if (hiveStructId >= 0) {
        this.audio?.playUiClick(1.02);
      }
      return;
    }

    // Right click: cancel build mode, Shift+Right sets muster, Right sets wave target
    if (e.button === 2) {
      e.preventDefault();
      if (this.hud.buildMode !== null) {
        this.hud.setBuildMode(null);
        this.audio?.playUiClick(0.86);
        return;
      }

      if (e.shiftKey) {
        setMusterPoint(this.world, pos.x, pos.y);
        this.audio?.playUiClick(0.95);
      } else {
        setWaveTarget(this.world, pos.x, pos.y);
        this.audio?.playUiClick(1.08);
      }
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    this.updateCanvasLocalCoords(e.clientX, e.clientY);
    this.pointerInsideViewport = true;
    this.pointerOverCanvas = e.target === this.canvas;

    if (this.middleDragging) {
      const dx = e.clientX - this.lastDragX;
      const dy = e.clientY - this.lastDragY;
      this.lastDragX = e.clientX;
      this.lastDragY = e.clientY;
      this.camera.panByScreen(dx, dy);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button === 1 && this.middleDragging) {
      this.middleDragging = false;
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (isEditableElement(e.target)) return;

    this.audio?.unlock();
    const code = e.code;

    // F3 debug telemetry overlay toggles anytime
    if (code === 'F3') {
      e.preventDefault();
      this.hud.toggleDebugOverlay();
      return;
    }

    // M toggles audio mute globally
    if (code === 'KeyM' && !e.repeat) {
      e.preventDefault();
      const nextMuted = !this.session.save.settings.muted;
      this.session.updateSettings({ muted: nextMuted });
      this.audio?.applySettings(this.session.save.settings);
      return;
    }

    // Escape / G / P modal, Codex & pause handling
    if (code === 'Escape' && !e.repeat) {
      e.preventDefault();
      if (this.session.settingsOpen) {
        this.session.setSettingsOpen(false);
        return;
      }
      if (this.codex?.isOpen()) {
        this.codex.close();
        return;
      }
      if (this.session.screen === 'play') {
        if (this.hud.buildMode !== null) {
          this.hud.setBuildMode(null);
          return;
        }
        if (this.hud.selectedStructId >= 0) {
          this.hud.selectStructure(-1);
          return;
        }
        this.session.togglePaused();
        return;
      }
      if (this.session.screen === 'landing') {
        this.session.togglePaused();
        return;
      }
      return;
    }

    // G toggles Bestiary / Field Guide Hub on Title, Galaxy Map, or during Play
    if (code === 'KeyG' && !e.repeat) {
      if (
        !this.session.settingsOpen &&
        !this.session.paused &&
        (this.session.screen === 'play' ||
          this.session.screen === 'galaxy' ||
          this.session.screen === 'title')
      ) {
        e.preventDefault();
        this.hud.setControlsOpen(false);
        const defaultTab = this.session.screen === 'play' ? 'strains' : 'all';
        this.codex?.toggle(this.codex.isOpen() ? undefined : defaultTab);
      }
      return;
    }

    // Ignore remaining hotkeys while Codex modal is open
    if (this.codex?.isOpen()) return;

    if (code === 'KeyP' && !e.repeat) {
      if (!this.session.settingsOpen && (this.session.screen === 'play' || this.session.screen === 'landing')) {
        e.preventDefault();
        this.session.togglePaused();
      }
      return;
    }

    // Ignore all gameplay/camera hotkeys while settings modal or pause is open
    if (this.session.settingsOpen || this.session.paused) return;

    // Track directional pan keys
    this.keysDown.add(code);

    // Track KeyA tap vs hold so quick tap toggles Adaptations while holding pans left cleanly
    if (code === 'KeyA' && !e.repeat) {
      this.keyADownAtMs = performance.now();
      this.keyACombinedWithPan =
        this.keysDown.has('KeyW') || this.keysDown.has('KeyS') || this.keysDown.has('KeyD');
    } else if (
      this.keyADownAtMs >= 0 &&
      (code === 'KeyW' || code === 'KeyS' || code === 'KeyD')
    ) {
      this.keyACombinedWithPan = true;
    }

    if (code === 'KeyH' && !e.repeat && this.session.screen === 'play') {
      e.preventDefault();
      const nextHints = !this.session.save.settings.hintsEnabled;
      this.session.updateSettings({ hintsEnabled: nextHints });
      return;
    }

    if (!this.canControlGameplay() || e.repeat) return;

    switch (code) {
      case 'Space': {
        e.preventDefault();
        const released = releaseWave(this.world);
        if (released > 0) {
          this.hud.triggerReleaseFlash(released);
        } else {
          this.audio?.playUiClick(0.75);
        }
        break;
      }

      case 'KeyC': {
        e.preventDefault();
        recallAllWaves(this.world);
        this.audio?.playUiClick(0.88);
        break;
      }

      case 'KeyR': {
        e.preventDefault();
        cycleAutoRelease(this.world);
        this.audio?.playUiClick(1.02);
        break;
      }

      case 'Digit1': {
        e.preventDefault();
        this.audio?.playUiClick(1.06);
        this.hud.setBuildMode(
          this.hud.buildMode === HiveStructId.BirthingPit ? null : HiveStructId.BirthingPit
        );
        break;
      }

      case 'Digit2': {
        e.preventDefault();
        this.audio?.playUiClick(1.06);
        this.hud.setBuildMode(
          this.hud.buildMode === HiveStructId.GutPool ? null : HiveStructId.GutPool
        );
        break;
      }

      case 'Digit3': {
        e.preventDefault();
        this.audio?.playUiClick(1.06);
        this.hud.setBuildMode(
          this.hud.buildMode === HiveStructId.ChoirSpire ? null : HiveStructId.ChoirSpire
        );
        break;
      }

      case 'Digit4': {
        e.preventDefault();
        if (this.world.bonuses.unlockedStrains.includes(StrainId.Cantor)) {
          if (birthCantor(this.world)) {
            this.audio?.playEvolveChime();
          } else {
            this.audio?.playUiClick(0.72);
          }
        }
        break;
      }

      case 'Equal':
      case 'NumpadAdd': {
        e.preventDefault();
        this.session.cycleSpeed(1);
        this.audio?.playUiClick(1.08);
        break;
      }

      case 'Minus':
      case 'NumpadSubtract': {
        e.preventDefault();
        this.session.cycleSpeed(-1);
        this.audio?.playUiClick(0.92);
        break;
      }

      default:
        break;
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    const code = e.code;
    this.keysDown.delete(code);

    if (code === 'KeyA' && this.keyADownAtMs >= 0) {
      const heldMs = performance.now() - this.keyADownAtMs;
      const wasCombined = this.keyACombinedWithPan;
      this.keyADownAtMs = -1;
      this.keyACombinedWithPan = false;

      if (!wasCombined && heldMs <= KEY_A_TAP_MAX_MS && this.canControlGameplay()) {
        this.hud.toggleAdaptations();
        this.audio?.playUiClick(0.98);
      }
    }
  }

  private pickLandingZoneAt(wx: number, wy: number): number {
    const planet = getPlanet(this.world.planetId);
    const hitRadius = Math.max(76, 54 / Math.max(0.25, this.camera.zoom));
    const hitR2 = hitRadius * hitRadius;
    let bestIdx = -1;
    let bestD2 = hitR2;

    for (let i = 0; i < planet.landingZones.length; i++) {
      const lz = planet.landingZones[i];
      const dx = lz.nx * WORLD_W - wx;
      const dy = lz.ny * WORLD_H - wy;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  private refreshPlacementGhost(wx: number, wy: number): void {
    const kind = this.hud.buildMode;
    if (kind === null || !this.canControlGameplay() || !this.pointerOverCanvas) {
      this.placementGhost.active = false;
      return;
    }

    const def = HIVE_STRUCTURES[kind];
    const fp = def.footprint;
    const rawTx = Math.floor(wx / TILE_SIZE - fp * 0.5 + 0.5);
    const rawTy = Math.floor(wy / TILE_SIZE - fp * 0.5 + 0.5);
    const tileX = Math.max(0, Math.min(MAP_W - fp, rawTx));
    const tileY = Math.max(0, Math.min(MAP_H - fp, rawTy));
    const valid = canPlaceStructure(this.world, kind, tileX, tileY);

    this.placementGhost.active = true;
    this.placementGhost.kind = kind;
    this.placementGhost.structType = kind;
    this.placementGhost.tileX = tileX;
    this.placementGhost.tileY = tileY;
    this.placementGhost.worldX = (tileX + fp * 0.5) * TILE_SIZE;
    this.placementGhost.worldY = (tileY + fp * 0.5) * TILE_SIZE;
    this.placementGhost.valid = valid;
    this.placementGhost.footprint = fp;
    this.placementGhost.bloomRadius = def.bloomRadius;
    this.placementGhost.hushRadius = def.hushRadius;
    this.placementGhost.gutRadius = def.gutRadius;
  }

  /**
   * Per-frame input tick: drives smooth WASD/Arrow/Edge camera pan, live placement ghost,
   * landing-zone hover, and defender hover tooltip state.
   */
  update(_dt: number): void {
    if (this.destroyed) return;

    if (!this.canControlCamera()) {
      this.camera.setPanInput(0, 0);
      this.placementGhost.active = false;
      this.hoveredDefStructId = -1;
      this.hoveredDefUnitId = -1;
      this.hoveredLandingZoneIdx = -1;
      this.hud.setHoveredDefender(-1, -1, 0, 0);
      return;
    }

    // 1. Directional keyboard pan (WASD + Arrows)
    let panX =
      (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight') ? 1 : 0) -
      (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft') ? 1 : 0);
    let panY =
      (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown') ? 1 : 0) -
      (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp') ? 1 : 0);

    // 2. Subtle screen-edge pan only while pointer is directly over the canvas (never over UI!)
    if (!this.middleDragging && this.pointerOverCanvas && this.pointerInsideViewport) {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      if (this.pointerClientX <= EDGE_PAN_MARGIN_PX) {
        panX -= EDGE_PAN_STRENGTH;
      } else if (this.pointerClientX >= vw - EDGE_PAN_MARGIN_PX) {
        panX += EDGE_PAN_STRENGTH;
      }
      if (this.pointerClientY <= EDGE_PAN_MARGIN_PX) {
        panY -= EDGE_PAN_STRENGTH;
      } else if (this.pointerClientY >= vh - EDGE_PAN_MARGIN_PX) {
        panY += EDGE_PAN_STRENGTH;
      }
    }

    this.camera.setPanInput(panX, panY);

    // 3. World cursor picking (placement ghost, landing zone hover, defender tooltip)
    if (!this.pointerOverCanvas || this.middleDragging) {
      this.placementGhost.active = false;
      this.hoveredDefStructId = -1;
      this.hoveredDefUnitId = -1;
      this.hoveredLandingZoneIdx = -1;
      this.hud.setHoveredDefender(-1, -1, this.pointerClientX, this.pointerClientY);
      return;
    }

    const pos = this.camera.screenToWorld(this.pointerScreenX, this.pointerScreenY, this.worldScratch);

    if (this.session.screen === 'landing') {
      this.placementGhost.active = false;
      this.hoveredDefStructId = -1;
      this.hoveredDefUnitId = -1;
      this.hoveredLandingZoneIdx = this.pickLandingZoneAt(pos.x, pos.y);
      this.hud.setHoveredDefender(-1, -1, this.pointerClientX, this.pointerClientY);
      return;
    }

    this.hoveredLandingZoneIdx = -1;
    this.refreshPlacementGhost(pos.x, pos.y);

    // Hover defender structure / unit when not actively placing a structure
    if (this.hud.buildMode === null && this.world.phase === 'play') {
      const defStruct = findDefStructAt(this.world, pos.x, pos.y);
      const defUnit = defStruct === -1 ? findDefUnitAt(this.world, pos.x, pos.y) : -1;
      this.hoveredDefStructId = defStruct;
      this.hoveredDefUnitId = defUnit;
      this.hud.setHoveredDefender(defStruct, defUnit, this.pointerClientX, this.pointerClientY);
    } else {
      this.hoveredDefStructId = -1;
      this.hoveredDefUnitId = -1;
      this.hud.setHoveredDefender(-1, -1, this.pointerClientX, this.pointerClientY);
    }
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointerdown', this.onFirstGestureBound);
    document.removeEventListener('pointerleave', this.onPointerLeaveBound);
    this.canvas.removeEventListener('wheel', this.onWheelBound);
    this.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
    this.canvas.removeEventListener('contextmenu', this.onContextMenuBound);
  }
}
