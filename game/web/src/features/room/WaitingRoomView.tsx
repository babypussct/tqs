import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { GameAdapter } from '../../engine/gameAdapter';
import { useDisplayText } from '../../engine/displayText';
import { useGameStore } from '../../store/gameStore';
import { deriveRoomReadiness, roomStartDisabledReason } from '../../store/roomReadiness';
import PreGameShell from '../pregame/PreGameShell';
import PreGameHeader from '../pregame/PreGameHeader';
import PreGameDialogs, { type PreGameModalId } from '../pregame/PreGameDialogs';
import PlayerSeat from './PlayerSeat';
import { formatRoomMode, getPackLabel } from '../lobby/packLocalization';

export interface WaitingRoomScreenProps {
  adapter: GameAdapter;
  run: (action: () => void | Promise<void>) => void;
  busy: boolean;
}

export default function WaitingRoomView({ adapter, run, busy }: WaitingRoomScreenProps) {
  const { roomName, roomMode, roomIsObserver, roomDisabledPacks, roomDisabledGenerals, players, observers, capacity, ownId } = useGameStore(
    useShallow((s) => ({
      roomName: s.roomName,
      roomMode: s.roomMode,
      roomIsObserver: s.roomIsObserver,
      roomDisabledPacks: s.roomDisabledPacks,
      roomDisabledGenerals: s.roomDisabledGenerals,
      players: s.players,
      observers: s.observers,
      capacity: s.capacity,
      ownId: s.ownId,
    })),
  );
  const [activeModal, setActiveModal] = useState<PreGameModalId | null>(null);
  const text = useDisplayText();
  const packs = useMemo(() => {
    try { return adapter.getRoomPacks(); } catch { return null; }
  }, [adapter]);
  const self = players.find((p) => p.id === ownId);
  const modeLabel = formatRoomMode(roomMode);
  const readiness = deriveRoomReadiness(players, capacity, ownId, roomIsObserver);
  const startDisabledReason = roomStartDisabledReason(readiness, roomIsObserver);
  const readinessMessage = roomIsObserver
    ? 'Bạn đang ở chế độ quan sát.'
    : !readiness.isFull
    ? `Đang chờ đủ ${capacity} người chơi trong phòng.`
    : readiness.missingReadyCount > 0
    ? `Còn ${readiness.missingReadyCount} người chơi chưa sẵn sàng.`
    : 'Phòng đã đủ người và có thể bắt đầu.';

  const username = (roomIsObserver ? observers.find((observer) => observer.id === ownId)?.name : self?.name)
    || adapter.getGameDisplayName();
  const roleLabel = roomIsObserver ? 'Người quan sát' : self?.owner ? 'Chủ phòng' : self ? 'Người chơi' : 'Phòng chờ';

  return (
    <PreGameShell
      className="sg-waiting-screen"
      header={<PreGameHeader variant="authenticated" username={username} roleLabel={roleLabel} onOpenModal={setActiveModal} />}
      dialogs={<PreGameDialogs activeModal={activeModal} onSelect={setActiveModal} />}
      hiddenLabel="Quốc Chiến · Bản BETA"
    >
      {/* Screen Heading Banner */}
      <div className="sg-screen-heading-banner">
        <h1 className="sg-screen-title">TRƯỚNG CHỈ HUY</h1>
        <p className="sg-screen-subtitle">
          {roomName || 'Phòng Quốc Chiến'} · Bố trí trận hình sẵn sàng xuất chiến
        </p>
      </div>

      <div className="sg-main-content-scroll">
        <section className="sg-classical-panel sg-waiting-room" aria-labelledby="waiting-title">
          <span className="sg-panel-corner sg-panel-corner-tl" />
          <span className="sg-panel-corner sg-panel-corner-tr" />
          <span className="sg-panel-corner sg-panel-corner-bl" />
          <span className="sg-panel-corner sg-panel-corner-br" />

          <div className="sg-panel-head">
            <div>
              <span className="sg-panel-kicker">Trường Chỉ Huy Chiến Trận</span>
              <h2 id="waiting-title" className="sg-panel-title">{roomName || 'Phòng Quốc Chiến'}</h2>
            </div>
            <span className="sg-room-badge-mode">{modeLabel} · {capacity} người</span>
          </div>

          {roomMode === 'new_heg_mode' && packs && (
            <details className="sg-pool-details pool-editor waiting-pools">
              <summary className="sg-pool-summary-line">
                <span>Cấu hình bể của phòng (máy chủ xác nhận)</span>
                <span className="sg-accordion-caret" aria-hidden="true">▾</span>
              </summary>
              <p className="muted small">
                Bể tướng: {packs.generals.filter((p) => !roomDisabledPacks.includes(p.id)).length}/{packs.generals.length} gói · Bể bài: {packs.cards.filter((p) => !roomDisabledPacks.includes(p.id)).length}/{packs.cards.length} gói
              </p>
              <p className="small">
                Gói bài đang bật: {packs.cards.filter((p) => !roomDisabledPacks.includes(p.id)).map((p) => getPackLabel(p, text)).join(' · ') || 'Không có'}
              </p>
              <p className="small">
                Gói tướng đang bật: {packs.generals.filter((p) => !roomDisabledPacks.includes(p.id)).map((p) => getPackLabel(p, text)).join(' · ') || 'Không có'}
              </p>
              {!!roomDisabledGenerals.length && (
                <p className="muted small">Phòng cũng cấm riêng {roomDisabledGenerals.length} tướng.</p>
              )}
            </details>
          )}

          <div className="sg-roster-head">
            <h3 id="players-title" className="sg-roster-title">Danh sách người chơi</h3>
            <span className="sg-roster-count">{players.length}/{capacity} người chơi</span>
          </div>

          <p className={`sg-readiness-status ${readiness.isAllReady ? 'ready' : ''}`} role="status">
            {readinessMessage}
          </p>

          <ul className="player-list sg-roster-grid" aria-labelledby="players-title">
            {players.map((player, index) => (
              <PlayerSeat key={player.id} player={player} seatNumber={index + 1} ownId={ownId} />
            ))}
            {Array.from({ length: Math.max(0, capacity - players.length) }, (_, index) => (
              <PlayerSeat key={`empty-${index}`} seatNumber={players.length + index + 1} ownId={ownId} />
            ))}
          </ul>

          {observers.length > 0 && (
            <section className="sg-observer-roster" aria-labelledby="observers-title">
              <div className="sg-roster-head">
                <h3 id="observers-title" className="sg-roster-title">Khu vực quan sát</h3>
                <span className="sg-roster-count">{observers.length} người</span>
              </div>
              <ul className="sg-observer-list">
                {observers.map((observer) => (
                  <li key={observer.id} className="sg-observer-item">
                    <span className="sg-observer-avatar" aria-hidden="true">◉</span>
                    <span className="sg-observer-name">{observer.name || `Người quan sát ${observer.id}`}</span>
                    {observer.id === ownId && <span className="you-tag sg-tag-you">Bạn</span>}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="room-actions sg-waiting-actions-bar">
            {readiness.canReady && (
              <button
                className="button secondary sg-action-btn-secondary"
                disabled={busy}
                onClick={() => run(() => adapter.ready())}
              >
                {self?.ready ? 'Bỏ sẵn sàng' : 'Sẵn sàng'}
              </button>
            )}
            {self?.owner && (
              <>
                <button
                  className="button secondary sg-action-btn-secondary"
                  disabled={busy || !readiness.canAddBot}
                  onClick={() => run(() => adapter.addBot())}
                >
                  + Thêm bot
                </button>
                <button
                  className="button primary sg-action-btn-gold"
                  disabled={busy || !readiness.canStart}
                  aria-describedby={startDisabledReason ? 'start-game-help' : undefined}
                  title={startDisabledReason ?? 'Bắt đầu ván Quốc Chiến'}
                  onClick={() => run(() => adapter.start())}
                >
                  Bắt đầu
                </button>
              </>
            )}
            {!roomIsObserver && players.filter((player) => player.id > 0).length > 1 && (
              <button
                className="button secondary sg-action-btn-secondary"
                disabled={busy}
                onClick={() => run(() => adapter.switchToObserver())}
              >
                Chuyển sang quan sát
              </button>
            )}
            {roomIsObserver && !readiness.isFull && (
              <button
                className="button secondary sg-action-btn-secondary"
                disabled={busy}
                onClick={() => run(() => adapter.switchToPlayer())}
              >
                Lấy chỗ chơi
              </button>
            )}
            <button
              className="button ghost sg-action-btn-ghost"
              disabled={busy}
              onClick={() => run(() => adapter.leaveRoom())}
            >
              Rời phòng
            </button>
          </div>
          {self?.owner && startDisabledReason && (
            <p id="start-game-help" className="sg-start-disabled-hint" role="status">
              {startDisabledReason}
            </p>
          )}
        </section>
      </div>
    </PreGameShell>
  );
}
