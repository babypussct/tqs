import { useState } from 'react';
import type { LobbyRoom } from '../../store/gameStore';
import { formatRoomMode } from './packLocalization';
import { roomAvailability } from './lobbyState';

export interface RoomCardProps {
  room: LobbyRoom;
  join: (id: number, pw: string) => void;
  observe: (id: number, pw: string, mode: string) => void;
  busy: boolean;
}

export default function RoomCard({ room, join, observe, busy }: RoomCardProps) {
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const unavailable = room.outdated || room.players >= room.capacity;
  const availability = roomAvailability(room);
  const modeLabel = formatRoomMode(room.mode);
  const joinLabel = room.outdated ? 'Không tương thích' : room.players >= room.capacity ? 'Đã đầy' : 'Vào phòng';
  const needsPassword = room.hasPassword && !password;

  return (
    <li className={`room-item sg-room-card sg-room-card-${availability.tone}`}>
      <div className="sg-room-card-main">
        <div className="sg-room-meta-left">
          <div className="sg-room-title-line">
            <h3 className="sg-room-name-text">{room.name}</h3>
            <span className="sg-room-badge-mode">{modeLabel}</span>
          </div>
          <div className="sg-room-subline">
            <span className={`sg-room-spot-tag ${availability.tone === 'open' ? 'sg-spot-open' : 'sg-spot-full'}`}>
              ● {availability.label}
            </span>
            <span className="sg-room-subline-sep">·</span>
            <span>Phòng #{room.id}</span>
            {room.outdated && (
              <>
                <span className="sg-room-subline-sep">·</span>
                <span className="sg-room-outdated-tag">Không tương thích</span>
              </>
            )}
            {room.hasPassword && (
              <>
                <span className="sg-room-subline-sep">·</span>
                <span className="sg-room-pwd-tag">Có khóa</span>
              </>
            )}
          </div>
        </div>

        <div className="sg-room-meta-right">
          <span className="sg-room-count-badge" aria-label={`${room.players} trên ${room.capacity} người`}>
            {room.players}/{room.capacity}
          </span>
          <div className="sg-room-join-cluster">
            {room.hasPassword && !room.outdated && (
              <button
                type="button"
                className="sg-room-pwd-toggle button secondary"
                aria-expanded={showPassword}
                disabled={busy}
                onClick={() => setShowPassword((prev) => !prev)}
              >
                {showPassword ? 'Ẩn mật khẩu' : 'Nhập mật khẩu'}
              </button>
            )}
            <button
              className="sg-room-join-btn button secondary"
              type="button"
              disabled={busy || unavailable || needsPassword}
              onClick={() => join(room.id, password)}
            >
              {joinLabel}
            </button>
            <button
              className="sg-room-join-btn sg-room-observe-btn button secondary"
              type="button"
              disabled={busy || room.outdated || needsPassword}
              onClick={() => observe(room.id, password, room.mode)}
            >
              Quan sát
            </button>
          </div>
        </div>
      </div>

      {room.hasPassword && showPassword && !room.outdated && (
        <div className="sg-room-password-drawer">
          <label className="sg-visually-hidden" htmlFor={`room-pwd-${room.id}`}>
            Mật khẩu phòng {room.name}
          </label>
          <input
            id={`room-pwd-${room.id}`}
            aria-label={`Mật khẩu phòng ${room.name}`}
            type="password"
            className="sg-room-password-input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Nhập mật khẩu để vào hoặc quan sát…"
            autoFocus
          />
        </div>
      )}
    </li>
  );
}
