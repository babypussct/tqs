import { useEffect, useState } from 'react';
import type { BootStage } from '../../engine/bundle';
import { GUOZHAN_TIPS } from '../../guozhanTips';
import { deriveBootProgressView } from './bootProgress';

export interface BootViewProps {
  bootStage?: BootStage;
  progress: string;
  error: string | null;
  retry: () => void;
}

export default function BootView({ bootStage = 'manifest', progress, error, retry }: BootViewProps) {
  const [tipIndex, setTipIndex] = useState(0);

  // BootView is only mounted during `phase === 'boot'`, so this interval is
  // automatically cleaned up when EntryStage transitions to LoginView.
  useEffect(() => {
    const timer = setInterval(() => {
      setTipIndex((prev) => (prev + 1) % GUOZHAN_TIPS.length);
    }, 5000);
    return () => clearInterval(timer);
  }, []);

  const nextTip = () => {
    setTipIndex((prev) => (prev + 1) % GUOZHAN_TIPS.length);
  };

  const currentTip = GUOZHAN_TIPS[tipIndex];
  const view = deriveBootProgressView(bootStage, progress, error);

  return (
    <div className="sg-loading-wrap" role="status" data-boot-stage={view.effectiveStage}>
      <div className="sg-dragon-bar-head">
        <span className="sg-loading-status-text">{view.statusText}</span>
        <span className="sg-loading-percent-number">{view.summaryText}</span>
      </div>

      <div
        className="sg-dragon-bar-frame"
        role="progressbar"
        aria-label="Tiến trình chuẩn bị game"
        aria-valuemin={0}
        aria-valuemax={view.totalSteps}
        aria-valuenow={view.completedCount}
        aria-valuetext={view.statusText}
      >
        <div
          className={`sg-dragon-bar-fill ${view.effectiveStage === 'error' ? 'is-error' : ''}`}
          style={{ width: `${view.fillPercent}%` }}
        />
      </div>

      <ol className="sg-boot-steps" aria-label="Các bước khởi động">
        {view.steps.map((step) => (
          <li
            key={step.stage}
            className={`sg-boot-step sg-boot-step-${step.status}`}
            data-step-stage={step.stage}
            data-step-status={step.status}
          >
            <span className="sg-boot-step-dot" aria-hidden="true">
              {step.status === 'done' ? '✓' : step.status === 'error' ? '!' : step.status === 'active' ? '●' : '○'}
            </span>
            <span className="sg-boot-step-label">{step.shortLabel}</span>
          </li>
        ))}
      </ol>

      {error && (
        <div className="notice error-notice sg-error-notice" role="alert">
          <span className="sg-error-copy">{error}</span>
          <button className="button small-button sg-retry-btn" type="button" onClick={retry}>
            Thử lại
          </button>
        </div>
      )}

      <button
        type="button"
        className="sg-tip-card"
        onClick={nextTip}
        title="Nhấp để đổi mẹo khác"
      >
        <span className="sg-tip-card-head">
          <span className="sg-tip-badge">MẸO QUỐC CHIẾN</span>
          <span className="sg-tip-title">{currentTip.title}</span>
          <span className="sg-tip-counter">{tipIndex + 1}/{GUOZHAN_TIPS.length}</span>
        </span>
        <span className="sg-tip-body">{currentTip.content}</span>
        <span className="sg-tip-footer-hint">Chạm để xem mẹo tiếp theo</span>
      </button>
    </div>
  );
}
