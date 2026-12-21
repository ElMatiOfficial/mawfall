import {
  DamageType,
  DefStructId,
  DefUnitId,
  HiveStructId,
  StrainId,
  type DamageKind,
  type DefStructType,
  type DefUnitType,
  type HiveStructType,
  type StrainType,
} from '../sim/constants';
import type { Language, PlanetId } from '../sim/types';
import type { OnboardingHintId } from './text';

export type { Language } from '../sim/types';

export const TUTORIAL_STEP_COUNT = 7;

export interface LocalizedPair {
  name: string;
  desc: string;
}

export interface LandingZoneLocalizedText {
  name: string;
  richness: string;
  danger: string;
  intel: string;
}

export interface PlanetLocalizedText {
  name: string;
  subtitle: string;
  biome: string;
  shortRule: string;
  briefingComms: string;
  briefingHive: string;
  unlocksText: string;
  commander: string;
  strongholdNames: string[];
  landingZones: LandingZoneLocalizedText[];
}

export interface RoadmapPlanetLocalizedText {
  name: string;
  subtitle: string;
  hook: string;
  act: string;
  hiveNote: string;
}

export interface TutorialStepText {
  index: number;
  title: string;
  instruction: string;
  hotkey: string;
}

export interface ControlBindingItem {
  key: string;
  label: string;
}

// ============================================================================
// REACTIVE LANGUAGE STORE
// ============================================================================

let currentLanguage: Language = 'en';
const languageListeners = new Set<(lang: Language) => void>();

function normalizeLanguage(lang: Language | string | undefined): Language {
  return lang === 'es' ? 'es' : 'en';
}

function resolveLang(lang?: Language): Language {
  return lang !== undefined ? normalizeLanguage(lang) : currentLanguage;
}

export function getLanguage(): Language {
  return currentLanguage;
}

export function setLanguage(lang: Language): void {
  const next = normalizeLanguage(lang);
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = next;
  }
  if (next === currentLanguage) return;
  currentLanguage = next;
  for (const fn of languageListeners) {
    fn(currentLanguage);
  }
}

export function onLanguageChange(fn: (lang: Language) => void): () => void {
  languageListeners.add(fn);
  return () => {
    languageListeners.delete(fn);
  };
}

// ============================================================================
// UI TRANSLATION TABLES (EN / ES)
// ============================================================================

const STRINGS_EN = {
  // Language & Common
  'lang.label': 'Language',
  'lang.name.en': 'English',
  'lang.name.es': 'Español',
  'lang.short.en': 'EN',
  'lang.short.es': 'ES',
  'common.back': 'BACK',
  'common.close': 'CLOSE',
  'common.done': 'DONE',
  'common.cancel': 'CANCEL',
  'common.skip': 'SKIP',
  'common.locked': 'LOCKED',
  'common.max': 'MAX',
  'common.par': 'Par {time}',
  'common.biomassUnit': 'B',
  'common.essenceUnit': 'E',
  'common.yes': 'YES',
  'common.no': 'NO',

  // Title Screen
  'title.tagline': 'first, the whisper. then, the hush. then, the roar. then — nothing.',
  'title.tutorial': 'FIRST HUNT (TUTORIAL)',
  'title.tutorialShort': 'TUTORIAL',
  'title.tutorialDone': 'FIRST HUNT ✓',
  'title.continue': 'CONTINUE',
  'title.begin': 'BEGIN INVASION',
  'title.newCampaign': 'NEW CAMPAIGN',
  'title.bestiary': 'BESTIARY',
  'title.settings': 'SETTINGS',
  'title.controls': 'CONTROLS',
  'title.footerAct': 'ACT I · THE MERIDIAN RIM',
  'title.footerVersion': 'MAWFALL v0.1',

  // Galaxy Map
  'galaxy.title': 'THE MERIDIAN RIM',
  'galaxy.hiveSubtitle': 'the rim is warm. we choose where the next hollowmoon eclipses.',
  'galaxy.gestation': 'GESTATION',
  'galaxy.gestationHive': 'the mother that comes after',
  'galaxy.archiveBtn': 'THE ARCHIVE',
  'galaxy.settingsBtn': 'SETTINGS',
  'galaxy.titleBtn': 'TITLE',
  'galaxy.tutorialBtn': 'FIRST HUNT',
  'galaxy.tutorialTag': 'TUTORIAL · 5 MIN',
  'galaxy.tutorialCompleted': 'COMPLETED',
  'galaxy.chartHeader': 'MERIDIAN RIM SECTOR CHART',
  'galaxy.chartHint': 'we listen to the dark beyond the rim. hover distant worlds.',
  'galaxy.hollowmoon': 'HOLLOWMOON',
  'galaxy.status.remembered': 'REMEMBERED',
  'galaxy.status.ready': 'READY TO FEED',
  'galaxy.status.locked': 'LOCKED',
  'galaxy.status.training': 'TRAINING',
  'galaxy.action.replay': 'REPLAY',
  'galaxy.action.briefing': 'BRIEFING',
  'galaxy.action.play': 'PLAY',
  'galaxy.action.locked': 'LOCKED',
  'galaxy.gene': 'GENE',
  'galaxy.geneAbsorbed': '✓ ABSORBED',
  'galaxy.starsAria': '{stars} of 3 stars',

  // Briefing Screen
  'briefing.commander': 'Commander',
  'briefing.par': 'PAR {time}',
  'briefing.commsLabel': 'INTERCEPTED COMPACT TRANSMISSION',
  'briefing.rulesLabel': 'PLANET RULE',
  'briefing.objectiveLabel': 'OBJECTIVE · STRONGHOLDS',
  'briefing.consumeStrongholds': 'Consume {count} Strongholds: {names}',
  'briefing.consumeOneStronghold': 'Consume Stronghold: {names}',
  'briefing.strainsLabel': 'AVAILABLE STRAINS',
  'briefing.back': 'BACK TO RIM',
  'briefing.descend': 'DESCEND',

  // Landing Overlay
  'landing.kicker': 'MOVEMENT I · THE WHISPER · {planet}',
  'landing.hivePrompt': 'our scouts taste the soil. we choose where the seed-cysts fall.',
  'landing.foodTag': '{richness} Food',
  'landing.hint': 'Click a site on the map or below',
  'landing.back': 'BACK',
  'landing.drop': 'DROP SEED-CYSTS',

  // HUD — Top Bar
  'hud.biomass': 'BIOMASS',
  'hud.biomassFlow': 'Biomass / sec',
  'hud.incAbsorption': 'Bloom Absorption',
  'hud.incOrbit': 'Orbit Feed',
  'hud.incKills': 'Kills',
  'hud.incReclaim': 'Reclamation',
  'hud.incSpend': 'Spawn Draw',
  'hud.incNet': 'Net Flow',
  'hud.swarmWill': 'SWARM / WILL',
  'hud.alarm': 'ALARM',
  'hud.alarmTick25': '25% High Alert',
  'hud.alarmTick50': '50% Dropships',
  'hud.alarmTick75': '75% Scorch Silos Armed',
  'hud.hushed': '◉ HUSHED',
  'hud.hushedTitle': 'All planetary Uplinks are jammed by Hush',
  'hud.siloArmed': 'SILOS ARMED',
  'hud.scorchCountdown': 'SCORCH {sec}s',
  'hud.muteTitle': 'Toggle Mute [M]',
  'hud.controlsTitle': 'Controls [?]',
  'hud.codexTitle': 'Bestiary — Units, Buildings & Foes [G]',
  'hud.settingsTitle': 'Settings',
  'hud.pauseTitle': 'Pause [P]',

  // HUD — Build Palette & Global Structure Upgrades
  'hud.growStructure': 'GROW',
  'hud.birthCantor': 'Birth Cantor',
  'hud.cantorShort': 'Cantor',
  'hud.upgradeAll': '↑ ALL · {cost} B',
  'hud.allUpgraded': 'ALL EVOLVED ✓',
  'hud.evolveAll': 'EVOLVE ALL · {cost} B',
  'hud.evolveAllPits': 'EVOLVE ALL PITS · {cost} B',
  'hud.evolvedBadge.birthing_pit': '✓ DILATED',
  'hud.evolvedBadge.gut_pool': '✓ DEEP',
  'hud.evolvedBadge.choir_spire': '✓ RESONANT',
  'hud.pitSwitchTip': 'Click any Birthing Pit on the map to switch its strain.',
  'hud.globalUpgradeTip': 'Upgrades ALL existing & future structures of this type at once.',
  'hud.openCodexGuide': 'Bestiary',

  // HUD — Muster Panel
  'hud.musterTitle': 'MUSTER TIDE',
  'hud.readyCount': '{count} ready',
  'hud.releaseAll': 'RELEASE ALL',
  'hud.releaseOnly': 'Release only {strain}',
  'hud.autoOff': 'AUTO: OFF [R]',
  'hud.autoValue': 'AUTO: {val} [R]',
  'hud.recall': 'RECALL [C]',
  'hud.releasedBanner': '{count} RELEASED',

  // HUD — Adaptation Panel
  'hud.adaptTitle': 'DEATH-LEARNING',
  'hud.hideAdapt': 'HIDE [A]',
  'hud.showAdapt': 'SHOW [A]',
  'hud.evolveBtn': 'EVOLVE R{rank} ({cost} B)',

  // HUD — Inspector & Tooltip
  'hud.upgraded': 'UPGRADED',
  'hud.hpArm': 'HP {hp}/{maxHp} · ARM {armor}',
  'hud.hpShort': 'HP {hp}/{maxHp}',
  'hud.armShort': 'ARM {armor}',
  'hud.rngShort': 'RNG {range}px',
  'hud.corroded': '(corroded)',
  'hud.shielded': 'SHIELDED −75%',
  'hud.hushedBadge': 'HUSHED',
  'hud.fauna': 'Fauna',
  'hud.cantorsActive': 'Cantors: {live}/{max} · Mobile Hush & Dirge',
  'hud.birthCantorCost': 'BIRTH CANTOR · {cost} B',
  'hud.pitStrainTitle': '{role} ({cost} B · ×{batch}/{interval}s) — {ability}',

  // HUD — Minimap & Feed
  'hud.tacticalMap': 'TACTICAL MAP',
  'hud.strongholdsOne': '1 STRONGHOLD',
  'hud.strongholdsMany': '{count} STRONGHOLDS',
  'feed.hideHints': '[H] hide',
  'feed.susurrus': 'The Susurrus',
  'feed.hushTag': 'HUSH',

  // Controls Cheat Sheet (?)
  'controls.title': 'CONTROLS',
  'controls.subtitle': 'Quick Reference',
  'controls.closeHint': 'Press ? or Esc to close',

  // Bestiary / Field Guide Hub
  'codex.title': 'BESTIARY',
  'codex.subtitle': 'the susurrus remembers every tooth, root, and prey.',
  'codex.btn': 'BESTIARY',
  'codex.tab.all': 'ALL',
  'codex.tab.strains': 'STRAINS',
  'codex.tab.structures': 'STRUCTURES',
  'codex.tab.defenders': 'COMPACT FOES',
  'codex.allBanner': 'Every hive organism, structure, and Compact defense across the Meridian Rim — click any specimen for full stats.',
  'codex.hiveUnitsSection': 'HIVE STRAINS',
  'codex.hiveStructsSection': 'HIVE STRUCTURES',
  'codex.seedCyst.name': 'Seed-Cyst',
  'codex.seedCyst.desc': 'Orbital spore pod dropped from the Hollowmoon. Impacts to erupt the Broodheart and seed the first Bloom.',
  'codex.seedCyst.tag': 'ORBITAL DROP',
  'codex.dropship.name': 'Compact Dropship',
  'codex.dropship.desc': 'Armored VTOL transport called by un-jammed Uplinks at 50%+ Alarm. Lands 6 Militia and 2 Torch Troopers on a pad.',
  'codex.dropship.counter': 'Hush every Uplink with Choir Spires (3) or destroy the Landing Pad to stop reinforcements completely.',
  'codex.dropship.tag': 'AIR TRANSPORT',
  'codex.unlocked': 'UNLOCKED',
  'codex.locked': 'LOCKED',
  'codex.unlockOn': 'Conquer {planet}',
  'codex.howToSwitch': 'Click any Birthing Pit on the map to switch its strain anytime.',
  'codex.howToUpgrade': 'Global Evolutions upgrade ALL existing & future structures of that type at once.',
  'codex.defendersTip': 'Hover any Compact foe on the map for live stats. Counter their damage types in Death-Learning [A].',
  'codex.counterLabel': 'HIVE COUNTER',
  'codex.globalEvoLabel': 'GLOBAL EVOLUTION',
  'codex.defUnitsSection': 'COMPACT UNITS & FAUNA',
  'codex.defStructsSection': 'COMPACT FORTIFICATIONS',
  'codex.closeHint': 'Press G or Esc to close',
  'codex.stat.cost': 'Cost',
  'codex.stat.batch': 'Batch',
  'codex.stat.hp': 'HP',
  'codex.stat.armor': 'Armor',
  'codex.stat.hit': 'Hit',
  'codex.stat.speed': 'Speed',
  'codex.stat.will': 'Will',
  'codex.stat.range': 'Range',
  'codex.stat.reward': 'Reward',
  'codex.stat.footprint': 'Size',
  'codex.stat.flyer': 'Flyer',
  'codex.stat.broodheart': 'Broodheart',
  'codex.radius.bloom': 'Bloom r{r}',
  'codex.radius.hush': 'Hush r{r}',
  'codex.radius.gut': 'Gut r{r}',
  'codex.radius.will': '+{will} Will',

  // Silence Overlay
  'silence.remembered': '{planet} is remembered.',
  'silence.proceed': 'PROCEED TO TALLY',

  // Tally Screen
  'tally.kicker': 'HARVEST TALLY',
  'tally.tutorialKicker': 'FIRST HUNT COMPLETE',
  'tally.timeVsPar': 'Time vs Par',
  'tally.peakSwarm': 'Peak Swarm',
  'tally.spawned': 'Spawned',
  'tally.lost': 'Lost',
  'tally.consumed': 'Defenders Eaten',
  'tally.harvested': 'Biomass Harvested',
  'tally.preserved': 'Preserved',
  'tally.adaptations': 'Adaptations',
  'tally.chartTitle': 'SWARM SIZE OVER TIME',
  'tally.chartEnd': 'END',
  'tally.star1Title': 'World Remembered',
  'tally.star1Desc': 'Destroy all Strongholds',
  'tally.star2Title': 'Swift Harvest',
  'tally.star2Desc': 'Under Par ({par})',
  'tally.star3Title': 'Unscorched Feast',
  'tally.star3Desc': 'Preserve ≥ 90% biomass',
  'tally.essenceGained': 'ESSENCE GAINED',
  'tally.essenceBreakdown': 'Harvest +{harvest} E · Stars +{stars} E',
  'tally.essenceTotal': '+{total} ESSENCE',
  'tally.archiveTotal': 'Archive Total: {total} E',
  'tally.btnArchive': 'THE ARCHIVE',
  'tally.btnGalaxy': 'GALAXY MAP',
  'tally.btnReplay': 'REPLAY',
  'tally.btnNextOriel': 'INVADE ORIEL',

  // Defeat Screen
  'defeat.kicker': 'BROODHEART SILENCED · {planet}',
  'defeat.hiveLine': 'this will is quiet. another will come.',
  'defeat.summary': 'Survived {time} · Peak {peak} · Harvested {biomass} B',
  'defeat.retry': 'RETRY {planet}',
  'defeat.galaxy': 'GALAXY MAP',

  // Archive Screen
  'archive.title': 'THE ARCHIVE',
  'archive.hiveLine': 'feed well, and the susurrus grants you more of itself.',
  'archive.essencePill': '{essence} ESSENCE',
  'archive.back': 'GALAXY MAP',
  'archive.upgradesLabel': 'PERMANENT INFUSIONS',
  'archive.genesLabel': 'ABSORBED PLANETARY GENES',
  'archive.maxed': 'REMEMBERED (MAX)',
  'archive.infuse': 'INFUSE · {cost} E',
  'archive.absorbed': 'ABSORBED',
  'archive.conquerToUnlock': 'CONQUER {planet}',

  // Pause Modal
  'pause.title': 'PAUSED',
  'pause.hiveLine': 'we hold our breath. the choir waits.',
  'pause.resume': 'RESUME',
  'pause.bestiary': 'BESTIARY',
  'pause.restart': 'RESTART PLANET',
  'pause.controls': 'CONTROLS',
  'pause.settings': 'SETTINGS',
  'pause.abandon': 'ABANDON TO MAP',

  // Settings Modal
  'settings.title': 'SETTINGS',
  'settings.language': 'Language',
  'settings.masterVolume': 'Master Volume',
  'settings.sfxVolume': 'SFX Volume',
  'settings.droneVolume': 'Swarm Ambience',
  'settings.muteAll': 'Mute Audio [M]',
  'settings.uiScale': 'UI Scale (90%–150%)',
  'settings.reduceMotion': 'Reduce Motion',
  'settings.hints': 'Hints [H]',
  'settings.resetSave': 'RESET SAVE',
  'settings.confirmReset': 'CONFIRM WIPE',
  'settings.done': 'DONE',

  // Tutorial Banner & 7 Steps
  'tutorial.banner.kicker': 'FIRST HUNT · STEP {step}/{total}',
  'tutorial.banner.complete': 'TRAINING COMPLETE',
  'tutorial.banner.skip': 'SKIP TUTORIAL',
  'tutorial.banner.doneTag': 'DONE',

  'tutorial.step.0.title': 'Grow a Birthing Pit',
  'tutorial.step.0.instruction': 'Press 1 and click glowing Bloom to start spawning Skitterlings.',
  'tutorial.step.0.hotkey': '1',

  'tutorial.step.1.title': 'Sink a Gut Pool',
  'tutorial.step.1.instruction': 'Press 2 and place a Gut Pool on Bloom to harvest biomass faster.',
  'tutorial.step.1.hotkey': '2',

  'tutorial.step.2.title': 'Release the Wave',
  'tutorial.step.2.instruction': 'Press Space to unleash your mustered Skitterlings down the lane.',
  'tutorial.step.2.hotkey': 'SPACE',

  'tutorial.step.3.title': 'Aim the Swarm',
  'tutorial.step.3.instruction': 'Right-click the turret or bastion east to redirect your tide.',
  'tutorial.step.3.hotkey': 'RMB',

  'tutorial.step.4.title': 'Hush the Relay',
  'tutorial.step.4.instruction': 'Press 3 near the northeast Bloom edge to raise a Choir Spire and Hush the Uplink.',
  'tutorial.step.4.hotkey': '3',

  'tutorial.step.5.title': 'Evolve Adaptation',
  'tutorial.step.5.instruction': 'Open Death-Learning (A) and click Evolve on Chitin Lattice.',
  'tutorial.step.5.hotkey': 'A',

  'tutorial.step.6.title': 'Consume the Bastion',
  'tutorial.step.6.instruction': 'Grow more Pits and unleash waves (Space) to swallow Relay Bastion.',
  'tutorial.step.6.hotkey': 'SPACE',
} as const;

export type I18nKey = keyof typeof STRINGS_EN;

const STRINGS_ES: Record<I18nKey, string> = {
  // Language & Common
  'lang.label': 'Idioma',
  'lang.name.en': 'English',
  'lang.name.es': 'Español',
  'lang.short.en': 'EN',
  'lang.short.es': 'ES',
  'common.back': 'ATRÁS',
  'common.close': 'CERRAR',
  'common.done': 'LISTO',
  'common.cancel': 'CANCELAR',
  'common.skip': 'OMITIR',
  'common.locked': 'BLOQUEADO',
  'common.max': 'MÁX',
  'common.par': 'Par {time}',
  'common.biomassUnit': 'B',
  'common.essenceUnit': 'E',
  'common.yes': 'SÍ',
  'common.no': 'NO',

  // Title Screen
  'title.tagline': 'primero, el susurro. luego, la sordina. luego, el rugido. luego — nada.',
  'title.tutorial': 'PRIMERA CAZA (TUTORIAL)',
  'title.tutorialShort': 'TUTORIAL',
  'title.tutorialDone': 'PRIMERA CAZA ✓',
  'title.continue': 'CONTINUAR',
  'title.begin': 'INICIAR INVASIÓN',
  'title.newCampaign': 'NUEVA CAMPAÑA',
  'title.bestiary': 'BESTIARIO',
  'title.settings': 'AJUSTES',
  'title.controls': 'CONTROLES',
  'title.footerAct': 'ACTO I · EL BORDE MERIDIANO',
  'title.footerVersion': 'MAWFALL v0.1',

  // Galaxy Map
  'galaxy.title': 'EL BORDE MERIDIANO',
  'galaxy.hiveSubtitle': 'el borde está tibio. elegimos dónde eclipsa la próxima luna hueca.',
  'galaxy.gestation': 'GESTACIÓN',
  'galaxy.gestationHive': 'la madre que vendrá',
  'galaxy.archiveBtn': 'EL ARCHIVO',
  'galaxy.settingsBtn': 'AJUSTES',
  'galaxy.titleBtn': 'TÍTULO',
  'galaxy.tutorialBtn': 'PRIMERA CAZA',
  'galaxy.tutorialTag': 'TUTORIAL · 5 MIN',
  'galaxy.tutorialCompleted': 'COMPLETADO',
  'galaxy.chartHeader': 'CARTA DEL BORDE MERIDIANO',
  'galaxy.chartHint': 'escuchamos la oscuridad tras el borde. explora mundos lejanos.',
  'galaxy.hollowmoon': 'LUNA HUECA',
  'galaxy.status.remembered': 'RECORDADO',
  'galaxy.status.ready': 'LISTO',
  'galaxy.status.locked': 'BLOQUEADO',
  'galaxy.status.training': 'PRÁCTICA',
  'galaxy.action.replay': 'REPETIR',
  'galaxy.action.briefing': 'INFORME',
  'galaxy.action.play': 'JUGAR',
  'galaxy.action.locked': 'BLOQUEADO',
  'galaxy.gene': 'GEN',
  'galaxy.geneAbsorbed': '✓ ABSORBIDO',
  'galaxy.starsAria': '{stars} de 3 estrellas',

  // Briefing Screen
  'briefing.commander': 'Comandante',
  'briefing.par': 'PAR {time}',
  'briefing.commsLabel': 'TRANSMISIÓN DEL PACTO INTERCEPTADA',
  'briefing.rulesLabel': 'REGLA PLANETARIA',
  'briefing.objectiveLabel': 'OBJETIVO · BASTIONES',
  'briefing.consumeStrongholds': 'Consume {count} bastiones: {names}',
  'briefing.consumeOneStronghold': 'Consume el bastión: {names}',
  'briefing.strainsLabel': 'CEPAS DISPONIBLES',
  'briefing.back': 'VOLVER AL BORDE',
  'briefing.descend': 'DESCENDER',

  // Landing Overlay
  'landing.kicker': 'MOVIMIENTO I · EL SUSURRO · {planet}',
  'landing.hivePrompt': 'nuestros exploradores prueban la tierra. elegimos dónde caen los quistes.',
  'landing.foodTag': 'Flora {richness}',
  'landing.hint': 'Haz clic en un sitio en el mapa o abajo',
  'landing.back': 'ATRÁS',
  'landing.drop': 'SOLTAR QUISTES',

  // HUD — Top Bar
  'hud.biomass': 'BIOMASA',
  'hud.biomassFlow': 'Biomasa / seg',
  'hud.incAbsorption': 'Absorción del Brote',
  'hud.incOrbit': 'Aporte Orbital',
  'hud.incKills': 'Bajas',
  'hud.incReclaim': 'Reciclaje',
  'hud.incSpend': 'Gasto de Cría',
  'hud.incNet': 'Flujo Neto',
  'hud.swarmWill': 'ENJAMBRE / VOL.',
  'hud.alarm': 'ALARMA',
  'hud.alarmTick25': '25% Alerta Alta',
  'hud.alarmTick50': '50% Naves de Refuerzo',
  'hud.alarmTick75': '75% Silos Ceniza Armados',
  'hud.hushed': '◉ SORDINA',
  'hud.hushedTitle': 'Todas las antenas enlace están bajo Sordina',
  'hud.siloArmed': 'SILOS ARMADOS',
  'hud.scorchCountdown': 'CENIZA {sec}s',
  'hud.muteTitle': 'Silenciar audio [M]',
  'hud.controlsTitle': 'Controles [?]',
  'hud.codexTitle': 'Bestiario — Unidades, Edificios y Enemigos [G]',
  'hud.settingsTitle': 'Ajustes',
  'hud.pauseTitle': 'Pausa [P]',

  // HUD — Build Palette & Global Structure Upgrades
  'hud.growStructure': 'CRECER',
  'hud.birthCantor': 'Engendrar Cantor',
  'hud.cantorShort': 'Cantor',
  'hud.upgradeAll': '↑ TODOS · {cost} B',
  'hud.allUpgraded': 'MEJORADOS ✓',
  'hud.evolveAll': 'MEJORAR TODOS · {cost} B',
  'hud.evolveAllPits': 'MEJORAR TODOS LOS FOSOS · {cost} B',
  'hud.evolvedBadge.birthing_pit': '✓ DILATADOS',
  'hud.evolvedBadge.gut_pool': '✓ PROFUNDAS',
  'hud.evolvedBadge.choir_spire': '✓ RESONANTES',
  'hud.pitSwitchTip': 'Haz clic en cualquier Foso en el mapa para cambiar su cepa.',
  'hud.globalUpgradeTip': 'Mejora TODAS las estructuras actuales y futuras de este tipo a la vez.',
  'hud.openCodexGuide': 'Bestiario',

  // HUD — Muster Panel
  'hud.musterTitle': 'MAREA REUNIDA',
  'hud.readyCount': '{count} listos',
  'hud.releaseAll': 'SOLTAR TODO',
  'hud.releaseOnly': 'Soltar solo {strain}',
  'hud.autoOff': 'AUTO: NO [R]',
  'hud.autoValue': 'AUTO: {val} [R]',
  'hud.recall': 'RETIRAR [C]',
  'hud.releasedBanner': '{count} LIBERADOS',

  // HUD — Adaptation Panel
  'hud.adaptTitle': 'MEMORIA MORTAL',
  'hud.hideAdapt': 'OCULTAR [A]',
  'hud.showAdapt': 'VER [A]',
  'hud.evolveBtn': 'EVOLUCIONAR R{rank} ({cost} B)',

  // HUD — Inspector & Tooltip
  'hud.upgraded': 'MEJORADO',
  'hud.hpArm': 'PV {hp}/{maxHp} · ARM {armor}',
  'hud.hpShort': 'PV {hp}/{maxHp}',
  'hud.armShort': 'ARM {armor}',
  'hud.rngShort': 'ALC {range}px',
  'hud.corroded': '(corroído)',
  'hud.shielded': 'ESCUDADO −75%',
  'hud.hushedBadge': 'SORDINA',
  'hud.fauna': 'Fauna',
  'hud.cantorsActive': 'Cantores: {live}/{max} · Sordina móvil y Endecha',
  'hud.birthCantorCost': 'ENGENDRAR CANTOR · {cost} B',
  'hud.pitStrainTitle': '{role} ({cost} B · ×{batch}/{interval}s) — {ability}',

  // HUD — Minimap & Feed
  'hud.tacticalMap': 'MAPA TÁCTICO',
  'hud.strongholdsOne': '1 BASTIÓN',
  'hud.strongholdsMany': '{count} BASTIONES',
  'feed.hideHints': '[H] ocultar',
  'feed.susurrus': 'El Susurro',
  'feed.hushTag': 'SORDINA',

  // Controls Cheat Sheet (?)
  'controls.title': 'CONTROLES',
  'controls.subtitle': 'Referencia Rápida',
  'controls.closeHint': 'Pulsa ? o Esc para cerrar',

  // Bestiary / Field Guide Hub
  'codex.title': 'BESTIARIO',
  'codex.subtitle': 'el susurro recuerda cada diente, raíz y presa.',
  'codex.btn': 'BESTIARIO',
  'codex.tab.all': 'TODO',
  'codex.tab.strains': 'CEPAS',
  'codex.tab.structures': 'ESTRUCTURAS',
  'codex.tab.defenders': 'ENEMIGOS',
  'codex.allBanner': 'Cada organismo, estructura del enjambre y defensa del Pacto en el Borde Meridiano — haz clic para ver detalles.',
  'codex.hiveUnitsSection': 'CEPAS DEL ENJAMBRE',
  'codex.hiveStructsSection': 'ESTRUCTURAS DEL ENJAMBRE',
  'codex.seedCyst.name': 'Quiste Semilla',
  'codex.seedCyst.desc': 'Cápsula de esporas lanzada desde la Luna Hueca. Impacta para hacer brotar el Corazón de Cría y el primer Brote.',
  'codex.seedCyst.tag': 'DESCENSO ORBITAL',
  'codex.dropship.name': 'Nave de Desembarco',
  'codex.dropship.desc': 'Transporte VTOL blindado llamado por Antenas sin Sordina al 50%+ de Alarma. Desembarca 6 Milicianos y 2 Soldados Antorcha.',
  'codex.dropship.counter': 'Silencia las Antenas con Agujas Corales (3) o destruye la Plataforma de Aterrizaje para cortar los refuerzos.',
  'codex.dropship.tag': 'TRANSPORTE AÉREO',
  'codex.unlocked': 'DESBLOQUEADA',
  'codex.locked': 'BLOQUEADA',
  'codex.unlockOn': 'Conquista {planet}',
  'codex.howToSwitch': 'Haz clic en cualquier Foso en el mapa para cambiar su cepa cuando quieras.',
  'codex.howToUpgrade': 'Las Evoluciones Globales mejoran TODAS las estructuras actuales y futuras de ese tipo a la vez.',
  'codex.defendersTip': 'Pasa el cursor sobre cualquier enemigo en el mapa para ver estadísticas. Adáptate en Memoria Mortal [A].',
  'codex.counterLabel': 'CONTRAATAQUE',
  'codex.globalEvoLabel': 'EVOLUCIÓN GLOBAL',
  'codex.defUnitsSection': 'UNIDADES DEL PACTO Y FAUNA',
  'codex.defStructsSection': 'FORTIFICACIONES DEL PACTO',
  'codex.closeHint': 'Pulsa G o Esc para cerrar',
  'codex.stat.cost': 'Costo',
  'codex.stat.batch': 'Tanda',
  'codex.stat.hp': 'PV',
  'codex.stat.armor': 'Arm.',
  'codex.stat.hit': 'Daño',
  'codex.stat.speed': 'Vel.',
  'codex.stat.will': 'Vol.',
  'codex.stat.range': 'Alcance',
  'codex.stat.reward': 'Recomp.',
  'codex.stat.footprint': 'Tam.',
  'codex.stat.flyer': 'Volador',
  'codex.stat.broodheart': 'Corazón',
  'codex.radius.bloom': 'Brote r{r}',
  'codex.radius.hush': 'Sordina r{r}',
  'codex.radius.gut': 'Poza r{r}',
  'codex.radius.will': '+{will} Vol.',

  // Silence Overlay
  'silence.remembered': '{planet} es recordado.',
  'silence.proceed': 'VER RECUENTO',

  // Tally Screen
  'tally.kicker': 'RECUENTO DE COSECHA',
  'tally.tutorialKicker': 'PRIMERA CAZA COMPLETADA',
  'tally.timeVsPar': 'Tiempo / Par',
  'tally.peakSwarm': 'Enjambre Máx.',
  'tally.spawned': 'Engendrados',
  'tally.lost': 'Caídos',
  'tally.consumed': 'Defensores Devorados',
  'tally.harvested': 'Biomasa Cosechada',
  'tally.preserved': 'Preservado',
  'tally.adaptations': 'Adaptaciones',
  'tally.chartTitle': 'ENJAMBRE EN EL TIEMPO',
  'tally.chartEnd': 'FIN',
  'tally.star1Title': 'Mundo Recordado',
  'tally.star1Desc': 'Destruye todos los bastiones',
  'tally.star2Title': 'Cosecha Veloz',
  'tally.star2Desc': 'Bajo Par ({par})',
  'tally.star3Title': 'Festín Intacto',
  'tally.star3Desc': 'Preserva ≥ 90% biomasa',
  'tally.essenceGained': 'ESENCIA GANADA',
  'tally.essenceBreakdown': 'Cosecha +{harvest} E · Estrellas +{stars} E',
  'tally.essenceTotal': '+{total} ESENCIA',
  'tally.archiveTotal': 'Archivo Total: {total} E',
  'tally.btnArchive': 'EL ARCHIVO',
  'tally.btnGalaxy': 'MAPA ESTELAR',
  'tally.btnReplay': 'REPETIR',
  'tally.btnNextOriel': 'INVADIR ORIEL',

  // Defeat Screen
  'defeat.kicker': 'CORAZÓN SILENCIADO · {planet}',
  'defeat.hiveLine': 'esta voluntad calla. otra vendrá.',
  'defeat.summary': 'Supervivencia {time} · Máx. {peak} · Cosecha {biomass} B',
  'defeat.retry': 'REINTENTAR {planet}',
  'defeat.galaxy': 'MAPA ESTELAR',

  // Archive Screen
  'archive.title': 'EL ARCHIVO',
  'archive.hiveLine': 'aliméntate bien, y el susurro te dará más de sí.',
  'archive.essencePill': '{essence} ESENCIA',
  'archive.back': 'MAPA ESTELAR',
  'archive.upgradesLabel': 'INFUSIONES PERMANENTES',
  'archive.genesLabel': 'GENES PLANETARIOS ABSORBIDOS',
  'archive.maxed': 'RECORDADO (MÁX)',
  'archive.infuse': 'INFUNDIR · {cost} E',
  'archive.absorbed': 'ABSORBIDO',
  'archive.conquerToUnlock': 'CONQUISTA {planet}',

  // Pause Modal
  'pause.title': 'EN PAUSA',
  'pause.hiveLine': 'contenemos el aliento. el coro espera.',
  'pause.resume': 'REANUDAR',
  'pause.bestiary': 'BESTIARIO',
  'pause.restart': 'REINICIAR PLANETA',
  'pause.controls': 'CONTROLES',
  'pause.settings': 'AJUSTES',
  'pause.abandon': 'VOLVER AL MAPA',

  // Settings Modal
  'settings.title': 'AJUSTES',
  'settings.language': 'Idioma',
  'settings.masterVolume': 'Volumen Maestro',
  'settings.sfxVolume': 'Efectos (SFX)',
  'settings.droneVolume': 'Ambiente del Enjambre',
  'settings.muteAll': 'Silenciar Todo [M]',
  'settings.uiScale': 'Escala UI (90%–150%)',
  'settings.reduceMotion': 'Reducir Movimiento',
  'settings.hints': 'Consejos [H]',
  'settings.resetSave': 'BORRAR PROGRESO',
  'settings.confirmReset': 'CONFIRMAR BORRADO',
  'settings.done': 'LISTO',

  // Tutorial Banner & 7 Steps
  'tutorial.banner.kicker': 'PRIMERA CAZA · PASO {step}/{total}',
  'tutorial.banner.complete': 'ENTRENAMIENTO COMPLETO',
  'tutorial.banner.skip': 'OMITIR TUTORIAL',
  'tutorial.banner.doneTag': 'LISTO',

  'tutorial.step.0.title': 'Crea un Foso',
  'tutorial.step.0.instruction': 'Pulsa 1 y haz clic en el Brote brillante para criar Escurridizos.',
  'tutorial.step.0.hotkey': '1',

  'tutorial.step.1.title': 'Coloca una Poza',
  'tutorial.step.1.instruction': 'Pulsa 2 y coloca una Poza Ácida sobre el Brote para cosechar más rápido.',
  'tutorial.step.1.hotkey': '2',

  'tutorial.step.2.title': 'Libera la Oleada',
  'tutorial.step.2.instruction': 'Pulsa Espacio para lanzar a tus Escurridizos reunidos al frente.',
  'tutorial.step.2.hotkey': 'ESPACIO',

  'tutorial.step.3.title': 'Apunta el Enjambre',
  'tutorial.step.3.instruction': 'Haz clic derecho en la torreta o bastión al este para dirigir la marea.',
  'tutorial.step.3.hotkey': 'CLIC DER.',

  'tutorial.step.4.title': 'Silencia la Antena',
  'tutorial.step.4.instruction': 'Pulsa 3 en el borde noreste del Brote para alzar una Aguja Coral y aplicar Sordina.',
  'tutorial.step.4.hotkey': '3',

  'tutorial.step.5.title': 'Evoluciona el Enjambre',
  'tutorial.step.5.instruction': 'Abre Memoria Mortal (A) y pulsa Evolucionar en Malla Quitina.',
  'tutorial.step.5.hotkey': 'A',

  'tutorial.step.6.title': 'Devora el Bastión',
  'tutorial.step.6.instruction': 'Crea más Fosos y lanza oleadas (Espacio) para devorar el Bastión del Enlace.',
  'tutorial.step.6.hotkey': 'ESPACIO',
};

function interpolate(template: string, vars?: Record<string, string | number>): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const val = vars[key];
    return val !== undefined ? String(val) : `{${key}}`;
  });
}

export function hasI18nKey(key: string): key is I18nKey {
  return Object.prototype.hasOwnProperty.call(STRINGS_EN, key);
}

export function t(
  key: I18nKey,
  vars?: Record<string, string | number>,
  lang?: Language
): string {
  const active = resolveLang(lang);
  const table = active === 'es' ? STRINGS_ES : STRINGS_EN;
  const raw = table[key] ?? STRINGS_EN[key];
  return interpolate(raw, vars);
}

export function getTutorialStep(stepIndex: number, lang?: Language): TutorialStepText {
  const clamped = Math.max(0, Math.min(TUTORIAL_STEP_COUNT - 1, Math.floor(stepIndex)));
  const titleKey = `tutorial.step.${clamped}.title` as I18nKey;
  const instructionKey = `tutorial.step.${clamped}.instruction` as I18nKey;
  const hotkeyKey = `tutorial.step.${clamped}.hotkey` as I18nKey;
  return {
    index: clamped,
    title: t(titleKey, undefined, lang),
    instruction: t(instructionKey, undefined, lang),
    hotkey: t(hotkeyKey, undefined, lang),
  };
}

// ============================================================================
// STRAINS
// ============================================================================

interface StrainTextEntry {
  name: string;
  role: string;
  abilityName: string;
  ability: string;
}

const STRAIN_TEXT: Record<Language, Record<StrainType, StrainTextEntry>> = {
  en: {
    [StrainId.Skitterling]: {
      name: 'Skitterling',
      role: 'Fodder tide, infantry killer',
      abilityName: 'Frenzy',
      ability: 'Frenzy: Kills within 40 px grant +50% speed & attack for 3 s.',
    },
    [StrainId.Scythejaw]: {
      name: 'Scythejaw',
      role: 'Wall & turret breaker',
      abilityName: 'Rend',
      ability: 'Rend: Deals 2.5× damage to structures and walls.',
    },
    [StrainId.Retcher]: {
      name: 'Retcher',
      role: 'Ranged armor shredder',
      abilityName: 'Corrode',
      ability: 'Corrode: Hits strip 1 armor (down to −6) for 6 s.',
    },
    [StrainId.Bulwark]: {
      name: 'Bulwark',
      role: 'Heavy tank, living cover',
      abilityName: 'Shellwall',
      ability: 'Shellwall: Allies within 60 px take 40% less ranged & splash damage.',
    },
    [StrainId.Murmur]: {
      name: 'Murmur',
      role: 'Flyer, artillery hunter',
      abilityName: 'Dive',
      ability: 'Dive: First hit per target deals 3× damage; flies over walls.',
    },
    [StrainId.Delver]: {
      name: 'Delver',
      role: 'Tunneler, Bloom seeder',
      abilityName: 'Undermine',
      ability: 'Undermine: Burrows untargetable to target, erupts for 200 dmg, leaves a Breach.',
    },
    [StrainId.Cantor]: {
      name: 'Cantor',
      role: 'Hero, mobile Hush',
      abilityName: 'Dirge',
      ability: 'Dirge: Defenders within 160 px fire 40% slower. Mobile Hush (r12), +500 Will, Bloom trail.',
    },
  },
  es: {
    [StrainId.Skitterling]: {
      name: 'Escurridizo',
      role: 'Oleada veloz, caza infantería',
      abilityName: 'Frenesí',
      ability: 'Frenesí: Matar a menos de 40 px otorga +50% velocidad y ataque por 3 s.',
    },
    [StrainId.Scythejaw]: {
      name: 'Guadañero',
      role: 'Rompemuros y antitorretas',
      abilityName: 'Desgarro',
      ability: 'Desgarro: Inflige 2.5× daño a estructuras y murallas.',
    },
    [StrainId.Retcher]: {
      name: 'Escupidor',
      role: 'Ácido a distancia, funde armadura',
      abilityName: 'Corrosión',
      ability: 'Corrosión: Cada impacto resta 1 de armadura (hasta −6) por 6 s.',
    },
    [StrainId.Bulwark]: {
      name: 'Baluarte',
      role: 'Tanque pesado, cobertura viva',
      abilityName: 'Caparazón',
      ability: 'Caparazón: Aliados a 60 px reciben 40% menos daño a distancia y de área.',
    },
    [StrainId.Murmur]: {
      name: 'Murmullo',
      role: 'Volador, caza artillería',
      abilityName: 'Picado',
      ability: 'Picado: Primer golpe a cada objetivo inflige 3× daño; vuela sobre muros.',
    },
    [StrainId.Delver]: {
      name: 'Excavador',
      role: 'Tunelador, siembra Brote',
      abilityName: 'Socavar',
      ability: 'Socavar: Excava invulnerable hasta el objetivo, irrumpe con 200 de daño y abre una Brecha.',
    },
    [StrainId.Cantor]: {
      name: 'Cantor',
      role: 'Héroe, Sordina móvil',
      abilityName: 'Endecha',
      ability: 'Endecha: Defensores a 160 px disparan 40% más lento. Sordina (r12), +500 Voluntad y rastro de Brote.',
    },
  },
};

export function getStrainName(id: StrainType, lang?: Language): string {
  return STRAIN_TEXT[resolveLang(lang)][id].name;
}

export function getStrainRole(id: StrainType, lang?: Language): string {
  return STRAIN_TEXT[resolveLang(lang)][id].role;
}

export function getStrainAbilityName(id: StrainType, lang?: Language): string {
  return STRAIN_TEXT[resolveLang(lang)][id].abilityName;
}

export function getStrainAbility(id: StrainType, lang?: Language): string {
  return STRAIN_TEXT[resolveLang(lang)][id].ability;
}

// ============================================================================
// HIVE STRUCTURES
// ============================================================================

interface HiveStructTextEntry {
  name: string;
  shortName: string;
  desc: string;
  upgradeName: string;
  upgradeDesc: string;
}

const HIVE_STRUCT_TEXT: Record<Language, Record<HiveStructType, HiveStructTextEntry>> = {
  en: {
    [HiveStructId.Broodheart]: {
      name: 'Broodheart',
      shortName: 'Core',
      desc: 'Landing core. Radiates Bloom (r10), +1,500 Will, +2 B/s, births Cantors. Protect it.',
      upgradeName: '',
      upgradeDesc: '',
    },
    [HiveStructId.BirthingPit]: {
      name: 'Birthing Pit',
      shortName: 'Pit',
      desc: 'Spawns assigned strain on loop. Switch strain any time.',
      upgradeName: 'Dilated Pits',
      upgradeDesc: 'All Birthing Pits (existing & future) +50% batch size.',
    },
    [HiveStructId.GutPool]: {
      name: 'Gut Pool',
      shortName: 'Gut',
      desc: '+50% flora absorption within 7 tiles (up to 3 stacks).',
      upgradeName: 'Deep Guts',
      upgradeDesc: 'All Gut Pools (existing & future) +100% absorption.',
    },
    [HiveStructId.ChoirSpire]: {
      name: 'Choir Spire',
      shortName: 'Spire',
      desc: 'Spreads Bloom (r8), jams Uplinks with Hush (r12), +1,000 Will.',
      upgradeName: 'Resonant Spires',
      upgradeDesc: 'All Choir Spires (existing & future) Hush r18 & Bloom r10.',
    },
    [HiveStructId.Breach]: {
      name: 'Breach',
      shortName: 'Breach',
      desc: 'Delver tunnel mouth. Radiates Bloom (r5) behind enemy lines.',
      upgradeName: '',
      upgradeDesc: '',
    },
  },
  es: {
    [HiveStructId.Broodheart]: {
      name: 'Corazón de Cría',
      shortName: 'Corazón',
      desc: 'Núcleo vivo. Irradia Brote (r10), +1,500 Voluntad, +2 B/s y engendra Cantores. Protégelo.',
      upgradeName: '',
      upgradeDesc: '',
    },
    [HiveStructId.BirthingPit]: {
      name: 'Foso de Cría',
      shortName: 'Foso',
      desc: 'Engendra la cepa asignada en ciclo. Cambia de cepa cuando quieras.',
      upgradeName: 'Fosos Dilatados',
      upgradeDesc: 'Todos los Fosos (actuales y futuros) +50% por tanda.',
    },
    [HiveStructId.GutPool]: {
      name: 'Poza Ácida',
      shortName: 'Poza',
      desc: '+50% absorción de flora en radio 7 (hasta 3 acumulaciones).',
      upgradeName: 'Pozas Profundas',
      upgradeDesc: 'Todas las Pozas (actuales y futuras) +100% absorción.',
    },
    [HiveStructId.ChoirSpire]: {
      name: 'Aguja Coral',
      shortName: 'Aguja',
      desc: 'Extiende Brote (r8), aplica Sordina a enlaces (r12) y suma +1,000 Voluntad.',
      upgradeName: 'Agujas Resonantes',
      upgradeDesc: 'Todas las Agujas (actuales y futuras) Sordina r18 y Brote r10.',
    },
    [HiveStructId.Breach]: {
      name: 'Brecha',
      shortName: 'Brecha',
      desc: 'Boca de túnel excavada. Irradia Brote (r5) tras líneas enemigas.',
      upgradeName: '',
      upgradeDesc: '',
    },
  },
};

export function getHiveStructName(id: HiveStructType, lang?: Language): string {
  return HIVE_STRUCT_TEXT[resolveLang(lang)][id].name;
}

export function getHiveStructShortName(id: HiveStructType, lang?: Language): string {
  return HIVE_STRUCT_TEXT[resolveLang(lang)][id].shortName;
}

export function getHiveStructDesc(id: HiveStructType, lang?: Language): string {
  return HIVE_STRUCT_TEXT[resolveLang(lang)][id].desc;
}

export function getHiveStructUpgradeName(id: HiveStructType, lang?: Language): string {
  return HIVE_STRUCT_TEXT[resolveLang(lang)][id].upgradeName;
}

export function getHiveStructUpgradeDesc(id: HiveStructType, lang?: Language): string {
  return HIVE_STRUCT_TEXT[resolveLang(lang)][id].upgradeDesc;
}

// ============================================================================
// DEFENDER UNITS & STRUCTURES
// ============================================================================

interface DefTextEntry {
  name: string;
  threat: string;
  counter: string;
}

const DEF_UNIT_TEXT: Record<Language, Record<DefUnitType, DefTextEntry>> = {
  en: {
    [DefUnitId.Militia]: {
      name: 'Colonial Militia',
      threat: 'Kinetic infantry (squad of 6). Patrols and garrisons Strongholds.',
      counter: 'Swarm with Skitterling Frenzy waves; evolve Chitin Lattice against heavy garrisons.',
    },
    [DefUnitId.TorchTrooper]: {
      name: 'Torch Trooper',
      threat: 'Thermal flamer (60° cone). Pushes out to burn back the Bloom.',
      counter: 'Outrange with Retchers or tank cones with Bulwarks; evolve Ash-Hide to protect Bloom.',
    },
    [DefUnitId.Gracer]: {
      name: 'Gracer',
      threat: 'Docile native herbivore. Free +15 B biomass when consumed.',
      counter: 'Harmless prey — route passing waves through herds for quick +15 B bursts.',
    },
  },
  es: {
    [DefUnitId.Militia]: {
      name: 'Milicia Colonial',
      threat: 'Infantería cinética (escuadra de 6). Patrulla y guarnece bastiones.',
      counter: 'Arrásalos con oleadas de Escurridizos en Frenesí; evoluciona Malla Quitina.',
    },
    [DefUnitId.TorchTrooper]: {
      name: 'Soldado Antorcha',
      threat: 'Lanzallamas térmico (cono 60°). Avanza para quemar el Brote.',
      counter: 'Ataca a distancia con Escupidores o frena con Baluartes; evoluciona Piel Ceniza.',
    },
    [DefUnitId.Gracer]: {
      name: 'Pacedor',
      threat: 'Herbívoro nativo dócil. Aporta +15 B gratis al devorarlo.',
      counter: 'Presa inofensiva — desvía una oleada por las manadas para ganar +15 B rápidos.',
    },
  },
};

const DEF_STRUCT_TEXT: Record<Language, Record<DefStructType, DefTextEntry>> = {
  en: {
    [DefStructId.Stronghold]: {
      name: 'Stronghold',
      threat: 'Command base (armor 8). Spawns garrison squads. Destroy all to win.',
      counter: 'Corrode armor 8 with Retchers while Scythejaws chew HP (2.5×); escort with a Cantor.',
    },
    [DefStructId.Redoubt]: {
      name: 'Redoubt Turret',
      threat: 'Twin kinetic turret (armor 5). Shred armor with Retchers.',
      counter: 'Lead with Bulwarks or Retchers to strip armor 5, then rush with Scythejaws.',
    },
    [DefStructId.Mortar]: {
      name: 'Mortar Battery',
      threat: 'Explosive splash artillery. Punishes dense blobs; hunt with Murmurs.',
      counter: 'Dive from the air with Murmurs (3× hit) or evolve Scatter Reflex rank 2 to dodge.',
    },
    [DefStructId.Flak]: {
      name: 'Flak Tower',
      threat: 'Anti-air explosive cannon. Targets flyers only.',
      counter: 'Ignores ground troops — crush it with Skitterlings or Scythejaws before sending Murmurs.',
    },
    [DefStructId.Glasslance]: {
      name: 'Glasslance',
      threat: 'Piercing crystal energy beam (320 px). Cuts through dense lines.',
      counter: 'Tank beams with Bulwarks, slow fire with Cantor Dirge, and evolve Mirror Scales.',
    },
    [DefStructId.Rampart]: {
      name: 'Rampart',
      threat: 'Heavy wall (armor 10). Break with Scythejaws or tunnel under.',
      counter: 'Fly over with Murmurs, burrow beneath with Delvers, or crack with Scythejaws + Retchers.',
    },
    [DefStructId.Gate]: {
      name: 'Rampart Gate',
      threat: 'Armored pass gate (armor 8). Breaks faster than solid Rampart.',
      counter: 'Softer than Ramparts — focus Scythejaws + Retchers here to breach straight inside.',
    },
    [DefStructId.ShieldMast]: {
      name: 'Shield Mast',
      threat: 'Cuts damage to nearby enemy buildings by 75%. Destroy first.',
      counter: 'Priority #1: right-click target here or dive with Murmurs to drop the −75% dome.',
    },
    [DefStructId.Uplink]: {
      name: 'Uplink Array',
      threat: 'Raises Alarm & calls dropships. Jam it with a Choir Spire or Cantor.',
      counter: 'Grow a Choir Spire nearby (or march a Cantor) to Hush its carrier and freeze Alarm.',
    },
    [DefStructId.ScorchSilo]: {
      name: 'Scorch Silo',
      threat: 'Arms at 75% Alarm. At 100% fires a thermal blast that ashes Bloom.',
      counter: 'Snipe early with Murmurs or Delvers — or keep all Uplinks Hushed so it never launches.',
    },
    [DefStructId.LandingPad]: {
      name: 'Landing Pad',
      threat: 'At 50%+ Alarm (with active Uplink), lands reinforcement squads.',
      counter: 'Hush Uplinks to halt dropships, or smash the pad early to cut off reinforcements.',
    },
  },
  es: {
    [DefStructId.Stronghold]: {
      name: 'Bastión',
      threat: 'Base de mando (armadura 8). Genera guarnición. Destruye todos para vencer.',
      counter: 'Funde su armadura 8 con Escupidores mientras Guadañeros arrasan (2.5×); lleva un Cantor.',
    },
    [DefStructId.Redoubt]: {
      name: 'Torreta Reducto',
      threat: 'Torreta cinética doble (armadura 5). Funde su blindaje con Escupidores.',
      counter: 'Abre paso con Baluartes o Escupidores para bajar armadura 5 y remata con Guadañeros.',
    },
    [DefStructId.Mortar]: {
      name: 'Mortero',
      threat: 'Artillería explosiva de área. Castiga masas; cázalo con Murmullos.',
      counter: 'Ataca en picado con Murmullos (3× daño) o evoluciona Reflejo Disperso rango 2.',
    },
    [DefStructId.Flak]: {
      name: 'Torre Antiaérea',
      threat: 'Cañón explosivo antiaéreo. Solo dispara a voladores.',
      counter: 'Ignora tropas terrestres — destrúyela con Escurridizos o Guadañeros antes de mandar Murmullos.',
    },
    [DefStructId.Glasslance]: {
      name: 'Lanza de Cristal',
      threat: 'Haz energético perforante (320 px). Corta filas densas.',
      counter: 'Resiste el haz con Baluartes, frénala con la Endecha del Cantor y evoluciona Escamas Espejo.',
    },
    [DefStructId.Rampart]: {
      name: 'Muralla',
      threat: 'Muro pesado (armadura 10). Rómpelo con Guadañeros o excava debajo.',
      counter: 'Vuela encima con Murmullos, excava bajo ella con Excavadores o usa Guadañeros + Escupidores.',
    },
    [DefStructId.Gate]: {
      name: 'Portón Blindado',
      threat: 'Paso blindado (armadura 8). Cede más rápido que la muralla.',
      counter: 'Más frágil que la muralla — concentra Guadañeros y Escupidores aquí para abrir brecha.',
    },
    [DefStructId.ShieldMast]: {
      name: 'Mástil Escudo',
      threat: 'Reduce un 75% el daño a edificios cercanos. Destrúyelo primero.',
      counter: 'Prioridad #1: apunta clic derecho aquí o lanza Murmullos para apagar el domo de −75%.',
    },
    [DefStructId.Uplink]: {
      name: 'Antena Enlace',
      threat: 'Sube la Alarma y pide refuerzos. Aplica Sordina con Aguja Coral o Cantor.',
      counter: 'Alza una Aguja Coral cerca (o lleva un Cantor) para aplicar Sordina y congelar la Alarma.',
    },
    [DefStructId.ScorchSilo]: {
      name: 'Silo Ceniza',
      threat: 'Se arma al 75% de Alarma. Al 100% calcina el Brote y la flora.',
      counter: 'Destrúyelo con Murmullos o Excavadores, o mantén todas las Antenas bajo Sordina.',
    },
    [DefStructId.LandingPad]: {
      name: 'Plataforma Aérea',
      threat: 'Al 50%+ de Alarma (con enlace activo), despliega refuerzos.',
      counter: 'Silencia las Antenas para frenar las naves o destruye la plataforma para cortar refuerzos.',
    },
  },
};

export function getDefUnitName(id: DefUnitType, lang?: Language): string {
  return DEF_UNIT_TEXT[resolveLang(lang)][id].name;
}

export function getDefUnitThreat(id: DefUnitType, lang?: Language): string {
  return DEF_UNIT_TEXT[resolveLang(lang)][id].threat;
}

export function getDefUnitCounter(id: DefUnitType, lang?: Language): string {
  return DEF_UNIT_TEXT[resolveLang(lang)][id].counter;
}

export function getDefStructName(id: DefStructType, lang?: Language): string {
  return DEF_STRUCT_TEXT[resolveLang(lang)][id].name;
}

export function getDefStructThreat(id: DefStructType, lang?: Language): string {
  return DEF_STRUCT_TEXT[resolveLang(lang)][id].threat;
}

export function getDefStructCounter(id: DefStructType, lang?: Language): string {
  return DEF_STRUCT_TEXT[resolveLang(lang)][id].counter;
}

// ============================================================================
// ADAPTATIONS & DAMAGE TYPES
// ============================================================================

interface AdaptationTextEntry {
  name: string;
  damageLabel: string;
  ranks: readonly [string, string, string];
}

const ADAPTATION_TEXT: Record<Language, Record<DamageKind, AdaptationTextEntry>> = {
  en: {
    [DamageType.Kinetic]: {
      name: 'Chitin Lattice',
      damageLabel: 'Kinetic',
      ranks: ['−15% kinetic dmg', '−30% kinetic dmg', '−45% kinetic dmg'],
    },
    [DamageType.Thermal]: {
      name: 'Ash-Hide',
      damageLabel: 'Thermal',
      ranks: [
        '−20% thermal dmg',
        '−40% thermal; Bloom burns 50% slower',
        '−60% thermal; Bloom burns 50% slower',
      ],
    },
    [DamageType.Explosive]: {
      name: 'Scatter Reflex',
      damageLabel: 'Explosive',
      ranks: [
        '−15% splash dmg',
        '−30% splash; units dodge shells',
        '−45% splash; units dodge shells',
      ],
    },
    [DamageType.Energy]: {
      name: 'Mirror Scales',
      damageLabel: 'Energy',
      ranks: [
        '−15% energy dmg',
        '−30% energy dmg',
        '−45% energy; reflects 10% of beams',
      ],
    },
    [DamageType.Cold]: {
      name: 'Rime Blood',
      damageLabel: 'Cold',
      ranks: ['−33% cold slow', '−66% cold slow', 'Immune to cold slow'],
    },
  },
  es: {
    [DamageType.Kinetic]: {
      name: 'Malla Quitina',
      damageLabel: 'Cinético',
      ranks: ['−15% daño cinético', '−30% daño cinético', '−45% daño cinético'],
    },
    [DamageType.Thermal]: {
      name: 'Piel Ceniza',
      damageLabel: 'Térmico',
      ranks: [
        '−20% daño térmico',
        '−40% térmico; Brote arde 50% más lento',
        '−60% térmico; Brote arde 50% más lento',
      ],
    },
    [DamageType.Explosive]: {
      name: 'Reflejo Disperso',
      damageLabel: 'Explosivo',
      ranks: [
        '−15% daño de área',
        '−30% área; esquivan morteros',
        '−45% área; esquivan morteros',
      ],
    },
    [DamageType.Energy]: {
      name: 'Escamas Espejo',
      damageLabel: 'Energía',
      ranks: [
        '−15% daño de energía',
        '−30% daño de energía',
        '−45% energía; refleja 10% de haces',
      ],
    },
    [DamageType.Cold]: {
      name: 'Sangre Escarcha',
      damageLabel: 'Frío',
      ranks: ['−33% lentitud por frío', '−66% lentitud por frío', 'Inmune al frío'],
    },
  },
};

export function getAdaptationName(dmg: DamageKind, lang?: Language): string {
  return ADAPTATION_TEXT[resolveLang(lang)][dmg].name;
}

export function getAdaptationRankDesc(dmg: DamageKind, rankIdx: number, lang?: Language): string {
  const idx = rankIdx <= 0 ? 0 : rankIdx >= 2 ? 2 : Math.floor(rankIdx);
  return ADAPTATION_TEXT[resolveLang(lang)][dmg].ranks[idx];
}

export function getDamageTypeLabel(dmg: DamageKind, lang?: Language): string {
  return ADAPTATION_TEXT[resolveLang(lang)][dmg].damageLabel;
}

// ============================================================================
// ARCHIVE UPGRADES & PLANETARY GENES
// ============================================================================

const ARCHIVE_UPGRADE_TEXT: Record<Language, Record<string, LocalizedPair>> = {
  en: {
    deep_roots: { name: 'Deep Roots', desc: '+10% flora absorption per rank' },
    quickening: { name: 'Quickening', desc: '−8% spawn interval per rank' },
    wider_will: { name: 'Wider Will', desc: '+15% Will cap per rank' },
    seed_reserve: { name: 'Seed Reserve', desc: '+100 starting biomass per rank' },
    hardened_broods: { name: 'Hardened Broods', desc: '+10% HP for all strains per rank' },
    swift_bloom: { name: 'Swift Bloom', desc: '+15% Bloom spread rate per rank' },
    reclamation: { name: 'Reclamation', desc: '+10% biomass reclaimed on Bloom per rank' },
    second_voice: { name: 'Second Voice', desc: '+1 maximum Cantor on field' },
  },
  es: {
    deep_roots: { name: 'Raíces Hondas', desc: '+10% absorción de flora por rango' },
    quickening: { name: 'Aceleración', desc: '−8% tiempo de cría por rango' },
    wider_will: { name: 'Voluntad Amplia', desc: '+15% límite de Voluntad por rango' },
    seed_reserve: { name: 'Reserva Semilla', desc: '+100 biomasa inicial por rango' },
    hardened_broods: { name: 'Crías Templadas', desc: '+10% PV a todas las cepas por rango' },
    swift_bloom: { name: 'Brote Veloz', desc: '+15% expansión del Brote por rango' },
    reclamation: { name: 'Reciclaje', desc: '+10% biomasa reciclada en Brote por rango' },
    second_voice: { name: 'Segunda Voz', desc: '+1 Cantor máximo en el campo' },
  },
};

const GENE_TEXT: Record<Language, Record<string, LocalizedPair>> = {
  en: {
    verdant_gut: {
      name: 'Verdant Gut',
      desc: '+15% flora absorption permanently.',
    },
    frostmarrow: {
      name: 'Frostmarrow',
      desc: 'Cold slow halved permanently.',
    },
    glass_gut: {
      name: 'Glass Gut',
      desc: 'Silicon flora yields 100%; +10% energy resistance.',
    },
  },
  es: {
    verdant_gut: {
      name: 'Entraña Verde',
      desc: '+15% absorción de flora permanente.',
    },
    frostmarrow: {
      name: 'Médula Gélida',
      desc: 'Reduce a la mitad la lentitud por frío.',
    },
    glass_gut: {
      name: 'Entraña Vítrea',
      desc: 'Flora de silicio al 100%; +10% resistencia a energía.',
    },
  },
};

export function getArchiveUpgradeText(id: string, lang?: Language): LocalizedPair {
  const active = resolveLang(lang);
  return ARCHIVE_UPGRADE_TEXT[active][id] ?? ARCHIVE_UPGRADE_TEXT.en[id] ?? { name: id, desc: '' };
}

export function getGeneText(id: string, lang?: Language): LocalizedPair {
  const active = resolveLang(lang);
  return GENE_TEXT[active][id] ?? GENE_TEXT.en[id] ?? { name: id, desc: '' };
}

// ============================================================================
// PLANETS & ROADMAP WORLDS
// ============================================================================

const PLANET_TEXT: Record<Language, Record<PlanetId, PlanetLocalizedText>> = {
  en: {
    tutorial: {
      name: 'Cinder-Zero',
      subtitle: 'Tutorial · Relay Outpost',
      biome: 'Sunlit meadows, barley fields, and one quiet relay bastion.',
      shortRule: 'Guided 7-step training — learn Bloom, swarms, Hush, and Death-Learning.',
      briefingComms:
        '[CINDER-ZERO 05:40 — WARDEN HALEN VOSS] Small bio-bloom west of the relay clearing. Keep Outpost Relay live and hold the center lane.',
      briefingHive:
        'a small, sunlit clearing with one quiet relay and a fragile bastion. we root deep, practice our song, and swallow the outpost whole.',
      unlocksText: 'Guided Tutorial · Master the 4 Movements before Oriel',
      commander: 'Relay-Warden Halen Voss',
      strongholdNames: ['Relay Bastion'],
      landingZones: [
        {
          name: 'West Clearing',
          richness: 'Rich',
          danger: 'Safe',
          intel: 'Wide flat barley fields with room to grow and push east.',
        },
      ],
    },
    oriel: {
      name: 'Oriel',
      subtitle: 'Agri-World · Meridian Rim',
      biome: 'Golden barley fields, orchards, and a river delta.',
      shortRule: 'Rich flora everywhere. Standard rules — expand Bloom and overwhelm.',
      briefingComms:
        '[ORIEL AG 06:04 — MAGISTRATE YSOLDE FENN] Dark bloom west of the meadows. Muster the crossing militia and keep the north uplink live.',
      briefingHive:
        'soft soil heavy with grain. small loud guns. we root deep, hush their tower, and swallow every wall.',
      unlocksText: 'Unlocks Bulwark, Delver & Murmur · Gene: Verdant Gut',
      commander: 'Warden-Magistrate Ysolde Fenn',
      strongholdNames: ["Fenn's Crossing", 'Highbarley', 'Lowmere'],
      landingZones: [
        {
          name: 'West Meadows',
          richness: 'Rich',
          danger: 'Safe',
          intel: 'Wide golden meadows far from patrols. Easy room to grow.',
        },
        {
          name: 'South Orchards',
          richness: 'Rich',
          danger: 'Moderate',
          intel: 'Dense orchards (60 B/tile) for fast harvest. Militia patrol nearby.',
        },
        {
          name: 'North Hills',
          richness: 'Medium',
          danger: 'Safe',
          intel: 'Sheltered woods near the north ford. Fast Choir Spire path to Uplink.',
        },
      ],
    },
    rimeholt: {
      name: 'Rimeholt',
      subtitle: 'Frozen Mining World · Meridian Rim',
      biome: 'Ice sheets, black-pine taiga, krill lakes, and walled passes.',
      shortRule: 'Cold slows off-Bloom units by 35%. Snow slows Bloom spread by 25%.',
      briefingComms:
        '[RIMEHOLT GUARD — MARSHAL IVO HALVARD] Oriel went dark. Seal the Spine Wall, fuel Torch squads, and hold both ridge uplinks.',
      briefingHive:
        'the air bites. their iron wall splits the stone. we carry warmth in the bloom and burrow beneath their gates.',
      unlocksText: 'Unlocks Cantor · Gene: Frostmarrow (halves cold slow)',
      commander: 'Foreman-Marshal Ivo Halvard',
      strongholdNames: ['Deepcut', "Halvard's Shaft", 'Coldiron'],
      landingZones: [
        {
          name: 'North Tundra',
          richness: 'Medium',
          danger: 'Safe',
          intel: 'Taiga and a rich krill lake (70 B/tile). Safe staging for North Pass.',
        },
        {
          name: 'South Tundra',
          richness: 'Medium',
          danger: 'Moderate',
          intel: 'Wide krill basin with heavy biomass. Torch squads patrol the south ice.',
        },
      ],
    },
    vitrine: {
      name: 'Vitrine',
      subtitle: 'Glass Desert · Meridian Rim',
      biome: 'Glass dunes, crystal spires, wet oases, and chime-coral.',
      shortRule: 'Glass slows Bloom by 50%. Chime-coral yields 25% without Glass Gut.',
      briefingComms:
        '[VITRINE CITADEL — LANCER SEREN VALE] Falling cysts on the eastern rim. Align all six Glasslances and raise the Shield Masts.',
      briefingHive:
        'pale glass starves the bloom. we seek the oases, march with our cantor, and listen. the coral sings back.',
      unlocksText: 'Act I Finale · Gene: Glass Gut (100% coral yield, +10% energy resist)',
      commander: 'Lancer-Prime Seren Vale',
      strongholdNames: ['Citadel Lumen', 'North Foundry', 'South Foundry'],
      landingZones: [
        {
          name: 'East Oasis Rim',
          richness: 'Medium',
          danger: 'Moderate',
          intel: 'Lush oasis (50 B/tile) for fast opening. Faces the main Glasslance lane.',
        },
        {
          name: 'Open Dunes',
          richness: 'Scarce',
          danger: 'Safe',
          intel: 'Quiet dunes out of beam fire. Raid the northern oasis early to grow.',
        },
      ],
    },
  },
  es: {
    tutorial: {
      name: 'Cinder-Zero',
      subtitle: 'Tutorial · Puesto de Enlace',
      biome: 'Praderas soleadas, campos de cebada y un solo bastión tranquilo.',
      shortRule: 'Práctica guiada en 7 pasos — aprende Brote, oleadas, Sordina y Memoria Mortal.',
      briefingComms:
        '[CINDER-ZERO 05:40 — ALCAIDE HALEN VOSS] Pequeño biobrote al oeste del claro. Mantengan la Antena activa y defiendan el carril central.',
      briefingHive:
        'un claro pequeño y soleado con una antena y un bastión frágil. enraizamos hondo, ensayamos el canto y devoramos el puesto.',
      unlocksText: 'Tutorial Guiado · Domina los 4 Movimientos antes de Oriel',
      commander: 'Alcaide de Enlace Halen Voss',
      strongholdNames: ['Bastión del Enlace'],
      landingZones: [
        {
          name: 'Claro del Oeste',
          richness: 'Rica',
          danger: 'Seguro',
          intel: 'Campos amplios y planos para crecer con calma y avanzar al este.',
        },
      ],
    },
    oriel: {
      name: 'Oriel',
      subtitle: 'Mundo Agrícola · Borde Meridiano',
      biome: 'Campos de cebada dorada, huertos y un delta fluvial.',
      shortRule: 'Flora abundante en todo el mapa. Reglas estándar — expande el Brote y arrasa.',
      briefingComms:
        '[ORIEL AG 06:04 — MAGISTRADA YSOLDE FENN] Brote oscuro al oeste de las praderas. Reúnan a la milicia del cruce y mantengan viva la antena norte.',
      briefingHive:
        'tierra blanda cargada de grano. armas pequeñas y ruidosas. enraizamos hondo, callamos su torre y devoramos cada muro.',
      unlocksText: 'Desbloquea Baluarte, Excavador y Murmullo · Gen: Entraña Verde',
      commander: 'Magistrada Alcaide Ysolde Fenn',
      strongholdNames: ['Cruce de Fenn', 'Altocebada', 'Bajomera'],
      landingZones: [
        {
          name: 'Praderas del Oeste',
          richness: 'Rica',
          danger: 'Seguro',
          intel: 'Praderas amplias lejos de patrullas. Espacio cómodo para crecer.',
        },
        {
          name: 'Huertos del Sur',
          richness: 'Rica',
          danger: 'Moderado',
          intel: 'Huertos densos (60 B/casilla) de cosecha veloz. Patrullas cercanas.',
        },
        {
          name: 'Colinas del Norte',
          richness: 'Media',
          danger: 'Seguro',
          intel: 'Bosques resguardados junto al vado norte. Ruta corta hacia la antena.',
        },
      ],
    },
    rimeholt: {
      name: 'Rimeholt',
      subtitle: 'Mundo Minero Helado · Borde Meridiano',
      biome: 'Capas de hielo, taiga negra, lagos de kril y pasos amurallados.',
      shortRule: 'El frío frena un 35% fuera del Brote. La nieve frena el Brote un 25%.',
      briefingComms:
        '[GUARDIA RIMEHOLT — MARISCAL IVO HALVARD] Oriel cayó en silencio. Sellen el Muro Espina, carguen las antorchas y defiendan ambas antenas.',
      briefingHive:
        'el aire muerde. su muro de hierro parte la piedra. llevamos calor en el brote y excavamos bajo sus portones.',
      unlocksText: 'Desbloquea Cantor · Gen: Médula Gélida (reduce el frío a la mitad)',
      commander: 'Mariscal Capataz Ivo Halvard',
      strongholdNames: ['Tajohondo', 'Pozo de Halvard', 'Hierrofrío'],
      landingZones: [
        {
          name: 'Tundra Norte',
          richness: 'Media',
          danger: 'Seguro',
          intel: 'Taiga y lago de kril (70 B/casilla). Base segura hacia el Paso Norte.',
        },
        {
          name: 'Tundra Sur',
          richness: 'Media',
          danger: 'Moderado',
          intel: 'Gran cuenca de kril rica en biomasa. Escuadras Antorcha patrullan el sur.',
        },
      ],
    },
    vitrine: {
      name: 'Vitrine',
      subtitle: 'Desierto de Cristal · Borde Meridiano',
      biome: 'Dunas vítreas, agujas de cristal, oasis y coral resonante.',
      shortRule: 'El vidrio frena el Brote un 50%. El coral rinde 25% sin Entraña Vítrea.',
      briefingComms:
        '[CIUDADELA VITRINE — LANCERA SEREN VALE] Quistes cayendo en el borde este. Alineen las seis Lanzas de Cristal y alcen los Mástiles Escudo.',
      briefingHive:
        'el vidrio pálido hambrea el brote. buscamos los oasis, marchamos con el cantor y escuchamos. el coral responde al canto.',
      unlocksText: 'Final Acto I · Gen: Entraña Vítrea (100% coral, +10% resist. energía)',
      commander: 'Lancera Suprema Seren Vale',
      strongholdNames: ['Ciudadela Lumen', 'Fundición Norte', 'Fundición Sur'],
      landingZones: [
        {
          name: 'Borde del Oasis Este',
          richness: 'Media',
          danger: 'Moderado',
          intel: 'Oasis fértil (50 B/casilla) para crecer rápido. Frente a las Lanzas de Cristal.',
        },
        {
          name: 'Dunas Abiertas',
          richness: 'Escasa',
          danger: 'Seguro',
          intel: 'Dunas tranquilas lejos de los haces. Asalta pronto el oasis norte.',
        },
      ],
    },
  },
};

export function getPlanetText(planetId: PlanetId, lang?: Language): PlanetLocalizedText {
  return PLANET_TEXT[resolveLang(lang)][planetId];
}

export function formatVictoryHiveLine(planetId: PlanetId, lang?: Language): string {
  const active = resolveLang(lang);
  const planetName = PLANET_TEXT[active][planetId].name.toLowerCase();
  return t('silence.remembered', { planet: planetName }, active);
}

const ROADMAP_TEXT: Record<Language, Record<string, RoadmapPlanetLocalizedText>> = {
  en: {
    pelagos: {
      name: 'Pelagos',
      subtitle: 'Ocean arcologies',
      hook: 'Floating sea-spires over deep dark water.',
      act: 'Act II · Locked',
      hiveNote: 'deep water holds no roots. we must learn to float.',
    },
    cinderwake: {
      name: 'Cinderwake',
      subtitle: 'Volcanic forge world',
      hook: 'Magma canals and orbital slag-kilns.',
      act: 'Act II · Locked',
      hiveNote: 'smoke and slag. even fire can be swallowed.',
    },
    verdigris: {
      name: 'Verdigris',
      subtitle: 'Jungle death-world',
      hook: 'Apex megafauna hunting both sides.',
      act: 'Act II · Locked',
      hiveNote: 'ancient teeth beneath green leaves. rich marrow.',
    },
    meridian_prime: {
      name: 'Meridian Prime',
      subtitle: 'Compact capital',
      hook: 'Billions behind shield walls under firing moons.',
      act: 'Act III · Locked',
      hiveNote: 'the loudest world in the rim. when it falls, the choir is complete.',
    },
    lethe: {
      name: 'Lethe',
      subtitle: 'Silent ash world',
      hook: 'No beacons. No wreckage. Bare bedrock.',
      act: 'Unknown · Locked',
      hiveNote: 'something remembered it first.',
    },
  },
  es: {
    pelagos: {
      name: 'Pelagos',
      subtitle: 'Arcologías oceánicas',
      hook: 'Agujas flotantes sobre aguas profundas y patrullas rasantes.',
      act: 'Acto II · Bloqueado',
      hiveNote: 'el agua honda no sostiene raíces. aprenderemos a flotar.',
    },
    cinderwake: {
      name: 'Cinderwake',
      subtitle: 'Mundo forja volcánico',
      hook: 'Canales de magma y hornos orbitales de escoria.',
      act: 'Acto II · Bloqueado',
      hiveNote: 'humo y escoria. hasta el fuego puede devorarse.',
    },
    verdigris: {
      name: 'Verdigris',
      subtitle: 'Selva letal',
      hook: 'Megafauna depredadora que caza a ambos bandos.',
      act: 'Acto II · Bloqueado',
      hiveNote: 'colmillos antiguos bajo hojas verdes. médula rica.',
    },
    meridian_prime: {
      name: 'Meridian Prime',
      subtitle: 'Capital del Pacto',
      hook: 'Miles de millones tras murallas de escudo bajo lunas artilladas.',
      act: 'Acto III · Bloqueado',
      hiveNote: 'el mundo más ruidoso del borde. cuando caiga, el coro estará completo.',
    },
    lethe: {
      name: 'Lethe',
      subtitle: 'Mundo ceniza mudo',
      hook: 'Sin balizas. Sin restos. Solo roca desnuda.',
      act: 'Desconocido · Bloqueado',
      hiveNote: 'algo lo recordó antes que nosotros.',
    },
  },
};

export function getRoadmapPlanetText(id: string, lang?: Language): RoadmapPlanetLocalizedText {
  const active = resolveLang(lang);
  return (
    ROADMAP_TEXT[active][id] ??
    ROADMAP_TEXT.en[id] ?? {
      name: id,
      subtitle: '',
      hook: '',
      act: '',
      hiveNote: '',
    }
  );
}

// ============================================================================
// ONBOARDING HINTS
// ============================================================================

const ONBOARDING_HINT_TEXT: Record<Language, Record<OnboardingHintId, { title: string; hiveText: string }>> = {
  en: {
    pit: {
      title: 'Birthing Pit',
      hiveText: 'we need mouths to spill forth. press 1 and root a birthing pit on the bloom.',
    },
    gut: {
      title: 'Gut Pool',
      hiveText: 'the soil beneath us is thick with grain. press 2 to sink a gut pool and drink faster.',
    },
    release: {
      title: 'Release the Tide',
      hiveText: 'our children churn at the muster flag. press space to loose the wave, or r for auto-release.',
    },
    target: {
      title: 'Aim the Swarm',
      hiveText: 'point our hunger. right-click a stronghold or turret to aim the tide. shift + right-click moves muster.',
    },
    hush: {
      title: 'The Hush',
      hiveText: 'their metal tower cries to the sky. press 3 to raise a choir spire near the uplink and drown its song.',
    },
    evolve: {
      title: 'Death-Learning',
      hiveText: 'our dead have taught us how they strike. press a or click evolve in the adaptation panel.',
    },
    silo: {
      title: 'Scorch Silo',
      hiveText: 'a scorch silo wakes on the rim. break it before alarm reaches full, or they will burn the harvest.',
    },
  },
  es: {
    pit: {
      title: 'Foso de Cría',
      hiveText: 'necesitamos bocas para brotar. pulsa 1 y enraíza un foso de cría en el brote.',
    },
    gut: {
      title: 'Poza Ácida',
      hiveText: 'la tierra bajo nosotros rebosa grano. pulsa 2 para hundir una poza ácida y beber más rápido.',
    },
    release: {
      title: 'Libera la Marea',
      hiveText: 'nuestras crías bullen en el punto de reunión. pulsa espacio para soltar la oleada, o r para envío automático.',
    },
    target: {
      title: 'Apunta el Enjambre',
      hiveText: 'señala nuestra hambre. clic derecho en un bastión o torreta para apuntar. shift + clic derecho mueve la reunión.',
    },
    hush: {
      title: 'La Sordina',
      hiveText: 'su torre de metal clama al cielo. pulsa 3 para alzar una aguja coral cerca de la antena y ahogar su señal.',
    },
    evolve: {
      title: 'Memoria Mortal',
      hiveText: 'nuestros muertos nos enseñaron cómo golpean. pulsa a o haz clic en evolucionar en memoria mortal.',
    },
    silo: {
      title: 'Silo Ceniza',
      hiveText: 'un silo ceniza despierta en el borde. destrúyelo antes de que la alarma llene, o quemarán la cosecha.',
    },
  },
};

export function getOnboardingHintText(
  id: OnboardingHintId,
  lang?: Language
): { title: string; hiveText: string } {
  return ONBOARDING_HINT_TEXT[resolveLang(lang)][id];
}

// ============================================================================
// CONTROLS CHEAT SHEET (?)
// ============================================================================

const CONTROLS_LIST: Record<Language, readonly ControlBindingItem[]> = {
  en: [
    { key: 'WASD / Arrows', label: 'Pan camera' },
    { key: 'Wheel / Mid-Drag', label: 'Zoom / drag map' },
    { key: '1 / 2 / 3', label: 'Grow Pit / Gut / Spire' },
    { key: 'Shift + Click', label: 'Place multiple structures' },
    { key: '4', label: 'Birth Cantor (unlocked)' },
    { key: 'Right-Click', label: 'Aim wave target' },
    { key: 'Shift + R-Click', label: 'Move muster point' },
    { key: 'Space / R / C', label: 'Release / Auto / Recall' },
    { key: 'A', label: 'Toggle Death-Learning' },
    { key: 'G', label: 'Bestiary / Field Guide' },
    { key: '+ / − / P', label: 'Sim speed / Pause' },
    { key: 'M / H / ?', label: 'Mute / Hints / Controls' },
  ],
  es: [
    { key: 'WASD / Flechas', label: 'Mover cámara' },
    { key: 'Rueda / Clic Medio', label: 'Zoom / arrastrar mapa' },
    { key: '1 / 2 / 3', label: 'Crear Foso / Poza / Aguja' },
    { key: 'Shift + Clic', label: 'Colocar varias estructuras' },
    { key: '4', label: 'Engendrar Cantor (libre)' },
    { key: 'Clic Derecho', label: 'Apuntar objetivo' },
    { key: 'Shift + Clic Der.', label: 'Mover reunión' },
    { key: 'Espacio / R / C', label: 'Soltar / Auto / Retirar' },
    { key: 'A', label: 'Ver Memoria Mortal' },
    { key: 'G', label: 'Bestiario / Guía de Campo' },
    { key: '+ / − / P', label: 'Velocidad / Pausa' },
    { key: 'M / H / ?', label: 'Silenciar / Consejos / Ayuda' },
  ],
};

export function getControlsList(lang?: Language): ControlBindingItem[] {
  return CONTROLS_LIST[resolveLang(lang)].map((item) => ({ ...item }));
}

// ============================================================================
// LANDING TAG HELPERS
// ============================================================================

const RICHNESS_ES: Record<string, string> = {
  Rich: 'Rica',
  Medium: 'Media',
  Scarce: 'Escasa',
};

const DANGER_ES: Record<string, string> = {
  Safe: 'Seguro',
  Moderate: 'Moderado',
  Hot: 'Peligroso',
};

export function getLandingRichnessLabel(
  richness: 'Rich' | 'Medium' | 'Scarce',
  lang?: Language
): string {
  return resolveLang(lang) === 'es' ? (RICHNESS_ES[richness] ?? richness) : richness;
}

export function getLandingDangerLabel(
  danger: 'Safe' | 'Moderate' | 'Hot',
  lang?: Language
): string {
  return resolveLang(lang) === 'es' ? (DANGER_ES[danger] ?? danger) : danger;
}

// ============================================================================
// DYNAMIC SIMULATION FEED TRANSLATION
// ============================================================================

function normalizeFeedKey(raw: string): string {
  return raw
    .trim()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, ' ');
}

const FEED_EXACT_ES: Record<string, string> = {
  // Hive voice moments
  'we have arrived. the ground is warm. the ground is full.':
    'hemos llegado. el suelo está tibio. el suelo está lleno.',
  'small. warm. remembered.':
    'pequeño. tibio. recordado.',
  'we have tasted fire. we will not burn the same way twice.':
    'hemos probado el fuego. no arderemos igual dos veces.',
  'the walls are tall. we are many.':
    'los muros son altos. nosotros somos muchos.',
  'we sing over their small songs.':
    'cantamos sobre sus pequeños cantos.',
  'they burn their world rather than be remembered. wasteful.':
    'queman su mundo antes que ser recordados. desperdicio.',
  'this will is quiet. another will come.':
    'esta voluntad calla. otra vendrá.',
  'this world answers our song.':
    'este mundo responde a nuestro canto.',
  'metal seeds drop from their sky. more warmth for the bloom.':
    'semillas de metal caen de su cielo. más calor para el brote.',
  'they step out from behind their stone. we welcome them.':
    'salen de detrás de su piedra. les damos la bienvenida.',
  'their voices fade. the bloom drinks the last warmth.':
    'sus voces se apagan. el brote bebe el último calor.',

  // Adaptation unlock hive lines
  'their slugs break against our shells. we remember the impact.':
    'sus balas se quiebran contra nuestros caparazones. recordamos el golpe.',
  'the sky whistles before it falls. we part around the thunder.':
    'el cielo silba antes de caer. nos abrimos ante el trueno.',
  'bright blades cut deep. we grow bright scales in answer.':
    'las hojas de luz cortan hondo. crecen escamas brillantes en respuesta.',
  'the frost tries to still us. our veins learn to run warm.':
    'la escarcha intenta detenernos. nuestras venas aprenden a fluir tibias.',

  // Adaptation unlock comms lines
  '[COMPACT COMMS] Rounds are glancing off the front tide — switch to heavy mounts!':
    '[RADIO DEL PACTO] Los disparos rebotan en la vanguardia — ¡cambien a armas pesadas!',
  "[RIMEHOLT CTRL] The torches aren't — they aren't burning anymore.":
    '[CTRL RIMEHOLT] Las antorchas no... ¡ya no están quemando!',
  "[BATTERY 2] They're splitting before impact — shells are cratering empty dirt!":
    '[BATERÍA 2] Se dispersan antes del impacto — ¡los obuses caen en tierra vacía!',
  '[VITRINE LANCE] Beam backscatter — their carapaces are throwing the prism light back!':
    '[LANZA VITRINE] Rebote de haz — ¡sus caparazones devuelven la luz del prisma!',
  '[RIMEHOLT SENSOR] Bio-signatures crossing bare ice at full pace.':
    '[SENSOR RIMEHOLT] Firmas biológicas cruzando hielo abierto a toda velocidad.',

  // Comms voice lines (landing, first kill, walls, hush, scorch, vitrine, dropship, sortie)
  '[CINDER-ZERO 05:40] Bio-bloom west of the relay clearing. Keep Outpost Relay hot until Oriel answers.':
    '[CINDER-ZERO 05:40] Biobrote al oeste del claro. Mantengan activa la Antena hasta que responda Oriel.',
  '[CINDER-ZERO 05:40 — RELAY-WARDEN HALEN VOSS] Perimeter sensors caught a small bio-bloom west of the relay clearing. Keep the Outpost Relay transmitting and hold the central lane until Oriel answers.':
    '[CINDER-ZERO 05:40 — ALCAIDE HALEN VOSS] Los sensores detectaron un biobrote al oeste del claro. Mantengan la Antena transmitiendo y sostengan el carril central hasta que responda Oriel.',
  '[ORIEL AG 06:12] Lights over the high barley. Probably meteor season. Will advise.':
    '[ORIEL AG 06:12] Luces sobre la cebada alta. Seguro es temporada de meteoros. Seguiremos informando.',
  '[RIMEHOLT WATCH 04:08] Falling sparks west of the wall. No beacon transponders. Wake the Guard.':
    '[VIGÍA RIMEHOLT 04:08] Chispas cayendo al oeste del muro. Sin balizas. Despierten a la Guardia.',
  '[VITRINE LANCE 19:44] Atmospheric entry past the eastern glass rim. All prism batteries to standby.':
    '[LANZA VITRINE 19:44] Entrada atmosférica tras el borde vítreo este. Todas las baterías prismáticas en alerta.',

  '[MERIDIAN RELAY] Cinder-Zero, respond. Outpost Relay lost — //STATIC//':
    '[ENLACE MERIDIANO] Cinder-Zero, respondan. Antena del Puesto perdida — //ESTÁTICA//',
  '[MERIDIAN RELAY] Oriel, respond. Oriel. //STATIC//':
    '[ENLACE MERIDIANO] Oriel, respondan. Oriel. //ESTÁTICA//',
  '[MERIDIAN RELAY] Rimeholt ridge uplink lost — carrier drowned in low-band — //STATIC//':
    '[ENLACE MERIDIANO] Enlace de la cresta de Rimeholt perdido — señal ahogada — //ESTÁTICA//',
  '[MERIDIAN RELAY] Vitrine relay fading — harmonic interference across all — //STATIC//':
    '[ENLACE MERIDIANO] Enlace de Vitrine cayendo — interferencia armónica total — //ESTÁTICA//',

  "[MILITIA 06:31] They're coming out of the ground — out of the —":
    '[MILICIA 06:31] Están saliendo del suelo — salen de la —',
  "[RIMEHOLT WALL 3] Wall's held a hundred winters. It'll hold.":
    '[MURO RIMEHOLT 3] Este muro resistió cien inviernos. Resistirá.',
  '[MERIDIAN RELAY] Scorch Protocol authorized. Burn it. All of it.':
    '[ENLACE MERIDIANO] Protocolo Ceniza autorizado. Quémenlo. Todo.',
  '[VITRINE ARRAY] Coral reefs are resonating in counter-phase with the orbital hum.':
    '[ANTENA VITRINE] Los arrecifes de coral resuenan en contrafase con el zumbido orbital.',
  '[MERIDIAN RELAY] Dropship descending on pad. Hold the perimeter until reinforcement.':
    '[ENLACE MERIDIANO] Nave de descenso en aproximación. Sostengan el perímetro.',
  '[GARRISON CTRL] Sortie away! Burn that carpet back from the wire!':
    '[CTRL GUARNICIÓN] ¡Salida de ataque! ¡Quemen esa alfombra lejos del alambre!',

  // Alerts
  'UPLINK JAMMED — Hush has silenced the relay.':
    'ENLACE INTERFERIDO — La Sordina ha silenciado la antena.',
  'ALARM 25% — HIGH ALERT (+20% defender fire rate)':
    'ALARMA 25% — ALERTA ALTA (+20% cadencia defensora)',
  'ALARM 50% — ORBITAL REINFORCEMENTS INBOUND':
    'ALARMA 50% — REFUERZOS ORBITALES EN CAMINO',
  'ALARM 75% — SCORCH SILOS ARMED':
    'ALARMA 75% — SILOS CENIZA ARMADOS',
  'ALARM 100% — SCORCH PROTOCOL AUTHORIZED':
    'ALARMA 100% — PROTOCOLO CENIZA AUTORIZADO',
  'SCORCH MISSILE LAUNCHED — IMPACT IMMINENT':
    'MISIL CENIZA LANZADO — IMPACTO INMINENTE',
  'STRONGHOLD CONSUMED':
    'BASTIÓN DEVORADO',
  'ALL STRONGHOLDS CONSUMED — THE SILENCE BEGINS':
    'TODOS LOS BASTIONES DEVORADOS — COMIENZA EL SILENCIO',
  'DILATED PITS EVOLVED — ALL BIRTHING PITS +50% BATCH':
    'FOSOS DILATADOS — TODOS LOS FOSOS DE CRÍA +50% POR TANDA',
  'DEEP GUTS EVOLVED — ALL GUT POOLS +100% ABSORPTION':
    'POZAS PROFUNDAS — TODAS LAS POZAS ÁCIDAS +100% ABSORCIÓN',
  'RESONANT SPIRES EVOLVED — ALL CHOIR SPIRES HUSH r18 & BLOOM r10':
    'AGUJAS RESONANTES — TODAS LAS AGUJAS SORDINA r18 Y BROTE r10',

  // Onboarding hints pushed to feed
  'we need mouths to spill forth. press 1 and root a birthing pit on the bloom.':
    'necesitamos bocas para brotar. pulsa 1 y enraíza un foso de cría en el brote.',
  'the soil beneath us is thick with grain. press 2 to sink a gut pool and drink faster.':
    'la tierra bajo nosotros rebosa grano. pulsa 2 para hundir una poza ácida y beber más rápido.',
  'our children churn at the muster flag. press space to loose the wave, or r for auto-release.':
    'nuestras crías bullen en el punto de reunión. pulsa espacio para soltar la oleada, o r para envío automático.',
  'point our hunger. right-click a stronghold or turret to aim the tide. shift + right-click moves muster.':
    'señala nuestra hambre. clic derecho en un bastión o torreta para apuntar. shift + clic derecho mueve la reunión.',
  'their metal tower cries to the sky. press 3 to raise a choir spire near the uplink and drown its song.':
    'su torre de metal clama al cielo. pulsa 3 para alzar una aguja coral cerca de la antena y ahogar su señal.',
  'our dead have taught us how they strike. press a or click evolve in the adaptation panel.':
    'nuestros muertos nos enseñaron cómo golpean. pulsa a o haz clic en evolucionar en memoria mortal.',
  'a scorch silo wakes on the rim. break it before alarm reaches full, or they will burn the harvest.':
    'un silo ceniza despierta en el borde. destrúyelo antes de que la alarma llene, o quemarán la cosecha.',
};

const SOURCE_LABEL_ES: Record<string, string> = {
  kinetic: 'cinético',
  thermal: 'térmico',
  explosive: 'explosivo',
  energy: 'de energía',
  cold: 'del frío',
};

const ADAPTATION_LOWER_ES: Record<string, string> = {
  'chitin lattice': 'malla quitina',
  'ash-hide': 'piel ceniza',
  'scatter reflex': 'reflejo disperso',
  'mirror scales': 'escamas espejo',
  'rime blood': 'sangre escarcha',
};

const PLANET_LOWER_ES: Record<string, string> = {
  'cinder-zero': 'cinder-zero',
  'first hunt': 'primera caza',
  tutorial: 'cinder-zero',
  oriel: 'oriel',
  rimeholt: 'rimeholt',
  vitrine: 'vitrine',
};

const RE_ADAPT_READY = /^our dead remember (\w+)\.\s+([a-z\s-]+?) rank (\d+) is ready to evolve\.$/i;
const RE_VICTORY_LINE = /^(.+?) is remembered\.$/i;
const RE_TUTORIAL_STEP = /^tutorial step (\d+)(?:\s*\/\s*(\d+))?\s*(?:complete|done)[.!]*$/i;

export function translateFeedText(
  rawText: string,
  _category: string,
  lang?: Language
): string {
  const active = resolveLang(lang);
  if (active === 'en') return rawText;

  const normalized = normalizeFeedKey(rawText);
  const direct = FEED_EXACT_ES[normalized];
  if (direct !== undefined) {
    return direct;
  }

  // Dynamic adaptation ready notification
  const adaptMatch = RE_ADAPT_READY.exec(normalized);
  if (adaptMatch) {
    const srcKey = adaptMatch[1].toLowerCase();
    const adaptKey = adaptMatch[2].trim().toLowerCase();
    const rankNum = adaptMatch[3];
    const srcEs = SOURCE_LABEL_ES[srcKey] ?? srcKey;
    const adaptEs = ADAPTATION_LOWER_ES[adaptKey] ?? adaptKey;
    return `nuestros muertos recuerdan el daño ${srcEs}. ${adaptEs} rango ${rankNum} está listo para evolucionar.`;
  }

  // Dynamic victory line ("<planet> is remembered.")
  const victoryMatch = RE_VICTORY_LINE.exec(normalized);
  if (victoryMatch) {
    const rawPlanet = victoryMatch[1].trim().toLowerCase();
    const esPlanet = PLANET_LOWER_ES[rawPlanet] ?? rawPlanet;
    return `${esPlanet} es recordado.`;
  }

  // Dynamic tutorial step completion alert
  const tutMatch = RE_TUTORIAL_STEP.exec(normalized);
  if (tutMatch) {
    const step = tutMatch[1];
    const total = tutMatch[2];
    return total
      ? `PASO ${step}/${total} COMPLETADO`
      : `PASO ${step} COMPLETADO`;
  }

  return rawText;
}
