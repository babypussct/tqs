import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  buildCardNativeDetails,
  CardArt,
  CardDetailSheet,
  formatRank,
  getCardCategory,
  getSuitInfo,
  resolveCardText,
  RichCardDescription,
} from './HandCardItem';
import { plainText, useDisplayText, useRawDisplayText } from './engine/displayText';
import type { GameplayItem } from './store/gameplayState';
import { isBoardFocusActive, type BoardEquipment, type BoardFocusState, type BoardMark, type BoardPlayer } from './store/boardState';
import { generalArtCandidates } from './generalArt';
import type { RoomPlayer } from './store/gameStore';
import { EquipIcon, TargetCrosshairIcon } from './EquipIcons';
import type { AvatarReactionType, DamagePopEvent, SkillCalloutEvent } from './store/cardVfxState';
import NativeVfxAnim from './NativeVfxAnim';
import { GeneralInfoTrigger, type SkillGroup } from './SkillInfo';

export type Faction = 'wei' | 'shu' | 'wu' | 'qun' | 'neutral';

export function factionClass(kingdom: string | null | undefined): Faction {
  switch (kingdom?.toLowerCase()) {
    case 'wei': return 'wei';
    case 'shu': return 'shu';
    case 'wu': return 'wu';
    case 'qun': return 'qun';
    default: return 'neutral';
  }
}

export interface PlayerPhotoPanelProps {
  player: RoomPlayer;
  game: BoardPlayer | undefined;
  self: boolean;
  seat: number;
  active: boolean;
  target?: GameplayItem;
  busy?: boolean;
  onTarget?: () => void;
  compact?: boolean;
  style?: React.CSSProperties;
  isShaking?: boolean;
  avatarReaction?: AvatarReactionType | null;
  damagePop?: DamagePopEvent | null;
  equipmentPortalTarget?: HTMLElement | null;
  getGeneralSkills?: (name: string) => string[];
  focusState?: BoardFocusState | null;
  skillCallout?: SkillCalloutEvent | null;
  choiceGroup?: 'chosen' | 'unchosen';
  previewTarget?: boolean;
}

type EquipmentSlotKey = 'treasure' | 'weapon' | 'armor' | 'defensive_ride' | 'offensive_ride';

function cardSlot(card: BoardEquipment): EquipmentSlotKey | null {
  switch (card.subtype) {
    case 'treasure': return 'treasure';
    case 'weapon': return 'weapon';
    case 'armor': return 'armor';
    case 'defensive_ride': return 'defensive_ride';
    case 'offensive_ride': return 'offensive_ride';
    default: return null;
  }
}

function suitInfo(card: BoardEquipment) {
  const suit = getSuitInfo(card.suit, card.color);
  const rank = formatRank(card.number);
  return { text: `${suit.symbol}${rank}`, colorClass: suit.colorClass };
}

function PortraitImage({
  name, extension, text, deputy, backLabel, kingdom, unrevealed = false,
}: {
  name: string | null;
  extension: string | null;
  text: (value: string) => string;
  deputy: boolean;
  backLabel: string;
  kingdom?: string | null;
  unrevealed?: boolean;
}) {
  const candidates = useMemo(() => generalArtCandidates({ name, extension }), [name, extension]);
  const [candidateIndex, setCandidateIndex] = useState(0);
  useEffect(() => setCandidateIndex(0), [name, extension]);
  const displayName = name ? text(name) : backLabel;

  const backSrc = kingdom && ['wei', 'shu', 'wu', 'qun', 'god'].includes(kingdom)
    ? `/photo-assets/back/${kingdom}.png`
    : '/photo-assets/back/qun.png';

  return <div className={`sg-portrait-slot native-general-slot ${deputy ? 'sg-portrait-deputy' : 'sg-portrait-main'} ${name ? '' : 'sg-portrait-hidden'} ${unrevealed ? 'is-unrevealed sg-general-unrevealed' : ''}`}
    aria-label={displayName}>
    <div className="sg-portrait-art">
      {name && candidateIndex < candidates.length
        ? <img src={candidates[candidateIndex]} alt={displayName}
          onError={() => setCandidateIndex((index) => index + 1)} />
        : <div className="sg-portrait-card-back native-hidden-back" title={displayName}>
            <img src={backSrc} alt="" className="sg-portrait-card-back-img" aria-hidden="true" />
          </div>}
      {name && <span className={`sg-portrait-name sg-calligraphy-name native-calligraphy-name ${deputy ? 'right' : 'left'}`} title={displayName}>{displayName}</span>}
      {unrevealed && <span className="sg-unrevealed-badge" aria-hidden="true">Chưa lật</span>}
    </div>
  </div>;
}

/** FreeKill LunarLtk/Components/Photo/HpBar.qml: 0/1 red, 2 yellow,
 * 3+ or full HP green. These are absolute HP levels, not HP percentages. */
export function getMagatamaState(hp: number | null | undefined, maxHp: number | null | undefined): 0 | 1 | 2 | 3 {
  if (hp == null || maxHp == null || !Number.isFinite(hp) || !Number.isFinite(maxHp) || maxHp <= 0 || hp <= 0) return 0;
  if (hp >= 3 || hp >= maxHp) return 3;
  return hp >= 2 ? 2 : 1;
}

function HealthColumn({ game }: { game: BoardPlayer | undefined }) {
  const hp = game?.hp;
  const maxHp = game?.maxHp;
  const slots = maxHp != null && Number.isFinite(maxHp) && maxHp > 0 ? Math.min(12, Math.ceil(maxHp)) : 0;
  const filled = slots > 0 && hp != null && Number.isFinite(hp) ? Math.max(0, Math.min(slots, Math.ceil(hp))) : 0;
  const hpState = getMagatamaState(hp, maxHp);
  const showFraction = maxHp == null || maxHp > 4 ||
    (hp != null && hp > maxHp) || ((game?.shield ?? 0) > 0 && maxHp > 3);
  const label = `Sinh lực: ${hp ?? '?'} trên ${maxHp ?? '?'}`;

  return <div className="sg-hp-vertical-column native-hp-vertical-column" aria-label={label} title={label}>
    {game?.shield != null && game.shield > 0 && <div className="sg-shield-readout" title={`Khiên: ${game.shield}`}>
      <img src="/photo-assets/magatama/shield.png" alt="" aria-hidden="true" />
      <span>{game.shield}</span>
    </div>}
    {!showFraction ? (
      <div className="sg-magatama-column" aria-hidden="true">
        {Array.from({ length: slots }, (_, index) => {
          const active = index >= slots - filled;
          return <img key={index}
            className={`native-heg-hp-disc-v ${active ? 'sg-magatama-filled' : 'sg-magatama-empty'}`}
            src={`/photo-assets/magatama/${active ? hpState : 0}-heg.png`} alt="" />;
        })}
      </div>
    ) : (
      <>
        <img className="native-heg-hp-disc-v sg-magatama-filled"
          src={`/photo-assets/magatama/${hpState}-heg.png`} alt="" aria-hidden="true" />
        <div className={`sg-hp-vertical-fraction native-hp-vertical-fraction ${hpState <= 1 ? 'hp-danger' : hpState === 2 ? 'hp-warning' : ''}`}>
          <span>{hp ?? '?'}</span>
          <span className="hp-slash">/</span>
          <span>{maxHp ?? '?'}</span>
        </div>
      </>
    )}
    <span className="sg-health-compat sg-visually-hidden">♥ {hp ?? '?'} / {maxHp ?? '?'}</span>
  </div>;
}

function HandCardBadge({
  count, maxCards, hp,
}: {
  count: number | null | undefined;
  maxCards?: number | null;
  hp?: number | null;
}) {
  const displayCount = count ?? '?';
  const showMax = maxCards != null && count != null && (hp == null || (maxCards !== hp && hp >= 0));
  const maxText = maxCards != null ? (maxCards < 900 ? String(maxCards) : '∞') : '';
  const visibleReadout = showMax ? `${displayCount}/${maxText}` : String(displayCount);
  const titleText = showMax
    ? `${displayCount} lá trên tay (giới hạn ${maxText})`
    : `${displayCount} lá trên tay`;
  return <div className="sg-hand-count-badge native-handcard-badge" title={titleText}>
    <span className="native-handcard-count-text">{visibleReadout}</span>
    <span className="sg-hand-count-compat sg-visually-hidden">{displayCount} lá trên tay</span>
  </div>;
}

function resolveEquipName(card: BoardEquipment | undefined, fallback: string, text: (v: string) => string): string {
  if (!card) return fallback;
  return resolveCardText(card, text).displayName;
}

const EXACT_EQUIP_ICONS = new Set([
  'ex_crossbow', 'real__crossbow', 'ex_eight_diagram', 'ex_nioh_shield',
  'ex_silver_lion', 'ex_vine', 'js__peace_spell',
  'mobile__dragon_phoenix', 'mobile__luminous_pearl', 'm_liuyi__liulongcanjia',
  'role__wooden_ox',
]);

const EQUIP_ICON_ALIASES: Record<string, string> = {
  sa__halberd: 'halberd',
  sa__blade: 'blade',
  sa__breastplate: 'breastplate',
  wooden_ox: 'role__wooden_ox',
  six_swords: 'double_swords',
  triblade: 'yajiao_spear',
  jade_seal: 'mobile_seal',
  dunjia_book: 'taigong_tactics',
  // FreeKill's built-in resource lookup falls back to unknown.png when a
  // package does not ship a dedicated equip silhouette. Keep that behavior
  // explicit so live gameplay never emits a 404 for those cards.
  jingfan: 'unknown',
  liulongcanjia: 'unknown',
  blood_seal: 'unknown',
  yan_blood_armor: 'unknown',
  siming_brush: 'unknown',
  nemesis_slayer: 'unknown',
  zhenchaoyazi: 'unknown',
  chushibiao: 'unknown',
  dragon_nunchaku: 'unknown',
  bawang_blade: 'unknown',
};

export function getNativeEquipIconUrl(slot: string, card?: BoardEquipment): string | null {
  if (!card) return null;
  // FreeKill EquipItem.qml: horses (both defensive and offensive) always use "horse.png"
  if (slot === 'defensive_ride' || slot === 'offensive_ride' || card.subtype === 'defensive_ride' || card.subtype === 'offensive_ride') {
    return '/photo-assets/equipIcon/horse.png';
  }
  if (EXACT_EQUIP_ICONS.has(card.name)) {
    return `/photo-assets/equipIcon/${card.name}.png`;
  }
  const rawName = card.name.replace(/^(sa__|ex__|ty__|mobile__|m_liuyi__)/, '');
  const alias = EQUIP_ICON_ALIASES[card.name] || EQUIP_ICON_ALIASES[rawName] || rawName || card.name;
  return `/photo-assets/equipIcon/${alias}.png`;
}

function EquipSlotVisual({ slot, card }: { slot: EquipmentSlotKey; card?: BoardEquipment }) {
  const [imgFailed, setImgFailed] = useState(false);
  const iconUrl = card ? getNativeEquipIconUrl(slot, card) : null;

  if (card && iconUrl && !imgFailed) {
    return <img className="native-eq-thumb" src={iconUrl} alt="" onError={() => setImgFailed(true)} />;
  }
  return <EquipIcon slot={slot} />;
}

function equipNameClass(name: string): string {
  const len = name.length;
  if (len <= 6) return 'eq-name-short';
  if (len <= 11) return 'eq-name-medium';
  if (len <= 16) return 'eq-name-long';
  return 'eq-name-xlarge';
}

function EquipRow({
  slot, typeLabel, card, text, sealed = false, onInspect,
}: {
  slot: EquipmentSlotKey;
  typeLabel: string;
  card?: BoardEquipment;
  text: (value: string) => string;
  sealed?: boolean;
  onInspect?: (card: BoardEquipment) => void;
}) {
  const info = card ? suitInfo(card) : null;
  const cat = card ? getCardCategory(card) : null;
  const name = resolveEquipName(card, typeLabel, text);
  const suitText = info ? info.text : '';
  const weaponRange = slot === 'weapon' && card
    ? (typeof card.range === 'number' ? card.range : cat?.range)
    : undefined;
  const isDynamicRange = card?.name === 'scaly_wings' || card?.trueName === 'scaly_wings';
  const rangeText = weaponRange !== undefined
    ? (isDynamicRange ? (weaponRange > 0 ? String(weaponRange) : 'X') : String(weaponRange))
    : '';
  const detail = sealed
    ? `${typeLabel} đã khóa`
    : card
      ? `${name} · ${suitText}${rangeText ? ` · Tầm ${rangeText}` : ''} (nhấp để xem chi tiết)`
      : `${typeLabel} trống`;
  const nameClass = equipNameClass(card ? name : typeLabel);
  const inspectable = Boolean(card && !sealed && onInspect);

  return <div
    className={`native-equip-row ${card ? 'equipped' : 'empty'}${sealed ? ' is-sealed' : ''}${inspectable ? ' is-inspectable' : ''}`}
    title={detail}
    aria-label={detail}
    onClick={inspectable ? (e) => { e.stopPropagation(); onInspect!(card!); } : undefined}
    onContextMenu={inspectable ? (e) => { e.preventDefault(); e.stopPropagation(); onInspect!(card!); } : undefined}
  >
    <span className="native-eq-icon" aria-hidden="true"><EquipSlotVisual slot={slot} card={card} /></span>
    {rangeText && !sealed && <span className="native-eq-range" aria-hidden="true">{rangeText}</span>}
    <span className={`native-eq-name ${nameClass}`}>{sealed ? 'Đã khóa' : card ? name : typeLabel}</span>
    {card && !sealed && <span className={`native-eq-suit card-suit-ink ${info?.colorClass}`}>{suitText}</span>}
  </div>;
}

function EquipRidesSplit({
  defCard, offCard, text, defSealed = false, offSealed = false, onInspect,
}: {
  defCard?: BoardEquipment;
  offCard?: BoardEquipment;
  text: (value: string) => string;
  defSealed?: boolean;
  offSealed?: boolean;
  onInspect?: (card: BoardEquipment) => void;
}) {
  const defInfo = defCard ? suitInfo(defCard) : null;
  const offInfo = offCard ? suitInfo(offCard) : null;
  const defCat = defCard ? getCardCategory(defCard) : null;
  const offCat = offCard ? getCardCategory(offCard) : null;
  const defMod = defCard ? (defCard.uiName || defCat?.uiName || '+1') : '+1';
  const offMod = offCard ? (offCard.uiName || offCat?.uiName || '-1') : '-1';
  const defName = resolveEquipName(defCard, '+1', text);
  const offName = resolveEquipName(offCard, '-1', text);
  const defDetail = defSealed ? '+1 Mã đã khóa' : defCard ? `${defName} (${defMod}) · ${defInfo?.text}` : '+1 Mã trống';
  const offDetail = offSealed ? '-1 Mã đã khóa' : offCard ? `${offName} (${offMod}) · ${offInfo?.text}` : '-1 Mã trống';
  const defNameClass = equipNameClass(defCard ? defName : '+1');
  const offNameClass = equipNameClass(offCard ? offName : '-1');
  const defInspect = Boolean(defCard && !defSealed && onInspect);
  const offInspect = Boolean(offCard && !offSealed && onInspect);
  const showDefSpecialMod = Boolean(defCard && !defSealed && defMod !== '+1');
  const showOffSpecialMod = Boolean(offCard && !offSealed && offMod !== '-1');

  return <div className="native-equip-rides-split">
    <div
      className={`native-equip-half ${defCard ? 'equipped' : 'empty'}${defSealed ? ' is-sealed' : ''}${defInspect ? ' is-inspectable' : ''}`}
      title={defDetail}
      aria-label={defDetail}
      onClick={defInspect ? (e) => { e.stopPropagation(); onInspect!(defCard!); } : undefined}
      onContextMenu={defInspect ? (e) => { e.preventDefault(); e.stopPropagation(); onInspect!(defCard!); } : undefined}
    >
      <span className="native-eq-icon" aria-hidden="true"><EquipSlotVisual slot="defensive_ride" card={defCard} /></span>
      {showDefSpecialMod && <span className="native-eq-mod" aria-hidden="true">{defMod}</span>}
      <span className={`native-eq-name ${defNameClass}`}>{defSealed ? 'Khóa' : defCard ? defName : '+1'}</span>
      {defCard && !defSealed && <span className={`native-eq-suit card-suit-ink ${defInfo?.colorClass}`}>{defInfo?.text}</span>}
    </div>
    <div
      className={`native-equip-half ${offCard ? 'equipped' : 'empty'}${offSealed ? ' is-sealed' : ''}${offInspect ? ' is-inspectable' : ''}`}
      title={offDetail}
      aria-label={offDetail}
      onClick={offInspect ? (e) => { e.stopPropagation(); onInspect!(offCard!); } : undefined}
      onContextMenu={offInspect ? (e) => { e.preventDefault(); e.stopPropagation(); onInspect!(offCard!); } : undefined}
    >
      <span className="native-eq-icon" aria-hidden="true"><EquipSlotVisual slot="offensive_ride" card={offCard} /></span>
      {showOffSpecialMod && <span className="native-eq-mod" aria-hidden="true">{offMod}</span>}
      <span className={`native-eq-name ${offNameClass}`}>{offSealed ? 'Khóa' : offCard ? offName : '-1'}</span>
      {offCard && !offSealed && <span className={`native-eq-suit card-suit-ink ${offInfo?.colorClass}`}>{offInfo?.text}</span>}
    </div>
  </div>;
}

function EquipmentPlate({
  slotCards, text, count, self, compact, sealedSlots = [], onInspect,
}: {
  slotCards: Map<EquipmentSlotKey, BoardEquipment>;
  text: (value: string) => string;
  count: number;
  self: boolean;
  compact: boolean;
  sealedSlots?: string[];
  onInspect?: (card: BoardEquipment) => void;
}) {
  const label = self ? 'Trang bị của bạn' : 'Trang bị công khai';
  const equippedNames = [...slotCards.values()]
    .map((card) => resolveEquipName(card, card.name, text))
    .filter(Boolean)
    .join(', ');
  // Keep the existing public-panel contract: an opponent's empty equipment
  // plate is not exposed as a labelled landmark, while the local compact seat
  // keeps its stable label so the five slots remain discoverable. The detailed
  // summary remains available through the description/title attributes.
  const equipmentSummary = count > 0 && equippedNames ? equippedNames : 'chưa có';
  const ariaLabel = count > 0 || self ? label : undefined;

  return <div className={`sg-equip-plate native-equip-plate${compact ? ' native-equip-plate-compact' : ''}`}
    aria-label={ariaLabel} aria-description={`${label}: ${equipmentSummary}`} title={`${label}: ${equipmentSummary}`}
    data-equipped-count={slotCards.size} data-equipment-summary={equipmentSummary}>
    <EquipRow slot="treasure" typeLabel="Bảo vật" card={slotCards.get('treasure')} text={text} sealed={sealedSlots.includes('TreasureSlot')} onInspect={onInspect} />
    <EquipRow slot="weapon" typeLabel="Vũ khí" card={slotCards.get('weapon')} text={text} sealed={sealedSlots.includes('WeaponSlot')} onInspect={onInspect} />
    <EquipRow slot="armor" typeLabel="Phòng cụ" card={slotCards.get('armor')} text={text} sealed={sealedSlots.includes('ArmorSlot')} onInspect={onInspect} />
    <EquipRidesSplit defCard={slotCards.get('defensive_ride')} offCard={slotCards.get('offensive_ride')} text={text}
      defSealed={sealedSlots.includes('DefensiveRideSlot')} offSealed={sealedSlots.includes('OffensiveRideSlot')} onInspect={onInspect} />
  </div>;
}

function DelayedTricksOverlay({
  delayedTricks, text, onInspect,
}: {
  delayedTricks?: BoardEquipment[];
  text: (value: string) => string;
  onInspect?: (card: BoardEquipment) => void;
}) {
  if (!delayedTricks || delayedTricks.length === 0) return null;
  return <div className="native-delayed-trick-group sg-delayed-trick-group" aria-label="Vùng phán xét">
    {delayedTricks.map((card, idx) => {
      const effectiveName = (card.virtName || card.name).toLowerCase();
      const displayTitle = resolveCardText(card, text).displayName;
      let badgeClass = 'trick-indulgence';
      let glyph = 'Lạc';
      if (effectiveName.includes('supply') || effectiveName.includes('bingliang') || effectiveName.includes('binh')) {
        badgeClass = 'trick-supply';
        glyph = 'Binh';
      } else if (effectiveName.includes('lightning') || effectiveName.includes('shandian') || effectiveName.includes('sấm')) {
        badgeClass = 'trick-lightning';
        glyph = 'Sấm';
      } else if (effectiveName.includes('indulgence') || effectiveName.includes('lebusishu') || effectiveName.includes('lạc')) {
        badgeClass = 'trick-indulgence';
        glyph = 'Lạc';
      } else {
        glyph = displayTitle.charAt(0);
      }
      const suit = suitInfo(card);
      const virtDisplay = card.virtName && card.virtName !== card.name ? text(card.virtName) : '';
      const tip = `${virtDisplay || displayTitle} · ${suit.text}${virtDisplay ? ` (từ ${displayTitle})` : ''} (nhấp để xem chi tiết)`;
      return <button
        key={idx}
        type="button"
        className={`native-trick-badge sg-trick-badge ${badgeClass}`}
        title={tip}
        aria-label={tip}
        onClick={(e) => { e.stopPropagation(); onInspect?.(card); }}
        onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); onInspect?.(card); }}
      >
        {glyph}
      </button>;
    })}
  </div>;
}

function PortraitOverlays({ game, self }: { game: BoardPlayer | undefined; self: boolean }) {
  const dying = !game?.died && game?.hp != null && game.hp <= 0;
  const dead = game?.died === true;
  const drunk = game?.drank != null && game.drank > 0;
  return <>
    {drunk && <span className="sg-drunk-overlay native-drunk-overlay" aria-label="Đang say" />}
    {game?.chained && <img className="sg-chain-overlay native-chain-overlay" src="/photo-assets/chain.png" alt="Đang bị xích" />}
    {game?.faceup === false && <img className="sg-face-overlay native-face-overlay" src="/photo-assets/faceturned-heg.png" alt="Đang úp mặt" />}
    {dying && <div className="sg-death-overlay sg-save-overlay native-dying-overlay">
      <img src="/photo-assets/death/saveme.png" alt="Đang hấp hối, cần cứu" />
    </div>}
    {dead && <div className="sg-death-stamp native-death-stamp" aria-label={game?.surrendered ? 'Đã đầu hàng' : 'Đã tử trận'}>
      {game?.surrendered ? 'ĐẦU HÀNG' : 'TRẬN VONG'}
    </div>}
    {self && !dead && <span className="sg-self-glint" aria-hidden="true" />}
  </>;
}

function MarkValue({ value, text }: { value: BoardMark; text: (key: string) => string }) {
  if (!Array.isArray(value)) return <>{typeof value === 'string' ? text(value) : String(value)}</>;
  return <>{value.map((item, index) => {
    const suit = getSuitInfo(item.replace(/^log_/, ''));
    return <span key={index}>{index > 0 && ' · '}{item.startsWith('log_') && suit.symbol !== '◇'
      ? <span className={suit.colorClass} aria-label={suit.name} title={suit.name}>{suit.symbol}</span>
      : text(item)}</span>;
  })}</>;
}

function portraitMark(name: string) {
  return name.startsWith('@&') || name.startsWith('@[private]&');
}

function MarkLabel({ name, value, text }: { name: string; value: BoardMark; text: (key: string) => string }) {
  if (name.startsWith('@@')) return <>{text(name)}</>;
  const count = (portraitMark(name) || name.startsWith('@$')) && Array.isArray(value) ? value.length : value;
  return <>{text(name)}: <MarkValue value={count} text={text} /></>;
}

function StatusCard({ card, text, rawText, showRank }: {
  card: BoardEquipment;
  text: (key: string) => string;
  rawText: (key: string) => string;
  showRank: boolean;
}) {
  const { displayName, richDescription } = resolveCardText(card, text, rawText);
  const suit = getSuitInfo(card.suit, card.color);
  const rank = formatRank(card.number);
  return <details className="sg-player-pile-card">
    <summary aria-label={showRank ? `${displayName} · ${suit.name} ${rank}` : displayName}>
      <span className="sg-player-pile-art"><CardArt card={card} fallbackTitle={displayName} /></span>
      {showRank && <span className={`sg-player-pile-rank ${suit.colorClass}`}>{suit.symbol} {rank}</span>}
      <strong>{displayName}</strong>
    </summary>
    <div className="sg-rich-desc"><RichCardDescription source={richDescription} /></div>
  </details>;
}

function StatusMark({ name, value, text, rawText }: {
  name: string;
  value: BoardMark;
  text: (key: string) => string;
  rawText: (key: string) => string;
}) {
  const descriptionKey = `:${name}`;
  const description = name.startsWith('@!!') ? text(descriptionKey) : descriptionKey;
  return <div className="sg-player-status-mark">
    <p><strong><MarkLabel name={name} value={value} text={text} /></strong></p>
    {description !== descriptionKey && <p>{plainText(description)}</p>}
    {Array.isArray(value) && portraitMark(name) && <div className="sg-player-pile-cards">
      {value.map((general, index) => <span className="sg-player-pile-art" key={index}>
        <PortraitImage name={general} extension={null} text={text} deputy={false} backLabel="Tướng ẩn" />
      </span>)}
    </div>}
    {Array.isArray(value) && name.startsWith('@$') && <div className="sg-player-pile-cards">
      {value.map((card, index) => <StatusCard key={index} card={{ name: card, suit: 0, number: 0 }} text={text} rawText={rawText} showRank={false} />)}
    </div>}
  </div>;
}

function PlayerStatus({ game, playerName, text, rawText }: {
  game: BoardPlayer | undefined; playerName: string; text: (key: string) => string; rawText: (key: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [pileName, setPileName] = useState<string | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const marks = Object.entries(game?.marks ?? {}).filter(([name, value]) =>
    name !== '@[yingshis]' && value !== 0 && value !== false && value !== '');
  const piles = [
    ...(game?.yingshisCards != null ? [{ name: '@[yingshis]', cards: game.yingshisCards, count: game.yingshisCards.length }] : []),
    ...(game?.specialPiles ?? []),
  ];
  const total = marks.length + piles.length;
  const selectedPile = piles.find((pile) => pile.name === pileName && pile.cards.length > 0);
  useEffect(() => { if (!total) setOpen(false); }, [total]);
  useEffect(() => {
    if (!selectedPile) setPileName(null);
  }, [selectedPile]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); setOpen(false); } };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => {
      window.removeEventListener('keydown', closeOnEscape, true);
      trigger.current?.focus();
    };
  }, [open]);
  if (!total) return null;
  return <>
    <div className="sg-photo-marks" aria-label="Dấu hiệu và bài đặt trên tướng">
      <button type="button" className="sg-photo-status-trigger" ref={trigger} aria-label={`Xem dấu và bài đặt của ${playerName}`}
        aria-expanded={open} onClick={(event) => {
          event.stopPropagation();
          setPileName(null);
          setOpen(true);
        }}>
        {[...piles.map((pile) => <span className="board-mark sg-pile-mark" key={pile.name}>{text(pile.name)}: {pile.count}</span>),
          ...marks.map(([name, value]) => <span className="board-mark" key={name}><MarkLabel name={name} value={value} text={text} /></span>)].slice(0, 2)}
        {total > 2 && <span className="board-mark">+{total - 2}</span>}
      </button>
    </div>
    {open && createPortal(<div className="sg-skill-info-backdrop" onClick={() => setOpen(false)}>
      <section className="sg-skill-info-sheet sg-player-status-sheet" role="dialog" aria-modal="true"
        aria-label={selectedPile ? `${text(selectedPile.name)} của ${playerName}` : `Dấu và bài đặt của ${playerName}`}
        onClick={(event) => event.stopPropagation()}>
        <div className="sg-skill-info-heading" key={selectedPile?.name ?? 'overview'}>
          <h2>{selectedPile ? `${text(selectedPile.name)} (${selectedPile.count})` : `${playerName} · Dấu và bài đặt`}</h2>
          {selectedPile && <button type="button" className="button secondary" onClick={() => setPileName(null)}>Quay lại</button>}
          <button type="button" className="sg-sheet-close-button" autoFocus onClick={() => setOpen(false)} aria-label="Đóng">×</button>
        </div>
        {selectedPile ? <div className="sg-skill-info-content">
          <div className="sg-player-pile-cards" key={selectedPile.name}>
            {selectedPile.cards.map((card, index) => <StatusCard key={index} card={card} text={text} rawText={rawText} showRank />)}
          </div>
        </div> : <div className="sg-skill-info-content">
          {marks.length > 0 && <div className="sg-skill-info-group"><h3>Dấu hiệu</h3>
            {marks.map(([name, value]) => <StatusMark key={name} name={name} value={value} text={text} rawText={rawText} />)}
          </div>}
          {piles.map((pile) => <div className="sg-skill-info-group" key={pile.name}><h3>{text(pile.name)} ({pile.count})</h3>
            {pile.cards.length > 0 && <button type="button" className="button secondary"
              onClick={() => setPileName(pile.name)}>Xem {text(pile.name)}</button>}
          </div>)}
        </div>}
      </section>
    </div>, document.body)}
  </>;
}

export default function PlayerPhotoPanel({
  player, game, self, seat, active, target, busy, onTarget, compact = false, style, isShaking = false, avatarReaction, damagePop, equipmentPortalTarget, getGeneralSkills, focusState, skillCallout, choiceGroup, previewTarget,
}: PlayerPhotoPanelProps) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const [inspectedCard, setInspectedCard] = useState<{ card: BoardEquipment; location: string } | null>(null);
  const isMainRevealed = !!game?.general && game.general !== 'anjiang';
  const isDeputyRevealed = !!game?.deputyGeneral && game.deputyGeneral !== 'anjiang';
  const main = (isMainRevealed ? game.general : (self ? (game?.selfGeneral || (game?.general && game?.general !== 'anjiang' ? game?.general : null)) : null)) ?? null;
  const deputy = (isDeputyRevealed ? game.deputyGeneral : (self ? (game?.selfDeputyGeneral || (game?.deputyGeneral && game?.deputyGeneral !== 'anjiang' ? game?.deputyGeneral : null)) : null)) ?? null;
  // Keep both halves mounted. When exactly one general is revealed, the other
  // half shows its card back even if the local player knows its private name.
  const mainPortrait = isDeputyRevealed && !isMainRevealed ? null : main;
  const deputyPortrait = isMainRevealed && !isDeputyRevealed ? null : deputy;
  const mainExtension = isMainRevealed ? game.generalExtension : self ? (game?.selfGeneralExtension ?? game?.generalExtension) ?? null : null;
  const deputyExtension = isDeputyRevealed ? game.deputyGeneralExtension : self ? (game?.selfDeputyGeneralExtension ?? game?.deputyGeneralExtension) ?? null : null;
  const kingdom = game?.visibleKingdom || game?.kingdom;
  const exposedKingdom = (self || game?.roleShown) ? kingdom : null;
  const faction = factionClass(exposedKingdom);
  const slotCards = new Map<EquipmentSlotKey, BoardEquipment>();
  for (const card of game?.equipment ?? []) {
    const slot = cardSlot(card);
    if (slot && !slotCards.has(slot)) slotCards.set(slot, card);
  }
  const playerName = player.name || (player.id < 0 ? 'Máy' : `Người chơi ${player.id}`);
  // The narrow portrait overlay has room for the model variant and version.
  const boardName = player.id < 0
    ? playerName.replace(/^GPT-/u, '').replace(/^(Claude|Gemini|Mistral) /u, '')
      .replace(/^DeepSeek V/u, 'DS ').replace(/^Qwen/u, 'Qwen ')
    : playerName;
  const phaseLabel = game?.phase == null ? null : ({
    '1': 'Bắt đầu lượt', '2': 'Chuẩn bị', '3': 'Phán định', '4': 'Rút bài',
    '5': 'Đánh bài', '6': 'Bỏ bài', '7': 'Kết thúc lượt', '8': 'Ngoài lượt', '9': 'Chuyển giai đoạn',
    RoundStart: 'Bắt đầu lượt', Start: 'Chuẩn bị', Judge: 'Phán định', Draw: 'Rút bài',
    Play: 'Đánh bài', Discard: 'Bỏ bài', Finish: 'Kết thúc lượt', NotActive: 'Ngoài lượt', PhaseNone: 'Chuyển giai đoạn',
  } as Record<string, string>)[String(game.phase)] ?? String(game.phase);
  const faceLabel = mainPortrait ? text(mainPortrait) : 'Chủ tướng ẩn';
  const deputyLabel = deputyPortrait ? text(deputyPortrait) : 'Phó tướng ẩn';
  const mainCompat = !main ? faceLabel : self && !game?.general ? `${text(main)} · Chưa lật` : null;
  const deputyCompat = !deputy ? deputyLabel : self && !game?.deputyGeneral ? `${text(deputy)} · Chưa lật` : null;

  const [focusNow, setFocusNow] = useState(() => Date.now());
  useEffect(() => {
    if (!focusState || !focusState.playerIds.includes(player.id)) return;
    const tick = () => {
      const now = Date.now();
      setFocusNow(now);
      if (now >= focusState.receivedAt + focusState.timeoutMs) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 200);
    tick();
    return () => window.clearInterval(interval);
  }, [player.id, focusState]);
  const isThinking = isBoardFocusActive(focusState, player.id, focusNow) && !game?.died;
  const focusProgress = focusState && isThinking
    ? Math.max(0, Math.min(1, (focusState.receivedAt + focusState.timeoutMs - focusNow) / focusState.timeoutMs))
    : 0;

  const mainUnrevealed = self && !isMainRevealed && !!main;
  const deputyUnrevealed = self && !isDeputyRevealed && !!deputy;
  const bothUnrevealed = mainUnrevealed && deputyUnrevealed;
  const reactionClass = avatarReaction || (isShaking ? 'hit-shake' : '');
  // The private names are available only in our own board projection. Opponent
  // lookup must use the already-revealed public identity, never the card back.
  const inspectMain = isMainRevealed ? game?.general : self ? main : null;
  const inspectDeputy = isDeputyRevealed ? game?.deputyGeneral : self ? deputy : null;
  const getVisibleSkillGroups = (): SkillGroup[] => {
    if (!getGeneralSkills) return [];
    const groups: SkillGroup[] = [];
    const add = (role: string, general: string | null | undefined) => {
      if (!general || general === 'anjiang') return;
      try { groups.push({ role, general, skills: getGeneralSkills(general) }); }
      catch { groups.push({ role, general, skills: [] }); }
    };
    add('Chủ tướng', inspectMain);
    add('Phó tướng', inspectDeputy);
    return groups;
  };

  return <article className={`board-player sg-board-player sg-photo-panel native-photo-seat faction-${faction} ${self ? 'board-self' : ''} ${compact ? 'sg-photo-panel-compact' : ''} ${active ? 'board-active active-turn' : ''} ${isThinking ? 'is-thinking' : ''} ${game?.died ? 'board-dead' : ''} ${target?.selected ? 'targeted' : ''} ${reactionClass}`}
    data-faction={faction} data-seat={seat} data-player-id={player.id}
    style={style}
    aria-label={`${playerName}${self ? ' (bạn)' : ''}`}>

    {/* 1. TOP OVERLAY BAR: KINGDOM CREST, SEAT NUM, NAME, DELAYED TRICKS */}
    <div className="native-top-overlay sg-photo-top-overlay">
      <div className="native-top-left-identity sg-top-left-identity">
        <span className="native-kingdom-crest sg-kingdom-crest"
          title={`Thế lực: ${exposedKingdom && kingdom && kingdom !== 'unknown' ? text(kingdom) : 'Chưa công khai'}`}>
          {exposedKingdom && kingdom && kingdom !== 'unknown' ? text(kingdom).toUpperCase() : 'ẨN'}
        </span>
        <span className="board-seat native-seat-badge-circle sg-seat-badge-circle" title={`Ghế ${seat}`}>
          {seat}
        </span>
        <strong className="board-player-name native-seat-player-name" title={playerName}>
          {boardName}
        </strong>
      </div>
      <DelayedTricksOverlay
        delayedTricks={game?.delayedTricks}
        text={text}
        onInspect={(card) => setInspectedCard({ card, location: `Vùng phán xét của ${playerName}` })}
      />
    </div>

    {/* 2. FULL-BLEED DUAL GENERAL PORTRAIT FRAME */}
    <div className={`sg-portrait-frame native-portrait-canvas has-deputy ${game?.faceup === false ? 'is-face-turned' : ''}`}
      aria-label={`${faceLabel}; ${deputyLabel}`}>
      {choiceGroup && <span className="sg-liaoye-group" data-liaoye-group={choiceGroup}
        data-liaoye-preview={previewTarget || undefined}>{choiceGroup === 'chosen' ? 'Đã chọn' : 'Chưa chọn'}</span>}
      <PortraitImage name={mainPortrait} extension={mainExtension} text={text} deputy={false} backLabel="Chủ tướng ẩn" kingdom={exposedKingdom ? kingdom : null} unrevealed={bothUnrevealed ? false : mainUnrevealed} />
      <PortraitImage name={deputyPortrait} extension={deputyExtension} text={text} deputy={true} backLabel="Phó tướng ẩn" kingdom={exposedKingdom ? kingdom : null} unrevealed={bothUnrevealed ? false : deputyUnrevealed} />
      <span className="sg-deputy-split-line native-deputy-split-line" aria-hidden="true" />
      {bothUnrevealed && <span className="sg-unrevealed-badge sg-unrevealed-badge-pair" aria-hidden="true">Chưa lật</span>}
      <PortraitOverlays game={game} self={self} />
      {avatarReaction === 'hit-shake' && (
        <NativeVfxAnim animName="damage" scale={1.1} intervalMs={45} className="sg-avatar-damage-overlay" />
      )}

      {/* Target button overlay (covers portrait frame per contract) */}
      {target && <button className={`gameplay-target sg-portrait-target-overlay native-target-btn ${target.selected ? 'selected' : ''}`}
        type="button" data-target-id={player.id}
        aria-label={target.selected ? 'Đã chọn mục tiêu' : 'Chọn mục tiêu'}
        title={target.selected ? `Bỏ chọn ${playerName}` : `Chọn ${playerName} làm mục tiêu`}
        aria-pressed={target.selected} disabled={busy || !target.enabled} onClick={onTarget}>
        <TargetCrosshairIcon className="sg-target-crosshair-icon" />
        <span className="sg-visually-hidden">{target.selected ? 'Đã chọn mục tiêu' : 'Chọn mục tiêu'}</span>
      </button>}
      {getGeneralSkills && (inspectMain || inspectDeputy) &&
        <GeneralInfoTrigger className="sg-portrait-info-trigger" label={`Xem kỹ năng tướng của ${playerName}`}
          getGroups={getVisibleSkillGroups} />}
    </div>

    {/* 3. VERTICAL MAGATAMA HP COLUMN */}
    <HealthColumn game={game} />

    {/* 4. HANDCARD COUNT BADGE */}
    <HandCardBadge count={game?.handcardNum} maxCards={game?.maxCards} hp={game?.hp} />

    {/* 5. AUTHENTIC 4-ROW / 5-SLOT EQUIPMENT PLATE */}
    {equipmentPortalTarget
      ? createPortal(
        <EquipmentPlate
          slotCards={slotCards}
          text={text}
          count={game?.equipment.length ?? 0}
          self={self}
          compact={compact}
          sealedSlots={game?.sealedSlots}
          onInspect={(card) => setInspectedCard({ card, location: self ? 'Trang bị của bạn' : `Trang bị của ${playerName}` })}
        />,
        equipmentPortalTarget,
      )
      : <EquipmentPlate
          slotCards={slotCards}
          text={text}
          count={game?.equipment.length ?? 0}
          self={self}
          compact={compact}
          sealedSlots={game?.sealedSlots}
          onInspect={(card) => setInspectedCard({ card, location: self ? 'Trang bị của bạn' : `Trang bị của ${playerName}` })}
        />}

    {/* 6. MARKS AND DOM COMPATIBILITY HOOKS */}
    <PlayerStatus game={game} playerName={playerName} text={text} rawText={rawText} />
    {game?.chained && <span className="board-mark sg-mark-chained sg-visually-hidden">Đang bị xích</span>}
    {game?.faceup === false && <span className="board-mark sg-mark-faceup sg-visually-hidden">Úp mặt</span>}
    <div className="sg-photo-faction-line sg-visually-hidden">
      <span>Thế lực: {exposedKingdom && kingdom ? text(kingdom) : 'Chưa công khai'}</span>
      {phaseLabel && <span className="sg-phase-compat">Giai đoạn: {phaseLabel}</span>}
    </div>
    <div className="sg-general-compat sg-visually-hidden" aria-label="Tướng đang hiển thị">
      {mainCompat && <span>{mainCompat}</span>}
      {deputyCompat && <span>{deputyCompat}</span>}
    </div>
    {active && <span className="turn-badge sg-visually-hidden">Đang lượt</span>}
    {game?.died && <span className="dead-badge sg-visually-hidden">Đã loại</span>}
    {!game?.died && game?.hp != null && game.hp <= 0 && <span className="dead-badge sg-visually-hidden">Hấp hối</span>}
    {self && <span className="you-tag sg-visually-hidden">Bạn</span>}

    {/* 7. REAL-TIME FOCUS, SKILL CALLOUT & DAMAGE OVERLAYS */}
    {isThinking && (
      <div className="sg-photo-thinking-bar" role="progressbar" aria-label="Đang suy nghĩ" aria-valuenow={Math.round(focusProgress * 100)}>
        <div
          className="sg-photo-thinking-progress"
          style={{ width: `${Math.round(focusProgress * 100)}%` }}
        />
        <span className="sg-photo-thinking-tip">
          {focusState?.command === 'PlayCard' && (player.id < 0 || player.netState === 'robot' || player.netState === 'trust')
            ? 'Đang cân nhắc…' : focusState?.command ? `${text(focusState.command)}...` : 'Đang suy nghĩ...'}
        </span>
      </div>
    )}
    {skillCallout && (
      <div className={`sg-photo-skill-callout${skillCallout.isUlt ? ' is-ult' : ''}`} aria-hidden="true">
        <span>【{text(skillCallout.skillName)}】</span>
      </div>
    )}
    {damagePop && (
      <span key={damagePop.id} className="sg-photo-damage-pop" aria-hidden="true">-{damagePop.amount}</span>
    )}

    {inspectedCard && typeof document !== 'undefined' && (() => {
      const cardForSheet = inspectedCard.card;
      const effectiveLookup = cardForSheet.virtName && cardForSheet.virtName !== cardForSheet.name
        ? { ...cardForSheet, name: cardForSheet.virtName, trueName: cardForSheet.trueName ?? cardForSheet.name }
        : cardForSheet;
      const cat = getCardCategory(effectiveLookup);
      const suit = getSuitInfo(cardForSheet.suit, cardForSheet.color);
      const rank = formatRank(cardForSheet.number);
      const resolved = resolveCardText(effectiveLookup, text, rawText);
      const origName = cardForSheet.virtName && cardForSheet.virtName !== cardForSheet.name
        ? resolveCardText({ ...cardForSheet, virtName: undefined }, text, rawText).displayName
        : '';
      return createPortal(
        <CardDetailSheet
          isOpen
          onClose={() => setInspectedCard(null)}
          displayName={resolved.displayName}
          category={cat}
          suitInfo={suit}
          rank={rank}
          description={resolved.description}
          richDescription={resolved.richDescription}
          card={cardForSheet}
          details={buildCardNativeDetails(cardForSheet, cat, text, [
            { label: 'Vị trí', value: inspectedCard.location },
            ...(origName ? [{ label: 'Lá bài gốc', value: origName }] : []),
          ])}
        />,
        document.body,
      );
    })()}

  </article>;
}
