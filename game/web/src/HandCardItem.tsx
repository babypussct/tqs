import { Fragment, useId, useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react';
import { plainText, useDisplayText, useRawDisplayText } from './engine/displayText';
import { VI_ADDITIONS } from './engine/vietnamese';
import { objectValue } from './engine/gameplayInteraction';
import type { CardTipEntry, GameplayItem } from './store/gameplayState';
import { CATALOG_CARD_ART_NAMES, catalogCardArtUrl } from './catalogCardArt';

/** Keep portal tooltips within the viewport even for long translated cards. */
function cardTooltipStyle(rect: DOMRect | null): CSSProperties | undefined {
  if (!rect || typeof window === 'undefined') return undefined;
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const halfWidth = Math.min(148, Math.max(0, (viewportWidth - 16) / 2));
  const x = Math.max(8 + halfWidth, Math.min(viewportWidth - 8 - halfWidth, rect.left + rect.width / 2));
  const above = rect.top >= 112 || viewportHeight - rect.bottom < rect.top;
  const available = above ? rect.top - 16 : viewportHeight - rect.bottom - 16;
  return {
    position: 'fixed',
    left: x,
    top: above ? Math.max(8, rect.top - 8) : Math.min(viewportHeight - 8, rect.bottom + 8),
    transform: above ? 'translate(-50%, -100%)' : 'translateX(-50%)',
    maxHeight: Math.max(48, Math.min(220, available)),
    zIndex: 99999,
    pointerEvents: 'none',
  };
}

export interface CardMarkEntry {
  origName: string;
  name: string;
  value: string;
}

export type CardColorValue = 'red' | 'black' | 'nocolor' | 'unknown';
export type CardTypeValue = 'basic' | 'trick' | 'equip' | 'notype';

export interface CardData {
  name?: string;
  trueName?: string;
  known?: boolean;
  /** FreeKill package that owns the card definition (e.g. gamemode/mobile/hegemony). */
  extension?: string;
  /** Optional FilterSkill-selected picture name, equivalent to native pic_name. */
  picName?: string;
  suit?: number | string;
  number?: number;
  /** Upstream Card:getColorString() — used when suit is NoSuit (virtual colored cards). */
  color?: CardColorValue;
  /** Upstream Card:getTypeString() — authoritative when supplied by Lua. */
  type?: CardTypeValue;
  /** Upstream Card:getSubtypeString() — weapon/armor/defensive_ride/offensive_ride/treasure/delayed_trick. */
  subtype?: string;
  /** Dynamic or static Weapon:getAttackRange(owner) projected from Lua. */
  range?: number;
  /** Upstream Card.ui_name (e.g. "+1", "-1", "+2", "-3", "±1" on rides). */
  uiName?: string;
  /** Public FreeKill TablePile / expanded-pile annotations; never supplied for concealed cards. */
  footnote?: string;
  /** Virtual card face name (FilterSkill, VirtualEquip, or SetCardVirtName). */
  virtName?: string;
  /** Visible @ / @@ card marks projected from Lua (e.g. @@alliance-public "Hợp"). */
  marks?: CardMarkEntry[];
  /** Attached special card skills from Card.special_skills (e.g. "recast"). */
  specialSkills?: string[];
  /** Optional dynamic card name from Card:getDynamicName(). */
  dynamicName?: string;
  /** Optional dynamic card description from Card:getDynamicDescription(). */
  dynamicDesc?: string;
}

export interface CardSuitInfo {
  symbol: string;
  name: string;
  colorClass: 'suit-red' | 'suit-black' | 'suit-nosuit';
}

export interface CardCategoryInfo {
  typeKey: 'basic' | 'trick' | 'delayed' | 'equip' | 'unknown';
  label: string;
  fullLabel: string;
  className: string;
  badge?: string;
  subtype?: string;
  range?: number;
  uiName?: string;
}

/**
 * Upstream FreeKill suit mapping (Card.Spade=1, Club=2, Heart=3, Diamond=4, NoSuit=5).
 * Mirrors PokerCard.qml: when suit is NoSuit, falls back to virtual card color (red/black).
 */
export function getSuitInfo(
  suit: number | string | undefined,
  color?: CardColorValue,
): CardSuitInfo {
  if (typeof suit === 'string') {
    suit = ({
      spade: 1, club: 2, heart: 3, diamond: 4, nosuit: 5,
      '1': 1, '2': 2, '3': 3, '4': 4, '5': 5,
    } as Record<string, number>)[suit.trim().toLowerCase()];
  }
  if (suit === 1) return { symbol: '♠', name: 'Bích', colorClass: 'suit-black' };
  if (suit === 2) return { symbol: '♣', name: 'Chuồn', colorClass: 'suit-black' };
  if (suit === 3) return { symbol: '♥', name: 'Cơ', colorClass: 'suit-red' };
  if (suit === 4) return { symbol: '♦', name: 'Rô', colorClass: 'suit-red' };
  if (color === 'red') return { symbol: '◇', name: 'Bài đỏ', colorClass: 'suit-red' };
  if (color === 'black') return { symbol: '◇', name: 'Bài đen', colorClass: 'suit-black' };
  return { symbol: '◇', name: 'Không chất', colorClass: 'suit-nosuit' };
}

export function formatRank(number: number | undefined): string {
  if (typeof number !== 'number' || !Number.isInteger(number) || number < 0 || number > 13) return '';
  if (number === 1) return 'A';
  if (number === 11) return 'J';
  if (number === 12) return 'Q';
  if (number === 13) return 'K';
  if (number === 0) return 'X';
  return String(number);
}

/** One visible mark for every public suit/rank pair, including native choice dialogs. */
export function CardSuitMark({
  suit,
  number,
  color,
}: {
  suit?: number | string;
  number?: number;
  color?: CardColorValue;
}) {
  if (number === undefined) return null;
  const info = getSuitInfo(suit, color);
  const rank = formatRank(number);
  if (!rank) return null;
  return (
    <span
      className={`card-suit-inline card-suit-ink ${info.colorClass}`}
      aria-label={`${info.name} ${rank}`}
    >
      {info.symbol}{rank}
    </span>
  );
}

/** Static fallback tables mirrored 1:1 from runtime/packages/{freekill-core,hegemony} Lua specs.
 *  Used only when Lua did not supply `card.type` / `card.subtype` (e.g. offline fixtures or string lookups). */
const BASIC_CARDS = new Set([
  'slash', 'fire_slash', 'fire__slash', 'thunder_slash', 'thunder__slash',
  'jink', 'rob__jink', 'peach', 'analeptic',
  'ice__slash', 'stab__slash',
]);

const DELAYED_TRICKS = new Set([
  'indulgence', 'supply_shortage', 'lightning', 'yanxiao_trick',
]);

const NORMAL_TRICKS = new Set([
  'duel', 'dismantlement', 'snatch', 'ex_nihilo', 'nullification',
  'god_salvation', 'amazing_grace', 'savage_assault', 'archery_attack', 'threaten_emperor',
  'iron_chain', 'collateral', 'fire_attack',
  'befriend_attacking', 'known_both', 'await_exhausted', 'burning_camps', 'lure_tiger',
  'fight_together', 'alliance_feast', 'imperial_order', 'heg__nullification',
  'sa__drowning', 'drowning', 'reveal_intention', 'overbearing', 'part_ways',
  'tricky_heist', 'unworthy_continuation', 'command_world', 'restore_heartland',
  'strengthen_state', 'luanwu_chaos', 'crafty_escape', 'honey_trap',
]);

const STATIC_WEAPON_RANGES: Record<string, number> = {
  crossbow: 1,
  zhuge_crossbow: 1,
  ex_crossbow: 1,
  real__crossbow: 1,
  xbow: 1,
  qinggang_sword: 2,
  double_swords: 2,
  ice_sword: 2,
  guding_blade: 2,
  six_swords: 2,
  dragon_phoenix: 2,
  mobile__dragon_phoenix: 2,
  serpent_slayer_sword: 2,
  dragon_nunchaku: 2,
  bawang_blade: 2,
  yitian_sword: 2,
  seven_stars_sword: 2,
  xuanjian_sword: 2,
  poisonous_dagger: 2,
  water_sword: 2,
  quenched_blade: 2,
  blade: 3,
  sa__blade: 3,
  spear: 3,
  axe: 3,
  triblade: 3,
  yangsui_spear: 3,
  nemesis_slayer: 3,
  moon_spear: 3,
  red_spear: 3,
  thunder_blade: 3,
  halberd: 4,
  sa__halberd: 4,
  fan: 4,
  five_elements_fan: 4,
  kylin_bow: 5,
  scaly_wings: 0,
};

const WEAPONS = new Set(Object.keys(STATIC_WEAPON_RANGES));

const ARMORS = new Set([
  'eight_diagram', 'nioh_shield', 'silver_lion', 'vine', 'breastplate', 'sa__breastplate',
  'iron_armor', 'amiantus_robe', 'peace_spell', 'grand_ensign',
  'yan_blood_armor', 'zhenchaoyazi',
  'ex_eight_diagram', 'ex_nioh_shield', 'ex_silver_lion', 'ex_vine',
  'dark_armor', 'glittery_armor', 'js__peace_spell',
]);

const STATIC_RIDES: Record<string, { subtype: 'defensive_ride' | 'offensive_ride'; uiName: string }> = {
  // Check exact names before stripping package prefixes so mobile__liulongcanjia (-3) never collides with liulongcanjia (±1)
  mobile__liulongcanjia: { subtype: 'offensive_ride', uiName: '-3' },
  liulongcanjia: { subtype: 'defensive_ride', uiName: '±1' },
  m_liuyi__liulongcanjia: { subtype: 'defensive_ride', uiName: '±1' },
  white_kylin: { subtype: 'defensive_ride', uiName: '+2' },
  tianlu: { subtype: 'offensive_ride', uiName: '-3' },
  jueying: { subtype: 'defensive_ride', uiName: '+1' },
  dilu: { subtype: 'defensive_ride', uiName: '+1' },
  zhuahuangfeidian: { subtype: 'defensive_ride', uiName: '+1' },
  hualiu: { subtype: 'defensive_ride', uiName: '+1' },
  chitu: { subtype: 'offensive_ride', uiName: '-1' },
  dayuan: { subtype: 'offensive_ride', uiName: '-1' },
  zixing: { subtype: 'offensive_ride', uiName: '-1' },
  jingfan: { subtype: 'offensive_ride', uiName: '-1' },
};

const TREASURES = new Set([
  'wooden_ox', 'role__wooden_ox', 'jade_seal', 'luminous_pearl', 'mobile__luminous_pearl',
  'dunjia_book', 'nine_tripod_cauldrons', 'turban_shell_cup',
  'blood_seal', 'siming_brush', 'chushibiao',
  'celestial_calabash', 'talisman', 'taigong_tactics', 'brocade_box', 'bronze_sparrow',
]);

const STATIC_SPECIAL_SKILLS: Record<string, string[]> = {
  iron_chain: ['recast'],
  known_both: ['recast'],
  fight_together: ['recast'],
  part_ways: ['recast'],
};

function stripPackagePrefix(value: string): string {
  return value.replace(/^.*__/, '');
}

function lookupStaticRange(names: string[]): number | undefined {
  for (const name of names) {
    if (name in STATIC_WEAPON_RANGES) return STATIC_WEAPON_RANGES[name];
  }
  for (const name of names) {
    const base = stripPackagePrefix(name);
    if (base in STATIC_WEAPON_RANGES) return STATIC_WEAPON_RANGES[base];
  }
  return undefined;
}

function lookupStaticRide(names: string[]): { subtype: 'defensive_ride' | 'offensive_ride'; uiName: string } | undefined {
  for (const name of names) {
    if (name in STATIC_RIDES) return STATIC_RIDES[name];
  }
  for (const name of names) {
    const base = stripPackagePrefix(name);
    if (base in STATIC_RIDES) return STATIC_RIDES[base];
  }
  return undefined;
}

function categoryFromLuaType(
  type: CardData['type'],
  subtype: string | undefined,
  range: number | undefined,
  uiName: string | undefined,
  names: string[],
): CardCategoryInfo | null {
  if (subtype === 'delayed_trick') {
    return {
      typeKey: 'delayed',
      label: 'Trì Hoãn',
      fullLabel: 'Cẩm nang trì hoãn',
      className: 'type-delayed',
      badge: 'Trì Hoãn',
      subtype: 'delayed_trick',
    };
  }
  if (subtype === 'weapon') {
    const resolvedRange = typeof range === 'number' ? range : lookupStaticRange(names);
    return {
      typeKey: 'equip',
      label: 'Vũ Khí',
      fullLabel: 'Trang bị · Vũ khí',
      className: 'type-equip',
      badge: 'Vũ Khí',
      subtype: 'weapon',
      range: resolvedRange,
    };
  }
  if (subtype === 'armor') {
    return {
      typeKey: 'equip',
      label: 'Phòng Cụ',
      fullLabel: 'Trang bị · Phòng cụ',
      className: 'type-equip',
      badge: 'Phòng Cụ',
      subtype: 'armor',
    };
  }
  if (subtype === 'defensive_ride') {
    const resolvedUi = uiName || lookupStaticRide(names)?.uiName || '+1';
    return {
      typeKey: 'equip',
      label: 'Tọa Kỵ',
      fullLabel: `Trang bị · Tọa kỵ phòng thủ (${resolvedUi})`,
      className: 'type-equip',
      badge: resolvedUi,
      subtype: 'defensive_ride',
      uiName: resolvedUi,
    };
  }
  if (subtype === 'offensive_ride') {
    const resolvedUi = uiName || lookupStaticRide(names)?.uiName || '-1';
    return {
      typeKey: 'equip',
      label: 'Tọa Kỵ',
      fullLabel: `Trang bị · Tọa kỵ tấn công (${resolvedUi})`,
      className: 'type-equip',
      badge: resolvedUi,
      subtype: 'offensive_ride',
      uiName: resolvedUi,
    };
  }
  if (subtype === 'treasure') {
    return {
      typeKey: 'equip',
      label: 'Bảo Vật',
      fullLabel: 'Trang bị · Bảo vật',
      className: 'type-equip',
      badge: 'Bảo Vật',
      subtype: 'treasure',
    };
  }
  if (type === 'basic') {
    return {
      typeKey: 'basic',
      label: 'Cơ Bản',
      fullLabel: 'Lá cơ bản',
      className: 'type-basic',
      subtype: 'basic',
    };
  }
  if (type === 'trick') {
    return {
      typeKey: 'trick',
      label: 'Cẩm Nang',
      fullLabel: 'Lá cẩm nang',
      className: 'type-trick',
      badge: 'Cẩm Nang',
      subtype: subtype || 'trick',
    };
  }
  if (type === 'equip') {
    return {
      typeKey: 'equip',
      label: 'Trang Bị',
      fullLabel: 'Lá trang bị',
      className: 'type-equip',
      badge: 'Trang Bị',
      subtype: subtype || 'equip',
    };
  }
  return null;
}

/**
 * Resolve card category using Lua-projected `type`/`subtype`/`range`/`uiName` FIRST,
 * falling back to exact-name then stripped-name static tables derived from upstream Lua.
 */
export function getCardCategory(cardOrName: CardData | string | undefined): CardCategoryInfo {
  if (!cardOrName) {
    return { typeKey: 'unknown', label: '', fullLabel: '', className: 'type-unknown' };
  }
  const card: CardData = typeof cardOrName === 'string' ? { name: cardOrName } : cardOrName;
  const names = [card.name, card.trueName].filter((v): v is string => typeof v === 'string' && v.length > 0);

  const fromLua = categoryFromLuaType(card.type, card.subtype, card.range, card.uiName, names);
  if (fromLua) return fromLua;

  // Check exact names first so variant cards (e.g. mobile__liulongcanjia) keep their real subtype & modifier.
  for (const exact of names) {
    if (exact in STATIC_RIDES) {
      const ride = STATIC_RIDES[exact];
      return categoryFromLuaType('equip', ride.subtype, undefined, card.uiName ?? ride.uiName, names)!;
    }
    if (WEAPONS.has(exact)) {
      return categoryFromLuaType('equip', 'weapon', card.range ?? STATIC_WEAPON_RANGES[exact], undefined, names)!;
    }
    if (ARMORS.has(exact)) return categoryFromLuaType('equip', 'armor', undefined, undefined, names)!;
    if (TREASURES.has(exact)) return categoryFromLuaType('equip', 'treasure', undefined, undefined, names)!;
    if (DELAYED_TRICKS.has(exact)) return categoryFromLuaType('trick', 'delayed_trick', undefined, undefined, names)!;
    if (NORMAL_TRICKS.has(exact)) return categoryFromLuaType('trick', 'trick', undefined, undefined, names)!;
    if (BASIC_CARDS.has(exact)) return categoryFromLuaType('basic', 'basic', undefined, undefined, names)!;
  }

  for (const exact of names) {
    const base = stripPackagePrefix(exact);
    if (base in STATIC_RIDES) {
      const ride = STATIC_RIDES[base];
      return categoryFromLuaType('equip', ride.subtype, undefined, card.uiName ?? ride.uiName, names)!;
    }
    if (WEAPONS.has(base)) {
      return categoryFromLuaType('equip', 'weapon', card.range ?? STATIC_WEAPON_RANGES[base], undefined, names)!;
    }
    if (ARMORS.has(base)) return categoryFromLuaType('equip', 'armor', undefined, undefined, names)!;
    if (TREASURES.has(base)) return categoryFromLuaType('equip', 'treasure', undefined, undefined, names)!;
    if (DELAYED_TRICKS.has(base)) return categoryFromLuaType('trick', 'delayed_trick', undefined, undefined, names)!;
    if (NORMAL_TRICKS.has(base)) return categoryFromLuaType('trick', 'trick', undefined, undefined, names)!;
    if (BASIC_CARDS.has(base)) return categoryFromLuaType('basic', 'basic', undefined, undefined, names)!;
  }

  return { typeKey: 'unknown', label: '', fullLabel: '', className: 'type-unknown' };
}

/** Resolve the common FreeKill equip sound subtype used by UseCardEvent. */
export function getCardEquipAudioType(cardOrName: CardData | string | undefined): 'weapon' | 'armor' | 'horse' | null {
  if (!cardOrName) return null;
  const cat = getCardCategory(cardOrName);
  if (cat.subtype === 'weapon') return 'weapon';
  if (cat.subtype === 'defensive_ride' || cat.subtype === 'offensive_ride') return 'horse';
  if (cat.subtype === 'armor' || cat.subtype === 'treasure') return 'armor';
  return null;
}

/** Alias keys mapping legacy/fixture card identifiers to canonical FreeKill keys in VI_ADDITIONS. */
const CARD_KEY_ALIASES: Record<string, string> = {
  fire_slash: 'fire__slash',
  thunder_slash: 'thunder__slash',
  zhuge_crossbow: 'crossbow',
  threat: 'threaten_emperor',
  drowning: 'sa__drowning',
  breastplate: 'sa__breastplate',
};

/** Single-source Vietnamese baseline dictionary derived directly from VI_ADDITIONS. */
export const BASELINE_NAMES: Record<string, string> = new Proxy(VI_ADDITIONS, {
  get(target, prop: string | symbol) {
    if (typeof prop !== 'string') return Reflect.get(target, prop);
    if (prop in target) return target[prop];
    const alias = CARD_KEY_ALIASES[prop];
    return alias ? target[alias] : undefined;
  },
  has(target, prop: string | symbol) {
    if (typeof prop !== 'string') return Reflect.has(target, prop);
    if (prop in target) return true;
    const alias = CARD_KEY_ALIASES[prop];
    return alias ? alias in target : false;
  },
});

const UNKNOWN_CARD_NAME = 'Lá bài chưa xác định';
const UNKNOWN_CARD_DESCRIPTION = 'Chi tiết luật chưa được nạp.';

function cardKeys(card: CardData | undefined): string[] {
  return [...new Set([card?.name, card?.trueName].filter((value): value is string =>
    typeof value === 'string' && value.length > 0))];
}

function baseCardKey(value: string): string {
  return value.replace(/^.*__/, '');
}

/** A translation is usable only when it is not the unresolved wire key itself. */
function translatedValue(key: string, text: (value: string) => string): string | null {
  const value = text(key).trim();
  if (!value || value === key || value.startsWith(':')) return null;
  return value;
}

/** Fixtures and some upstream UI paths already provide a localized face name. */
function safeRawCardName(value: string): string | null {
  return /^[a-z0-9_-]+$/.test(value) ? null : value;
}

function lookupViEntry(key: string): string | null {
  const direct = VI_ADDITIONS[key];
  if (typeof direct === 'string' && direct.trim()) return direct.trim();
  const isDesc = key.startsWith(':');
  const bare = isDesc ? key.slice(1) : key;
  const alias = CARD_KEY_ALIASES[bare];
  if (alias) {
    const aliased = VI_ADDITIONS[isDesc ? `:${alias}` : alias];
    if (typeof aliased === 'string' && aliased.trim()) return aliased.trim();
  }
  return null;
}

/**
 * Preserve authentic upstream card display names (including distinct variant titles
 * such as "Vô Giải Khả Kích · Quốc") while trimming incidental whitespace.
 */
export function normalizeCardDisplayName(value: string): string {
  return value.trim();
}

/** Resolver for card title, plain description, and upstream rich description. */
export function resolveCardText(
  card: CardData | undefined,
  text: (key: string) => string,
  rawText?: (key: string) => string,
): { displayName: string; description: string; richDescription: string } {
  const names = cardKeys(card);
  if (!names.length) {
    return {
      displayName: UNKNOWN_CARD_NAME,
      description: UNKNOWN_CARD_DESCRIPTION,
      richDescription: UNKNOWN_CARD_DESCRIPTION,
    };
  }

  const dynamicName = card?.dynamicName
    ? (translatedValue(card.dynamicName, text) || safeRawCardName(card.dynamicName))
    : null;
  const translatedName = names.map((name) => translatedValue(name, text)).find(Boolean);
  // Check exact card key in VI_ADDITIONS before stripping prefix so heg__nullification / sa__blade keep exact identity.
  const exactBaselineName = names.map((name) => lookupViEntry(name)).find(Boolean);
  const strippedBaselineName = names.map(baseCardKey).map((name) => lookupViEntry(name)).find(Boolean);
  const providedName = names.map(safeRawCardName).find(Boolean);
  const displayName = normalizeCardDisplayName(
    dynamicName || translatedName || exactBaselineName || strippedBaselineName || providedName || UNKNOWN_CARD_NAME,
  );

  const rawResolver = rawText ?? text;
  const dynamicRaw = card?.dynamicDesc
    ? (translatedValue(card.dynamicDesc, rawResolver) || safeRawCardName(card.dynamicDesc))
    : null;
  const translatedRawDesc = names.map((name) => translatedValue(`:${name}`, rawResolver)).find(Boolean);
  const exactBaselineDesc = names.map((name) => lookupViEntry(`:${name}`)).find(Boolean);
  const strippedBaselineDesc = names.map(baseCardKey).map((name) => lookupViEntry(`:${name}`)).find(Boolean);

  const richDescription = dynamicRaw || translatedRawDesc || exactBaselineDesc || strippedBaselineDesc || UNKNOWN_CARD_DESCRIPTION;
  const description = plainText(richDescription).trim() || UNKNOWN_CARD_DESCRIPTION;

  return { displayName, description, richDescription };
}

const allianceMark = /^@@alliance(?:-(?:phase|turn|round|inhand|inarea|public))*$/;

/** Format a visible card mark entry (mirrors LtkLuaUtil.qml / CardItem.qml:96-144). */
export function formatCardMarkLabel(mark: CardMarkEntry, text: (key: string) => string): string {
  const key = mark.origName || mark.name;
  const translated = translatedValue(key, text)
    || lookupViEntry(key)
    || (mark.name && mark.name !== key ? (translatedValue(mark.name, text) || lookupViEntry(mark.name)) : null)
    || (allianceMark.test(key) ? (lookupViEntry('@@alliance*') || 'Hợp') : null)
    || (mark.name || key).replace(/^@+/, '');
  if (!mark.value) return translated;
  const translatedVal = translatedValue(mark.value, text) || mark.value;
  return `${translated} ${translatedVal}`.trim();
}

/** Format a card prohibit reason from Lua (mirrors CardItem.qml:146-162). */
export function formatProhibitReason(reason: string | undefined, text: (key: string) => string): string {
  if (!reason) return '';
  const direct = translatedValue(reason, text) || lookupViEntry(reason);
  if (direct) return direct;
  if (reason === 'prohibit') return lookupViEntry('prohibit') || 'Không thể dùng';
  return plainText(reason);
}

/** Safe React renderer for FreeKill QML rich text (<br/>, <b>, <i>, <small>, <font color>, <a href>).
 *  Never uses dangerouslySetInnerHTML; unknown tags are stripped and only whitelisted colors/keys pass. */
const SAFE_FONT_COLOR_RE = /^(?:#[0-9a-f]{3,6}|red|blue|green|gold|orange|purple|gray|grey|crimson|darkred|darkgreen|darkblue|goldenrod|teal|brown|black|white)$/i;
const SAFE_LINK_HREF_RE = /^[#:@A-Za-z0-9_&.-]+$/;

interface RichToken {
  kind: 'text' | 'br' | 'open' | 'close';
  tag?: string;
  attr?: string;
  text?: string;
}

function tokenizeRichText(source: string): RichToken[] {
  const tokens: RichToken[] = [];
  const tagRe = /<(\/)?([a-zA-Z]+)(?:\s+([^>]*?))?\s*(\/)?>/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(source)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({ kind: 'text', text: source.slice(lastIndex, match.index) });
    }
    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrs = match[3] ?? '';
    const isSelfClose = match[4] === '/';
    if (tag === 'br') {
      tokens.push({ kind: 'br' });
    } else if (isClose) {
      tokens.push({ kind: 'close', tag });
    } else if (!isSelfClose) {
      let attr: string | undefined;
      if (tag === 'font') {
        const colorMatch = attrs.match(/color\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const colorVal = (colorMatch?.[1] ?? colorMatch?.[2] ?? colorMatch?.[3] ?? '').trim();
        if (SAFE_FONT_COLOR_RE.test(colorVal)) attr = colorVal;
      } else if (tag === 'a') {
        const hrefMatch = attrs.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const hrefVal = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
        if (SAFE_LINK_HREF_RE.test(hrefVal)) attr = hrefVal;
      }
      tokens.push({ kind: 'open', tag, attr });
    }
    lastIndex = tagRe.lastIndex;
  }
  if (lastIndex < source.length) {
    tokens.push({ kind: 'text', text: source.slice(lastIndex) });
  }
  return tokens;
}

export function RichCardDescription({
  source,
  onLinkClick,
}: {
  source: string;
  onLinkClick?: (href: string) => void;
}) {
  const tokens = tokenizeRichText(source.slice(0, 20_000));
  let cursor = 0;
  let keyCounter = 0;

  const parseNodes = (stopTag?: string): ReactNode[] => {
    const nodes: ReactNode[] = [];
    while (cursor < tokens.length) {
      const token = tokens[cursor++];
      if (token.kind === 'close') {
        if (stopTag && token.tag === stopTag) break;
        continue;
      }
      if (token.kind === 'br') {
        nodes.push(<br key={`br-${keyCounter++}`} />);
        continue;
      }
      if (token.kind === 'text') {
        const cleaned = plainText(token.text ?? '');
        if (!cleaned) continue;
        // Preserve literal newlines as line breaks too
        const parts = cleaned.split('\n');
        parts.forEach((part, idx) => {
          if (idx > 0) nodes.push(<br key={`nl-${keyCounter++}`} />);
          if (part) nodes.push(<Fragment key={`t-${keyCounter++}`}>{part}</Fragment>);
        });
        continue;
      }
      if (token.kind === 'open' && token.tag) {
        const children = parseNodes(token.tag);
        const k = `n-${keyCounter++}`;
        if (token.tag === 'b' || token.tag === 'strong') {
          nodes.push(<strong key={k} className="sg-rich-bold">{children}</strong>);
        } else if (token.tag === 'i' || token.tag === 'em') {
          nodes.push(<em key={k}>{children}</em>);
        } else if (token.tag === 'small') {
          nodes.push(<small key={k} className="sg-rich-small">{children}</small>);
        } else if (token.tag === 'font') {
          nodes.push(
            <span key={k} style={token.attr ? { color: token.attr } : undefined}>
              {children}
            </span>,
          );
        } else if (token.tag === 'a' && token.attr && onLinkClick) {
          const href = token.attr;
          nodes.push(
            <button
              key={k}
              type="button"
              className="sg-rich-link"
              onClick={() => onLinkClick(href)}
            >
              {children}
            </button>,
          );
        } else {
          nodes.push(<Fragment key={k}>{children}</Fragment>);
        }
      }
    }
    return nodes;
  };

  return <>{parseNodes()}</>;
}

/** Compile structured upstream card metadata rows for CardDetailSheet. */
export function buildCardNativeDetails(
  card: CardData | undefined,
  category: CardCategoryInfo,
  text: (key: string) => string,
  extra: { label: string; value: string }[] = [],
  prohibitReason?: string,
): { label: string; value: string }[] {
  const rows: { label: string; value: string }[] = [];
  const push = (label: string, value: string) => {
    if (value && !rows.some((r) => r.label === label)) {
      rows.push({ label, value });
    }
  };

  if (category.fullLabel) {
    push('Phân loại', category.fullLabel);
  }
  if (category.subtype === 'weapon') {
    const isDynamic = card?.name === 'scaly_wings' || card?.trueName === 'scaly_wings';
    if (isDynamic) {
      push(
        'Phạm vi công kích',
        typeof card?.range === 'number' ? `X (hiện tại: ${card.range})` : 'X (bằng số máu đã mất)',
      );
    } else if (typeof category.range === 'number' && category.range > 0) {
      push('Phạm vi công kích', String(category.range));
    }
  }
  if (category.subtype === 'defensive_ride' || category.subtype === 'offensive_ride') {
    const mod = card?.uiName || category.uiName;
    if (mod) push('Khoảng cách tọa kỵ', mod);
  }
  if (card?.virtName && card.virtName !== card.name) {
    const virtDisplay = translatedValue(card.virtName, text) || lookupViEntry(card.virtName) || card.virtName;
    push('Dùng như', virtDisplay);
  }
  if (card?.marks?.length) {
    const labels = card.marks.map((mark) => {
      const label = formatCardMarkLabel(mark, text);
      if (allianceMark.test(mark.origName)) {
        const allianceRule = translatedValue(':alliance&', text) || lookupViEntry(':alliance&');
        return allianceRule ? `${label} — ${plainText(allianceRule)}` : label;
      }
      return label;
    });
    push('Dấu trên lá bài', labels.join('; '));
  }
  const specialSkills = card?.specialSkills?.length
    ? card.specialSkills
    : (card?.name ? STATIC_SPECIAL_SKILLS[card.name] : undefined)
      ?? (card?.trueName ? STATIC_SPECIAL_SKILLS[card.trueName] : undefined);
  if (specialSkills?.length) {
    const skillText = specialSkills.map((sk) => {
      const title = translatedValue(sk, text) || lookupViEntry(sk) || sk;
      const desc = translatedValue(`:${sk}`, text) || lookupViEntry(`:${sk}`);
      if (desc) return `${title}: ${plainText(desc)}`;
      if (sk === 'recast') return `${title}: Có thể bỏ lá này từ trên tay để rút 1 lá mới.`;
      return title;
    }).join('; ');
    push('Kỹ năng đặc biệt', skillText);
  }
  if (prohibitReason) {
    const formatted = formatProhibitReason(prohibitReason, text);
    if (formatted) push('Trạng thái hạn chế', formatted);
  }
  for (const item of extra) {
    push(item.label, item.value);
  }
  return rows;
}

/**
 * Exact FreeKill package/name -> asset paths.
 *
 * These entries intentionally use the card's real definition name.  A
 * generic name such as `slash` or `eight_diagram` is not allowed to borrow a
 * variant image from another package: the native client resolves the image by
 * package + name, and a missing asset must remain a fallback rather than
 * becoming a visually false card.
 */
export const NATIVE_CARD_ASSETS: Record<string, string> = {
  'mobile/ex_eight_diagram': '/packages/mobile/image/card/ex_eight_diagram.png',
  'mobile/ex_crossbow': '/packages/mobile/image/card/ex_crossbow.png',
  'mobile/ex_nioh_shield': '/packages/mobile/image/card/ex_nioh_shield.png',
  'mobile/ex_silver_lion': '/packages/mobile/image/card/ex_silver_lion.png',
  'mobile/ex_vine': '/packages/mobile/image/card/ex_vine.png',
  'mobile/xuanjian_sword': '/packages/mobile/image/card/xuanjian_sword.png',

  'gamemode/v33__ex_nihilo': '/packages/gamemode/image/card/v33__ex_nihilo.png',
  'gamemode/v11__dismantlement': '/packages/gamemode/image/card/v11__dismantlement.png',
  'gamemode/ice__slash': '/packages/gamemode/image/card/ice__slash.png',
  'gamemode/stab__slash': '/packages/gamemode/image/card/stab__slash.png',
  'gamemode/yitian_sword': '/packages/gamemode/image/card/yitian_sword.png',
  'gamemode/five_elements_fan': '/packages/gamemode/image/card/five_elements_fan.png',
  'gamemode/seven_stars_sword': '/packages/gamemode/image/card/seven_stars_sword.png',
  'gamemode/crafty_escape': '/packages/gamemode/image/card/crafty_escape.png',
  'gamemode/honey_trap': '/packages/gamemode/image/card/honey_trap.png',
  'gamemode/drowning': '/packages/gamemode/image/card/drowning.png',

  'tenyear/thunder_blade': '/packages/tenyear/image/card/thunder_blade.png',
  'tenyear/quenched_blade': '/packages/tenyear/image/card/quenched_blade.png',
  'tenyear/real__crossbow': '/packages/tenyear/image/card/real__crossbow.png',
  'tenyear/red_spear': '/packages/tenyear/image/card/red_spear.png',
  'tenyear/water_sword': '/packages/tenyear/image/card/water_sword.png',
  'tenyear/poisonous_dagger': '/packages/tenyear/image/card/poisonous_dagger.png',

  'standard_ex/role__wooden_ox': '/packages/standard_ex/image/card/role__wooden_ox.png',
  'overseas/moon_spear': '/packages/overseas/image/card/moon_spear.png',
  'overseas/celestial_calabash': '/packages/overseas/image/card/celestial_calabash.png',
  'overseas/talisman': '/packages/overseas/image/card/talisman.png',
  'sp/yanxiao_trick': '/packages/sp/image/card/delayedTrick/yanxiao_trick.png',
};

const NATIVE_CARD_ASSETS_BY_NAME = new Map<string, string>();
const AMBIGUOUS_NATIVE_CARD_NAMES = new Set<string>();
for (const [key, url] of Object.entries(NATIVE_CARD_ASSETS)) {
  const name = key.slice(key.indexOf('/') + 1);
  if (NATIVE_CARD_ASSETS_BY_NAME.has(name)) {
    AMBIGUOUS_NATIVE_CARD_NAMES.add(name);
    NATIVE_CARD_ASSETS_BY_NAME.delete(name);
  } else if (!AMBIGUOUS_NATIVE_CARD_NAMES.has(name)) {
    NATIVE_CARD_ASSETS_BY_NAME.set(name, url);
  }
}

function safeNativeAssetName(value: string | undefined): string | null {
  return value && /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}

/**
 * Return the same ordered candidates as FreeKill's SkinBank:
 * package-local art first, then the focused catalogue/global fallback.
 */
export function getNativeCardArtCandidates(cardOrName: CardData | string | undefined): string[] {
  const card: CardData = typeof cardOrName === 'string' ? { name: cardOrName } : (cardOrName ?? {});
  const names = [card.picName, card.name].map(safeNativeAssetName).filter((name): name is string => !!name);
  const candidates: string[] = [];
  const add = (url: string | undefined) => {
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  // Match the actual definition name first.  picName is only a rendering
  // hint and cannot override a package-local definition with the same name.
  const definitionName = safeNativeAssetName(card.name);
  if (card.extension && definitionName) {
    add(NATIVE_CARD_ASSETS[`${card.extension}/${definitionName}`]);
    add(`/packages/${card.extension}/image/card/${definitionName}.png`);
  }

  // The focused catalogue is the cross-package fallback used by the active
  // Quốc Chiến pool.  It is intentionally consulted after an exact package
  // asset so mobile/gamemode variants never silently use a generic face.
  if (definitionName && CATALOG_CARD_ART_NAMES.has(definitionName)) {
    add(catalogCardArtUrl(definitionName));
  }

  for (const name of names) {
    if (card.extension) {
      add(NATIVE_CARD_ASSETS[`${card.extension}/${name}`]);
    }
    const unique = NATIVE_CARD_ASSETS_BY_NAME.get(name);
    add(unique);
  }
  return candidates;
}

export function getNativeCardArtUrl(cardOrName: CardData | string | undefined): string | null {
  return getNativeCardArtCandidates(cardOrName)[0] ?? null;
}

/** Native Card Art Renderer or Authentic Parchment Fallback (Strict adherence to native assets) */
export function CardArt({
  card,
  alt = '',
  sheet = false,
  fallbackTitle,
}: {
  card?: CardData;
  alt?: string;
  sheet?: boolean;
  fallbackTitle?: string;
}) {
  const [candidateIndex, setCandidateIndex] = useState(0);
  const candidates = getNativeCardArtCandidates(card);
  const artUrl = candidates[candidateIndex] ?? null;
  useEffect(() => setCandidateIndex(0), [card?.extension, card?.picName, card?.name]);

  if (artUrl) {
    return (
      <img
        className={sheet ? 'sg-sheet-native-art' : 'sg-card-native-art'}
        src={artUrl}
        alt={alt}
        aria-hidden={alt ? undefined : true}
        onError={() => setCandidateIndex((index) => index + 1)}
      />
    );
  }

  const category = getCardCategory(card);
  const subTag = category.subtype === 'weapon' && typeof category.range === 'number'
    ? `${category.label} · ${category.range > 0 ? `Tầm ${category.range}` : 'Tầm X'}`
    : (category.subtype === 'defensive_ride' || category.subtype === 'offensive_ride') && category.uiName
      ? `${category.label} ${category.uiName}`
      : category.label;
  const title = fallbackTitle || alt;

  return (
    <div
      className={`${sheet ? 'sg-sheet-parchment-fallback' : 'sg-card-art-frame sg-card-parchment-fallback'} ${category.className}`.trim()}
      aria-hidden="true"
    >
      <span className="sg-card-parchment-border" />
      {subTag && <span className="sg-card-parchment-kind">{subTag}</span>}
      {title && <span className="sg-card-parchment-title">{title}</span>}
      {!title && <span className="sg-card-sigil-icon sigil-neutral">❖</span>}
    </div>
  );
}

/** Upstream CardItem.qml overlays shared by HandCardItem, IdleHandCard, and DialogCardItem. */
function CardFaceOverlays({
  card,
  text,
  prohibitReason,
  cardTip,
  showFootnote = true,
}: {
  card?: CardData;
  text: (key: string) => string;
  prohibitReason?: string;
  cardTip?: CardTipEntry[];
  showFootnote?: boolean;
}) {
  const virtualName = card?.virtName && card.virtName !== card.name
    ? (translatedValue(card.virtName, text) || lookupViEntry(card.virtName) || card.virtName)
    : '';
  const marks = card?.marks?.length ? card.marks : null;
  const prohibitLabel = prohibitReason ? formatProhibitReason(prohibitReason, text) : '';
  const tips = cardTip?.length ? cardTip : null;

  return (
    <>
      {virtualName && (
        <span className="sg-card-virt-banner" aria-hidden="true">
          {virtualName}
        </span>
      )}
      {prohibitLabel && (
        <span className="sg-card-prohibit-reason" aria-hidden="true">
          {prohibitLabel}
        </span>
      )}
      {tips && (
        <div className="sg-card-tips" aria-hidden="true">
          {tips.map((tip, idx) => (
            <span
              key={`${tip.type}-${idx}`}
              className={`sg-card-tip-pill sg-card-tip-${tip.type}`}
            >
              {translatedValue(tip.content, text) || plainText(tip.content)}
            </span>
          ))}
        </div>
      )}
      {marks && (
        <div className="sg-card-marks" aria-hidden="true">
          {marks.map((mark) => (
            <span key={mark.origName} className="sg-card-mark-pill">
              {formatCardMarkLabel(mark, text)}
            </span>
          ))}
        </div>
      )}
      {showFootnote && card?.footnote && (
        <span className="sg-card-area-badge" aria-hidden="true">
          {text(card.footnote)}
        </span>
      )}
    </>
  );
}

export interface DialogCardItemProps {
  card?: CardData;
  name?: string;
  suit?: number | string;
  number?: number;
  hidden?: boolean;
  selected?: boolean;
  disabled?: boolean;
  badge?: string;
  onClick?: () => void;
  className?: string;
  label?: string;
  footnote?: string;
  asDiv?: boolean;
}

/**
 * Authentic visual card button for dialogs and modal choices.
 * Preserves button roles, aria-labels, aria-pressed, and test selectors,
 * and allows inspecting any visible card via right-click or long-press.
 */
export function DialogCardItem({
  card,
  name = card?.name,
  suit = card?.suit,
  number = card?.number,
  hidden = card?.known === false,
  selected = false,
  disabled = false,
  badge,
  onClick,
  className = '',
  label,
  footnote = card?.footnote,
  asDiv = false,
}: DialogCardItemProps) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const [inspectOpen, setInspectOpen] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };
  useEffect(() => () => cancelLongPress(), []);

  if (hidden) {
    const hiddenLabel = 'Bài úp';
    const content = (
      <div className="sg-dialog-card-inner">
        <div className="sg-dialog-card-back" aria-hidden="true">
          <span className="sg-dialog-card-back-emblem">國</span>
        </div>
        <span className="sg-dialog-card-label">{hiddenLabel}</span>
      </div>
    );
    if (asDiv) {
      return (
        <div
          className={`gameplay-choice sg-dialog-card is-hidden ${selected ? 'selected' : ''} ${className}`.trim()}
          aria-label={hiddenLabel}
        >
          {content}
        </div>
      );
    }
    return (
      <button
        type="button"
        className={`gameplay-choice sg-dialog-card is-hidden ${selected ? 'selected' : ''} ${className}`.trim()}
        disabled={disabled}
        aria-pressed={selected}
        onClick={onClick}
        aria-label={hiddenLabel}
      >
        {content}
      </button>
    );
  }

  const effectiveCard: CardData = {
    ...(card ?? {}),
    name: card?.name ?? name,
    suit: typeof suit === 'number' ? suit : card?.suit,
    number: number ?? card?.number,
    footnote: footnote ?? card?.footnote,
  };
  const suitInfo = getSuitInfo(suit ?? effectiveCard.suit, effectiveCard.color);
  const rank = formatRank(effectiveCard.number);
  const category = getCardCategory(effectiveCard);
  const resolved = resolveCardText(effectiveCard, text, rawText);
  const displayName = label || resolved.displayName || 'Lá bài';
  const markSummary = effectiveCard.marks?.length
    ? effectiveCard.marks.map((m) => formatCardMarkLabel(m, text)).join(' · ')
    : '';
  const accessibleLabel = [
    displayName,
    rank ? `${suitInfo.name} ${rank}` : '',
    markSummary,
    footnote ? text(footnote) : '',
  ].filter(Boolean).join(' · ');

  const startLongPress = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    cancelLongPress();
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      longPressTriggeredRef.current = true;
      setInspectOpen(true);
    }, 550);
  };

  const handleContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    cancelLongPress();
    setInspectOpen(true);
  };

  const content = (
    <div className="sg-dialog-card-inner">
      <div className={`sg-card-top-left card-suit-ink ${suitInfo.colorClass}`} aria-hidden="true">
        <span className="sg-card-rank">{rank || ' '}</span>
        <span className={`sg-card-suit ${suitInfo.colorClass}`}>{suitInfo.symbol}</span>
      </div>
      {badge && (
        <span className="sg-dialog-card-custom-badge" aria-hidden="true">{badge}</span>
      )}
      <CardArt card={effectiveCard} alt={displayName} fallbackTitle={displayName} />
      <CardFaceOverlays card={effectiveCard} text={text} showFootnote={false} />
      <div className="sg-card-banner">
        <span className="sg-card-name">{displayName}</span>
      </div>
      {footnote && (
        <span className="sg-dialog-card-footnote" aria-hidden="true">{text(footnote)}</span>
      )}
    </div>
  );

  const sheetPortal = inspectOpen && typeof document !== 'undefined'
    ? createPortal(
      <CardDetailSheet
        isOpen
        onClose={() => setInspectOpen(false)}
        displayName={displayName}
        category={category}
        suitInfo={suitInfo}
        rank={rank}
        description={resolved.description}
        richDescription={resolved.richDescription}
        card={effectiveCard}
        details={buildCardNativeDetails(
          effectiveCard,
          category,
          text,
          footnote ? [{ label: 'Chú thích FreeKill', value: text(footnote) }] : [],
        )}
      />,
      document.body,
    )
    : null;

  if (asDiv) {
    return (
      <>
        <div
          className={`gameplay-choice sg-dialog-card ${category.className} ${selected ? 'selected' : ''} ${className}`.trim()}
          aria-label={accessibleLabel}
          title={`${accessibleLabel} (nhấp chuột phải hoặc nhấn giữ để xem chi tiết)`}
          onContextMenu={handleContextMenu}
          onPointerDown={startLongPress}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onPointerLeave={cancelLongPress}
        >
          {content}
        </div>
        {sheetPortal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        className={`gameplay-choice sg-dialog-card ${category.className} ${selected ? 'selected' : ''} ${className}`.trim()}
        disabled={disabled}
        aria-pressed={selected}
        onPointerDown={startLongPress}
        onPointerUp={cancelLongPress}
        onPointerCancel={cancelLongPress}
        onPointerLeave={cancelLongPress}
        onContextMenu={handleContextMenu}
        onClick={(event) => {
          if (longPressTriggeredRef.current) {
            event.preventDefault();
            longPressTriggeredRef.current = false;
            return;
          }
          onClick?.();
        }}
        aria-label={accessibleLabel}
        title={`${accessibleLabel} (nhấp chuột phải hoặc nhấn giữ để xem chi tiết)`}
      >
        {content}
      </button>
      {sheetPortal}
    </>
  );
}

export function CardSigil({ card }: { card?: CardData }): ReactNode {
  return <CardArt card={card} />;
}

/** Accessible Bottom Sheet / Modal for Card Inspection (mirrors upstream CardDetail.qml) */
export function CardDetailSheet({
  isOpen,
  onClose,
  displayName,
  category,
  suitInfo,
  rank,
  description,
  richDescription,
  card,
  details = [],
  prohibitReason,
}: {
  isOpen: boolean;
  onClose: () => void;
  displayName: string;
  category: CardCategoryInfo;
  suitInfo: CardSuitInfo;
  rank: string;
  description: string;
  richDescription?: string;
  card?: CardData;
  details?: { label: string; value: string }[];
  prohibitReason?: string;
}) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const [linkStack, setLinkStack] = useState<{ title: string; body: string }[]>([]);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) setLinkStack([]);
  }, [isOpen, card?.name, card?.suit, card?.number, displayName]);

  useEffect(() => {
    if (!isOpen) return;
    previousFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ) ?? []);
      if (!focusable.length) {
        e.preventDefault();
        dialogRef.current?.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => closeButtonRef.current?.focus(), 0);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const activeLink = linkStack.at(-1) ?? null;
  const effectiveRich = richDescription || description;
  const mergedDetails = details.length > 0
    ? details
    : buildCardNativeDetails(card, category, text, [], prohibitReason);

  const handleLinkClick = (href: string) => {
    const bare = href.replace(/^:/, '');
    const title = translatedValue(bare, text) || lookupViEntry(bare) || bare;
    const body = translatedValue(href, rawText)
      || lookupViEntry(href)
      || translatedValue(`:${bare}`, rawText)
      || lookupViEntry(`:${bare}`)
      || UNKNOWN_CARD_DESCRIPTION;
    setLinkStack((prev) => [...prev, { title, body }]);
  };

  const virtualName = card?.virtName && card.virtName !== card.name
    ? (translatedValue(card.virtName, text) || lookupViEntry(card.virtName) || card.virtName)
    : '';

  return (
    <div
      className="sg-card-modal-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        className="sg-card-detail-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="card-sheet-title"
        aria-describedby={mergedDetails.length ? 'card-sheet-description card-sheet-native-details' : 'card-sheet-description'}
        tabIndex={-1}
        ref={dialogRef}
      >
        <div className="sg-sheet-header">
          <div className="sg-sheet-badge-group">
            <span className={`sg-sheet-suit card-suit-ink ${suitInfo.colorClass}`}>
              {suitInfo.symbol}{rank ? ` ${rank}` : ''}
            </span>
            {(category.fullLabel || category.label) && (
              <span className={`sg-sheet-category ${category.className}`}>
                {category.fullLabel || category.label}
              </span>
            )}
          </div>
          <button
            type="button"
            className="sg-sheet-close-button"
            onClick={onClose}
            ref={closeButtonRef}
            aria-label="Đóng bảng chi tiết lá bài"
          >
            ✕
          </button>
        </div>

        <div className="sg-sheet-body">
          {activeLink ? (
            <div className="sg-sheet-linked-view">
              <button
                type="button"
                className="button secondary small-button sg-sheet-back-button"
                onClick={() => setLinkStack((prev) => prev.slice(0, -1))}
              >
                ← Quay lại {linkStack.length > 1 ? linkStack[linkStack.length - 2].title : displayName}
              </button>
              <h3 id="card-sheet-title" className="sg-sheet-title">
                {activeLink.title}
              </h3>
              <div id="card-sheet-description" className="sg-sheet-desc sg-rich-desc">
                <RichCardDescription source={activeLink.body} onLinkClick={handleLinkClick} />
              </div>
            </div>
          ) : (
            <>
              <div className="sg-sheet-art-preview sg-sheet-card-preview">
                <div className={`sg-sheet-mini-card ${category.className}`}>
                  <div className={`sg-card-top-left card-suit-ink ${suitInfo.colorClass}`} aria-hidden="true">
                    <span className="sg-card-rank">{rank || ' '}</span>
                    <span className={`sg-card-suit ${suitInfo.colorClass}`}>{suitInfo.symbol}</span>
                  </div>
                  <CardArt card={card} alt={displayName} sheet fallbackTitle={displayName} />
                  {virtualName && (
                    <span className="sg-card-virt-banner" aria-hidden="true">{virtualName}</span>
                  )}
                  {card?.marks && card.marks.length > 0 && (
                    <div className="sg-card-marks" aria-hidden="true">
                      {card.marks.map((mark) => (
                        <span key={mark.origName} className="sg-card-mark-pill">
                          {formatCardMarkLabel(mark, text)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
              <h3 id="card-sheet-title" className="sg-sheet-title">
                {displayName}
              </h3>
              <div id="card-sheet-description" className="sg-sheet-desc sg-rich-desc">
                <RichCardDescription source={effectiveRich} onLinkClick={handleLinkClick} />
              </div>
              {mergedDetails.length > 0 && (
                <dl className="sg-sheet-native-details" id="card-sheet-native-details">
                  {mergedDetails.map(({ label, value }) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </>
          )}
        </div>

        <div className="sg-sheet-footer">
          <button
            type="button"
            className="button primary sg-sheet-confirm-button"
            onClick={onClose}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}

/** Action bar card summary for mobile / selected state */
export function SelectedCardSummary({
  item,
  onInspect,
}: {
  item: GameplayItem;
  onInspect: () => void;
}) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const rawCard = objectValue(item.card) as CardData | null;
  const card: CardData | undefined = rawCard ? rawCard : undefined;
  const rank = formatRank(card?.number);
  const category = getCardCategory(card);
  const { displayName, description } = resolveCardText(card, text, rawText);
  const rangeTag = category.subtype === 'weapon' && typeof category.range === 'number'
    ? (category.range > 0 ? `Tầm ${category.range}` : 'Tầm X')
    : (category.subtype === 'defensive_ride' || category.subtype === 'offensive_ride') && category.uiName
      ? category.uiName
      : '';
  const marksTag = card?.marks?.length
    ? card.marks.map((m) => formatCardMarkLabel(m, text)).join(' · ')
    : '';

  return (
    <div className="sg-selected-card-summary" role="status">
      <div className="sg-summary-text">
        <strong>
          Đang chọn: 【{displayName}】
          {rank ? <> (<CardSuitMark suit={card?.suit} number={card?.number} color={card?.color} />)</> : null}
          {rangeTag ? <span className="sg-summary-meta"> · {rangeTag}</span> : null}
          {marksTag ? <span className="sg-summary-mark"> · {marksTag}</span> : null}
        </strong>
        <p className="sg-summary-desc">{description}</p>
      </div>
      <button
        type="button"
        className="button secondary small-button sg-inspect-action-btn"
        onClick={onInspect}
        aria-label={`Xem chi tiết ${displayName}`}
      >
        ? Chi tiết
      </button>
    </div>
  );
}

/**
 * HandCardItem faithful to upstream FreeKill PokerCard.qml + CardItem.qml:
 * Directly renders a `<button>` with `.gameplay-choice.sg-card-button`
 * preserving 100% of DOM, accessibility and event contracts.
 */
export function HandCardItem({
  item,
  busy,
  onClick,
  onLongPress,
  index = 0,
  totalCards = 1,
}: {
  item: GameplayItem;
  busy: boolean;
  onClick: () => void;
  /** Inspection gesture (long press or right click); must not change the Lua selection state. */
  onLongPress?: () => void;
  index?: number;
  totalCards?: number;
}) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const rawCard = objectValue(item.card) as CardData | null;
  const card: CardData | undefined = rawCard ? rawCard : undefined;

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const suitInfo = getSuitInfo(card?.suit, card?.color);
  const rank = formatRank(card?.number);
  const category = getCardCategory(card);
  const { displayName, description } = resolveCardText(card, text, rawText);

  const disabled = busy || !item.enabled;
  const prohibitReason = disabled ? (item.prohibitReason || item.disabledReason) : undefined;
  const reactId = useId().replace(/:/g, '');
  const metadataId = `card-meta-${reactId}`;
  const markLabels = card?.marks?.map((m) => formatCardMarkLabel(m, text)) ?? [];
  const cardMetadata = [
    suitInfo.name,
    rank,
    category.fullLabel || category.label,
    ...markLabels,
    prohibitReason ? formatProhibitReason(prohibitReason, text) : '',
  ].filter(Boolean).join(' · ');

  const overlapDesktop = index > 0 && totalCards > 7
    ? Math.min(36, 12 + (totalCards - 7) * 3)
    : 0;
  const overlapMobile = index > 0 && totalCards > 4
    ? Math.min(42, 14 + (totalCards - 4) * 4.5)
    : 0;
  const overlapLandscape = index > 0 && totalCards > 7
    ? Math.min(22, 10 + (totalCards - 7) * 2.5)
    : 0;
  const cardStyle = {
    zIndex: item.selected ? 200 : (hovered || focused) ? 100 : index + 1,
    '--card-overlap': `${overlapDesktop}px`,
    '--card-overlap-desktop': `${overlapDesktop}px`,
    '--card-overlap-mobile': `${overlapMobile}px`,
    '--card-overlap-landscape': `${overlapLandscape}px`,
  } as CSSProperties;

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  useEffect(() => () => cancelLongPress(), []);

  const startLongPress = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (!onLongPress || (event.pointerType === 'mouse' && event.button !== 0)) return;
    cancelLongPress();
    longPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      longPressTimerRef.current = null;
      longPressTriggeredRef.current = true;
      onLongPress();
    }, 550);
  };

  const finishLongPress = () => cancelLongPress();

  return (
    <button
      type="button"
      className={`gameplay-choice sg-card-button ${category.className} ${
        item.selected ? 'selected' : ''
      }`}
      style={cardStyle}
      data-card-id={typeof item.id === 'number' ? item.id : undefined}
      aria-pressed={item.selected}
      aria-label={displayName}
      aria-describedby={metadataId}
      disabled={disabled}
      onPointerDown={startLongPress}
      onPointerUp={finishLongPress}
      onPointerCancel={finishLongPress}
      onPointerLeave={finishLongPress}
      onContextMenu={(event) => {
        if (onLongPress) {
          event.preventDefault();
          cancelLongPress();
          onLongPress();
        } else if (longPressTriggeredRef.current) {
          event.preventDefault();
        }
      }}
      onClick={(event) => {
        if (longPressTriggeredRef.current) {
          event.preventDefault();
          longPressTriggeredRef.current = false;
          return;
        }
        onClick();
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
    >
      <span id={metadataId} className="sg-visually-hidden">
        {cardMetadata ? `${cardMetadata}. ` : ''}{description}
      </span>

      {/* Layer 1: Top-Left Suit & Rank (PokerCard.qml) */}
      <div className={`sg-card-top-left card-suit-ink ${suitInfo.colorClass}`} aria-hidden="true">
        <span className="sg-card-rank">{rank || ' '}</span>
        <span className={`sg-card-suit ${suitInfo.colorClass}`}>
          {suitInfo.symbol}
        </span>
      </div>

      {/* Layer 2: Central Native Card Illustration or Authentic Parchment Fallback */}
      <CardArt card={card} fallbackTitle={displayName} />

      {/* Layer 3: Upstream CardItem.qml Overlays (virtName, prohibitReason, tips, marks, areaText) */}
      <CardFaceOverlays
        card={card}
        text={text}
        prohibitReason={prohibitReason}
        cardTip={item.cardTip}
      />

      {/* Layer 4: Readable Vietnamese Card Name Banner */}
      <div className="sg-card-banner">
        <span className="sg-card-name">{displayName}</span>
      </div>
    </button>
  );
}

/** Authentic Center In-Play Card Resolution (Table Pile / Processing Area) */
export function ResolvingCardView({
  card,
  activity = 'processing',
}: {
  card: CardData & { name: string; suit: number; number: number };
  activity?: 'processing' | 'discard' | 'reveal';
}) {
  const [inspectOpen, setInspectOpen] = useState(false);
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const statusLabel = activity === 'discard' ? 'Vừa bỏ' : activity === 'reveal' ? 'Đang cho xem' : 'Đang xử lý';

  // Native PokerCard.qml uses its card back whenever CardModel.known is false.
  // Avoid even computing a translated title for a concealed table card.
  if (card.known === false) {
    return (
      <div className="native-resolving-card native-resolving-hidden" aria-label={`${statusLabel}: bài úp`}>
        <span className="native-resolving-hidden-label">Bài úp</span>
      </div>
    );
  }

  const suitInfo = getSuitInfo(card.suit, card.color);
  const rank = formatRank(card.number);
  const category = getCardCategory(card);
  const { displayName, description: cardDescription, richDescription } = resolveCardText(card, text, rawText);

  const virtualName = card.virtName && card.virtName !== card.name
    ? (translatedValue(card.virtName, text) || lookupViEntry(card.virtName) || card.virtName)
    : '';
  const footnote = card.footnote ? text(card.footnote) : '';
  const label = `${statusLabel}: ${displayName} · ${suitInfo.name} ${rank}${virtualName ? ` · Dùng như ${virtualName}` : ''}${footnote ? ` · ${footnote}` : ''}`;

  return (
    <>
      <button
        type="button"
        className="native-resolving-card"
        aria-label={`Xem chi tiết ${label}`}
        title={label}
        onClick={() => setInspectOpen(true)}
      >
        <div className="native-resolving-topline">
          <div className="card-head">
            <span className={`card-suit-ink ${suitInfo.colorClass}`}>
              <span className="native-resolving-rank">{rank}</span>
              <span className="native-resolving-suit">{suitInfo.symbol}</span>
            </span>
            <span className="card-cat-badge">{category.label || 'Bài'}</span>
          </div>
          <div className="card-foot">{displayName}</div>
        </div>
        <div className="card-thumb">
          <CardArt card={card} alt={displayName} fallbackTitle={displayName} />
        </div>
        {card.marks && card.marks.length > 0 && (
          <div className="sg-card-marks native-resolving-marks" aria-hidden="true">
            {card.marks.map((mark) => (
              <span key={mark.origName} className="sg-card-mark-pill">
                {formatCardMarkLabel(mark, text)}
              </span>
            ))}
          </div>
        )}
        {virtualName && <span className="native-resolving-virtual-name">{virtualName}</span>}
        {footnote && <div className="native-resolving-footnote">{footnote}</div>}
      </button>
      {inspectOpen && typeof document !== 'undefined' && createPortal(
        <CardDetailSheet
          isOpen
          onClose={() => setInspectOpen(false)}
          displayName={displayName}
          category={category}
          suitInfo={suitInfo}
          rank={rank}
          description={cardDescription}
          richDescription={richDescription}
          card={card}
          details={buildCardNativeDetails(card, category, text, [
            { label: 'Trạng thái', value: statusLabel },
            ...(footnote ? [{ label: 'Chú thích FreeKill', value: footnote }] : []),
          ])}
        />,
        document.body,
      )}
    </>
  );
}

/** Compact public card preview used for the latest card in the discard pile. */
export function PublicPileCardPreview({
  card,
  label = 'Lá bỏ gần nhất',
}: {
  card: CardData;
  label?: string;
}) {
  const [inspectOpen, setInspectOpen] = useState(false);
  const text = useDisplayText();
  const rawText = useRawDisplayText();

  if (card.known === false) {
    return (
      <div
        className="native-pile-card-preview native-pile-card-hidden"
        aria-label={`${label}: bài úp`}
        title={`${label}: bài úp`}
      />
    );
  }

  const suitInfo = getSuitInfo(card.suit, card.color);
  const rank = formatRank(card.number);
  const { displayName, description, richDescription } = resolveCardText(card, text, rawText);
  const category = getCardCategory(card);
  const footnote = card.footnote ? text(card.footnote) : '';
  const cardLabel = `${label}: ${displayName} · ${suitInfo.name} ${rank}`;

  return (
    <>
      <button
        type="button"
        className="native-pile-card-preview"
        aria-label={`Xem chi tiết ${cardLabel}`}
        title={cardLabel}
        onClick={() => setInspectOpen(true)}
      >
        <CardArt card={card} fallbackTitle={displayName} />
        <span className={`native-pile-card-rank card-suit-ink ${suitInfo.colorClass}`} aria-hidden="true">
          {suitInfo.symbol} {rank}
        </span>
        <span className="native-pile-card-name" aria-hidden="true">{displayName}</span>
      </button>
      {inspectOpen && typeof document !== 'undefined' && createPortal(
        <CardDetailSheet
          isOpen
          onClose={() => setInspectOpen(false)}
          displayName={displayName}
          category={category}
          suitInfo={suitInfo}
          rank={rank}
          description={description}
          richDescription={richDescription}
          card={card}
          details={buildCardNativeDetails(card, category, text, [
            { label: 'Vị trí', value: label },
            ...(footnote ? [{ label: 'Chú thích FreeKill', value: footnote }] : []),
          ])}
        />,
        document.body,
      )}
    </>
  );
}

/** Idle Hand Card for Bottom Dashboard (renders cards outside active turns with identical upstream layers) */
export function IdleHandCard({
  card,
  index = 0,
  totalCards = 1,
}: {
  card: CardData & { name: string; suit: number; number: number };
  index?: number;
  totalCards?: number;
}) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const suitInfo = getSuitInfo(card.suit, card.color);
  const rank = formatRank(card.number);
  const category = getCardCategory(card);
  const { displayName, description, richDescription } = resolveCardText(card, text, rawText);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const reactId = useId().replace(/:/g, '');
  const tooltipId = `card-tip-idle-${reactId}`;
  const metadataId = `card-meta-idle-${reactId}`;
  const markLabels = card.marks?.map((m) => formatCardMarkLabel(m, text)) ?? [];
  const cardMetadata = [suitInfo.name, rank, category.fullLabel || category.label, ...markLabels].filter(Boolean).join(' · ');
  const showTooltip = hovered || focused;
  const [inspectOpen, setInspectOpen] = useState(false);

  const overlapDesktop = index > 0 && totalCards > 7 ? Math.min(36, 12 + (totalCards - 7) * 3) : 0;
  const overlapMobile = index > 0 && totalCards > 4 ? Math.min(42, 14 + (totalCards - 4) * 4.5) : 0;
  const overlapLandscape = index > 0 && totalCards > 7 ? Math.min(22, 10 + (totalCards - 7) * 2.5) : 0;
  const cardStyle = {
    zIndex: showTooltip ? 100 : index + 1,
    '--card-overlap': `${overlapDesktop}px`,
    '--card-overlap-desktop': `${overlapDesktop}px`,
    '--card-overlap-mobile': `${overlapMobile}px`,
    '--card-overlap-landscape': `${overlapLandscape}px`,
    opacity: 0.96,
    cursor: 'pointer',
  } as CSSProperties;

  const updateRect = () => {
    if (cardRef.current) {
      setRect(cardRef.current.getBoundingClientRect());
    }
  };

  const inspect = () => setInspectOpen(true);
  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    inspect();
  };

  return (
    <>
      <div
        ref={cardRef}
        tabIndex={0}
        role="button"
        className={`gameplay-choice sg-card-button sg-card-idle ${category.className}`}
        style={cardStyle}
        aria-label={`${displayName} · ${suitInfo.name} ${rank}`}
        aria-describedby={showTooltip ? tooltipId : metadataId}
        title="Chạm hoặc nhấp chuột phải để xem chi tiết lá bài"
        onClick={inspect}
        onContextMenu={(event) => {
          event.preventDefault();
          inspect();
        }}
        onKeyDown={handleKeyDown}
        onMouseEnter={() => { updateRect(); setHovered(true); }}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => { updateRect(); setFocused(true); }}
        onBlur={() => setFocused(false)}
      >
        <span id={metadataId} className="sg-visually-hidden">
          {cardMetadata ? `${cardMetadata}. ` : ''}{description}
        </span>

        {/* Layer 1: Top-Left Suit & Rank */}
        <div className={`sg-card-top-left card-suit-ink ${suitInfo.colorClass}`} aria-hidden="true">
          <span className="sg-card-rank">{rank || ' '}</span>
          <span className={`sg-card-suit ${suitInfo.colorClass}`}>
            {suitInfo.symbol}
          </span>
        </div>

        {/* Layer 2: Central Illustration (Native Asset or Authentic Parchment Fallback) */}
        <CardArt card={card} fallbackTitle={displayName} />

        {/* Layer 3: Upstream CardItem.qml Overlays */}
        <CardFaceOverlays card={card} text={text} />

        {/* Layer 4: Card Name Banner */}
        <div className="sg-card-banner">
          <span className="sg-card-name">{displayName}</span>
        </div>

        {showTooltip && (
          typeof document !== 'undefined' ? createPortal(
            <div
              id={tooltipId}
              className="sg-card-popover-tooltip sg-card-popover-portal"
              role="tooltip"
              style={cardTooltipStyle(rect)}
            >
              <strong className="sg-tip-title">
                {displayName}
                {rank ? <> (<CardSuitMark suit={card.suit} number={card.number} color={card.color} />)</> : null}
              </strong>
              {(category.fullLabel || category.label) && (
                <span className="sg-tip-category">
                  [{category.fullLabel || category.label}
                  {category.subtype === 'weapon' && typeof category.range === 'number'
                    ? ` · ${category.range > 0 ? `Tầm ${category.range}` : 'Tầm X'}`
                    : ''}
                  {markLabels.length ? ` · ${markLabels.join(', ')}` : ''}]
                </span>
              )}
              <span className="sg-tip-desc">{description}</span>
            </div>,
            document.body,
          ) : (
            <span id={tooltipId} className="sg-card-popover-tooltip" role="tooltip">
              <strong className="sg-tip-title">{displayName}</strong>
              <span className="sg-tip-desc">{description}</span>
            </span>
          )
        )}
      </div>
      {inspectOpen && typeof document !== 'undefined' && createPortal(
        <CardDetailSheet
          isOpen
          onClose={() => setInspectOpen(false)}
          displayName={displayName}
          category={category}
          suitInfo={suitInfo}
          rank={rank}
          description={description}
          richDescription={richDescription}
          card={card}
          details={buildCardNativeDetails(card, category, text)}
        />,
        document.body,
      )}
    </>
  );
}
