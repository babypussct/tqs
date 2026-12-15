import { useMemo, useState } from 'react';
import type { LobbyRoom } from '../../store/gameStore';
import { filterAndSortRooms, summarizeRooms, type RoomFilter } from './lobbyState';
import RoomCard from './RoomCard';

export interface RoomListPanelProps {
  rooms: readonly LobbyRoom[];
  busy: boolean;
  onRefresh: () => void;
  onJoin: (id: number, password: string) => void;
  onObserve: (id: number, password: string, mode: string) => void;
}

const FILTER_OPTIONS: readonly { id: RoomFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'open', label: 'Còn chỗ' },
  { id: 'unlocked', label: 'Không khóa' },
];

export default function RoomListPanel({
  rooms,
  busy,
  onRefresh,
  onJoin,
  onObserve,
}: RoomListPanelProps) {
  const [roomSearch, setRoomSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState<RoomFilter>('all');

  const counts = useMemo(() => summarizeRooms(rooms), [rooms]);
  const visibleRooms = useMemo(
    () => filterAndSortRooms(rooms, roomSearch, roomFilter),
    [rooms, roomSearch, roomFilter],
  );
  const hasActiveFilter = roomSearch.trim().length > 0 || roomFilter !== 'all';

  return (
    <section className="sg-classical-panel sg-list-panel" aria-labelledby="list-title">
      <span className="sg-panel-corner sg-panel-corner-tl" />
      <span className="sg-panel-corner sg-panel-corner-tr" />
      <span className="sg-panel-corner sg-panel-corner-bl" />
      <span className="sg-panel-corner sg-panel-corner-br" />

      <div className="sg-panel-head">
        <div>
          <span className="sg-panel-kicker">Chiến Trường Khả Dụng</span>
          <h2 id="list-title" className="sg-panel-title">Danh sách phòng</h2>
          {rooms.length > 0 && (
            <p className="sg-lobby-stats-line" aria-live="polite">
              {counts.total} phòng · {counts.open} còn chỗ
              {counts.locked > 0 ? ` · ${counts.locked} có khóa` : ''}
            </p>
          )}
        </div>
        <button
          className="sg-refresh-btn button small-button"
          type="button"
          disabled={busy}
          onClick={onRefresh}
        >
          Làm mới
        </button>
      </div>

      {rooms.length > 0 && (
        <div className="sg-room-toolbar">
          <div className="sg-form-col sg-room-search">
            <label className="sg-field-label" htmlFor="room-search">Tìm phòng</label>
            <input
              id="room-search"
              className="sg-text-input"
              type="search"
              placeholder="Tên phòng hoặc #mã phòng"
              value={roomSearch}
              onChange={(event) => setRoomSearch(event.target.value)}
            />
          </div>

          <div className="sg-room-filter-bar" role="group" aria-label="Lọc danh sách phòng">
            {FILTER_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`sg-filter-chip ${roomFilter === option.id ? 'active' : ''}`}
                aria-pressed={roomFilter === option.id}
                onClick={() => setRoomFilter(option.id)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {visibleRooms.length ? (
        <ul className="room-list sg-room-cards-list">
          {visibleRooms.map((room) => (
            <RoomCard
              room={room}
              key={room.id}
              busy={busy}
              join={onJoin}
              observe={onObserve}
            />
          ))}
        </ul>
      ) : (
        <div className="sg-empty-state muted" role="status">
          <p className="sg-empty-state-copy">
            {rooms.length ? 'Không tìm thấy phòng phù hợp.' : 'Chưa có phòng khả dụng. Bạn có thể tạo phòng mới.'}
          </p>
          {rooms.length > 0 && hasActiveFilter && (
            <button
              type="button"
              className="sg-filter-reset-btn button small-button"
              onClick={() => {
                setRoomSearch('');
                setRoomFilter('all');
              }}
            >
              Xóa bộ lọc
            </button>
          )}
        </div>
      )}
    </section>
  );
}
