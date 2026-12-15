import { useState } from 'react';
import type { BootStage } from '../../engine/bundle';
import type { GameAdapter } from '../../engine/gameAdapter';
import PreGameShell from '../pregame/PreGameShell';
import PreGameHeader from '../pregame/PreGameHeader';
import PreGameDialogs, { type PreGameModalId } from '../pregame/PreGameDialogs';
import HeroShowcase from './HeroShowcase';
import BootView from './BootView';
import LoginView from './LoginView';

export interface EntryStageProps {
  phase: 'boot' | 'login';
  bootStage: BootStage;
  progress: string;
  error: string | null;
  retryBoot: () => void;
  adapter: GameAdapter;
  run: (action: () => void | Promise<void>) => void;
  busy: boolean;
}

/**
 * Unified pre-lobby stage spanning `boot` and `login`.
 * Background, top accessory bar, brand logo, HeroShowcase and shared dialogs
 * remain mounted across Boot -> Login transitions, while BootView unmounts
 * cleanly as soon as the app leaves the boot phase.
 */
export default function EntryStage({
  phase,
  bootStage,
  progress,
  error,
  retryBoot,
  adapter,
  run,
  busy,
}: EntryStageProps) {
  const [activeModal, setActiveModal] = useState<PreGameModalId | null>(null);

  return (
    <PreGameShell
      className={`theme-battlefield sg-entry-canvas ${phase === 'boot' ? 'sg-boot-canvas' : 'sg-login-canvas'}`}
      header={<PreGameHeader variant="entry" onOpenModal={setActiveModal} />}
      dialogs={<PreGameDialogs activeModal={activeModal} onSelect={setActiveModal} />}
      hiddenLabel="Phiên bản: Thử nghiệm"
    >
      <div className="sg-logo-area">
        <h1 className="sg-brand-title">
          <img className="sg-brand-lockup" src="/brand/logo-horizontal.png" alt="Tam Quốc Sát Mobile" />
        </h1>
      </div>

      <div className="sg-main-content sg-entry-main">
        <div className="sg-entry-action-col">
          {phase === 'boot' ? (
            <BootView bootStage={bootStage} progress={progress} error={error} retry={retryBoot} />
          ) : (
            <LoginView adapter={adapter} run={run} busy={busy} onOpenModal={setActiveModal} />
          )}
        </div>
        <HeroShowcase />
      </div>
    </PreGameShell>
  );
}
