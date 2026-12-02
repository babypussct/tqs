import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { localizedGameLog, useDisplayText } from './engine/displayText';
import type { BoardEquipment } from './store/boardState';
import { useGameStore } from './store/gameStore';
import { GameplayControls, GameplaySkillDock, type GameplayDispatch, type GameplayDirect } from './GameplayControls';
import { GAMEPLAY_REQUESTS } from './store/gameplayState';
import PlayerPhotoPanel from './PlayerPhotoPanel';
import { IdleHandCard, PublicPileCardPreview, ResolvingCardView } from './HandCardItem';
import FakeSkillDock from './FakeSkillDock';
import RegularSkillDock from './RegularSkillDock';
import { ToolbarBotIcon, ToolbarExitIcon } from './EquipIcons';
import type { RegularSkill } from './store/gameStore';
import {
  deriveSeatViewModels,
  getDeterministicSeatPosition,
  getOpponentPosition,
} from './store/seatLayout';
import TargetingOverlay from './TargetingOverlay';
import CardVfxOverlay from './CardVfxOverlay';
import BattleMusicControl from './BattleMusicControl';
import { useCardVfx, type CardAssetHint } from './store/cardVfxState';

function BoardNotice({ notice }: { notice: { text: string } }) {
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  return visible && <p className="sg-board-notice" role="status">{localizedGameLog(notice.text)}</p>;
}

function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(query).matches : false
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    // A viewport can change between the render that initialized state and
    // this effect's subscription (notably during responsive navigation).
    // Read the current value once so we never strand desktop-only content.
    onChange();
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}

export { getDeterministicSeatPosition, getOpponentPosition };

export default function GameBoardScreen({ leave, busy, dispatch, direct, toggleTrust, prelightSkill, regularSkills = [], getGeneralSkills, getSkillAudioExtension, nativeAudioEvents = false }: {
  leave: () => void; busy: boolean; dispatch: GameplayDispatch; direct: GameplayDirect;
  toggleTrust?: () => void; prelightSkill: (skillName: string, prelight: boolean) => void;
  regularSkills?: RegularSkill[]; getGeneralSkills?: (name: string) => string[]; getSkillAudioExtension?: (name: string) => string; nativeAudioEvents?: boolean;
}) {
  const { players, board, ownId, roomName, gameplay, pendingRequest, fakeSkills, nativeVfxEvents } = useGameStore(useShallow((s) => ({
    players: s.players, board: s.board, ownId: s.ownId, roomName: s.roomName, gameplay: s.gameplay,
    pendingRequest: s.pendingRequest, fakeSkills: s.fakeSkills, nativeVfxEvents: s.nativeVfxEvents,
  })));
  const text = useDisplayText();
  const isMobilePortrait = useMediaQuery('(max-width: 600px) and (orientation: portrait)');
  const isMobileLandscape = useMediaQuery('(orientation: landscape) and (max-height: 520px)');
  const isCompactWidth = useMediaQuery('(max-width: 600px)');
  const isPortrait = useMediaQuery('(orientation: portrait)');
  const isMobile = isMobilePortrait || isMobileLandscape || isCompactWidth;
  const isDesktopEquipment = useMediaQuery('(min-width: 900px) and (min-height: 521px)');
  const [desktopEquipmentHost, setDesktopEquipmentHost] = useState<HTMLDivElement | null>(null);
  const [showLogs, setShowLogs] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const toolsRef = useRef<HTMLElement>(null);
  const logPanelRef = useRef<HTMLElement>(null);
  const [followLogs, setFollowLogs] = useState(true);
  useEffect(() => {
    if (!showTools && !showLogs) return;
    const dismiss = (event: PointerEvent) => {
      // Music settings live in a body portal; interacting with them must
      // not close the parent utility panel or hide its settings button.
      const target = event.target as Element | null;
      if (target?.closest?.('.battle-music-popover')) return;
      if (showTools && !toolsRef.current?.contains(event.target as Node)) {
        setShowTools(false);
      }
      if (showLogs) {
        const clickedInsideLogs = logPanelRef.current?.contains(event.target as Node);
        const clickedLogToggle = target?.closest?.('.sg-toolbar-log-toggle');
        if (!clickedInsideLogs && !clickedLogToggle) {
          setShowLogs(false);
        }
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (showTools) {
          setShowTools(false);
          toolsRef.current?.querySelector<HTMLButtonElement>('.board-tools-toggle')?.focus();
        } else if (showLogs) {
          setShowLogs(false);
          toolsRef.current?.querySelector<HTMLButtonElement>('.sg-toolbar-log-toggle')?.focus();
        }
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, [showTools, showLogs]);
  const [temporaryTableCards, setTemporaryTableCards] = useState<
    { eventKey: string; index: number; card: BoardEquipment; kind: 'virtual' | 'discard' }[]
  >([]);
  const shownTableRevealKeys = useRef(new Set<string>());
  const tableCardsPendingVanish = useRef(new Set<string>());
  // TablePile.qml's triggeredOnStart timer immediately enters its first
  // 1500ms phase, then alternates capture / mark / vanish at each tick.
  const tableVanishPhase = useRef(true);
  const lastTableReveal = useRef(0);
  const lastDiscardReveal = useRef(0);
  const cardAssetHints = useMemo<Readonly<Record<string, CardAssetHint>>>(() => {
    const hints: Record<string, CardAssetHint | null> = {};
    const add = (card: { name?: string; extension?: string; picName?: string }) => {
      if (!card.name || (!card.extension && !card.picName)) return;
      const next: CardAssetHint = {
        extension: card.extension,
        picName: card.picName,
      };
      const current = hints[card.name];
      if (current === null) return;
      if (current && ((current.extension && next.extension && current.extension !== next.extension) ||
        (current.picName && next.picName && current.picName !== next.picName))) {
        hints[card.name] = null;
        return;
      }
      hints[card.name] = { ...current, ...next };
    };
    board.processingCards.forEach(add);
    board.virtualCards.forEach(add);
    if (board.topDiscardCard) add(board.topDiscardCard);
    board.selfHandCards.forEach(add);
    Object.values(board.player).forEach((player) => {
      player.equipment.forEach(add);
      player.delayedTricks.forEach(add);
    });
    return Object.fromEntries(Object.entries(hints).filter((entry): entry is [string, CardAssetHint] => entry[1] !== null));
  }, [board.processingCards, board.virtualCards, board.topDiscardCard, board.selfHandCards, board.player]);
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (tableVanishPhase.current) {
        // This is TablePile's toVanish branch: retire the previous cohort,
        // then stage every newly shown card for the next full two-phase cycle.
        const retiring = tableCardsPendingVanish.current;
        if (retiring.size) {
          setTemporaryTableCards((old) => old.filter((item) => !retiring.has(item.eventKey)));
          for (const key of retiring) shownTableRevealKeys.current.delete(key);
        }
        tableCardsPendingVanish.current = new Set(shownTableRevealKeys.current);
      }
      tableVanishPhase.current = !tableVanishPhase.current;
    }, 1500);
    return () => window.clearInterval(interval);
  }, []);
  useEffect(() => {
    if (!board.virtualSequence && !board.discardSequence) {
      shownTableRevealKeys.current.clear();
      tableCardsPendingVanish.current.clear();
      tableVanishPhase.current = true;
      lastTableReveal.current = 0;
      lastDiscardReveal.current = 0;
      setTemporaryTableCards([]);
      return;
    }
    // TablePile.qml keeps discarded and virtual cards for a repeating 1500ms
    // two-phase vanish timer. Process *all* events since the previous render:
    // React may batch several native callbacks into a single commit.
    const incoming = [
      ...board.virtualReveals.filter((item) => item.sequence > lastTableReveal.current)
        .map((item) => ({ ...item, eventKey: `virtual-${item.sequence}`, kind: 'virtual' as const })),
      ...board.discardReveals.filter((item) => item.sequence > lastDiscardReveal.current)
        .map((item) => ({ ...item, eventKey: `discard-${item.sequence}`, kind: 'discard' as const })),
    ];
    lastTableReveal.current = board.virtualSequence;
    lastDiscardReveal.current = board.discardSequence;
    if (incoming.length === 0) return;
    for (const { eventKey } of incoming) shownTableRevealKeys.current.add(eventKey);
    setTemporaryTableCards((old) => [...old, ...incoming.flatMap(({ eventKey, kind, cards }) =>
      cards.map((card, index) => ({ eventKey, kind, index, card })))].slice(-200));
  }, [board.virtualSequence, board.virtualReveals, board.discardSequence, board.discardReveals]);
  const logList = useRef<HTMLOListElement>(null);
  const userScrollUntil = useRef(0);
  const seatProfile = Math.min(10, Math.max(2, board.seats.length || 2));
  useLayoutEffect(() => {
    if (showLogs && followLogs && logList.current) logList.current.scrollTop = logList.current.scrollHeight;
  }, [showLogs, followLogs, board.logs.length]);
  useLayoutEffect(() => {
    if (!showLogs || !followLogs || !logList.current) return;
    const element = logList.current;
    const follow = () => { element.scrollTop = element.scrollHeight; };
    let frame = 0;
    const followAfterLayout = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(follow);
    };
    const observer = new ResizeObserver(followAfterLayout);
    observer.observe(element);
    // Width changes can reflow every log line without changing this fixed-height list.
    // Schedule after the browser has applied the new layout, including orientation changes.
    window.addEventListener('resize', followAfterLayout);
    followAfterLayout();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', followAfterLayout);
    };
  }, [showLogs, followLogs]);
  const markUserScroll = () => { userScrollUntil.current = performance.now() + 1500; };
  const byId = new Map(players.map((p) => [p.id, p]));
  const self = ownId == null ? null : byId.get(ownId);
  const trusting = self?.netState === 'trust';
  const gameplayActive = !trusting && pendingRequest !== null && GAMEPLAY_REQUESTS.has(pendingRequest.command);
  const requestExpired = pendingRequest?.expiresAt != null && Date.now() >= pendingRequest.expiresAt;
  const liaoyeIds = gameplayActive && !requestExpired ? pendingRequest.liaoyeSelectedIds : undefined;
  const [preview, setPreview] = useState<{ request: typeof pendingRequest; group: 'chosen' | 'unchosen' } | null>(null);
  const groupFor = (id: number) => !liaoyeIds || id === ownId || board.player[id]?.died ? undefined
    : liaoyeIds.includes(id) ? 'chosen' : 'unchosen';
  const previewGroup = liaoyeIds && preview?.request === pendingRequest ? preview.group : undefined;
  const emptyGroup = previewGroup !== undefined && !board.seats.some((id) => groupFor(id) === previewGroup);
  const dispatchGameplay: GameplayDispatch = (kind, id, action, data) => {
    dispatch(kind, id, action, data);
    if (liaoyeIds && kind === 'Interaction' && action === 'update') {
      if (data === 'heg__liaoye_chosen') setPreview({ request: pendingRequest, group: 'chosen' });
      if (data === 'heg__liaoye_unchosen') setPreview({ request: pendingRequest, group: 'unchosen' });
    }
  };
  const targetFor = (id: number) => gameplayActive ? gameplay.items.Photo[String(id)] : undefined;
  const chooseTarget = (id: number) => {
    const item = targetFor(id);
    if (item) dispatch('Photo', item.id, 'click', { selected: !item.selected });
  };

  const boardMainRef = useRef<HTMLDivElement>(null);
  const {
    flyingCards,
    impacts,
    avatarReactions,
    damagePops,
    activeTargetIndicators,
    skillCallouts,
    onFlyingCardDone,
    onImpactDone,
    processGameLogs,
    processNativeEvents,
  } = useCardVfx();

  useEffect(() => {
    processGameLogs(board.logs, cardAssetHints);
  }, [board.logs, cardAssetHints, processGameLogs]);

  useEffect(() => {
    processNativeEvents(nativeVfxEvents, board.player, getSkillAudioExtension, !nativeAudioEvents);
  }, [nativeVfxEvents, processNativeEvents, board.player, getSkillAudioExtension, nativeAudioEvents]);

  const { selfSeat, opponentSeats } = deriveSeatViewModels({
    boardSeats: board.seats,
    playerIds: players.map((p) => p.id),
    ownId,
    boardPlayers: board.player,
    gameplayActive,
    targetItems: gameplay.items.Photo,
    isMobile,
    isPortrait,
  });

  return (
    <section className="game-board sg-game-board" aria-labelledby="board-title">
      <header className={`board-toolbar${board.recentActions.length ? ' has-recent-actions' : ''}`} ref={toolsRef}>
        <h2 id="board-title" className="sg-visually-hidden">{roomName || 'Trận đấu'}</h2>
        {board.recentActions.length > 0 && <ol className="board-recent-actions" aria-label="Nước đi gần nhất" aria-live="polite" aria-relevant="additions">
          {board.recentActions.map((action) => {
            const label = localizedGameLog(action.text);
            return <li key={action.id} title={label}>{label}</li>;
          })}
        </ol>}
        <button type="button" className="button secondary board-tools-toggle"
          aria-label="Tùy chọn trận đấu" aria-controls="board-tools-panel" aria-expanded={showTools}
          title="Tùy chọn trận đấu" onClick={() => { setShowLogs(false); setShowTools((open) => !open); }}>
          <span aria-hidden="true">☰</span>
        </button>
        <button type="button" className="button secondary sg-toolbar-action sg-toolbar-log-toggle"
          aria-controls="board-log-panel" aria-expanded={showLogs}
          aria-label={showLogs ? 'Ẩn lịch sử' : 'Lịch sử'}
          title={showLogs ? 'Thu gọn nhật ký trận đấu' : 'Mở nhật ký trận đấu'}
          onClick={() => { setShowTools(false); setShowLogs((open) => !open); }}>
          <span className="sg-toolbar-action-icon" aria-hidden="true">☷</span>
          <span className="sg-toolbar-action-label">Nhật ký</span>
        </button>
        <div id="board-tools-panel" className="board-tools-panel" hidden={!showTools}>
          <div className="board-tools-room-name" title={roomName || 'Trận đấu'}>{roomName || 'Trận đấu'}</div>
          <div className="board-tools-actions">
            <BattleMusicControl />
            {toggleTrust && <button className="button secondary sg-toolbar-action" type="button" disabled={busy}
              onClick={() => { setShowTools(false); toggleTrust(); }}
              aria-label={trusting ? 'Tự chơi lại' : 'BOT chơi hộ'} title={trusting ? 'Tự chơi lại' : 'BOT chơi hộ'}
              aria-pressed={trusting}>
              <span className="sg-toolbar-action-icon"><ToolbarBotIcon /></span>
              <span className="sg-toolbar-action-label">{trusting ? 'Tự chơi lại' : 'BOT chơi hộ'}</span>
            </button>}
            <button className="button secondary sg-toolbar-action" type="button" disabled={busy}
              onClick={() => { setShowTools(false); leave(); }}
              aria-label="Rời trận" title="Rời trận">
              <span className="sg-toolbar-action-icon"><ToolbarExitIcon /></span>
              <span className="sg-toolbar-action-label">Rời trận</span>
            </button>
          </div>
        </div>
      </header>
      {trusting && (
        <button
          type="button"
          className="board-trust-status board-trust-clickable"
          disabled={busy}
          onClick={toggleTrust}
          title="Bấm để hủy BOT chơi hộ và tự chơi lại ngay lập tức."
          aria-label="BOT đang chơi hộ. Chạm để tự chơi lại."
        >
          <span aria-hidden="true">🤖 </span>BOT đang chơi hộ · Chạm để tự chơi lại
        </button>
      )}
      <div className={`board-layout ${showLogs ? 'has-logs-open' : 'logs-collapsed'}`}>
        <section id="board-log-panel" ref={logPanelRef} className="board-log-panel sg-board-log-panel" aria-label="Nhật ký trận đấu" aria-hidden={!showLogs}>
          <div className="board-log-heading">
            <strong>Nhật ký trận đấu ({board.logs.length})</strong>
            <button type="button" className="button small-button secondary" aria-expanded={showLogs}
              aria-label={showLogs ? 'Thu gọn' : 'Xem nhật ký'}
              title={showLogs ? 'Thu gọn nhật ký trận đấu' : 'Mở nhật ký trận đấu'}
              onClick={() => setShowLogs(!showLogs)}>{showLogs ? 'Thu gọn' : 'Mở'}</button>
          </div>
          {showLogs && <>
            <ol className="board-logs" ref={logList} aria-label="Các diễn biến trận đấu"
              onWheel={(event) => { if (event.deltaY < 0) markUserScroll(); }}
              onTouchMove={markUserScroll}
              onPointerDown={(event) => {
                const node = event.currentTarget;
                // Clicking or selecting text in the log is not a scrollbar drag.
                if (event.pointerType === 'mouse' && node.scrollHeight > node.clientHeight &&
                    event.clientX >= node.getBoundingClientRect().right - 18) markUserScroll();
              }}
              onKeyDown={(event) => {
                if (event.key === 'Home' || event.key === 'End') {
                  event.preventDefault();
                  userScrollUntil.current = 0;
                  const toLatest = event.key === 'End';
                  setFollowLogs(toLatest);
                  event.currentTarget.scrollTop = toLatest ? event.currentTarget.scrollHeight : 0;
                } else if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', ' '].includes(event.key)) {
                  markUserScroll();
                }
              }}
              tabIndex={0}
              onScroll={(event) => {
                const node = event.currentTarget;
                if (node.scrollHeight - node.scrollTop - node.clientHeight < 28) {
                  userScrollUntil.current = 0;
                  setFollowLogs(true);
                }
                else if (performance.now() <= userScrollUntil.current) setFollowLogs(false);
              }}>
              {board.logs.length ? board.logs.map((log, index) => <li key={index}>{localizedGameLog(log)}</li>) :
                <li>Chưa có thông báo từ trận đấu.</li>}
            </ol>
            {!followLogs && <button className="button small-button secondary log-follow" type="button"
              onClick={() => {
                userScrollUntil.current = 0;
                setFollowLogs(true);
                if (logList.current) logList.current.scrollTop = logList.current.scrollHeight;
              }}>
              Theo dõi dòng mới
            </button>}
          </>}
        </section>
        <div className="board-main sg-board-main" ref={boardMainRef} style={{ position: 'relative' }}>
          {board.notice && <BoardNotice notice={board.notice} />}
          {/* Lớp hiển thị đường mũi tên ngắm mục tiêu (toàn màn hình bàn chơi và bài tay) */}
          <TargetingOverlay
            boardContainerRef={boardMainRef}
            activeIndicators={activeTargetIndicators}
          />

          {/* Lớp hiệu ứng lá bài bay và va chạm chiến đấu */}
          <CardVfxOverlay
            boardContainerRef={boardMainRef}
            flyingCards={flyingCards}
            impacts={impacts}
            playSounds={!nativeAudioEvents}
            onFlyingCardDone={onFlyingCardDone}
            onImpactDone={onImpactDone}
          />

          <div className={`board-table sg-board-table board-table-seats-${seatProfile}`}>
        {!gameplayActive && board.recentActions.length === 0 && <div className="board-status board-table-status" role="status">
          Đang cập nhật diễn biến ván đấu…
        </div>}

        <div className="board-opponents" aria-label="Các ghế khác">
          {opponentSeats.map((seat) => {
            const player = byId.get(seat.playerId);
            return player && <PlayerPhotoPanel key={seat.playerId} player={player} game={board.player[seat.playerId]}
              seat={seat.serverSeatNumber} self={false} active={seat.isActive} target={targetFor(seat.playerId)}
              choiceGroup={groupFor(seat.playerId)} previewTarget={previewGroup !== undefined && groupFor(seat.playerId) === previewGroup}
              getGeneralSkills={getGeneralSkills}
              busy={busy || requestExpired} onTarget={() => chooseTarget(seat.playerId)}
              avatarReaction={avatarReactions[seat.playerId]}
              damagePop={damagePops[seat.playerId]}
              isShaking={avatarReactions[seat.playerId] === 'hit-shake'}
              focusState={board.focusState}
              skillCallout={skillCallouts.find((s) => s.playerId === seat.playerId)}
              style={seat.positionStyle} />;
          })}
        </div>
        <div className={`board-center board-center-seats-${seatProfile}`} aria-label="Khu vực bàn chơi">
          <div className="native-table-center" aria-label="Tâm bàn chơi">
            {/* Chồng bài rút */}
            <div className="native-deck-slot draw-pile" title="Chồng bài rút">
              <span className="native-deck-badge">{board.drawPileCount ?? '–'}</span>
              <span className="native-deck-label">Rút</span>
            </div>

            {/* Vùng bài đang giải quyết hoặc watermark Quốc Chiến */}
            <div className="native-table-pile" id="nativeProcessingArea" role="region"
              aria-label={`Bài đang xử lý: ${board.processingCards.length} lá${temporaryTableCards.length ? `, ${temporaryTableCards.length} lá vừa bỏ hoặc đang lật xem` : ''}`}
              tabIndex={board.processingCards.length + temporaryTableCards.length > 2 ? 0 : -1}>
              {board.processingCards.map((c, i) => (
                <ResolvingCardView key={`processing-${i}`} card={c} />
              ))}
              {temporaryTableCards.map(({ card, eventKey, kind, index }) => (
                <ResolvingCardView key={`${eventKey}-${index}`} card={card} activity={kind === 'discard' ? 'discard' : 'reveal'} />
              ))}
              <span
                className={`board-center-symbol${board.processingCards.length + temporaryTableCards.length > 0 ? ' sg-visually-hidden' : ''}`}
                aria-hidden="true"
              >
                Quốc Chiến
              </span>
            </div>

            {/* Chồng bài bỏ */}
            <div className={`native-deck-slot discard-pile${board.topDiscardCard ? ' has-top-card' : ''}`} title="Chồng bài bỏ">
              <span className="native-deck-badge">{board.discardPileCount ?? '–'}</span>
              {board.topDiscardCard && <PublicPileCardPreview card={board.topDiscardCard} />}
              <span className="native-deck-label">Bỏ</span>
            </div>
          </div>

          {!board.seats.length && <p className="board-center-seat-count">Đang chờ xếp ghế từ máy chủ</p>}
          <div className="board-banners">
            {Object.entries(board.banners).filter(([, v]) => v !== 0 && v !== false && v !== '').map(([key, value]) =>
              <span className="board-mark" key={key}
                title={`${text(key)}: ${typeof value === 'string' ? text(value) : String(value)}`}>
                {text(key)}: {typeof value === 'string' ? text(value) : String(value)}
              </span>)}
          </div>
        </div>
      </div>
      <div className="board-local-dashboard" aria-label="Bảng điều khiển người chơi">
        <div className="board-local-utility-row" aria-label="Thông tin và kỹ năng của bạn">
          {self && <div className="board-local-seat"><PlayerPhotoPanel player={self} game={board.player[self.id]} self
            getGeneralSkills={getGeneralSkills}
            seat={selfSeat?.serverSeatNumber ?? 0} active={selfSeat?.isActive ?? false} target={targetFor(self.id)}
            busy={busy || requestExpired} onTarget={() => chooseTarget(self.id)} compact
            equipmentPortalTarget={isDesktopEquipment ? desktopEquipmentHost : null}
            avatarReaction={avatarReactions[self.id]}
            damagePop={damagePops[self.id]}
            isShaking={avatarReactions[self.id] === 'hit-shake'}
            focusState={board.focusState}
            skillCallout={skillCallouts.find((s) => s.playerId === self.id)} /></div>}
          {isDesktopEquipment && <div className="board-local-self-equipment" ref={setDesktopEquipmentHost} />}
          <div className="board-local-skill-rail" aria-label="Kỹ năng của bạn">
            {!trusting && <FakeSkillDock skills={fakeSkills} busy={busy} onToggle={prelightSkill}
              floating={pendingRequest?.command === 'AskForSkillInvoke'} />}
            {gameplayActive && <GameplaySkillDock scene={gameplay} request={pendingRequest!}
              regularSkills={regularSkills} busy={busy || requestExpired} dispatch={dispatch} />}
            {!gameplayActive && <RegularSkillDock skills={regularSkills} />}
          </div>
        </div>
        {gameplayActive && <GameplayControls key={`${pendingRequest.requestId}-${pendingRequest.receivedAt}`}
          scene={gameplay} request={pendingRequest} regularSkills={regularSkills}
          dispatch={dispatchGameplay} direct={direct} busy={busy} toggleTrust={toggleTrust} trusting={trusting} emptyGroup={emptyGroup} />}
        {!gameplayActive && (
          <div className="board-local-idle-area">
            <div className="sg-dashboard-left-tools" aria-label="Công cụ ngoài lượt">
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
            </div>
            <div
              className={`gameplay-hand sg-hand-fan sg-hand-idle gameplay-options${board.selfHandCards.length > 4 ? ' sg-hand-overlap' : ''}`}
              aria-label={`Bài trên tay, ${board.selfHandCards.length} lá. Chạm vào một lá để xem chi tiết.`}
            >
              {board.selfHandCards.length > 0 ? board.selfHandCards.map((card, index) => (
                <IdleHandCard
                  key={card.id ?? index}
                  card={card}
                  index={index}
                  totalCards={board.selfHandCards.length}
                />
              )) : (
                <span className="sg-hand-empty">Không có lá bài trên tay</span>
              )}
            </div>
          </div>
        )}
      </div>
        </div>
      </div>
    </section>
  );
}
