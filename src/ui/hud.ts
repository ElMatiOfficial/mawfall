import type { AudioEngine } from '../audio/mixer';
import { ADAPTATION_LIST } from '../data/adaptations';
import { DEF_STRUCTURES, DEF_UNITS } from '../data/defenders';
import {
  getAdaptationName,
  getAdaptationRankDesc,
  getControlsList,
  getDamageTypeLabel,
  getDefStructName,
  getDefStructThreat,
  getDefUnitName,
  getDefUnitThreat,
  getHiveStructDesc,
  getHiveStructName,
  getHiveStructShortName,
  getHiveStructUpgradeDesc,
  getHiveStructUpgradeName,
  getLanguage,
  getPlanetText,
  getStrainAbility,
  getStrainName,
  getStrainRole,
  getTutorialStep,
  onLanguageChange,
  t,
  TUTORIAL_STEP_COUNT,
  type I18nKey,
} from '../data/i18n';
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
  canUpgradeStructureType,
  cycleAutoRelease,
  debugAddBiomass,
  debugInstantLoss,
  debugInstantWin,
  debugSpawnUnits,
  evolveAdaptation,
  getAdaptationCost,
  getAdaptationThreshold,
  getMusterCounts,
  isStructureTypeUpgraded,
  recallAllWaves,
  releaseWave,
  setPitStrain,
  upgradeStructureType,
} from '../sim/simulation';
import type { PlanetId } from '../sim/types';
import type { AutoReleaseThreshold, SimWorld } from '../sim/world';
import type { CodexTab } from './codex';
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
  if (threshold === 0) return t('hud.autoOff');
  const val = threshold >= 1000 ? `${threshold / 1000}k` : String(threshold);
  return t('hud.autoValue', { val });
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

interface BuildBtnRefs {
  btn: HTMLButtonElement;
  nameEl: HTMLDivElement;
  costEl: HTMLDivElement;
  upgradeBtn: HTMLButtonElement;
  lastUpgradeState: string;
}

const EVOLVED_BADGE_KEYS: Partial<Record<HiveStructType, I18nKey>> = {
  [HiveStructId.BirthingPit]: 'hud.evolvedBadge.birthing_pit',
  [HiveStructId.GutPool]: 'hud.evolvedBadge.gut_pool',
  [HiveStructId.ChoirSpire]: 'hud.evolvedBadge.choir_spire',
};

interface AdaptRowRefs {
  damageType: DamageKind;
  rowEl: HTMLDivElement;
  nameEl: HTMLSpanElement;
  pips: HTMLSpanElement[];
  barFill: HTMLDivElement;
  insightText: HTMLSpanElement;
  evolveBtn: HTMLButtonElement;
  lastTitle: string;
}

/**
 * Full gameplay HUD: Top Bar (Biomass + hover breakdown, Swarm/Will, Alarm + Hush + Silo, Timer, Speed,
 * ? Controls popover), Interactive 7-step Tutorial Banner + pulsing HUD highlights,
 * Compact Left Build Palette, Right Dock (Muster Panel + Compact Adaptation Panel),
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
  controlsOpen = false;

  private readonly audio: AudioEngine | null;
  private readonly feed: EventFeedUI | null;
  private readonly onOpenCodex: ((tab?: CodexTab) => void) | null;

  private lastWorld: SimWorld | null = null;
  private lastSession: GameSession | null = null;
  private lastCamera: Camera | null = null;
  private visible = false;

  // Top Bar refs
  private readonly biomassLabelEl: HTMLDivElement;
  private readonly biomassValEl: HTMLSpanElement;
  private readonly biomassRateEl: HTMLSpanElement;
  private readonly incomeTitleEl: HTMLDivElement;
  private readonly incAbsLabelEl: HTMLSpanElement;
  private readonly incOrbitLabelEl: HTMLSpanElement;
  private readonly incKillsLabelEl: HTMLSpanElement;
  private readonly incReclaimLabelEl: HTMLSpanElement;
  private readonly incSpendLabelEl: HTMLSpanElement;
  private readonly incNetLabelEl: HTMLSpanElement;
  private readonly incAbsEl: HTMLElement;
  private readonly incOrbitEl: HTMLElement;
  private readonly incKillsEl: HTMLElement;
  private readonly incReclaimEl: HTMLElement;
  private readonly incSpendEl: HTMLElement;
  private readonly incNetEl: HTMLElement;

  private readonly swarmBoxEl: HTMLDivElement;
  private readonly swarmLabelEl: HTMLDivElement;
  private readonly swarmValEl: HTMLSpanElement;
  private readonly willBarFillEl: HTMLDivElement;

  private readonly alarmLabelEl: HTMLSpanElement;
  private readonly alarmPctEl: HTMLSpanElement;
  private readonly alarmFillEl: HTMLDivElement;
  private readonly alarmTick25El: HTMLDivElement;
  private readonly alarmTick50El: HTMLDivElement;
  private readonly alarmTick75El: HTMLDivElement;
  private readonly alarmHushedEl: HTMLSpanElement;
  private readonly alarmSiloEl: HTMLSpanElement;

  private readonly timerEl: HTMLSpanElement;
  private readonly timerParEl: HTMLSpanElement;
  private readonly speedBtns: Map<number, HTMLButtonElement> = new Map();
  private readonly speed10Btn: HTMLButtonElement;
  private readonly codexBtn: HTMLButtonElement;
  private readonly controlsBtn: HTMLButtonElement;
  private readonly controlsPopoverEl: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly settingsBtn: HTMLButtonElement;
  private readonly pauseBtn: HTMLButtonElement;

  // Tutorial Banner refs
  private readonly tutorialBannerEl: HTMLDivElement;
  private readonly tutorialStepBadgeEl: HTMLSpanElement;
  private readonly tutorialTitleEl: HTMLSpanElement;
  private readonly tutorialPips: HTMLSpanElement[] = [];
  private readonly tutorialHotkeyEl: HTMLSpanElement;
  private readonly tutorialSkipBtn: HTMLButtonElement;
  private readonly tutorialInstructionEl: HTMLDivElement;
  private lastTutorialKey = '';

  // Left Build Palette refs
  private readonly palHeadingEl: HTMLDivElement;
  private readonly buildBtns: Map<HiveStructType, BuildBtnRefs> = new Map();
  private readonly cantorBuildBtn: HTMLButtonElement;
  private readonly cantorNameEl: HTMLDivElement;
  private readonly cantorCostEl: HTMLDivElement;

  // Right Dock — Muster refs
  private readonly musterTitleEl: HTMLSpanElement;
  private readonly musterTotalEl: HTMLSpanElement;
  private readonly musterChipsWrap: HTMLDivElement;
  private readonly releaseBtn: HTMLButtonElement;
  private readonly autoReleaseBtn: HTMLButtonElement;
  private readonly recallBtn: HTMLButtonElement;
  private readonly musterCountScratch = new Int32Array(STRAIN_COUNT);
  private readonly musterChipBtns: Map<
    StrainType,
    { btn: HTMLButtonElement; nameEl: HTMLSpanElement; countEl: HTMLSpanElement }
  > = new Map();
  private lastMusterUnlockedKey = '';

  // Right Dock — Adaptations refs
  private readonly adaptPanelEl: HTMLDivElement;
  private readonly adaptTitleEl: HTMLSpanElement;
  private readonly adaptToggleBtn: HTMLButtonElement;
  private readonly adaptRows: AdaptRowRefs[] = [];
  private adaptationsCollapsed = false;

  // Bottom Center Inspector refs
  private readonly inspectorEl: HTMLDivElement;
  private lastInspectorKey = '';

  // Minimap refs
  private readonly minimapTitleEl: HTMLSpanElement;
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

  // Lifecycle listeners
  private readonly unsubLanguage: () => void;
  private readonly onDocPointerDownBound: (e: PointerEvent) => void;
  private readonly onWindowKeyDownBound: (e: KeyboardEvent) => void;

  constructor(
    parent: HTMLElement,
    session: GameSession,
    audio?: AudioEngine | null,
    feed?: EventFeedUI | null,
    onOpenCodex?: (tab?: CodexTab) => void
  ) {
    this.lastSession = session;
    this.audio = audio ?? null;
    this.feed = feed ?? null;
    this.onOpenCodex = onOpenCodex ?? null;
    this.debugVisible = false;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'hud-layer hidden';
    this.rootEl.setAttribute('data-testid', 'hud-root');

    // -----------------------------------------------------------------------
    // 1. TOP BAR + FLOATING CONTROLS POPOVER
    // -----------------------------------------------------------------------
    const topBar = document.createElement('div');
    topBar.className = 'membrane-panel hud-top-bar';
    topBar.innerHTML = `
      <div class="hud-top-group">
        <div class="hud-stat hud-stat-biomass" tabindex="0">
          <div>
            <div class="hud-stat-label" id="hud-bio-label"></div>
            <div style="display:flex;align-items:baseline;gap:6px;">
              <span class="hud-stat-val tabular" data-testid="hud-biomass" id="hud-bio-val">0</span>
              <span class="hud-income-rate tabular" id="hud-bio-rate">+0.0/s</span>
            </div>
          </div>
          <div class="membrane-panel income-popover">
            <div class="income-popover-title" id="inc-title"></div>
            <div class="income-row"><span id="inc-abs-lbl"></span><strong class="tabular" id="inc-abs">+0.0</strong></div>
            <div class="income-row"><span id="inc-orbit-lbl"></span><strong class="tabular" id="inc-orbit">+2.0</strong></div>
            <div class="income-row"><span id="inc-kills-lbl"></span><strong class="tabular" id="inc-kills">+0.0</strong></div>
            <div class="income-row"><span id="inc-reclaim-lbl"></span><strong class="tabular" id="inc-reclaim">+0.0</strong></div>
            <div class="income-row spend"><span id="inc-spend-lbl"></span><strong class="tabular" id="inc-spend">−0.0</strong></div>
            <div class="income-row net"><span id="inc-net-lbl"></span><strong class="tabular" id="inc-net">+0.0/s</strong></div>
          </div>
        </div>

        <div class="hud-stat hud-stat-swarm" id="hud-swarm-box">
          <div>
            <div class="hud-stat-label" id="hud-swarm-label"></div>
            <div style="display:flex;align-items:center;gap:8px;">
              <span class="hud-stat-val tabular" data-testid="hud-swarm" id="hud-swarm-val">0 / 1.5k</span>
              <div class="will-bar-wrap"><div class="will-bar-fill" id="hud-will-fill" style="width:0%;"></div></div>
            </div>
          </div>
        </div>

        <div class="hud-alarm">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:2px;">
              <span class="hud-stat-label" id="hud-alarm-label"></span>
              <span class="font-mono tabular" style="font-size:0.78em;font-weight:600;" id="hud-alarm-pct">0%</span>
            </div>
            <div class="alarm-track">
              <div class="alarm-fill" id="hud-alarm-fill" style="width:0%;"></div>
              <div class="alarm-tick" id="hud-alarm-t25" style="left:25%;"></div>
              <div class="alarm-tick" id="hud-alarm-t50" style="left:50%;"></div>
              <div class="alarm-tick" id="hud-alarm-t75" style="left:75%;"></div>
            </div>
          </div>
          <span class="alarm-hushed-badge" id="hud-alarm-hushed"></span>
          <span class="alarm-silo-warn" id="hud-alarm-silo"></span>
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
        <div class="hud-icon-cluster">
          <button type="button" class="btn btn-sm btn-codex" id="hud-btn-codex" data-testid="btn-codex"></button>
          <button type="button" class="btn btn-sm btn-icon" id="hud-btn-controls" data-testid="btn-controls" aria-expanded="false">?</button>
          <button type="button" class="btn btn-sm btn-icon" id="hud-btn-mute">🔊</button>
          <button type="button" class="btn btn-sm btn-icon" id="hud-btn-settings">⚙</button>
          <button type="button" class="btn btn-sm btn-icon" id="hud-btn-pause">❚❚</button>
        </div>
      </div>
    `;

    this.controlsPopoverEl = document.createElement('div');
    this.controlsPopoverEl.className = 'membrane-panel controls-popover hidden';
    this.controlsPopoverEl.setAttribute('data-testid', 'controls-popover');
    this.controlsPopoverEl.setAttribute('role', 'dialog');
    topBar.appendChild(this.controlsPopoverEl);

    this.biomassLabelEl = topBar.querySelector<HTMLDivElement>('#hud-bio-label')!;
    this.biomassValEl = topBar.querySelector<HTMLSpanElement>('#hud-bio-val')!;
    this.biomassRateEl = topBar.querySelector<HTMLSpanElement>('#hud-bio-rate')!;
    this.incomeTitleEl = topBar.querySelector<HTMLDivElement>('#inc-title')!;
    this.incAbsLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-abs-lbl')!;
    this.incOrbitLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-orbit-lbl')!;
    this.incKillsLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-kills-lbl')!;
    this.incReclaimLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-reclaim-lbl')!;
    this.incSpendLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-spend-lbl')!;
    this.incNetLabelEl = topBar.querySelector<HTMLSpanElement>('#inc-net-lbl')!;
    this.incAbsEl = topBar.querySelector<HTMLElement>('#inc-abs')!;
    this.incOrbitEl = topBar.querySelector<HTMLElement>('#inc-orbit')!;
    this.incKillsEl = topBar.querySelector<HTMLElement>('#inc-kills')!;
    this.incReclaimEl = topBar.querySelector<HTMLElement>('#inc-reclaim')!;
    this.incSpendEl = topBar.querySelector<HTMLElement>('#inc-spend')!;
    this.incNetEl = topBar.querySelector<HTMLElement>('#inc-net')!;

    this.swarmBoxEl = topBar.querySelector<HTMLDivElement>('#hud-swarm-box')!;
    this.swarmLabelEl = topBar.querySelector<HTMLDivElement>('#hud-swarm-label')!;
    this.swarmValEl = topBar.querySelector<HTMLSpanElement>('#hud-swarm-val')!;
    this.willBarFillEl = topBar.querySelector<HTMLDivElement>('#hud-will-fill')!;

    this.alarmLabelEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-label')!;
    this.alarmPctEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-pct')!;
    this.alarmFillEl = topBar.querySelector<HTMLDivElement>('#hud-alarm-fill')!;
    this.alarmTick25El = topBar.querySelector<HTMLDivElement>('#hud-alarm-t25')!;
    this.alarmTick50El = topBar.querySelector<HTMLDivElement>('#hud-alarm-t50')!;
    this.alarmTick75El = topBar.querySelector<HTMLDivElement>('#hud-alarm-t75')!;
    this.alarmHushedEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-hushed')!;
    this.alarmSiloEl = topBar.querySelector<HTMLSpanElement>('#hud-alarm-silo')!;

    this.timerEl = topBar.querySelector<HTMLSpanElement>('#hud-timer-now')!;
    this.timerParEl = topBar.querySelector<HTMLSpanElement>('#hud-timer-par')!;
    this.speed10Btn = topBar.querySelector<HTMLButtonElement>('#hud-speed-10')!;
    this.codexBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-codex')!;
    this.controlsBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-controls')!;
    this.muteBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-mute')!;
    this.settingsBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-settings')!;
    this.pauseBtn = topBar.querySelector<HTMLButtonElement>('#hud-btn-pause')!;

    topBar.querySelectorAll<HTMLButtonElement>('.speed-btn').forEach((btn) => {
      const spd = Number.parseInt(btn.dataset.speed ?? '1', 10);
      this.speedBtns.set(spd, btn);
      btn.addEventListener('click', () => {
        this.audio?.playUiClick(1.0 + spd * 0.04);
        this.lastSession?.setSpeed(spd);
      });
    });

    this.codexBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setControlsOpen(false);
      this.onOpenCodex?.();
    });

    this.controlsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.audio?.playUiClick(this.controlsOpen ? 0.92 : 1.04);
      this.toggleControlsPopover();
    });

    this.muteBtn.addEventListener('click', () => {
      if (!this.lastSession) return;
      const nextMuted = !this.lastSession.save.settings.muted;
      this.lastSession.updateSettings({ muted: nextMuted });
      this.audio?.applySettings(this.lastSession.save.settings);
    });

    this.settingsBtn.addEventListener('click', () => {
      this.setControlsOpen(false);
      this.audio?.playUiClick(0.95);
      this.lastSession?.setSettingsOpen(true);
    });

    this.pauseBtn.addEventListener('click', () => {
      this.setControlsOpen(false);
      this.audio?.playUiClick(0.92);
      this.lastSession?.togglePaused();
    });

    // -----------------------------------------------------------------------
    // 1b. INTERACTIVE 7-STEP TUTORIAL BANNER (TOP-CENTER)
    // -----------------------------------------------------------------------
    this.tutorialBannerEl = document.createElement('div');
    this.tutorialBannerEl.className = 'tutorial-banner hidden';
    this.tutorialBannerEl.setAttribute('data-testid', 'tutorial-banner');

    const tutTop = document.createElement('div');
    tutTop.className = 'tutorial-banner-top';

    const tutLeft = document.createElement('div');
    tutLeft.className = 'tutorial-banner-left';

    this.tutorialStepBadgeEl = document.createElement('span');
    this.tutorialStepBadgeEl.className = 'tutorial-step-badge tabular';
    this.tutorialStepBadgeEl.textContent = `1/${TUTORIAL_STEP_COUNT}`;

    this.tutorialTitleEl = document.createElement('span');
    this.tutorialTitleEl.className = 'tutorial-title';

    const tutPipsWrap = document.createElement('div');
    tutPipsWrap.className = 'tutorial-pips';
    tutPipsWrap.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < TUTORIAL_STEP_COUNT; i++) {
      const pip = document.createElement('span');
      pip.className = 'tutorial-pip';
      this.tutorialPips.push(pip);
      tutPipsWrap.appendChild(pip);
    }

    tutLeft.append(this.tutorialStepBadgeEl, this.tutorialTitleEl, tutPipsWrap);

    const tutRight = document.createElement('div');
    tutRight.className = 'tutorial-banner-right';

    this.tutorialHotkeyEl = document.createElement('span');
    this.tutorialHotkeyEl.className = 'hotkey-pill tutorial-hotkey';

    this.tutorialSkipBtn = document.createElement('button');
    this.tutorialSkipBtn.type = 'button';
    this.tutorialSkipBtn.className = 'btn btn-sm btn-ghost tutorial-skip-btn';
    this.tutorialSkipBtn.setAttribute('data-testid', 'btn-tutorial-skip');
    this.tutorialSkipBtn.addEventListener('click', () => {
      this.audio?.playUiClick(0.92);
      this.setBuildMode(null);
      this.selectStructure(-1);
      this.setControlsOpen(false);
      this.lastSession?.goGalaxy();
    });

    tutRight.append(this.tutorialHotkeyEl, this.tutorialSkipBtn);
    tutTop.append(tutLeft, tutRight);

    this.tutorialInstructionEl = document.createElement('div');
    this.tutorialInstructionEl.className = 'tutorial-instruction';

    this.tutorialBannerEl.append(tutTop, this.tutorialInstructionEl);

    // -----------------------------------------------------------------------
    // 2. COMPACT LEFT BUILD PALETTE
    // -----------------------------------------------------------------------
    const palette = document.createElement('div');
    palette.className = 'membrane-panel hud-build-palette';
    this.palHeadingEl = document.createElement('div');
    this.palHeadingEl.className = 'palette-heading';
    palette.appendChild(this.palHeadingEl);

    const buildTestIds: Partial<Record<HiveStructType, string>> = {
      [HiveStructId.BirthingPit]: 'build-pit',
      [HiveStructId.GutPool]: 'build-gut',
      [HiveStructId.ChoirSpire]: 'build-spire',
    };

    const buildDataAttrs: Partial<Record<HiveStructType, string>> = {
      [HiveStructId.BirthingPit]: 'birthing_pit',
      [HiveStructId.GutPool]: 'gut_pool',
      [HiveStructId.ChoirSpire]: 'choir_spire',
    };

    for (const def of BUILDABLE_STRUCTURES) {
      const slot = document.createElement('div');
      slot.className = 'build-slot';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'build-btn';
      const tid = buildTestIds[def.id];
      if (tid) btn.setAttribute('data-testid', tid);
      const dataBuild = buildDataAttrs[def.id];
      if (dataBuild) btn.setAttribute('data-build', dataBuild);

      btn.innerHTML = `
        ${createHiveBuildIconSvg(def.id, 20)}
        <div class="build-btn-info">
          <div class="build-btn-name"></div>
          <div class="build-btn-cost tabular"></div>
        </div>
        <span class="hotkey-pill">${def.hotkey ?? ''}</span>
      `;
      const nameEl = btn.querySelector<HTMLDivElement>('.build-btn-name')!;
      const costEl = btn.querySelector<HTMLDivElement>('.build-btn-cost')!;

      btn.addEventListener('click', () => {
        this.audio?.playUiClick(1.06);
        this.setBuildMode(this.buildMode === def.id ? null : def.id);
      });

      const upgradeBtn = document.createElement('button');
      upgradeBtn.type = 'button';
      upgradeBtn.className = 'build-upgrade-btn tabular';
      upgradeBtn.setAttribute('data-testid', `upgrade-all-${def.key}`);
      upgradeBtn.disabled = true;
      upgradeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!this.lastWorld) return;
        if (upgradeStructureType(this.lastWorld, def.id)) {
          this.audio?.playEvolveChime();
          this.lastInspectorKey = '';
          this.updateBuildPalette(this.lastWorld);
          this.updateInspector(this.lastWorld);
        } else {
          this.audio?.playUiClick(0.72);
        }
      });

      slot.append(btn, upgradeBtn);
      this.buildBtns.set(def.id, { btn, nameEl, costEl, upgradeBtn, lastUpgradeState: '' });
      palette.appendChild(slot);
    }

    this.cantorBuildBtn = document.createElement('button');
    this.cantorBuildBtn.type = 'button';
    this.cantorBuildBtn.className = 'build-btn';
    this.cantorBuildBtn.style.display = 'none';
    this.cantorBuildBtn.setAttribute('data-testid', 'build-cantor');
    this.cantorBuildBtn.setAttribute('data-build', 'cantor');
    this.cantorBuildBtn.innerHTML = `
      ${createHiveBuildIconSvg('cantor', 22)}
      <div class="build-btn-info">
        <div class="build-btn-name"></div>
        <div class="build-btn-cost tabular"></div>
      </div>
      <span class="hotkey-pill">4</span>
    `;
    this.cantorNameEl = this.cantorBuildBtn.querySelector<HTMLDivElement>('.build-btn-name')!;
    this.cantorCostEl = this.cantorBuildBtn.querySelector<HTMLDivElement>('.build-btn-cost')!;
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
    // 3. RIGHT DOCK (MUSTER PANEL + COMPACT ADAPTATION PANEL)
    // -----------------------------------------------------------------------
    const rightDock = document.createElement('div');
    rightDock.className = 'hud-right-dock';

    // 3a. Muster Panel
    const musterPanel = document.createElement('div');
    musterPanel.className = 'membrane-panel muster-panel';
    musterPanel.innerHTML = `
      <div class="panel-header">
        <span class="panel-title" id="hud-muster-title"></span>
        <span class="muster-total tabular" id="hud-muster-total">0</span>
      </div>
      <div class="muster-chips" id="hud-muster-chips"></div>
      <button type="button" class="btn btn-primary btn-release-all" data-testid="btn-release" id="hud-btn-release"></button>
      <div class="muster-controls-row">
        <button type="button" class="btn btn-sm" id="hud-btn-auto" data-testid="btn-auto-release"></button>
        <button type="button" class="btn btn-sm btn-ghost" id="hud-btn-recall" data-testid="btn-recall"></button>
      </div>
    `;
    this.musterTitleEl = musterPanel.querySelector<HTMLSpanElement>('#hud-muster-title')!;
    this.musterTotalEl = musterPanel.querySelector<HTMLSpanElement>('#hud-muster-total')!;
    this.musterChipsWrap = musterPanel.querySelector<HTMLDivElement>('#hud-muster-chips')!;
    this.releaseBtn = musterPanel.querySelector<HTMLButtonElement>('#hud-btn-release')!;
    this.autoReleaseBtn = musterPanel.querySelector<HTMLButtonElement>('#hud-btn-auto')!;
    this.recallBtn = musterPanel.querySelector<HTMLButtonElement>('#hud-btn-recall')!;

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

    this.recallBtn.addEventListener('click', () => {
      if (!this.lastWorld) return;
      this.audio?.playUiClick(0.88);
      recallAllWaves(this.lastWorld);
    });

    // 3b. Compact Adaptation Panel (all 5 visible above minimap with zero scrolling)
    this.adaptPanelEl = document.createElement('div');
    this.adaptPanelEl.className = 'membrane-panel adapt-panel';
    this.adaptPanelEl.setAttribute('data-testid', 'adapt-panel');

    const adaptHeader = document.createElement('div');
    adaptHeader.className = 'panel-header';
    this.adaptTitleEl = document.createElement('span');
    this.adaptTitleEl.className = 'panel-title';
    this.adaptToggleBtn = document.createElement('button');
    this.adaptToggleBtn.type = 'button';
    this.adaptToggleBtn.className = 'btn btn-sm btn-ghost';
    this.adaptToggleBtn.addEventListener('click', () => {
      this.audio?.playUiClick(0.96);
      this.toggleAdaptations();
    });
    adaptHeader.append(this.adaptTitleEl, this.adaptToggleBtn);

    const adaptList = document.createElement('div');
    adaptList.className = 'adapt-list';

    for (const def of ADAPTATION_LIST) {
      const rowEl = document.createElement('div');
      rowEl.className = 'adapt-row';
      rowEl.innerHTML = `
        <div class="adapt-row-top">
          <span class="adapt-name-wrap">
            ${createDamageTypeIconSvg(def.damageType, 13)}
            <span class="adapt-name-text"></span>
          </span>
          <span class="adapt-pips">
            <span class="adapt-pip">I</span>
            <span class="adapt-pip">II</span>
            <span class="adapt-pip">III</span>
          </span>
        </div>
        <div class="adapt-bar-row">
          <div class="adapt-bar"><div class="adapt-bar-fill" style="width:0%;"></div></div>
          <span class="adapt-insight-text tabular">0/150</span>
        </div>
        <button type="button" class="btn btn-primary btn-evolve" data-testid="evolve-${def.key}" style="display:none;"></button>
      `;
      const nameEl = rowEl.querySelector<HTMLSpanElement>('.adapt-name-text')!;
      const pips = Array.from(rowEl.querySelectorAll<HTMLSpanElement>('.adapt-pip'));
      const barFill = rowEl.querySelector<HTMLDivElement>('.adapt-bar-fill')!;
      const insightText = rowEl.querySelector<HTMLSpanElement>('.adapt-insight-text')!;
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
        nameEl,
        pips,
        barFill,
        insightText,
        evolveBtn,
        lastTitle: '',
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
        <span id="minimap-title"></span>
        <span class="font-mono" id="minimap-strongholds"></span>
      </div>
    `;
    this.minimapTitleEl = minimapBox.querySelector<HTMLSpanElement>('#minimap-title')!;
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
      this.tutorialBannerEl,
      palette,
      rightDock,
      this.inspectorEl,
      minimapBox,
      this.tooltipEl
    );
    parent.append(this.rootEl, this.f3El);

    // Global click-outside & Esc/? listeners for Controls Popover
    this.onDocPointerDownBound = (e: PointerEvent) => {
      if (!this.controlsOpen) return;
      const target = e.target as Node | null;
      if (
        target &&
        (this.controlsPopoverEl.contains(target) || this.controlsBtn.contains(target))
      ) {
        return;
      }
      this.setControlsOpen(false);
    };

    this.onWindowKeyDownBound = (e: KeyboardEvent) => {
      if (!this.visible) return;
      if (e.code === 'Escape' && this.controlsOpen) {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.setControlsOpen(false);
        return;
      }
      if (
        e.key === '?' &&
        !e.repeat &&
        !isEditableTarget(e.target) &&
        !this.lastSession?.settingsOpen &&
        !this.lastSession?.paused
      ) {
        e.preventDefault();
        this.audio?.playUiClick(this.controlsOpen ? 0.92 : 1.04);
        this.toggleControlsPopover();
      }
    };

    document.addEventListener('pointerdown', this.onDocPointerDownBound);
    window.addEventListener('keydown', this.onWindowKeyDownBound);

    this.unsubLanguage = onLanguageChange(() => this.applyLanguage());
    this.applyLanguage();
  }

  private renderControlsPopover(): void {
    const items = getControlsList();
    const rowsHtml = items
      .map(
        (item) => `
          <div class="control-row">
            <span class="hotkey-pill">${escapeHtml(item.key)}</span>
            <span class="control-label">${escapeHtml(item.label)}</span>
          </div>
        `
      )
      .join('');

    this.controlsPopoverEl.innerHTML = `
      <div class="controls-popover-header">
        <div>
          <span class="controls-popover-title">${escapeHtml(t('controls.title'))}</span>
          <span class="controls-popover-sub">${escapeHtml(t('controls.subtitle'))}</span>
        </div>
        <button type="button" class="btn btn-sm btn-ghost controls-close-btn" id="hud-controls-close" aria-label="${escapeHtml(t('common.close'))}">✕</button>
      </div>
      <div class="controls-grid">${rowsHtml}</div>
      <div class="controls-popover-footer">${escapeHtml(t('controls.closeHint'))}</div>
    `;

    this.controlsPopoverEl.querySelector('#hud-controls-close')?.addEventListener('click', () => {
      this.audio?.playUiClick(0.9);
      this.setControlsOpen(false);
    });
  }

  private applyLanguage(): void {
    const unitB = t('common.biomassUnit');

    // Top Bar static labels & tooltips
    this.biomassLabelEl.textContent = t('hud.biomass');
    this.incomeTitleEl.textContent = t('hud.biomassFlow');
    this.incAbsLabelEl.textContent = t('hud.incAbsorption');
    this.incOrbitLabelEl.textContent = t('hud.incOrbit');
    this.incKillsLabelEl.textContent = t('hud.incKills');
    this.incReclaimLabelEl.textContent = t('hud.incReclaim');
    this.incSpendLabelEl.textContent = t('hud.incSpend');
    this.incNetLabelEl.textContent = t('hud.incNet');

    this.swarmLabelEl.textContent = t('hud.swarmWill');
    this.alarmLabelEl.textContent = t('hud.alarm');
    this.alarmTick25El.title = t('hud.alarmTick25');
    this.alarmTick50El.title = t('hud.alarmTick50');
    this.alarmTick75El.title = t('hud.alarmTick75');
    this.alarmHushedEl.textContent = t('hud.hushed');
    this.alarmHushedEl.title = t('hud.hushedTitle');
    this.alarmSiloEl.textContent = t('hud.siloArmed');

    this.codexBtn.innerHTML = `${escapeHtml(t('codex.btn'))} <span class="hotkey-pill">G</span>`;
    this.codexBtn.title = t('hud.codexTitle');
    this.controlsBtn.title = t('hud.controlsTitle');
    this.muteBtn.title = t('hud.muteTitle');
    this.settingsBtn.title = t('hud.settingsTitle');
    this.pauseBtn.title = t('hud.pauseTitle');
    this.renderControlsPopover();

    // Left Build Palette
    this.palHeadingEl.textContent = t('hud.growStructure');
    for (const def of BUILDABLE_STRUCTURES) {
      const refs = this.buildBtns.get(def.id);
      if (!refs) continue;
      refs.nameEl.textContent = getHiveStructShortName(def.id);
      refs.costEl.textContent = `${def.cost} ${unitB}`;
      refs.btn.title = `${getHiveStructName(def.id)} (${def.cost} ${unitB}) — ${getHiveStructDesc(def.id)}`;
      refs.upgradeBtn.title = `${getHiveStructUpgradeName(def.id)} — ${getHiveStructUpgradeDesc(def.id)}`;
      refs.upgradeBtn.textContent = t('hud.upgradeAll', { cost: def.upgradeCost ?? 0 });
      refs.lastUpgradeState = '';
    }
    const cantorDef = STRAINS[StrainId.Cantor];
    this.cantorNameEl.textContent = t('hud.cantorShort');
    this.cantorCostEl.textContent = `${cantorDef.cost} ${unitB}`;
    this.cantorBuildBtn.title = `${t('hud.birthCantor')} (${cantorDef.cost} ${unitB}) — ${getStrainAbility(StrainId.Cantor)}`;

    // Right Dock — Muster Panel
    this.musterTitleEl.textContent = t('hud.musterTitle');
    this.releaseBtn.innerHTML = `${escapeHtml(t('hud.releaseAll'))} <span class="hotkey-pill">${escapeHtml(t('tutorial.step.2.hotkey'))}</span>`;
    this.recallBtn.textContent = t('hud.recall');
    const autoThreshold = this.lastWorld?.autoReleaseThreshold ?? 0;
    this.autoReleaseBtn.textContent = formatAutoReleaseLabel(autoThreshold);
    for (const [st, refs] of this.musterChipBtns) {
      const sName = getStrainName(st);
      refs.nameEl.textContent = sName;
      refs.btn.title = t('hud.releaseOnly', { strain: sName });
    }
    this.lastMusterUnlockedKey = '';

    // Right Dock — Adaptation Panel
    this.adaptTitleEl.textContent = t('hud.adaptTitle');
    this.adaptToggleBtn.textContent = this.adaptationsCollapsed
      ? t('hud.showAdapt')
      : t('hud.hideAdapt');
    for (const row of this.adaptRows) {
      row.nameEl.textContent = getAdaptationName(row.damageType);
      row.lastTitle = '';
    }

    // Minimap header
    this.minimapTitleEl.textContent = t('hud.tacticalMap');
    const shRem = this.lastWorld?.strongholdsRemaining ?? 3;
    this.minimapStrongholdsEl.textContent =
      shRem === 1 ? t('hud.strongholdsOne') : t('hud.strongholdsMany', { count: shRem });

    // Tutorial skip button & invalidate dynamic caches
    this.tutorialSkipBtn.textContent = t('tutorial.banner.skip');
    this.lastTutorialKey = '';
    this.lastInspectorKey = '';
    this.lastTooltipKey = '';

    // Immediately re-sync dynamic panels if active
    if (this.lastWorld && this.lastSession && this.visible) {
      this.updateTopBar(this.lastWorld, this.lastSession);
      this.updateBuildPalette(this.lastWorld);
      this.updateMusterPanel(this.lastWorld);
      this.updateAdaptationPanel(this.lastWorld);
      this.updateInspector(this.lastWorld);
      this.updateDefenderTooltip(this.lastWorld);
      this.updateTutorial(this.lastWorld);
    }
  }

  setControlsOpen(open: boolean): void {
    if (this.controlsOpen === open) return;
    this.controlsOpen = open;
    this.controlsPopoverEl.classList.toggle('hidden', !open);
    this.controlsBtn.classList.toggle('active', open);
    this.controlsBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }

  toggleControlsPopover(): void {
    this.setControlsOpen(!this.controlsOpen);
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
      this.setControlsOpen(false);
      this.tooltipEl.classList.add('hidden');
      this.inspectorEl.classList.add('hidden');
      this.tutorialBannerEl.classList.add('hidden');
      this.lastTutorialKey = '';
      this.clearTutorialHighlights();
    }
  }

  setBuildMode(kind: HiveStructType | null): void {
    this.buildMode = kind;
    for (const [k, refs] of this.buildBtns) {
      refs.btn.classList.toggle('active', kind === k);
    }
    if (kind !== null) {
      this.selectStructure(-1);
    }
  }

  selectStructure(id: number): void {
    this.selectedStructId = id;
    if (id >= 0) {
      this.buildMode = null;
      for (const [, refs] of this.buildBtns) {
        refs.btn.classList.remove('active');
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

  private setAdaptationsCollapsed(collapsed: boolean): void {
    if (this.adaptationsCollapsed === collapsed) return;
    this.adaptationsCollapsed = collapsed;
    this.adaptPanelEl.classList.toggle('collapsed', collapsed);
    this.adaptToggleBtn.textContent = collapsed ? t('hud.showAdapt') : t('hud.hideAdapt');
  }

  toggleAdaptations(): void {
    this.setAdaptationsCollapsed(!this.adaptationsCollapsed);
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
   * Updates HUD metrics, buttons, tutorial banner & highlights, inspector, tooltips,
   * minimap (~12 Hz), and F3 overlay.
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
    this.updateTutorial(world);
    this.updateInspector(world);
    this.updateDefenderTooltip(world);

    const nowMs = performance.now();
    if (nowMs - this.lastMinimapRenderMs >= MINIMAP_INTERVAL_MS) {
      this.lastMinimapRenderMs = nowMs;
      this.renderMinimap(world, camera);
    }
  }

  private clearTutorialHighlights(): void {
    for (const [, refs] of this.buildBtns) {
      refs.btn.classList.remove('tutorial-highlight');
    }
    this.releaseBtn.classList.remove('tutorial-highlight');
    this.adaptPanelEl.classList.remove('tutorial-highlight');
    for (let i = 0; i < this.adaptRows.length; i++) {
      this.adaptRows[i].evolveBtn.classList.remove('tutorial-highlight');
    }
  }

  private updateTutorial(world: SimWorld): void {
    const inTutorial =
      world.planetId === 'tutorial' && world.phase === 'play' && world.tutorialStep >= 0;

    if (!inTutorial) {
      if (!this.tutorialBannerEl.classList.contains('hidden')) {
        this.tutorialBannerEl.classList.add('hidden');
        this.lastTutorialKey = '';
      }
      this.clearTutorialHighlights();
      return;
    }

    const stepIdx = Math.max(0, Math.min(TUTORIAL_STEP_COUNT - 1, world.tutorialStep));
    const lang = getLanguage();
    const key = `${stepIdx}:${lang}`;

    if (key !== this.lastTutorialKey) {
      this.lastTutorialKey = key;
      const stepData = getTutorialStep(stepIdx, lang);
      this.tutorialBannerEl.dataset.tutorialStep = String(stepIdx);
      this.tutorialStepBadgeEl.textContent = `${stepIdx + 1}/${TUTORIAL_STEP_COUNT}`;
      this.tutorialTitleEl.textContent = stepData.title;
      this.tutorialInstructionEl.textContent = stepData.instruction;
      this.tutorialHotkeyEl.textContent = stepData.hotkey;
      this.tutorialSkipBtn.textContent = t('tutorial.banner.skip', undefined, lang);
      for (let i = 0; i < this.tutorialPips.length; i++) {
        this.tutorialPips[i].classList.toggle('done', i < stepIdx);
        this.tutorialPips[i].classList.toggle('current', i === stepIdx);
      }
      this.tutorialBannerEl.classList.remove('hidden');
    }

    // Auto-expand Adaptations panel on step 5 ('evolve') so the evolve button is visible
    if (stepIdx === 5 && this.adaptationsCollapsed) {
      this.setAdaptationsCollapsed(false);
    }

    // Dynamically highlight exact target HUD control for the current tutorial step
    const pitBtn = this.buildBtns.get(HiveStructId.BirthingPit)?.btn;
    const gutBtn = this.buildBtns.get(HiveStructId.GutPool)?.btn;
    const spireBtn = this.buildBtns.get(HiveStructId.ChoirSpire)?.btn;

    pitBtn?.classList.toggle('tutorial-highlight', stepIdx === 0);
    gutBtn?.classList.toggle('tutorial-highlight', stepIdx === 1);
    this.releaseBtn.classList.toggle('tutorial-highlight', stepIdx === 2);
    spireBtn?.classList.toggle('tutorial-highlight', stepIdx === 4);
    this.adaptPanelEl.classList.toggle('tutorial-highlight', stepIdx === 5);

    for (let i = 0; i < this.adaptRows.length; i++) {
      const row = this.adaptRows[i];
      const highlightEvolve = stepIdx === 5 && canEvolveAdaptation(world, row.damageType);
      row.evolveBtn.classList.toggle('tutorial-highlight', highlightEvolve);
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
        this.alarmSiloEl.textContent = t('hud.scorchCountdown', {
          sec: Math.ceil(world.siloCountdownSec),
        });
      } else {
        this.alarmSiloEl.textContent = t('hud.siloArmed');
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
    const lang = getLanguage();
    for (const def of BUILDABLE_STRUCTURES) {
      const refs = this.buildBtns.get(def.id);
      if (!refs) continue;
      const canAfford = world.biomass >= def.cost;
      refs.btn.classList.toggle('unaffordable', !canAfford);
      refs.btn.classList.toggle('active', this.buildMode === def.id);

      const evolved = isStructureTypeUpgraded(world, def.id);
      const canUpg = !evolved && canUpgradeStructureType(world, def.id);
      const upgKey = `${lang}:${evolved ? 1 : 0}:${canUpg ? 1 : 0}`;
      if (upgKey !== refs.lastUpgradeState) {
        refs.lastUpgradeState = upgKey;
        if (evolved) {
          const badgeKey = EVOLVED_BADGE_KEYS[def.id] ?? 'hud.allUpgraded';
          refs.upgradeBtn.disabled = true;
          refs.upgradeBtn.classList.add('build-upgrade-done');
          refs.upgradeBtn.classList.remove('affordable');
          refs.upgradeBtn.textContent = t(badgeKey);
        } else {
          refs.upgradeBtn.disabled = !canUpg;
          refs.upgradeBtn.classList.remove('build-upgrade-done');
          refs.upgradeBtn.classList.toggle('affordable', canUpg);
          refs.upgradeBtn.textContent = t('hud.upgradeAll', { cost: def.upgradeCost ?? 0 });
        }
      }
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
    const unlockedKey = `${unlocked.join(',')}:${getLanguage()}`;
    if (unlockedKey !== this.lastMusterUnlockedKey) {
      this.lastMusterUnlockedKey = unlockedKey;
      this.musterChipsWrap.innerHTML = '';
      this.musterChipBtns.clear();

      for (const st of unlocked) {
        const sName = getStrainName(st);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'strain-chip';
        btn.title = t('hud.releaseOnly', { strain: sName });
        const nameEl = document.createElement('span');
        nameEl.className = 'strain-chip-name';
        nameEl.textContent = sName;
        const countEl = document.createElement('span');
        countEl.className = 'strain-chip-count tabular';
        countEl.textContent = '0';
        btn.append(nameEl, countEl);
        btn.addEventListener('click', () => {
          if (!this.lastWorld) return;
          const released = releaseWave(this.lastWorld, st);
          if (released > 0) {
            this.triggerReleaseFlash(released);
          }
        });
        this.musterChipBtns.set(st, { btn, nameEl, countEl });
        this.musterChipsWrap.appendChild(btn);
      }
    }

    const totalMustered = getMusterCounts(world, this.musterCountScratch);
    this.musterTotalEl.textContent = t('hud.readyCount', { count: formatBig(totalMustered) });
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
    const unitB = t('common.biomassUnit');

    for (let i = 0; i < this.adaptRows.length; i++) {
      const row = this.adaptRows[i];
      const dmg = row.damageType;
      const rank = world.adaptationRank[dmg];
      const insight = Math.floor(world.insight[dmg]);
      const maxed = rank >= 3;
      const threshold = getAdaptationThreshold(world, maxed ? 2 : rank);
      const cost = maxed ? 0 : getAdaptationCost(world, rank);
      const canEvolve = canEvolveAdaptation(world, dmg);
      if (canEvolve) anyReady = true;

      for (let p = 0; p < 3; p++) {
        row.pips[p].classList.toggle('filled', p < rank);
      }

      const pct = maxed ? 100 : Math.min(100, (insight / Math.max(1, threshold)) * 100);
      row.barFill.style.width = `${pct.toFixed(1)}%`;
      row.insightText.textContent = maxed
        ? t('common.max')
        : `${formatBig(insight)}/${formatBig(threshold)}`;

      const nextTitle = maxed
        ? `${getAdaptationName(dmg)} (${getDamageTypeLabel(dmg)}) — ${t('common.max')}: ${getAdaptationRankDesc(dmg, 2)}`
        : rank === 0
          ? `${getAdaptationName(dmg)} (${getDamageTypeLabel(dmg)}) — R1: ${getAdaptationRankDesc(dmg, 0)} (${formatBig(threshold)} · ${cost} ${unitB})`
          : `${getAdaptationName(dmg)} (${getDamageTypeLabel(dmg)}) — R${rank}: ${getAdaptationRankDesc(dmg, rank - 1)} → R${rank + 1}: ${getAdaptationRankDesc(dmg, rank)} (${cost} ${unitB})`;
      if (nextTitle !== row.lastTitle) {
        row.lastTitle = nextTitle;
        row.rowEl.title = nextTitle;
      }

      row.rowEl.classList.toggle('evolve-ready', canEvolve);
      row.evolveBtn.style.display = canEvolve ? '' : 'none';
      if (canEvolve) {
        const label = t('hud.evolveBtn', { rank: rank + 1, cost });
        if (row.evolveBtn.textContent !== label) {
          row.evolveBtn.textContent = label;
        }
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
    const upgraded = isStructureTypeUpgraded(world, kind);
    const spawnStrain = hs.spawnStrain[id] as StrainType;
    const canAffordUpgrade = !upgraded && canUpgradeStructureType(world, kind);
    const cantorUnlocked = world.bonuses.unlockedStrains.includes(StrainId.Cantor);
    const liveCantors =
      kind === HiveStructId.Broodheart && cantorUnlocked ? this.countLiveCantors(world) : 0;
    const canBirthCantor =
      kind === HiveStructId.Broodheart &&
      cantorUnlocked &&
      liveCantors < world.bonuses.maxCantors &&
      world.biomass >= STRAINS[StrainId.Cantor].cost;
    const lang = getLanguage();

    const key = [
      lang,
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
      const unitB = t('common.biomassUnit');
      const upgradeName = getHiveStructUpgradeName(kind);
      const upgradeDesc = getHiveStructUpgradeDesc(kind);
      const displayName = getHiveStructName(kind);
      const codexTab: CodexTab = kind === HiveStructId.BirthingPit ? 'strains' : 'structures';

      let pitPickerHtml = '';
      if (kind === HiveStructId.BirthingPit) {
        const chips = PIT_STRAIN_LIST.filter((s) => world.bonuses.unlockedStrains.includes(s.id))
          .map((s) => {
            const effBatch = upgraded
              ? Math.round(s.batch * ECONOMY_CONFIG.dilatedPitBatchMult)
              : s.batch;
            const title = t('hud.pitStrainTitle', {
              role: getStrainRole(s.id),
              cost: s.cost,
              batch: effBatch,
              interval: s.interval,
              ability: getStrainAbility(s.id),
            });
            return `
              <button
                type="button"
                class="pit-strain-btn ${spawnStrain === s.id ? 'active' : ''}"
                data-pit-strain="${s.id}"
                title="${escapeHtml(title)}"
              >
                ${escapeHtml(getStrainName(s.id))} <span style="opacity:0.72;">${s.cost}${unitB}</span>
              </button>
            `;
          })
          .join('');
        pitPickerHtml = `<div class="inspector-strains">${chips}</div>`;
      }

      let actionHtml = '';
      if (!upgraded && upgradeName && def.upgradeCost !== undefined) {
        const upgradeBtnLabel =
          kind === HiveStructId.BirthingPit
            ? t('hud.evolveAllPits', { cost: def.upgradeCost })
            : t('hud.evolveAll', { cost: def.upgradeCost });
        actionHtml = `
          <div class="inspector-actions">
            <span class="inspector-desc">${escapeHtml(upgradeDesc)}</span>
            <button
              type="button"
              class="btn btn-sm btn-acid"
              id="insp-upgrade"
              data-testid="insp-evolve-all"
              title="${escapeHtml(t('hud.globalUpgradeTip'))}"
              ${canAffordUpgrade ? '' : 'disabled'}
            >
              ${escapeHtml(upgradeBtnLabel)}
            </button>
          </div>
        `;
      } else if (kind === HiveStructId.Broodheart && cantorUnlocked) {
        const cantorCost = STRAINS[StrainId.Cantor].cost;
        actionHtml = `
          <div class="inspector-actions">
            <span class="inspector-desc">${escapeHtml(t('hud.cantorsActive', { live: liveCantors, max: world.bonuses.maxCantors }))}</span>
            <button type="button" class="btn btn-sm btn-primary" id="insp-cantor" ${canBirthCantor ? '' : 'disabled'}>
              ${escapeHtml(t('hud.birthCantorCost', { cost: cantorCost }))}
            </button>
          </div>
        `;
      }

      const bodyDesc =
        upgraded && upgradeDesc ? `${getHiveStructDesc(kind)} · ${upgradeDesc}` : getHiveStructDesc(kind);

      this.inspectorEl.innerHTML = `
        <div class="inspector-top">
          <div class="inspector-title-group">
            ${createHiveBuildIconSvg(kind, 22)}
            <span class="inspector-name">${escapeHtml(displayName)}</span>
            ${upgraded ? `<span class="inspector-badge">${escapeHtml(t('hud.allUpgraded'))}</span>` : ''}
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="font-mono tabular" id="insp-hp-text" style="font-size:0.8em;color:var(--text-secondary);">${escapeHtml(t('hud.hpArm', { hp, maxHp, armor: def.armor }))}</span>
            <button type="button" class="btn btn-sm btn-ghost insp-codex-btn" id="insp-codex" data-testid="insp-codex-link" title="${escapeHtml(t('hud.codexTitle'))}">? ${escapeHtml(t('hud.openCodexGuide'))}</button>
            <button type="button" class="btn btn-sm btn-ghost" id="insp-close" aria-label="${escapeHtml(t('common.close'))}">✕</button>
          </div>
        </div>
        <div class="inspector-hp-bar"><div class="inspector-hp-fill" id="insp-hp-fill" style="width:${((hp / maxHp) * 100).toFixed(1)}%;"></div></div>
        <div class="inspector-desc">${escapeHtml(bodyDesc)}</div>
        ${pitPickerHtml}
        ${actionHtml}
      `;

      this.inspectorEl.querySelector('#insp-codex')?.addEventListener('click', () => {
        this.setControlsOpen(false);
        this.onOpenCodex?.(codexTab);
      });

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
        if (this.lastWorld && upgradeStructureType(this.lastWorld, kind)) {
          this.audio?.playEvolveChime();
          this.lastInspectorKey = '';
          this.updateBuildPalette(this.lastWorld);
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
      if (hpText) hpText.textContent = t('hud.hpArm', { hp, maxHp, armor: def.armor });
      if (hpFill) {
        hpFill.style.width = `${Math.max(0, Math.min(100, (hp / maxHp) * 100)).toFixed(1)}%`;
      }
    }
  }

  private resolveDefStructTitle(world: SimWorld, kind: DefStructType, customLabel: string): string {
    const typeName = getDefStructName(kind);
    if (!customLabel || customLabel === DEF_STRUCTURES[kind].name) {
      return typeName;
    }
    const planet = getPlanet(world.planetId);
    const shIdx = planet.strongholdNames.indexOf(customLabel);
    if (shIdx !== -1) {
      const locName = getPlanetText(world.planetId).strongholdNames[shIdx] ?? customLabel;
      return locName === typeName ? typeName : `${locName} (${typeName})`;
    }
    return `${customLabel} (${typeName})`;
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

    const lang = getLanguage();
    const unitB = t('common.biomassUnit');
    let html = '';
    let key = '';

    if (validStruct) {
      const kind = ds.kind[sid] as DefStructType;
      const def = DEF_STRUCTURES[kind];
      const hp = Math.ceil(ds.hp[sid]);
      const maxHp = Math.ceil(ds.maxHp[sid]);
      const effArmor = Math.round(ds.armor[sid] + ds.armorMod[sid]);
      const title = this.resolveDefStructTitle(world, kind, ds.labels[sid]);
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];
      const dmgLabel = getDamageTypeLabel(def.damageType);
      const jammed = ds.jammed[sid] > 0;
      const shielded = ds.shielded[sid] > 0;

      key = `${lang}:s:${sid}:${hp}:${effArmor}:${jammed ? 1 : 0}:${shielded ? 1 : 0}`;
      if (key !== this.lastTooltipKey) {
        const statusTags: string[] = [];
        if (jammed) {
          statusTags.push(`<span class="comms-static-tag">${escapeHtml(t('hud.hushedBadge'))}</span>`);
        }
        if (shielded) {
          statusTags.push(
            `<span class="dmg-badge" style="color:#7FD4FF;border-color:rgba(127,212,255,0.5);">${escapeHtml(t('hud.shielded'))}</span>`
          );
        }
        html = `
          <div class="tooltip-header">
            <span class="tooltip-name">${escapeHtml(title)}</span>
            <span class="dmg-badge" style="color:${dmgVis.color};">
              ${createDamageTypeIconSvg(def.damageType, 13)}
              <span>${escapeHtml(dmgLabel)}</span>
            </span>
          </div>
          <div class="tooltip-stats tabular">
            <span>${escapeHtml(t('hud.hpShort', { hp, maxHp }))}</span>
            <span>${escapeHtml(t('hud.armShort', { armor: effArmor }))}${ds.armorMod[sid] < 0 ? ` ${escapeHtml(t('hud.corroded'))}` : ''}</span>
            ${def.range > 0 ? `<span>${escapeHtml(t('hud.rngShort', { range: def.range }))}</span>` : ''}
            <span>+${def.biomass} ${unitB}</span>
          </div>
          ${statusTags.length > 0 ? `<div style="display:flex;gap:5px;">${statusTags.join('')}</div>` : ''}
          <div class="tooltip-threat">${escapeHtml(getDefStructThreat(kind))}</div>
        `;
      }
    } else if (validUnit) {
      const kind = du.kind[uid] as DefUnitType;
      const def = DEF_UNITS[kind];
      const hp = Math.ceil(du.hp[uid]);
      const maxHp = Math.ceil(du.maxHp[uid]);
      const effArmor = Math.round(def.armor + du.armorMod[uid]);
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];
      const badgeLabel = def.isFauna ? t('hud.fauna') : getDamageTypeLabel(def.damageType);

      key = `${lang}:u:${uid}:${hp}:${effArmor}`;
      if (key !== this.lastTooltipKey) {
        html = `
          <div class="tooltip-header">
            <span class="tooltip-name">${escapeHtml(getDefUnitName(kind))}</span>
            <span class="dmg-badge" style="color:${dmgVis.color};">
              ${createDamageTypeIconSvg(def.damageType, 13)}
              <span>${escapeHtml(badgeLabel)}</span>
            </span>
          </div>
          <div class="tooltip-stats tabular">
            <span>${escapeHtml(t('hud.hpShort', { hp, maxHp }))}</span>
            <span>${escapeHtml(t('hud.armShort', { armor: effArmor }))}</span>
            ${def.range > 0 ? `<span>${escapeHtml(t('hud.rngShort', { range: def.range }))}</span>` : ''}
            <span>+${def.biomass} ${unitB}</span>
          </div>
          <div class="tooltip-threat">${escapeHtml(getDefUnitThreat(kind))}</div>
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
        const tId = terrain[row + tx];
        const rgb = TERRAIN_MINIMAP_RGB[tId] ?? [90, 100, 90];
        const out = (py * MINIMAP_W + px) << 2;
        if (isVitrine && tId === TerrainId.Rock) {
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
    const shText =
      shRem === 1 ? t('hud.strongholdsOne') : t('hud.strongholdsMany', { count: shRem });
    if (this.minimapStrongholdsEl.textContent !== shText) {
      this.minimapStrongholdsEl.textContent = shText;
    }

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
          isStructureTypeUpgraded(world, HiveStructId.ChoirSpire) || hs.upgraded[id] > 0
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
    const stride = hCount > 3000 ? (hCount / 2200) | 0 : 1;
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
        ctx.arc(
          mx,
          my,
          (STRAINS[StrainId.Cantor].hushRadiusTiles ?? 12) * TILE_SIZE * sx,
          0,
          Math.PI * 2
        );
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
    const tel = world.getTelemetry();
    this.f3BodyEl.innerHTML = [
      `<b>MAWFALL F3 TELEMETRY</b> · ${world.planetId.toUpperCase()} (${world.phase}) · seed=${world.seed}`,
      `FPS: ${fps.toFixed(1)} | Sim: ${tel.lastSimMs.toFixed(2)} ms | Render: ${renderMs.toFixed(2)} ms | Speed: ${session.speed}×`,
      `Hive: ${formatExact(tel.hiveCount)} (Peak ${formatExact(tel.peakSwarm)}) | Def: ${tel.defUnitCount} | HiveStr: ${tel.hiveStructCount} | DefStr: ${tel.defStructCount}`,
      `Flow Cache: ${tel.flowCacheHits} hits / ${tel.flowCacheMisses} misses | Zoom: ${camera.zoom.toFixed(2)}× | Time: ${formatTime(tel.simTimeSec)}`,
    ].join('<br/>');

    this.f3DebugBarEl.style.display = session.debugEnabled ? 'flex' : 'none';
  }

  destroy(): void {
    this.unsubLanguage();
    document.removeEventListener('pointerdown', this.onDocPointerDownBound);
    window.removeEventListener('keydown', this.onWindowKeyDownBound);
    this.rootEl.remove();
    this.f3El.remove();
  }
}
