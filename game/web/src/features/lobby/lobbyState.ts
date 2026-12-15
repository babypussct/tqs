import type { LobbyRoom } from '../../store/gameStore';

export type RoomFilter = 'all' | 'open' | 'unlocked';

export interface RoomSummaryCounts {
  total: number;
  open: number;
  full: number;
  locked: number;
}

export function roomAvailability(room: LobbyRoom): { label: string; tone: 'open' | 'full' | 'outdated' } {
  if (room.outdated) return { label: 'Không tương thích', tone: 'outdated' };
  if (room.players >= room.capacity) return { label: 'Đã đầy', tone: 'full' };
  return { label: `Còn ${room.capacity - room.players} chỗ`, tone: 'open' };
}

function roomPriorityTier(room: LobbyRoom): number {
  if (room.outdated) return 3;
  if (room.players >= room.capacity) return 2;
  return room.hasPassword ? 1 : 0;
}

/**
 * Filter rooms by name/#id query + quick filter chip, then apply a stable
 * priority sort (compatible open unlocked -> compatible open locked -> full -> outdated)
 * using strictly server-provided fields.
 */
export function filterAndSortRooms(
  rooms: readonly LobbyRoom[],
  search: string,
  filter: RoomFilter,
): LobbyRoom[] {
  const query = search.trim().toLocaleLowerCase('vi');
  const queryId = query.replace(/^#/, '');

  const filtered = rooms.filter((room) => {
    if (query) {
      const matchesName = room.name.toLocaleLowerCase('vi').includes(query);
      const matchesId = queryId.length > 0 && String(room.id) === queryId;
      if (!matchesName && !matchesId) return false;
    }
    if (filter === 'open') return !room.outdated && room.players < room.capacity;
    if (filter === 'unlocked') return !room.outdated && !room.hasPassword;
    return true;
  });

  // ES2019 Array.prototype.sort is guaranteed stable, preserving original
  // server order within the same priority tier.
  return [...filtered].sort((a, b) => roomPriorityTier(a) - roomPriorityTier(b));
}

export function summarizeRooms(rooms: readonly LobbyRoom[]): RoomSummaryCounts {
  let open = 0;
  let full = 0;
  let locked = 0;
  for (const room of rooms) {
    if (!room.outdated && room.players < room.capacity) open += 1;
    else if (!room.outdated && room.players >= room.capacity) full += 1;
    if (room.hasPassword) locked += 1;
  }
  return { total: rooms.length, open, full, locked };
}

/**
 * Compute effective disabled packs from the two independent layers:
 * 1. `adminDisabled`: mandatory server/admin restrictions
 * 2. `userDisabled`: player's own toggled-off packs
 *
 * Admin changes never mutate or erase `userDisabled`, and duplicate IDs are
 * deduplicated deterministically so strict Lua pool validators accept the list.
 */
export function mergeDisabledPacks(
  adminDisabled: readonly string[],
  userDisabled: readonly string[],
  allowedPackIds?: ReadonlySet<string>,
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const id of [...adminDisabled, ...userDisabled]) {
    if (allowedPackIds && !allowedPackIds.has(id)) continue;
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(id);
    }
  }
  return merged;
}

/** Toggle a pack in `userDisabled` only; admin-locked packs cannot be toggled by the player. */
export function toggleUserDisabledPack(
  userDisabled: readonly string[],
  adminDisabled: readonly string[],
  packId: string,
): string[] {
  if (adminDisabled.includes(packId)) return [...userDisabled];
  return userDisabled.includes(packId)
    ? userDisabled.filter((id) => id !== packId)
    : [...userDisabled, packId];
}

export const ROOM_PASSWORD_MAX_LENGTH = 64;

/**
 * Validate optional room password before sending CreateRoom.
 * Empty string means unlocked public room; non-empty passwords are sent as-is
 * without silent trimming so creator and joiner always match exact bytes.
 */
export function validateRoomPassword(password: string): string | null {
  if (password.length === 0) return null;
  if (password.length > ROOM_PASSWORD_MAX_LENGTH) {
    return `Mật khẩu phòng tối đa ${ROOM_PASSWORD_MAX_LENGTH} ký tự.`;
  }
  if (/[\u0000-\u001F\u007F]/u.test(password)) {
    return 'Mật khẩu phòng không được chứa ký tự điều khiển.';
  }
  if (password.trim().length === 0) {
    return 'Mật khẩu phòng không thể chỉ gồm khoảng trắng.';
  }
  return null;
}
