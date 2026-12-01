import { useState } from 'react';
import { soundManager } from './engine/webAudioSfx';

export default function EffectSoundToggle() {
  const [audioMuted, setAudioMuted] = useState(() => !soundManager.isEnabled());
  return (
    <button
      type="button"
      className="sg-icon-btn"
      title={audioMuted ? 'Bật hiệu ứng âm thanh' : 'Tắt hiệu ứng âm thanh'}
      onClick={() => {
        soundManager.setEnabled(audioMuted);
        setAudioMuted(!audioMuted);
      }}
    >
      {audioMuted ? (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
          <line x1="23" y1="9" x2="17" y2="15"/>
          <line x1="17" y1="9" x2="23" y2="15"/>
        </svg>
      ) : (
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
          <path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>
        </svg>
      )}
    </button>
  );
}
