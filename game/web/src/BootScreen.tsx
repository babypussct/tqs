import { useState } from 'react';
import type { BootStage } from './engine/bundle';
import type { GamePhase } from './store/gameStore';
import PreGameShell from './features/pregame/PreGameShell';
import PreGameHeader from './features/pregame/PreGameHeader';
import PreGameDialogs, { type PreGameModalId } from './features/pregame/PreGameDialogs';
import HeroShowcase from './features/entry/HeroShowcase';
import BootView from './features/entry/BootView';

interface BootScreenProps {
  phase: GamePhase;
  bootStage?: BootStage;
  progress: string;
  error: string | null;
  retry: () => void;
}

/** Standalone BootScreen compatibility wrapper around BootView + PreGameShell. */
export default function BootScreen({ phase, bootStage = 'manifest', progress, error, retry }: BootScreenProps) {
  const [activeModal, setActiveModal] = useState<PreGameModalId | null>(null);
  if (phase !== 'boot') return null;

  return (
    <PreGameShell
      className="theme-battlefield sg-entry-canvas sg-boot-canvas"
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
          <BootView bootStage={bootStage} progress={progress} error={error} retry={retry} />
        </div>
        <HeroShowcase />
      </div>
    </PreGameShell>
  );
}
