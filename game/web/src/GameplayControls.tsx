import { useCallback, useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useDisplayText, useRawDisplayText } from './engine/displayText';
import { choices, objectValue, yiguiSoulPicker } from './engine/gameplayInteraction';
import type { RequestInfo } from './engine/connection';
import type { GameplayItem, GameplayItemType, GameplayScene } from './store/gameplayState';
import type { RegularSkill } from './store/gameStore';
import {
  buildCardNativeDetails,
  CardDetailSheet,
  DialogCardItem,
  formatRank,
  getCardCategory,
  getSuitInfo,
  HandCardItem,
  resolveCardText,
  SelectedCardSummary,
  type CardData,
} from './HandCardItem';
import { TimerClockIcon } from './EquipIcons';
import { SkillInfoEntry } from './SkillInfo';

export type GameplayDispatch = (type: GameplayItemType, id: string | number,
  action: 'click' | 'update' | 'finish', data: unknown) => void;
export type GameplayDirect = (id: string | number, data: unknown) => void;

function ItemButton({ item, label, onClick, busy, card = false, className = '' }: {
  item: GameplayItem; label: string; onClick: () => void; busy: boolean; card?: boolean; className?: string;
}) {
  return <button className={`gameplay-choice ${card ? 'sg-card-button' : ''} ${className} ${item.selected ? 'selected' : ''}`} type="button"
    data-card-id={typeof item.id === 'number' ? item.id : undefined} aria-pressed={item.selected} disabled={busy || !item.enabled} onClick={onClick}>{label}</button>;
}

function resolveGameplaySkills(scene: GameplayScene, regularSkills: RegularSkill[]): GameplayItem[] {
  // Native SkillArea keeps every local dashboard skill visible, while the
  // request scene owns which of those skills is currently actionable. Merge
  // both sources so a passive/temporarily unavailable skill is still shown,
  // but only a Lua-created SkillButton can become enabled and clickable.
  const requestSkills = Object.values(scene.items.SkillButton);
  const requestSkillByName = new Map(requestSkills.map((item) => [String(item.id), item]));
  return [
    ...regularSkills.map((skill) => requestSkillByName.get(skill.name) ?? {
      id: skill.name, enabled: false, selected: false,
    }),
    ...requestSkills.filter((item) => !regularSkills.some((skill) => skill.name === String(item.id))),
  ];
}

/**
 * The one portrait skill rail. It is rendered beside the local seat instead
 * of being appended after the hand, so fake/prelight skills and request
 * skills never create competing vertical columns on a phone.
 */
export function GameplaySkillDock({ scene, request, regularSkills = [], busy, dispatch }: {
  scene: GameplayScene;
  request: RequestInfo;
  regularSkills?: RegularSkill[];
  busy: boolean;
  dispatch: GameplayDispatch;
}) {
  const text = useDisplayText();
  const [expired, setExpired] = useState(false);
  const skills = resolveGameplaySkills(scene, regularSkills);

  useEffect(() => {
    setExpired(false);
    if (request.expiresAt === null) return;
    const tick = () => setExpired(Date.now() >= request.expiresAt!);
    tick();
    const interval = window.setInterval(tick, 250);
    return () => window.clearInterval(interval);
  }, [request.expiresAt]);

  if (!skills.length) return null;
  const waiting = busy || expired;
  return (
    <div className="native-skill-dock gameplay-skill-dock" aria-label="Khu vực kỹ năng">
      <div className="native-skill-header sg-visually-hidden">
        <h3 className="native-skill-heading">Kỹ năng</h3>
        <span className="native-skill-hint">Chủ động / Trang bị</span>
      </div>
      <div className="gameplay-options native-skill-options">
        {skills.map((item) => (
          <SkillInfoEntry key={item.id} name={String(item.id)}><ItemButton
            item={item}
            className="sg-skill-button"
            label={text(String(item.id))}
            busy={waiting}
            onClick={() => dispatch('SkillButton', item.id, 'click', {
              selected: !item.selected,
              autoTarget: false,
            })}
          /></SkillInfoEntry>
        ))}
      </div>
    </div>
  );
}

function list(value: unknown): unknown[] { return Array.isArray(value) ? value.slice(0, 256) : []; }

function InteractionPicker({ item, dispatch, direct, busy }: {
  item: GameplayItem; dispatch: GameplayDispatch; direct: GameplayDirect; busy: boolean;
}) {
  const text = useDisplayText();
  const spec = objectValue(item.spec);
  const [single, setSingle] = useState<string>(() => {
    if (item.skill_name === '#heg__liaoye_active') return '';
    const def = spec?.default;
    return typeof def === 'string' ? def : choices(spec?.choices ?? spec?.options)[0] ?? '';
  });
  const [multiple, setMultiple] = useState<string[]>(() =>
    Array.isArray(spec?.default) ? choices(spec.default) : []);
  const [number, setNumber] = useState<number>(() =>
    typeof spec?.default === 'number' ? spec.default : typeof spec?.from === 'number' ? spec.from : 0);
  const send = (action: 'update' | 'finish', data: unknown) => dispatch('Interaction', item.id, action, data);
  const initialDefaultSent = useRef(false);
  useEffect(() => {
    // FreeKill's QML SkillCardName/SkillCombo sends the initial answer on
    // creation. Without this update, the web select displays a choice that
    // Lua has never received and Kỳ Sách cannot select its targets.
    if (!initialDefaultSent.current && !busy && item.enabled &&
      (spec?.type === 'cardname' || spec?.type === 'combo') &&
      typeof spec.default === 'string' && spec.default) {
      initialDefaultSent.current = true;
      dispatch('Interaction', item.id, 'update', spec.default);
    }
  }, [busy, dispatch, item.enabled, item.id, spec?.default, spec?.type]);
  if (!spec) return <p className="muted">Thiếu mô tả tương tác từ Lua.</p>;
  const disabled = busy || !item.enabled;
  if (spec.type === 'combo' || spec.type === 'cardname') {
    const options = choices(spec.choices);
    return <label className="gameplay-input">{spec.type === 'cardname' ? 'Chọn tên lá bài' : 'Chọn phương án'}
      <select value={options.includes(single) ? single : options[0] ?? ''} disabled={disabled || !options.length}
        onChange={(e) => { setSingle(e.target.value); send('update', e.target.value); }}>
        {options.map((v) => <option key={v} value={v}>{text(v)}</option>)}
      </select>
    </label>;
  }
  if (spec.type === 'spin') {
    const min = typeof spec.from === 'number' ? spec.from : 0;
    const max = typeof spec.to === 'number' ? spec.to : min;
    return <label className="gameplay-input">Giá trị
      <input type="number" min={min} max={max} step={1} value={number} disabled={disabled}
        onChange={(e) => {
          const next = Number(e.target.value);
          setNumber(next);
          if (Number.isInteger(next) && next >= min && next <= max) send('update', next);
        }} />
    </label>;
  }
  if (spec.type === 'checkbox' || spec.type === 'optionbox') {
    const isOption = spec.type === 'optionbox';
    const options = choices(isOption ? spec.options : spec.choices);
    const directSend = isOption && spec.direct_send === true;
    const isSingle = isOption && spec.single !== false;
    const max = typeof spec.max_num === 'number' ? spec.max_num : 256;
    return <div className="gameplay-options" aria-label="Các phương án từ Lua">
      {options.map((value) => {
        const selected = isSingle ? single === value : multiple.includes(value);
        const enabled = !disabled && (selected || multiple.length < max || isSingle);
        return <button key={value} type="button" className={`gameplay-choice ${selected ? 'selected' : ''}`}
          aria-pressed={selected} disabled={!enabled} onClick={() => {
            if (directSend) {
              direct(item.id, value);
            } else if (isSingle) {
              setSingle(value);
              send('update', value);
            } else {
              const next = selected ? multiple.filter((x) => x !== value) : [...multiple, value];
              setMultiple(next);
              send('update', next);
            }
          }}>{text(value)}</button>;
      })}
      {spec.type === 'checkbox' && spec.cancelable === true &&
        <button type="button" className="button secondary small-button" disabled={disabled}
          onClick={() => { setMultiple([]); send('update', []); }}>Bỏ chọn</button>}
    </div>;
  }
  if (spec.type === 'expandItems') {
    const values: (string | number)[] = [
      ...list(spec.ids).filter((v): v is number => typeof v === 'number'),
      ...choices(spec.card_names),
    ];
    return <div className="gameplay-options">{values.map((value, index) =>
      <button type="button" key={`${typeof value}-${value}`} className="gameplay-choice"
        data-option-id={value} disabled={disabled} onClick={() => send('update', value)}>
        {typeof value === 'string' ? text(value) : `Lá bài ${index + 1}`}</button>)}</div>;
  }
  const soulPicker = yiguiSoulPicker(item);
  if (soulPicker) {
    return <div className="gameplay-options" role="group" aria-label="Chọn Hồn cho Dịch Quỷ">
      {soulPicker.souls.map((soul) => {
        const selected = single === soul && soulPicker.available.includes(soul);
        return <button key={soul} type="button" className={`gameplay-choice ${selected ? 'selected' : ''}`}
          aria-pressed={selected} disabled={disabled || !soulPicker.available.includes(soul)}
          onClick={() => {
            if (selected) return;
            setSingle(soul);
            send('update', soul);
          }}>{text(soul)}</button>;
      })}
    </div>;
  }
  if (spec.type === 'ToBeDecided') {
    const refresh = objectValue(item.refresh_data);
    const option = objectValue(refresh?.optionBox);
    const enabledIds = Array.isArray(refresh?.enabled_ids) ? refresh.enabled_ids : null;
    const pendings = Array.isArray(refresh?.pendings) ? refresh.pendings : [];
    return <div className="gameplay-interaction-detail">
      {option && <div className="gameplay-options">
        {choices(option.options).map((value) => <button type="button" className="gameplay-choice"
          key={value} disabled={disabled} onClick={() => {
            if (option.direct_send === true) {
              direct(item.id, { option: value, autoTarget: false });
            } else send('update', { elemType: 'OptionBox', option: value, autoTarget: false });
          }}>{text(value)}</button>)}
        {option.cancelable === true && <button type="button" className="button secondary small-button"
          disabled={disabled} onClick={() => send('update', {
            elemType: 'OptionBox', option: 'Cancel', autoTarget: false,
          })}>Hủy phương án</button>}
      </div>}
      {list(refresh?.expandItems).length > 0 && <div className="gameplay-options">
        {list(refresh?.expandItems).map((raw, index) => {
          const row = objectValue(raw);
          if (!row || (typeof row.cid !== 'number' && typeof row.cid !== 'string') ||
            typeof row.name !== 'string') return null;
          const prop = objectValue(row.prop);
          const cardName = typeof prop?.name === 'string' ? prop.name : row.name;
          const suit = typeof prop?.suit === 'number' || typeof prop?.suit === 'string' ? prop.suit : undefined;
          const number = typeof prop?.number === 'number' ? prop.number : undefined;
          const footnote = typeof prop?.footnote === 'string' ? prop.footnote : typeof row.footnote === 'string' ? row.footnote : undefined;
          const expandCard: CardData = {
            name: cardName,
            ...(typeof prop?.trueName === 'string' ? { trueName: prop.trueName } : {}),
            ...(typeof suit === 'number' ? { suit } : {}),
            ...(number !== undefined ? { number } : {}),
            ...(prop?.color === 'red' || prop?.color === 'black' || prop?.color === 'nocolor' ? { color: prop.color } : {}),
            ...(prop?.type === 'basic' || prop?.type === 'trick' || prop?.type === 'equip' ? { type: prop.type } : {}),
            ...(typeof prop?.subtype === 'string' ? { subtype: prop.subtype } : {}),
            ...(typeof prop?.range === 'number' ? { range: prop.range } : {}),
            ...(typeof prop?.uiName === 'string' ? { uiName: prop.uiName } : {}),
            ...(typeof prop?.extension === 'string' ? { extension: prop.extension } : {}),
            ...(typeof prop?.picName === 'string' ? { picName: prop.picName } : {}),
            ...(typeof prop?.virtName === 'string' ? { virtName: prop.virtName } : {}),
            ...(footnote ? { footnote } : {}),
          };
          return <DialogCardItem key={`${index}-${row.cid}`}
            card={expandCard}
            name={cardName}
            suit={suit}
            number={number}
            footnote={footnote}
            selected={pendings.includes(row.cid)}
            disabled={disabled || (enabledIds !== null && !enabledIds.includes(row.cid))}
            onClick={() => send('update', {
              elemType: 'ExpandItem', cid: row.cid, name: row.name, autoTarget: false,
            })} />;
        })}
      </div>}
      {!option && !list(refresh?.expandItems).length && <p className="muted">Đang chờ lựa chọn do Lua cung cấp.</p>}
    </div>;
  }
  return <p className="notice" role="status">Tương tác “{String(spec.type ?? 'không rõ')}” yêu cầu giao diện đặc biệt chưa được hỗ trợ.</p>;
}

export type SortMode = 'default' | 'type' | 'suit' | 'number';

/**
 * Mirrors upstream FreeKill DashboardModel.qml:27-103 hand card sorting:
 * - FreeKill suit order: Spade(1) < Club(2) < Heart(3) < Diamond(4) < NoSuit(5)
 * - FreeKill type/subtype order: Basic < Trick < DelayedTrick < Weapon < Armor < DefensiveRide < OffensiveRide < Treasure
 */
export function sortHandcards(cards: GameplayItem[], mode: SortMode): GameplayItem[] {
  if (mode === 'default') return cards;
  // Canonical FreeKill suit enum: Card.Spade=1, Card.Club=2, Card.Heart=3, Card.Diamond=4, Card.NoSuit=5
  const suitRank = (suit: number | string | undefined): number => {
    if (suit === 1 || suit === 2 || suit === 3 || suit === 4) return suit;
    if (typeof suit === 'string') {
      return ({ spade: 1, club: 2, heart: 3, diamond: 4, '1': 1, '2': 2, '3': 3, '4': 4 } as Record<string, number>)[suit.trim().toLowerCase()] ?? 5;
    }
    return 5;
  };
  const subtypeRank = (card: CardData): number => {
    const cat = getCardCategory(card);
    if (cat.typeKey === 'basic') return 1;
    if (cat.typeKey === 'trick') return 2;
    if (cat.typeKey === 'delayed') return 3;
    if (cat.subtype === 'weapon') return 4;
    if (cat.subtype === 'armor') return 5;
    if (cat.subtype === 'defensive_ride') return 6;
    if (cat.subtype === 'offensive_ride') return 7;
    if (cat.subtype === 'treasure') return 8;
    if (cat.typeKey === 'equip') return 9;
    return 10;
  };
  const nameKey = (card: CardData): string => card.trueName || card.name || '';
  const numVal = (card: CardData): number => (typeof card.number === 'number' && card.number > 0 ? card.number : 99);

  return [...cards].sort((a, b) => {
    const dataA = objectValue(a.card) as CardData | null;
    const dataB = objectValue(b.card) as CardData | null;
    if (!dataA || !dataB) return 0;

    if (mode === 'type') {
      const orderDiff = subtypeRank(dataA) - subtypeRank(dataB);
      if (orderDiff !== 0) return orderDiff;
      const nameDiff = nameKey(dataA).localeCompare(nameKey(dataB));
      if (nameDiff !== 0) return nameDiff;
      const suitDiff = suitRank(dataA.suit) - suitRank(dataB.suit);
      if (suitDiff !== 0) return suitDiff;
      return numVal(dataA) - numVal(dataB);
    }
    if (mode === 'suit') {
      const suitDiff = suitRank(dataA.suit) - suitRank(dataB.suit);
      if (suitDiff !== 0) return suitDiff;
      const numDiff = numVal(dataA) - numVal(dataB);
      if (numDiff !== 0) return numDiff;
      return subtypeRank(dataA) - subtypeRank(dataB);
    }
    if (mode === 'number') {
      const numDiff = numVal(dataA) - numVal(dataB);
      if (numDiff !== 0) return numDiff;
      const suitDiff = suitRank(dataA.suit) - suitRank(dataB.suit);
      if (suitDiff !== 0) return suitDiff;
      return nameKey(dataA).localeCompare(nameKey(dataB));
    }
    return 0;
  });
}

/**
 * Keep the 250ms countdown repaint local to the timer HUD.  Repainting the
 * whole gameplay dashboard also repaints every hand card and can make a
 * horizontally scrolling mobile hand feel sticky.  The parent is notified
 * once at expiry so its disabled state still follows the request lifecycle.
 */
function RequestTimer({ request, onExpired, prompt }: {
  request: RequestInfo;
  onExpired: () => void;
  prompt: ReactNode;
}) {
  const expiresAt = request.expiresAt;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (expiresAt === null) return;
    let interval: number | null = null;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= expiresAt) {
        onExpired();
        if (interval !== null) window.clearInterval(interval);
      }
    };
    tick();
    if (Date.now() < expiresAt) interval = window.setInterval(tick, 250);
    return () => {
      if (interval !== null) window.clearInterval(interval);
    };
  }, [expiresAt, onExpired]);

  if (expiresAt === null) return null;
  const totalDuration = request.timeout > 0
    ? request.timeout * 1000
    : Math.max(1000, expiresAt - request.receivedAt);
  const remainingMs = Math.max(0, expiresAt - now);
  const progressPercent = totalDuration > 0
    ? Math.min(100, Math.max(0, (remainingMs / totalDuration) * 100))
    : 100;

  return (
    <>
      <div
        className="sg-timer-track"
        role="progressbar"
        aria-valuenow={Math.round(progressPercent)}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className={`sg-timer-fill${progressPercent < 30 ? ' urgent' : ''}`}
          style={{ width: `${progressPercent}%` }}
        />
      </div>
      {prompt && (
        <p className="gameplay-prompt" aria-label={String(prompt)} title={String(prompt)}>
          <span className="sg-prompt-copy">{prompt}</span>
          {remainingMs > 0 && (
            <span className="sg-timer-number" role="timer" aria-label={`Còn ${Math.ceil(remainingMs / 1000)} giây`}>
              &nbsp;(<TimerClockIcon className="sg-timer-clock-icon" /> {Math.ceil(remainingMs / 1000)}s)
            </span>
          )}
        </p>
      )}
    </>
  );
}

export function GameplayControls({ scene, request, busy, dispatch, direct, toggleTrust, trusting, emptyGroup }: {
  scene: GameplayScene; request: RequestInfo; busy: boolean;
  regularSkills?: RegularSkill[];
  dispatch: GameplayDispatch; direct: GameplayDirect;
  toggleTrust?: () => void;
  trusting?: boolean;
  emptyGroup?: boolean;
}) {
  const text = useDisplayText();
  const rawText = useRawDisplayText();
  const cards = Object.values(scene.items.CardItem);
  const specials = Object.values(scene.items.SpecialSkills);
  const interactions = Object.values(scene.items.Interaction);
  const buttons = Object.values(scene.items.Button);
  const [inspectedCardId, setInspectedCardId] = useState<string | number | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [expiredByTimer, setExpiredByTimer] = useState(false);
  const markExpired = useCallback(() => setExpiredByTimer(true), []);
  const disabledPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancelDisabledPress = useCallback(() => {
    if (disabledPressTimerRef.current !== null) {
      clearTimeout(disabledPressTimerRef.current);
      disabledPressTimerRef.current = null;
    }
  }, []);
  useEffect(() => () => cancelDisabledPress(), [cancelDisabledPress]);

  const hitDisabledCardId = (container: HTMLElement, clientX: number, clientY: number): number | null => {
    const buttonsInFan = [...container.querySelectorAll<HTMLButtonElement>('.sg-card-button[data-card-id]:disabled')];
    for (let i = buttonsInFan.length - 1; i >= 0; i -= 1) {
      const rect = buttonsInFan[i].getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom) {
        const parsed = Number(buttonsInFan[i].dataset.cardId);
        if (Number.isInteger(parsed)) return parsed;
      }
    }
    return null;
  };

  const handleFanContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    const hitId = hitDisabledCardId(event.currentTarget, event.clientX, event.clientY);
    if (hitId !== null) {
      event.preventDefault();
      setInspectedCardId(hitId);
    }
  };

  const handleFanPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const hitId = hitDisabledCardId(event.currentTarget, event.clientX, event.clientY);
    if (hitId === null) return;
    cancelDisabledPress();
    disabledPressTimerRef.current = setTimeout(() => {
      disabledPressTimerRef.current = null;
      setInspectedCardId(hitId);
    }, 550);
  };

  const displayCards = sortHandcards(cards, sortMode);
  const selectedCard = cards.find((item) => item.selected) ?? null;
  const inspectedCard = inspectedCardId === null
    ? null
    : cards.find((item) => item.id === inspectedCardId) ?? null;
  const inspectedData = objectValue(inspectedCard?.card) as CardData | null;
  const inspectedCategory = getCardCategory(inspectedData ?? undefined);
  const inspectedSuit = getSuitInfo(inspectedData?.suit, inspectedData?.color);
  const inspectedRank = formatRank(inspectedData?.number);
  const inspectedText = resolveCardText(inspectedData ?? undefined, text, rawText);
  const inspectedProhibit = inspectedCard && !inspectedCard.enabled
    ? (inspectedCard.prohibitReason || inspectedCard.disabledReason)
    : undefined;
  const disabledReasons = [...new Set(cards.filter((item) => !item.enabled && item.disabledReason)
    .map((item) => item.disabledReason!))];
  const expired = expiredByTimer || (request.expiresAt !== null && Date.now() >= request.expiresAt);
  const waiting = busy || expired;

  return (
    <section className="gameplay-controls sg-gameplay-controls" aria-label="Điều khiển lượt chơi">
      {/* 1. Floating Controls HUD (Prompt, ProgressBar, Action Buttons) */}
      <div className="sg-floating-controls-hud" aria-label="Bảng thao tác nổi">
        <div className="gameplay-control-heading sg-control-prompt-bar">
          <div className="sg-control-header-row sg-visually-hidden">
            <strong>Thao tác trong lượt</strong>
          </div>
          {request.timeout > 0 && request.expiresAt ? (
            <RequestTimer
              request={request}
              onExpired={markExpired}
              prompt={scene.prompt ? text(scene.prompt) : null}
            />
          ) : scene.prompt ? (
            <p className="gameplay-prompt" aria-label={text(scene.prompt)} title={text(scene.prompt)}>
              <span className="sg-prompt-copy">{text(scene.prompt)}</span>
            </p>
          ) : null}
        </div>

        {!!disabledReasons.length && (
          <div className="sg-disabled-reasons" aria-label="Lý do không thể sử dụng bài">
            <details className="sg-disabled-reason">
              <summary title={disabledReasons.map((reason) => text(reason)).join('\n')}>
                <span className="sg-disabled-reason-label">
                  {disabledReasons[0] === '#web-peach-battle-new'
                    ? 'Quyết chiến mới: Đào không thể hồi máu'
                    : disabledReasons[0] === '#web-peach-battle-old'
                      ? 'Quyết chiến cũ: Đào không thể hồi máu'
                      : text(disabledReasons[0])}
                  {disabledReasons.length > 1 ? ` (+${disabledReasons.length - 1})` : ''}
                </span>
                <span className="sg-disabled-reason-more">Chi tiết</span>
              </summary>
              <div className="sg-disabled-reason-detail">
                {disabledReasons.map((reason) => <p key={reason}>{text(reason)}</p>)}
              </div>
            </details>
          </div>
        )}

        {selectedCard && (
          <SelectedCardSummary
            item={selectedCard}
            onInspect={() => setInspectedCardId(selectedCard.id)}
          />
        )}

        {/* Dải nút thao tác nổi (Action Row: OK, Cancel, End) */}
        {!!buttons.length && (
          <div className="gameplay-actions sg-action-bar" aria-label="Các nút hành động">
            {(['OK', 'Cancel', 'End'] as const).map((id) => {
              const item = scene.items.Button[id];
              if (!item) return null;
              const isOk = id === 'OK';
              const isCancel = id === 'Cancel';
              const btnClass = isOk
                ? 'primary sg-btn-ok'
                : isCancel
                ? 'secondary sg-btn-cancel'
                : 'secondary sg-btn-end';
              const label = isOk ? 'Xác nhận' : isCancel ? 'Hủy' : 'Kết thúc lượt';
              return (
                <button
                  key={id}
                  type="button"
                  className={`button ${btnClass}`}
                  disabled={waiting || !item.enabled}
                  onClick={() => dispatch('Button', id, 'click', null)}
                >
                  {label}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. Cột công cụ & sắp xếp bài bên tay trái */}
      <div className="sg-dashboard-left-tools" aria-label="Công cụ và sắp xếp bài">
        {toggleTrust && (
          <button
            type="button"
            className={`button small-button secondary sg-tool-btn${trusting ? ' active' : ''}`}
            onClick={toggleTrust}
            title={trusting ? 'Hủy BOT chơi hộ' : 'Bật BOT chơi hộ'}
          >
            {trusting ? 'Hủy ủy thác' : 'Ủy thác'}
          </button>
        )}
        <button
          type="button"
          className="button small-button secondary sg-tool-btn sg-sort-btn"
          onClick={() => {
            const nextMode: SortMode = sortMode === 'default' ? 'type' : sortMode === 'type' ? 'suit' : sortMode === 'suit' ? 'number' : 'default';
            setSortMode(nextMode);
          }}
          title="Đổi cách sắp xếp bài trên tay (Mặc định / Loại / Chất / Điểm)"
        >
          Sắp xếp{sortMode !== 'default' ? `: ${sortMode === 'type' ? 'Loại' : sortMode === 'suit' ? 'Chất' : 'Điểm'}` : ''}
        </button>
      </div>

      {/* 3. Dải bài trên tay 130px chuẩn FreeKill HandcardArea */}
      {!!cards.length && (
        <div className="gameplay-card-section">
          <div className="gameplay-card-heading sg-visually-hidden">
            <div className="sg-hand-heading-left">
              <h3>Lá bài có thể chọn</h3>
              <span className="sg-hand-count" aria-label={`${cards.length} lá bài trên tay`}>
                {cards.length} lá
              </span>
            </div>
          </div>
          <div
            className={`gameplay-options gameplay-hand sg-hand-fan${cards.length > 4 ? ' sg-hand-overlap' : ''}`}
            data-card-count={cards.length}
            aria-label={`Bài trên tay, ${cards.length} lá. Cuộn ngang để xem thêm.`}
            onContextMenu={handleFanContextMenu}
            onPointerDown={handleFanPointerDown}
            onPointerUp={cancelDisabledPress}
            onPointerCancel={cancelDisabledPress}
            onPointerLeave={cancelDisabledPress}
          >
            {displayCards.map((item, index) => (
              <HandCardItem
                key={item.id}
                item={item}
                index={index}
                totalCards={cards.length}
                busy={waiting}
                onLongPress={() => setInspectedCardId(item.id)}
                onClick={() => dispatch('CardItem', item.id, 'click', { selected: !item.selected })}
              />
            ))}
          </div>
          {cards.length > 4 && (
            <p className="sg-hand-scroll-hint" role="status">
              Vuốt ngang để xem đủ {cards.length} lá bài trên tay
            </p>
          )}
        </div>
      )}

      {/* 4. Tương tác đặc biệt SpecialSkills & InteractionPicker */}
      {(specials.some((item) => item.skills?.length) || interactions.length > 0) && (
        <details className="sg-inline-choice-dock" open>
          <summary>Cách dùng bài / Tương tác</summary>
          <div className="sg-inline-choice-content">
            {specials.filter((item) => item.skills?.length).map((item) => (
              <div key={item.id} className="sg-inline-choice-group">
                <h3>Cách sử dụng lá bài</h3>
                <div className="gameplay-options">
                  {item.skills?.map((skill) => (
                    <button
                      key={skill}
                      type="button"
                      className="gameplay-choice"
                      disabled={waiting || !item.enabled}
                      onClick={() => dispatch('SpecialSkills', item.id, 'click', skill)}
                    >
                      {skill === '_normal_use' ? 'Sử dụng thông thường' : text(skill)}
                    </button>
                  ))}
                </div>
              </div>
            ))}
            {interactions.map((item) => (
              <div key={item.id} className="sg-inline-choice-group">
                <h3>Tương tác kỹ năng{item.skill_name ? `: ${text(item.skill_name)}` : ''}</h3>
                <InteractionPicker key={`${request.requestId}:${item.skill_name ?? ''}:${item.id}`}
                  item={item} dispatch={dispatch} direct={direct} busy={waiting} />
                {emptyGroup && item.skill_name === '#heg__liaoye_active' && <p role="status">Không có mục tiêu</p>}
              </div>
            ))}
          </div>
        </details>
      )}

      {expired && <p className="notice error-notice">Yêu cầu đã hết thời gian.</p>}

      {inspectedCard && (
        typeof document !== 'undefined' ? createPortal(
          <CardDetailSheet
            isOpen={true}
            onClose={() => setInspectedCardId(null)}
            displayName={inspectedText.displayName}
            category={inspectedCategory}
            suitInfo={inspectedSuit}
            rank={inspectedRank}
            description={inspectedText.description}
            richDescription={inspectedText.richDescription}
            card={inspectedData ?? undefined}
            prohibitReason={inspectedProhibit}
            details={buildCardNativeDetails(inspectedData ?? undefined, inspectedCategory, text, [], inspectedProhibit)}
          />,
          document.body,
        ) : (
          <CardDetailSheet
            isOpen={true}
            onClose={() => setInspectedCardId(null)}
            displayName={inspectedText.displayName}
            category={inspectedCategory}
            suitInfo={inspectedSuit}
            rank={inspectedRank}
            description={inspectedText.description}
            richDescription={inspectedText.richDescription}
            card={inspectedData ?? undefined}
            prohibitReason={inspectedProhibit}
            details={buildCardNativeDetails(inspectedData ?? undefined, inspectedCategory, text, [], inspectedProhibit)}
          />
        )
      )}
    </section>
  );
}
