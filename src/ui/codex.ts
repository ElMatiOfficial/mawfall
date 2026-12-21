/// <reference types="vite/client" />

import type { AudioEngine } from '../audio/mixer';
import { DEF_STRUCTURES, DEF_UNITS } from '../data/defenders';
import {
  getDamageTypeLabel,
  getDefStructCounter,
  getDefStructName,
  getDefStructThreat,
  getDefUnitCounter,
  getDefUnitName,
  getDefUnitThreat,
  getHiveStructDesc,
  getHiveStructName,
  getHiveStructUpgradeDesc,
  getHiveStructUpgradeName,
  getLanguage,
  getPlanetText,
  getStrainAbility,
  getStrainName,
  getStrainRole,
  onLanguageChange,
  t,
} from '../data/i18n';
import { STRAIN_LIST } from '../data/strains';
import { ECONOMY_CONFIG, HIVE_STRUCTURES } from '../data/structures';
import type { GameSession } from '../game/stateMachine';
import { ATLAS_FRAMES, ATLAS_HEIGHT, ATLAS_WIDTH } from '../render/atlasData';
import {
  DefStructId,
  DefUnitId,
  HiveStructId,
  StrainId,
  type DefStructType,
  type DefUnitType,
  type HiveStructType,
  type StrainType,
} from '../sim/constants';
import {
  canUpgradeStructureType,
  isStructureTypeUpgraded,
  upgradeStructureType,
} from '../sim/simulation';
import type { PlanetId } from '../sim/types';
import type { SimWorld } from '../sim/world';
import {
  createDamageTypeIconSvg,
  DAMAGE_TYPE_VISUALS,
  escapeHtml,
  formatBig,
  renderHiveVoice,
} from './keyArt';

export type CodexTab = 'all' | 'strains' | 'structures' | 'defenders';

const HIVE_STRUCT_ORDER: readonly HiveStructType[] = [
  HiveStructId.Broodheart,
  HiveStructId.BirthingPit,
  HiveStructId.GutPool,
  HiveStructId.ChoirSpire,
  HiveStructId.Breach,
];

const DEF_UNIT_ORDER: readonly DefUnitType[] = [
  DefUnitId.Militia,
  DefUnitId.TorchTrooper,
  DefUnitId.Gracer,
];

const DEF_STRUCT_ORDER: readonly DefStructType[] = [
  DefStructId.Redoubt,
  DefStructId.Mortar,
  DefStructId.Flak,
  DefStructId.Glasslance,
  DefStructId.Rampart,
  DefStructId.Gate,
  DefStructId.ShieldMast,
  DefStructId.Uplink,
  DefStructId.ScorchSilo,
  DefStructId.LandingPad,
  DefStructId.Stronghold,
];

const STRAIN_UNLOCK_PLANET: Partial<Record<StrainType, PlanetId>> = {
  [StrainId.Bulwark]: 'oriel',
  [StrainId.Murmur]: 'oriel',
  [StrainId.Delver]: 'oriel',
  [StrainId.Cantor]: 'rimeholt',
};

const ATLAS_URL: string = (() => {
  const baseUrl =
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.BASE_URL === 'string'
      ? import.meta.env.BASE_URL
      : '/';
  return `${baseUrl}atlas.png`;
})();

function countAtlasFrames(baseKey: string): number {
  let count = 0;
  while (ATLAS_FRAMES[`${baseKey}_${count}`]) {
    count++;
  }
  return count;
}

function renderAtlasSpriteBox(
  baseKey: string,
  altLabel: string,
  boxInnerMaxPx = 46,
  extraBoxClass = ''
): string {
  const frameCount = countAtlasFrames(baseKey);
  const frame = ATLAS_FRAMES[`${baseKey}_0`];
  if (!frame) {
    return `<div class="codex-sprite-box ${extraBoxClass}" aria-label="${escapeHtml(altLabel)}"></div>`;
  }
  const scale = Math.min(boxInnerMaxPx / frame.w, boxInnerMaxPx / frame.h);
  const drawW = (frame.w * scale).toFixed(2);
  const drawH = (frame.h * scale).toFixed(2);
  const bgW = (ATLAS_WIDTH * scale).toFixed(2);
  const bgH = (ATLAS_HEIGHT * scale).toFixed(2);
  const bgX = (-frame.x * scale).toFixed(2);
  const bgY = (-frame.y * scale).toFixed(2);

  return `
    <div class="codex-sprite-box ${extraBoxClass}" role="img" aria-label="${escapeHtml(altLabel)}">
      <div
        class="codex-sprite"
        data-sprite-base="${escapeHtml(baseKey)}"
        data-sprite-frames="${frameCount}"
        data-sprite-scale="${scale.toFixed(6)}"
        style="width:${drawW}px;height:${drawH}px;background-image:url('${ATLAS_URL}');background-size:${bgW}px ${bgH}px;background-position:${bgX}px ${bgY}px;"
      ></div>
    </div>
  `;
}

/**
 * Bilingual illustrated Bestiary & Field Guide Hub:
 * - ALL gallery (28 units & buildings with animated sprites)
 * - Hive Strains (7 organisms)
 * - Hive Structures & Pods (6 entries + live Global Evolutions)
 * - Compact Foes & Fortifications (4 units/fauna + 11 buildings with Hive Counters)
 */
export class CodexUI {
  readonly rootEl: HTMLDivElement;
  onOpenChange?: (open: boolean) => void;

  private readonly modalEl: HTMLDivElement;
  private readonly session: GameSession;
  private readonly world: SimWorld;
  private readonly audio: AudioEngine | null;
  private readonly unsubLanguage: () => void;

  private openState = false;
  private activeTab: CodexTab = 'strains';
  private lastRenderHash = '';
  private lastAnimTick = -1;
  private spriteEls: HTMLDivElement[] = [];

  constructor(
    parent: HTMLElement,
    session: GameSession,
    world: SimWorld,
    audio?: AudioEngine | null,
    onOpenChange?: (open: boolean) => void
  ) {
    this.session = session;
    this.world = world;
    this.audio = audio ?? null;
    this.onOpenChange = onOpenChange;

    this.rootEl = document.createElement('div');
    this.rootEl.className = 'codex-backdrop hidden';
    this.rootEl.setAttribute('data-testid', 'codex-modal');

    this.modalEl = document.createElement('div');
    this.modalEl.className = 'membrane-panel codex-modal';
    this.modalEl.setAttribute('role', 'dialog');
    this.modalEl.setAttribute('aria-modal', 'true');
    this.rootEl.appendChild(this.modalEl);

    // Click outside modal card closes cleanly
    this.rootEl.addEventListener('pointerdown', (e) => {
      if (e.target === this.rootEl) {
        e.stopPropagation();
        this.close();
      }
    });

    parent.appendChild(this.rootEl);

    this.unsubLanguage = onLanguageChange(() => {
      this.lastRenderHash = '';
      if (this.openState) {
        this.render(false);
      }
    });
  }

  isOpen(): boolean {
    return this.openState;
  }

  open(tab?: CodexTab): void {
    const nextTab = tab ?? this.activeTab;
    const wasOpen = this.openState;
    const tabChanged = nextTab !== this.activeTab;
    this.activeTab = nextTab;
    this.openState = true;
    this.rootEl.classList.remove('hidden');

    if (!wasOpen || tabChanged) {
      this.lastRenderHash = '';
      this.render(tabChanged || !wasOpen);
    } else {
      this.sync();
    }

    if (!wasOpen) {
      this.audio?.playUiClick(1.04);
      this.onOpenChange?.(true);
    }
  }

  close(): void {
    if (!this.openState) return;
    this.openState = false;
    this.rootEl.classList.add('hidden');
    this.audio?.playUiClick(0.9);
    this.onOpenChange?.(false);
  }

  toggle(tab?: CodexTab): void {
    if (this.openState && (tab === undefined || tab === this.activeTab)) {
      this.close();
    } else {
      this.open(tab);
    }
  }

  sync(): void {
    if (!this.openState) return;
    const hash = this.computeStateHash();
    if (hash !== this.lastRenderHash) {
      this.render(false);
    }
  }

  /**
   * Cycles multi-frame specimen sprites gently (~2.8 Hz) while open.
   * Driven from main.ts frame loop so it pauses cleanly under Reduce Motion and frozen captures.
   */
  animateSprites(nowMs: number, reduceMotion: boolean): void {
    if (!this.openState || this.spriteEls.length === 0) return;
    const step = reduceMotion ? 0 : Math.floor(nowMs / 360);
    if (step === this.lastAnimTick) return;
    this.lastAnimTick = step;

    for (let i = 0; i < this.spriteEls.length; i++) {
      const el = this.spriteEls[i];
      const count = Number.parseInt(el.dataset.spriteFrames ?? '1', 10);
      if (count <= 1) continue;
      const base = el.dataset.spriteBase ?? '';
      const scale = Number.parseFloat(el.dataset.spriteScale ?? '1');
      const idx = (step + i) % count;
      const frame = ATLAS_FRAMES[`${base}_${idx}`];
      if (!frame) continue;
      el.style.backgroundPosition = `${(-frame.x * scale).toFixed(2)}px ${(-frame.y * scale).toFixed(2)}px`;
    }
  }

  private isInActiveMatch(): boolean {
    return this.session.screen === 'play' && this.world.phase === 'play';
  }

  private getUnlockedStrains(): readonly StrainType[] {
    if (this.session.screen === 'play') {
      return this.world.bonuses.unlockedStrains;
    }
    return this.session.getCampaignBonuses().unlockedStrains;
  }

  private computeStateHash(): string {
    const inMatch = this.isInActiveMatch();
    const pitUpg = inMatch && isStructureTypeUpgraded(this.world, HiveStructId.BirthingPit) ? 1 : 0;
    const gutUpg = inMatch && isStructureTypeUpgraded(this.world, HiveStructId.GutPool) ? 1 : 0;
    const spireUpg = inMatch && isStructureTypeUpgraded(this.world, HiveStructId.ChoirSpire) ? 1 : 0;
    const pitCan = inMatch && canUpgradeStructureType(this.world, HiveStructId.BirthingPit) ? 1 : 0;
    const gutCan = inMatch && canUpgradeStructureType(this.world, HiveStructId.GutPool) ? 1 : 0;
    const spireCan = inMatch && canUpgradeStructureType(this.world, HiveStructId.ChoirSpire) ? 1 : 0;
    const bioInt = inMatch ? Math.floor(this.world.biomass) : -1;
    const unlocked = this.getUnlockedStrains().join(',');
    return `${getLanguage()}|${this.activeTab}|${inMatch ? 1 : 0}|${bioInt}|${pitUpg}${gutUpg}${spireUpg}|${pitCan}${gutCan}${spireCan}|${unlocked}`;
  }

  private render(resetScroll: boolean): void {
    const prevBody = this.modalEl.querySelector<HTMLDivElement>('.codex-body');
    const savedScroll = resetScroll ? 0 : (prevBody?.scrollTop ?? 0);

    this.lastRenderHash = this.computeStateHash();
    this.lastAnimTick = -1;

    const inMatch = this.isInActiveMatch();
    const unitB = t('common.biomassUnit');
    const biomassPillHtml = inMatch
      ? `<div class="codex-biomass-pill tabular">${escapeHtml(t('hud.biomass'))}: <strong>${formatBig(this.world.biomass)} ${escapeHtml(unitB)}</strong></div>`
      : '';

    let bodyHtml = '';
    if (this.activeTab === 'all') {
      bodyHtml = this.renderAllGalleryTab();
    } else if (this.activeTab === 'strains') {
      bodyHtml = this.renderStrainsTab();
    } else if (this.activeTab === 'structures') {
      bodyHtml = this.renderStructuresTab();
    } else {
      bodyHtml = this.renderDefendersTab();
    }

    const totalHiveStructs = HIVE_STRUCT_ORDER.length + 1; // + Seed-Cyst
    const totalDefCount = DEF_UNIT_ORDER.length + 1 + DEF_STRUCT_ORDER.length; // + Dropship
    const totalAllCount = STRAIN_LIST.length + totalHiveStructs + totalDefCount;

    this.modalEl.innerHTML = `
      <div class="codex-header">
        <div class="codex-title-wrap">
          <div class="codex-title">${escapeHtml(t('codex.title'))}</div>
          <div class="codex-subtitle">${renderHiveVoice(t('codex.subtitle'))}</div>
        </div>
        <div class="codex-header-right">
          ${biomassPillHtml}
          <button type="button" class="btn btn-sm btn-ghost codex-close-btn" data-testid="codex-close" id="codex-close" aria-label="${escapeHtml(t('common.close'))}">✕</button>
        </div>
      </div>

      <div class="codex-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected="${this.activeTab === 'all' ? 'true' : 'false'}"
          class="codex-tab-btn ${this.activeTab === 'all' ? 'active' : ''}"
          data-codex-tab="all"
          data-testid="codex-tab-all"
        >
          ${escapeHtml(t('codex.tab.all'))}
          <span class="codex-tab-count">${totalAllCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${this.activeTab === 'strains' ? 'true' : 'false'}"
          class="codex-tab-btn ${this.activeTab === 'strains' ? 'active' : ''}"
          data-codex-tab="strains"
          data-testid="codex-tab-strains"
        >
          ${escapeHtml(t('codex.tab.strains'))}
          <span class="codex-tab-count">${STRAIN_LIST.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${this.activeTab === 'structures' ? 'true' : 'false'}"
          class="codex-tab-btn ${this.activeTab === 'structures' ? 'active' : ''}"
          data-codex-tab="structures"
          data-testid="codex-tab-structures"
        >
          ${escapeHtml(t('codex.tab.structures'))}
          <span class="codex-tab-count">${totalHiveStructs}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected="${this.activeTab === 'defenders' ? 'true' : 'false'}"
          class="codex-tab-btn ${this.activeTab === 'defenders' ? 'active' : ''}"
          data-codex-tab="defenders"
          data-testid="codex-tab-defenders"
        >
          ${escapeHtml(t('codex.tab.defenders'))}
          <span class="codex-tab-count">${totalDefCount}</span>
        </button>
      </div>

      <div class="codex-body">
        ${bodyHtml}
      </div>

      <div class="codex-footer">
        <span>${escapeHtml(t('codex.closeHint'))}</span>
      </div>
    `;

    // Cache live sprite elements for smooth animation
    this.spriteEls = Array.from(this.modalEl.querySelectorAll<HTMLDivElement>('.codex-sprite'));

    // Restore scroll position on live sync updates
    const nextBody = this.modalEl.querySelector<HTMLDivElement>('.codex-body');
    if (nextBody && savedScroll > 0) {
      nextBody.scrollTop = savedScroll;
    }

    // Bind close button
    this.modalEl.querySelector('#codex-close')?.addEventListener('click', () => {
      this.close();
    });

    // Bind tab buttons
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-codex-tab]').forEach((btn) => {
      const tab = btn.dataset.codexTab as CodexTab;
      btn.addEventListener('click', () => {
        if (tab === this.activeTab) return;
        this.audio?.playUiClick(1.03);
        this.activeTab = tab;
        this.lastRenderHash = '';
        this.render(true);
      });
    });

    // Bind gallery jump-to-tab cards
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-gallery-jump]').forEach((card) => {
      const targetTab = card.dataset.galleryJump as CodexTab;
      card.addEventListener('click', () => {
        this.audio?.playUiClick(1.04);
        this.activeTab = targetTab;
        this.lastRenderHash = '';
        this.render(true);
      });
    });

    // Bind live Global Evolution buttons on Structures tab
    this.modalEl.querySelectorAll<HTMLButtonElement>('[data-codex-evolve]').forEach((btn) => {
      const kind = Number.parseInt(btn.dataset.codexEvolve ?? '-1', 10) as HiveStructType;
      btn.addEventListener('click', () => {
        if (!this.isInActiveMatch()) return;
        if (upgradeStructureType(this.world, kind)) {
          this.audio?.playEvolveChime();
          this.lastRenderHash = '';
          this.render(false);
        } else {
          this.audio?.playUiClick(0.72);
        }
      });
    });
  }

  private renderAllGalleryTab(): string {
    const unitB = t('common.biomassUnit');
    const unlockedSet = new Set<StrainType>(this.getUnlockedStrains());

    const strainTiles = STRAIN_LIST.map((s) => {
      const name = getStrainName(s.id);
      const role = getStrainRole(s.id);
      const unlocked = unlockedSet.has(s.id);
      return `
        <button
          type="button"
          class="codex-gallery-card ${unlocked ? '' : 'locked'}"
          data-gallery-jump="strains"
          data-testid="bestiary-tile-${s.key}"
        >
          ${renderAtlasSpriteBox(s.key, name, 48, 'codex-sprite-box-lg')}
          <div class="codex-gallery-info">
            <div class="codex-gallery-top">
              <span class="codex-gallery-name">${escapeHtml(name)}</span>
              <span class="codex-gallery-stat tabular">${s.cost} ${escapeHtml(unitB)}</span>
            </div>
            <div class="codex-gallery-role">${escapeHtml(role)}</div>
          </div>
        </button>
      `;
    }).join('');

    const hiveStructTiles =
      HIVE_STRUCT_ORDER.map((kind) => {
        const def = HIVE_STRUCTURES[kind];
        const name = getHiveStructName(kind);
        const desc = getHiveStructDesc(kind);
        const badge = def.cost > 0 ? `${def.cost} ${unitB}` : `${def.footprint}×${def.footprint}`;
        return `
          <button
            type="button"
            class="codex-gallery-card"
            data-gallery-jump="structures"
            data-testid="bestiary-tile-${def.key}"
          >
            ${renderAtlasSpriteBox(def.key, name, 48, 'codex-sprite-box-lg')}
            <div class="codex-gallery-info">
              <div class="codex-gallery-top">
                <span class="codex-gallery-name">${escapeHtml(name)}</span>
                <span class="codex-gallery-stat tabular">${escapeHtml(badge)}</span>
              </div>
              <div class="codex-gallery-role">${escapeHtml(desc)}</div>
            </div>
          </button>
        `;
      }).join('') +
      `
        <button
          type="button"
          class="codex-gallery-card"
          data-gallery-jump="structures"
          data-testid="bestiary-tile-seed_cyst"
        >
          ${renderAtlasSpriteBox('seed_cyst', t('codex.seedCyst.name'), 48, 'codex-sprite-box-lg')}
          <div class="codex-gallery-info">
            <div class="codex-gallery-top">
              <span class="codex-gallery-name">${escapeHtml(t('codex.seedCyst.name'))}</span>
              <span class="codex-gallery-stat">${escapeHtml(t('codex.seedCyst.tag'))}</span>
            </div>
            <div class="codex-gallery-role">${escapeHtml(t('codex.seedCyst.desc'))}</div>
          </div>
        </button>
      `;

    const defUnitTiles =
      DEF_UNIT_ORDER.map((uid) => {
        const def = DEF_UNITS[uid];
        const name = getDefUnitName(uid);
        const threat = getDefUnitThreat(uid);
        return `
          <button
            type="button"
            class="codex-gallery-card compact"
            data-gallery-jump="defenders"
            data-testid="bestiary-tile-${def.key}"
          >
            ${renderAtlasSpriteBox(def.key, name, 48, 'codex-sprite-box-lg')}
            <div class="codex-gallery-info">
              <div class="codex-gallery-top">
                <span class="codex-gallery-name">${escapeHtml(name)}</span>
                <span class="codex-gallery-stat tabular">+${def.biomass} ${escapeHtml(unitB)}</span>
              </div>
              <div class="codex-gallery-role">${escapeHtml(threat)}</div>
            </div>
          </button>
        `;
      }).join('') +
      `
        <button
          type="button"
          class="codex-gallery-card compact"
          data-gallery-jump="defenders"
          data-testid="bestiary-tile-dropship"
        >
          ${renderAtlasSpriteBox('dropship', t('codex.dropship.name'), 48, 'codex-sprite-box-lg')}
          <div class="codex-gallery-info">
            <div class="codex-gallery-top">
              <span class="codex-gallery-name">${escapeHtml(t('codex.dropship.name'))}</span>
              <span class="codex-gallery-stat">${escapeHtml(t('codex.dropship.tag'))}</span>
            </div>
            <div class="codex-gallery-role">${escapeHtml(t('codex.dropship.desc'))}</div>
          </div>
        </button>
      `;

    const defStructTiles = DEF_STRUCT_ORDER.map((sid) => {
      const def = DEF_STRUCTURES[sid];
      const name = getDefStructName(sid);
      const threat = getDefStructThreat(sid);
      return `
        <button
          type="button"
          class="codex-gallery-card compact"
          data-gallery-jump="defenders"
          data-testid="bestiary-tile-${def.key}"
        >
          ${renderAtlasSpriteBox(def.key, name, 48, 'codex-sprite-box-lg')}
          <div class="codex-gallery-info">
            <div class="codex-gallery-top">
              <span class="codex-gallery-name">${escapeHtml(name)}</span>
              <span class="codex-gallery-stat tabular">+${def.biomass} ${escapeHtml(unitB)}</span>
            </div>
            <div class="codex-gallery-role">${escapeHtml(threat)}</div>
          </div>
        </button>
      `;
    }).join('');

    return `
      <div class="codex-banner">
        <span class="codex-banner-dot"></span>
        <span>${escapeHtml(t('codex.allBanner'))}</span>
      </div>

      <div class="codex-section-title">${escapeHtml(t('codex.hiveUnitsSection'))} (${STRAIN_LIST.length})</div>
      <div class="codex-gallery-grid">${strainTiles}</div>

      <div class="codex-section-title">${escapeHtml(t('codex.hiveStructsSection'))} (${HIVE_STRUCT_ORDER.length + 1})</div>
      <div class="codex-gallery-grid">${hiveStructTiles}</div>

      <div class="codex-section-title">${escapeHtml(t('codex.defUnitsSection'))} (${DEF_UNIT_ORDER.length + 1})</div>
      <div class="codex-gallery-grid">${defUnitTiles}</div>

      <div class="codex-section-title">${escapeHtml(t('codex.defStructsSection'))} (${DEF_STRUCT_ORDER.length})</div>
      <div class="codex-gallery-grid">${defStructTiles}</div>
    `;
  }

  private renderStrainsTab(): string {
    const unlockedSet = new Set<StrainType>(this.getUnlockedStrains());
    const inMatch = this.isInActiveMatch();
    const dilatedActive = inMatch && isStructureTypeUpgraded(this.world, HiveStructId.BirthingPit);
    const unitB = t('common.biomassUnit');

    const cards = STRAIN_LIST.map((s) => {
      const unlocked = unlockedSet.has(s.id);
      const name = getStrainName(s.id);
      const role = getStrainRole(s.id);
      const ability = getStrainAbility(s.id);
      const unlockPlanetId = STRAIN_UNLOCK_PLANET[s.id];

      const statusBadge = unlocked
        ? `<span class="codex-status-pill unlocked">${escapeHtml(t('codex.unlocked'))}</span>`
        : `<span class="codex-status-pill locked">${escapeHtml(
            unlockPlanetId
              ? t('codex.unlockOn', { planet: getPlanetText(unlockPlanetId).name })
              : t('codex.locked')
          )}</span>`;

      const effBatch =
        s.id !== StrainId.Cantor && dilatedActive
          ? Math.round(s.batch * ECONOMY_CONFIG.dilatedPitBatchMult)
          : s.batch;

      const batchValue =
        s.id === StrainId.Cantor
          ? t('codex.stat.broodheart')
          : `×${effBatch} / ${s.interval}s`;

      const hitValue =
        s.damage > 0
          ? s.range > 24
            ? `${s.damage} (${s.range}px)`
            : `${s.damage}`
          : '—';

      const speedValue = s.flying ? `${s.speed} · ${t('codex.stat.flyer')}` : `${s.speed}`;
      const willValue = s.willBonus ? `+${s.willBonus}` : `${s.will}`;

      return `
        <article class="codex-card ${unlocked ? '' : 'locked'}" data-testid="codex-strain-${s.key}">
          <div class="codex-card-head">
            ${renderAtlasSpriteBox(s.key, name)}
            <div class="codex-card-title-group">
              <div class="codex-card-name-row">
                <span class="codex-card-name">${escapeHtml(name)}</span>
                ${statusBadge}
              </div>
              <div class="codex-card-role">${escapeHtml(role)}</div>
            </div>
          </div>

          <div class="codex-stat-pills tabular">
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.cost'))}</span><strong class="pill-acid">${s.cost} ${escapeHtml(unitB)}</strong></span>
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.batch'))}</span><strong class="${dilatedActive && s.id !== StrainId.Cantor ? 'pill-acid' : ''}">${escapeHtml(batchValue)}</strong></span>
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.hp'))}/${escapeHtml(t('codex.stat.armor'))}</span><strong>${s.hp} / ${s.armor}</strong></span>
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.hit'))}</span><strong>${escapeHtml(hitValue)}</strong></span>
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.speed'))}</span><strong>${escapeHtml(speedValue)}</strong></span>
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.will'))}</span><strong>${escapeHtml(willValue)}</strong></span>
          </div>

          <div class="codex-ability">${escapeHtml(ability)}</div>
        </article>
      `;
    }).join('');

    return `
      <div class="codex-banner">
        <span class="codex-banner-dot"></span>
        <span>${escapeHtml(t('codex.howToSwitch'))}</span>
      </div>
      <div class="codex-grid">${cards}</div>
    `;
  }

  private renderStructuresTab(): string {
    const inMatch = this.isInActiveMatch();
    const unitB = t('common.biomassUnit');

    const cards = HIVE_STRUCT_ORDER.map((kind) => {
      const def = HIVE_STRUCTURES[kind];
      const name = getHiveStructName(kind);
      const desc = getHiveStructDesc(kind);
      const upgradeName = getHiveStructUpgradeName(kind);
      const upgradeDesc = getHiveStructUpgradeDesc(kind);
      const hasUpgrade = def.upgradeCost !== undefined && Boolean(upgradeName);
      const upgraded = inMatch && hasUpgrade && isStructureTypeUpgraded(this.world, kind);
      const canUpgrade = inMatch && hasUpgrade && canUpgradeStructureType(this.world, kind);

      const bloomR =
        kind === HiveStructId.ChoirSpire && upgraded
          ? ECONOMY_CONFIG.resonantSpireBloomRadius
          : def.bloomRadius;
      const hushR =
        kind === HiveStructId.ChoirSpire && upgraded
          ? ECONOMY_CONFIG.resonantSpireHushRadius
          : def.hushRadius;

      const pills: string[] = [];
      if (def.cost > 0) {
        pills.push(
          `<span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.cost'))}</span><strong class="pill-acid">${def.cost} ${escapeHtml(unitB)}</strong></span>`
        );
      }
      pills.push(
        `<span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.hp'))}/${escapeHtml(t('codex.stat.armor'))}</span><strong>${formatBig(def.hp)} / ${def.armor}</strong></span>`
      );
      pills.push(
        `<span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.footprint'))}</span><strong>${def.footprint}×${def.footprint}</strong></span>`
      );
      if (bloomR > 0) {
        pills.push(
          `<span class="codex-pill pill-radius-bloom"><strong>${escapeHtml(t('codex.radius.bloom', { r: bloomR }))}</strong></span>`
        );
      }
      if (hushR > 0) {
        pills.push(
          `<span class="codex-pill pill-radius-hush"><strong>${escapeHtml(t('codex.radius.hush', { r: hushR }))}</strong></span>`
        );
      }
      if (def.gutRadius > 0) {
        pills.push(
          `<span class="codex-pill pill-radius-gut"><strong>${escapeHtml(t('codex.radius.gut', { r: def.gutRadius }))}</strong></span>`
        );
      }
      if (def.willBonus > 0) {
        pills.push(
          `<span class="codex-pill"><strong>${escapeHtml(t('codex.radius.will', { will: formatBig(def.willBonus) }))}</strong></span>`
        );
      }

      let evoHtml = '';
      if (hasUpgrade && def.upgradeCost !== undefined) {
        let actionHtml = '';
        if (inMatch) {
          if (upgraded) {
            actionHtml = `<span class="codex-evo-done" data-testid="codex-evolved-${def.key}">${escapeHtml(t('hud.allUpgraded'))}</span>`;
          } else {
            actionHtml = `
              <button
                type="button"
                class="btn btn-sm ${canUpgrade ? 'btn-acid' : 'btn-ghost'} codex-evo-btn"
                data-codex-evolve="${kind}"
                data-testid="codex-evolve-${def.key}"
                ${canUpgrade ? '' : 'disabled'}
              >
                ${escapeHtml(t('hud.evolveAll', { cost: def.upgradeCost }))}
              </button>
            `;
          }
        }

        evoHtml = `
          <div class="codex-evo-box ${upgraded ? 'evolved' : ''}">
            <div class="codex-evo-top">
              <div class="codex-evo-heading">
                <span class="codex-evo-kicker">${escapeHtml(t('codex.globalEvoLabel'))}</span>
                <strong class="codex-evo-name">${escapeHtml(upgradeName)}</strong>
              </div>
              <span class="codex-evo-cost tabular">${def.upgradeCost} ${escapeHtml(unitB)}</span>
            </div>
            <div class="codex-evo-desc">${escapeHtml(upgradeDesc)}</div>
            ${actionHtml ? `<div class="codex-evo-action">${actionHtml}</div>` : ''}
          </div>
        `;
      }

      return `
        <article class="codex-card ${upgraded ? 'evolved-card' : ''}" data-testid="codex-struct-${def.key}">
          <div class="codex-card-head">
            ${renderAtlasSpriteBox(def.key, name)}
            <div class="codex-card-title-group">
              <div class="codex-card-name-row">
                <span class="codex-card-name">${escapeHtml(name)}</span>
                <span class="codex-card-badges">
                  ${def.hotkey ? `<span class="hotkey-pill">${escapeHtml(def.hotkey)}</span>` : ''}
                  ${upgraded ? `<span class="codex-status-pill unlocked">${escapeHtml(t('hud.allUpgraded'))}</span>` : ''}
                </span>
              </div>
              <div class="codex-card-role">${escapeHtml(desc)}</div>
            </div>
          </div>

          <div class="codex-stat-pills tabular">${pills.join('')}</div>
          ${evoHtml}
        </article>
      `;
    }).join('');

    const seedCystCard = `
      <article class="codex-card" data-testid="codex-struct-seed_cyst">
        <div class="codex-card-head">
          ${renderAtlasSpriteBox('seed_cyst', t('codex.seedCyst.name'))}
          <div class="codex-card-title-group">
            <div class="codex-card-name-row">
              <span class="codex-card-name">${escapeHtml(t('codex.seedCyst.name'))}</span>
              <span class="codex-status-pill unlocked">${escapeHtml(t('codex.seedCyst.tag'))}</span>
            </div>
            <div class="codex-card-role">${escapeHtml(t('codex.seedCyst.desc'))}</div>
          </div>
        </div>
      </article>
    `;

    return `
      <div class="codex-banner">
        <span class="codex-banner-dot acid"></span>
        <span>${escapeHtml(t('codex.howToUpgrade'))}</span>
      </div>
      <div class="codex-grid">${cards}${seedCystCard}</div>
    `;
  }

  private renderDefendersTab(): string {
    const unitB = t('common.biomassUnit');

    const unitCards = DEF_UNIT_ORDER.map((uid) => {
      const def = DEF_UNITS[uid];
      const name = getDefUnitName(uid);
      const threat = getDefUnitThreat(uid);
      const counter = getDefUnitCounter(uid);
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];
      const badgeLabel = def.isFauna ? t('hud.fauna') : getDamageTypeLabel(def.damageType);

      return `
        <article class="codex-card" data-testid="codex-def-unit-${def.key}">
          <div class="codex-card-head">
            ${renderAtlasSpriteBox(def.key, name)}
            <div class="codex-card-title-group">
              <div class="codex-card-name-row">
                <span class="codex-card-name">${escapeHtml(name)}</span>
                <span class="dmg-badge" style="color:${dmgVis.color};">
                  ${createDamageTypeIconSvg(def.damageType, 12)}
                  <span>${escapeHtml(badgeLabel)}</span>
                </span>
              </div>
              <div class="codex-card-role">${escapeHtml(threat)}</div>
            </div>
          </div>

          <div class="codex-stat-pills tabular">
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.hp'))}/${escapeHtml(t('codex.stat.armor'))}</span><strong>${def.hp} / ${def.armor}</strong></span>
            ${def.range > 0 ? `<span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.range'))}</span><strong>${def.range}px</strong></span>` : ''}
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.reward'))}</span><strong class="pill-acid">+${def.biomass} ${escapeHtml(unitB)}</strong></span>
          </div>

          <div class="codex-counter">
            <span class="codex-counter-label">${escapeHtml(t('codex.counterLabel'))}</span>
            <span>${escapeHtml(counter)}</span>
          </div>
        </article>
      `;
    }).join('');

    const dropshipCard = `
      <article class="codex-card" data-testid="codex-def-unit-dropship">
        <div class="codex-card-head">
          ${renderAtlasSpriteBox('dropship', t('codex.dropship.name'))}
          <div class="codex-card-title-group">
            <div class="codex-card-name-row">
              <span class="codex-card-name">${escapeHtml(t('codex.dropship.name'))}</span>
              <span class="codex-status-pill locked">${escapeHtml(t('codex.dropship.tag'))}</span>
            </div>
            <div class="codex-card-role">${escapeHtml(t('codex.dropship.desc'))}</div>
          </div>
        </div>

        <div class="codex-counter">
          <span class="codex-counter-label">${escapeHtml(t('codex.counterLabel'))}</span>
          <span>${escapeHtml(t('codex.dropship.counter'))}</span>
        </div>
      </article>
    `;

    const structCards = DEF_STRUCT_ORDER.map((sid) => {
      const def = DEF_STRUCTURES[sid];
      const name = getDefStructName(sid);
      const threat = getDefStructThreat(sid);
      const counter = getDefStructCounter(sid);
      const dmgVis = DAMAGE_TYPE_VISUALS[def.damageType];
      const dmgLabel = getDamageTypeLabel(def.damageType);

      return `
        <article class="codex-card" data-testid="codex-def-struct-${def.key}">
          <div class="codex-card-head">
            ${renderAtlasSpriteBox(def.key, name)}
            <div class="codex-card-title-group">
              <div class="codex-card-name-row">
                <span class="codex-card-name">${escapeHtml(name)}</span>
                <span class="dmg-badge" style="color:${dmgVis.color};">
                  ${createDamageTypeIconSvg(def.damageType, 12)}
                  <span>${escapeHtml(dmgLabel)}</span>
                </span>
              </div>
              <div class="codex-card-role">${escapeHtml(threat)}</div>
            </div>
          </div>

          <div class="codex-stat-pills tabular">
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.hp'))}/${escapeHtml(t('codex.stat.armor'))}</span><strong>${formatBig(def.hp)} / ${def.armor}</strong></span>
            ${def.range > 0 ? `<span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.range'))}</span><strong>${def.range}px</strong></span>` : ''}
            <span class="codex-pill"><span class="codex-pill-k">${escapeHtml(t('codex.stat.reward'))}</span><strong class="pill-acid">+${def.biomass} ${escapeHtml(unitB)}</strong></span>
          </div>

          <div class="codex-counter">
            <span class="codex-counter-label">${escapeHtml(t('codex.counterLabel'))}</span>
            <span>${escapeHtml(counter)}</span>
          </div>
        </article>
      `;
    }).join('');

    return `
      <div class="codex-banner">
        <span class="codex-banner-dot hazard"></span>
        <span>${escapeHtml(t('codex.defendersTip'))}</span>
      </div>
      <div class="codex-section-title">${escapeHtml(t('codex.defUnitsSection'))}</div>
      <div class="codex-grid">${unitCards}${dropshipCard}</div>
      <div class="codex-section-title">${escapeHtml(t('codex.defStructsSection'))}</div>
      <div class="codex-grid">${structCards}</div>
    `;
  }

  destroy(): void {
    this.unsubLanguage();
    this.rootEl.remove();
  }
}
