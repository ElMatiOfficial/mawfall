import type { AudioEngine } from '../audio/mixer';
import { ADAPTATION_COSTS, ADAPTATION_THRESHOLDS, ADAPTATION_LIST } from '../data/adaptations';
import { DEF_STRUCTURES, DEF_UNITS } from '../data/defenders';
import { getPlanet } from '../data/planets/index';
import { PIT_STRAIN_LIST, STRAINS } from '../data/strains';
import { BUILDABLE_STRUCTURES, ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import type { GameSession } from '../game/stateMachine';
import type { Camera } from '../render/camera';
import {
  BLOOM_THRESHOLD,
  DefStructId,
  DefUnitId,
  DT,
  HiveStructId,
  MAP_H,
  MAP_W,
  STRAIN_COUNT,
  StrainId,
  TerrainId,
  TILE_SIZE,
  WORLD_H,
  WORLD_W,
  type DamageKind,
  type DefStructType,
  type DefUnitType,
  type HiveStructType,
  type StrainType,
} from '../sim/constants';
import {
  birthCantor,
  canEvolveAdaptation,
  cycleAutoRelease,
  debugAddBiomass,
  debugInstantLoss,
  debugInstantWin,
  debugSpawnUnits,
  evolveAdaptation,
  getMusterCounts,
  recallAllWaves,
  releaseWave,
  setPitStrain,
  upgradeStructure,
} from '../sim/simulation';
import type { PlanetId } from '../sim/types';
import type { AutoReleaseThreshold, SimWorld } from '../sim/world';
import type { EventFeedUI } from './feed';
import {
  createDamageTypeIconSvg,
  createHiveBuildIconSvg,
  DAMAGE_TYPE_VISUALS,
  escapeHtml,
  formatBig,
  formatExact,
  formatTime,
} from './keyArt';

const MINIMAP_W = 224;
const MINIMAP_H = 140;
const MINIMAP_INTERVAL_MS = 83; // ~12 Hz

// Fast RGB lookup per TerrainId for minimap base layer
const TERRAIN_MINIMAP_RGB: Record<number, [number, number, number]> = {
  [TerrainId.Meadow]: [110, 142, 66],
  [TerrainId.Field]: [198, 172, 86],
  [TerrainId.Orchard]: [84, 122, 54],
  [TerrainId.Forest]: [56, 86, 40],
  [TerrainId.Water]: [44, 96, 146],
  [TerrainId.Soil]: [96, 72, 42],
  [TerrainId.Snow]: [206, 218, 228],
  [TerrainId.Ice]: [142, 186, 206],
  [TerrainId.Rock]: [78, 86, 98],
  [TerrainId.Taiga]: [48, 84, 68],
  [TerrainId.KrillLake]: [42, 92, 128],
  [TerrainId.Glass]: [206, 192, 152],
  [TerrainId.Dune]: [216, 198, 148],
  [TerrainId.ChimeCoral]: [196, 156, 194],
  [TerrainId.Oasis]: [46, 156, 158],
  [TerrainId.Bridge]: [146, 128, 102],
};

function formatAutoReleaseLabel(threshold: AutoReleaseThreshold): string {
  if (threshold === 0) return 'AUTO: OFF [R]';
  if (threshold >= 1000) return `AUTO: ${threshold / 1000}k [R]`;
  return `AUTO: ${threshold} [R]`;
}

interface AdaptRowRefs {
  damageType: DamageKind;
  rowEl: HTMLDivElement;
  pips: HTMLSpanElement[];
  barFill: HTMLDivElement;
  insightText: HTMLSpanElement;
  descEl: HTMLDivElement;
  evolveBtn: HTMLButtonElement;
}

/**
 * Full gameplay HUD: Top Bar (Biomass + hover breakdown, Swarm/Will, Alarm + Hush + Silo, Timer, Speed),
 * Left Build Palette, Right Dock (Muster Panel + Collapsible Adaptation Panel),
 * Bottom-Center Structure Inspector, Bottom-Right Interactive Minimap (~12 Hz),
 * Cursor-Adjacent Defender Tooltip, and F3 Telemetry/Debug Overlay.
 */
export class HudUI {
  readonly rootEl: HTMLDivElement;

  buildMode: HiveStructType | null = null;
  selectedStructId = -1;
  hoveredDefStructId = -1;
  hoveredDefUnitId = -1;
  debugVisible = false;

  private readonly audio: AudioEngine | null;
  private readonly feed: EventFeedUI | null;

  private lastWorld: SimWorld | null = null;
  private lastSession: GameSession | null = null;
  private lastCamera: Camera | null = null;
  private visible = false;

  // Top Bar refs
  private readonly biomassValEl: HTMLSpanElement;
  private readonly biomassRateEl: HTMLSpanElement;
  private readonly incAbsEl: HTMLElement;
  private readonly incOrbitEl: HTMLElement;
  private readonly incKillsEl: HTMLElement;
  private readonly incReclaimEl: HTMLElement;
  private readonly incSpendEl: HTMLElement;
  private readonly incNetEl: HTMLElement;

  private readonly swarmBoxEl: HTMLDivElement;
  private readonly swarmValEl: HTMLSpanElement;
  private readonly willBarFillEl: HTMLDivElement;

  private readonly alarmPctEl: HTMLSpanElement;
  private readonly alarmFillEl: HTMLDivElement;
  private readonly alarmHushedEl: HTMLSpanElement;
  private readonly alarmSiloEl: HTMLSpanElement;

  private readonly timerEl: HTMLSpanElement;
  private readonly timerParEl: HTMLSpanElement;
  private readonly speedBtns: Map<number, HTMLButtonElement> = new Map();
  private readonly speed10Btn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;

  // Left Build Palette refs
  private readonly buildBtns: Map<HiveStructType, HTMLButtonElement> = new Map();
  private readonly cantorBuildBtn: HTMLButtonElement;

  // Right Dock — Muster refs
  private readonly musterTotalEl: HTMLSpanElement;
  private readonly musterChipsWrap: HTMLDivElement;
  private readonly releaseBtn: HTMLButtonElement;
  private readonly autoReleaseBtn: HTMLButtonElement;
  private readonly musterCountScratch = new Int32Array(STRAIN_COUNT);
  private readonly musterChipBtns: Map<StrainType, { btn: HTMLButtonElement; countEl: HTMLSpanElement }> = new Map();
  private lastMusterUnlockedKey = '';

  // Right Dock — Adaptations refs
  private readonly adaptPanelEl: HTMLDivElement;
  private readonly adaptToggleBtn: HTMLButtonElement;
  private readonly adaptRows: AdaptRowRefs[] = [];
  private adaptationsCollapsed = false;

  // Bottom Center Inspector refs
  private readonly inspectorEl: HTMLDivElement;
  private lastInspectorKey = '';

  // Minimap refs
  private readonly minimapCanvas: HTMLCanvasElement;
  private readonly minimapCtx: CanvasRenderingContext2D | null;
  private readonly minimapStrongholdsEl: HTMLSpanElement;
  private readonly minimapBasePixels = new Uint8ClampedArray(MINIMAP_W * MINIMAP_H * 4);
  private minimapImageData: ImageData | null = null;
  private minimapTerrainPlanet: PlanetId | null = null;
  private minimapTerrainSeed = -1;
  private lastMinimapRenderMs = 0;
  private minimapDragging = false;

  // Defender Hover Tooltip refs
  private readonly tooltipEl: HTMLDivElement;
  private hoverClientX = 0;
  private hoverClientY = 0;
  private lastTooltipKey = '';

  // F3 Debug Overlay refs
  private readonly f3El: HTMLDivElement;
  private readonly f3BodyEl: HTMLDivElement;
  private readonly f3DebugBarEl: HTMLDivElement;

  constructor(
    parent: HTMLElement,
    session: GameSession,
    audio?: AudioEngine | null,
    feed?: EventFeedUI | null
  ) {
    this.lastSession = session;
    this.audio = audio ?? null;
    this.feed = feed ?? null;
    this.debugVisible = false;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'hud-layer hidden';
    this.rootEl.setAttribute('data-testid', 'hud-root');

    // -----------------------------------------------------------------------
    // 1. TOP BAR
    // -----------------------------------------------------------------------
    const topBar = document.createElement('div');
    topBar.className = 'membrane-panel hud-top-bar';
    topBar.innerHTML = `
      <div class="hud-top-group">
        <div class="hud-stat hud-stat-biomass" tabindex="0">
          <div>
            <div class="hud-stat-label">BIOMASS</div>
            <div style="display:flex;align-items:baseline;gap:6px;">
              <span class="hud-stat-val tabular" data-testid="hud-biomass" id="hud-bio-val">0</span>
              <span class="hud-income-rate tabular" id="hud-bio-rate">+0.0/s</span>
            </div>
          </div>
          <div class="membrane-panel income-popover">
            <div class="income-popover-title">Biomass Flow / sec</div>
            <div class="income-row"><span>Bloom Absorption</span><strong class="tabular" id="inc-abs">+0.0</strong></div>
            <div class="income-row"><span>Orbit Feed</span><strong class="tabular" id="inc-orbit">+2.0</strong></div>
            <div class="income-row"><span>Kills</span><strong class="tabular" id="inc-kills">+0.0</strong></div>
            <div class="income-row"><span>Reclamation</span><strong class="tabular" id="inc-reclaim">+0.0</strong></div>
            <div class="income-row spend"><span>Spawn Draw</span><strong class="tabular" id="inc-spend">−0.0</strong></div>
            <div class="income-row net"><span>Net Flow</span><strong class="tabular" id="inc-net">+0.0/s</strong></div>
          </div>
        </div>

        <div class="hud-stat hud-stat-swarm" id="hud-swarm-box">
          <div>
            <div class="hud-stat-label">SWARM / WILL</div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="hud-stat-val tabular" data-testid="hud-swarm" id="hud-swarm-val">0 / 1.5k</span>
              <div class="will-bar-wrap"><div class="will-bar-fill" id="hud-will-fill" style="width:0%;"></div></div>
            </div>
          </div>
        </div>

        <div class="hud-alarm">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:2px;">
              <span class="hud-stat-label">ALARM</span>
              <span class="font-mono tabular" style="font-size:0.78em;font-weight:600;" id="hud-alarm-pct">0%</span>
            </div>
            <div class="alarm-track">
              <div class="alarm-fill" id="hud-alarm-fill" style="width:0%;"></div>
              <div class="alarm-tick" style="left:25%;" title="25% High Alert"></div>
              <div class="alarm-tick" style="left:50%;" title="50% Dropship Reinforcements"></div>
              <div class="alarm-tick" style="left:75%;" title="75% Scorch Silos Armed"></div>
            </div>
          </div>
          <span class="alarm-hushed-badge" id="hud-alarm-hushed" title="All planetary Uplinks are jammed by Hush">◉ HUSHED</span>
          <span class="alarm-silo-warn" id="hud-alarm-silo">SILO ARMED</span>
        </div>
      </div>

      <div class="hud-top-group">
        <div class="hud-timer tabular">
          <span id="hud-timer-now">00:00</span>
          <span class="hud-timer-par" id="hud-timer-par">/ 12:00</span>
        </div>
        <div class="hud-speed-group">
          <button type="button" class="btn btn-sm speed-btn active" data-speed="1" data-testid="speed-1">1×</button>
          <button type="button" class="btn btn-sm speed-btn" data-speed="2" data-testid="speed-2">2×</button>
          <button type="button" class="btn btn-sm speed-btn" data-speed="3" data-testid="speed-3">3×</button>
          <button type="button" class="btn btn-sm speed-btn" data-speed="10" id="hud-speed-10" style="display:none;">10×</button>
        </div>
        <button type="button" class="btn btn-sm btn-icon" id="hud-btn-mute" title="Toggle Mute [M]">🔊</button>
        <button type="button" class="btn btn-sm btn-icon" id="hud-btn-settings" title="Settings">⚙</button>
        <button type="button" class="btn btn-sm btn-icon" id="hud-btn-pause" title="Pause [P]">❚❚</button>
      </div>
    `;

    this.biomassValEl = topBar.querySelector<HTMLSpanElement>('#hud-bio-val')!;
    this.biomassRateEl = topBar.querySelector<HTMLSpanElement>('#hud-bio-rate')!;
    this.incAbsEl = topBar.querySelector<HTMLElement>('#inc-abs')!;
    this.incOrbitEl = topBar.querySelector<HTMLElement>('#inc-orbit')!;
    this.incKillsEl = topBar.querySelector<HTMLElement>('#inc-kills')!;
    this.incReclaimEl = topBar.querySelector<HTMLElement>('#inc-reclaim')!;
    this.incSpendEl = topBar.querySelector<HTMLElement>('#inc-spend')!;
    this.incNetEl = topBar.querySelector<HTMLElement>('#inc-net')!;

    this.swarmBoxEl = topBar.querySelector<HTMLDivElement>('#hud-swarm-box')!;
    this.swarmValEl = topBar.querySelector<HTMLSpanElement>('#hud-swarm-val')!;
    this.willBarFillEl = topBar.querySelector<HTMLDivElement>('#hud-will-fill')!;

    this.alarmPctEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-pct')!;
    this.alarmFillEl = topBar.querySelector<HTMLDivElement>('#hud-alarm-fill')!;
    this.alarmHushedEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-hushed')!;
    this.alarmSiloEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-silo')!;

    this.timerEl = topBar.querySelector<HTMLSpanElement>('#hud-timer-now')!;
    this.timerParEl = topBar.querySelector<HTMLSpanElement>('#hud-timer-par')!;
    this.speed10Btn = topBar.querySelector<HTMLButtonElement>('#hud-speed-10')!;
    this.muteBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-mute')!;

    topBar.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      const spd = Number.parseInt(btn.dataset.speed ?? '1', 10);
      this.speedBtns.set(spd, btn);
      btn.addEventListener('click', () => {
        this.audio?.playUiClick(1.0 + spd * 0.04);
        this.lastSession?.setSpeed(spd);
      });
    });

    this.muteBtn.addEventListener('click', () => {
      if (!this.lastSession) return;
      const nextMuted = !this.lastSession.save.settings.muted;
      this.lastSession.updateSettings({ muted: nextMuted });
      this.audio?.applySettings(this.lastSession.save.settings);
    });

    topBar.querySelector('#hud-btn-settings')?.addEventListener('click', () => {
      this.audio?.playUiClick(0.95);
      this.lastSession?.setSettingsOpen(true);
    });

    topBar.querySelector('#hud-btn-pause')?.addEventListener('click', () => {
      this.audio?.playUiClick(0.92);
      this.lastSession?.togglePaused();
    });

    // -----------------------------------------------------------------------
    // 2. LEFT BUILD PALETTE
    // -----------------------------------------------------------------------
    const palette = document.createElement('div');
    palette.className = 'membrane-panel hud-build-palette';
    const palHeading = document.createElement('div');
    palHeading.className = 'palette-heading';
    palHeading.textContent = 'GROW STRUCTURE';
    palette.appendChild(palHeading);

    const buildTestIds: Partial<Record<HiveStructType, string>> = {
      [HiveStructId.BirthingPit]: 'build-pit',
      [HiveStructId.GutPool]: 'build-gut',
      [HiveStructId.ChoirSpire]: 'build-spire',
    };

    for (const def of BUILDABLE_STRUCTURES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'build-btn';
      btn.title = `${def.name} (${def.cost} B) — ${def.description}`;
      const tid = buildTestIds[def.id];
      if (tid) btn.setAttribute('data-testid', tid);

      btn.innerHTML = `
        ${createHiveBuildIconSvg(def.id, 24)}
        <div class="build-btn-info">
          <div class="build-btn-name">${escapeHtml(def.name)}</div>
          <div class="build-btn-cost tabular">${def.cost} B</div>
        </div>
        <span class="hotkey-pill">${def.hotkey ?? ''}</span>
      `;
      btn.addEventListener('click', () => {
        this.audio?.playUiClick(1.06);
        this.setBuildMode(this.buildMode === def.id ? null : def.id);
      });
      this.buildBtns.set(def.id, btn);
      palette.appendChild(btn);
    }

    const cantorDef = STRAINS[StrainId.Cantor];
    this.cantorBuildBtn = document.createElement('button');
    this.cantorBuildBtn.type = 'button';
    this.cantorBuildBtn.className = 'build-btn';
    this.cantorBuildBtn.style.display = 'none';
    this.cantorBuildBtn.setAttribute('data-testid', 'build-cantor');
    this.cantorBuildBtn.title = `Birth Cantor (${cantorDef.cost} B at Broodheart) — ${cantorDef.abilityDesc}`;
    this.cantorBuildBtn.innerHTML = `
      ${createHiveBuildIconSvg('cantor', 24)}
      <div class="build-btn-info">
        <div class="build-btn-name">Birth Cantor</div>
        <div class="build-btn-cost tabular">${cantorDef.cost} B</div>
      </div>
      <span class="hotkey-pill">4</span>
    `;
    this.cantorBuildBtn.addEventListener('click', () => {
      if (!this.lastWorld) return;
      if (birthCantor(this.lastWorld)) {
        this.audio?.playEvolveChime();
      } else {
        this.audio?.playUiClick(0.72);
      }
    });
    palette.appendChild(this.cantorBuildBtn);

    // -----------------------------------------------------------------------
    // 3. RIGHT DOCK (MUSTER PANEL + ADAPTATION PANEL)
    // -----------------------------------------------------------------------
    const rightDock = document.createElement('div');
    rightDock.className = 'hud-right-dock';

    // 3a. Muster Panel
    const musterPanel = document.createElement('div');
    musterPanel.className = 'membrane-panel muster-panel';
    musterPanel.innerHTML = `
      <div class="panel-header">
        <span class="panel-title">MUSTER TIDE</span>
        <span class="muster-total tabular" id="hud-muster-total">0 ready</span>
      </div>
      <div class="muster-chips" id="hud-muster-chips"></div>
      <button type="button" class="btn btn-primary btn-release-all" data-testid="btn-release" id="hud-btn-release">
        RELEASE ALL <span class="hotkey-pill">SPACE</span>
      </button>
      <div class="muster-controls-row">
        <button type="button" class="btn btn-sm" id="hud-btn-auto" data-testid="btn-auto-release">AUTO: OFF [R]</button>
        <button type="button" class="btn btn-sm btn-ghost" id="hud-btn-recall" data-testid="btn-recall">RECALL [C]</button>
      </div>
    `;
    this.musterTotalEl = musterPanel.querySelector<HTMLSpanElement>('#hud-muster-total')!;
    this.musterChipsWrap = musterPanel.querySelector<HTMLDivElement>('#hud-muster-chips')!;
    this.releaseBtn = musterPanel.querySelector<HTMLButtonElement>('#hud-btn-release')!;
    this.autoReleaseBtn = musterPanel.querySelector<HTMLButtonElement>('#hud-btn-auto')!;

    this.releaseBtn.addEventListener('click', () => {
      if (!this.lastWorld) return;
      const released = releaseWave(this.lastWorld);
      if (released > 0) {
        this.triggerReleaseFlash(released);
      } else {
        this.audio?.playUiClick(0.75);
      }
    });

    this.autoReleaseBtn.addEventListener('click', () => {
      if (!this.lastWorld) return;
      this.audio?.playUiClick(1.02);
      const next = cycleAutoRelease(this.lastWorld);
      this.autoReleaseBtn.textContent = formatAutoReleaseLabel(next);
    });

    musterPanel.querySelector('#hud-btn-recall')?.addEventListener('click', () => {
      if (!this.lastWorld) return;
      this.audio?.playUiClick(0.88);
      recallAllWaves(this.lastWorld);
    });

    // 3b. Adaptation Panel
    this.adaptPanelEl = document.createElement('div');
    this.adaptPanelEl.className = 'membrane-panel adapt-panel';
    this.adaptPanelEl.setAttribute('data-testid', 'adapt-panel');

    const adaptHeader = document.createElement('div');
    adaptHeader.className = 'panel-header';
    const adaptTitle = document.createElement('span');
    adaptTitle.className = 'panel-title';
    adaptTitle.textContent = 'DEATH-LEARNING';
    this.adaptToggleBtn = document.createElement('button');
    this.adaptToggleBtn.type = 'button';
    this.adaptToggleBtn.className = 'btn btn-sm btn-ghost';
    this.adaptToggleBtn.textContent = 'HIDE [A]';
    this.adaptToggleBtn.addEventListener('click', () => {
      this.audio?.playUiClick(0.96);
      this.toggleAdaptations();
    });
    adaptHeader.append(adaptTitle, this.adaptToggleBtn);

    const adaptList = document.createElement('div');
    adaptList.className = 'adapt-list';

    for (const def of ADAPTATION_LIST) {
      const rowEl = document.createElement('div');
      rowEl.className = 'adapt-row';
      rowEl.innerHTML = `
        <div class="adapt-row-top">
          <span class="adapt-name-wrap">
            ${createDamageTypeIconSvg(def.damageType, 14)}
            <span>${escapeHtml(def.name)}</span>
          </span>
          <span class="adapt-pips">
            <span class="adapt-pip">I</span>
            <span class="adapt-pip">II</span>
            <span class="adapt-pip">III</span>
          </span>
        </div>
        <div class="adapt-bar-row">
          <div class="adapt-bar"><div class="adapt-bar-fill" style="width:0%;"></div></div>
          <span class="adapt-insight-text tabular">0/${ADAPTATION_THRESHOLDS[0]}</span>
        </div>
        <div class="adapt-desc">${escapeHtml(def.sourceLabel)}: ${escapeHtml(def.rankDescs[0])}</div>
        <button type="button" class="btn btn-primary btn-evolve" data-testid="evolve-${def.key}" style="display:none;">
          EVOLVE (${ADAPTATION_COSTS[0]} B)
        </button>
      `;
      const pips = Array.from(rowEl.querySelectorAll<HTMLSpanElement>('.adapt-pip'));
      const barFill = rowEl.querySelector<HTMLDivElement>('.adapt-bar-fill')!;
      const insightText = rowEl.querySelector<HTMLSpanElement>('.adapt-insight-text')!;
      const descEl = rowEl.querySelector<HTMLDivElement>('.adapt-desc')!;
      const evolveBtn = rowEl.querySelector<HTMLButtonElement>('.btn-evolve')!;

      evolveBtn.addEventListener('click', () => {
        if (!this.lastWorld) return;
        if (evolveAdaptation(this.lastWorld, def.damageType)) {
          this.audio?.playEvolveChime();
        }
      });

      this.adaptRows.push({
        damageType: def.damageType,
        rowEl,
        pips,
        barFill,
        insightText,
        descEl,
        evolveBtn,
      });
      adaptList.appendChild(rowEl);
    }

    this.adaptPanelEl.append(adaptHeader, adaptList);
    rightDock.append(musterPanel, this.adaptPanelEl);

    // -----------------------------------------------------------------------
    // 4. BOTTOM CENTER STRUCTURE INSPECTOR
    // -----------------------------------------------------------------------
    this.inspectorEl = document.createElement('div');
    this.inspectorEl.className = 'membrane-panel hud-inspector hidden';
    this.inspectorEl.setAttribute('data-testid', 'hud-inspector');

    // -----------------------------------------------------------------------
    // 5. BOTTOM RIGHT INTERACTIVE MINIMAP
    // -----------------------------------------------------------------------
    const minimapBox = document.createElement('div');
    minimapBox.className = 'membrane-panel hud-minimap';
    minimapBox.innerHTML = `
      <div class="minimap-header">
        <span>TACTICAL MAP</span>
        <span class="font-mono" id="minimap-strongholds">3 STRONGHOLDS</span>
      </div>
    `;
    this.minimapStrongholdsEl = minimapBox.querySelector<HTMLSpanElement>('#minimap-strongholds')!;
    this.minimapCanvas = document.createElement('canvas');
    this.minimapCanvas.className = 'minimap-canvas';
    this.minimapCanvas.width = MINIMAP_W;
    this.minimapCanvas.height = MINIMAP_H;
    this.minimapCanvas.setAttribute('data-testid', 'minimap');
    this.minimapCtx = this.minimapCanvas.getContext('2d');
    if (this.minimapCtx) {
      this.minimapImageData = this.minimapCtx.createImageData(MINIMAP_W, MINIMAP_H);
    }
    minimapBox.appendChild(this.minimapCanvas);

    const panMinimapFromPointer = (ev: PointerEvent, immediate: boolean) => {
      if (!this.lastCamera) return;
      const rect = this.minimapCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
      const ny = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
      this.lastCamera.focusOn(nx * WORLD_W, ny * WORLD_H, undefined, immediate);
    };

    this.minimapCanvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.stopPropagation();
      this.minimapDragging = true;
      this.minimapCanvas.setPointerCapture(e.pointerId);
      panMinimapFromPointer(e, false);
    });
    this.minimapCanvas.addEventListener('pointermove', (e) => {
      if (!this.minimapDragging) return;
      e.stopPropagation();
      panMinimapFromPointer(e, true);
    });
    this.minimapCanvas.addEventListener('pointerup', (e) => {
      if (!this.minimapDragging) return;
      this.minimapDragging = false;
      if (this.minimapCanvas.hasPointerCapture(e.pointerId)) {
        this.minimapCanvas.releasePointerCapture(e.pointerId);
      }
    });
    this.minimapCanvas.addEventListener('pointercancel', () => {
      this.minimapDragging = false;
    });

    // -----------------------------------------------------------------------
    // 6. FLOATING DEFENDER TOOLTIP
    // -----------------------------------------------------------------------
    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'membrane-panel defender-tooltip hidden';
    this.tooltipEl.setAttribute('data-testid', 'defender-tooltip');

    // -----------------------------------------------------------------------
    // 7. F3 DEBUG OVERLAY & QUICK DEBUG BAR
    // -----------------------------------------------------------------------
    this.f3El = document.createElement('div');
    this.f3El.className = this.debugVisible ? 'f3-overlay' : 'f3-overlay hidden';
    this.f3El.setAttribute('data-testid', 'f3-overlay');

    this.f3BodyEl = document.createElement('div');
    this.f3DebugBarEl = document.createElement('div');
    this.f3DebugBarEl.className = 'f3-debug-bar';
    this.f3DebugBarEl.innerHTML = `
      <button type="button" class="btn btn-sm btn-acid" id="dbg-bio">+1,000 B</button>
      <button type="button" class="btn btn-sm" id="dbg-skit">+500 Skitterlings</button>
      <button type="button" class="btn btn-sm btn-primary" id="dbg-win">Instant Win</button>
      <button type="button" class="btn btn-sm btn-danger" id="dbg-loss">Instant Loss</button>
      <button type="button" class="btn btn-sm" id="dbg-10x">10× Speed</button>
    `;

    this.f3DebugBarEl.querySelector('#dbg-bio')?.addEventListener('click', () => {
      if (this.lastWorld) debugAddBiomass(this.lastWorld, 1000);
    });
    this.f3DebugBarEl.querySelector('#dbg-skit')?.addEventListener('click', () => {
      if (this.lastWorld) debugSpawnUnits(this.lastWorld, StrainId.Skitterling, 500);
    });
    this.f3DebugBarEl.querySelector('#dbg-win')?.addEventListener('click', () => {
      if (this.lastWorld) debugInstantWin(this.lastWorld);
    });
    this.f3DebugBarEl.querySelector('#dbg-loss')?.addEventListener('click', () => {
      if (this.lastWorld) debugInstantLoss(this.lastWorld);
    });
    this.f3DebugBarEl.querySelector('#dbg-10x')?.addEventListener('click', () => {
      this.lastSession?.setSpeed(10);
    });

    this.f3El.append(this.f3BodyEl, this.f3DebugBarEl);

    this.rootEl.append(
      topBar,
      palette,
      rightDock,
      this.inspectorEl,
      minimapBox,
      this.tooltipEl
    );
    parent.append(this.rootEl, this.f3El);
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    this.rootEl.classList.toggle('hidden', !visible);
    this.f3El.classList.toggle('hidden', !visible || !this.debugVisible);
    if (!visible) {
      this.buildMode = null;
      this.selectedStructId = -1;
      this.hoveredDefStructId = -1;
      this.hoveredDefUnitId = -1;
      this.tooltipEl.classList.add('hidden');
      this.inspectorEl.classList.add('hidden');
    }
  }

  setBuildMode(kind: HiveStructType | null): void {
    this.buildMode = kind;
    for (const [k, btn] of this.buildBtns) {
      btn.classList.toggle('active', kind === k);
    }
    if (kind !== null) {
      this.selectStructure(-1);
    }
  }

  selectStructure(id: number): void {
    this.selectedStructId = id;
    if (id >= 0) {
      this.buildMode = null;
      for (const [, btn] of this.buildBtns) {
        btn.classList.remove('active');
      }
    }
    this.lastInspectorKey = '';
  }

  setHoveredDefender(defStructId: number, defUnitId: number, clientX: number, clientY: number): void {
    this.hoveredDefStructId = defStructId;
    this.hoveredDefUnitId = defUnitId;
    this.hoverClientX = clientX;
    this.hoverClientY = clientY;
  }

  toggleAdaptations(): void {
    this.adaptationsCollapsed = !this.adaptationsCollapsed;
    this.adaptPanelEl.classList.toggle('collapsed', this.adaptationsCollapsed);
    this.adaptToggleBtn.textContent = this.adaptationsCollapsed ? 'SHOW [A]' : 'HIDE [A]';
  }

  setDebugVisible(visible: boolean): void {
    this.debugVisible = visible;
    this.f3El.classList.toggle('hidden', !this.visible || !this.debugVisible);
  }

  toggleDebugOverlay(): void {
    this.setDebugVisible(!this.debugVisible);
  }

  triggerReleaseFlash(count: number): void {
    if (count <= 0) return;
    this.feed?.triggerReleaseBanner(count);
    this.audio?.playReleaseSwell(count);
  }

  invalidateMinimapTerrain(): void {
    this.minimapTerrainPlanet = null;
    this.minimapTerrainSeed = -1;
    this.lastMinimapRenderMs = 0;
  }

  /**
   * Updates HUD metrics, buttons, inspector, tooltips, minimap (~12 Hz), and F3 overlay.
   */
  update(world: SimWorld, session: GameSession, fps: number, renderMs: number, camera: Camera): void {
    this.lastWorld = world;
    this.lastSession = session;
    this.lastCamera = camera;

    // F3 telemetry overlay can stay visible across screens when toggled on
    if (this.debugVisible) {
      this.updateF3Overlay(world, session, fps, renderMs, camera);
    }

    if (!this.visible) return;

    this.updateTopBar(world, session);
    this.updateBuildPalette(world);
    this.updateMusterPanel(world);
    this.updateAdaptationPanel(world);
    this.updateInspector(world);
    this.updateDefenderTooltip(world);

    const nowMs = performance.now();
    if (nowMs - this.lastMinimapRenderMs >= MINIMAP_INTERVAL_MS) {
      this.lastMinimapRenderMs = nowMs;
      this.renderMinimap(world, camera);
    }
  }

  private updateTopBar(world: SimWorld, session: GameSession): void {
    const inc = world.stats.income;
    const net = inc.totalPerSec - inc.spendRatePerSec;

    this.biomassValEl.textContent = formatBig(world.biomass);
    const rateSign = net >= -0.05 ? '+' : '−';
    this.biomassRateEl.textContent = `${rateSign}${Math.abs(net).toFixed(1)}/s`;
    this.biomassRateEl.classList.toggle('negative', net < -0.05);

    this.incAbsEl.textContent = `+${inc.absorptionPerSec.toFixed(1)}`;
    this.incOrbitEl.textContent = `+${inc.orbitPerSec.toFixed(1)}`;
    this.incKillsEl.textContent = `+${inc.killsRecentPerSec.toFixed(1)}`;
    this.incReclaimEl.textContent = `+${inc.reclamationRecentPerSec.toFixed(1)}`;
    this.incSpendEl.textContent = `−${inc.spendRatePerSec.toFixed(1)}`;
    this.incNetEl.textContent = `${rateSign}${Math.abs(net).toFixed(1)}/s`;

    // Swarm / Will
    const willCap = Math.max(1, world.willCap);
    const willPct = Math.min(100, (world.willUsed / willCap) * 100);
    this.swarmValEl.textContent = `${formatBig(world.willUsed)} / ${formatBig(world.willCap)}`;
    this.willBarFillEl.style.width = `${willPct.toFixed(1)}%`;
    this.swarmBoxEl.classList.toggle('at-cap', world.willUsed >= world.willCap && world.willCap > 0);

    // Alarm + Hush + Silo
    const alarmClamped = Math.max(0, Math.min(100, world.alarm));
    this.alarmPctEl.textContent = `${Math.floor(alarmClamped)}%`;
    this.alarmFillEl.style.width = `${alarmClamped.toFixed(1)}%`;

    const allHushed = world.totalUplinks > 0 && world.unJammedUplinks === 0;
    this.alarmHushedEl.classList.toggle('active', allHushed);

    const siloActive = alarmClamped >= 75;
    this.alarmSiloEl.classList.toggle('active', siloActive);
    if (siloActive) {
      if (alarmClamped >= 100 && world.siloCountdownSec >= 0) {
        this.alarmSiloEl.textContent = `SCORCH ${Math.ceil(world.siloCountdownSec)}s`;
      } else {
        this.alarmSiloEl.textContent = 'SILOS ARMED';
      }
    }

    // Timer vs Par
    const planet = getPlanet(world.planetId);
    this.timerEl.textContent = formatTime(world.tick * DT);
    this.timerParEl.textContent = `/ ${formatTime(planet.parSeconds)}`;

    // Speed buttons & mute icon
    this.speed10Btn.style.display = session.debugEnabled ? '' : 'none';
    for (const [spd, btn] of this.speedBtns) {
      btn.classList.toggle('active', session.speed === spd);
    }
    this.muteBtn.textContent = session.save.settings.muted ? '🔇' : '🔊';
  }

  private updateBuildPalette(world: SimWorld): void {
    for (const def of BUILDABLE_STRUCTURES) {
      const btn = this.buildBtns.get(def.id);
      if (!btn) continue;
      const canAfford = world.biomass >= def.cost;
      btn.classList.toggle('unaffordable', !canAfford);
      btn.classList.toggle('active', this.buildMode === def.id);
    }

    const cantorUnlocked = world.bonuses.unlockedStrains.includes(StrainId.Cantor);
    this.cantorBuildBtn.style.display = cantorUnlocked ? '' : 'none';
    if (cantorUnlocked) {
      const liveCantors = this.countLiveCantors(world);
      const canBirth =
        world.biomass >= STRAINS[StrainId.Cantor].cost && liveCantors < world.bonuses.maxCantors;
      this.cantorBuildBtn.classList.toggle('unaffordable', !canBirth);
    }
  }

  private countLiveCantors(world: SimWorld): number {
    let n = 0;
    const h = world.hive;
    const list = h.activeList;
    const str = h.strain;
    for (let i = 0; i < h.activeCount; i++) {
      if (str[list[i]] === StrainId.Cantor) n++;
    }
    return n;
  }

  private updateMusterPanel(world: SimWorld): void {
    const unlocked = world.bonuses.unlockedStrains;
    const unlockedKey = unlocked.join(',');
    if (unlockedKey !== this.lastMusterUnlockedKey) {
      this.lastMusterUnlockedKey = unlockedKey;
      this.musterChipsWrap.innerHTML = '';
      this.musterChipBtns.clear();

      for (const st of unlocked) {
        const def = STRAINS[st];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'strain-chip';
        btn.title = `Click to release only ${def.name}s`;
        const nameSpan = document.createElement('span');
        nameSpan.textContent = def.name;
        const countEl = document.createElement('span');
        countEl.className = 'strain-chip-count tabular';
        countEl.textContent = '0';
        btn.append(nameSpan, countEl);
        btn.addEventListener('click', () => {
          if (!this.lastWorld) return;
          const released = releaseWave(this.lastWorld, st);
          if (released > 0) {
            this.triggerReleaseFlash(released);
          }
        });
        this.musterChipBtns.set(st, { btn, countEl });
        this.musterChipsWrap.appendChild(btn);
      }
    }

    const totalMustered = getMusterCounts(world, this.musterCountScratch);
    this.musterTotalEl.textContent = `${formatBig(totalMustered)} ready`;
    this.releaseBtn.disabled = totalMustered <= 0;
    this.releaseBtn.classList.toggle('ready', totalMustered >= 50);

    for (const [st, refs] of this.musterChipBtns) {
      const cnt = this.musterCountScratch[st];
      refs.countEl.textContent = formatBig(cnt);
      refs.btn.disabled = cnt <= 0;
    }

    const autoText = formatAutoReleaseLabel(world.autoReleaseThreshold);
    if (this.autoReleaseBtn.textContent !== autoText) {
      this.autoReleaseBtn.textContent = autoText;
    }
  }

  private updateAdaptationPanel(world: SimWorld): void {
    let anyReady = false;

    for (let i = 0; i < this.adaptRows.length; i++) {
      const row = this.adaptRows[i];
      const def = ADAPTATION_LIST[i];
      const rank = world.adaptationRank[row.damageType];
      const insight = Math.floor(world.insight[row.damageType]);
      const maxed = rank >= 3;
      const threshold = maxed ? ADAPTATION_THRESHOLDS[2] : ADAPTATION_THRESHOLDS[rank];
      const cost = maxed ? 0 : ADAPTATION_COSTS[rank];
      const canEvolve = canEvolveAdaptation(world, row.damageType);
      if (canEvolve) anyReady = true;

      for (let p = 0; p < 3; p++) {
        row.pips[p].classList.toggle('filled', p < rank);
      }

      const pct = maxed ? 100 : Math.min(100, (insight / threshold) * 100);
      row.barFill.style.width = `${pct.toFixed(1)}%`;
      row.insightText.textContent = maxed ? 'MAX' : `${formatBig(insight)}/${formatBig(threshold)}`;
      row.descEl.textContent = maxed
        ? def.rankDescs[2]
        : `${def.sourceLabel}: ${def.rankDescs[rank]}`;

      row.rowEl.classList.toggle('evolve-ready', canEvolve);
      row.evolveBtn.style.display = canEvolve ? '' : 'none';
      if (canEvolve) {
        row.evolveBtn.textContent = `EVOLVE RANK ${rank + 1} (${cost} B)`;
      }
    }

    this.adaptPanelEl.classList.toggle('has-ready', anyReady);
  }

  private updateInspector(world: SimWorld): void {
    const id = this.selectedStructId;
    const hs = world.hiveStructs;
    if (id < 0 || id >= hs.capacity || hs.alive[id] === 0) {
      if (this.selectedStructId !== -1) this.selectedStructId = -1;
      if (!this.inspectorEl.classList.contains('hidden')) {
        this.inspectorEl.classList.add('hidden');
        this.lastInspectorKey = '';
      }
      return;
    }

    const kind = hs.kind[id] as HiveStructType;
    const def = HIVE_STRUCTURES[kind];
    const hp = Math.ceil(hs.hp[id]);
    const maxHp = Math.max(1, Math.ceil(hs.maxHp[id]));
    const upgraded = hs.upgraded[id] > 0;
    const spawnStrain = hs.spawnStrain[id] as StrainType;
    const canAffordUpgrade =
      !upgraded && def.upgradeCost !== undefined && world.biomass >= def.upgradeCost;
    const cantorUnlocked = world.bonuses.unlockedStrains.includes(StrainId.Cantor);
    const liveCantors = kind === HiveStructId.Broodheart && cantorUnlocked ? this.countLiveCantors(world) : 0;
    const canBirthCantor =
      kind === HiveStructId.Broodheart &&
      cantorUnlocked &&
      liveCantors < world.bonuses.maxCantors &&
      world.biomass >= STRAINS[StrainId.Cantor].cost;

    const key = [
      id,
      kind,
      upgraded ? 1 : 0,
      spawnStrain,
      canAffordUpgrade ? 1 : 0,
      liveCantors,
      canBirthCantor ? 1 : 0,
      world.bonuses.unlockedStrains.join(','),
    ].join('|');

    if (key !== this.lastInspectorKey) {
      this.lastInspectorKey = key;
      const displayName = upgraded && def.upgradeName ? def.upgradeName : def.name;

      let pitPickerHtml = '';
      if (kind === HiveStructId.BirthingPit) {
        const chips = PIT_STRAIN_LIST.filter((s) => world.bonuses.unlockedStrains.includes(s.id))
          .map(
            (s) => `
              <button
                type="button"
                class="pit-strain-btn ${spawnStrain === s.id ? 'active' : ''}"
                data-pit-strain="${s.id}"
                title="${escapeHtml(s.role)} (${s.cost} B · batch ${s.batch} / ${s.interval}s) — ${escapeHtml(s.abilityDesc)}"
              >
                ${escapeHtml(s.name)} <span style="opacity:0.72;">${s.cost}B</span>
              </button>
            `
          )
          .join('');
        pitPickerHtml = `<div class="inspector-strains">${chips}</div>`;
      }

      let actionHtml = '';
      if (!upgraded && def.upgradeName && def.upgradeCost !== undefined) {
        actionHtml = `
          <div class="inspector-actions">
            <span class="inspector-desc">${escapeHtml(def.upgradeDesc ?? '')}</span>
            <button type="button" class="btn btn-sm btn-acid" id="insp-upgrade" ${canAffordUpgrade ? '' : 'disabled'}>
              ${escapeHtml(def.upgradeName)} · ${def.upgradeCost} B
            </button>
          </div>
        `;
      } else if (kind === HiveStructId.Broodheart && cantorUnlocked) {
        const cantorCost = STRAINS[StrainId.Cantor].cost;
        actionHtml = `
          <div class="inspector-actions">
            <span class="inspector-desc">Cantors active: ${liveCantors}/${world.bonuses.maxCantors} · Mobile Hush & Dirge aura</span>
            <button type="button" class="btn btn-sm btn-primary" id="insp-cantor" ${canBirthCantor ? '' : 'disabled'}>
              BIRTH CANTOR · ${cantorCost} B
            </button>
          </div>
        `;
      }

      this.inspectorEl.innerHTML = `
        <div class="inspector-top">
          <div class="inspector-title-group">
            ${createHiveBuildIconSvg(kind, 22)}
            <span class="inspector-name">${escapeHtml(displayName)}</span>
            ${upgraded ? '<span class="inspector-badge">UPGRADED</span>' : ''}
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <span class="font-mono tabular" id="insp-hp-text" style="font-size:0.8em;color:var(--text-secondary);">HP ${hp}/${maxHp} · ARM ${def.armor}</span>
            <button type="button" class="btn btn-sm btn-ghost" id="insp-close">✕</button>
          </div>
        </div>
        <div class="inspector-hp-bar"><div class="inspector-hp-fill" id="insp-hp-fill" style="width:${((hp / maxHp) * 100).toFixed(1)}%;"></div></div>
        <div class="inspector-desc">${escapeHtml(def.description)}</div>
        ${pitPickerHtml}
        ${actionHtml}
      `;

      this.inspectorEl.querySelector('#insp-close')?.addEventListener('click', () => {
        this.audio?.playUiClick(0.9);
        this.selectStructure(-1);
      });

      this.inspectorEl.querySelectorAll<HTMLButtonElement>('[data-pit-strain]').forEach((btn) => {
        const st = Number.parseInt(btn.dataset.pitStrain ?? '0', 10) as StrainType;
        btn.addEventListener('click', () => {
          if (this.lastWorld && setPitStrain(this.lastWorld, id, st)) {
            this.audio?.playUiClick(1.08);
            this.lastInspectorKey = '';
          }
        });
      });

      this.inspectorEl.querySelector('#insp-upgrade')?.addEventListener('click', () => {
        if (this.lastWorld && upgradeStructure(this.lastWorld, id)) {
          this.audio?.playEvolveChime();
          this.lastInspectorKey = '';
        }
      });

      this.inspectorEl.querySelector('#insp-cantor')?.addEventListener('click', () => {
        if (this.lastWorld && birthCantor(this.lastWorld)) {
          this.audio?.playEvolveChime();
          this.lastInspectorKey = '';
        }
      });

      this.inspectorEl.classList.remove('hidden');
    } else {
      // Lightweight live HP refresh without tearing down DOM buttons
      const hpText = this.inspectorEl.querySelector<HTMLSpanElement>('#insp-hp-text');
      const hpFill = this.inspectorEl.querySelector<HTMLDivElement>('#insp-hp-fill');
      if (hpText) hpText.textContent = `HP ${hp}/${maxHp} · ARM ${def.armor}`;
      if (hpFill) hpFill.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100)).toFixed(1)}%`;
    }
  }

  private updateDefenderTooltip(world: SimWorld): void {
    const sid = this.hoveredDefStructId;
    const uid = this.hoveredDefUnitId;

    const ds = world.defStructs;
    const du = world.defUnits;
    const validStruct = sid >= 0 && sid < ds.capacity && ds.alive[sid] === 1;
    const validUnit = !validStruct && uid >= 0 && uid < du.capacity && du.alive[uid] === 1;

    if (!validStruct && !validUnit) {
      if (!this.tooltipEl.classList.contains('hidden')) {
        this.tooltipEl.classList.add('hidden');
        this.lastTooltipKey = '';
      }
      return;
    }

    let html = '';
    let key = '';

    if (validStruct) {
      const kind = ds.kind[sid] as DefStructType;
      const def = DEF_STRUCTURES[kind];
      const hp = Math.ceil(ds.hp[sid]);
      const maxHp = Math.ceil(ds.maxHp[sid]);
      const effArmor = Math.round(ds.armor[sid] + ds.armorMod[sid]);
      const customLabel = ds.labels[sid];
      const title = customLabel ? `${customLabel} (${def.name})` : def.name;
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];
      const jammed = ds.jammed[sid] > 0;
      const shielded = ds.shielded[sid] > 0;

      key = `s:${sid}:${hp}:${effArmor}:${jammed ? 1 : 0}:${shielded ? 1 : 0}`;
      if (key !== this.lastTooltipKey) {
        const statusTags: string[] = [];
        if (jammed) statusTags.push('<span class="comms-static-tag">HUSHED</span>');
        if (shielded) {
          statusTags.push(
            '<span class="dmg-badge" style="color:#7FD4FF;border-color:rgba(127,212,255,0.5);">SHIELDED −75%</span>'
          );
        }
        html = `
          <div class="tooltip-header">
            <span class="tooltip-name">${escapeHtml(title)}</span>
            <span class="dmg-badge" style="color:${dmgVis.color};">
              ${createDamageTypeIconSvg(def.damageType, 13)}
              <span>${dmgVis.label}</span>
            </span>
          </div>
          <div class="tooltip-stats tabular">
            <span>HP ${hp}/${maxHp}</span>
            <span>ARM ${effArmor}${ds.armorMod[sid] < 0 ? ' (corroded)' : ''}</span>
            ${def.range > 0 ? `<span>RNG ${def.range}px</span>` : ''}
            <span>+${def.biomass} B</span>
          </div>
          ${statusTags.length > 0 ? `<div style="display:flex;gap:5px;">${statusTags.join('')}</div>` : ''}
          <div class="tooltip-threat">${escapeHtml(def.threat)}</div>
        `;
      }
    } else if (validUnit) {
      const kind = du.kind[uid] as DefUnitType;
      const def = DEF_UNITS[kind];
      const hp = Math.ceil(du.hp[uid]);
      const maxHp = Math.ceil(du.maxHp[uid]);
      const effArmor = Math.round(def.armor + du.armorMod[uid]);
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];

      key = `u:${uid}:${hp}:${effArmor}`;
      if (key !== this.lastTooltipKey) {
        html = `
          <div class="tooltip-header">
            <span class="tooltip-name">${escapeHtml(def.name)}</span>
            <span class="dmg-badge" style="color:${dmgVis.color};">
              ${createDamageTypeIconSvg(def.damageType, 13)}
              <span>${def.isFauna ? 'Fauna' : dmgVis.label}</span>
            </span>
          </div>
          <div class="tooltip-stats tabular">
            <span>HP ${hp}/${maxHp}</span>
            <span>ARM ${effArmor}</span>
            ${def.range > 0 ? `<span>RNG ${def.range}px</span>` : ''}
            <span>+${def.biomass} B</span>
          </div>
          <div class="tooltip-threat">${escapeHtml(def.threat)}</div>
        `;
      }
    }

    if (key !== this.lastTooltipKey && html) {
      this.lastTooltipKey = key;
      this.tooltipEl.innerHTML = html;
    }

    this.tooltipEl.classList.remove('hidden');

    // Clamp tooltip inside viewport
    const margin = 16;
    const tipW = this.tooltipEl.offsetWidth || 260;
    const tipH = this.tooltipEl.offsetHeight || 110;
    let left = this.hoverClientX + 18;
    let top = this.hoverClientY + 14;
    if (left + tipW + margin > window.innerWidth) {
      left = Math.max(margin, this.hoverClientX - tipW - 18);
    }
    if (top + tipH + margin > window.innerHeight) {
      top = Math.max(margin, this.hoverClientY - tipH - 14);
    }
    this.tooltipEl.style.left = `${Math.round(left)}px`;
    this.tooltipEl.style.top = `${Math.round(top)}px`;
  }

  private bakeMinimapTerrain(world: SimWorld): void {
    this.minimapTerrainPlanet = world.planetId;
    this.minimapTerrainSeed = world.seed;
    const terrain = world.terrain;
    const base = this.minimapBasePixels;
    const isVitrine = world.planetId === 'vitrine';

    for (let py = 0; py < MINIMAP_H; py++) {
      const ty = Math.min(MAP_H - 1, ((py * MAP_H) / MINIMAP_H) | 0);
      const row = ty * MAP_W;
      for (let px = 0; px < MINIMAP_W; px++) {
        const tx = Math.min(MAP_W - 1, ((px * MAP_W) / MINIMAP_W) | 0);
        const t = terrain[row + tx];
        const rgb = TERRAIN_MINIMAP_RGB[t] ?? [90, 100, 90];
        const out = (py * MINIMAP_W + px) << 2;
        if (isVitrine && t === TerrainId.Rock) {
          base[out] = 132;
          base[out + 1] = 110;
          base[out + 2] = 158;
        } else {
          base[out] = rgb[0];
          base[out + 1] = rgb[1];
          base[out + 2] = rgb[2];
        }
        base[out + 3] = 255;
      }
    }
  }

  private renderMinimap(world: SimWorld, camera: Camera): void {
    const ctx = this.minimapCtx;
    const img = this.minimapImageData;
    if (!ctx || !img) return;

    if (this.minimapTerrainPlanet !== world.planetId || this.minimapTerrainSeed !== world.seed) {
      this.bakeMinimapTerrain(world);
    }

    const shRem = world.strongholdsRemaining;
    this.minimapStrongholdsEl.textContent = `${shRem} STRONGHOLD${shRem === 1 ? '' : 'S'}`;

    // 1. Copy base terrain pixels & blend Bloom / Ash
    const data = img.data;
    const base = this.minimapBasePixels;
    const bloom = world.bloom;
    const ash = world.ashTimer;

    for (let py = 0; py < MINIMAP_H; py++) {
      const ty = Math.min(MAP_H - 1, ((py * MAP_H) / MINIMAP_H) | 0);
      const row = ty * MAP_W;
      for (let px = 0; px < MINIMAP_W; px++) {
        const tx = Math.min(MAP_W - 1, ((px * MAP_W) / MINIMAP_W) | 0);
        const idx = row + tx;
        const out = (py * MINIMAP_W + px) << 2;
        let r = base[out];
        let g = base[out + 1];
        let b = base[out + 2];

        if (ash[idx] > 0) {
          r = 52;
          g = 42;
          b = 40;
        } else if (bloom[idx] >= BLOOM_THRESHOLD) {
          // Dark hive teal-magenta bloom carpet
          r = (r * 0.25 + 98) | 0;
          g = (g * 0.25 + 26) | 0;
          b = (b * 0.25 + 78) | 0;
        }
        data[out] = r;
        data[out + 1] = g;
        data[out + 2] = b;
        data[out + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    const sx = MINIMAP_W / WORLD_W;
    const sy = MINIMAP_H / WORLD_H;

    // 2. Hush rings (Choir Spires & Cantors)
    ctx.strokeStyle = 'rgba(255, 46, 136, 0.48)';
    ctx.lineWidth = 1;
    const hs = world.hiveStructs;
    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      if (hs.kind[id] === HiveStructId.ChoirSpire) {
        const tiles =
          hs.upgraded[id] > 0
            ? ECONOMY_CONFIG.resonantSpireHushRadius
            : HIVE_STRUCTURES[HiveStructId.ChoirSpire].hushRadius;
        ctx.beginPath();
        ctx.arc(hs.x[id] * sx, hs.y[id] * sy, tiles * TILE_SIZE * sx, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 3. Hive unit density dots (strided so 25k units stay instantaneous)
    const hive = world.hive;
    const hCount = hive.activeCount;
    const stride = hCount > 3000 ? ((hCount / 2200) | 0) : 1;
    ctx.fillStyle = 'rgba(255, 92, 168, 0.85)';
    for (let i = 0; i < hCount; i += stride) {
      const id = hive.activeList[i];
      const mx = hive.x[id] * sx;
      const my = hive.y[id] * sy;
      if (hive.strain[id] === StrainId.Cantor) {
        ctx.fillStyle = '#FFC2DD';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
        ctx.strokeStyle = 'rgba(255, 194, 221, 0.55)';
        ctx.beginPath();
        ctx.arc(mx, my, (STRAINS[StrainId.Cantor].hushRadiusTiles ?? 12) * TILE_SIZE * sx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 92, 168, 0.85)';
      } else {
        ctx.fillRect(mx, my, 1.4, 1.4);
      }
    }

    // 4. Hive structures
    for (let i = 0; i < hs.activeCount; i++) {
      const id = hs.activeList[i];
      const mx = hs.x[id] * sx;
      const my = hs.y[id] * sy;
      const k = hs.kind[id];
      if (k === HiveStructId.Broodheart) {
        ctx.fillStyle = '#FFC2DD';
        ctx.fillRect(mx - 3, my - 3, 6, 6);
        ctx.strokeStyle = '#FF2E88';
        ctx.strokeRect(mx - 3.5, my - 3.5, 7, 7);
      } else if (k === HiveStructId.GutPool) {
        ctx.fillStyle = '#D7FF3A';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      } else {
        ctx.fillStyle = '#FF2E88';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    }

    // 5. Defender structures
    const ds = world.defStructs;
    for (let i = 0; i < ds.activeCount; i++) {
      const id = ds.activeList[i];
      const mx = ds.x[id] * sx;
      const my = ds.y[id] * sy;
      const k = ds.kind[id];
      if (k === DefStructId.Stronghold) {
        ctx.fillStyle = '#FFB020';
        ctx.fillRect(mx - 3.5, my - 3.5, 7, 7);
        ctx.strokeStyle = '#FF3B4E';
        ctx.strokeRect(mx - 4, my - 4, 8, 8);
      } else if (k === DefStructId.ScorchSilo) {
        ctx.fillStyle = '#FF455B';
        ctx.fillRect(mx - 2.5, my - 2.5, 5, 5);
      } else if (k === DefStructId.Uplink) {
        ctx.fillStyle = ds.jammed[id] > 0 ? '#FF2E88' : '#7FD4FF';
        ctx.fillRect(mx - 2, my - 2, 4, 4);
      } else if (k === DefStructId.Rampart || k === DefStructId.Gate) {
        ctx.fillStyle = '#9AA3AF';
        ctx.fillRect(mx - 1, my - 1, 2, 2);
      } else {
        ctx.fillStyle = '#FFD15C';
        ctx.fillRect(mx - 1.5, my - 1.5, 3, 3);
      }
    }

    // 6. Defender units (compact amber dots)
    const du = world.defUnits;
    ctx.fillStyle = '#FFF0B0';
    for (let i = 0; i < du.activeCount; i++) {
      const id = du.activeList[i];
      if (du.kind[id] === DefUnitId.Gracer) continue;
      ctx.fillRect(du.x[id] * sx, du.y[id] * sy, 1.5, 1.5);
    }

    // 7. Muster point (magenta ring + dot) & Wave Target reticle (bright crosshair)
    if (world.phase === 'play' || world.phase === 'silence') {
      const mmx = world.musterX * sx;
      const mmy = world.musterY * sy;
      ctx.fillStyle = '#FF2E88';
      ctx.beginPath();
      ctx.arc(mmx, mmy, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFC2DD';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(mmx, mmy, 5, 0, Math.PI * 2);
      ctx.stroke();

      const tx = world.targetX * sx;
      const ty = world.targetY * sy;
      ctx.strokeStyle = '#FFF6D5';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tx - 5, ty);
      ctx.lineTo(tx + 5, ty);
      ctx.moveTo(tx, ty - 5);
      ctx.lineTo(tx, ty + 5);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 8. White Camera Viewport Box
    const b = camera.getVisibleBounds();
    const vx = Math.max(0, b.minX * sx);
    const vy = Math.max(0, b.minY * sy);
    const vw = Math.min(MINIMAP_W - vx, (b.maxX - b.minX) * sx);
    const vh = Math.min(MINIMAP_H - vy, (b.maxY - b.minY) * sy);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 1.25;
    ctx.strokeRect(vx, vy, Math.max(4, vw), Math.max(4, vh));
  }

  private updateF3Overlay(
    world: SimWorld,
    session: GameSession,
    fps: number,
    renderMs: number,
    camera: Camera
  ): void {
    const t = world.getTelemetry();
    this.f3BodyEl.innerHTML = [
      `<b>MAWFALL F3 TELEMETRY</b> · ${world.planetId.toUpperCase()} (${world.phase}) · seed=${world.seed}`,
      `FPS: ${fps.toFixed(1)} | Sim: ${t.lastSimMs.toFixed(2)} ms | Render: ${renderMs.toFixed(2)} ms | Speed: ${session.speed}×`,
      `Hive: ${formatExact(t.hiveCount)} (Peak ${formatExact(t.peakSwarm)}) | Def: ${t.defUnitCount} | HiveStr: ${t.hiveStructCount} | DefStr: ${t.defStructCount}`,
      `Flow Cache: ${t.flowCacheHits} hits / ${t.flowCacheMisses} misses | Zoom: ${camera.zoom.toFixed(2)}× | Time: ${formatTime(t.simTimeSec)}`,
    ].join('<br/>');

    this.f3DebugBarEl.style.display = session.debugEnabled ? 'flex' : 'none';
  }

  destroy(): void {
    this.rootEl.remove();
    this.f3El.remove();
  }
}
