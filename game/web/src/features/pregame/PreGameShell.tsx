import type { ReactNode } from 'react';
import '../../styles/pregame-tokens.css';
import '../../styles/pregame.css';

interface PreGameShellProps {
  className: string;
  header?: ReactNode;
  children: ReactNode;
  dialogs?: ReactNode;
  hiddenLabel?: string;
}

export default function PreGameShell({
  className,
  header,
  children,
  dialogs,
  hiddenLabel,
}: PreGameShellProps) {
  return (
    <div className={`sg-pregame-shell sg-game-canvas ${className}`}>
      {header}
      {children}
      {dialogs}
      {hiddenLabel && <span className="sg-visually-hidden">{hiddenLabel}</span>}
    </div>
  );
}
