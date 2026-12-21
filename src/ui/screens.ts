import type { AudioEngine } from '../audio/mixer';
import { ARCHIVE_UPGRADES, GENE_LIST, GENES } from '../data/genes';
import { getPlanet, PLANET_LIST } from '../data/planets/index';
import { STRAINS } from '../data/strains';
import {
  formatVictoryLine,
  ROADMAP_PLANETS,
  TAGLINE,
  VOICE_LINES,
  type RoadmapPlanetDef,
} from '../data/text';
import {
  getGestationPercent,
  isPlanetUnlocked,
  type GameSettings,
  type SaveData,
} from '../game/save';
import type { GameSession, ScreenState } from '../game/stateMachine';
import type { Camera } from '../render/camera';
import { WORLD_H, WORLD_W } from '../sim/constants';
import type { PlanetId, TallyReport } from '../sim/types';
import {
  createMawfallWordmarkSvg,
  createTitleKeyArtSvg,
  escapeHtml,
  formatBig,
  formatExact,
  formatTime,
  renderHiveVoice,
} from './keyArt';

export interface ScreensCallbacks {
  onStartPlanet?: (planetId: PlanetId) => void;
  onSelectLandingZone?: (zoneIdx: number) => void;
  onFocusLandingZone?: (zoneIdx: number) => void;
  onSkipSilence?: () => void;
  onRestartPlanet?: () => void;
  onAbandonToGalaxy?: () => void;
  onSettingsChanged?: (settings: GameSettings) => void;
}

const PLANET_CHART_POS: Record<PlanetId, { x: number; y: number; color: string }> = {
  oriel: { x: 165, y: 140, color: '#A3C95F' },
  rimeholt: { x: 325, y: 88, color: '#A8D4E6' },
  vitrine: { x: 465, y: 158, color: '#D4B2F0' },
};

function renderStarGlyphs(earned: number): string {
  let out = '';
  for (let i = 1; i <= 3; i++) {
    out += i <= earned ? '<span>★</span>' : '<span class="star-empty">★</span>';
  }
  return out;
}

function buildSwarmChartSvg(timeline: readonly number[], peakSwarm: number): string {
  const w = 820;
  const h = 108;
  const padL = 40;
  const padR = 14;
  const padT = 14;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const samples = timeline.length >= 2 ? timeline : [0, Math.max(1, peakSwarm)];
  const maxVal = Math.max(10, peakSwarm, ...samples);
  const count = samples.length;

  const pts: string[] = [];
  let peakIdx = 0;
  for (let i = 0; i < count; i++) {
    if (samples[i] >= samples[peakIdx]) peakIdx = i;
    const x = padL + (i / (count - 1)) * plotW;
    const y = padT + plotH - (samples[i] / maxVal) * plotH;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }

  const linePath = `M ${pts.join(' L ')}`;
  const areaPath = `${linePath} L ${(padL + plotW).toFixed(1)},${(padT + plotH).toFixed(1)} L ${padL.toFixed(1)},${(padT + plotH).toFixed(1)} Z`;

  const peakX = padL + (peakIdx / (count - 1)) * plotW;
  const peakY = padT + plotH - (samples[peakIdx] / maxVal) * plotH;
  const midLabel = formatBig(Math.round(maxVal * 0.5));
  const topLabel = formatBig(Math.round(maxVal));

  return `<svg class="tally-chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="Swarm size over time">
    <defs>
      <linearGradient id="tc-area" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#FF2E88" stop-opacity="0.46"/>
        <stop offset="100%" stop-color="#FF2E88" stop-opacity="0.02"/>
      </linearGradient>
    </defs>
    <!-- Gridlines -->
    <line x1="${padL}" y1="${padT}" x2="${w - padR}" y2="${padT}" stroke="rgba(143,163,160,0.16)" stroke-dasharray="3 4"/>
    <line x1="${padL}" y1="${padT + plotH * 0.5}" x2="${w - padR}" y2="${padT + plotH * 0.5}" stroke="rgba(143,163,160,0.14)" stroke-dasharray="3 4"/>
    <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="rgba(143,163,160,0.28)"/>
    <!-- Axis labels -->
    <text x="${padL - 6}" y="${padT + 4}" text-anchor="end" fill="#8FA3A0" font-size="10" font-family="IBM Plex Mono, monospace">${topLabel}</text>
    <text x="${padL - 6}" y="${padT + plotH * 0.5 + 4}" text-anchor="end" fill="#8FA3A0" font-size="10" font-family="IBM Plex Mono, monospace">${midLabel}</text>
    <text x="${padL - 6}" y="${padT + plotH + 3}" text-anchor="end" fill="#8FA3A0" font-size="10" font-family="IBM Plex Mono, monospace">0</text>
    <text x="${padL}" y="${h - 4}" fill="#8FA3A0" font-size="10" font-family="IBM Plex Mono, monospace">00:00</text>
    <text x="${w - padR}" y="${h - 4}" text-anchor="end" fill="#8FA3A0" font-size="10" font-family="IBM Plex Mono, monospace">END</text>
    <!-- Area & glowing swarm curve -->
    <path d="${areaPath}" fill="url(#tc-area)"/>
    <path d="${linePath}" fill="none" stroke="#FF2E88" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>
    <!-- Peak node -->
    <circle cx="${peakX.toFixed(1)}" cy="${peakY.toFixed(1)}" r="4.5" fill="#FFC2DD" stroke="#FF2E88" stroke-width="2"/>
  </svg>`;
}

/**
 * Manages all non-HUD screens (Title, Galaxy Map, Briefing, Landing, Silence, Tally,
 * Defeat, The Archive) and global Pause / Settings modals.
 */
export class ScreensUI {
  readonly rootEl: HTMLDivElement;
  private readonly screenHost: HTMLDivElement;
  private readonly pauseBackdrop: HTMLDivElement;
  private readonly settingsBackdrop: HTMLDivElement;

  private readonly session: GameSession;
  private readonly audio: AudioEngine | null;
  private readonly camera: Camera | null;
  private readonly callbacks: ScreensCallbacks;

  private lastScreen: ScreenState | null = null;
  private lastPlanetId: PlanetId | null = null;
  private lastEssence = -1;
  private lastArchiveHash = '';
  private lastPaused = false;
  private lastSettingsOpen = false;
  private lastLandingZoneIdx = -1;

  private silenceSkipTimer: number | null = null;
  private tallyAnimFrame: number | null = null;
  private resetConfirmArmed = false;

  constructor(
    parent: HTMLElement,
    session: GameSession,
    audio?: AudioEngine | null,
    camera?: Camera | null,
    callbacks: ScreensCallbacks = {}
  ) {
    this.session = session;
    this.audio = audio ?? null;
    this.camera = camera ?? null;
    this.callbacks = callbacks;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'screen-layer';

    this.screenHost = document.createElement('div');
    this.screenHost.style.position = 'absolute';
    this.screenHost.style.inset = '0';
    this.screenHost.style.pointerEvents = 'none';

    this.pauseBackdrop = document.createElement('div');
    this.pauseBackdrop.className = 'modal-backdrop hidden';
    this.pauseBackdrop.setAttribute('data-testid', 'pause-modal');
    this.buildPauseModal();

    this.settingsBackdrop = document.createElement('div');
    this.settingsBackdrop.className = 'modal-backdrop hidden';
    this.settingsBackdrop.setAttribute('data-testid', 'settings-modal');

    this.rootEl.append(this.screenHost, this.pauseBackdrop, this.settingsBackdrop);
    parent.appendChild(this.rootEl);

    this.applySettingsToDom(session.save.settings);
    this.sync();
  }

  /**
   * Synchronizes CSS `--ui-scale`, `body.reduce-motion`, and AudioEngine gains from settings.
   */
  applySettingsToDom(settings: GameSettings): void {
    const scale = Math.max(0.9, Math.min(1.5, settings.uiScale / 100));
    document.documentElement.style.setProperty('--ui-scale', String(scale));
    document.body.classList.toggle('reduce-motion', settings.reduceMotion);
    this.audio?.applySettings(settings);
    this.callbacks.onSettingsChanged?.(settings);
  }

  private clickSound(pitch = 1): void {
    this.audio?.playUiClick(pitch);
  }

  /**
   * Updates the Landing overlay highlight when a landing marker is clicked on the map canvas.
   */
  selectLandingZoneIndex(zoneIdx: number): void {
    const planet = getPlanet(this.session.activePlanetId);
    if (zoneIdx < 0 || zoneIdx >= planet.landingZones.length) return;
    this.session.selectedLandingZoneIdx = zoneIdx;
    this.lastLandingZoneIdx = zoneIdx;

    const lz = planet.landingZones[zoneIdx];
    if (this.camera && lz) {
      this.camera.focusOn(lz.nx * WORLD_W, lz.ny * WORLD_H, 0.82);
    }
    this.callbacks.onFocusLandingZone?.(zoneIdx);

    const cards = this.screenHost.querySelectorAll<HTMLButtonElement>('.lz-card');
    cards.forEach((btn, i) => {
      btn.classList.toggle('selected', i === zoneIdx);
    });
  }

  /**
   * Reconciles active screen & modals against GameSession state. Safe to call on subscribe or per frame.
   */
  sync(): void {
    const s = this.session;
    const screen = s.screen;

    const archiveHash = JSON.stringify(s.save.archiveRanks) + ':' + s.save.conqueredPlanets.join(',');
    const needsRebuild =
      screen !== this.lastScreen ||
      (screen === 'briefing' && s.activePlanetId !== this.lastPlanetId) ||
      (screen === 'landing' && s.activePlanetId !== this.lastPlanetId) ||
      (screen === 'archive' && (s.save.essence !== this.lastEssence || archiveHash !== this.lastArchiveHash)) ||
      (screen === 'galaxy' && (s.save.essence !== this.lastEssence || archiveHash !== this.lastArchiveHash));

    if (needsRebuild) {
      this.clearTimers();
      this.lastScreen = screen;
      this.lastPlanetId = s.activePlanetId;
      this.lastEssence = s.save.essence;
      this.lastArchiveHash = archiveHash;
      this.lastLandingZoneIdx = s.selectedLandingZoneIdx;
      this.renderActiveScreen(screen);
    } else if (screen === 'landing' && s.selectedLandingZoneIdx !== this.lastLandingZoneIdx) {
      this.selectLandingZoneIndex(s.selectedLandingZoneIdx);
    }

    // Pause modal visibility
    const showPause = s.paused && !s.settingsOpen && (screen === 'play' || screen === 'landing');
    if (showPause !== this.lastPaused) {
      this.lastPaused = showPause;
      this.pauseBackdrop.classList.toggle('hidden', !showPause);
    }

    // Settings modal visibility
    if (s.settingsOpen !== this.lastSettingsOpen) {
      this.lastSettingsOpen = s.settingsOpen;
      this.resetConfirmArmed = false;
      if (s.settingsOpen) {
        this.renderSettingsModal();
      }
      this.settingsBackdrop.classList.toggle('hidden', !s.settingsOpen);
    }
  }

  private clearTimers(): void {
    if (this.silenceSkipTimer !== null) {
      window.clearTimeout(this.silenceSkipTimer);
      this.silenceSkipTimer = null;
    }
    if (this.tallyAnimFrame !== null) {
      window.cancelAnimationFrame(this.tallyAnimFrame);
      this.tallyAnimFrame = null;
    }
  }

  private renderActiveScreen(screen: ScreenState): void {
    this.screenHost.innerHTML = '';
    switch (screen) {
      case 'title':
        this.renderTitleScreen();
        break;
      case 'galaxy':
        this.renderGalaxyScreen();
        break;
      case 'briefing':
        this.renderBriefingScreen();
        break;
      case 'landing':
        this.renderLandingOverlay();
        break;
      case 'play':
        // Gameplay canvas + HUD take full stage
        break;
      case 'silence':
        this.renderSilenceOverlay();
        break;
      case 'tally':
        this.renderTallyScreen();
        break;
      case 'defeat':
        this.renderDefeatScreen();
        break;
      case 'archive':
        this.renderArchiveScreen();
        break;
    }
  }

  // =========================================================================
  // 1. TITLE SCREEN
  // =========================================================================
  private renderTitleScreen(): void {
    const hasStarted = this.session.save.hasStarted;
    const container = document.createElement('div');
    container.className = 'title-screen';
    container.setAttribute('data-testid', 'title-screen');

    const continueBtn = hasStarted
      ? `<button type="button" class="btn btn-primary" data-testid="btn-continue" id="title-continue">CONTINUE</button>`
      : '';
    const beginLabel = hasStarted ? 'NEW CAMPAIGN' : 'BEGIN INVASION';
    const beginClass = hasStarted ? 'btn' : 'btn btn-primary';

    container.innerHTML = `
      ${createTitleKeyArtSvg()}
      <div class="title-content">
        ${createMawfallWordmarkSvg()}
        <p class="title-tagline">${renderHiveVoice(TAGLINE, 'hive-voice-block')}</p>
        <div class="title-actions">
          ${continueBtn}
          <button type="button" class="${beginClass}" data-testid="btn-begin" id="title-begin">${beginLabel}</button>
          <button type="button" class="btn btn-ghost" data-testid="btn-settings" id="title-settings">SETTINGS</button>
        </div>
      </div>
      <div class="title-footer">
        <span>ACT I · THE MERIDIAN RIM</span>
        <span>MAWFALL v0.1</span>
      </div>
    `;

    container.querySelector('#title-continue')?.addEventListener('click', () => {
      this.clickSound(1.05);
      this.session.goGalaxy();
    });

    container.querySelector('#title-begin')?.addEventListener('click', () => {
      this.clickSound(1.1);
      if (hasStarted) {
        this.session.resetProgress();
      }
      this.session.goGalaxy();
    });

    container.querySelector('#title-settings')?.addEventListener('click', () => {
      this.clickSound(0.95);
      this.session.setSettingsOpen(true);
    });

    this.screenHost.appendChild(container);
  }

  // =========================================================================
  // 2. GALAXY MAP (ACT I — THE MERIDIAN RIM)
  // =========================================================================
  private renderGalaxyScreen(): void {
    const save = this.session.save;
    const gestation = getGestationPercent(save);

    const container = document.createElement('div');
    container.className = 'screen-full galaxy-screen';
    container.setAttribute('data-testid', 'galaxy-screen');

    const chartSvg = this.buildGalaxyChartSvg(save);

    const planetCardsHtml = PLANET_LIST.map((p) => {
      const unlocked = isPlanetUnlocked(save, p.id);
      const conquered = save.conqueredPlanets.includes(p.id);
      const stars = save.bestStars[p.id] ?? 0;
      const gene = GENES[p.geneId];
      const statusText = conquered ? 'REMEMBERED' : unlocked ? 'READY TO FEED' : 'LOCKED';
      const cardCls = `membrane-panel planet-card ${conquered ? 'conquered' : ''} ${unlocked ? '' : 'locked'}`;

      return `
        <div class="${cardCls}" data-testid="planet-${p.id}" data-planet-id="${p.id}" role="button" tabindex="${unlocked ? '0' : '-1'}">
          <div class="planet-card-top">
            <div>
              <div class="planet-name">${escapeHtml(p.name)}</div>
              <div class="planet-meta">${escapeHtml(p.subtitle)} · Par ${formatTime(p.parSeconds)}</div>
            </div>
            <div class="planet-stars" aria-label="${stars} of 3 stars">${renderStarGlyphs(stars)}</div>
          </div>
          <div class="planet-meta">${escapeHtml(p.ruleSummary)}</div>
          ${
            gene
              ? `<div class="planet-gene-badge ${conquered ? 'absorbed' : ''}">
                  <span>${conquered ? '✓ ABSORBED' : 'GENE'}</span>
                  <span>${escapeHtml(gene.name)}</span>
                </div>`
              : ''
          }
          <div class="planet-card-top" style="margin-top:auto;padding-top:4px;">
            <span class="font-mono" style="font-size:0.74em;color:var(--text-secondary);">${statusText}</span>
            <span class="btn btn-sm ${unlocked ? 'btn-primary' : 'btn-ghost'}">${conquered ? 'REPLAY' : unlocked ? 'BRIEFING' : 'LOCKED'}</span>
          </div>
        </div>
      `;
    }).join('');

    const roadmapHtml = ROADMAP_PLANETS.map(
      (rp) => `
        <div class="roadmap-chip" data-roadmap-id="${rp.id}">
          <div style="display:flex;align-items:center;gap:6px;">
            <span style="width:8px;height:8px;border-radius:50%;background:${rp.colorHex};opacity:0.75;flex-shrink:0;"></span>
            <span class="roadmap-chip-name">${escapeHtml(rp.name)}</span>
          </div>
          <span class="roadmap-chip-act">${escapeHtml(rp.act)}</span>
          <span style="font-size:0.76em;color:var(--text-secondary);">${escapeHtml(rp.biome)}</span>
        </div>
      `
    ).join('');

    container.innerHTML = `
      <div class="galaxy-header">
        <div>
          <div class="galaxy-title">THE MERIDIAN RIM</div>
          <div style="font-size:1.05em;">${renderHiveVoice('the rim is warm. we choose where the next hollowmoon eclipses.')}</div>
        </div>

        <div class="membrane-panel gestation-card">
          <div>
            <div style="font-size:0.72em;letter-spacing:0.1em;text-transform:uppercase;color:var(--text-secondary);">GESTATION</div>
            <div>${renderHiveVoice('the mother that comes after')}</div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px;">
            <span class="tabular" style="font-weight:700;color:var(--accent-core);">${gestation}%</span>
            <div class="gestation-meter">
              <div class="gestation-fill" style="width:${gestation}%;"></div>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:8px;align-items:center;">
          <button type="button" class="btn btn-primary" data-testid="btn-archive" id="gal-archive">
            THE ARCHIVE <span class="hotkey-pill">${save.essence} E</span>
          </button>
          <button type="button" class="btn btn-ghost btn-sm" id="gal-settings">SETTINGS</button>
          <button type="button" class="btn btn-ghost btn-sm" id="gal-title">TITLE</button>
        </div>
      </div>

      <div class="membrane-panel galaxy-chart-wrap">
        ${chartSvg}
        <div class="roadmap-hover-card" id="roadmap-lore-box">
          <div style="font-size:0.72em;text-transform:uppercase;letter-spacing:0.08em;color:var(--text-secondary);">MERIDIAN RIM SECTOR CHART</div>
          <div style="margin-top:3px;">${renderHiveVoice('we listen to the dark beyond the rim. hover distant worlds.')}</div>
        </div>
      </div>

      <div class="galaxy-planets-grid">
        ${planetCardsHtml}
      </div>

      <div class="galaxy-roadmap-strip">
        ${roadmapHtml}
      </div>
    `;

    // Wire Act I planet cards + chart nodes
    const openPlanet = (pid: PlanetId) => {
      if (!isPlanetUnlocked(this.session.save, pid)) return;
      this.clickSound(1.08);
      this.session.openBriefing(pid);
    };

    container.querySelectorAll<HTMLElement>('[data-planet-id]').forEach((el) => {
      const pid = el.dataset.planetId as PlanetId;
      el.addEventListener('click', () => openPlanet(pid));
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openPlanet(pid);
        }
      });
    });

    // Wire hover lore for locked Act II+ teaser worlds (both chart nodes and bottom strip)
    const loreBox = container.querySelector<HTMLDivElement>('#roadmap-lore-box');
    const showRoadmapLore = (rp: RoadmapPlanetDef) => {
      if (!loreBox) return;
      loreBox.innerHTML = `
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:baseline;">
          <strong style="color:${rp.colorHex};">${escapeHtml(rp.name)}</strong>
          <span class="font-mono" style="font-size:0.74em;color:var(--text-secondary);">${escapeHtml(rp.act)}</span>
        </div>
        <div style="color:var(--text-secondary);font-size:0.86em;margin:3px 0;">${escapeHtml(rp.teaser)}</div>
        <div style="font-size:1.06em;">${renderHiveVoice(rp.hiveNote)}</div>
      `;
    };

    container.querySelectorAll<HTMLElement | SVGElement>('[data-roadmap-id]').forEach((el) => {
      const id = el.getAttribute('data-roadmap-id');
      const rp = ROADMAP_PLANETS.find((r) => r.id === id);
      if (rp) {
        el.addEventListener('mouseenter', () => showRoadmapLore(rp));
        el.addEventListener('click', () => showRoadmapLore(rp));
      }
    });

    container.querySelector('#gal-archive')?.addEventListener('click', () => {
      this.clickSound(1.02);
      this.session.goArchive();
    });
    container.querySelector('#gal-settings')?.addEventListener('click', () => {
      this.clickSound(0.95);
      this.session.setSettingsOpen(true);
    });
    container.querySelector('#gal-title')?.addEventListener('click', () => {
      this.clickSound(0.9);
      this.session.goTitle();
    });

    this.screenHost.appendChild(container);
  }

  private buildGalaxyChartSvg(save: SaveData): string {
    const w = 1140;
    const h = 240;

    // Connecting lines between Act I worlds and onward into Act II+
    const o = PLANET_CHART_POS.oriel;
    const r = PLANET_CHART_POS.rimeholt;
    const v = PLANET_CHART_POS.vitrine;

    const act1Nodes = PLANET_LIST.map((p) => {
      const pos = PLANET_CHART_POS[p.id];
      const unlocked = isPlanetUnlocked(save, p.id);
      const conquered = save.conqueredPlanets.includes(p.id);
      const ringColor = conquered ? '#D7FF3A' : unlocked ? '#FF2E88' : '#55656A';
      return `<g data-planet-id="${p.id}" style="cursor:${unlocked ? 'pointer' : 'not-allowed'};">
        <circle cx="${pos.x}" cy="${pos.y}" r="${unlocked ? 26 : 20}" fill="${ringColor}" fill-opacity="${unlocked ? '0.14' : '0.05'}"/>
        <circle cx="${pos.x}" cy="${pos.y}" r="14" fill="${pos.color}" opacity="${unlocked ? '0.92' : '0.35'}" stroke="${ringColor}" stroke-width="2.2"/>
        ${
          conquered
            ? `<circle cx="${pos.x}" cy="${pos.y}" r="5" fill="#FF2E88"/>`
            : ''
        }
        <text x="${pos.x}" y="${pos.y + 30}" text-anchor="middle" fill="#EDE6D6" font-family="Cormorant Garamond, serif" font-weight="700" font-size="16" letter-spacing="1.4">${p.name.toUpperCase()}</text>
      </g>`;
    }).join('');

    const roadmapNodes = ROADMAP_PLANETS.map((rp) => {
      const rx = Math.round(rp.gx * w);
      const ry = Math.round(rp.gy * h);
      return `<g data-roadmap-id="${rp.id}" style="cursor:help;">
        <line x1="${v.x}" y1="${v.y}" x2="${rx}" y2="${ry}" stroke="rgba(143,163,160,0.16)" stroke-dasharray="4 5"/>
        <circle cx="${rx}" cy="${ry}" r="14" fill="${rp.colorHex}" fill-opacity="0.08"/>
        <circle cx="${rx}" cy="${ry}" r="7.5" fill="${rp.colorHex}" fill-opacity="0.45" stroke="rgba(237,230,214,0.4)" stroke-dasharray="2 2"/>
        <text x="${rx}" y="${ry + 21}" text-anchor="middle" fill="#8FA3A0" font-family="IBM Plex Mono, monospace" font-size="10.5">${escapeHtml(rp.name)}</text>
      </g>`;
    }).join('');

    return `<svg class="galaxy-chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="gal-bg" cx="28%" cy="50%" r="72%">
          <stop offset="0%" stop-color="#221129" stop-opacity="0.72"/>
          <stop offset="65%" stop-color="#0B1115" stop-opacity="0.95"/>
          <stop offset="100%" stop-color="#06090B"/>
        </radialGradient>
      </defs>
      <rect width="${w}" height="${h}" fill="url(#gal-bg)"/>
      <!-- Subtle coordinate arcs -->
      <circle cx="90" cy="130" r="190" fill="none" stroke="rgba(255,46,136,0.1)" stroke-dasharray="3 6"/>
      <circle cx="90" cy="130" r="360" fill="none" stroke="rgba(143,163,160,0.1)" stroke-dasharray="3 6"/>
      <circle cx="90" cy="130" r="560" fill="none" stroke="rgba(143,163,160,0.08)" stroke-dasharray="3 6"/>
      <!-- Act I feeding trail -->
      <path d="M 52 150 Q 108 148, ${o.x} ${o.y} T ${r.x} ${r.y} T ${v.x} ${v.y}" fill="none" stroke="#FF2E88" stroke-width="2" stroke-opacity="0.58"/>
      <!-- Hollowmoon arrival node on left rim -->
      <g>
        <circle cx="52" cy="150" r="16" fill="#12262B" stroke="#D8D2C0" stroke-width="1.6"/>
        <circle cx="57" cy="150" r="5.5" fill="#FF2E88"/>
        <text x="52" y="182" text-anchor="middle" fill="#FFC2DD" font-family="IBM Plex Mono, monospace" font-size="9.5">HOLLOWMOON</text>
      </g>
      ${roadmapNodes}
      ${act1Nodes}
    </svg>`;
  }

  // =========================================================================
  // 3. BRIEFING SCREEN
  // =========================================================================
  private renderBriefingScreen(): void {
    const planet = getPlanet(this.session.activePlanetId);
    const bonuses = this.session.getCampaignBonuses();

    const strainPills = bonuses.unlockedStrains
      .map((st) => {
        const def = STRAINS[st];
        return `<span class="strain-pill" title="${escapeHtml(def.role)} — ${escapeHtml(def.abilityDesc)}">${escapeHtml(def.name)}</span>`;
      })
      .join('');

    const container = document.createElement('div');
    container.className = 'screen-full';
    container.setAttribute('data-testid', 'briefing-screen');

    container.innerHTML = `
      <div class="membrane-panel briefing-card">
        <div class="briefing-header">
          <div>
            <div class="briefing-planet-name">${escapeHtml(planet.name)}</div>
            <div style="color:var(--text-secondary);font-size:0.9em;">${escapeHtml(planet.subtitle)} · Commander: <strong style="color:var(--text-primary);">${escapeHtml(planet.commander)}</strong></div>
          </div>
          <div class="font-mono" style="color:var(--accent-hazard);font-size:0.9em;">PAR ${formatTime(planet.parSeconds)}</div>
        </div>

        <div class="briefing-comms-box">
          <div style="font-size:0.72em;text-transform:uppercase;letter-spacing:0.1em;color:var(--accent-hazard);margin-bottom:5px;">INTERCEPTED COMPACT TRANSMISSION</div>
          <div class="comms-line">${escapeHtml(planet.briefingComms)}</div>
        </div>

        <div class="briefing-hive-box">
          ${renderHiveVoice(planet.briefingHive, 'hive-voice-block')}
        </div>

        <div class="briefing-grid">
          <div class="briefing-info-block">
            <div class="briefing-info-label">PLANET RULES & BIOME</div>
            <div style="font-size:0.88em;margin-bottom:4px;">${escapeHtml(planet.ruleSummary)}</div>
            <div style="font-size:0.8em;color:var(--text-secondary);">${escapeHtml(planet.biome)}</div>
          </div>
          <div class="briefing-info-block">
            <div class="briefing-info-label">OBJECTIVE · STRONGHOLDS</div>
            <div style="font-size:0.88em;margin-bottom:4px;">Consume all 3 Strongholds: ${escapeHtml(planet.strongholdNames.join(', '))}</div>
            <div style="font-size:0.8em;color:var(--accent-acid);">${escapeHtml(planet.unlocksText)}</div>
          </div>
        </div>

        <div>
          <div class="briefing-info-label">AVAILABLE BROOD STRAINS</div>
          <div class="briefing-strains">${strainPills}</div>
        </div>

        <div class="briefing-actions">
          <button type="button" class="btn btn-ghost" data-testid="btn-back" id="brief-back">BACK TO RIM</button>
          <button type="button" class="btn btn-primary" data-testid="btn-descend" id="brief-descend">DESCEND</button>
        </div>
      </div>
    `;

    container.querySelector('#brief-back')?.addEventListener('click', () => {
      this.clickSound(0.92);
      this.session.goGalaxy();
    });

    container.querySelector('#brief-descend')?.addEventListener('click', () => {
      this.clickSound(1.12);
      if (this.callbacks.onStartPlanet) {
        this.callbacks.onStartPlanet(planet.id);
      } else {
        this.session.startPlanet(planet.id);
      }
    });

    this.screenHost.appendChild(container);
  }

  // =========================================================================
  // 4. LANDING OVERLAY (THE WHISPER — OVER LIVE CANVAS)
  // =========================================================================
  private renderLandingOverlay(): void {
    const planet = getPlanet(this.session.activePlanetId);
    const activeIdx = Math.max(0, Math.min(planet.landingZones.length - 1, this.session.selectedLandingZoneIdx));

    const overlay = document.createElement('div');
    overlay.className = 'landing-overlay';
    overlay.setAttribute('data-testid', 'landing-overlay');

    const cardsHtml = planet.landingZones
      .map((lz, idx) => {
        const dangerCls =
          lz.danger === 'Safe' ? 'lz-tag-safe' : lz.danger === 'Moderate' ? 'lz-tag-mod' : 'lz-tag-hot';
        return `
          <button type="button" class="lz-card ${idx === activeIdx ? 'selected' : ''}" data-lz-idx="${idx}" data-testid="lz-${idx}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <strong style="font-size:1.02em;">${escapeHtml(lz.name)}</strong>
              <span class="lz-tags">
                <span class="lz-tag-rich">${lz.richness} Food</span>
                <span class="${dangerCls}">${lz.danger}</span>
              </span>
            </div>
            <div style="font-size:0.8em;color:var(--text-secondary);line-height:1.35;">${escapeHtml(lz.intel)}</div>
          </button>
        `;
      })
      .join('');

    overlay.innerHTML = `
      <div class="membrane-panel landing-banner">
        <div style="font-size:0.74em;text-transform:uppercase;letter-spacing:0.14em;color:var(--accent-core);">MOVEMENT I · THE WHISPER · ${escapeHtml(planet.name.toUpperCase())}</div>
        <div style="font-size:1.22em;margin-top:2px;">${renderHiveVoice('our scouts taste the soil. we choose where the seed-cysts fall.')}</div>
      </div>

      <div class="membrane-panel landing-dock">
        <div class="landing-zones-grid">${cardsHtml}</div>
        <div class="landing-footer">
          <button type="button" class="btn btn-ghost btn-sm" id="lz-back">BACK</button>
          <span style="font-size:0.82em;color:var(--text-secondary);">Click a landing site on the map or below to inspect terrain</span>
          <button type="button" class="btn btn-primary" data-testid="btn-drop-cysts" id="lz-drop">DROP SEED-CYSTS</button>
        </div>
      </div>
    `;

    overlay.querySelectorAll<HTMLButtonElement>('.lz-card').forEach((btn) => {
      const idx = Number.parseInt(btn.dataset.lzIdx ?? '0', 10);
      btn.addEventListener('click', () => {
        this.clickSound(1.04);
        this.selectLandingZoneIndex(idx);
      });
    });

    overlay.querySelector('#lz-back')?.addEventListener('click', () => {
      this.clickSound(0.92);
      this.session.openBriefing(planet.id);
    });

    overlay.querySelector('#lz-drop')?.addEventListener('click', () => {
      this.clickSound(1.16);
      const chosen = this.session.selectedLandingZoneIdx;
      if (this.callbacks.onSelectLandingZone) {
        this.callbacks.onSelectLandingZone(chosen);
      } else {
        this.session.chooseLandingZone(chosen);
      }
    });

    this.screenHost.appendChild(overlay);
    this.selectLandingZoneIndex(activeIdx);
  }

  // =========================================================================
  // 5. SILENCE OVERLAY (20s BLOOM FLOOD SEQUENCE)
  // =========================================================================
  private renderSilenceOverlay(): void {
    const planet = getPlanet(this.session.activePlanetId);
    const line = formatVictoryLine(planet.name);

    const overlay = document.createElement('div');
    overlay.className = 'silence-overlay';
    overlay.setAttribute('data-testid', 'silence-overlay');

    overlay.innerHTML = `
      <div class="silence-title">
        ${renderHiveVoice(line, 'hive-voice-xl')}
      </div>
      <button type="button" class="btn btn-ghost silence-skip" data-testid="btn-skip-silence" id="silence-skip">
        PROCEED TO TALLY
      </button>
    `;

    const skipBtn = overlay.querySelector<HTMLButtonElement>('#silence-skip');
    skipBtn?.addEventListener('click', () => {
      this.clickSound(1.0);
      this.callbacks.onSkipSilence?.();
    });

    this.silenceSkipTimer = window.setTimeout(() => {
      skipBtn?.classList.add('visible');
      this.silenceSkipTimer = null;
    }, 4000);

    this.screenHost.appendChild(overlay);
  }

  // =========================================================================
  // 6. TALLY SCREEN
  // =========================================================================
  private renderTallyScreen(): void {
    const tally: TallyReport = this.session.lastTally ?? {
      planetId: this.session.activePlanetId,
      victory: true,
      timeSec: 0,
      parSec: getPlanet(this.session.activePlanetId).parSeconds,
      peakSwarm: 0,
      totalSpawned: 0,
      totalLost: 0,
      defendersConsumed: 0,
      biomassHarvested: 0,
      biomassPreservedRatio: 1,
      adaptationsEvolved: 0,
      starsEarned: 1,
      starBreakdown: { conquered: true, underPar: true, preserved90: true },
      essenceHarvest: 0,
      essenceStars: 10,
      essenceTotal: 10,
      swarmTimeline: [0, 0],
    };

    const planet = getPlanet(tally.planetId);
    const preservedPct = Math.round(Math.max(0, Math.min(1, tally.biomassPreservedRatio)) * 100);
    const reduceMotion = this.session.save.settings.reduceMotion;

    const container = document.createElement('div');
    container.className = 'screen-full';
    container.setAttribute('data-testid', 'tally-screen');

    container.innerHTML = `
      <div class="membrane-panel tally-card">
        <div class="briefing-header">
          <div>
            <div style="font-size:0.74em;letter-spacing:0.14em;text-transform:uppercase;color:var(--accent-core);">HARVEST TALLY</div>
            <div class="briefing-planet-name">${escapeHtml(planet.name)}</div>
          </div>
          <div style="text-align:right;">
            <div class="planet-stars" style="font-size:1.5em;">${renderStarGlyphs(tally.starsEarned)}</div>
            <div class="font-mono" style="font-size:0.8em;color:var(--text-secondary);">${formatTime(tally.timeSec)} / Par ${formatTime(tally.parSec)}</div>
          </div>
        </div>

        <div class="tally-stats-grid">
          <div class="tally-stat-box">
            <div class="tally-stat-label">Time vs Par</div>
            <div class="tally-stat-num tabular">${formatTime(tally.timeSec)} <span style="font-size:0.65em;color:var(--text-secondary);">/ ${formatTime(tally.parSec)}</span></div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Peak Swarm</div>
            <div class="tally-stat-num tabular" data-roll-target="${tally.peakSwarm}" data-roll-fmt="exact">${reduceMotion ? formatExact(tally.peakSwarm) : '0'}</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Broods Spawned</div>
            <div class="tally-stat-num tabular" data-roll-target="${tally.totalSpawned}" data-roll-fmt="exact">${reduceMotion ? formatExact(tally.totalSpawned) : '0'}</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Swarm Lost</div>
            <div class="tally-stat-num tabular" data-roll-target="${tally.totalLost}" data-roll-fmt="exact">${reduceMotion ? formatExact(tally.totalLost) : '0'}</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Defenders Consumed</div>
            <div class="tally-stat-num tabular" data-roll-target="${tally.defendersConsumed}" data-roll-fmt="exact">${reduceMotion ? formatExact(tally.defendersConsumed) : '0'}</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Biomass Harvested</div>
            <div class="tally-stat-num tabular" style="color:var(--accent-acid);" data-roll-target="${Math.round(tally.biomassHarvested)}" data-roll-fmt="big">${reduceMotion ? formatBig(tally.biomassHarvested) : '0'}</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Biomass Preserved</div>
            <div class="tally-stat-num tabular">${preservedPct}%</div>
          </div>
          <div class="tally-stat-box">
            <div class="tally-stat-label">Adaptations Evolved</div>
            <div class="tally-stat-num tabular">${tally.adaptationsEvolved}</div>
          </div>
        </div>

        <div class="tally-chart-box">
          <div class="briefing-info-label" style="margin-bottom:4px;">SWARM POPULATION OVER TIME</div>
          ${buildSwarmChartSvg(tally.swarmTimeline, tally.peakSwarm)}
        </div>

        <div class="tally-stars-row">
          <div class="star-card ${tally.starBreakdown.conquered ? 'earned' : ''}">
            <span class="star-glyph">★</span>
            <div>
              <div style="font-weight:700;font-size:0.88em;">World Remembered</div>
              <div style="font-size:0.78em;color:var(--text-secondary);">Destroy every Stronghold</div>
            </div>
          </div>
          <div class="star-card ${tally.starBreakdown.underPar ? 'earned' : ''}">
            <span class="star-glyph">★</span>
            <div>
              <div style="font-weight:700;font-size:0.88em;">Swift Harvest</div>
              <div style="font-size:0.78em;color:var(--text-secondary);">Finish under Par (${formatTime(tally.parSec)})</div>
            </div>
          </div>
          <div class="star-card ${tally.starBreakdown.preserved90 ? 'earned' : ''}">
            <span class="star-glyph">★</span>
            <div>
              <div style="font-weight:700;font-size:0.88em;">Unscorched Feast</div>
              <div style="font-size:0.78em;color:var(--text-secondary);">Preserve ≥ 90% planet biomass</div>
            </div>
          </div>
        </div>

        <div class="tally-essence-bar">
          <div>
            <div style="font-size:0.76em;text-transform:uppercase;letter-spacing:0.1em;color:var(--text-secondary);">ESSENCE GAINED</div>
            <div class="font-mono" style="font-size:0.85em;color:var(--text-primary);">
              Harvest +${tally.essenceHarvest} E · New Stars +${tally.essenceStars} E
            </div>
          </div>
          <div style="text-align:right;">
            <span style="font-size:1.35em;font-weight:700;color:var(--accent-core);">+${tally.essenceTotal} ESSENCE</span>
            <div class="font-mono" style="font-size:0.78em;color:var(--text-secondary);">Total Archive: ${this.session.save.essence} E</div>
          </div>
        </div>

        <div class="tally-footer-line">
          ${renderHiveVoice(formatVictoryLine(planet.name))}
        </div>

        <div class="tally-actions">
          <button type="button" class="btn btn-primary" data-testid="btn-tally-archive" id="tally-archive">THE ARCHIVE</button>
          <button type="button" class="btn" data-testid="btn-tally-galaxy" id="tally-galaxy">GALAXY MAP</button>
          <button type="button" class="btn btn-ghost" data-testid="btn-tally-replay" id="tally-replay">REPLAY</button>
        </div>
      </div>
    `;

    container.querySelector('#tally-archive')?.addEventListener('click', () => {
      this.clickSound(1.06);
      this.session.goArchive();
    });
    container.querySelector('#tally-galaxy')?.addEventListener('click', () => {
      this.clickSound(1.0);
      this.session.goGalaxy();
    });
    container.querySelector('#tally-replay')?.addEventListener('click', () => {
      this.clickSound(1.04);
      if (this.callbacks.onRestartPlanet) {
        this.callbacks.onRestartPlanet();
      } else {
        this.session.retryPlanet();
      }
    });

    this.screenHost.appendChild(container);

    // Smooth rolling animation for tally counters (unless reduceMotion)
    if (!reduceMotion) {
      const nodes = Array.from(container.querySelectorAll<HTMLElement>('[data-roll-target]'));
      const t0 = performance.now();
      const durationMs = 950;
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / durationMs);
        const eased = 1 - Math.pow(1 - p, 3);
        for (const el of nodes) {
          const target = Number.parseFloat(el.dataset.rollTarget ?? '0');
          const val = target * eased;
          el.textContent = el.dataset.rollFmt === 'big' ? formatBig(val) : formatExact(val);
        }
        if (p < 1) {
          this.tallyAnimFrame = window.requestAnimationFrame(tick);
        } else {
          this.tallyAnimFrame = null;
        }
      };
      this.tallyAnimFrame = window.requestAnimationFrame(tick);
    }
  }

  // =========================================================================
  // 7. DEFEAT SCREEN
  // =========================================================================
  private renderDefeatScreen(): void {
    const planet = getPlanet(this.session.activePlanetId);
    const tally = this.session.lastTally;

    const container = document.createElement('div');
    container.className = 'screen-full';
    container.setAttribute('data-testid', 'defeat-screen');

    container.innerHTML = `
      <div class="membrane-panel defeat-card">
        <div style="font-size:0.78em;letter-spacing:0.14em;text-transform:uppercase;color:var(--accent-danger);">BROODHEART SILENCED · ${escapeHtml(planet.name.toUpperCase())}</div>
        <div style="font-size:1.75em;margin:4px 0;">
          ${renderHiveVoice(VOICE_LINES.defeat.hive, 'hive-voice-block')}
        </div>
        ${
          tally
            ? `<div class="font-mono" style="font-size:0.84em;color:var(--text-secondary);">
                Survived ${formatTime(tally.timeSec)} · Peak Swarm ${formatExact(tally.peakSwarm)} · Harvested ${formatBig(tally.biomassHarvested)} B
              </div>`
            : ''
        }
        <div style="display:flex;gap:12px;margin-top:8px;">
          <button type="button" class="btn btn-primary" data-testid="btn-retry" id="defeat-retry">RETRY ${escapeHtml(planet.name.toUpperCase())}</button>
          <button type="button" class="btn btn-ghost" data-testid="btn-defeat-galaxy" id="defeat-galaxy">GALAXY MAP</button>
        </div>
      </div>
    `;

    container.querySelector('#defeat-retry')?.addEventListener('click', () => {
      this.clickSound(1.06);
      if (this.callbacks.onRestartPlanet) {
        this.callbacks.onRestartPlanet();
      } else {
        this.session.retryPlanet();
      }
    });

    container.querySelector('#defeat-galaxy')?.addEventListener('click', () => {
      this.clickSound(0.92);
      this.session.goGalaxy();
    });

    this.screenHost.appendChild(container);
  }

  // =========================================================================
  // 8. THE ARCHIVE (META UPGRADES + ABSORBED GENES)
  // =========================================================================
  private renderArchiveScreen(): void {
    const save = this.session.save;

    const container = document.createElement('div');
    container.className = 'screen-full archive-screen';
    container.setAttribute('data-testid', 'archive-screen');

    const upgradeCardsHtml = ARCHIVE_UPGRADES.map((u) => {
      const rank = Math.max(0, Math.min(u.maxRank, save.archiveRanks[u.id] ?? 0));
      const maxed = rank >= u.maxRank;
      const nextCost = maxed ? null : (u.costs[rank] ?? null);
      const affordable = nextCost !== null && save.essence >= nextCost;

      let segs = '';
      for (let i = 0; i < u.maxRank; i++) {
        segs += `<span class="rank-seg ${i < rank ? 'filled' : ''}"></span>`;
      }

      return `
        <div class="membrane-panel archive-card ${maxed ? 'maxed' : ''}">
          <div style="display:flex;flex-direction:column;gap:5px;">
            <div style="display:flex;justify-content:space-between;align-items:baseline;gap:6px;">
              <strong style="font-size:0.98em;">${escapeHtml(u.name)}</strong>
              <span class="font-mono" style="font-size:0.78em;color:var(--accent-core);">${rank}/${u.maxRank}</span>
            </div>
            <div class="rank-bars">${segs}</div>
            <div style="font-size:0.8em;color:var(--text-secondary);">${escapeHtml(u.desc)}</div>
          </div>
          <button
            type="button"
            class="btn btn-sm ${maxed ? 'btn-ghost' : affordable ? 'btn-primary' : 'btn-ghost'}"
            data-upgrade-id="${u.id}"
            data-testid="upgrade-${u.id}"
            ${maxed || !affordable ? 'disabled' : ''}
          >
            ${maxed ? 'REMEMBERED (MAX)' : `INFUSE · ${nextCost} E`}
          </button>
        </div>
      `;
    }).join('');

    const genesHtml = GENE_LIST.map((g) => {
      const absorbed = save.conqueredPlanets.includes(g.planetId);
      const planet = getPlanet(g.planetId);
      return `
        <div class="membrane-panel gene-card ${absorbed ? 'absorbed' : 'locked'}">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong style="color:${absorbed ? 'var(--accent-acid)' : 'var(--text-primary)'};">${escapeHtml(g.name)}</strong>
            <span class="font-mono" style="font-size:0.72em;color:${absorbed ? 'var(--accent-acid)' : 'var(--text-secondary)'};">
              ${absorbed ? 'ABSORBED' : `CONQUER ${planet.name.toUpperCase()}`}
            </span>
          </div>
          <div style="font-size:0.82em;color:var(--text-secondary);">${escapeHtml(g.desc)}</div>
        </div>
      `;
    }).join('');

    container.innerHTML = `
      <div class="archive-container">
        <div class="archive-header">
          <div>
            <div class="galaxy-title">THE ARCHIVE</div>
            <div style="font-size:1.05em;">${renderHiveVoice('feed well, and the susurrus grants you more of itself.')}</div>
          </div>
          <div style="display:flex;align-items:center;gap:10px;">
            <div class="essence-pill tabular" data-testid="archive-essence">${save.essence} ESSENCE</div>
            <button type="button" class="btn" data-testid="btn-archive-back" id="archive-back">BACK TO GALAXY MAP</button>
          </div>
        </div>

        <div class="briefing-info-label">PERMANENT WILL INFUSIONS</div>
        <div class="archive-grid">${upgradeCardsHtml}</div>

        <div class="briefing-info-label" style="margin-top:6px;">ABSORBED PLANETARY GENES</div>
        <div class="genes-grid">${genesHtml}</div>
      </div>
    `;

    container.querySelectorAll<HTMLButtonElement>('[data-upgrade-id]').forEach((btn) => {
      const id = btn.dataset.upgradeId ?? '';
      btn.addEventListener('click', () => {
        if (this.session.buyUpgrade(id)) {
          this.audio?.playEvolveChime();
          this.sync();
        }
      });
    });

    container.querySelector('#archive-back')?.addEventListener('click', () => {
      this.clickSound(0.95);
      this.session.goGalaxy();
    });

    this.screenHost.appendChild(container);
  }

  // =========================================================================
  // 9. PAUSE MODAL
  // =========================================================================
  private buildPauseModal(): void {
    this.pauseBackdrop.innerHTML = `
      <div class="membrane-panel modal-card">
        <div class="modal-title">PAUSED</div>
        <div style="text-align:center;font-size:1.08em;">${renderHiveVoice('we hold our breath. the choir waits.')}</div>
        <div class="pause-btn-stack">
          <button type="button" class="btn btn-primary" data-testid="btn-resume" id="pause-resume">RESUME</button>
          <button type="button" class="btn" data-testid="btn-restart" id="pause-restart">RESTART PLANET</button>
          <button type="button" class="btn" id="pause-settings">SETTINGS</button>
          <button type="button" class="btn btn-danger" data-testid="btn-abandon" id="pause-abandon">ABANDON TO GALAXY MAP</button>
        </div>
      </div>
    `;

    this.pauseBackdrop.querySelector('#pause-resume')?.addEventListener('click', () => {
      this.clickSound(1.04);
      this.session.setPaused(false);
    });
    this.pauseBackdrop.querySelector('#pause-restart')?.addEventListener('click', () => {
      this.clickSound(1.0);
      this.session.setPaused(false);
      if (this.callbacks.onRestartPlanet) {
        this.callbacks.onRestartPlanet();
      } else {
        this.session.retryPlanet();
      }
    });
    this.pauseBackdrop.querySelector('#pause-settings')?.addEventListener('click', () => {
      this.clickSound(0.96);
      this.session.setSettingsOpen(true);
    });
    this.pauseBackdrop.querySelector('#pause-abandon')?.addEventListener('click', () => {
      this.clickSound(0.88);
      this.session.setPaused(false);
      if (this.callbacks.onAbandonToGalaxy) {
        this.callbacks.onAbandonToGalaxy();
      } else {
        this.session.goGalaxy();
      }
    });
  }

  // =========================================================================
  // 10. SETTINGS MODAL
  // =========================================================================
  private renderSettingsModal(): void {
    const st = this.session.save.settings;
    const masterPct = Math.round(st.masterVolume * 100);
    const sfxPct = Math.round(st.sfxVolume * 100);
    const dronePct = Math.round(st.droneVolume * 100);
    const scalePct = Math.max(90, Math.min(150, st.uiScale));

    this.settingsBackdrop.innerHTML = `
      <div class="membrane-panel modal-card">
        <div class="modal-title">SETTINGS</div>

        <label class="settings-row">
          <span>Master Volume</span>
          <span style="display:flex;align-items:center;gap:8px;">
            <input type="range" id="set-master" min="0" max="100" value="${masterPct}"/>
            <span class="font-mono tabular" id="val-master" style="min-width:38px;text-align:right;">${masterPct}%</span>
          </span>
        </label>

        <label class="settings-row">
          <span>SFX Volume</span>
          <span style="display:flex;align-items:center;gap:8px;">
            <input type="range" id="set-sfx" min="0" max="100" value="${sfxPct}"/>
            <span class="font-mono tabular" id="val-sfx" style="min-width:38px;text-align:right;">${sfxPct}%</span>
          </span>
        </label>

        <label class="settings-row">
          <span>Swarm Ambience Volume</span>
          <span style="display:flex;align-items:center;gap:8px;">
            <input type="range" id="set-drone" min="0" max="100" value="${dronePct}"/>
            <span class="font-mono tabular" id="val-drone" style="min-width:38px;text-align:right;">${dronePct}%</span>
          </span>
        </label>

        <label class="settings-row">
          <span>Mute All Audio [M]</span>
          <input type="checkbox" id="set-mute" ${st.muted ? 'checked' : ''}/>
        </label>

        <hr class="settings-divider"/>

        <label class="settings-row">
          <span>UI Scale (90%–150%)</span>
          <span style="display:flex;align-items:center;gap:8px;">
            <input type="range" id="set-scale" min="90" max="150" step="5" value="${scalePct}"/>
            <span class="font-mono tabular" id="val-scale" style="min-width:38px;text-align:right;">${scalePct}%</span>
          </span>
        </label>

        <label class="settings-row">
          <span>Reduce Motion</span>
          <input type="checkbox" id="set-reduce-motion" ${st.reduceMotion ? 'checked' : ''}/>
        </label>

        <label class="settings-row">
          <span>Onboarding Hints [H]</span>
          <input type="checkbox" id="set-hints" ${st.hintsEnabled ? 'checked' : ''}/>
        </label>

        <hr class="settings-divider"/>

        <div class="settings-footer">
          <button type="button" class="btn btn-danger btn-sm" id="set-reset">RESET SAVE</button>
          <button type="button" class="btn btn-primary" data-testid="btn-settings-close" id="set-close">DONE</button>
        </div>
      </div>
    `;

    const bindRange = (inputId: string, valId: string, onChange: (val: number) => void) => {
      const inp = this.settingsBackdrop.querySelector<HTMLInputElement>(`#${inputId}`);
      const out = this.settingsBackdrop.querySelector<HTMLSpanElement>(`#${valId}`);
      inp?.addEventListener('input', () => {
        const v = Number.parseInt(inp.value, 10);
        if (out) out.textContent = `${v}%`;
        onChange(v);
      });
    };

    bindRange('set-master', 'val-master', (v) => {
      this.session.updateSettings({ masterVolume: v / 100 });
      this.applySettingsToDom(this.session.save.settings);
    });
    bindRange('set-sfx', 'val-sfx', (v) => {
      this.session.updateSettings({ sfxVolume: v / 100 });
      this.applySettingsToDom(this.session.save.settings);
    });
    bindRange('set-drone', 'val-drone', (v) => {
      this.session.updateSettings({ droneVolume: v / 100 });
      this.applySettingsToDom(this.session.save.settings);
    });
    bindRange('set-scale', 'val-scale', (v) => {
      this.session.updateSettings({ uiScale: v });
      this.applySettingsToDom(this.session.save.settings);
    });

    this.settingsBackdrop.querySelector<HTMLInputElement>('#set-mute')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.session.updateSettings({ muted: checked });
      this.applySettingsToDom(this.session.save.settings);
    });

    this.settingsBackdrop.querySelector<HTMLInputElement>('#set-reduce-motion')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.session.updateSettings({ reduceMotion: checked });
      this.applySettingsToDom(this.session.save.settings);
    });

    this.settingsBackdrop.querySelector<HTMLInputElement>('#set-hints')?.addEventListener('change', (e) => {
      const checked = (e.target as HTMLInputElement).checked;
      this.session.updateSettings({ hintsEnabled: checked });
      this.applySettingsToDom(this.session.save.settings);
    });

    const resetBtn = this.settingsBackdrop.querySelector<HTMLButtonElement>('#set-reset');
    resetBtn?.addEventListener('click', () => {
      if (!this.resetConfirmArmed) {
        this.resetConfirmArmed = true;
        resetBtn.textContent = 'CONFIRM WIPE SAVE';
        this.clickSound(0.8);
      } else {
        this.resetConfirmArmed = false;
        this.clickSound(0.7);
        this.session.resetProgress();
        this.session.setSettingsOpen(false);
        this.applySettingsToDom(this.session.save.settings);
        this.sync();
      }
    });

    this.settingsBackdrop.querySelector('#set-close')?.addEventListener('click', () => {
      this.clickSound(1.02);
      this.session.setSettingsOpen(false);
    });
  }

  destroy(): void {
    this.clearTimers();
    this.rootEl.remove();
  }
}
