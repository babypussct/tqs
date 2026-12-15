import EffectSoundToggle from '../../EffectSoundToggle';
import type { PreGameModalId } from './PreGameDialogs';
import { identityInitial } from './identityInitial';

type OpenModal = (modal: Extract<PreGameModalId, 'guide' | 'support'>) => void;

type EntryHeaderProps = {
  variant: 'entry';
  onOpenModal: OpenModal;
};

type AuthenticatedHeaderProps = {
  variant: 'authenticated';
  username: string;
  roleLabel: string;
  onOpenModal: OpenModal;
};

export type PreGameHeaderProps = EntryHeaderProps | AuthenticatedHeaderProps;

function HeaderActions({ onOpenModal }: { onOpenModal: OpenModal }) {
  return (
    <>
        <button
          type="button"
          className="sg-icon-btn"
          title="Binh Thư Tân Thủ"
          aria-label="Binh Thư Tân Thủ"
          onClick={() => onOpenModal('guide')}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>
          </svg>
        </button>

        <EffectSoundToggle />

        <button
          type="button"
          className="sg-icon-btn"
          title="Quân Sư Hỗ Trợ"
          aria-label="Quân Sư Hỗ Trợ"
          onClick={() => onOpenModal('support')}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="10"/>
            <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/>
            <line x1="12" y1="17" x2="12.01" y2="17"/>
          </svg>
        </button>
    </>
  );
}

export default function PreGameHeader(props: PreGameHeaderProps) {
  if (props.variant === 'entry') {
    return <div className="sg-top-bar"><HeaderActions onOpenModal={props.onOpenModal} /></div>;
  }

  return (
    <header className="sg-lord-header">
      <div className="sg-lord-info">
        <div className="sg-lord-avatar-frame sg-identity-initial" aria-hidden="true">
          {identityInitial(props.username)}
        </div>
        <div className="sg-lord-meta">
          <div className="sg-lord-name-row">
            <span className="sg-lord-name" title={props.username}>{props.username}</span>
          </div>
          <span className="sg-lord-role">{props.roleLabel}</span>
        </div>
      </div>
      <div className="sg-top-controls" role="group" aria-label="Tiện ích Quốc Chiến">
        <HeaderActions onOpenModal={props.onOpenModal} />
      </div>
    </header>
  );
}
