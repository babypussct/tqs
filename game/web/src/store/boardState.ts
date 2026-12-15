/** Public Lua events plus a restricted snapshot of the local player's generals. */
import { validCardId } from '../engine/cardSelection';

export type BoardCardSubtype =
  | 'weapon'
  | 'armor'
  | 'defensive_ride'
  | 'offensive_ride'
  | 'treasure'
  | 'delayed_trick'
  | 'normal_trick'
  | 'basic'
  | 'unknown';

export interface BoardCardMark {
  origName: string;
  name: string;
  value: string;
}

export type BoardCardColor = 'black' | 'red' | 'nocolor' | 'unknown';
export type BoardCardType = 'basic' | 'trick' | 'equip' | 'notype';

export interface BoardEquipment {
  name: string;
  trueName?: string;
  suit: number;
  number: number;
  color?: BoardCardColor;
  /** False is a face-down card; its real metadata never crosses the bridge. */
  known?: boolean;
  /** FreeKill CardModel's table-only presentation fields. */
  footnote?: string;
  virtName?: string;
  /** Public native type and subtype; never contains a private card id. */
  type?: BoardCardType;
  subtype?: BoardCardSubtype;
  /** Native weapon range, when this public card is a weapon. */
  range?: number;
  /** Upstream Card.ui_name / ride modifier (+1, -1, +2, -3, ±1). */
  uiName?: string;
  /** Package/art hints copied from the public native card model. */
  extension?: string;
  picName?: string;
  /** Visible @-prefixed card marks (e.g. @@alliance-public). */
  marks?: BoardCardMark[];
  /** Card special skills (e.g. recast). */
  specialSkills?: string[];
  /** Dynamic name/description evaluated by Lua when present. */
  dynamicName?: string;
  dynamicDesc?: string;
}
/** Public server/Lua updates only; never store raw MoveCards or hidden cards. */
type MomentInput =
  | { kind: 'log'; text: string }
  | { kind: 'hp'; playerId: number; before: number; after: number }
  | { kind: 'chain'; playerId: number; chained: boolean };
export type BoardMoment = MomentInput & { id: number };
export type BoardMark = string | number | boolean | string[];
export interface BoardPlayerPile { name: string; cards: BoardEquipment[]; count: number }
export interface BoardPlayer {
  hp: number | null;
  maxHp: number | null;
  shield: number | null;
  handcardNum: number | null;
  died: boolean;
  surrendered: boolean;
  drank: number | null;
  phase: string | number | null;
  general: string | null;
  deputyGeneral: string | null;
  generalExtension: string | null;
  deputyGeneralExtension: string | null;
  kingdom: string | null;
  visibleKingdom: string | null;
  roleShown: boolean;
  selfGeneral: string | null;
  selfDeputyGeneral: string | null;
  selfGeneralExtension: string | null;
  selfDeputyGeneralExtension: string | null;
  chained: boolean | null;
  faceup: boolean | null;
  equipment: BoardEquipment[];
  delayedTricks: BoardEquipment[];
  marks: Record<string, BoardMark>;
  specialPiles: BoardPlayerPile[];
  yingshisCards?: BoardEquipment[] | null;
  maxCards?: number | null;
  sealedSlots?: string[];
}

export interface BoardFocusState {
  playerIds: number[];
  command: string;
  timeoutMs: number;
  receivedAt: number;
}

/** A native MoveFocus indicator ends when its advertised deadline expires. */
export function isBoardFocusActive(focus: BoardFocusState | null | undefined, playerId: number, now: number): boolean {
  return !!focus && focus.playerIds.includes(playerId) &&
    focus.timeoutMs > 0 && now >= focus.receivedAt && now - focus.receivedAt < focus.timeoutMs;
}

export interface BoardState {
  seats: number[];
  player: Record<number, BoardPlayer>;
  banners: Record<string, string | number | boolean>;
  logs: string[];
  recentActions: { id: number; text: string }[];
  notice?: { text: string };
  moments: BoardMoment[];
  drawPileCount: number | null;
  discardPileCount: number | null;
  topDiscardCard: BoardEquipment | null;
  processingCards: BoardEquipment[];
  /** Short-lived ShowVirtualCard display, separate from the real processing pile. */
  virtualCards: BoardEquipment[];
  virtualSequence: number;
  /** Recent distinct reveals so synchronous Lua events cannot be batched away by React. */
  virtualReveals: { sequence: number; cards: BoardEquipment[] }[];
  /** Visible native DiscardPile arrivals retained temporarily by TablePile.qml. */
  discardSequence: number;
  discardReveals: { sequence: number; cards: BoardEquipment[] }[];
  selfHandCards: (BoardEquipment & { id: number })[];
  focusState: BoardFocusState | null;
}

/**
 * A complete Quốc Chiến round can produce considerably more than one
 * hundred public GameLog notifications.  Keep a generous safety bound for
 * an untrusted server while retaining enough history for a full match.
 */
export const MAX_BOARD_LOGS = 2000;

/** Absolute seat labels from ArrangeSeats; visual rotation is separate. */
export function serverSeatNumbers(seats: number[], knownIds: number[] = []): Map<number, number> {
  const known = new Set(knownIds);
  const filterKnown = known.size > 0;
  const result = new Map<number, number>();
  for (const id of seats) {
    if (!validId(id) || (filterKnown && !known.has(id)) || result.has(id)) continue;
    result.set(id, result.size + 1);
  }
  return result;
}

export function emptyBoard(): BoardState {
  return {
    seats: [],
    player: {},
    banners: {},
    logs: [],
    recentActions: [],
    moments: [],
    drawPileCount: null,
    discardPileCount: null,
    topDiscardCard: null,
    processingCards: [],
    virtualCards: [],
    virtualSequence: 0,
    virtualReveals: [],
    discardSequence: 0,
    discardReveals: [],
    selfHandCards: [],
    focusState: null,
  };
}

function recordMoment(board: BoardState, moment: MomentInput): BoardMoment[] {
  const id = (board.moments.at(-1)?.id ?? 0) + 1;
  return [...board.moments, { ...moment, id } as BoardMoment].slice(-12);
}

function newPlayer(): BoardPlayer {
  return {
    hp: null, maxHp: null, shield: null, handcardNum: null,
    died: false, surrendered: false, drank: null, phase: null,
    general: null, deputyGeneral: null, generalExtension: null, deputyGeneralExtension: null,
    kingdom: null, visibleKingdom: null, roleShown: false, selfGeneral: null, selfDeputyGeneral: null,
    selfGeneralExtension: null, selfDeputyGeneralExtension: null,
    chained: null, faceup: null, equipment: [], delayedTricks: [], marks: {}, specialPiles: [],
  };
}

function validId(id: unknown): id is number {
  return typeof id === 'number' && Number.isSafeInteger(id);
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function publicGeneral(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 120 &&
    value !== '' && value !== 'anjiang' && value !== 'hidden' ? value : null;
}

function publicMark(value: unknown): string | number | boolean | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean') return value;
  return typeof value === 'string' && value.length <= 160 ? value : null;
}

const LIST_MARKS = new Set(['@hs__luanji-turn', '@hs__tieqi-turn', '@hs__duanchang',
  '@jianan_skills', '@ld__xuanhuo_skills-turn', '@ol_heg__chenglue-turn', '@ty_heg__zhente-turn', '@re__qianxi-turn',
  '@xiongnve-turn', '@nos_heg__xiongnve_kingdom-phase', '@&ld__xing', '@&massacre', '@$ld__yigui-turn', '@$os__shenyi']);
export const RESTRICTED_GENERAL_MARKS = new Set(['@[private]&ld__hun', '@[private]&m_heg__jiancai']);
const SUIT_MARK_VALUES = new Set(['log_spade', 'log_club', 'log_heart', 'log_diamond']);
function playerMark(name: string, value: unknown): BoardMark | null {
  if (!Array.isArray(value)) return publicMark(value);
  if (!LIST_MARKS.has(name) || value.length > (name === '@$os__shenyi' ? 128 : 32) || !value.every((item) =>
    typeof item === 'string' && /^[A-Za-z0-9_]+$/.test(item) && item.length <= 120 &&
    (!['@hs__luanji-turn', '@ol_heg__chenglue-turn'].includes(name) || SUIT_MARK_VALUES.has(item)))) return null;
  return value.length ? [...value] : 0;
}

const BOARD_CARD_SUBTYPES = new Set<BoardCardSubtype>([
  'weapon', 'armor', 'defensive_ride', 'offensive_ride', 'treasure',
  'delayed_trick', 'normal_trick', 'basic', 'unknown',
]);
const BOARD_CARD_COLORS = new Set<BoardCardColor>(['black', 'red', 'nocolor', 'unknown']);
const BOARD_CARD_TYPES = new Set<BoardCardType>(['basic', 'trick', 'equip', 'notype']);

// A FreeKill log template can expand into a long localized annotation. This
// limit is a transport safeguard, not a clipping threshold for card details.
const MAX_NATIVE_TABLE_TEXT = 65536;

function publicCard(value: unknown): BoardEquipment | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const card = value as Record<string, unknown>;
  if (card.known === false) {
    // Do not accept any forged name/art/notes on a face-down card.
    return { name: '', suit: 0, number: 0, known: false };
  }
  if (typeof card.name !== 'string' || card.name.length > 120 ||
      !Number.isInteger(card.suit) || (card.suit as number) < 0 || (card.suit as number) > 5 ||
      !Number.isInteger(card.number) || (card.number as number) < 0 || (card.number as number) > 13) return null;
  const result: BoardEquipment = {
    name: card.name,
    suit: card.suit as number,
    number: card.number as number,
  };
  if (typeof card.trueName === 'string' && card.trueName.length <= 120 && !/[\u0000-\u001F\u007F]/.test(card.trueName))
    result.trueName = card.trueName;
  if (typeof card.color === 'string' && BOARD_CARD_COLORS.has(card.color as BoardCardColor))
    result.color = card.color as BoardCardColor;
  if (card.known === true) result.known = true;
  if (typeof card.footnote === 'string' && card.footnote.length <= MAX_NATIVE_TABLE_TEXT) result.footnote = card.footnote;
  if (typeof card.virtName === 'string' && card.virtName.length <= MAX_NATIVE_TABLE_TEXT) result.virtName = card.virtName;
  if (typeof card.type === 'string' && BOARD_CARD_TYPES.has(card.type as BoardCardType))
    result.type = card.type as BoardCardType;
  if (typeof card.subtype === 'string' && BOARD_CARD_SUBTYPES.has(card.subtype as BoardCardSubtype))
    result.subtype = card.subtype as BoardCardSubtype;
  if (typeof card.range === 'number' && Number.isInteger(card.range) && card.range >= 0 && card.range <= 99)
    result.range = card.range;
  if (typeof card.uiName === 'string' && card.uiName.length > 0 && card.uiName.length <= 40 && !/[\u0000-\u001F\u007F]/.test(card.uiName))
    result.uiName = card.uiName;
  if (typeof card.extension === 'string' && card.extension.length <= 120 && /^[A-Za-z0-9_-]+$/.test(card.extension))
    result.extension = card.extension;
  if (typeof card.picName === 'string' && card.picName.length <= 120 && /^[A-Za-z0-9_-]+$/.test(card.picName))
    result.picName = card.picName;
  if (Array.isArray(card.specialSkills)) {
    const skills = card.specialSkills.slice(0, 8).filter((s): s is string =>
      typeof s === 'string' && s.length > 0 && s.length <= 80 && !/[\u0000-\u001F\u007F]/.test(s));
    if (skills.length > 0) result.specialSkills = skills;
  }
  if (Array.isArray(card.marks)) {
    const marks: BoardCardMark[] = [];
    for (const raw of card.marks.slice(0, 12)) {
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
      const m = raw as Record<string, unknown>;
      const origName = typeof m.origName === 'string' && m.origName.length <= 120 && !/[\u0000-\u001F\u007F]/.test(m.origName) ? m.origName : '';
      const name = typeof m.name === 'string' && m.name.length <= 120 && !/[\u0000-\u001F\u007F]/.test(m.name) ? m.name : origName;
      const val = typeof m.value === 'string' && m.value.length <= 120 && !/[\u0000-\u001F\u007F]/.test(m.value) ? m.value : '';
      if (origName) marks.push({ origName, name, value: val });
    }
    if (marks.length > 0) result.marks = marks;
  }
  if (typeof card.dynamicName === 'string' && card.dynamicName.length > 0 && card.dynamicName.length <= 160 && !/[\u0000-\u001F\u007F]/.test(card.dynamicName))
    result.dynamicName = card.dynamicName;
  if (typeof card.dynamicDesc === 'string' && card.dynamicDesc.length > 0 && card.dynamicDesc.length <= 8000 && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(card.dynamicDesc))
    result.dynamicDesc = card.dynamicDesc;
  return result;
}

function optionalExtension(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= 120 &&
    /^[A-Za-z0-9_-]+$/.test(value) ? value : null;
}

/** Ignore unknown fields: server state can contain private Lua properties. */
export function updateBoard(board: BoardState, command: string, data: unknown, knownIds: number[], ownId: number | null = null,
  hiddenKingdomMode = false): BoardState {
  if (command === 'YingshisViews') {
    // An authoritative replacement, including an empty revocation snapshot.
    const player: BoardState["player"] = Object.fromEntries(Object.entries(board.player).map(([id, value]) =>
      [id, { ...value, yingshisCards: null }]));
    const views = new Map<number, BoardEquipment[]>();
    let valid = Array.isArray(data);
    if (Array.isArray(data)) for (const view of data) {
      if (!view || typeof view !== 'object' || Array.isArray(view) ||
          Object.keys(view).length !== 3 || view.visible !== true ||
          !knownIds.includes(view.player) || views.has(view.player) || !Array.isArray(view.cards)) {
        valid = false; break;
      }
      const cards: BoardEquipment[] = [];
      for (const face of view.cards) {
        const card = publicCard(face);
        if (!card || !card.name || !face || Object.keys(face).length !== 3 ||
            !Object.hasOwn(face, 'name') || !Object.hasOwn(face, 'suit') || !Object.hasOwn(face, 'number')) {
          valid = false; break;
        }
        cards.push(card);
      }
      if (!valid) break;
      views.set(view.player, cards);
    }
    if (valid) for (const [id, cards] of views) {
      player[id] = { ...(player[id] ?? newPlayer()), yingshisCards: cards };
    }
    return { ...board, player };
  }
  if (command === 'MoveFocus') {
    if (!Array.isArray(data) || data.length < 2) return board;
    const rawIds = Array.isArray(data[0]) ? data[0] : [data[0]];
    const playerIds = rawIds.filter(validId);
    if (!playerIds.length) return { ...board, focusState: null };
    const commandName = typeof data[1] === 'string' ? data[1].slice(0, 100) : '';
    const timeoutMs = typeof data[2] === 'number' && Number.isFinite(data[2]) && data[2] > 0
      ? Math.min(120_000, Math.trunc(data[2])) : 15_000;
    return {
      ...board,
      focusState: {
        playerIds,
        command: commandName,
        timeoutMs,
        receivedAt: Date.now(),
      },
    };
  }
  if (command === 'TableCardsFlash') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return board;
    const payload = data as Record<string, unknown>;
    if (!Array.isArray(payload.cards) || payload.cards.length === 0 || payload.cards.length > 200) return board;
    const cards = payload.cards.map(publicCard);
    if (cards.some((card) => !card)) return board;
    const sequence = board.discardSequence + 1;
    return { ...board, discardSequence: sequence,
      discardReveals: [...board.discardReveals, { sequence, cards: cards as BoardEquipment[] }].slice(-16) };
  }
  if (command === 'ShowVirtualCard') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return board;
    const payload = data as Record<string, unknown>;
    if (!Array.isArray(payload.cards) || payload.cards.length > 200) return board;
    const cards = payload.cards.map(publicCard);
    if (cards.some((card) => !card)) return board;
    const footnote = typeof payload.footnote === 'string' && payload.footnote.length <= MAX_NATIVE_TABLE_TEXT
      ? payload.footnote : undefined;
    const revealed = cards.map((card) => ({ ...card!, footnote }));
    const sequence = board.virtualSequence + 1;
    return { ...board, virtualCards: revealed, virtualSequence: sequence,
      virtualReveals: [...board.virtualReveals, { sequence, cards: revealed }].slice(-16) };
  }
  if (command === 'ArrangeSeats') {
    if (!Array.isArray(data) || data.length < 1 || data.length > 20 ||
        !data.every(validId) || new Set(data).size !== data.length) return board;
    return { ...board, seats: [...data] };
  }
  if (command === 'GameLog') {
    if (typeof data !== 'string' || !data || data.length > 10000) return board;
    return { ...board, logs: [...board.logs, data].slice(-MAX_BOARD_LOGS),
      moments: recordMoment(board, { kind: 'log', text: data }) };
  }
  if (command === 'TableAction') {
    if (!Array.isArray(data) || data.length !== 2 || !knownIds.includes(data[0]) ||
        typeof data[1] !== 'string' || !data[1] || data[1].length > 2000) return board;
    const id = (board.recentActions.at(-1)?.id ?? 0) + 1;
    return { ...board, recentActions: [...board.recentActions.slice(-1), { id, text: data[1] }] };
  }
  if (command === 'ShowToast' && typeof data === 'string' && data.length > 0 && data.length <= 1024) {
    return { ...board, notice: { text: data } };
  }
  if (command === 'PilesUpdate') {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return board;
    const p = data as Record<string, unknown>;
    const draw = typeof p.draw === 'number' && Number.isInteger(p.draw) && p.draw >= 0 ? p.draw : board.drawPileCount;
    const discard = typeof p.discard === 'number' && Number.isInteger(p.discard) && p.discard >= 0 ? p.discard : board.discardPileCount;
    // The bridge always includes topDiscard, including an explicit null when
    // the discard pile has just been consumed. Do not fall back to the
    // previous card in that case: keeping it makes the table show a stale
    // discard after a draw, take or reshuffle.
    const hasTopDiscard = Object.prototype.hasOwnProperty.call(p, 'topDiscard');
    const topDiscard = hasTopDiscard
      ? publicCard(p.topDiscard)
      : (discard === 0 ? null : board.topDiscardCard);
    const processing = Array.isArray(p.processing) && p.processing.length <= 200
      ? p.processing.map((c) => publicCard(c)!).filter(Boolean)
      : board.processingCards;
    return {
      ...board,
      drawPileCount: draw,
      discardPileCount: discard,
      topDiscardCard: topDiscard,
      processingCards: processing,
    };
  }
  if (!Array.isArray(data)) return board;
  if (command === 'SelfHand') {
    const cards = data.map((item) => {
      if (!item || typeof item !== 'object') return null;
      const card = publicCard(item);
      const id = (item as any).id;
      return card && validCardId(id)
        ? { ...card, id }
        : null;
    }).filter(Boolean) as (BoardEquipment & { id: number })[];
    return { ...board, selfHandCards: cards };
  }
  if (command === 'SelfGenerals') {
    const [id, main, deputy, mainExtension, deputyExtension] = data;
    // SelfGenerals is a private projection emitted during reconnect/changeSelf.
    // It can legitimately arrive before AddPlayer/ArrangeSeats rebuilds the
    // public roster; ownId is the stronger privacy boundary here.
    if (!validId(id) || id !== ownId ||
        typeof main !== 'string' || typeof deputy !== 'string' || main.length > 120 || deputy.length > 120) return board;
    return { ...board, player: { ...board.player, [id]: { ...(board.player[id] ?? newPlayer()),
      selfGeneral: publicGeneral(main), selfDeputyGeneral: publicGeneral(deputy),
      selfGeneralExtension: optionalExtension(mainExtension),
      selfDeputyGeneralExtension: optionalExtension(deputyExtension), } } };
  }
  if (command === 'GeneralArtUpdate') {
    const [id, slot, name, extension] = data;
    if (!validId(id) || !knownIds.includes(id) ||
        (slot !== 'general' && slot !== 'deputyGeneral') ||
        typeof name !== 'string' || name.length > 120 || !publicGeneral(name)) return board;
    const prior = board.player[id] ?? newPlayer();
    const artExtension = optionalExtension(extension);
    if (slot === 'general') {
      if (prior.general !== name && !(id === ownId && prior.selfGeneral === name)) return board;
      return { ...board, player: { ...board.player, [id]: {
        ...prior, generalExtension: prior.general === name ? artExtension : prior.generalExtension,
        selfGeneralExtension: id === ownId && prior.selfGeneral === name ? artExtension : prior.selfGeneralExtension,
      } } };
    }
    if (prior.deputyGeneral !== name && !(id === ownId && prior.selfDeputyGeneral === name)) return board;
    return { ...board, player: { ...board.player, [id]: {
      ...prior, deputyGeneralExtension: prior.deputyGeneral === name ? artExtension : prior.deputyGeneralExtension,
      selfDeputyGeneralExtension: id === ownId && prior.selfDeputyGeneral === name ? artExtension : prior.selfDeputyGeneralExtension,
    } } };
  }
  if (command === 'VisibleKingdom') {
    const [id, name] = data;
    if (!validId(id) || !knownIds.includes(id) || typeof name !== 'string' || name.length > 120) return board;
    const prior = board.player[id] ?? newPlayer();
    if (id !== ownId && !prior.roleShown && name !== '') return board;
    return { ...board, player: { ...board.player, [id]: { ...prior, visibleKingdom: name || null } } };
  }
  if (command === 'PlayerPilesUpdate') {
    const [id, piles] = data;
    if (!validId(id) || (!knownIds.includes(id) && id !== ownId) || !Array.isArray(piles)) return board;
    const specialPiles: BoardPlayerPile[] = [];
    for (const pile of piles) {
      if (!Array.isArray(pile) || typeof pile[0] !== 'string' || pile[0].startsWith('#') ||
          !pile[0] || pile[0].length > 120 || !Array.isArray(pile[1])) continue;
      const cards = pile[1].map(publicCard).filter((card: BoardEquipment | null): card is BoardEquipment =>
        card !== null && card.known !== false && card.name !== '');
      const count = pile.length === 2 ? cards.length : pile[2];
      if (typeof count === 'number' && Number.isSafeInteger(count) && count > 0 && count >= cards.length) {
        specialPiles.push({ name: pile[0], cards, count });
      }
    }
    return { ...board, player: { ...board.player, [id]: { ...(board.player[id] ?? newPlayer()), specialPiles } } };
  }
  if (command === 'EquipmentUpdate') {
    const [id, cards, delayedTricks] = data;
    // Reconnect can deliver the private self equipment snapshot before the
    // public roster is rebuilt. Accept that one identity from ownId, while
    // continuing to require a known roster entry for every other seat.
    const isPrivateSelf = id === ownId;
    if (!validId(id) || (!knownIds.includes(id) && !isPrivateSelf) || !Array.isArray(cards) || cards.length > 40 ||
        !cards.every((card: unknown) => publicCard(card) !== null) ||
        (delayedTricks !== undefined && (!Array.isArray(delayedTricks) || delayedTricks.length > 40 ||
          !delayedTricks.every((card: unknown) => publicCard(card) !== null)))) return board;
    return { ...board, player: { ...board.player, [id]: { ...(board.player[id] ?? newPlayer()),
      equipment: cards.map((card: unknown) => publicCard(card)!).filter(Boolean),
      delayedTricks: (delayedTricks ?? []).map((card: unknown) => publicCard(card)!).filter(Boolean), } } };
  }
  if (command === 'SetBanner') {
    const [name, value] = data;
    const visibleValue = publicMark(value);
    if (typeof name !== 'string' || !name.startsWith('@') || name.length > 120 || visibleValue === null) return board;
    return { ...board, banners: { ...board.banners, [name]: visibleValue } };
  }
  const [id, name, value] = data;
  if (!validId(id) || !knownIds.includes(id) || typeof name !== 'string') return board;
  const prior = board.player[id] ?? newPlayer();
  if (command === 'PlayerRestrictedGeneralMark') {
    if (!RESTRICTED_GENERAL_MARKS.has(name)) return board;
    if (Array.isArray(value)) {
      if (value.length > 32 || !value.every((general) => publicGeneral(general) !== null)) return board;
    } else if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 32) {
      return board;
    }
    return { ...board, player: { ...board.player, [id]: {
      ...prior, marks: { ...prior.marks, [name]: Array.isArray(value) ? [...value] : value },
    } } };
  }
  if (command === 'SetPlayerMark') {
    const mark = playerMark(name, value);
    if (!name.startsWith('@') || name.length > 120 || RESTRICTED_GENERAL_MARKS.has(name) || mark === null) return board;
    return { ...board, player: { ...board.player, [id]: {
      ...prior, marks: { ...prior.marks, [name]: mark },
    } } };
  }
  if (command !== 'PropertyUpdate') return board;
  let next: BoardPlayer;
  switch (name) {
    case 'hp':
      if (typeof value !== 'number' || !Number.isFinite(value)) return board;
      next = { ...prior, hp: value }; break;
    case 'maxHp':
    case 'shield':
    case 'handcardNum': {
      const n = numberOrNull(value);
      if (n === null) return board;
      next = { ...prior, [name]: n }; break;
    }
    case 'dead':
    case 'died':
      if (typeof value !== 'boolean') return board;
      next = { ...prior, died: value }; break;
    case 'surrendered':
      if (typeof value !== 'boolean') return board;
      next = { ...prior, surrendered: value }; break;
    case 'drank': {
      const n = numberOrNull(value);
      if (n === null) return board;
      next = { ...prior, drank: n }; break;
    }
    case 'phase':
      if (typeof value !== 'string' && !(typeof value === 'number' && Number.isFinite(value))) return board;
      next = { ...prior, phase: value }; break;
    case 'general':
    case 'deputyGeneral':
      if (typeof value !== 'string') return board;
      next = { ...prior, [name]: publicGeneral(value),
        ...(name === 'general' ? { generalExtension: null } : { deputyGeneralExtension: null }) }; break;
    case 'kingdom':
      if (typeof value !== 'string' || value.length > 120) return board;
      if (hiddenKingdomMode && id !== ownId && !prior.roleShown && value !== '') return board;
      next = { ...prior, kingdom: value }; break;
    case 'role_shown':
      if (typeof value !== 'boolean') return board;
      next = { ...prior, roleShown: value,
        kingdom: hiddenKingdomMode && !value && id !== ownId ? null : prior.kingdom,
        visibleKingdom: !value && id !== ownId ? null : prior.visibleKingdom }; break;
    case 'chained':
    case 'faceup':
      if (typeof value !== 'boolean') return board;
      next = { ...prior, [name]: value }; break;
    case 'maxCard':
    case 'maxCards': {
      const n = numberOrNull(value);
      if (n === null) return board;
      next = { ...prior, maxCards: n }; break;
    }
    case 'sealedSlots': {
      if (!Array.isArray(value) || value.length > 16) return board;
      const validSlots = new Set([
        'WeaponSlot', 'ArmorSlot', 'OffensiveRideSlot',
        'DefensiveRideSlot', 'TreasureSlot', 'JudgeSlot', 'HandSlot',
      ]);
      if (!value.every((s): s is string => typeof s === 'string' && validSlots.has(s))) return board;
      next = { ...prior, sealedSlots: [...new Set(value)] }; break;
    }
    default:
      return board;
  }
  let moments = board.moments;
  if (name === 'hp' && prior.hp !== null && next.hp !== null && prior.hp !== next.hp) {
    moments = recordMoment(board, { kind: 'hp', playerId: id, before: prior.hp, after: next.hp });
  } else if (name === 'chained' && prior.chained !== null && prior.chained !== next.chained) {
    moments = recordMoment(board, { kind: 'chain', playerId: id, chained: next.chained! });
  }
  return { ...board, moments, player: { ...board.player, [id]: next } };
}

/** Fix the local seat at the bottom and preserve the server's clockwise order. */
export function relativeSeatOrder(seats: number[], knownIds: number[], ownId: number | null): number[] {
  const valid = new Set(knownIds);
  const ordered = [...new Set([...seats, ...knownIds])].filter((id) => valid.has(id));
  const ownIndex = ownId === null ? -1 : ordered.indexOf(ownId);
  if (ownIndex < 0) return ordered;
  return [...ordered.slice(ownIndex + 1), ...ordered.slice(0, ownIndex + 1)];
}
