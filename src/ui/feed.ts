import {
  getLanguage,
  getOnboardingHintText,
  onLanguageChange,
  t,
  translateFeedText,
  type Language,
} from '../data/i18n';
import { ONBOARDING_HINT_LIST, ONBOARDING_HINTS, type OnboardingHintId } from '../data/text';
import { DT } from '../sim/constants';
import type { FeedMessage } from '../sim/types';
import type { SimWorld } from '../sim/world';
import { escapeHtml, formatExact, formatTime, renderHiveVoice } from './keyArt';

const MAX_VISIBLE_MESSAGES = 3;

function isOnboardingHintKey(val: string): val is OnboardingHintId {
  return Object.prototype.hasOwnProperty.call(ONBOARDING_HINTS, val);
}

function getAlertToneClass(rawText: string): string {
  const upper = rawText.toUpperCase();
  if (upper.includes('SCORCH') || upper.includes('SILO') || upper.includes('BREACH')) {
    return 'alert-danger';
  }
  if (
    upper.includes('HUSH') ||
    upper.includes('JAMMED') ||
    upper.includes('EVOLV') ||
    upper.includes('CANTOR')
  ) {
    return 'alert-magenta';
  }
  return '';
}

function populateFeedItemElement(el: HTMLDivElement, msg: FeedMessage): void {
  el.dataset.msgId = String(msg.id);
  const translated = translateFeedText(msg.text, msg.category);

  if (msg.category === 'hive') {
    el.className = 'feed-item feed-hive';
    el.innerHTML = renderHiveVoice(translated, 'hive-voice-block');
  } else if (msg.category === 'comms') {
    el.className = msg.jammed
      ? 'feed-item feed-comms comms-line comms-jammed'
      : 'feed-item feed-comms comms-line';
    const timeStr = formatTime(msg.tick * DT);
    const hasBracketPrefix = translated.trimStart().startsWith('[');
    const speakerTag =
      !hasBracketPrefix && msg.speaker
        ? `[${escapeHtml(msg.speaker)} ${timeStr}] `
        : !hasBracketPrefix
          ? `[${timeStr}] `
          : '';
    const staticBadge = msg.jammed
      ? `<span class="comms-static-tag">${escapeHtml(t('feed.hushTag'))}</span>`
      : '';
    el.innerHTML = `<span class="feed-time">${speakerTag}</span>${escapeHtml(translated)}${staticBadge}`;
  } else if (msg.category === 'alert') {
    const tone = getAlertToneClass(msg.text);
    el.className = tone ? `feed-item feed-alert ${tone}` : 'feed-item feed-alert';
    const timeStr = formatTime(msg.tick * DT);
    el.innerHTML = `<span class="feed-time">${timeStr}</span>${escapeHtml(translated)}`;
  } else {
    el.className = 'feed-item feed-hive';
    el.innerHTML = renderHiveVoice(translated, 'hive-voice-block');
  }
}

function buildFeedItemElement(msg: FeedMessage): HTMLDivElement {
  const el = document.createElement('div');
  populateFeedItemElement(el, msg);
  return el;
}

/**
 * Manages the top-left Event Feed (diff-updated by message ID with zero DOM flicker),
 * the non-blocking Oriel onboarding Hint Toast, and the dramatic wave Release Banner.
 */
export class EventFeedUI {
  readonly feedEl: HTMLDivElement;
  readonly hintEl: HTMLDivElement;
  readonly releaseBannerEl: HTMLDivElement;

  private readonly hintTitleEl: HTMLSpanElement;
  private readonly hintDismissEl: HTMLSpanElement;
  private readonly hintBodyEl: HTMLDivElement;

  private readonly renderedNodes = new Map<number, HTMLDivElement>();
  private readonly renderedMessages = new Map<number, FeedMessage>();
  private renderedOrder: number[] = [];
  private lastHintKey: string | null = null;
  private lastHintVisible = false;
  private lastSeenReleaseTick = -1;
  private lastReleaseBannerCount = 0;
  private releaseBannerTimer: number | null = null;
  private visible = false;
  private lastLanguage: Language = getLanguage();
  private readonly unsubLanguage: () => void;

  constructor(parent: HTMLElement) {
    this.feedEl = document.createElement('div');
    this.feedEl.className = 'event-feed';
    this.feedEl.setAttribute('aria-live', 'polite');

    this.hintEl = document.createElement('div');
    this.hintEl.className = 'hint-toast hidden';
    this.hintEl.setAttribute('data-testid', 'hint-toast');

    const kicker = document.createElement('div');
    kicker.className = 'hint-toast-kicker';
    this.hintTitleEl = document.createElement('span');
    this.hintDismissEl = document.createElement('span');
    this.hintDismissEl.className = 'hint-toast-dismiss';
    this.hintDismissEl.textContent = t('feed.hideHints');
    kicker.append(this.hintTitleEl, this.hintDismissEl);

    this.hintBodyEl = document.createElement('div');
    this.hintBodyEl.className = 'hint-toast-body';
    this.hintEl.append(kicker, this.hintBodyEl);

    this.releaseBannerEl = document.createElement('div');
    this.releaseBannerEl.className = 'release-banner';
    this.releaseBannerEl.setAttribute('data-testid', 'release-banner');

    parent.append(this.feedEl, this.hintEl, this.releaseBannerEl);
    this.setVisible(false);

    this.unsubLanguage = onLanguageChange(() => {
      this.refreshLanguage();
    });
  }

  private renderHintContent(rawHint: string): void {
    if (isOnboardingHintKey(rawHint)) {
      const def = getOnboardingHintText(rawHint);
      this.hintTitleEl.textContent = def.title;
      this.hintBodyEl.innerHTML = renderHiveVoice(def.hiveText, 'hive-voice-block');
      return;
    }
    const matched = ONBOARDING_HINT_LIST.find((h) => h.hiveText === rawHint);
    if (matched) {
      const def = getOnboardingHintText(matched.id);
      this.hintTitleEl.textContent = def.title;
      this.hintBodyEl.innerHTML = renderHiveVoice(def.hiveText, 'hive-voice-block');
      return;
    }
    this.hintTitleEl.textContent = t('feed.susurrus');
    const translated = translateFeedText(rawHint, 'hive');
    this.hintBodyEl.innerHTML = renderHiveVoice(translated.toLowerCase(), 'hive-voice-block');
  }

  private refreshLanguage(): void {
    this.lastLanguage = getLanguage();
    this.hintDismissEl.textContent = t('feed.hideHints');

    // Re-render all visible feed messages in place (preserves order without flicker)
    for (const id of this.renderedOrder) {
      const node = this.renderedNodes.get(id);
      const msg = this.renderedMessages.get(id);
      if (node && msg) {
        populateFeedItemElement(node, msg);
      }
    }

    // Re-render active Hint Toast if visible
    if (this.lastHintVisible && this.lastHintKey !== null) {
      this.renderHintContent(this.lastHintKey);
    }

    // Re-render Release Banner if currently showing
    if (this.releaseBannerEl.classList.contains('show') && this.lastReleaseBannerCount > 0) {
      this.releaseBannerEl.textContent = t('hud.releasedBanner', {
        count: formatExact(this.lastReleaseBannerCount),
      });
    }
  }

  setVisible(visible: boolean): void {
    if (this.visible === visible) return;
    this.visible = visible;
    const display = visible ? '' : 'none';
    this.feedEl.style.display = display;
    this.hintEl.style.display = display;
    this.releaseBannerEl.style.display = display;
  }

  reset(): void {
    this.feedEl.innerHTML = '';
    this.renderedNodes.clear();
    this.renderedMessages.clear();
    this.renderedOrder = [];
    this.lastHintKey = null;
    this.lastHintVisible = false;
    this.lastSeenReleaseTick = -1;
    this.lastReleaseBannerCount = 0;
    this.hintEl.classList.add('hidden');
    this.releaseBannerEl.classList.remove('show');
    if (this.releaseBannerTimer !== null) {
      window.clearTimeout(this.releaseBannerTimer);
      this.releaseBannerTimer = null;
    }
  }

  /**
   * Triggers the dramatic center-top banner ("4,812 RELEASED" / "4,812 LIBERADOS").
   */
  triggerReleaseBanner(count: number): void {
    if (count <= 0) return;
    this.lastReleaseBannerCount = count;
    this.releaseBannerEl.textContent = t('hud.releasedBanner', { count: formatExact(count) });
    this.releaseBannerEl.classList.remove('show');
    // Force reflow so rapid consecutive releases restart the animation cleanly
    void this.releaseBannerEl.offsetWidth;
    this.releaseBannerEl.classList.add('show');

    if (this.releaseBannerTimer !== null) {
      window.clearTimeout(this.releaseBannerTimer);
    }
    this.releaseBannerTimer = window.setTimeout(() => {
      this.releaseBannerEl.classList.remove('show');
      this.releaseBannerTimer = null;
    }, 1700);
  }

  /**
   * Diff-updates the visible event feed, hint toast, and auto-release banner trigger.
   */
  update(world: SimWorld, hintsEnabled: boolean): void {
    if (!this.visible) return;

    if (getLanguage() !== this.lastLanguage) {
      this.refreshLanguage();
    }

    // 1. Diff-update latest MAX_VISIBLE_MESSAGES by stable FeedMessage.id
    const feed = world.feed;
    const total = feed.length;
    const start = total > MAX_VISIBLE_MESSAGES ? total - MAX_VISIBLE_MESSAGES : 0;

    // Check if the visible ID window changed at all before mutating DOM
    const targetLen = total - start;
    let changed = targetLen !== this.renderedOrder.length;
    if (!changed) {
      for (let i = 0; i < targetLen; i++) {
        if (feed[start + i].id !== this.renderedOrder[i]) {
          changed = true;
          break;
        }
      }
    }

    if (changed) {
      const nextIds = new Set<number>();
      for (let i = start; i < total; i++) {
        nextIds.add(feed[i].id);
      }

      // Remove evicted nodes
      for (const [id, node] of this.renderedNodes) {
        if (!nextIds.has(id)) {
          node.remove();
          this.renderedNodes.delete(id);
          this.renderedMessages.delete(id);
        }
      }

      // Append new nodes in order (existing DOM nodes remain untouched — zero flicker)
      const nextOrder: number[] = [];
      for (let i = start; i < total; i++) {
        const msg = feed[i];
        nextOrder.push(msg.id);
        this.renderedMessages.set(msg.id, msg);
        let node = this.renderedNodes.get(msg.id);
        if (!node) {
          node = buildFeedItemElement(msg);
          this.renderedNodes.set(msg.id, node);
          this.feedEl.appendChild(node);
        }
      }
      this.renderedOrder = nextOrder;
    }

    // 2. Oriel non-blocking Hint Toast (hidden on Tutorial planet, which uses its own banner)
    const rawHint =
      hintsEnabled && world.phase === 'play' && world.planetId !== 'tutorial'
        ? world.activeHint
        : null;
    const showHint = rawHint !== null && rawHint.length > 0;
    if (showHint !== this.lastHintVisible || rawHint !== this.lastHintKey) {
      this.lastHintVisible = showHint;
      this.lastHintKey = rawHint;
      if (showHint && rawHint !== null) {
        this.renderHintContent(rawHint);
        this.hintEl.classList.remove('hidden');
      } else {
        this.hintEl.classList.add('hidden');
      }
    }

    // 3. Auto-detect wave releases (from manual Space, strain chip, auto-release, or autoplayer)
    if (world.lastReleaseTick > 0 && world.lastReleaseTick !== this.lastSeenReleaseTick) {
      this.lastSeenReleaseTick = world.lastReleaseTick;
      if (world.lastReleaseCount > 0 && world.phase === 'play') {
        this.triggerReleaseBanner(world.lastReleaseCount);
      }
    }
  }

  destroy(): void {
    this.unsubLanguage();
    this.reset();
    this.feedEl.remove();
    this.hintEl.remove();
    this.releaseBannerEl.remove();
  }
}
