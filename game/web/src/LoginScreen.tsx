import { useState } from 'react';
import type { GameAdapter } from './engine/gameAdapter';
import PreGameShell from './features/pregame/PreGameShell';
import PreGameHeader from './features/pregame/PreGameHeader';
import PreGameDialogs, { type PreGameModalId } from './features/pregame/PreGameDialogs';
import HeroShowcase from './features/entry/HeroShowcase';
import LoginView from './features/entry/LoginView';

interface LoginScreenProps {
  adapter: GameAdapter;
  run: (action: () => void | Promise<void>) => void;
  busy: boolean;
}

/** Standalone LoginScreen compatibility wrapper around LoginView + PreGameShell. */
export default function LoginScreen({ adapter, run, busy }: LoginScreenProps) {
  const [activeModal, setActiveModal] = useState<PreGameModalId | null>(null);

  return (
    <PreGameShell
      className="theme-battlefield sg-entry-canvas sg-login-canvas"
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
          <LoginView adapter={adapter} run={run} busy={busy} onOpenModal={setActiveModal} />
        </div>
        <HeroShowcase />
      </div>
    </PreGameShell>
  );
}
