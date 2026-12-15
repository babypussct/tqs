import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  buildCardNativeDetails,
  CardDetailSheet,
  CardSuitMark,
  DialogCardItem,
  formatCardMarkLabel,
  RichCardDescription,
  SelectedCardSummary,
  getSuitInfo,
  formatRank,
  getCardCategory,
  resolveCardText,
  normalizeCardDisplayName,
  getCardEquipAudioType,
  getNativeCardArtCandidates,
  getNativeCardArtUrl,
  type CardData,
} from '../src/HandCardItem';
import { sortHandcards } from '../src/GameplayControls';

const rootDir = fileURLToPath(new URL('../', import.meta.url));

test('formatRank converts numbers 0..13 to card rank strings correctly', () => {
  assert.equal(formatRank(1), 'A');
  assert.equal(formatRank(2), '2');
  assert.equal(formatRank(7), '7');
  assert.equal(formatRank(10), '10');
  assert.equal(formatRank(11), 'J');
  assert.equal(formatRank(12), 'Q');
  assert.equal(formatRank(13), 'K');
  assert.equal(formatRank(0), 'X');
  assert.equal(formatRank(undefined), '');
  assert.equal(formatRank(-1), '');
  assert.equal(formatRank(14), '');
});

test('getSuitInfo maps suits 1..5 to symbol, name, and color classes correctly', () => {
  assert.deepEqual(getSuitInfo(1), { symbol: '♠', name: 'Bích', colorClass: 'suit-black' });
  assert.deepEqual(getSuitInfo(2), { symbol: '♣', name: 'Chuồn', colorClass: 'suit-black' });
  assert.deepEqual(getSuitInfo(3), { symbol: '♥', name: 'Cơ', colorClass: 'suit-red' });
  assert.deepEqual(getSuitInfo(4), { symbol: '♦', name: 'Rô', colorClass: 'suit-red' });
  // NoSuit / undefined / invalid
  assert.deepEqual(getSuitInfo(5), { symbol: '◇', name: 'Không chất', colorClass: 'suit-nosuit' });
  assert.deepEqual(getSuitInfo(undefined), { symbol: '◇', name: 'Không chất', colorClass: 'suit-nosuit' });
  assert.deepEqual(getSuitInfo('Heart'), getSuitInfo(3));
  assert.deepEqual(getSuitInfo('diamond'), getSuitInfo(4));
  assert.deepEqual(getSuitInfo('CLUB'), getSuitInfo(2));
  assert.deepEqual(getSuitInfo('spade'), getSuitInfo(1));
  assert.deepEqual(getSuitInfo('4'), getSuitInfo(4));
});

test('public suit/rank marks color both the symbol and formatted rank as a unit', () => {
  for (const [suit, number, symbol, rank, color] of [
    [1, 1, '♠', 'A', 'suit-black'],
    [2, 11, '♣', 'J', 'suit-black'],
    [3, 12, '♥', 'Q', 'suit-red'],
    [4, 13, '♦', 'K', 'suit-red'],
  ] as const) {
    const markup = renderToStaticMarkup(createElement(CardSuitMark, { suit, number }));
    assert.match(markup, new RegExp(`card-suit-inline card-suit-ink ${color}`));
    assert.ok(markup.includes(`${symbol}${rank}`), markup);
    assert.match(markup, new RegExp(`aria-label="${getSuitInfo(suit).name} ${rank}"`));
  }
  assert.equal(renderToStaticMarkup(createElement(CardSuitMark, { suit: 3 })), '',
    'unrevealed ranks must not acquire invented face metadata');
});

test('selected-card summary retains colored suit and rank for all four suits', () => {
  for (const [suit, number, color, mark] of [
    [1, 1, 'suit-black', '♠A'],
    [2, 10, 'suit-black', '♣10'],
    [3, 12, 'suit-red', '♥Q'],
    [4, 13, 'suit-red', '♦K'],
  ] as const) {
    const html = renderToStaticMarkup(createElement(SelectedCardSummary, {
      item: { id: 7, enabled: true, selected: true, card: { name: 'slash', suit, number } },
      onInspect: () => {},
    }));
    assert.match(html, new RegExp(`card-suit-inline card-suit-ink ${color}`));
    assert.ok(html.includes(mark), `wrong or missing colored rank in ${html}`);
  }
  const unknown = renderToStaticMarkup(createElement(SelectedCardSummary, {
    item: { id: 8, enabled: true, selected: true, card: { name: 'slash', suit: 3 } },
    onInspect: () => {},
  }));
  assert.doesNotMatch(unknown, /card-suit-inline|♥/);
});

test('getCardCategory correctly identifies all 6 required card varieties and unknown fallback', () => {
  // 1. Sát (slash) -> Basic
  assert.equal(getCardCategory('slash').typeKey, 'basic');
  assert.equal(getCardCategory('thunder_slash').typeKey, 'basic');
  assert.equal(getCardCategory('standard__slash').typeKey, 'basic');

  // 2. Đào (peach) -> Basic
  assert.equal(getCardCategory('peach').typeKey, 'basic');

  // 3. Vô Trung Sinh Hữu (ex_nihilo) -> Trick
  assert.equal(getCardCategory('ex_nihilo').typeKey, 'trick');
  assert.equal(getCardCategory('ex_nihilo').badge, 'Cẩm Nang');

  // 4. Sấm Sét (lightning) -> Delayed Trick
  assert.equal(getCardCategory('lightning').typeKey, 'delayed');
  assert.equal(getCardCategory('lightning').badge, 'Trì Hoãn');

  // 5. Thanh Cương Kiếm (qinggang_sword) -> Weapon Equip
  assert.equal(getCardCategory('qinggang_sword').typeKey, 'equip');
  assert.equal(getCardCategory('qinggang_sword').badge, 'Vũ Khí');

  // 6. Bát Quái Trận (eight_diagram) -> Armor Equip
  assert.equal(getCardCategory('eight_diagram').typeKey, 'equip');
  assert.equal(getCardCategory('eight_diagram').badge, 'Phòng Cụ');

  // Fallback: Unknown card metadata never crashes
  const unknown = getCardCategory('unknown_custom_card_xyz');
  assert.equal(unknown.typeKey, 'unknown');
  assert.equal(unknown.className, 'type-unknown');

  const empty = getCardCategory(undefined);
  assert.equal(empty.typeKey, 'unknown');
});

test('resolveCardText resolves translations with layered fallback without leaking raw keys', () => {
  const mockTranslations: Record<string, string> = {
    slash: 'Sát',
    ':slash': 'Đánh 1 mục tiêu trong tầm.',
    ex_nihilo: 'Vô Trung Sinh Hữu',
    // :ex_nihilo is intentionally absent to test baseline fallback
  };
  const textResolver = (key: string) => mockTranslations[key] || key;

  // Case 1: Name and description present in dictionary
  const slashResult = resolveCardText({ name: 'slash' }, textResolver);
  assert.equal(slashResult.displayName, 'Sát');
  assert.equal(slashResult.description, 'Đánh 1 mục tiêu trong tầm.');

  // Case 2: Description absent from dictionary -> resolves from upstream VI_ADDITIONS without leaking ':ex_nihilo'
  const exNihiloResult = resolveCardText({ name: 'ex_nihilo' }, textResolver);
  assert.equal(exNihiloResult.displayName, 'Vô Trung Sinh Hữu');
  assert.match(exNihiloResult.description, /rút 2 lá/i);
  assert.ok(!exNihiloResult.description.startsWith(':'));

  // Case 3: Virtual card with trueName fallback
  const virtCardResult = resolveCardText(
    { name: 'converted_card', trueName: 'peach' },
    (k) => (k === 'converted_card' ? 'Hóa Đào' : k === ':peach' ? 'Hồi 1 máu.' : k)
  );
  assert.equal(virtCardResult.displayName, 'Hóa Đào');
  assert.equal(virtCardResult.description, 'Hồi 1 máu.');

  // Case 4: Completely unknown card without baseline -> safe message, never leaks raw ID
  const unknownResult = resolveCardText({ name: 'mysterious_relic' }, (k) => k);
  assert.equal(unknownResult.displayName, 'Lá bài chưa xác định');
  assert.equal(unknownResult.description, 'Chi tiết luật chưa được nạp.');

  // Case 5: Empty/undefined card -> safe default
  const emptyResult = resolveCardText(undefined, (k) => k);
  assert.equal(emptyResult.displayName, 'Lá bài chưa xác định');
  assert.equal(emptyResult.description, 'Chi tiết luật chưa được nạp.');

  // Case 6: Equipment card resolves Vietnamese name from baseline when dictionary is absent
  const crossbowResult = resolveCardText({ name: 'zhuge_crossbow' }, (k) => k);
  assert.equal(crossbowResult.displayName, 'Chư Cát Liên Nỗ');
  assert.match(crossbowResult.description, /không giới hạn số lần/i);

  const eightDiagramResult = resolveCardText({ name: 'eight_diagram' }, (k) => k);
  assert.equal(eightDiagramResult.displayName, 'Bát Quái Trận');

  const diluResult = resolveCardText({ name: 'dilu' }, (k) => k);
  assert.equal(diluResult.displayName, 'Đích Lô');

  // Case 7: Package-prefixed equipment strips prefix and resolves correctly
  const prefixedEquipResult = resolveCardText({ name: 'm__zhuge_crossbow' }, (k) => k);
  assert.equal(prefixedEquipResult.displayName, 'Chư Cát Liên Nỗ');
});

test('card display names preserve authentic upstream variant titles without destructive stripping', () => {
  assert.equal(normalizeCardDisplayName('Vô Giải Khả Kích · Quốc'), 'Vô Giải Khả Kích · Quốc');
  assert.equal(normalizeCardDisplayName('  Vô Giải Khả Kích  '), 'Vô Giải Khả Kích');

  const hegNull = resolveCardText({ name: 'heg__nullification' }, (key) => key);
  assert.equal(hegNull.displayName, 'Vô Giải Khả Kích · Quốc');
  assert.match(hegNull.description, /cùng thế lực/i);

  const saBlade = resolveCardText({ name: 'sa__blade' }, (key) => key);
  assert.equal(saBlade.displayName, 'Thanh Long Yển Nguyệt Đao');
  assert.match(saBlade.description, /không thể ngửa lá tướng/i);

  const imperialOrder = resolveCardText({ name: 'imperial_order' }, (key) => key);
  assert.match(imperialOrder.description, /không do sử dụng/i);

  const sixSwords = resolveCardText({ name: 'six_swords' }, (key) => key);
  assert.match(sixSwords.description, /cùng thế lực.*phạm vi công kích \+1/i);

  const ironArmor = resolveCardText({ name: 'iron_armor' }, (key) => key);
  assert.match(ironArmor.description, /Hỏa Thiêu Liên Doanh.*Hỏa Công.*Hỏa Sát/i);
  assert.match(ironArmor.description, /thế lực nhỏ/i);

  const jadeSeal = resolveCardText({ name: 'jade_seal' }, (key) => key);
  assert.match(jadeSeal.description, /thế lực lớn.*Tri Kỷ Tri Bỉ/i);

  const dragonPhoenix = resolveCardText({ name: 'dragon_phoenix' }, (key) => key);
  assert.match(dragonPhoenix.description, /mục tiêu bỏ 1 lá.*hấp hối/i);

  const peaceSpell = resolveCardText({ name: 'peace_spell' }, (key) => key);
  assert.match(peaceSpell.description, /sát thương thuộc tính.*rút 2 lá/i);

  const luminousPearl = resolveCardText({ name: 'luminous_pearl' }, (key) => key);
  assert.match(luminousPearl.description, /giới hạn số lượng lá/i);

  const befriend = resolveCardText({ name: 'befriend_attacking' }, (key) => key);
  assert.match(befriend.description, /rút 1 lá.*rút 3 lá/i);
});

test('GameplayControls uses the card presentation while preserving the gameplay button contract', () => {
  const source = readFileSync(path.join(rootDir, 'src/GameplayControls.tsx'), 'utf8');
  assert.match(source, /import[\s\S]*HandCardItem[\s\S]*from ['"]\.\/HandCardItem['"]/);
  assert.match(source, /<HandCardItem[\s\S]*dispatch\('CardItem'/);
  assert.match(source, /<HandCardItem[\s\S]*onLongPress=\{\(\) => setInspectedCardId\(item\.id\)\}/);
  assert.match(source, /<SelectedCardSummary/);
  assert.match(source, /<CardDetailSheet/);
  assert.doesNotMatch(source, /<ItemButton[^>]*card\b/);
});

test('the Lua/browser card projection carries the authoritative native art hints', () => {
  const hostLua = readFileSync(path.join(rootDir, 'src/engine/hostLua.ts'), 'utf8');
  const gameplayState = readFileSync(path.join(rootDir, 'src/store/gameplayState.ts'), 'utf8');
  assert.match(hostLua, /value\.getPicName/);
  assert.match(hostLua, /card\.picName\s*=\s*pic_name/);
  assert.match(hostLua, /card\.extension\s*=\s*extension/);
  assert.match(hostLua, /local function project_card_item/);
  assert.match(hostLua, /project_card_item\(value\)/);
  assert.match(hostLua, /project_card_item\(entry\.data\)/);
  assert.match(gameplayState, /'extension', 'picName'/);
});

test('styles.css contains essential Sanguosha card styles and prefers-reduced-motion reset', () => {
  const cssPath = path.join(rootDir, 'src/styles.css');
  const css = readFileSync(cssPath, 'utf8');

  // Verify class definitions
  assert.ok(css.includes('.sg-card-button'), 'Missing .sg-card-button');
  assert.ok(css.includes('.sg-card-top-left'), 'Missing .sg-card-top-left');
  assert.ok(css.includes('.sg-card-art-frame'), 'Missing .sg-card-art-frame');
  assert.ok(css.includes('.sg-card-native-art'), 'Missing .sg-card-native-art');
  assert.ok(css.includes('.sg-card-banner'), 'Missing .sg-card-banner');
  assert.ok(css.includes('.sg-card-popover-tooltip'), 'Missing .sg-card-popover-tooltip');
  assert.ok(css.includes('.sg-card-detail-sheet'), 'Missing .sg-card-detail-sheet');

  // Verify category accents
  assert.ok(css.includes('.type-basic'), 'Missing .type-basic');
  assert.ok(css.includes('.type-trick'), 'Missing .type-trick');
  assert.ok(css.includes('.type-delayed'), 'Missing .type-delayed');
  assert.ok(css.includes('.type-equip'), 'Missing .type-equip');

  // Verify reduced-motion reset
  assert.ok(
    css.includes('@media (prefers-reduced-motion: reduce)'),
    'Missing prefers-reduced-motion media query'
  );
  assert.ok(
    css.includes('transform: none !important') || css.includes('transform: none;'),
    'Missing transform none under reduced-motion'
  );
  assert.ok(css.includes('--card-lift: -22px'), 'Missing hover/focus card lift');
  assert.ok(css.includes('--card-lift: -30px'), 'Missing selected card lift');
  assert.match(css, /transform:\s*translateY\(var\(--card-lift/,
    'Hand cards must stay at zero rotation and lift only on the Y axis');
  assert.doesNotMatch(css, /\.sg-hand-fan[^{}]*\.sg-card-button:nth-child\(3n/,
    'Hand cards must not use the old fan rotation selectors');
  assert.match(css, /\.sg-card-button:disabled::after[\s\S]*background:\s*rgba\(10,\s*8,\s*6,\s*0\.60\)/,
    'Disabled cards need the dark veil overlay');
  assert.ok(css.includes('overflow: visible'), 'Card popovers need a visible parent overflow');
  assert.match(css, /\.sg-hand-fan[\s\S]*overflow-x:\s*auto/);
  assert.match(css, /\.sg-hand-fan[\s\S]*flex-wrap:\s*nowrap/);
  assert.match(css, /\.gameplay-controls\s*\{[^}]*min-width:\s*0/);
  assert.ok(css.includes('--sg-gold-pale'), 'Missing pale gold design token');
});

test('getNativeCardArtUrl uses the focused catalogue before exact package fallbacks', () => {
  assert.equal(getNativeCardArtUrl({ extension: 'mobile', name: 'ex_eight_diagram' }), '/packages/mobile/image/card/ex_eight_diagram.png');
  assert.equal(getNativeCardArtUrl('ex_eight_diagram'), '/packages/mobile/image/card/ex_eight_diagram.png');
  assert.equal(getNativeCardArtUrl('v33__ex_nihilo'), '/packages/gamemode/image/card/v33__ex_nihilo.png');
  assert.equal(getNativeCardArtUrl('thunder_blade'), '/packages/tenyear/image/card/thunder_blade.png');
  assert.equal(getNativeCardArtUrl('ex_crossbow'), '/packages/mobile/image/card/ex_crossbow.png');
  assert.equal(getNativeCardArtUrl('role__wooden_ox'), '/packages/standard_ex/image/card/role__wooden_ox.png');

  // The focused Quốc Chiến catalogue supplies the exact generic faces.
  assert.equal(getNativeCardArtUrl('slash'), '/card-catalog-art/slash.png');
  assert.equal(getNativeCardArtUrl('peach'), '/card-catalog-art/peach.png');
  assert.equal(getNativeCardArtUrl('ex_nihilo'), '/card-catalog-art/ex_nihilo.png');
  assert.equal(getNativeCardArtUrl('eight_diagram'), '/card-catalog-art/eight_diagram.png');
  assert.equal(getNativeCardArtUrl('dismantlement'), '/card-catalog-art/dismantlement.png');
  assert.equal(getNativeCardArtUrl('thunder__slash'), '/card-catalog-art/thunder__slash.png');
  assert.equal(getNativeCardArtUrl({ name: 'thunder__slash', picName: 'slash' }),
    '/card-catalog-art/thunder__slash.png', 'variant names must win over picName hints');

  // Unknown cards strictly return null, never arbitrary external images
  assert.equal(getNativeCardArtUrl('custom_unknown_123'), null);
  assert.equal(getNativeCardArtUrl(undefined), null);
});

test('native card art candidates preserve package identity before catalogue fallback', () => {
  assert.deepEqual(getNativeCardArtCandidates({ extension: 'hegemony', name: 'slash' }).slice(0, 2), [
    '/packages/hegemony/image/card/slash.png',
    '/card-catalog-art/slash.png',
  ]);
  assert.equal(getNativeCardArtCandidates({ extension: 'gamemode', name: 'drowning' })[0],
    '/packages/gamemode/image/card/drowning.png');
  assert.equal(getCardEquipAudioType('sa__breastplate'), 'armor');
  assert.equal(getCardEquipAudioType('liulongcanjia'), 'horse');
  assert.equal(getCardEquipAudioType('yangsui_spear'), 'weapon');
  assert.equal(getCardEquipAudioType('ex_nihilo'), null);
});

test('Vite emits the native card whitelist into production output as well as serving it in dev', () => {
  const source = readFileSync(path.join(rootDir, 'vite.config.ts'), 'utf8');
  assert.match(source, /generateBundle/);
  assert.match(source, /v33__ex_nihilo\.png/);
  assert.match(source, /quoc-chien-card-inventory\.json/);
  assert.match(source, /card-catalog-art/);
  assert.match(source, /emitFile/);
  assert.match(source, /collectRuntimeMediaAssetPaths/);
  assert.match(source, /audio\/card/);
  assert.match(source, /\.mp3/);
});

test('styles.css retains log scrolling and skill font styles without an event ticker', () => {
  const cssPath = path.join(rootDir, 'src/styles.css');
  const css = readFileSync(cssPath, 'utf8');

  // Verify match log has bounded height and scrollbar
  assert.match(css, /\.board-logs\s*\{[\s\S]*scrollbar-width:\s*thin/);
  assert.match(css, /\.board-logs::-webkit-scrollbar/);
  assert.match(css, /\.board-log-panel\s*\.board-logs\s*\{[\s\S]*max-height:\s*calc/);

  // Game progress remains in the log drawer; the former event strip takes no space.
  const board = readFileSync(path.join(rootDir, 'src/GameBoardScreen.tsx'), 'utf8');
  assert.doesNotMatch(board, /board-ticker|Diễn biến mới nhất|04 \/ Bàn chơi Quốc Chiến/);
  assert.match(board, /board-toolbar[\s\S]*sg-toolbar-log-toggle/);
  assert.match(board, /aria-controls="board-log-panel" aria-expanded=\{showLogs\}/);
  assert.doesNotMatch(css, /\.board-ticker/);
  assert.doesNotMatch(css, /\.board-moments|\.board-moment\b/);
  assert.match(css, /\.board-local-idle-area \.sg-hand-idle\s*\{/);
  assert.match(css, /\.board-local-idle-area \.sg-hand-idle \.sg-card-button\s*\{/);

  // Verify skill buttons use Vietnamese font stack
  assert.match(css, /\.sg-skill-button[\s\S]*font-family:\s*"Be Vietnam Pro"/);
});

test('portrait toolbar uses compact icons without removing accessible action names', () => {
  const css = readFileSync(path.join(rootDir, 'src/styles.css'), 'utf8');
  const board = readFileSync(path.join(rootDir, 'src/GameBoardScreen.tsx'), 'utf8');
  const icons = readFileSync(path.join(rootDir, 'src/EquipIcons.tsx'), 'utf8');
  assert.match(board, /sg-toolbar-action-icon/);
  assert.match(board, /aria-label=\{trusting \? 'Tự chơi lại' : 'BOT chơi hộ'\}/);
  assert.match(board, /aria-label="Rời trận"/);
  assert.match(icons, /export function ToolbarBotIcon/);
  assert.match(icons, /export function ToolbarExitIcon/);
  assert.match(css, /\.sg-toolbar-action-icon\s*\{[\s\S]*display:\s*none/);
  assert.match(css, /\.sg-game-board \.board-toolbar \.sg-toolbar-action-icon[\s\S]*display:\s*inline-flex/);
  assert.match(css, /@media \(max-width: 600px\) and \(orientation: portrait\) and \(pointer: coarse\)/);
});

test('current trial labels appear on entry stage and BETA in lobby/waiting room without hardcoded 2.4.1', () => {
  const entryStage = readFileSync(path.join(rootDir, 'src/features/entry/EntryStage.tsx'), 'utf8');
  const lobbyView = readFileSync(path.join(rootDir, 'src/features/lobby/LobbyView.tsx'), 'utf8');
  const waitingRoomView = readFileSync(path.join(rootDir, 'src/features/room/WaitingRoomView.tsx'), 'utf8');

  assert.doesNotMatch(entryStage, /2\.4\.1/);
  assert.match(entryStage, /Phiên bản:\s*Thử nghiệm/);

  assert.doesNotMatch(lobbyView, /2\.4\.1/);
  assert.match(lobbyView, /Bản\s*BETA/);

  assert.doesNotMatch(waitingRoomView, /2\.4\.1/);
  assert.match(waitingRoomView, /Bản\s*BETA/);
});

test('IdleHandCard maintains identical upstream card structure to active HandCardItem without top-right badge clutter', () => {
  const itemSource = readFileSync(path.join(rootDir, 'src/HandCardItem.tsx'), 'utf8');
  const idleFn = itemSource.slice(itemSource.indexOf('export function IdleHandCard'));
  assert.ok(idleFn.length > 0);
  assert.match(idleFn, /className=\{`sg-card-top-left card-suit-ink \$\{suitInfo\.colorClass\}`\}/);
  assert.match(idleFn, /className="sg-card-rank"/);
  assert.match(idleFn, /className=\{`sg-card-suit \$\{suitInfo\.colorClass\}`\}/);
  assert.doesNotMatch(idleFn, /className="sg-card-type-badge"/);
  assert.match(idleFn, /<CardArt card=\{card\} fallbackTitle=\{displayName\} \/>/);
  assert.match(idleFn, /<CardFaceOverlays card=\{card\} text=\{text\} \/>/);
  assert.match(idleFn, /className="sg-card-banner"/);
  assert.doesNotMatch(idleFn, /sg-card-badge-cluster/);
});

test('DialogCardItem and expanded pile footnote badges preserve native QML card semantics', () => {
  const itemSource = readFileSync(path.join(rootDir, 'src/HandCardItem.tsx'), 'utf8');
  const cardSelectionSource = readFileSync(path.join(rootDir, 'src/CardSelectionPanel.tsx'), 'utf8');
  const cardsAndChoiceSource = readFileSync(path.join(rootDir, 'src/CardsAndChoicePanel.tsx'), 'utf8');
  const nativeDialogSource = readFileSync(path.join(rootDir, 'src/NativeDialogPanel.tsx'), 'utf8');

  assert.match(itemSource, /export function DialogCardItem/);
  assert.match(itemSource, /sg-dialog-card-back/);
  assert.doesNotMatch(itemSource, /🎴/);
  assert.match(itemSource, /sg-card-area-badge/);
  assert.match(cardSelectionSource, /<DialogCardItem[\s\S]*card=\{card\}/);
  assert.match(cardsAndChoiceSource, /<DialogCardItem[\s\S]*card=\{card\}/);
  assert.match(nativeDialogSource, /<DialogCardItem[\s\S]*card=\{card\}/);
  assert.match(nativeDialogSource, /<GeneralPortrait/);

  const hiddenMarkup = renderToStaticMarkup(createElement(DialogCardItem, { hidden: true }));
  assert.match(hiddenMarkup, /sg-dialog-card-back-emblem/);
  assert.doesNotMatch(hiddenMarkup, /🎴/);

  const allianceCardMarkup = renderToStaticMarkup(createElement(DialogCardItem, {
    card: {
      name: 'burning_camps',
      suit: 3,
      number: 12,
      type: 'trick',
      marks: [{ origName: '@@alliance-public', name: '@@alliance-public', value: '' }],
    },
  }));
  assert.match(allianceCardMarkup, /sg-card-mark-pill">Hợp<\/span>/);
  assert.doesNotMatch(allianceCardMarkup, /sg-card-type-badge/);
});

test('upstream Lua-first card metadata, virtual colors, rides, newer lord cards, and sorting match FreeKill', () => {
  // NoSuit virtual card color per PokerCard.qml
  assert.deepEqual(getSuitInfo(5, 'red'), { symbol: '◇', name: 'Bài đỏ', colorClass: 'suit-red' });
  assert.deepEqual(getSuitInfo(5, 'black'), { symbol: '◇', name: 'Bài đen', colorClass: 'suit-black' });
  assert.deepEqual(getSuitInfo(5, 'nocolor'), { symbol: '◇', name: 'Không chất', colorClass: 'suit-nosuit' });

  // Exact-name rides before prefix strip
  const mobRide = getCardCategory('mobile__liulongcanjia');
  assert.equal(mobRide.subtype, 'offensive_ride');
  assert.equal(mobRide.uiName, '-3');
  const lordRide = getCardCategory('liulongcanjia');
  assert.equal(lordRide.subtype, 'defensive_ride');
  assert.equal(lordRide.uiName, '±1');
  assert.equal(getCardCategory('white_kylin').uiName, '+2');
  assert.equal(getCardCategory('tianlu').uiName, '-3');

  // Previously unclassified cards (six_swords + 8 newer lord cards)
  assert.equal(getCardCategory('six_swords').subtype, 'weapon');
  assert.equal(getCardCategory('six_swords').range, 2);
  assert.equal(getCardCategory('blood_seal').subtype, 'treasure');
  assert.equal(getCardCategory('yan_blood_armor').subtype, 'armor');
  assert.equal(getCardCategory('siming_brush').subtype, 'treasure');
  assert.equal(getCardCategory('nemesis_slayer').subtype, 'weapon');
  assert.equal(getCardCategory('nemesis_slayer').range, 3);
  assert.equal(getCardCategory('zhenchaoyazi').subtype, 'armor');
  assert.equal(getCardCategory('chushibiao').subtype, 'treasure');
  assert.equal(getCardCategory('dragon_nunchaku').subtype, 'weapon');
  assert.equal(getCardCategory('bawang_blade').subtype, 'weapon');

  // Lua-projected metadata overrides static defaults (e.g. dynamic scaly_wings range)
  const scaly: CardData = { name: 'scaly_wings', type: 'equip', subtype: 'weapon', range: 3 };
  const scalyCat = getCardCategory(scaly);
  assert.equal(scalyCat.subtype, 'weapon');
  assert.equal(scalyCat.range, 3);
  const scalyDetails = buildCardNativeDetails(scaly, scalyCat, (k) => k);
  assert.ok(scalyDetails.some((d) => d.label === 'Phạm vi công kích' && d.value === 'X (hiện tại: 3)'));

  // Card marks & special skills
  assert.equal(formatCardMarkLabel({ origName: '@@alliance-public', name: '@@alliance-public', value: '' }, (k) => k), 'Hợp');
  assert.equal(formatCardMarkLabel({ origName: '@@alliance-inhand-phase', name: '@@alliance-inhand-phase', value: '' }, (k) => k), 'Hợp');
  assert.notEqual(formatCardMarkLabel({ origName: '@@alliance_other', name: '@@alliance_other', value: '' }, (k) => k), 'Hợp');
  const ironChainDetails = buildCardNativeDetails(
    { name: 'iron_chain', type: 'trick', specialSkills: ['recast'], marks: [{ origName: '@@alliance-public', name: '@@alliance-public', value: '' }] },
    getCardCategory({ name: 'iron_chain', type: 'trick' }),
    (k) => k,
    [],
    'prohibit',
  );
  assert.ok(ironChainDetails.some((d) => d.label === 'Kỹ năng đặc biệt' && /Trùng Chú/i.test(d.value)));
  assert.ok(ironChainDetails.some((d) => d.label === 'Dấu trên lá bài' && /Hợp/.test(d.value)));
  assert.ok(ironChainDetails.some((d) => d.label === 'Trạng thái hạn chế' && /Không thể dùng/i.test(d.value)));

  // Safe RichCardDescription rendering (no raw HTML injection)
  const richMarkup = renderToStaticMarkup(createElement(RichCardDescription, {
    source: "Trang bị · Vũ khí [<a href=':rare_treasure'>Kỳ Trân</a>]<br/><b>Phạm vi</b>: <font color=\"red\">3</font><script>alert(1)</script><a href='javascript:evil()'>bad</a>",
    onLinkClick: () => {},
  }));
  assert.match(richMarkup, /<button[^>]*class="sg-rich-link"[^>]*>Kỳ Trân<\/button>/);
  assert.match(richMarkup, /<br\/>/);
  assert.match(richMarkup, /<strong class="sg-rich-bold">Phạm vi<\/strong>/);
  assert.match(richMarkup, /style="color:red"/);
  assert.doesNotMatch(richMarkup, /<script|javascript:/i);

  // CardDetailSheet renders mini-card preview, rich description & structured native details
  const sheetHtml = renderToStaticMarkup(createElement(CardDetailSheet, {
    isOpen: true,
    onClose: () => {},
    displayName: 'Dương Toại Thương',
    category: getCardCategory({ name: 'yangsui_spear', type: 'equip', subtype: 'weapon', range: 3 }),
    suitInfo: getSuitInfo(4),
    rank: '5',
    description: 'fallback',
    richDescription: "Trang bị · Vũ khí [<a href=':rare_treasure'>Kỳ Trân</a>]<br/><b>Phạm vi công kích</b>: 3",
    card: { name: 'yangsui_spear', suit: 4, number: 5, type: 'equip', subtype: 'weapon', range: 3 },
  }));
  assert.match(sheetHtml, /sg-sheet-mini-card/);
  assert.match(sheetHtml, /sg-rich-link/);
  assert.match(sheetHtml, /Phạm vi công kích/);

  // Upstream DashboardModel.qml sorting: Spade(1) < Club(2) < Heart(3) < Diamond(4),
  // and Basic < Trick < DelayedTrick < Weapon < Armor < DefensiveRide < OffensiveRide < Treasure
  const sampleItems = [
    { id: 1, enabled: true, selected: false, card: { name: 'jade_seal', suit: 4, number: 1, type: 'equip', subtype: 'treasure' } },
    { id: 2, enabled: true, selected: false, card: { name: 'indulgence', suit: 3, number: 6, type: 'trick', subtype: 'delayed_trick' } },
    { id: 3, enabled: true, selected: false, card: { name: 'slash', suit: 1, number: 7, type: 'basic' } },
    { id: 4, enabled: true, selected: false, card: { name: 'ex_nihilo', suit: 3, number: 7, type: 'trick' } },
    { id: 5, enabled: true, selected: false, card: { name: 'qinggang_sword', suit: 1, number: 6, type: 'equip', subtype: 'weapon', range: 2 } },
    { id: 6, enabled: true, selected: false, card: { name: 'eight_diagram', suit: 2, number: 2, type: 'equip', subtype: 'armor' } },
  ];
  assert.deepEqual(sortHandcards(sampleItems, 'type').map((i) => i.id), [3, 4, 2, 5, 6, 1]);
  assert.deepEqual(sortHandcards(sampleItems, 'suit').map((i) => i.id), [5, 3, 6, 2, 4, 1]);
  assert.deepEqual(sortHandcards(sampleItems, 'number').map((i) => i.id), [1, 6, 5, 2, 3, 4]);
});
