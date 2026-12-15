import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { GameAdapter } from '../../engine/gameAdapter';
import { useGameStore } from '../../store/gameStore';
import PreGameShell from '../pregame/PreGameShell';
import PreGameHeader from '../pregame/PreGameHeader';
import PreGameDialogs, { type PreGameModalId } from '../pregame/PreGameDialogs';
import CreateRoomPanel from './CreateRoomPanel';
import RoomListPanel from './RoomListPanel';

export interface LobbyScreenProps {
  adapter: GameAdapter;
  run: (action: () => void | Promise<void>) => void;
  busy: boolean;
}

export default function LobbyView({ adapter, run, busy }: LobbyScreenProps) {
  const { rooms, sessionPolicyVersion } = useGameStore(
    useShallow((s) => ({
      rooms: s.rooms,
      sessionPolicyVersion: s.sessionPolicyVersion,
    })),
  );
  const username = adapter.getGameDisplayName();
  const [activeModal, setActiveModal] = useState<PreGameModalId | null>(null);

  return (
    <PreGameShell
      className="sg-lobby-screen"
      header={<PreGameHeader variant="authenticated" username={username} roleLabel="Người chơi" onOpenModal={setActiveModal} />}
      dialogs={<PreGameDialogs activeModal={activeModal} onSelect={setActiveModal} />}
      hiddenLabel="Quốc Chiến · Bản BETA"
    >
      <div className="sg-screen-heading-banner">
        <h1 className="sg-screen-title">SẢNH QUỐC CHIẾN</h1>
        <p className="sg-screen-subtitle">Bố trí phòng đấu và điểm tướng xuất chinh</p>
      </div>

      <div className="sg-main-content-scroll">
        <div className="sg-lobby-grid">
          <CreateRoomPanel
            adapter={adapter}
            sessionPolicyVersion={sessionPolicyVersion}
            busy={busy}
            onCreateRoom={(roomName, capacity, timeout, userDisabledPacks, disabledGenerals, modeSettings, password) => {
              run(() => adapter.createRoom(roomName, capacity, timeout, userDisabledPacks, disabledGenerals, modeSettings, password));
            }}
          />

          <RoomListPanel
            rooms={rooms}
            busy={busy}
            onRefresh={() => run(() => adapter.refreshRooms())}
            onJoin={(id, pw) => run(() => adapter.joinRoom(id, pw))}
            onObserve={(id, pw, mode) => run(() => adapter.observeRoom(id, pw, mode))}
          />
        </div>
      </div>
    </PreGameShell>
  );
}
