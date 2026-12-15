import { useMemo, useState, type FormEvent } from 'react';
import type { GameAdapter } from '../../engine/gameAdapter';
import { useDisplayText } from '../../engine/displayText';
import { roomPoolDisabledReason } from '../../store/roomReadiness';
import { buildQaGeneralPlan, readQaGeneralScenario, type QaGeneralPlan } from './qaScenario';
import {
  mergeDisabledPacks,
  ROOM_PASSWORD_MAX_LENGTH,
  toggleUserDisabledPack,
  validateRoomPassword,
} from './lobbyState';
import PoolSelector from './PoolSelector';

export interface CreateRoomPanelProps {
  adapter: GameAdapter;
  sessionPolicyVersion: number;
  busy: boolean;
  onCreateRoom: (
    roomName: string,
    capacity: number,
    timeout: number,
    userDisabledPacks: string[],
    disabledGenerals: string[],
    modeSettings?: Record<string, boolean>,
    password?: string,
  ) => void;
}

export default function CreateRoomPanel({
  adapter,
  sessionPolicyVersion,
  busy,
  onCreateRoom,
}: CreateRoomPanelProps) {
  const [roomName, setRoomName] = useState('Quốc Chiến Mobile');
  const [capacity, setCapacity] = useState(4);
  const [timeout, setTimeoutSeconds] = useState(30);
  const [roomPassword, setRoomPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  // Separate player choices from admin restrictions so session policy updates
  // never overwrite or lose the player's own toggled-off packs.
  const [userDisabledPacks, setUserDisabledPacks] = useState<string[]>([]);

  const text = useDisplayText();
  const packs = useMemo(() => {
    try { return adapter.getRoomPacks(); } catch { return null; }
  }, [adapter]);

  const initialGeneralCount = useMemo(
    () => adapter.getInitialGeneralCount(),
    [adapter, sessionPolicyVersion],
  );

  const adminRestrictions = useMemo(
    () => (packs ? adapter.getAdminPackRestrictions(packs) : { disabled: [], unsupported: [] }),
    [adapter, packs, sessionPolicyVersion],
  );

  const allowedPackIds = useMemo(
    () => (packs ? new Set([...packs.generals, ...packs.cards].map((pack) => pack.id)) : undefined),
    [packs],
  );

  const effectiveDisabledPacks = useMemo(
    () => mergeDisabledPacks(adminRestrictions.disabled, userDisabledPacks, allowedPackIds),
    [adminRestrictions.disabled, userDisabledPacks, allowedPackIds],
  );

  const qaScenario = useMemo(() => readQaGeneralScenario(), [sessionPolicyVersion]);
  const qaPlan = useMemo<QaGeneralPlan | null>(() => {
    if (!qaScenario) return null;
    try { return buildQaGeneralPlan(adapter, qaScenario); }
    catch { return { disabledGenerals: [], kept: [], error: 'Không đọc được bể caller QA từ Lua.' }; }
  }, [adapter, qaScenario, sessionPolicyVersion]);

  const disabledGenerals = qaPlan?.disabledGenerals ?? [];
  const pool = useMemo(() => {
    if (!packs) return null;
    try { return adapter.getRoomPoolSummary(effectiveDisabledPacks, disabledGenerals); } catch { return null; }
  }, [adapter, packs, effectiveDisabledPacks, disabledGenerals]);

  const passwordError = validateRoomPassword(roomPassword);
  const poolDisabledReason = roomPoolDisabledReason(pool, capacity, qaPlan?.error, initialGeneralCount);
  const createDisabledReason = passwordError ?? poolDisabledReason;
  const validPool = poolDisabledReason === null;
  const canCreate = createDisabledReason === null;

  const handleTogglePack = (packId: string) => {
    setUserDisabledPacks((prev) => toggleUserDisabledPack(prev, adminRestrictions.disabled, packId));
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canCreate) return;
    onCreateRoom(
      roomName,
      capacity,
      timeout,
      // The adapter merges the current admin locks after refreshing the session.
      // Sending the previous effective list would retain locks that were just lifted.
      userDisabledPacks,
      disabledGenerals,
      qaScenario?.modeSettings,
      roomPassword,
    );
  };

  return (
    <section className="sg-classical-panel sg-create-panel" aria-labelledby="create-title">
      <span className="sg-panel-corner sg-panel-corner-tl" />
      <span className="sg-panel-corner sg-panel-corner-tr" />
      <span className="sg-panel-corner sg-panel-corner-bl" />
      <span className="sg-panel-corner sg-panel-corner-br" />

      <div className="sg-panel-head">
        <div>
          <span className="sg-panel-kicker">Khai Lập Trận Địa</span>
          <h2 id="create-title" className="sg-panel-title">Tạo phòng mới</h2>
          <p className="sg-pool-help-text">
            Mỗi người được chia {initialGeneralCount} lá tướng lúc khởi đầu (theo cài đặt quản trị).
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="sg-form-grid">
        <div className="sg-form-col">
          <label className="sg-field-label" htmlFor="room-name">Tên phòng</label>
          <input
            id="room-name"
            className="sg-text-input"
            maxLength={80}
            required
            value={roomName}
            onChange={(e) => setRoomName(e.target.value)}
          />
        </div>

        <div className="sg-form-row">
          <div className="sg-form-col">
            <label className="sg-field-label" htmlFor="capacity">Số người</label>
            <select
              id="capacity"
              className="sg-select-input"
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
            >
              {Array.from({ length: 9 }, (_, i) => i + 2).map((n) => (
                <option key={n} value={n}>{n} người</option>
              ))}
            </select>
          </div>
          <div className="sg-form-col">
            <label className="sg-field-label" htmlFor="timeout">Thời gian lượt</label>
            <select
              id="timeout"
              className="sg-select-input"
              value={timeout}
              onChange={(e) => setTimeoutSeconds(Number(e.target.value))}
            >
              {[10, 15, 20, 30, 45, 60].map((n) => (
                <option key={n} value={n}>{n} giây</option>
              ))}
            </select>
          </div>
        </div>

        <div className="sg-form-col">
          <div className="sg-field-label-row">
            <label className="sg-field-label" htmlFor="room-password">Mật khẩu phòng</label>
            <span className="sg-field-optional">Tùy chọn</span>
          </div>
          <div className="sg-password-field">
            <input
              id="room-password"
              className="sg-text-input sg-password-input"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              spellCheck={false}
              maxLength={ROOM_PASSWORD_MAX_LENGTH}
              placeholder="Để trống nếu mở công khai"
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              aria-invalid={passwordError ? true : undefined}
              aria-describedby="room-password-help"
            />
            <button
              type="button"
              className="sg-password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-pressed={showPassword}
              aria-label={showPassword ? 'Ẩn mật khẩu phòng' : 'Hiện mật khẩu phòng'}
              disabled={busy}
            >
              {showPassword ? 'Ẩn' : 'Hiện'}
            </button>
          </div>
          <p id="room-password-help" className="sg-pool-help-text">
            {roomPassword.length > 0
              ? 'Người vào phòng và quan sát cần nhập đúng mật khẩu này.'
              : 'Phòng không đặt mật khẩu sẽ hiển thị công khai trong sảnh.'}
          </p>
        </div>

        <PoolSelector
          packs={packs}
          pool={pool}
          capacity={capacity}
          initialGeneralCount={initialGeneralCount}
          validPool={validPool}
          busy={busy}
          adminDisabledPacks={adminRestrictions.disabled}
          adminUnsupportedCount={adminRestrictions.unsupported.length}
          userDisabledPacks={userDisabledPacks}
          effectiveDisabledPacks={effectiveDisabledPacks}
          qaScenario={qaScenario}
          qaPlan={qaPlan}
          text={text}
          onTogglePack={handleTogglePack}
          onResetUserPacks={() => setUserDisabledPacks([])}
        />

        <button
          className="sg-create-btn button primary"
          type="submit"
          disabled={busy || !canCreate}
          aria-describedby={createDisabledReason ? 'create-room-help' : undefined}
          title={createDisabledReason ?? 'Tạo phòng Quốc Chiến'}
        >
          Tạo phòng Quốc Chiến
        </button>
        {createDisabledReason && (
          <p id="create-room-help" className="sg-create-disabled-hint" role="status">
            {createDisabledReason}
          </p>
        )}
      </form>
    </section>
  );
}
