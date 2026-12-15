import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  canStartGoogleLogin,
  createRetryableOnce,
  deriveAuthLifecycleState,
  isAuthRetryState,
} from '../src/features/entry/authInitState';
import { deriveBootProgressView } from '../src/features/entry/bootProgress';
import { BRAND_SHOWCASE_ENTRY, HEGEMONY_SHOWCASE_GENERALS } from '../src/features/entry/heroShowcaseData';
import { generalArtCandidates } from '../src/generalArt';
import { BOOT_STAGE_META } from '../src/engine/bundle';
import { GameAdapter } from '../src/engine/gameAdapter';
import { useGameStore } from '../src/store/gameStore';
import { roomSeatReadiness, deriveRoomReadiness } from '../src/store/roomReadiness';
import { identityInitial } from '../src/features/pregame/identityInitial';
import {
  filterAndSortRooms,
  mergeDisabledPacks,
  ROOM_PASSWORD_MAX_LENGTH,
  summarizeRooms,
  toggleUserDisabledPack,
  validateRoomPassword,
} from '../src/features/lobby/lobbyState';
import { formatRoomMode, getPackLabel } from '../src/features/lobby/packLocalization';
import { buildQaGeneralPlan, readQaGeneralScenario } from '../src/features/lobby/qaScenario';

const rootDir = fileURLToPath(new URL('..', import.meta.url));

test('createRetryableOnce clears rejected attempts so persistence retry succeeds', async () => {
  let calls = 0;
  const init = createRetryableOnce(async () => {
    calls += 1;
    if (calls === 1) throw new Error('storage blocked');
  });

  await assert.rejects(init(), /storage blocked/);
  assert.equal(calls, 1);

  // Subsequent retry must re-run instead of replaying the rejected promise.
  await init();
  assert.equal(calls, 2);

  // Once resolved, further calls reuse the memoized resolved promise.
  await init();
  assert.equal(calls, 2);
});

test('createRetryableOnce shares in-flight attempt across concurrent callers', async () => {
  let calls = 0;
  let release!: () => void;
  const init = createRetryableOnce(() => {
    calls += 1;
    return new Promise<void>((resolve) => {
      release = resolve;
    });
  });

  const first = init();
  const second = init();
  assert.equal(calls, 1);
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

test('createRetryableOnce does not cache synchronous throws', async () => {
  let calls = 0;
  const init = createRetryableOnce(() => {
    calls += 1;
    if (calls === 1) throw new Error('sync failure');
    return Promise.resolve();
  });

  await assert.rejects(init(), /sync failure/);
  await init();
  assert.equal(calls, 2);
});

test('auth init lifecycle covers initializing, ready, failed, retrying and authenticated states', () => {
  assert.equal(deriveAuthLifecycleState('initializing', false), 'initializing');
  assert.equal(deriveAuthLifecycleState('initializing', true), 'initializing');
  assert.equal(deriveAuthLifecycleState('ready', false), 'ready');
  assert.equal(deriveAuthLifecycleState('ready', true), 'authenticated');
  assert.equal(deriveAuthLifecycleState('failed', false), 'failed');
  assert.equal(deriveAuthLifecycleState('retrying', false), 'retrying');

  assert.equal(canStartGoogleLogin('initializing'), false);
  assert.equal(canStartGoogleLogin('failed'), false);
  assert.equal(canStartGoogleLogin('retrying'), false);
  assert.equal(canStartGoogleLogin('ready'), true);
  assert.equal(canStartGoogleLogin('authenticated'), true);

  assert.equal(isAuthRetryState('failed'), true);
  assert.equal(isAuthRetryState('retrying'), true);
  assert.equal(isAuthRetryState('initializing'), false);
  assert.equal(isAuthRetryState('ready'), false);
  assert.equal(isAuthRetryState('authenticated'), false);
});

test('structured boot stages define ordered steps and error state', () => {
  assert.deepEqual(
    [
      BOOT_STAGE_META.manifest.step,
      BOOT_STAGE_META.download.step,
      BOOT_STAGE_META.checksum.step,
      BOOT_STAGE_META.unpack.step,
      BOOT_STAGE_META.ready.step,
    ],
    [1, 2, 3, 4, 4],
  );
  assert.equal(BOOT_STAGE_META.error.step, 0);
  assert.equal(BOOT_STAGE_META.error.totalSteps, 4);
});

test('M1/M3 structural contracts: retryable persistence, EntryStage BootView unmount, semantic tip button, shared SystemDialog', () => {
  const appSource = readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf8');
  const entryStageSource = readFileSync(path.join(rootDir, 'src/features/entry/EntryStage.tsx'), 'utf8');
  const bootViewSource = readFileSync(path.join(rootDir, 'src/features/entry/BootView.tsx'), 'utf8');
  const loginViewSource = readFileSync(path.join(rootDir, 'src/features/entry/LoginView.tsx'), 'utf8');
  const authSource = readFileSync(path.join(rootDir, 'src/gameAuth.ts'), 'utf8');
  const dialogSource = readFileSync(path.join(rootDir, 'src/features/pregame/PreGameDialogs.tsx'), 'utf8');

  // App mounts unified EntryStage for boot/login and drops the hidden app-header DOM.
  assert.match(appSource, /\(snapshot\.phase === 'boot' \|\| snapshot\.phase === 'login'\) && \(\s*<EntryStage/);
  assert.doesNotMatch(appSource, /<header className="app-header">/);

  // EntryStage mounts BootView strictly in boot phase and uses PreGameDialogs.
  assert.match(entryStageSource, /phase === 'boot' \? \(\s*<BootView/);
  assert.match(entryStageSource, /<PreGameDialogs/);

  // BootView uses structured progress helper and a semantic <button> for tips (no div role="button").
  assert.match(bootViewSource, /deriveBootProgressView/);
  assert.match(bootViewSource, /<button[\s\S]*className="sg-tip-card"/);
  assert.doesNotMatch(bootViewSource, /role="button"|estimatePercent|humanizeProgress|sg-modal-backdrop/);

  // LoginView exposes retry recovery when prepareGameAuth fails.
  assert.match(loginViewSource, /Thử lại khởi tạo/);
  assert.match(loginViewSource, /runAuthPrepare\('retrying'\)/);

  // gameAuth uses retryable persistence init instead of a sticky rejected promise.
  assert.match(authSource, /createRetryableOnce/);
  assert.doesNotMatch(authSource, /persistenceReady \?\?=/);

  // PreGameDialogs delegates to native SystemDialog and describes valid Hegemony pairs accurately.
  assert.match(dialogSource, /<SystemDialog/);
  assert.match(dialogSource, /cặp tướng hợp lệ theo luật Quốc Chiến/);
});

test('M3 boot progress distinguishes active vs completed steps and never reports 100% during unpack', () => {
  const manifest = deriveBootProgressView('manifest', '', null);
  assert.equal(manifest.completedCount, 0);
  assert.ok(manifest.fillPercent > 0 && manifest.fillPercent < 100);
  assert.deepEqual(manifest.steps.map((s) => s.status), ['active', 'pending', 'pending', 'pending']);

  const download = deriveBootProgressView('download', '', null);
  assert.equal(download.completedCount, 1);
  assert.deepEqual(download.steps.map((s) => s.status), ['done', 'active', 'pending', 'pending']);

  const checksum = deriveBootProgressView('checksum', '', null);
  assert.equal(checksum.completedCount, 2);
  assert.deepEqual(checksum.steps.map((s) => s.status), ['done', 'done', 'active', 'pending']);

  const unpack = deriveBootProgressView('unpack', '', null);
  assert.equal(unpack.completedCount, 3);
  assert.ok(unpack.fillPercent < 100, 'unpack must never report 100% before ready');
  assert.deepEqual(unpack.steps.map((s) => s.status), ['done', 'done', 'done', 'active']);

  const ready = deriveBootProgressView('ready', '', null);
  assert.equal(ready.completedCount, 4);
  assert.equal(ready.fillPercent, 100);
  assert.deepEqual(ready.steps.map((s) => s.status), ['done', 'done', 'done', 'done']);

  const failedChecksum = deriveBootProgressView('checksum', '', 'Checksum mismatch');
  assert.equal(failedChecksum.effectiveStage, 'error');
  assert.equal(failedChecksum.fillPercent, 0);
  assert.deepEqual(failedChecksum.steps.map((s) => s.status), ['done', 'done', 'error', 'pending']);
});

test('M3 HeroShowcase separates promotional brand artwork from shipped playable Hegemony portraits', () => {
  assert.equal(BRAND_SHOWCASE_ENTRY.kind, 'brand');
  assert.equal(existsSync(path.join(rootDir, 'public', BRAND_SHOWCASE_ENTRY.img.slice(1))), true);

  assert.equal(HEGEMONY_SHOWCASE_GENERALS.length, 4);
  const kingdoms = new Set(HEGEMONY_SHOWCASE_GENERALS.map((g) => g.kingdom));
  assert.deepEqual([...kingdoms].sort(), ['qun', 'shu', 'wei', 'wu']);

  for (const general of HEGEMONY_SHOWCASE_GENERALS) {
    assert.equal(general.kind, 'general');
    assert.equal(general.packId, 'hegemony_standard');
    const candidates = generalArtCandidates({ name: general.generalId });
    assert.ok(candidates.includes(general.img), `Portrait ${general.img} must be a canonical art candidate for ${general.generalId}`);
    assert.equal(existsSync(path.join(rootDir, 'public', general.img.slice(1))), true,
      `Shipped portrait file missing for ${general.generalId}: ${general.img}`);
  }
});

test('M2 packLocalization resolves pack IDs, Chinese labels, translations, and room modes', () => {
  assert.equal(getPackLabel({ id: 'hegemony_standard', label: 'Hegemony Standard', count: 50 }, (k) => k), 'Quốc Chiến Tiêu Chuẩn');
  assert.equal(getPackLabel({ id: 'unknown_id', label: '国战-紫气东来', count: 10 }, (k) => k), 'Tử Khí Đông Lai (Tấn)');
  assert.equal(getPackLabel({ id: 'custom_pack', label: 'Custom', count: 5 }, () => 'Gói Tùy Chỉnh'), 'Gói Tùy Chỉnh');
  assert.equal(getPackLabel({ id: 'cjk_pack', label: 'Fallback Label', count: 5 }, () => '中文未译'), 'Fallback Label');

  assert.equal(formatRoomMode('new_heg_mode'), 'Quốc Chiến');
  assert.equal(formatRoomMode('standard'), 'Tiêu chuẩn');
  assert.equal(formatRoomMode('custom_mode'), 'Chế độ chiến trường');
  assert.equal(formatRoomMode(''), 'Quốc Chiến');
});

test('M2 qaScenario parses bounded query parameters and builds distinct-trueName plans', () => {
  assert.equal(readQaGeneralScenario(''), null);
  assert.equal(readQaGeneralScenario('?tqs-qa-general=a&tqs-qa-pack=b&tqs-qa-capacity=6'), null);
  assert.equal(readQaGeneralScenario('?tqs-qa-general=a&tqs-qa-pack=b&tqs-qa-mode=invalid'), null);

  const scenario = readQaGeneralScenario('?tqs-qa-general=hs__caocao&tqs-qa-pack=hegemony_standard&tqs-qa-kingdom=same&tqs-qa-capacity=2');
  assert.deepEqual(scenario, {
    generalId: 'hs__caocao',
    packId: 'hegemony_standard',
    sameKingdom: true,
    capacity: 2,
    modeSettings: { revealAllOnStart: true },
  });

  const brScenario = readQaGeneralScenario('?tqs-qa-general=hs__caocao&tqs-qa-pack=hegemony_standard&tqs-qa-mode=battle-royal-new&tqs-qa-capacity=4');
  assert.deepEqual(brScenario?.modeSettings, { enterBattleRoyalOnFirstShuffle: true, old_battle_royal: false });

  const mockGenerals = [
    { id: 'hs__caocao', trueName: 'caocao', kingdom: 'wei', package: 'hegemony_standard', label: 'Tào Tháo' },
    { id: 'hs__caocao_alt', trueName: 'caocao', kingdom: 'wei', package: 'hegemony_standard', label: 'Tào Tháo (khác)' },
    { id: 'hs__simayi', trueName: 'simayi', kingdom: 'wei', package: 'hegemony_standard', label: 'Tư Mã Ý' },
    { id: 'hs__xiahoudun', trueName: 'xiahoudun', kingdom: 'wei', package: 'hegemony_standard', label: 'Hạ Hầu Đôn' },
    { id: 'hs__zhangliao', trueName: 'zhangliao', kingdom: 'wei', package: 'hegemony_standard', label: 'Trương Liêu' },
    { id: 'hs__liubei', trueName: 'liubei', kingdom: 'shu', package: 'hegemony_standard', label: 'Lưu Bị' },
  ];
  const mockAdapter = {
    getRoomGenerals: () => mockGenerals,
    getInitialGeneralCount: () => 2,
  };
  const plan = buildQaGeneralPlan(mockAdapter, scenario!);
  assert.equal(plan.error, undefined);
  assert.equal(plan.kept.length, 4);
  assert.equal(new Set(plan.kept.map((g) => g.trueName)).size, 4);
  assert.ok(plan.disabledGenerals.includes('hs__liubei'));
  assert.ok(plan.disabledGenerals.includes('hs__caocao_alt'));

  const missingPlan = buildQaGeneralPlan(mockAdapter, { ...scenario!, generalId: 'missing' });
  assert.match(missingPlan.error ?? '', /Caller QA không có/);
});

test('M2 scoped CSS tokens and module re-exports preserve boundaries', () => {
  const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
  const tokensCss = stripComments(readFileSync(path.join(rootDir, 'src/styles/pregame-tokens.css'), 'utf8'));
  const pregameCss = stripComments(readFileSync(path.join(rootDir, 'src/styles/pregame.css'), 'utf8'));
  const lobbyFacade = readFileSync(path.join(rootDir, 'src/LobbyScreen.tsx'), 'utf8');

  assert.doesNotMatch(tokensCss, /:root\b/);
  assert.match(tokensCss, /\.sg-pregame-shell\s*\{/);
  assert.doesNotMatch(pregameCss, /:root\b|\.sg-game-board|\.sg-photo-panel|\.sg-hand-fan/);

  for (const symbol of [
    'LobbyScreen',
    'WaitingRoomScreen',
    'PACK_NAME_LOCALIZATION',
    'getPackLabel',
    'formatRoomMode',
    'readQaGeneralScenario',
    'buildQaGeneralPlan',
  ]) {
    assert.match(lobbyFacade, new RegExp(`\\b${symbol}\\b`), `LobbyScreen.tsx facade must re-export ${symbol}`);
  }
});

test('M3 P2 fix: GameAdapter.boot preserves the exact failed stage when checksum fails', async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith('/manifest.json')) {
      return Response.json({
        md5: 'a'.repeat(32),
        packages: ['freekill-core', 'utility', 'hegemony'],
        fileCount: 3,
        bundle: `bundle.zip?v=${'0'.repeat(16)}`,
        bundleHash: '0'.repeat(16),
      });
    }
    if (url.includes('/bundle.zip?v=')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), {
        headers: { 'content-length': '4' },
      });
    }
    return new Response(null, { status: 404 });
  };
  try {
    useGameStore.getState().reset();
    const adapter = new GameAdapter('/gateway');
    await adapter.boot();
    const state = useGameStore.getState();
    assert.equal(state.phase, 'boot');
    assert.equal(state.bootStage, 'checksum', 'Failed checksum must preserve bootStage=checksum');
    assert.ok(state.error, 'Failed boot must populate user-facing error');
    const view = deriveBootProgressView(state.bootStage, state.progress, state.error);
    assert.equal(view.effectiveStage, 'error');
    assert.deepEqual(view.steps.map((s) => s.status), ['done', 'done', 'error', 'pending']);
  } finally {
    globalThis.fetch = previousFetch;
    useGameStore.getState().reset();
  }
});

test('M4 lobbyState filters, sorts stably by server priority, and summarizes rooms', () => {
  const rooms = [
    { id: 1, name: 'Phòng Cũ', mode: 'new_heg_mode', players: 1, capacity: 4, hasPassword: false, outdated: true },
    { id: 2, name: 'Quan Độ', mode: 'new_heg_mode', players: 4, capacity: 4, hasPassword: false, outdated: false },
    { id: 3, name: 'Hổ Lao', mode: 'new_heg_mode', players: 2, capacity: 4, hasPassword: true, outdated: false },
    { id: 4, name: 'Xích Bích', mode: 'new_heg_mode', players: 1, capacity: 4, hasPassword: false, outdated: false },
    { id: 5, name: 'Di Lăng', mode: 'new_heg_mode', players: 3, capacity: 4, hasPassword: false, outdated: false },
  ];

  assert.deepEqual(summarizeRooms(rooms), { total: 5, open: 3, full: 1, locked: 1 });
  assert.deepEqual(
    filterAndSortRooms(rooms, '', 'all').map((r) => r.id),
    [4, 5, 3, 2, 1],
    'Open unlocked rooms first (preserving server order 4 before 5), then open locked, then full, then outdated',
  );
  assert.deepEqual(filterAndSortRooms(rooms, '', 'open').map((r) => r.id), [4, 5, 3]);
  assert.deepEqual(filterAndSortRooms(rooms, '', 'unlocked').map((r) => r.id), [4, 5, 2]);
  assert.deepEqual(filterAndSortRooms(rooms, '#3', 'open').map((r) => r.id), [3]);
  assert.deepEqual(filterAndSortRooms(rooms, 'XÍCH', 'unlocked').map((r) => r.id), [4]);
  assert.deepEqual(filterAndSortRooms([], '', 'all'), []);
});

test('M4 three-layer pool policy preserves user selections across admin policy updates', () => {
  const allowed = new Set(['hegemony_standard', 'formation', 'power', 'hegemony_cards']);
  let adminDisabled = ['hegemony_standard'];
  let userDisabled: string[] = [];

  // User cannot toggle an admin-locked pack.
  userDisabled = toggleUserDisabledPack(userDisabled, adminDisabled, 'hegemony_standard');
  assert.deepEqual(userDisabled, []);

  // User disables formation.
  userDisabled = toggleUserDisabledPack(userDisabled, adminDisabled, 'formation');
  assert.deepEqual(userDisabled, ['formation']);
  assert.deepEqual(mergeDisabledPacks(adminDisabled, userDisabled, allowed), ['hegemony_standard', 'formation']);

  // Admin policy updates after session refresh: adds power and removes hegemony_standard.
  adminDisabled = ['power', 'unsupported_legacy_pack'];
  assert.deepEqual(
    mergeDisabledPacks(adminDisabled, userDisabled, allowed),
    ['power', 'formation'],
    'Admin change updates effective packs while preserving user selection and filtering unsupported IDs',
  );

  // User re-enables formation; power stays admin-locked.
  userDisabled = toggleUserDisabledPack(userDisabled, adminDisabled, 'formation');
  assert.deepEqual(userDisabled, []);
  assert.deepEqual(mergeDisabledPacks(adminDisabled, userDisabled, allowed), ['power']);

  // PoolSelector stays collapsed by default (no `open` attribute on sg-create-pool).
  const poolSelectorSource = readFileSync(path.join(rootDir, 'src/features/lobby/PoolSelector.tsx'), 'utf8');
  assert.match(poolSelectorSource, /<details className="sg-pool-details pool-editor sg-create-pool">/);
  assert.doesNotMatch(poolSelectorSource, /sg-create-pool"\s+open/);
});

test('M5 seat readiness uses the same owner exemption as the native start gate', () => {
  const owner = { id: 1, name: 'Đạt', avatar: '', owner: true, ready: false };
  const player = { id: 2, name: 'Khách', avatar: '', owner: false, ready: false };
  const robot = { id: -1, name: 'Robot', avatar: '', owner: false, ready: true, netState: 'robot' as const };
  assert.equal(roomSeatReadiness(owner), 'exempt');
  assert.equal(roomSeatReadiness({ ...owner, ready: true }), 'exempt');
  assert.equal(roomSeatReadiness(player), 'waiting');
  assert.equal(roomSeatReadiness(robot), 'ready');
  assert.equal(roomSeatReadiness({ ...robot, ready: false }), 'waiting');
  assert.equal(deriveRoomReadiness([owner, player, robot], 3, 1, false).missingReadyCount, 1);
  assert.equal(deriveRoomReadiness([owner, { ...player, ready: true }, robot], 3, 1, false).canStart, true);
  assert.equal(deriveRoomReadiness([owner, { ...player, ready: true }, robot], 3, 2, false).canStart, false);
  assert.equal(deriveRoomReadiness([owner, { ...player, ready: true }, robot], 3, 4, true).canReady, false);
});

test('M5 neutral identity markers handle Vietnamese names and missing names', () => {
  assert.equal(identityInitial('  đạt'), 'Đ');
  assert.equal(identityInitial('Khách'), 'K');
  assert.equal(identityInitial(''), '?');
});

test('M6 validateRoomPassword allows empty and valid passwords and rejects invalid input', () => {
  assert.equal(validateRoomPassword(''), null);
  assert.equal(validateRoomPassword('Tqs#2026!'), null);
  assert.equal(validateRoomPassword('mật khẩu Việt'), null);
  assert.equal(validateRoomPassword('a'.repeat(ROOM_PASSWORD_MAX_LENGTH)), null);

  assert.match(validateRoomPassword('a'.repeat(ROOM_PASSWORD_MAX_LENGTH + 1)) ?? '', /tối đa 64/);
  assert.match(validateRoomPassword('   ') ?? '', /khoảng trắng/);
  assert.match(validateRoomPassword('abc\ndef') ?? '', /ký tự điều khiển/);
  assert.match(validateRoomPassword('abc\x00def') ?? '', /ký tự điều khiển/);
});

test('M6 gameStore never persists plaintext room passwords', () => {
  const storeSource = readFileSync(path.join(rootDir, 'src/store/gameStore.ts'), 'utf8');
  assert.doesNotMatch(storeSource, /\broomPassword\b/u);
  assert.doesNotMatch(storeSource, /settings\??\.password/u);
  assert.doesNotMatch(storeSource, /localStorage|sessionStorage/u);
});
