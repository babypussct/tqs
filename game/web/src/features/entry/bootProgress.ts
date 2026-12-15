import { BOOT_STAGE_META, type BootStage } from '../../engine/bundle';

export type BootStepStage = Exclude<BootStage, 'ready' | 'error'>;
export type BootStepStatus = 'done' | 'active' | 'pending' | 'error';

export interface BootStepItem {
  stage: BootStepStage;
  shortLabel: string;
  status: BootStepStatus;
}

export interface BootProgressView {
  effectiveStage: BootStage;
  statusText: string;
  summaryText: string;
  completedCount: number;
  totalSteps: number;
  fillPercent: number;
  steps: BootStepItem[];
}

export const BOOT_STEPS: readonly { stage: BootStepStage; shortLabel: string }[] = [
  { stage: 'manifest', shortLabel: 'Kiểm tra phiên bản' },
  { stage: 'download', shortLabel: 'Tải dữ liệu' },
  { stage: 'checksum', shortLabel: 'Xác minh dữ liệu' },
  { stage: 'unpack', shortLabel: 'Chuẩn bị tài nguyên' },
];

const ACTIVE_FILL_PERCENT: Record<BootStage, number> = {
  manifest: 12,
  download: 36,
  checksum: 62,
  unpack: 86,
  ready: 100,
  error: 0,
};

/**
 * Derive honest stage-based boot progress:
 * - Completed steps are distinguished from the currently active step.
 * - Unpacking (step 4 active) reports 3/4 completed (~86%), never 100%,
 *   so 100% / 4/4 only appears when the bundle reaches `ready`.
 */
export function deriveBootProgressView(
  stage: BootStage,
  progressMessage: string,
  error: string | null,
): BootProgressView {
  const effectiveStage: BootStage = error ? 'error' : stage;
  const totalSteps = BOOT_STEPS.length;

  if (effectiveStage === 'error') {
    const failedIndex = stage !== 'error' && stage !== 'ready'
      ? BOOT_STEPS.findIndex((item) => item.stage === stage)
      : -1;
    return {
      effectiveStage: 'error',
      statusText: BOOT_STAGE_META.error.label,
      summaryText: 'Gián đoạn',
      completedCount: failedIndex > 0 ? failedIndex : 0,
      totalSteps,
      fillPercent: 0,
      steps: BOOT_STEPS.map((item, idx) => ({
        stage: item.stage,
        shortLabel: item.shortLabel,
        status: failedIndex === -1
          ? 'pending'
          : idx < failedIndex
          ? 'done'
          : idx === failedIndex
          ? 'error'
          : 'pending',
      })),
    };
  }

  if (effectiveStage === 'ready') {
    return {
      effectiveStage: 'ready',
      statusText: progressMessage || BOOT_STAGE_META.ready.label,
      summaryText: `Hoàn tất ${totalSteps}/${totalSteps}`,
      completedCount: totalSteps,
      totalSteps,
      fillPercent: ACTIVE_FILL_PERCENT.ready,
      steps: BOOT_STEPS.map((item) => ({
        stage: item.stage,
        shortLabel: item.shortLabel,
        status: 'done',
      })),
    };
  }

  const activeIndex = Math.max(0, BOOT_STEPS.findIndex((item) => item.stage === effectiveStage));
  const completedCount = activeIndex;
  return {
    effectiveStage,
    statusText: progressMessage || BOOT_STAGE_META[effectiveStage].label,
    summaryText: `Bước ${activeIndex + 1}/${totalSteps}`,
    completedCount,
    totalSteps,
    fillPercent: ACTIVE_FILL_PERCENT[effectiveStage],
    steps: BOOT_STEPS.map((item, idx) => ({
      stage: item.stage,
      shortLabel: item.shortLabel,
      status: idx < activeIndex ? 'done' : idx === activeIndex ? 'active' : 'pending',
    })),
  };
}
