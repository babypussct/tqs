import type { RoomPlayer } from '../../store/gameStore';
import { roomSeatReadiness } from '../../store/roomReadiness';
import { identityInitial } from '../pregame/identityInitial';

interface PlayerSeatProps {
  player?: RoomPlayer;
  seatNumber: number;
  ownId: number | null;
}

export default function PlayerSeat({ player, seatNumber, ownId }: PlayerSeatProps) {
  if (!player) {
    return (
      <li className="player-item sg-seat-card sg-seat-empty" aria-label={`Ghế trống ${seatNumber}`}>
        <div className="sg-seat-index-badge">{seatNumber}</div>
        <strong className="sg-empty-seat-title">Ghế trống</strong>
        <span className="sg-empty-seat-desc">Đang chờ người chơi…</span>
      </li>
    );
  }

  const isBot = player.id < 0 || player.netState === 'robot';
  const name = player.name || (isBot ? 'Máy' : `Người chơi ${player.id}`);
  const readiness = roomSeatReadiness(player);
  const status = readiness === 'exempt' ? 'Không cần sẵn sàng' : readiness === 'ready' ? 'Sẵn sàng' : 'Chưa sẵn sàng';
  const statusClass = readiness === 'exempt' ? 'sg-seal-exempt' : readiness === 'ready' ? 'sg-seal-ready ok' : 'sg-seal-not-ready muted';

  return (
    <li className="player-item sg-seat-card" data-readiness={readiness}>
      <div className="sg-seat-header-row">
        <span className="sg-seat-index-badge">{seatNumber}</span>
        <div className="sg-seat-identity-tags">
          {player.id === ownId && <span className="you-tag sg-tag-you">Bạn</span>}
          {player.owner && <span className="owner-tag sg-tag-owner">Chủ phòng</span>}
          {isBot && <span className="sg-bot-tag sg-tag-bot">Máy</span>}
        </div>
      </div>
      <div className="sg-seat-player-body">
        <div className="sg-seat-avatar sg-identity-initial" aria-hidden="true">
          {isBot ? 'M' : identityInitial(name)}
        </div>
        <div className="sg-seat-player-names">
          <strong className="sg-seat-player-name" title={name}>{name}</strong>
          <span className="sg-seat-player-sub">{isBot ? 'Điều khiển tự động' : player.owner ? 'Chủ phòng' : 'Người chơi'}</span>
        </div>
      </div>
      <span className={`sg-seat-seal-status ${statusClass}`}>{status}</span>
    </li>
  );
}
