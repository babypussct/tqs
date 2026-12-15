import type { PoolSummary, RoomPack, RoomPacks } from '../../engine/gameAdapter';
import type { QaGeneralPlan, QaGeneralScenario } from './qaScenario';
import { getPackLabel } from './packLocalization';

export interface PoolSelectorProps {
  packs: RoomPacks | null;
  pool: PoolSummary | null;
  capacity: number;
  initialGeneralCount: number;
  validPool: boolean;
  busy: boolean;
  adminDisabledPacks: readonly string[];
  adminUnsupportedCount: number;
  userDisabledPacks: readonly string[];
  effectiveDisabledPacks: readonly string[];
  qaScenario: QaGeneralScenario | null;
  qaPlan: QaGeneralPlan | null;
  text: (key: string) => string;
  onTogglePack: (packId: string) => void;
  onResetUserPacks: () => void;
}

export default function PoolSelector({
  packs,
  pool,
  capacity,
  initialGeneralCount,
  validPool,
  busy,
  adminDisabledPacks,
  adminUnsupportedCount,
  userDisabledPacks,
  effectiveDisabledPacks,
  qaScenario,
  qaPlan,
  text,
  onTogglePack,
  onResetUserPacks,
}: PoolSelectorProps) {
  const packGroup = (title: string, items: RoomPack[], type: 'generals' | 'cards') => (
    <fieldset className="pool-group" aria-label={title}>
      <legend>{title} ({items.length})</legend>
      <div className="pool-options">
        {items.map((pack) => {
          const isChecked = !effectiveDisabledPacks.includes(pack.id);
          const adminLocked = adminDisabledPacks.includes(pack.id);
          const packLabel = getPackLabel(pack, text);
          return (
            <label
              key={pack.id}
              className={`pool-option sg-pool-chip ${isChecked ? 'active' : 'disabled'} ${adminLocked ? 'admin-locked' : ''}`}
              title={adminLocked ? 'Đang bị quản trị viên khóa' : undefined}
            >
              <input
                type="checkbox"
                data-pack-id={pack.id}
                data-pack-type={type}
                checked={isChecked}
                disabled={busy || adminLocked}
                onChange={() => onTogglePack(pack.id)}
              />
              <div className="sg-pool-option-content">
                <span className="sg-pool-pack-name">{packLabel}</span>
                <span className="sg-pool-pack-count">
                  {adminLocked ? 'Admin đã khóa' : `${pack.count} ${type === 'generals' ? 'tướng' : 'lá'}`}
                </span>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  const totalPacks = packs ? packs.generals.length + packs.cards.length : 0;
  const activePacks = packs ? Math.max(0, totalPacks - effectiveDisabledPacks.length) : 0;

  return (
    <div className="sg-pool-section">
      {adminUnsupportedCount > 0 && (
        <p className="notice" role="status">
          Một số gói trong cấu hình cũ không còn được hỗ trợ và đã được tự động bỏ qua. Bạn vẫn có thể tạo phòng bình thường.
        </p>
      )}

      {qaScenario && qaPlan && !qaPlan.error && (
        <p className="muted small">
          Đã chuẩn bị caller QA native và giữ {qaPlan.kept.length} tướng khác tên cho {qaScenario.capacity} ghế.
        </p>
      )}
      {qaPlan?.error && <p className="notice error-notice">{qaPlan.error}</p>}

      {packs ? (
        <p className={`pool-summary ${validPool ? 'ok' : 'pool-warning'}`} role="status">
          {pool
            ? `${pool.generals} tướng khác tên · ${pool.cards} lá bài. Cần tối thiểu ${capacity * initialGeneralCount} tướng và ${capacity * 4} lá cho ${capacity} người.`
            : 'Không thể kiểm tra bể tướng/bài.'}
        </p>
      ) : (
        <p className="notice error-notice">Không tải được danh sách tướng và bài. Hãy thử vào lại sảnh.</p>
      )}

      {/* Collapsed by default so mobile users see core room controls without long scrolling. */}
      {packs && (
        <details className="sg-pool-details pool-editor sg-create-pool">
          <summary className="sg-pool-summary-line">
            <span className="sg-pool-summary-title">
              Chọn bể tướng và bể bài
              <span className="sg-pool-summary-badge">
                {activePacks}/{totalPacks} gói
                {adminDisabledPacks.length > 0 ? ` · Khóa ${adminDisabledPacks.length}` : ''}
              </span>
            </span>
            <span className="sg-accordion-caret" aria-hidden="true">▾</span>
          </summary>

          <div className="sg-pool-help-row">
            <p className="sg-pool-help-text">
              Bỏ chọn gói để loại toàn bộ tướng hoặc bài thuộc gói đó khỏi ván. Hệ thống sẽ tự động loại các lựa chọn không phù hợp với phòng này.
            </p>
            {userDisabledPacks.length > 0 && (
              <button
                type="button"
                className="sg-pool-reset-btn"
                disabled={busy}
                onClick={onResetUserPacks}
              >
                Khôi phục lựa chọn
              </button>
            )}
          </div>

          {packGroup('Bể tướng', packs.generals, 'generals')}
          {packGroup('Bể bài', packs.cards, 'cards')}
        </details>
      )}
    </div>
  );
}
