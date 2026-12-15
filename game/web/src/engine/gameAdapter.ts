import { isRecoverableTransportLoss, isRetryableSessionRefresh, isSessionRejection, SessionRecovery } from './recovery';
import { BOOT_STAGE_META, loadGatewayBundle, type BootStage, type LoadedBundle } from './bundle';
import { GameConnection, webSocketOpener } from './connection';
import { applyIncomingGameState, readGameState, useGameStore } from '../store/gameStore';
import { emptyBoard } from '../store/boardState';
import { projectNativeVfx } from '../store/nativeVfxEvents';
import { deriveRoomReadiness } from '../store/roomReadiness';
import { soundManager } from './webAudioSfx';
import { emptyGameplay, type GameplayItemType } from '../store/gameplayState';
import { connectionProgress, connectionError, userFacingError } from './connectionMessages';
import type { GameSession } from '../gameAuth';
import { normalizeInitialGeneralCount } from '../../../../src/game/gamePoolPacks';
import { localNameOverrideForTicket, localPlayerDisplayEvent } from './localPlayerName';
import type { InitialGeneralMetadata } from './generalSelection';
import { validateRoomPassword } from '../features/lobby/lobbyState';

export interface GameModeInfo {
  name: string;
  orig_name: string;
  minPlayer: number;
  maxPlayer: number;
}

export interface RoomPack { id: string; label: string; count: number }
export interface RoomPacks { generals: RoomPack[]; cards: RoomPack[] }
export interface RoomGeneral {
  id: string;
  trueName: string;
  kingdom?: string;
  subkingdom?: string;
  package: string;
  label: string;
}
export interface PoolSummary { generals: number; cards: number }

let nextSessionPolicyVersion = 0;

export class GameAdapter {
  private loaded: LoadedBundle | null = null;
  private connection: GameConnection | null = null;
  private generation = 0;
  private recovery: SessionRecovery | null = null;
  private readonly gateway: string;
  private gameSession: GameSession | null = null;

  constructor(gateway: string, private readonly beforeEntry?: () => Promise<void>) {
    this.gateway = gateway.replace(/\/$/, '');
  }

  private setGameSession(session: GameSession): void {
    this.gameSession = session;
    readGameState().update({ sessionPolicyVersion: ++nextSessionPolicyVersion });
  }

  async boot(signal?: AbortSignal): Promise<void> {
    const generation = ++this.generation;
    let lastStage: BootStage = 'manifest';
    useGameStore.getState().update({
      phase: 'boot',
      error: null,
      bootStage: 'manifest',
      progress: BOOT_STAGE_META.manifest.label,
    });
    try {
      const loaded = await loadGatewayBundle(this.gateway, signal, (progress, bootStage) => {
        lastStage = bootStage;
        if (this.generation === generation) useGameStore.getState().update({ progress, bootStage });
      });
      if (generation !== this.generation || signal?.aborted) return;
      this.loaded = loaded;
      useGameStore.getState().update({
        phase: 'login',
        manifest: loaded.manifest,
        bootStage: 'ready',
        progress: BOOT_STAGE_META.ready.label,
      });
    } catch (error) {
      if (generation !== this.generation || signal?.aborted) return;
      // Preserve the exact stage that failed so BootView can mark prior steps
      // done and highlight the failed step with `!` instead of resetting all steps.
      useGameStore.getState().update({
        bootStage: lastStage,
        progress: '',
        error: userFacingError(error, 'boot'),
      });
    }
  }

  async login(session: GameSession): Promise<void> {
    await this.beforeEntry?.();
    if (!this.loaded) throw new Error('Dữ liệu chiến trường chưa được nạp xong. Vui lòng tải lại trang.');
    const name = session.nativeName.trim();
    if (!name || !session.ticket || session.expiresAt <= Math.floor(Date.now() / 1000)) {
      throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');
    }
    this.setGameSession(session);
    this.disconnect();
    const generation = ++this.generation;
    const store = useGameStore.getState();
    store.update({ progress: 'Đang khởi tạo trận địa…', error: null,
      phase: 'login', connection: { kind: 'booting' }, rooms: [], players: [], observers: [], ownId: null, roomIsObserver: false, fakeSkills: [], regularSkills: [], result: null, board: emptyBoard() });
    useGameStore.getState().update({ gameplay: emptyGameplay() });

    // The browser keeps only the short-lived signed ticket in the connection.
    // The native server accepts it only after its HMAC and expiry checks; the
    // old arbitrary username/password auto-registration path is disabled when
    // tqsAuthRequired is enabled in the native deployment.
    // Freeze the fallback for this connection. Refreshing login credentials on
    // reconnect must not rename an existing in-game ServerPlayer: native keeps
    // that player and its public name until the match ends.
    const localNameOverride = localNameOverrideForTicket(session.ticket, session.displayName);
    let hadOnline = false;
    let restoringMatch = false;
    let serverRejected = false;
    let recovery: SessionRecovery;
    const endSession = (reason: unknown) => {
      recovery.stop();
      readGameState().update({ phase: 'login', pendingRequest: null, skillInvoke: null, fakeSkills: [], regularSkills: [], initialGeneral: null, observers: [], roomIsObserver: false,
        board: emptyBoard(), gameplay: emptyGameplay(), result: null,
        progress: '', error: readGameState().error || connectionError(reason) });
    };
    const openSocket = webSocketOpener((() => {
      const url = new URL(`${this.gateway}/ws`, location.href);
      url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
      return url.href;
    })(), () => this.gameSession?.gatewayAdmission);
    const connection = new GameConnection({
      files: this.loaded.files, username: name, password: session.ticket,
      md5: this.loaded.manifest.md5,
      uuid: crypto.randomUUID(),
      wasmUrl: `${import.meta.env.BASE_URL}glue.wasm`,
      openSocket: (handlers) => openSocket({
        ...handlers,
        onData: (bytes) => applyIncomingGameState(() => handlers.onData(bytes)),
      }),
      onUi: (command, data) => {
        if (generation !== this.generation) return;
        if (isSessionRejection(connection.getStatus(), command, data)) { serverRejected = true; recovery.stop(); }
        const before = readGameState();
        before.dispatch(command, localPlayerDisplayEvent(command, data, before.ownId, localNameOverride));
        const after = readGameState();
        if (command === 'Reconnect') restoringMatch = false;
        if (connection.getStatus().kind !== 'online') return;
        if (command === 'StartGame') {
          if (before.phase === 'room' && !restoringMatch) soundManager.playNativeSoundPath('./audio/system/gamestart');
        } else if (command === 'GameOver' && before.phase === 'playing' && !restoringMatch) {
          const outcome = after.result?.outcome;
          if (outcome === 'win' || outcome === 'loss' || outcome === 'draw') {
            soundManager.playNativeSoundPath(`./audio/system/${outcome === 'loss' ? 'lose' : outcome}`);
          }
        } else if (before.phase === 'room' && after.phase === 'room' && !restoringMatch) {
          const wasReady = deriveRoomReadiness(before.players, before.capacity, before.ownId, before.roomIsObserver).isAllReady;
          const isReady = deriveRoomReadiness(after.players, after.capacity, after.ownId, after.roomIsObserver).isAllReady;
          if (!wasReady && isReady) soundManager.playNativeSoundPath('./audio/system/ready');
        }
        if (before.phase !== 'playing' || restoringMatch || command !== 'LogEvent') return;
        // Play ordered native notifications before a GameOver can clear the board.
        // Registry lookup must run after the current Lua callback has returned.
        for (const event of projectNativeVfx(command, data)) {
          if (event.kind === 'sound') soundManager.playNativeSoundPath(event.path, undefined, false);
          else if (event.kind === 'damage') soundManager.playDamageSound(event.damageType, event.damageNum);
          else if (event.kind === 'losehp') soundManager.playLoseHpSound();
          else if (event.kind === 'losemaxhp') soundManager.playLoseMaxHpSound();
          else if (event.kind === 'death_sound') {
            const player = before.board.player[event.targetPlayerId];
            if (player?.general) soundManager.playNamedVoice('death', player.general, player.generalExtension ?? undefined);
          } else if (event.kind === 'skill_sound') {
            queueMicrotask(() => {
              if (generation !== this.generation) return;
              let extension: string | undefined;
              try { extension = this.getSkillAudioExtension(event.name); } catch { /* Registry may be unavailable. */ }
              soundManager.playNamedVoice('skill', event.name, extension, event.index);
            });
          }
        }
      },
      onStatus: (status) => {
        if (generation !== this.generation) return;
        readGameState().update({ connection: status, progress: connectionProgress(status) });
        if (status.kind === 'online') {
          hadOnline = true;
          recovery.restored();
          // EnterLobby fires before GameConnection commits its online status.
          // The upstream Setup callback has already populated Self by now.
          const ownId = connection.lua.eval<number | null>('return Self and Self.id or nil');
          readGameState().update({ ownId });
          if (readGameState().phase === 'lobby') this.refreshRooms();
        }
        if (status.kind === 'closed') {
          if (hadOnline && !serverRejected && isRecoverableTransportLoss(status.reason)) recovery.lost();
          else endSession(status.reason);
        }
      },
      onRequest: (request) => {
        if (generation === this.generation) readGameState().update({ pendingRequest: request,
          ...(request?.command === 'AskForSkillInvoke' ? { skillInvoke: request.skillInvokePrompt ?? null } : {}),
          ...(!request ? { skillInvoke: null, initialGeneral: null, gameplay: emptyGameplay() } : {}) });
      },
      log: (level, msg) => {
        if (level === 'error') console.error(`[FreeKill Lua] ${msg}`);
        else if (level === 'warn' && msg.startsWith('AskForCardsAndChoice prompt rejected'))
          console.warn(`[FreeKill Lua] ${msg}`);
      },
    });
    recovery = new SessionRecovery({
      waiting: (attempt) => {
        if (generation !== this.generation) return;
        restoringMatch ||= readGameState().phase === 'playing';
        readGameState().update({ progress: `Mất kết nối. Đang thử khôi phục phiên (${attempt}/5)…`,
          pendingRequest: null, skillInvoke: null, fakeSkills: [], regularSkills: [], initialGeneral: null, gameplay: emptyGameplay(), board: emptyBoard() });
      },
      connect: (isCurrent) => {
        if (generation !== this.generation) return;
        void this.refreshSessionBeforeReconnect(connection, generation, isCurrent, (error) => {
          if (isRetryableSessionRefresh(error)) recovery.lost();
          else endSession(error);
        });
      },
      timeout: () => { if (generation === this.generation) connection.abortTransport('recovery timeout'); },
      exhausted: () => { if (generation === this.generation) endSession('Không thể khôi phục sau 5 lần thử. Hãy kiểm tra mạng và đăng nhập lại.'); },
    });
    this.recovery = recovery;
    this.connection = connection;
    try {
      await connection.start();
      if (generation !== this.generation) return;
    } catch (error) {
      if (generation !== this.generation) return;
      this.disconnect();
      useGameStore.getState().update({ phase: 'login', progress: '', error: userFacingError(error, 'connection') });
    }
  }

  private async refreshSessionBeforeReconnect(connection: GameConnection, generation: number,
    isCurrent: () => boolean, refreshFailed: (reason: unknown) => void) {
    const active = () => isCurrent() && generation === this.generation && this.connection === connection;
    try {
      const { createGameSessionForCurrentUser } = await import('../gameAuth');
      const session = await createGameSessionForCurrentUser();
      if (!active()) return;
      this.setGameSession(session);
      connection.updateCredentials(session.nativeName, session.ticket);
      connection.connect();
    } catch (error) {
      if (active()) refreshFailed(error);
    }
  }

  private requireConnection(): GameConnection {
    if (!this.connection || this.connection.getStatus().kind !== 'online') {
      throw new Error('Chưa xác thực với máy chủ');
    }
    return this.connection;
  }

  private notify(command: string, data: unknown) {
    this.requireConnection().lua.call('__web_notify', command, data);
  }

  refreshRooms() { this.notify('RefreshRoomList', ''); }

  getRoomPacks(): RoomPacks {
    return this.requireConnection().lua.call<RoomPacks>('__web_room_packs', 'new_heg_mode');
  }

  getAdminPackRestrictions(packs?: RoomPacks): { disabled: string[]; unsupported: string[] } {
    const policy = this.gameSession?.poolPolicy;
    if (!policy) return { disabled: [], unsupported: [] };
    // Saved policies can outlive the installed mode whitelist; rely on the
    // live Lua inventory before passing locks to the strict pool validator.
    const available = packs ?? this.getRoomPacks();
    const known = new Set([...available.generals, ...available.cards].map((pack) => pack.id));
    const ids = [...new Set([...policy.disabledPacks.generals, ...policy.disabledPacks.cards])];
    return {
      disabled: ids.filter((id) => known.has(id)),
      unsupported: ids.filter((id) => !known.has(id)),
    };
  }

  getAdminDisabledPacks(): string[] {
    return this.getAdminPackRestrictions().disabled;
  }

  getGameDisplayName(): string {
    const { phase, ownId, players, observers } = useGameStore.getState();
    if ((phase === 'room' || phase === 'playing') && ownId !== null) {
      const roomName = players.find((player) => player.id === ownId)?.name ??
        observers.find((observer) => observer.id === ownId)?.name;
      if (roomName) return roomName;
    }
    return this.gameSession?.displayName || 'Chúa Công';
  }

  getInitialGeneralCount(): number {
    return normalizeInitialGeneralCount(this.gameSession?.poolPolicy.generalNum);
  }

  getRoomGenerals(disabledPacks: string[] = []): RoomGeneral[] {
    return this.requireConnection().lua.call<RoomGeneral[]>('__web_room_generals', 'new_heg_mode', disabledPacks);
  }

  getRoomPoolSummary(disabledPacks: string[], disabledGenerals: string[] = []): PoolSummary {
    return this.requireConnection().lua.call<PoolSummary>('__web_room_pool_summary', 'new_heg_mode', disabledPacks, disabledGenerals);
  }

  private async refreshGameSession(): Promise<void> {
    const current = this.gameSession;
    if (!current) throw new Error('Chưa có phiên TQSShop để tạo phòng');
    const { createGameSessionForCurrentUser } = await import('../gameAuth');
    const refreshed = await createGameSessionForCurrentUser();
    if (refreshed.uid !== current.uid || refreshed.nativeName !== current.nativeName) {
      throw new Error('Danh tính TQSShop đã thay đổi. Hãy ngắt kết nối và đăng nhập lại.');
    }
    this.setGameSession(refreshed);
    this.connection?.updateCredentials(refreshed.nativeName, refreshed.ticket);
  }

  async createRoom(
    name: string,
    capacity: number,
    timeout = 30,
    userDisabledPacks: string[] = [],
    disabledGenerals: string[] = [],
    modeSettings: Record<string, boolean> = {},
    password = '',
  ) {
    const roomName = name.trim();
    if (!roomName || roomName.length > 80) throw new Error('Tên phòng phải dài từ 1 đến 80 ký tự');
    const passwordError = validateRoomPassword(password);
    if (passwordError) throw new Error(passwordError);
    await this.beforeEntry?.();
    await this.refreshGameSession();
    const conn = this.requireConnection();
    const feasible = conn.lua.call<boolean>('__web_room_feasible', 'new_heg_mode', capacity, timeout);
    if (!feasible) throw new Error('Số người chơi không hợp lệ theo luật Quốc Chiến');
    // Only player choices cross the UI boundary. Recompute mandatory restrictions
    // from the refreshed session so a lifted admin lock cannot survive in the packet.
    const effectiveDisabledPacks = [...new Set([...this.getAdminDisabledPacks(), ...userDisabledPacks])];
    const pool = this.getRoomPoolSummary(effectiveDisabledPacks, disabledGenerals);
    const generalNum = this.getInitialGeneralCount();
    if (pool.generals < capacity * generalNum) {
      throw new Error(`Bể tướng còn ${pool.generals} tướng khác tên, cần ít nhất ${capacity * generalNum} cho ${capacity} người.`);
    }
    if (pool.cards < capacity * 4) {
      throw new Error(`Bể bài còn ${pool.cards} lá, cần ít nhất ${capacity * 4} lá chia ban đầu.`);
    }
    // Match native _game settings: choosing generals and creating requests
    // require generalNum/generalTimeout; luckTime controls the opening redraw.
    // Never persist or log room passwords in store/storage; native Room::setSettings
    // extracts Room::password and strips it from stored/broadcast CBOR settings.
    const settings = { gameMode: 'new_heg_mode', roomName, password,
      _game: { generalNum, generalTimeout: timeout, timeoutAsGeneralTimeout: true,
        luckTime: 0, enableFreeAssign: false, enableDeputy: true,
        disableSameConvert: false, enableObserverViewCard: false, enableObserverViewFakeSkills: false },
      _mode: Object.fromEntries(Object.entries(modeSettings).filter(([key, value]) =>
        ['old_battle_royal', 'enterBattleRoyalOnFirstShuffle', 'revealAllOnStart'].includes(key) && typeof value === 'boolean')),
      disabledPack: effectiveDisabledPacks, disabledGenerals: [...disabledGenerals] };
    this.notify('CreateRoom', [roomName, capacity, timeout, settings]);
  }

  async joinRoom(roomId: number, password = '') {
    if (!Number.isInteger(roomId) || roomId <= 0) throw new Error('ID phòng không hợp lệ');
    await this.beforeEntry?.();
    this.notify('EnterRoom', [roomId, password]);
  }

  async observeRoom(roomId: number, password = '', mode = '') {
    if (!Number.isInteger(roomId) || roomId <= 0) throw new Error('ID phòng không hợp lệ');
    await this.beforeEntry?.();
    const request: unknown[] = [roomId, password];
    // The exact gateway manifest is the production capability source. The
    // test globals remain available for isolated negative probes, but cannot
    // make a legacy gateway send a v1 observer packet by accident.
    const testGlobals = globalThis as typeof globalThis & {
      __tqsCardWireVersion?: unknown;
      __tqsCardWireObserverMode?: unknown;
    };
    const cardWireVersion = testGlobals.__tqsCardWireVersion === 1 ||
      this.loaded?.manifest.cardWireVersion === 1 ? 1 : 0;
    const observerMode = testGlobals.__tqsCardWireObserverMode;
    if (mode === 'new_heg_mode' && cardWireVersion === 1) {
      // The negative modes are an isolated native-compatibility probe. They
      // are inert unless the QA runner explicitly installs the corresponding
      // init-script value; the ordinary path remains the fixed v1 marker.
      const capability = observerMode === 'wrong-version'
        ? 'card_wire_capability,2,TQS_HEG_CARD_WIRE,new_heg_mode'
        : observerMode === 'wrong-protocol'
        ? 'card_wire_capability,1,OTHER_CARD_WIRE,new_heg_mode'
        : observerMode === 'wrong-mode'
        ? 'card_wire_capability,1,TQS_HEG_CARD_WIRE,classic_mode'
        : observerMode === 'missing'
        ? null
        : 'card_wire_capability,1,TQS_HEG_CARD_WIRE,new_heg_mode';
      if (capability) request.push(capability);
    }
    this.notify('ObserveRoom', request);
  }

  ready() { this.notify('Ready', ''); }
  start() { this.notify('StartGame', ''); }
  addBot() { this.notify('AddRobot', ''); }
  switchToObserver() { this.notify('SwitchToObserver', ''); }
  switchToPlayer() { this.notify('SwitchToPlayer', ''); }
  leaveRoom() { this.notify('QuitRoom', ''); }
  toggleTrust() {
    if (useGameStore.getState().phase !== 'playing') throw new Error('BOT chơi hộ chỉ dùng trong ván đang chạy');
    this.requireConnection().toggleTrust();
  }

  prelightSkill(skillName: string, prelight: boolean) {
    if (useGameStore.getState().phase !== 'playing') throw new Error('Prelight chỉ dùng trong ván đang chạy');
    this.requireConnection().prelightSkill(skillName, prelight);
  }

  getModes(): GameModeInfo[] {
    return this.requireConnection().lua.call<GameModeInfo[]>('GetGameModes');
  }

  /** Forward only a user's explicit decision to the current Lua request. */
  sendUiAction(requestId: number, choice: 'OK' | 'Cancel') {
    this.requireConnection().respondToSkillInvoke(requestId, choice);
  }

  respondToChoices(requestId: number, selected: string[]) {
    this.requireConnection().respondToChoices(requestId, selected);
  }

  getCardSelectionView(requestId: number, selected: string[]) {
    return this.requireConnection().getCardSelectionView(requestId, selected);
  }

  respondToCardSelection(requestId: number, selected: string[], cancel = false) {
    this.requireConnection().respondToCardSelection(requestId, selected, cancel);
  }

  getCardsAndChoiceView(requestId: number, selected: string[]) {
    return this.requireConnection().getCardsAndChoiceView(requestId, selected);
  }

  respondToCardsAndChoice(requestId: number, selected: string[], choice: string, cancel = false) {
    this.requireConnection().respondToCardsAndChoice(requestId, selected, choice, cancel);
  }

  getNativeDialogView(requestId: number) { return this.requireConnection().getNativeDialogView(requestId); }
  selectNativeGeneral(requestId: number, token: string) { this.requireConnection().selectNativeGeneral(requestId, token); }
  moveNativeDialogCard(requestId: number, token: string, area: number, index: number) {
    this.requireConnection().moveNativeDialogCard(requestId, token, area, index);
  }
  respondToNativeDialog(requestId: number, token?: string, cancel = false) {
    this.requireConnection().respondToNativeDialog(requestId, token, cancel);
  }

  updateRequestUI(requestId: number, type: GameplayItemType, id: string | number,
    action: 'click' | 'update' | 'finish', data: unknown) {
    this.requireConnection().updateRequestUI(requestId, type, id, action, data);
  }

  finishDirectInteraction(requestId: number, id: string | number, data: unknown) {
    this.requireConnection().finishDirectInteraction(requestId, id, data);
  }

  getInitialGeneralKingdoms(requestId: number, main: string, deputy: string) {
    return this.requireConnection().getInitialGeneralKingdoms(requestId, main, deputy);
  }

  getInitialGeneralMetadata(requestId: number, generals: readonly string[]): InitialGeneralMetadata[] {
    return this.requireConnection().getInitialGeneralMetadata(requestId, generals);
  }

  getGeneralLabels(generals: string[]): string[] {
    return this.requireConnection().lua.call<string[]>('__web_general_labels', generals);
  }

  /** Display-only registry lookup. Never sends a gameplay action to the server. */
  getGeneralSkills(general: string): string[] {
    return this.requireConnection().lua.call<string[]>('__web_general_skill_names', general);
  }

  getSkillAudioExtension(name: string): string {
    return this.requireConnection().lua.call<string>('__web_skill_audio_extension', name);
  }

  chooseInitialGenerals(requestId: number, main: string, deputy: string, kingdom: string) {
    this.requireConnection().respondToInitialGeneral(requestId, main, deputy, kingdom);
  }

  disconnect() {
    this.recovery?.stop();
    this.recovery = null;
    ++this.generation;
    const old = this.connection;
    this.connection = null;
    if (old) {
      old.close();
      old.lua.close();
    }
  }
}
