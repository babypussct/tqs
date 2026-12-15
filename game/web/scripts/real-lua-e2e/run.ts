/** Isolated browser E2E: actual Wasmoon + FreeKill Lua and production skill
 * controls; server packets use a deterministic local socket fixture. */
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import { chromium, type Page } from 'playwright-core';
import { createServer } from 'vite';
import { CLIENT_NOTIFY } from '../../src/engine/packet';
import {
  loadUpstreamFiles, resolveUpstreamRoot, UPSTREAM_BASELINE_PATH,
  UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH, UPSTREAM_RUNTIME_OVERLAY_SHA256,
} from '../upstream-packages';
import { QA_SCENARIOS, type QaScenarioId } from './qa-scenarios';

const root = fileURLToPath(new URL('../../', import.meta.url));
const upstream = resolveUpstreamRoot(fileURLToPath(new URL('../../../../scratch/upstream/', import.meta.url)));
const executablePath = [process.env.TQS_CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((p): p is string => !!p && existsSync(p));
if (!executablePath) throw new Error('Chrome missing: set TQS_CHROME_PATH');

const files = Object.fromEntries(loadUpstreamFiles(upstream));
const zipped = Buffer.from(zipSync(files, { level: 1 }));
const { publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 1024, publicExponent: 0x10001,
  publicKeyEncoding: { type: 'pkcs1', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs1', format: 'pem' },
});
console.log(`Real Lua fixture: ${Object.keys(files).length} files, ${zipped.byteLength} compressed bytes`);
const PLAYER_PILES_SCENARIO = 'Native player piles and list marks are inspectable and follow visible card-wire state';
const RECENT_ACTIONS_SCENARIO = 'Native bot thinking and recent public actions are readable during play';

function cardWireBundle() {
  const override = process.env.TQS_REAL_LUA_V1_BUNDLE;
  const bundle = readFileSync(override ??
    path.resolve(path.dirname(UPSTREAM_BASELINE_PATH), UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH));
  if (!override) {
    assert.equal(createHash('sha256').update(bundle).digest('hex'), UPSTREAM_RUNTIME_OVERLAY_SHA256);
  }
  return bundle;
}

type Snapshot = {
  status: string;
  requestId: number | null;
  skill: { skill: string; prompt: string } | null;
  fakeSkills: { name: string; prelighted: boolean; enabled: boolean }[];
  regularSkills: { name: string }[];
  error: string | null;
  luaErrors: string[];
  uiEvents: string[];
  sent: { socket: number; requestId: number; command: string; type: number; hex: string }[];
  replies: { socket: number; requestId: number; command: string; type: number; hex: string }[];
};
const snapshot = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__tqsRealLuaE2e.snapshot());
async function start(page: Page, expired = false) {
  const id = await page.evaluate((value) => window.__tqsRealLuaE2e.begin(value), expired);
  const snap = await snapshot(page);
  assert.equal(snap.requestId, id);
  assert.equal(snap.status, 'online');
  assert.deepEqual(snap.luaErrors, []);
  assert.equal(snap.skill?.skill, 'web_test_skill');
  assert.equal(snap.skill?.prompt, 'Kích hoạt kỹ năng thử?');
  assert.equal(snap.replies.length, 0);
  assert.ok(snap.uiEvents.includes('AskForSkillInvoke'), 'Real Lua must produce the prompt event');
  return id;
}
async function reply(page: Page, count = 1) {
  await page.waitForFunction((n) => window.__tqsRealLuaE2e.snapshot().replies.length >= n, count);
  return snapshot(page);
}

const vite = await createServer({ root,
  configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, strictPort: false },
});
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
try {
  await vite.listen();
  const baseURL = vite.resolvedUrls?.local[0];
  if (!baseURL) throw new Error('Vite did not expose a local URL');
  browser = await chromium.launch({ executablePath, headless: true });
  const errors: string[] = [];
  async function openFixture(bytes: Buffer, visual = false): Promise<Page> {
    const page = await browser!.newPage({ baseURL, viewport: { width: 390, height: 844 } });
    page.setDefaultTimeout(12_000);
    page.on('pageerror', (error) => errors.push(error.message));
    await page.route('**/__tqs_fixture_lua.zip', (route) => route.fulfill({
      status: 200, contentType: 'application/zip', body: bytes,
    }));
    await page.route('**/__tqs_fixture_key.txt', (route) => route.fulfill({
      status: 200, contentType: 'text/plain', body: publicKey,
    }));
    await page.goto(visual ? '/real-lua-e2e.html?visual' : '/real-lua-e2e.html');
    await page.waitForFunction(() => window.__tqsRealLuaE2e.ready || !!window.__tqsRealLuaE2e.bootError,
      undefined, { timeout: 90_000 });
    const bootError = await page.evaluate(() => window.__tqsRealLuaE2e.bootError);
    assert.equal(bootError, null, `Real Lua WASM boot failed: ${bootError}`);
    return page;
  }
  const page = await openFixture(zipped);

  const tests: [string, (page: Page) => Promise<void>][] = [
    ['Liêu Dã shows the selected group and sends either damage choice', async (p) => {
      for (const [empty, label, token] of [
        [false, 'Đã được chọn', 'heg__liaoye_chosen'],
        [true, 'Chưa được chọn', 'heg__liaoye_unchosen'],
      ] as const) {
        const id = await p.evaluate((isEmpty) => window.__tqsRealLuaE2e.beginLiaoyeChoice(isEmpty), empty);
        const groupBadge = p.locator('.sg-photo-panel[data-player-id="-1"] .sg-liaoye-group');
        await groupBadge.getByText(empty ? 'Chưa chọn' : 'Đã chọn', { exact: true }).waitFor();
        assert.equal(await p.locator('.sg-photo-panel[data-player-id="17"] .sg-liaoye-group').count(), 0);
        await p.getByRole('button', { name: 'Lịch sử', exact: true }).click();
        const logs = p.getByRole('region', { name: 'Nhật ký trận đấu' });
        await logs.getByText(empty ? /Liêu Dã: .+ không chọn ai/ : /Liêu Dã: .+ đã chọn .+/).waitFor();
        await p.getByRole('button', { name: 'Ẩn lịch sử', exact: true }).click();
        const confirm = p.getByRole('region', { name: 'Điều khiển lượt chơi' })
          .getByRole('button', { name: 'Xác nhận', exact: true });
        assert.equal(await confirm.isDisabled(), true);
        if (empty) {
          await p.getByRole('button', { name: 'Đã được chọn', exact: true }).click();
          await p.getByText('Không có mục tiêu', { exact: true }).waitFor();
        }
        await p.getByRole('button', { name: label, exact: true }).click();
        await groupBadge.and(p.locator('[data-liaoye-preview]')).waitFor();
        await confirm.click();
        const result = await reply(p);
        assert.equal(result.replies.length, 1);
        assert.equal(result.replies[0].requestId, id);
        assert.ok(Buffer.from(result.replies[0].hex, 'hex').includes(Buffer.from(token)));
        assert.deepEqual(result.luaErrors, []);
        await groupBadge.waitFor({ state: 'detached' });
        await p.evaluate((choice) => window.__tqsRealLuaE2e.boardNotify('GameLog',
          `{cardWireVersion=1,payload={type='#heg__liaoye-damage-choice',from=17,arg='${choice}'}}`), token);
        await p.evaluate((choice) => window.__tqsRealLuaE2e.boardNotify('GameLog',
          `{cardWireVersion=1,payload={type='#heg__liaoye-damage-auto',from=17,arg='${choice}',toast=true}}`), token);
        await p.locator('.sg-board-notice').getByText(new RegExp(`Hệ thống chọn ngẫu nhiên nhóm “${label}”`)).waitFor();
        await p.getByRole('button', { name: 'Lịch sử', exact: true }).click();
        await logs.getByText(new RegExp(`Liêu Dã: .+ chọn gây sát thương lên nhóm “${label}”`)).waitFor();
        await logs.getByText(new RegExp(`chưa xác nhận\\. Hệ thống chọn ngẫu nhiên nhóm “${label}”`)).waitFor();
        await p.getByRole('button', { name: 'Ẩn lịch sử', exact: true }).click();
      }
    }],
    ['Transformation Kỳ Sách real Lua card-name interaction', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginTransformationSkill('qice'));
      const skill = p.locator('button.sg-skill-button').filter({ hasText: /Kỳ Sách|奇策|qice/i }).first();
      await skill.waitFor();
      await skill.click();
      const scene = await p.evaluate(() => window.__tqsRealLuaE2e.gameplay());
      const picker = Object.values(scene.items.Interaction).find(i =>
        (i.spec as { type?: string } | undefined)?.type === 'cardname');
      const pickerSpec = picker?.spec as { choices?: string[]; default?: string } | undefined;
      assert.ok(picker?.enabled, 'Kỳ Sách must offer actual trick card names');
      assert.ok(pickerSpec?.choices && pickerSpec.choices.length > 1);
      const selector = p.getByLabel('Chọn tên lá bài');
      assert.equal(await selector.inputValue(), pickerSpec.default);
      await p.waitForFunction(() => window.__tqsRealLuaE2e.transformationChoice() === 'dismantlement');
      const chosen = pickerSpec.choices.includes('ex_nihilo') ? 'ex_nihilo' : pickerSpec.choices[1];
      await selector.selectOption(chosen);
      const confirmed = await p.evaluate(() => window.__tqsRealLuaE2e.gameplay());
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.transformationChoice()), chosen);
      assert.equal(confirmed.items.Button.OK?.enabled, true, 'Kỳ Sách should accept selected no-target trick');
      await p.getByRole('region', { name: 'Điều khiển lượt chơi' })
        .getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const result = await reply(p);
      assert.equal(result.requestId, null);
      assert.equal(result.replies.at(-1)?.requestId, id);
      assert.deepEqual(result.luaErrors, []);
    }],
    ['Transformation Kỳ Sách target-required trick selection', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginTransformationSkill('qice'));
      await p.locator('button.sg-skill-button').filter({ hasText: /Kỳ Sách|奇策|qice/i }).first().click();
      await p.getByLabel('Chọn tên lá bài').selectOption('duel');
      await p.locator('[data-target-id="-1"]:enabled').click();
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.gameplay())).items.Button.OK?.enabled, true);
      await p.getByRole('region', { name: 'Điều khiển lượt chơi' })
        .getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const result = await reply(p);
      assert.equal(result.replies.at(-1)?.requestId, id);
      assert.deepEqual(result.luaErrors, []);
    }],
    ['Transformation Dũng Tiến real Lua active and target requests', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginTransformationSkill('yongjin'));
      const skill = p.locator('button.sg-skill-button').filter({ hasText: /Dũng Tiến|勇进|yongjin/i }).first();
      await skill.waitFor();
      await skill.click();
      const scene = await p.evaluate(() => window.__tqsRealLuaE2e.gameplay());
      assert.equal(scene.items.Button.OK?.enabled, true);
      await p.getByRole('region', { name: 'Điều khiển lượt chơi' }).getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const activeReply = await reply(p);
      assert.equal(activeReply.requestId, null);
      assert.equal(activeReply.replies.at(-1)?.requestId, id);
      const target = await p.evaluate(() => window.__tqsRealLuaE2e.beginTransformationSkill('yongjin-targets'));
      const targetScene = await p.evaluate(() => window.__tqsRealLuaE2e.gameplay());
      assert.ok(Object.values(targetScene.items.Photo).some(x => x.enabled), 'Dũng Tiến must offer a source');
      await p.locator('[data-target-id="-1"]:enabled').click();
      await p.locator('[data-target-id="17"]:enabled').click();
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.gameplay())).items.Button.OK?.enabled, true);
      await p.getByRole('region', { name: 'Điều khiển lượt chơi' }).getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const targetReply = await reply(p);
      assert.equal(targetReply.replies.at(-1)?.requestId, target.id);
      const board = await p.evaluate(() => window.__tqsRealLuaE2e.beginTransformationSkill('yongjin-board'));
      await p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' }).locator('button.gameplay-choice:enabled').first().click();
      const boardReply = await reply(p);
      assert.equal(boardReply.replies.at(-1)?.requestId, board.id);
      assert.deepEqual(boardReply.luaErrors, []);
    }],
    [PLAYER_PILES_SCENARIO, async (p) => {
      const { cards, publications, hp } = await p.evaluate(() => window.__tqsRealLuaE2e.beginPlayerPiles());
      assert.equal(publications, 1, 'One socket delivery must publish one game snapshot');
      assert.equal(hp, 3, 'The final PropertyUpdate must survive the mixed delivery');
      const own = p.getByRole('article', { name: 'browser-test (bạn)' });
      const opponent = p.getByRole('article', { name: 'Bot fixture' });
      await own.getByText('Ảo: 1', { exact: true }).waitFor();
      await own.getByText('Loạn Kích:', { exact: false }).waitFor();
      await opponent.getByText('Điền: 1', { exact: true }).waitFor();
      await own.getByRole('button', { name: 'Xem dấu và bài đặt của browser-test' }).click();
      const dialog = p.getByRole('dialog', { name: 'Dấu và bài đặt của browser-test' });
      await dialog.getByRole('heading', { name: 'Ảo (1)' }).waitFor();
      assert.equal(await dialog.locator('[aria-label="Bích"]').count(), 1);
      assert.equal(await dialog.locator('[aria-label="Cơ"]').count(), 1);
      await dialog.getByText('Hồn: 1', { exact: true }).waitFor();
      await dialog.getByRole('img', { name: 'Tào Tháo' }).waitFor();
      await dialog.getByText('Đồn Trữ', { exact: true }).waitFor();
      await dialog.getByText(/bỏ 1 dấu.*rút 2 lá hoặc hồi 1 máu/).waitFor();
      await dialog.getByRole('button', { name: 'Xem Ảo' }).click();
      const sorcery = p.getByRole('dialog', { name: 'Ảo của browser-test' });
      await sorcery.locator('summary').click();
      assert.equal(await sorcery.locator('details[open]').count(), 1);
      await p.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await opponent.getByRole('button', { name: 'Xem dấu và bài đặt của Bot fixture' }).click();
      const opponentDialog = p.getByRole('dialog', { name: 'Dấu và bài đặt của Bot fixture' });
      const field = opponentDialog.locator('.sg-skill-info-group').filter({ has: p.getByRole('heading', { name: /^Điền \(/ }) });
      await opponentDialog.getByRole('heading', { name: 'Điền (1)' }).waitFor();
      await opponentDialog.getByText('Thân Nghĩa: 2', { exact: true }).waitFor();
      await opponentDialog.getByText('Hồn: 2', { exact: true }).waitFor();
      assert.equal(await opponentDialog.getByRole('img', { name: 'Tào Tháo' }).count(), 0);
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].marks['@$os__shenyi'],
        ['jink', 'fire__slash']);
      await field.getByRole('button', { name: 'Xem Điền' }).waitFor();
      assert.equal(await opponentDialog.getByRole('button', { name: 'Xem Tiết' }).count(), 0);
      const yingshis = "{{player=-1,visible=true,cards={{name='slash',suit=1,number=7},{name='jink',suit=2,number=8}}}}";
      await p.evaluate((source) => window.__tqsRealLuaE2e.boardNotify('YingshisViews', source), yingshis);
      await opponentDialog.getByRole('heading', { name: 'Ưng Thị (2)' }).waitFor();
      const view = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.deepEqual(view.player[-1].yingshisCards, [{ name: 'slash', suit: 1, number: 7 }, { name: 'jink', suit: 2, number: 8 }]);
      await opponentDialog.getByRole('button', { name: 'Xem Ưng Thị' }).click();
      const eagle = p.getByRole('dialog', { name: 'Ưng Thị của Bot fixture' });
      assert.equal(await eagle.locator('[data-card-id]').count(), 0);
      assert.equal(await eagle.locator('summary').count(), 2);
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('YingshisViews', "{{player=-1,visible=true,cards={{name='slash',suit=1,number=7,id=42}}}}"));
      await opponentDialog.getByRole('heading', { name: 'Ưng Thị (2)' }).waitFor({ state: 'hidden' });
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].yingshisCards, null);
      await p.evaluate((source) => window.__tqsRealLuaE2e.boardNotify('YingshisViews', source), yingshis);
      await opponentDialog.getByRole('heading', { name: 'Ưng Thị (2)' }).waitFor();
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('YingshisViews', '{}'));
      await opponentDialog.getByRole('heading', { name: 'Ưng Thị (2)' }).waitFor({ state: 'hidden' });
      const before = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.deepEqual(before.player[-1].specialPiles.map(pile => pile.name), ['$m_heg__qianxun', 'ld__dengai_field']);
      assert.deepEqual(before.player[-1].specialPiles[0], { name: '$m_heg__qianxun', cards: [], count: 1 });
      assert.equal('id' in before.player[-1].specialPiles[1].cards[0], false);
      assert.deepEqual(before.player[17].marks['@[private]&ld__hun'], ['hs__caocao']);
      assert.equal(before.player[-1].marks['@[private]&ld__hun'], 2);
      await p.evaluate((card) => window.__tqsRealLuaE2e.replacePlayerPile(card), cards[3]);
      const replacement = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(replacement.player[-1].specialPiles[1].cards.length, 1);
      assert.equal(replacement.player[-1].specialPiles[1].count, 2);
      await opponent.getByText('Điền: 2', { exact: true }).waitFor();
      await field.getByRole('button', { name: 'Xem Điền' }).click();
      const fields = p.getByRole('dialog', { name: 'Điền của Bot fixture' });
      await fields.getByRole('heading', { name: 'Điền (2)' }).waitFor();
      assert.equal(await fields.locator('summary').count(), 1);
      if (process.env.TQS_PLAYER_PILE_EVIDENCE_DIR) {
        await p.screenshot({ path: path.join(process.env.TQS_PLAYER_PILE_EVIDENCE_DIR, 'player-pile-390x844.png') });
      }
      await p.evaluate((card) => window.__tqsRealLuaE2e.boardNotify('SetPlayerPile', `{-1,'ld__dengai_field',{${card}}}`), cards[3]);
      await fields.getByRole('heading', { name: 'Điền (1)' }).waitFor();
      assert.equal(await fields.locator('summary').count(), 1);
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('SetPlayerPile', "{-1,'ld__dengai_field',{'h:fixture_field_all_opaque'}}"));
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].specialPiles,
        [{ name: '$m_heg__qianxun', cards: [], count: 1 }, { name: 'ld__dengai_field', cards: [], count: 1 }]);
      await fields.waitFor({ state: 'hidden' });
      await opponentDialog.getByRole('heading', { name: 'Điền (1)' }).waitFor();
      assert.equal(await field.getByRole('button', { name: 'Xem Điền' }).count(), 0);
      await p.keyboard.press('Escape');
      assert.equal((await snapshot(p)).replies.length, 0);
      const requestId = await p.evaluate(() => window.__tqsRealLuaE2e.chooseSorcery());
      const controls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      await controls.locator(`button[data-card-id="${cards[1]}"]:enabled`).click();
      await controls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const chosen = await reply(p);
      assert.equal(chosen.replies[0].requestId, requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: { skill: 'choose_cards_skill', subcards: [cards[1]] }, targets: [],
      });
      await p.evaluate((card) => window.__tqsRealLuaE2e.clearPlayerPiles(card), cards[1]);
      await opponentDialog.waitFor({ state: 'hidden' });
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].specialPiles, []);
      assert.equal(await own.locator('.sg-photo-status-trigger').count(), 0);
      assert.equal((await snapshot(p)).replies.length, 1);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Native Lua MoveCards keeps draw/discard counts, concealed processing faces and concurrent reveals in the center', async (p) => {
      const pileEvidenceDir = process.env.TQS_EVIDENCE_DIR ? path.resolve(process.env.TQS_EVIDENCE_DIR) : null;
      if (pileEvidenceDir) mkdirSync(pileEvidenceDir, { recursive: true });
      const { cards, initialDraw } = await p.evaluate(() => window.__tqsRealLuaE2e.beginTablePile());
      const first = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(first.drawPileCount, initialDraw);
      assert.equal(first.processingCards.length, 3);
      assert.equal(first.processingCards[0].name, cards[0].name);
      assert.equal(first.processingCards[0].footnote, 'Đang giải quyết kỹ năng');
      assert.equal(first.processingCards[0].virtName, 'fire__slash');
      assert.deepEqual(first.processingCards[1], { name: '', suit: 0, number: 0, known: false });
      assert.equal(first.processingCards[2].name, cards[2].name);
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-card').count(), 3);
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-hidden').count(), 1);
      assert.match(await p.locator('#nativeProcessingArea .native-resolving-card').first().getAttribute('title') ?? '',
        /Đang giải quyết kỹ năng/);
      const shownCard = p.locator('#nativeProcessingArea .native-resolving-card').first();
      assert.match(await shownCard.locator('.card-head').innerText(), /[A234567890JQK]|10/);
      assert.ok((await shownCard.locator('.card-foot').innerText()).length > 2);
      assert.ok((await shownCard.locator('.native-resolving-virtual-name').innerText()).length > 0);
      assert.equal(await shownCard.locator('.native-resolving-footnote').innerText(), 'Đang giải quyết kỹ năng');
      const fullNote = await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileLongNote(id), cards[0].id);
      assert.ok(new TextEncoder().encode(fullNote).length > 240,
        'regression must exercise native annotations that exceed the former 240-byte cutoff');
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).processingCards[0].footnote, fullNote);
      const repliesBeforeInspect = (await snapshot(p)).replies.length;
      await shownCard.click();
      const detail = p.getByRole('dialog', { name: /Sát|Thiểm|Đào|.+/ });
      await detail.waitFor();
      assert.equal(await detail.locator('.sg-sheet-native-details dd').last().innerText(), fullNote,
        'tap must reveal the entire native annotation despite the two-line overlay');
      assert.ok((await detail.innerText()).includes('Dùng như'), 'virtual card identity must stay readable');
      assert.ok((await detail.innerText()).includes('Hỏa Sát'), 'translated virtual name must stay readable');
      assert.equal(await p.locator('body > .sg-card-modal-backdrop').count(), 1,
        'card detail must portal above the horizontally scrollable native table');
      if (pileEvidenceDir) await p.screenshot({ path: path.join(pileEvidenceDir,
        'native-piles-long-note-detail-390x844-20261019.png') });
      assert.equal((await snapshot(p)).replies.length, repliesBeforeInspect,
        'inspecting processing cards must never reply or select a gameplay action');
      await p.keyboard.press('Escape');
      await detail.waitFor({ state: 'hidden' });
      assert.equal(await shownCard.evaluate((el) => document.activeElement === el), true,
        'closing the detail sheet must return keyboard focus to the card');
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-hidden button').count(), 0,
        'concealed native cards must not expose an inspection action');
      const alias = await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileVirtualAlias(id), cards[0].id);
      assert.equal(alias[0].virtName, 'thunder__slash', 'virtual ID must resolve to the public native card');
      assert.equal(alias[0].footnote, 'Bài ảo đang xử lý');
      const hiddenAlias = await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileVirtualAlias(id, false), cards[1].id);
      assert.deepEqual(hiddenAlias[1], { name: '', suit: 0, number: 0, known: false },
        'virtual metadata must never reveal an unknown processing card');
      const sharedAlias = await p.evaluate(([first, second]) =>
        window.__tqsRealLuaE2e.tablePileSharedVirtualAlias(first, second), [cards[0].id, cards[2].id]);
      assert.equal(sharedAlias[0].footnote, 'Chỉ lá đầu tiên có mã ảo trùng');
      assert.notEqual(sharedAlias[2].footnote, sharedAlias[0].footnote,
        'RoomModel.find must update only the first card with a matching virtual ID');

      for (const viewport of [{ width: 320, height: 568 }, { width: 320, height: 844 },
        { width: 390, height: 844 }, { width: 740, height: 360 },
        { width: 844, height: 390 }, { width: 932, height: 430 }, { width: 1280, height: 800 }]) {
        await p.setViewportSize(viewport);
        const position = await p.locator('#nativeProcessingArea').evaluate((el) => {
          const rect = el.getBoundingClientRect();
          return { left: rect.left, right: rect.right, width: rect.width, scroll: el.scrollWidth,
            client: el.clientWidth, overflow: getComputedStyle(el).overflowX };
        });
        assert.ok(position.left >= -1 && position.right <= viewport.width + 1,
          `center processing must remain in viewport ${viewport.width}x${viewport.height}: ${JSON.stringify(position)}`);
        assert.equal(position.overflow, 'auto');
        const overlap = await p.evaluate(() => {
          const processing = document.querySelector('#nativeProcessingArea')!.getBoundingClientRect();
          const stage = document.querySelector('.sg-board-table')!.getBoundingClientRect();
          const opponents = [...document.querySelectorAll('.board-opponents .sg-photo-panel')]
            .map((seat) => seat.getBoundingClientRect());
          const collides = opponents.some((seat) =>
            seat.left < processing.right && seat.right > processing.left &&
            seat.top < processing.bottom && seat.bottom > processing.top);
          return {
            processing: { x: processing.x, y: processing.y, right: processing.right, bottom: processing.bottom },
            stage: { top: stage.top, bottom: stage.bottom },
            opponents: opponents.map((seat) => ({ x: seat.x, y: seat.y, right: seat.right, bottom: seat.bottom })),
            collides,
          };
        });
        assert.equal(overlap.collides, false,
          `opponent must not obscure any processing card at ${viewport.width}x${viewport.height}: ${JSON.stringify(overlap)}`);
        assert.ok(overlap.processing.y >= overlap.stage.top - 1 &&
          overlap.processing.bottom <= overlap.stage.bottom + 1,
        `processing card art and notes must remain inside the table at ${viewport.width}x${viewport.height}: ${JSON.stringify(overlap)}`);
        if (viewport.width === 390 || viewport.width === 844) {
          const layers = await shownCard.evaluate((el) => {
            const rank = el.querySelector<HTMLElement>('.card-head')!;
            const footer = el.querySelector<HTMLElement>('.card-foot')!;
            const note = el.querySelector<HTMLElement>('.native-resolving-footnote')!;
            const picture = el.querySelector<HTMLElement>('.sg-card-native-art');
            const headline = el.querySelector<HTMLElement>('.native-resolving-topline')!;
            const rankValue = el.querySelector<HTMLElement>('.native-resolving-rank')!;
            const suitValue = el.querySelector<HTMLElement>('.native-resolving-suit')!;
            const rankBox = rankValue.getBoundingClientRect();
            const suitBox = suitValue.getBoundingClientRect();
            const footerBox = footer.getBoundingClientRect();
            const cardBox = el.getBoundingClientRect();
            return {
              rank: getComputedStyle(rank).zIndex, footer: getComputedStyle(footer).zIndex,
              note: getComputedStyle(note).zIndex,
              picture: picture ? getComputedStyle(picture).zIndex : '0',
              noteSize: note.getBoundingClientRect().height,
              topLayer: getComputedStyle(headline).zIndex,
              nameBackground: getComputedStyle(footer).backgroundColor,
              nameSize: { height: footerBox.height, scrollHeight: footer.scrollHeight,
                left: footerBox.left, right: footerBox.right, top: footerBox.top },
              card: { left: cardBox.left, right: cardBox.right, top: cardBox.top },
              rankBox: { left: rankBox.left, top: rankBox.top, bottom: rankBox.bottom },
              suitBox: { left: suitBox.left, top: suitBox.top, bottom: suitBox.bottom },
            };
          });
          assert.ok(layers.noteSize > 0 && +layers.topLayer > +layers.picture && +layers.note > +layers.picture,
          `native suit/rank/name/footnote must paint above card art: ${JSON.stringify(layers)}`);
          assert.ok(layers.rankBox.bottom <= layers.suitBox.top + 1 &&
            Math.abs(layers.rankBox.left - layers.suitBox.left) < 4 &&
            layers.rankBox.top >= layers.card.top - 1,
          `rank and suit must stack vertically at the card's upper-left: ${JSON.stringify(layers)}`);
          assert.ok(layers.nameSize.left >= layers.suitBox.left + 6 &&
            layers.nameSize.right <= layers.card.right + 1 &&
            layers.nameSize.top <= layers.suitBox.top + 3 &&
            layers.nameSize.scrollHeight <= layers.nameSize.height + 1,
          `full compact card name must fit beside rank/suit: ${JSON.stringify(layers)}`);
          assert.equal(layers.nameBackground, 'rgba(0, 0, 0, 0)',
            'processing card title must not have an opaque/semitransparent backdrop');
        }
        if (viewport.width === 844) {
          await shownCard.click();
          const sheetFits = await p.locator('.sg-card-detail-sheet').evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return { top: rect.top, bottom: rect.bottom, viewport: window.innerHeight,
              overflowY: getComputedStyle(el).overflowY };
          });
          assert.ok(sheetFits.top >= -1 && sheetFits.bottom <= sheetFits.viewport + 1 &&
            sheetFits.overflowY === 'auto', `long annotation must remain accessible in landscape: ${JSON.stringify(sheetFits)}`);
          if (pileEvidenceDir) await p.screenshot({ path: path.join(pileEvidenceDir,
            'native-piles-long-note-detail-844x390-20261019.png') });
          await p.getByRole('button', { name: 'Đóng bảng chi tiết lá bài' }).click();
        }
        if (pileEvidenceDir && (viewport.width === 390 || viewport.width === 844)) {
          await p.screenshot({ path: path.join(pileEvidenceDir,
            `native-piles-processing-${viewport.width}x${viewport.height}-20261019.png`) });
        }
      }
      await p.setViewportSize({ width: 390, height: 844 });
      const afterMove = await p.evaluate((ids) => window.__tqsRealLuaE2e.tablePileMoveToDiscard(ids),
        [cards[0].id, cards[1].id]);
      assert.equal(afterMove.processingCards.length, 1);
      assert.equal(afterMove.discardPileCount, 2);
      assert.equal(afterMove.topDiscardCard?.known, false, 'hidden face must stay concealed from processing to discard');
      assert.equal(await p.locator('.discard-pile .native-pile-card-hidden').count(), 1);
      assert.equal(afterMove.discardReveals.at(-1)?.cards.length, 2,
        'native TablePile retains both discarded cards until the two-phase vanish timer');
      assert.match(afterMove.discardReveals.at(-1)?.cards[0].footnote ?? '', /bỏ/,
        'FreeKill replaces the old resolving footnote with the localized discard note');
      assert.equal(afterMove.discardReveals.at(-1)?.cards[1].known, false);
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-card').count(), 3,
        'departing cards remain visible at the center even though physical processing has one card');
      assert.equal(await p.locator('.discard-pile button').count(), 0,
        'the last discarded hidden card must not allow inspection');
      if (pileEvidenceDir) await p.screenshot({ path: path.join(pileEvidenceDir,
        'native-piles-discard-transition-390x844-20261019.png') });

      await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileReveal(id, ''), cards[0].id);
      await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileReveal(id, 'Đang xem bài'), cards[2].id);
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-card').count(), 5,
        'two rapid ShowVirtualCard callbacks must coexist with physical cards and recent discards');
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).processingCards.length, 1,
        'virtual reveals must never change physical processing count');
      await p.waitForFunction(() => document.querySelectorAll('#nativeProcessingArea .native-resolving-card').length === 1,
        undefined, { timeout: 8500 });
      await p.evaluate((ids) => window.__tqsRealLuaE2e.tablePileRevealBurst(ids),
        [cards[0].id, cards[2].id]);
      await p.waitForFunction(() => document.querySelectorAll('#nativeProcessingArea .native-resolving-card').length === 3,
        undefined, { timeout: 1500 });
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).virtualReveals.length, 4,
        'both same-tick native reveals must survive React state batching');
      const parsedNote = await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileRevealParsedNote(id), cards[0].id);
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).virtualReveals.at(-1)?.cards[0].footnote,
        parsedNote, 'native LogMessage for ShowVirtualCard must keep its parsed footnote');
      await p.evaluate((id) => window.__tqsRealLuaE2e.tablePileMoveToDiscard([id]), cards[2].id);
      assert.equal(await p.locator('.discard-pile .native-pile-card-preview').count(), 1);
      await p.locator('.discard-pile .native-pile-card-preview').click();
      assert.equal(await p.locator('body > .sg-card-modal-backdrop').count(), 1,
        'the newest public discard must open the native card detail above the table');
      await p.getByRole('button', { name: 'Đóng bảng chi tiết lá bài' }).click();
      assert.equal((await snapshot(p)).replies.length, repliesBeforeInspect);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
      const dense = await p.evaluate(() => window.__tqsRealLuaE2e.beginTablePile(12));
      await p.setViewportSize({ width: 320, height: 844 });
      assert.equal(await p.locator('#nativeProcessingArea .native-resolving-card').count(), 12);
      const denseGeometry = await p.locator('#nativeProcessingArea').evaluate((el) => ({
        scroll: el.scrollWidth, client: el.clientWidth, right: el.getBoundingClientRect().right,
      }));
      assert.ok(denseGeometry.scroll > denseGeometry.client + 100,
        `12 concurrent native cards must be horizontally reachable: ${JSON.stringify(denseGeometry)}`);
      assert.ok(denseGeometry.right <= 321);
      const lastCardReachable = await p.locator('#nativeProcessingArea').evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
        // Known cards render as buttons; concealed cards remain divs. The
        // selector :last-of-type would otherwise select an earlier hidden div.
        const last = [...el.querySelectorAll('.native-resolving-card')].at(-1);
        if (!last) return { reachable: false, scrollLeft: el.scrollLeft, scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth, last: null };
        const item = last.getBoundingClientRect();
        const view = el.getBoundingClientRect();
        return { reachable: item.left >= view.left - 1 && item.right <= view.right + 1,
          scrollLeft: el.scrollLeft, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth,
          last: { left: item.left, right: item.right }, view: { left: view.left, right: view.right } };
      });
      assert.ok(lastCardReachable.reachable,
        `the twelfth native processing card must be reachable by scrolling: ${JSON.stringify(lastCardReachable)}`);
      assert.equal(dense.cards.length, 12);
      if (pileEvidenceDir) await p.screenshot({ path: path.join(pileEvidenceDir,
        'native-piles-12-processing-320x844-20261019.png') });
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['FreeKill Lua VM boots and produces actual skill prompt in React', async (p) => {
      await start(p);
      await p.getByRole('heading', { name: 'Kích hoạt kỹ năng?' }).waitFor();
      await p.getByText('Kích hoạt kỹ năng thử?').waitFor();
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['In-match request popup stays centered and independent from board columns', async (p) => {
      await start(p);
      const dialog = p.getByRole('dialog', { name: 'Kích hoạt kỹ năng?' });
      await dialog.waitFor();
      for (const viewport of [
        { width: 320, height: 844 }, { width: 390, height: 844 },
        { width: 844, height: 390 }, { width: 1280, height: 800 },
      ]) {
        await p.setViewportSize(viewport);
        const geometry = await p.evaluate(() => {
          const element = document.querySelector<HTMLElement>('.sg-request-dialog')!;
          const bounds = element.getBoundingClientRect();
          const board = document.querySelector<HTMLElement>('.board-layout');
          return {
            parentIsBody: element.parentElement === document.body,
            position: getComputedStyle(element).position,
            left: bounds.left, right: bounds.right, top: bounds.top, bottom: bounds.bottom,
            centerX: bounds.left + bounds.width / 2,
            centerY: bounds.top + bounds.height / 2,
            boardExists: board !== null,
            documentWidth: document.documentElement.scrollWidth,
          };
        });
        assert.equal(geometry.parentIsBody, true, 'request must portal outside the layout grid');
        assert.equal(geometry.position, 'fixed');
        assert.equal(geometry.boardExists, true);
        assert.ok(geometry.left >= -1 && geometry.right <= viewport.width + 1 &&
          geometry.top >= -1 && geometry.bottom <= viewport.height + 1,
        `request popup must fit ${viewport.width}x${viewport.height}: ${JSON.stringify(geometry)}`);
        assert.ok(Math.abs(geometry.centerX - viewport.width / 2) < 2 &&
          Math.abs(geometry.centerY - viewport.height / 2) < 2,
        `request popup must stay centered: ${JSON.stringify(geometry)}`);
        assert.ok(geometry.documentWidth <= viewport.width + 1,
          `request popup must not expand the document: ${JSON.stringify(geometry)}`);
      }
      await p.setViewportSize({ width: 390, height: 844 });
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['Real Lua gameplay hand renders catalogue art and remains horizontally scrollable', async (p) => {
      const controls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      const hand = controls.locator('.gameplay-hand');
      const assertPortraitLayout = async (label: string) => {
        const layout = await p.evaluate(() => {
          const handElement = document.querySelector<HTMLElement>('.sg-gameplay-controls .gameplay-hand');
          const handBox = handElement?.getBoundingClientRect();
          const handStyles = handElement ? getComputedStyle(handElement) : null;
          const dashboardElement = document.querySelector<HTMLElement>('.board-local-dashboard');
          const dashboardBox = dashboardElement?.getBoundingClientRect();
          const dashboardStyles = dashboardElement ? getComputedStyle(dashboardElement) : null;
          const seatElement = document.querySelector<HTMLElement>('.board-local-seat');
          const seatBox = seatElement?.getBoundingClientRect();
          const controlsElement = document.querySelector<HTMLElement>('.sg-gameplay-controls');
          const controlsBox = controlsElement?.getBoundingClientRect();
          const controlsStyles = controlsElement ? getComputedStyle(controlsElement) : null;
          const toolbarElement = document.querySelector<HTMLElement>('.board-toolbar');
          const toolbarBox = toolbarElement?.getBoundingClientRect();
          const skillRail = document.querySelector<HTMLElement>('.board-local-skill-rail');
          const skillBox = skillRail?.getBoundingClientRect();
          const skillStyles = skillRail ? getComputedStyle(skillRail) : null;
          const promptShell = document.querySelector<HTMLElement>('.sg-gameplay-controls .gameplay-control-heading');
          const promptShellStyles = promptShell ? getComputedStyle(promptShell) : null;
          const actionButtons = [...document.querySelectorAll<HTMLButtonElement>(
            '.sg-gameplay-controls .sg-action-bar button.button',
          )].map((button) => {
            const box = button.getBoundingClientRect();
            return { label: button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '', height: box.height };
          });
          return {
            viewportWidth: window.innerWidth,
            viewportHeight: window.innerHeight,
            documentWidth: document.documentElement.scrollWidth,
            hand: handBox ? {
              left: handBox.left, right: handBox.right, top: handBox.top,
              bottom: handBox.bottom, width: handBox.width, height: handBox.height,
              display: handStyles?.display ?? '', flexDirection: handStyles?.flexDirection ?? '',
            } : null,
            dashboard: dashboardBox ? {
              left: dashboardBox.left, right: dashboardBox.right, top: dashboardBox.top,
              bottom: dashboardBox.bottom, width: dashboardBox.width, height: dashboardBox.height,
              position: dashboardStyles?.position ?? '',
            } : null,
            seat: seatBox ? {
              left: seatBox.left, right: seatBox.right, top: seatBox.top,
              bottom: seatBox.bottom, width: seatBox.width, height: seatBox.height,
            } : null,
            skillRail: skillStyles ? {
              left: skillBox?.left ?? 0,
              right: skillBox?.right ?? 0,
              top: skillBox?.top ?? 0,
              bottom: skillBox?.bottom ?? 0,
              width: skillBox?.width ?? 0,
              height: skillBox?.height ?? 0,
              display: skillStyles.display,
              flexDirection: skillStyles.flexDirection,
              overflowX: skillStyles.overflowX,
            } : null,
            controls: controlsBox ? {
              left: controlsBox.left, right: controlsBox.right, top: controlsBox.top,
              bottom: controlsBox.bottom, width: controlsBox.width, height: controlsBox.height,
              display: controlsStyles?.display ?? '', flexDirection: controlsStyles?.flexDirection ?? '',
              position: controlsStyles?.position ?? '', maxHeight: controlsStyles?.maxHeight ?? '',
              overflowY: controlsStyles?.overflowY ?? '', padding: controlsStyles?.padding ?? '',
            } : null,
            toolbar: toolbarBox ? {
              left: toolbarBox.left, right: toolbarBox.right, top: toolbarBox.top,
              bottom: toolbarBox.bottom, width: toolbarBox.width, height: toolbarBox.height,
            } : null,
            promptShell: promptShellStyles ? {
              position: promptShellStyles.position,
              marginTop: promptShellStyles.marginTop,
              marginBottom: promptShellStyles.marginBottom,
              paddingTop: promptShellStyles.paddingTop,
              paddingBottom: promptShellStyles.paddingBottom,
              backgroundColor: promptShellStyles.backgroundColor,
              borderBottomWidth: promptShellStyles.borderBottomWidth,
            } : null,
            actionButtons,
          };
        });
        assert.ok(layout.hand, `${label}: gameplay hand must be mounted`);
        assert.ok(layout.dashboard, `${label}: local dashboard must be mounted`);
        assert.ok(layout.hand!.left >= -1, `${label}: hand starts outside viewport (${layout.hand!.left}px)`);
        assert.ok(layout.hand!.right <= layout.viewportWidth + 1,
          `${label}: hand extends outside viewport (${layout.hand!.right}px > ${layout.viewportWidth}px)`);
        assert.ok(layout.hand!.width >= layout.viewportWidth - 40,
          `${label}: hand is still squeezed by a sibling (${layout.hand!.width}px at ${layout.viewportWidth}px viewport)`);
        assert.ok(layout.hand!.bottom <= layout.viewportHeight + 3,
          `${label}: hand is below the portrait viewport (${layout.hand!.bottom}px > ${layout.viewportHeight}px): ${JSON.stringify(layout)}`);
        assert.ok(layout.dashboard!.right <= layout.viewportWidth + 1,
          `${label}: dashboard extends outside viewport (${layout.dashboard!.right}px > ${layout.viewportWidth}px)`);
        assert.equal(layout.dashboard!.position, 'relative',
          `${label}: portrait dashboard must stay in normal flow instead of sticky overlap`);
        assert.ok(layout.seat && layout.seat.width <= 112 && layout.seat.height <= 72,
          `${label}: self seat is not compact (${JSON.stringify(layout.seat)})`);
        assert.ok(layout.skillRail, `${label}: local skill rail must be mounted`);
        assert.ok(layout.skillRail!.right <= layout.viewportWidth + 1,
          `${label}: skill rail extends outside viewport (${layout.skillRail!.right}px > ${layout.viewportWidth}px)`);
        assert.ok(layout.skillRail!.height <= 70,
          `${label}: skill rail is making the local utility row too tall (${layout.skillRail!.height}px)`);
        assert.ok(layout.dashboard!.height <= 260,
          `${label}: local dashboard is expanding into the table (${layout.dashboard!.height}px)`);
        assert.ok(layout.hand!.height <= 104,
          `${label}: hand viewport is taller than the compact portrait budget (${layout.hand!.height}px)`);
        assert.ok(layout.actionButtons.length > 0 && layout.actionButtons.every((button) => button.height <= 28),
          `${label}: action buttons are consuming a full row (${JSON.stringify(layout.actionButtons)})`);
        const compactEquipment = p.locator('.board-local-seat .sg-equip-plate').first();
        assert.equal(await compactEquipment.count(), 1,
          `${label}: self equipment plate must remain mounted in compact mode`);
        const equipmentMetrics = await compactEquipment.evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            className: element.className,
            height: element.getBoundingClientRect().height,
            display: style.display,
            columns: style.gridTemplateColumns.split(' ').filter(Boolean).length,
            cells: element.querySelectorAll('.native-equip-row, .native-equip-half').length,
            label: element.getAttribute('aria-label'),
          };
        });
        assert.match(equipmentMetrics.className, /native-equip-plate-compact/,
          `${label}: self equipment must use the compact five-cell presentation`);
        assert.equal(equipmentMetrics.display, 'grid',
          `${label}: compact self equipment should be a fixed grid, not crushed rows`);
        assert.equal(equipmentMetrics.columns, 5,
          `${label}: compact self equipment must reserve one cell per slot (${JSON.stringify(equipmentMetrics)})`);
        assert.equal(equipmentMetrics.cells, 5,
          `${label}: compact self equipment must expose all five slots (${JSON.stringify(equipmentMetrics)})`);
        assert.ok(equipmentMetrics.height <= 32,
          `${label}: compact equipment is making the self seat too tall (${JSON.stringify(equipmentMetrics)})`);
        assert.ok(equipmentMetrics.label,
          `${label}: compact equipment must retain an accessible summary label`);
        assert.ok(layout.documentWidth <= layout.viewportWidth + 1,
          `${label}: portrait document overflows horizontally (${layout.documentWidth}px > ${layout.viewportWidth}px)`);
        assert.equal(layout.controls?.display, 'flex', `${label}: controls should use the mobile flex stack`);
        assert.equal(layout.controls?.flexDirection, 'column', `${label}: controls should stack vertically on portrait`);
        assert.equal(layout.controls?.position, 'relative',
          `${label}: gameplay controls must stay in the single page flow, not sticky over the hand (${JSON.stringify(layout.controls)})`);
        assert.equal(layout.controls?.maxHeight, 'none',
          `${label}: gameplay controls must not create a capped nested viewport (${JSON.stringify(layout.controls)})`);
        assert.equal(layout.controls?.overflowY, 'visible',
          `${label}: gameplay controls must not own a second vertical scrollbar (${JSON.stringify(layout.controls)})`);
        assert.ok(layout.toolbar && layout.toolbar.height <= 48,
          `${label}: toolbar is still consuming a desktop-sized row (${JSON.stringify(layout.toolbar)})`);
        assert.equal(await p.locator('.board-ticker').count(), 0,
          `${label}: redundant event ticker must be absent`);
        assert.equal(layout.promptShell?.position, 'static',
          `${label}: portrait prompt shell must stay in normal flow (${JSON.stringify(layout.promptShell)})`);
        assert.equal(layout.promptShell?.marginTop, '0px',
          `${label}: portrait prompt shell keeps a negative/large top margin (${JSON.stringify(layout.promptShell)})`);
        assert.equal(layout.promptShell?.marginBottom, '0px',
          `${label}: portrait prompt shell keeps a hidden bottom margin (${JSON.stringify(layout.promptShell)})`);
        assert.equal(layout.promptShell?.backgroundColor, 'rgba(0, 0, 0, 0)',
          `${label}: portrait prompt shell must not paint a second oversized panel (${JSON.stringify(layout.promptShell)})`);
        assert.equal(layout.promptShell?.borderBottomWidth, '0px',
          `${label}: portrait prompt shell must not retain the desktop divider (${JSON.stringify(layout.promptShell)})`);
        const toolbarLabel = p.locator('.board-toolbar .sg-toolbar-log-toggle .sg-toolbar-action-label');
        const toolbarIcon = p.locator('.board-toolbar .sg-toolbar-log-toggle .sg-toolbar-action-icon');
        assert.equal(await p.locator('.board-toolbar').evaluate((element) => getComputedStyle(element).position), 'absolute',
          `${label}: in-match tools should float without occupying a header row`);
        assert.equal(await toolbarLabel.evaluate((element) => getComputedStyle(element).display), 'none',
          `${label}: portrait toolbar should hide the repeated text label`);
        assert.match(await toolbarIcon.evaluate((element) => getComputedStyle(element).display), /^(inline-)?flex$/,
          `${label}: portrait toolbar should expose the compact icon`);
        if (layout.skillRail) {
          assert.equal(layout.skillRail.flexDirection, 'row', `${label}: skills should use a horizontal strip`);
          assert.equal(layout.skillRail.overflowX, 'auto', `${label}: skills should remain horizontally scrollable`);
        }
      };
      await p.setViewportSize({ width: 360, height: 844 });
      const { id: compactId, cardIds: compactCardIds } = await p.evaluate(() => window.__tqsRealLuaE2e.beginVisualHand(10));
      await hand.waitFor();
      await p.waitForFunction(() => {
        const images = [...document.querySelectorAll<HTMLImageElement>('.gameplay-hand .sg-card-native-art')];
        return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0);
      });
      const compactMetrics = await hand.evaluate((element) => ({
        buttonCount: element.querySelectorAll('button.gameplay-choice').length,
        artCount: element.querySelectorAll('img.sg-card-native-art').length,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
        left: element.getBoundingClientRect().left,
        right: element.getBoundingClientRect().right,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      assert.equal(compactMetrics.buttonCount, compactCardIds.length);
      assert.equal(compactMetrics.artCount, compactCardIds.length, 'every compact hand card needs catalogue art');
      assert.equal(compactMetrics.overflowX, 'auto');
      assert.ok(compactMetrics.scrollWidth > compactMetrics.clientWidth,
        `ten cards should remain reachable through horizontal scrolling (${compactMetrics.scrollWidth} <= ${compactMetrics.clientWidth})`);
      assert.ok(compactMetrics.left >= -1, `hand starts outside the viewport (${compactMetrics.left}px)`);
      assert.ok(compactMetrics.right <= compactMetrics.viewportWidth + 1,
        `hand extends outside the viewport (${compactMetrics.right}px > ${compactMetrics.viewportWidth}px)`);
      assert.ok(compactMetrics.documentWidth <= compactMetrics.viewportWidth + 1,
        `portrait page must not overflow horizontally (${compactMetrics.documentWidth}px > ${compactMetrics.viewportWidth}px)`);
      await hand.evaluate((element) => element.scrollTo({ left: element.scrollWidth, behavior: 'auto' }));
      const compactLastCard = await hand.locator('button.gameplay-choice:enabled').last().evaluate((element) => {
        const handRect = element.parentElement?.getBoundingClientRect();
        const cardRect = element.getBoundingClientRect();
        return handRect ? {
          cardLeft: cardRect.left,
          cardRight: cardRect.right,
          handLeft: handRect.left,
          handRight: handRect.right,
        } : null;
      });
      assert.ok(compactLastCard && compactLastCard.cardLeft >= compactLastCard.handLeft - 1,
        'last mobile hand card must be reachable after scrolling');
      assert.ok(compactLastCard && compactLastCard.cardRight <= compactLastCard.handRight + 1,
        'last mobile hand card must be fully visible after scrolling');
      await assertPortraitLayout('360px portrait');
      await hand.locator('button.gameplay-choice:enabled').last().click();
      assert.equal((await snapshot(p)).requestId, compactId);
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame());

      await p.setViewportSize({ width: 390, height: 844 });
      const { id, cardIds } = await p.evaluate(() => window.__tqsRealLuaE2e.beginVisualHand(12));
      await hand.waitFor();
      await p.waitForFunction(() => {
        const images = [...document.querySelectorAll<HTMLImageElement>('.gameplay-hand .sg-card-native-art')];
        return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0);
      });
      const metrics = await hand.evaluate((element) => ({
        buttonCount: element.querySelectorAll('button.gameplay-choice').length,
        artCount: element.querySelectorAll('img.sg-card-native-art').length,
        artSources: [...element.querySelectorAll<HTMLImageElement>('img.sg-card-native-art')]
          .map((image) => image.getAttribute('src')),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
        left: element.getBoundingClientRect().left,
        right: element.getBoundingClientRect().right,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      assert.equal(metrics.buttonCount, cardIds.length);
      assert.equal(metrics.artCount, cardIds.length, 'every real CardItem needs a catalogue/native art image');
      assert.ok(metrics.artSources.every((source) => source?.startsWith('/card-catalog-art/')),
        `unexpected gameplay card art sources: ${metrics.artSources.join(', ')}`);
      assert.equal(metrics.overflowX, 'auto');
      assert.ok(metrics.scrollWidth > metrics.clientWidth,
        `hand must expose horizontal scrolling (${metrics.scrollWidth} <= ${metrics.clientWidth})`);
      assert.ok(metrics.left >= -1, `hand starts outside the viewport (${metrics.left}px)`);
      assert.ok(metrics.right <= metrics.viewportWidth + 1,
        `hand extends outside the viewport (${metrics.right}px > ${metrics.viewportWidth}px)`);
      assert.ok(metrics.documentWidth <= metrics.viewportWidth + 1,
        `portrait page must not overflow horizontally (${metrics.documentWidth}px > ${metrics.viewportWidth}px)`);
      await hand.evaluate((element) => element.scrollTo({ left: element.scrollWidth, behavior: 'auto' }));
      await assertPortraitLayout('390px portrait');
      await p.setViewportSize({ width: 412, height: 915 });
      await assertPortraitLayout('412px portrait');
      await p.setViewportSize({ width: 360, height: 667 });
      await assertPortraitLayout('360x667px short portrait');
      await p.setViewportSize({ width: 390, height: 844 });
      await hand.locator('button.gameplay-choice:enabled').last().click();
      assert.equal((await snapshot(p)).requestId, id);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame());

      await p.setViewportSize({ width: 360, height: 844 });
      const idleHand = p.locator('.board-local-idle-area .sg-hand-idle');
      const idle = await p.evaluate(() => window.__tqsRealLuaE2e.beginVisualIdleHand(10));
      await idleHand.waitFor();
      const idleMetrics = await idleHand.evaluate((element) => ({
        cardCount: element.querySelectorAll('.sg-card-button').length,
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
        left: element.getBoundingClientRect().left,
        right: element.getBoundingClientRect().right,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
      }));
      assert.equal(idleMetrics.cardCount, idle.cardIds.length);
      assert.equal(idleMetrics.overflowX, 'auto');
      assert.ok(idleMetrics.scrollWidth > idleMetrics.clientWidth,
        `idle hand must expose horizontal scrolling (${idleMetrics.scrollWidth} <= ${idleMetrics.clientWidth})`);
      assert.ok(idleMetrics.left >= -1, `idle hand starts outside viewport (${idleMetrics.left}px)`);
      assert.ok(idleMetrics.right <= idleMetrics.viewportWidth + 1,
        `idle hand extends outside viewport (${idleMetrics.right}px > ${idleMetrics.viewportWidth}px)`);
      assert.ok(idleMetrics.documentWidth <= idleMetrics.viewportWidth + 1,
        `idle portrait document overflows horizontally (${idleMetrics.documentWidth}px > ${idleMetrics.viewportWidth}px)`);
      await idleHand.evaluate((element) => element.scrollTo({ left: element.scrollWidth, behavior: 'auto' }));
      const idleLastCard = await idleHand.locator('.sg-card-button').last().evaluate((element) => {
        const handRect = element.parentElement?.getBoundingClientRect();
        const cardRect = element.getBoundingClientRect();
        return handRect ? {
          cardLeft: cardRect.left, cardRight: cardRect.right,
          handLeft: handRect.left, handRight: handRect.right,
        } : null;
      });
      assert.ok(idleLastCard && idleLastCard.cardLeft >= idleLastCard.handLeft - 1,
        'last idle hand card must be reachable after scrolling');
      assert.ok(idleLastCard && idleLastCard.cardRight <= idleLastCard.handRight + 1,
        'last idle hand card must be fully visible after scrolling');
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame());
    }],
    ['Unsolicited Lua ReplyToServer does not send a packet', async (p) => {
      const id = await start(p);
      await p.evaluate(() => window.__tqsRealLuaE2e.unsolicited('1'));
      const s = await snapshot(p);
      assert.equal(s.requestId, id);
      assert.equal(s.replies.length, 0);
    }],
    ['Real Lua OK emits one exact 4131 CBOR CLIENT_REPLY', async (p) => {
      const id = await start(p);
      const dialog = p.getByRole('dialog', { name: 'Kích hoạt kỹ năng?' });
      await dialog.waitFor();
      const focusedAction = await p.evaluate(() => {
        const active = document.activeElement;
        return active instanceof HTMLButtonElement ? active.textContent?.trim() : null;
      });
      assert.equal(focusedAction, 'Kích hoạt',
        'new request dialogs should focus their first enabled action');
      await p.getByRole('button', { name: 'Kích hoạt' }).click();
      const s = await reply(p);
      assert.deepEqual(s.replies.map(({ requestId, command, type, hex }) => ({ requestId, command, type, hex })),
        [{ requestId: id, command: '', type: 0x212, hex: '4131' }]);
      assert.equal(s.requestId, null);
      await p.waitForTimeout(75);
      assert.equal((await snapshot(p)).replies.length, 1);
    }],
    ['ex__fankui optional invoke prompt stays actionable and reaches card choice', async (p) => {
      const { id, cardId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginFankui());
      const first = await snapshot(p);
      assert.equal(first.requestId, id);
      assert.deepEqual(first.skill, { skill: 'ex__fankui', prompt: '' });
      assert.equal(await p.getByRole('heading', { name: 'Kích hoạt kỹ năng?' }).count(), 1);
      assert.equal(await p.getByRole('button', { name: 'Kích hoạt', exact: true }).isEnabled(), true);
      await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
      const invoked = await reply(p);
      assert.equal(invoked.replies.at(-1)?.requestId, id);
      assert.equal(invoked.replies.at(-1)?.hex, '4131');

      const cardRequestId = await p.evaluate(() => window.__tqsRealLuaE2e.continueFankui());
      const panel = p.getByRole('region', { name: 'Chọn bài đối thủ' });
      await panel.waitFor();
      const prompt = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt());
      assert.ok(prompt);
      assert.equal(prompt.mode, 'single');
      assert.equal(prompt.groups.flatMap((group) => group.cards).filter((card) => card.hidden).length, 1);
      await panel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      const chosen = await reply(p, 2);
      assert.equal(chosen.replies.at(-1)?.requestId, cardRequestId);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), cardId);
      assert.deepEqual(chosen.luaErrors, []);
    }],
    ['real Lua fake-trigger dock sends prelight and survives damage', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginFakePrelight());
      const skill = p.locator('button.fake-skill-button').first();
      await skill.waitFor();
      assert.equal(await skill.getAttribute('aria-pressed'), 'false');
      await skill.click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((packet) =>
        packet.command === 'PushRequest'));
      const beforeAck = await snapshot(p);
      const expectedHex = await p.evaluate(() => window.__tqsRealLuaE2e.prelightWireHex());
      // Candidate Lua may advertise card-wire capability through the same
      // PushRequest command after ArrangeSeats. Select the exact prelight
      // payload instead of assuming it is the first PushRequest on a socket.
      const push = beforeAck.sent.find((packet) => packet.command === 'PushRequest' && packet.hex === expectedHex);
      assert.ok(push, 'prelight PushRequest must carry the exact native payload');
      assert.equal(push.hex, expectedHex);
      await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgePrelight(true));
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
        skill.name === 'hs__yiji' && skill.prelighted));
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', "{17, 'hp', 3}"));
      const afterDamage = await snapshot(p);
      assert.equal(afterDamage.fakeSkills.find((skill) => skill.name === 'hs__yiji')?.prelighted, true);
      assert.deepEqual(afterDamage.luaErrors, []);
    }],
    ['hidden Quách Gia does not invoke Di Kế after damage without prelight', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginHiddenYijiDamage());
      const requestId = await p.evaluate(() => window.__tqsRealLuaE2e.triggerHiddenYijiDamage());
      assert.equal(requestId, null);
      const state = await snapshot(p);
      assert.equal(state.requestId, null);
      assert.equal(state.skill, null);
      assert.equal(state.fakeSkills.find((skill) => skill.name === 'hs__yiji')?.prelighted, false);
      const board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[17].hp, 3);
      assert.equal(board.player[17].general, null);
      assert.deepEqual(state.luaErrors, []);
    }],
    ['hidden Quách Gia keeps prelight through damage and invokes Di Kế before reveal', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginHiddenYijiDamage());
      const fakeYiji = p.locator('button.fake-skill-button').first();
      await fakeYiji.waitFor();
      assert.equal(await fakeYiji.getAttribute('aria-pressed'), 'false');

      await fakeYiji.click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((packet) =>
        packet.command === 'PushRequest'));
      await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgePrelight(true));
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
        skill.name === 'hs__yiji' && skill.prelighted));

      const id = await p.evaluate(() => window.__tqsRealLuaE2e.triggerHiddenYijiDamage());
      await p.getByRole('heading', { name: 'Kích hoạt kỹ năng?' }).waitFor();
      const damaged = await snapshot(p);
      assert.equal(damaged.requestId, id);
      assert.deepEqual(damaged.skill, {
        skill: 'hs__yiji', prompt: 'Quách Gia bị thương: có muốn kích hoạt Di Kế không?',
      });
      assert.equal(damaged.fakeSkills.find((skill) => skill.name === 'hs__yiji')?.prelighted, true,
        'damage must not clear the prelight decision before the invoke reply');
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[17].hp, 3);

      await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
      const invoked = await reply(p);
      assert.equal(invoked.replies.at(-1)?.requestId, id);
      assert.equal(invoked.replies.at(-1)?.hex, '4131');

      await p.evaluate(() => window.__tqsRealLuaE2e.revealHiddenYiji());
      await p.waitForFunction(() => {
        const state = window.__tqsRealLuaE2e.snapshot();
        const board = window.__tqsRealLuaE2e.boardState();
        return !state.fakeSkills.some((skill) => skill.name === 'hs__yiji') &&
          state.regularSkills.some((skill) => skill.name === 'hs__yiji') &&
          board.player[17]?.general === 'hs__guojia';
      });
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['real Lua separates hidden trigger and active reveal skills, then gates reveal through SkillButton', async (p) => {
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginHiddenReveal());
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().regularSkills.some((skill) =>
        skill.name === 'reveal_skill&'));
      const projected = await snapshot(p);
      assert.deepEqual(projected.fakeSkills.map((skill) => skill.name), ['hs__yiji', 'hs__qianxun']);
      assert.deepEqual(projected.regularSkills.map((skill) => skill.name), ['reveal_skill&']);

      const reveal = p.locator('button.sg-skill-button').filter({ hasText: /Mở tướng|reveal_skill&/ }).first();
      const revealCount = await reveal.count();
      assert.equal(revealCount, 1, `reveal button missing: ${JSON.stringify({
        scene: await p.evaluate(() => window.__tqsRealLuaE2e.gameplay()),
        buttons: await p.locator('button.sg-skill-button').allTextContents(),
      })}`);
      await reveal.waitFor();
      assert.equal(await reveal.isEnabled(), true,
        'native active reveal must become actionable only after Lua publishes SkillButton.enabled');
      await reveal.click();
      const choices = p.getByRole('combobox', { name: 'Chọn phương án' });
      await choices.waitFor();
      const optionValues = await choices.locator('option').evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value));
      assert.deepEqual(optionValues, ['revealMain:::hs__luxun']);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const result = await reply(p);
      assert.equal(result.replies.at(-1)?.requestId, id);
      assert.deepEqual(result.luaErrors, []);
    }],
    ['Real Lua Cancel emits exact 485f5f63616e63656c reply', async (p) => {
      const id = await start(p);
      await p.getByRole('dialog', { name: 'Kích hoạt kỹ năng?' }).press('Escape');
      const s = await reply(p);
      assert.deepEqual(s.replies.map(({ requestId, command, type, hex }) => ({ requestId, command, type, hex })),
        [{ requestId: id, command: '', type: 0x212, hex: '485f5f63616e63656c' }]);
      assert.equal(s.requestId, null);
    }],
    ['Duplicate OK is blocked after Lua reply', async (p) => {
      const id = await start(p);
      await p.getByRole('button', { name: 'Kích hoạt' }).click();
      await reply(p);
      const err = await p.evaluate((requestId) => window.__tqsRealLuaE2e.attempt(requestId), id);
      assert.match(err ?? '', /không còn hiệu lực/);
      assert.equal((await snapshot(p)).replies.length, 1);
    }],
    ['Replaced request rejects old reply and accepts current one', async (p) => {
      const oldId = await start(p);
      const newId = await p.evaluate(() => window.__tqsRealLuaE2e.replace());
      assert.equal((await snapshot(p)).requestId, newId);
      assert.match(await p.evaluate((id) => window.__tqsRealLuaE2e.attempt(id), oldId) ?? '', /không còn hiệu lực/);
      await p.getByRole('button', { name: 'Kích hoạt' }).click();
      const s = await reply(p);
      assert.equal(s.replies.length, 1);
      assert.equal(s.replies[0].requestId, newId);
    }],
    ['Expired Lua request blocks React buttons and transport reply', async (p) => {
      const id = await start(p, true);
      assert.equal(await p.getByRole('button', { name: 'Kích hoạt' }).isDisabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Bỏ qua' }).isDisabled(), true);
      assert.match(await p.evaluate((n) => window.__tqsRealLuaE2e.attempt(n), id) ?? '', /hết thời gian/);
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['Disconnect invalidates request without sending', async (p) => {
      const id = await start(p);
      await p.evaluate(() => window.__tqsRealLuaE2e.disconnect());
      assert.equal((await snapshot(p)).status, 'closed');
      assert.match(await p.evaluate((n) => window.__tqsRealLuaE2e.attempt(n), id) ?? '', /không còn hiệu lực/);
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['Reused request ID does not accept events from previous socket', async (p) => {
      const id = await start(p);
      const oldSocketIndex = await p.evaluate(() => window.__tqsRealLuaE2e.reconnectSameId());
      await p.evaluate((index) => window.__tqsRealLuaE2e.oldSocketRequest(index), oldSocketIndex);
      assert.equal((await snapshot(p)).requestId, id);
      await p.getByRole('button', { name: 'Kích hoạt' }).click();
      const s = await reply(p);
      assert.equal(s.replies.length, 1);
      assert.equal(s.replies[0].requestId, id);
      assert.notEqual(s.replies[0].socket, oldSocketIndex);
    }],
    ['ChoicePanel multi-select only replies after confirmation with a Lua CBOR array', async (p) => {
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices());
      assert.equal(await p.getByRole('button', { name: 'disabled', exact: true }).isDisabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).isDisabled(), true);
      await p.getByRole('button', { name: 'main', exact: true }).click();
      await p.getByRole('button', { name: 'deputy', exact: true }).click();
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.requestId, null);
      assert.deepEqual(s.replies.map(({ requestId, hex }) => ({ requestId, hex })),
        [{ requestId: id, hex: '82446d61696e46646570757479' }]);
      assert.deepEqual(s.luaErrors, []);
    }],
    ['ChoicePanel single-select immediately sends one choice and cancel sends an empty array', async (p) => {
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices(true));
      await p.getByRole('button', { name: 'deputy', exact: true }).click();
      const s = await reply(p);
      assert.deepEqual(s.replies.map(({ requestId, hex }) => ({ requestId, hex })),
        [{ requestId: id, hex: '8146646570757479' }]);
      const canceledId = await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices());
      await p.getByRole('button', { name: 'Bỏ qua lựa chọn', exact: true }).click();
      const canceled = await reply(p);
      assert.deepEqual(canceled.replies.map(({ requestId, hex }) => ({ requestId, hex })),
        [{ requestId: canceledId, hex: '80' }]);
    }],
    ['Ký Ly choices reply only on the current socket after reconnect', async (p) => {
      for (const [label, choice] of [
        ['Giải quyết thêm một lần', 'ld__jilix_effect'],
        ['Loại bỏ tướng này', 'ld__jilix_remove'],
      ]) {
        const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginJilixChoice());
        const option = p.getByRole('button', { name: label, exact: true });
        await option.waitFor();
        await p.evaluate(() => window.__tqsRealLuaE2e.disconnect());
        const disconnected = await snapshot(p);
        assert.equal(disconnected.status, 'closed');
        assert.equal(disconnected.requestId, null);
        assert.equal(disconnected.replies.length, 0);
        const oldSocket = await p.evaluate((requestId) =>
          window.__tqsRealLuaE2e.reconnectJilixChoice(requestId), id);
        assert.equal((await snapshot(p)).requestId, id);
        await option.click();
        const result = await reply(p);
        assert.deepEqual(result.replies.map(({ requestId, socket }) => ({ requestId, socket })),
          [{ requestId: id, socket: oldSocket + 1 }]);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), [choice]);
        assert.deepEqual(result.luaErrors, []);
      }
    }],
    ['ChoicePanel resets selections on a replacement request and disables expired controls', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices());
      await p.getByRole('button', { name: 'main', exact: true }).click();
      await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices());
      assert.equal(await p.getByRole('button', { name: 'main', exact: true }).getAttribute('aria-pressed'), 'false');
      assert.equal(await p.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).isDisabled(), true);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices(false, true));
      assert.equal(await p.getByRole('button', { name: 'main', exact: true }).isDisabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Bỏ qua lựa chọn', exact: true }).isDisabled(), true);
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['BOT control sends native Trust and waits for server state without a gameplay reply', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const tools = p.getByRole('button', { name: 'Tùy chọn trận đấu' });
      await tools.click();
      await p.getByRole('button', { name: 'BOT chơi hộ', exact: true }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((packet) => packet.command === 'Trust'));
      await tools.click();
      assert.equal(await p.getByRole('button', { name: 'BOT chơi hộ', exact: true }).getAttribute('aria-pressed'), 'false');
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.netState('trust')), 2);
      await p.getByRole('button', { name: 'Tự chơi lại', exact: true }).waitFor();
      assert.equal(await p.getByRole('button', { name: 'Tự chơi lại', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await p.getByRole('button', { name: 'Sát', exact: true }).count(), 0);
      await p.getByRole('button', { name: 'Tự chơi lại', exact: true }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.filter((packet) => packet.command === 'Trust').length === 2);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.netState('online')), 1);
      await p.getByRole('button', { name: 'Sát', exact: true }).waitFor();
      const snap = await snapshot(p);
      const sent = await p.evaluate(() => window.__tqsRealLuaE2e.snapshot().sent);
      assert.ok(sent.filter((packet) => packet.command === 'Trust').every((packet) =>
        packet.type === CLIENT_NOTIFY && packet.requestId === -2 && packet.hex === '60'));
      assert.equal(snap.replies.length, 0);
      assert.deepEqual(snap.luaErrors, []);
    }],
    ['Native Lua Animate/Indicate and LogEvent/Damage reach React without log inference', async (p) => {
      const { cardId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      await p.locator(`button[data-card-id="${cardId}"]`).click();
      await p.getByRole('article', { name: 'Bot fixture', exact: true })
        .getByRole('button', { name: 'Chọn mục tiêu', exact: true }).click();
      // User selection must not masquerade as the server's resolving indication.
      assert.equal(await p.locator('.fk-indicator-line-beam').count(), 0);
      await p.evaluate(() => {
        window.__tqsRealLuaE2e.store.getState().dispatch('GameLog', '#UseCardToTargets:17:-1:slash');
        window.__tqsRealLuaE2e.store.getState().dispatch('GameLog', '#Damage:17:-1:1:fire:fire__slash');
      });
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.store.getState().nativeVfxSequence), 0);
      assert.equal(await p.locator('.fk-indicator-line-beam').count(), 0);
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('Animate', "{type='Indicate', from=17, to={{-1, 17}}}"));
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.store.getState().nativeVfxSequence), 2,
        'The native Animate packet must project both links before rendering');
      // The beams expire after 700 ms. Read both rendered links and their
      // animation style in one browser frame, before the effect is removed.
      const frame = await p.waitForFunction(() => {
        const groups = [...document.querySelectorAll('.fk-indicator-line-beam')];
        if (groups.length !== 2) return null;
        const [group] = groups;
        const rects = Array.from(group.querySelectorAll('rect'));
        const outer = group.closest('svg')?.querySelector('linearGradient[id$="-outer"] stop:last-child');
        const grow = group.querySelector('.fk-indicator-grow');
        const computed = grow ? getComputedStyle(grow) : null;
        return { chain: groups.map((item) => item.getAttribute('transform')),
          widths: rects.map((rect) => rect.getAttribute('width')),
          lengths: rects.map((rect) => Number(rect.getAttribute('height'))),
          opacity: outer?.getAttribute('stop-opacity'), animationName: computed?.animationName,
          animationDuration: computed?.animationDuration };
      });
      const rendering = await frame.jsonValue();
      assert.ok(rendering);
      assert.ok(rendering.chain.every((transform) => transform?.includes('translate(')));
      assert.deepEqual(rendering.widths, ['6', '3']);
      assert.ok(rendering.lengths.every((value) => value > 0));
      assert.equal(rendering.opacity, '0.12');
      assert.equal(rendering.animationName, 'fk-indicator-extend');
      assert.equal(rendering.animationDuration, '0.2s');
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('LogEvent',
        "{type='Damage', to=-1, damageType='fire_damage', damageNum=2}"));
      const botPhoto = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await botPhoto.locator('.sg-photo-damage-pop').getByText('-2', { exact: true }).waitFor();
      const native = await p.evaluate(() => window.__tqsRealLuaE2e.store.getState().nativeVfxEvents);
      assert.deepEqual(native.map((event) => event.kind), ['indicate', 'indicate', 'damage']);
      assert.ok(native[2].kind === 'damage');
      assert.equal(native[2].targetPlayerId, -1);
      assert.equal(native[2].damageNum, 2);
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('LogEvent',
        "{type='Damage', to=-1, damageType='normal_damage', damageNum=3}"));
      await botPhoto.locator('.sg-photo-damage-pop').getByText('-3', { exact: true }).waitFor();
      await botPhoto.locator('.sg-photo-damage-pop').waitFor({ state: 'hidden' });
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('MoveFocus',
        "{{-1}, 'AskForCard', 450}"));
      await botPhoto.locator('.sg-photo-thinking-bar').waitFor();
      await botPhoto.locator('.sg-photo-thinking-bar').waitFor({ state: 'hidden' });
      assert.equal(await botPhoto.evaluate((el) => el.classList.contains('is-thinking')), false);
      // Recover effects must never display a negative damage number.
      await p.evaluate(() => window.__tqsRealLuaE2e.store.getState().dispatch('GameLog', '#HpRecover:-1:1'));
      assert.equal(await botPhoto.locator('.sg-photo-damage-pop').count(), 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    [RECENT_ACTIONS_SCENARIO, async (p) => {
      await p.setViewportSize({ width: 320, height: 568 });
      const { cardId } = await p.evaluate(() => {
        const api = window.__tqsRealLuaE2e;
        const result = api.beginPlay(false, { playCardRequest: false });
        api.boardNotify('CardWireNegotiated', "{protocol='TQS_HEG_CARD_WIRE',cardWireVersion=1,mode='new_heg_mode'}");
        api.boardNotify('MoveFocus', "{{-1},'PlayCard',1800}");
        return result;
      });
      const bot = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await bot.getByText('Đang cân nhắc…', { exact: true }).waitFor();
      await p.evaluate((id) => {
        const api = window.__tqsRealLuaE2e;
        api.boardNotify('GameLog',
          `{cardWireVersion=1,payload={type='#UseCardToTargets',from=-1,to={17},card={${id}}}}`);
        api.boardNotify('GameLog', "{cardWireVersion=1,payload={type='#InvokeSkill',from=-1,arg='hs__guanxing'}}");
        api.boardNotify('GameLog', "{cardWireVersion=1,payload={type='$RoundStart',arg=2}}");
      }, cardId);
      const feed = p.getByRole('list', { name: 'Nước đi gần nhất' });
      await feed.getByText(/Quan Tinh/).waitFor();
      const lines = await feed.getByRole('listitem').allTextContents();
      assert.equal(lines.length, 2);
      assert.match(lines[0], /Sát/);
      assert.match(lines[1], /Quan Tinh/);
      assert.equal(await feed.locator('font, b, script').count(), 0);
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
        await p.setViewportSize(viewport);
        const position = await feed.boundingBox();
        const tools = await p.getByRole('button', { name: 'Tùy chọn trận đấu' }).boundingBox();
        assert.ok(position && tools && position.x >= 0 && position.x + position.width <= tools.x);
      }
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Real Lua PlayCard seeds React hand/targets and only card plus target plus OK replies', async (p) => {
      const { id, cardId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      assert.equal(await p.getByText('Đang lượt', { exact: true }).count(), 1);
      await p.getByText('Giai đoạn: Ngoài lượt', { exact: true }).waitFor();
      await p.getByText('1 lá trên tay', { exact: true }).waitFor();
      const card = p.locator(`button[data-card-id="${cardId}"]`);
      await card.waitFor();
      assert.equal(await card.isEnabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Xác nhận', exact: true }).isDisabled(), true);
      await card.click();
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.getByRole('article', { name: 'Bot fixture', exact: true })
        .getByRole('button', { name: 'Chọn mục tiêu', exact: true }).click();
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.replies.length, 1);
      assert.equal(s.replies[0].requestId, id);
      assert.equal(s.requestId, null);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { card: cardId, targets: [-1] });
      assert.deepEqual(s.luaErrors, []);
      assert.equal(s.error, null);
    }],
    ['Real Lua AskForResponseCard renders a legal Jink and replies once', async (p) => {
      const { id, cardId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginResponseCard());
      await p.getByText('Hãy đánh ra lá Thiểm', { exact: false }).waitFor();
      const card = p.locator(`button[data-card-id="${cardId}"]`);
      await card.waitFor();
      assert.equal(await card.isEnabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Xác nhận', exact: true }).isDisabled(), true);
      await card.click();
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.replies.length, 1);
      assert.equal(s.replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { card: cardId, targets: [] });
      assert.equal(s.requestId, null);
      assert.deepEqual(s.luaErrors, []);
    }],
    ['Native Lua GameOver shows the winner, sends QuitRoom and clears result in lobby', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame(true));
      await p.getByRole('heading', { name: 'Bạn đã thắng!', exact: true }).waitFor();
      await p.getByRole('heading', { name: 'Nhật ký cuối trận', exact: true }).waitFor();
      await p.getByRole('button', { name: /Xem chi tiết/ }).click();
      await p.getByText('Thông báo cuối trận thử nghiệm', { exact: true }).waitFor();
      assert.equal(await p.locator('[aria-labelledby="result-title"] .board-player').count(), 2);
      await p.getByText('Người thắng: browser-test', { exact: true }).waitFor();
      assert.equal((await snapshot(p)).requestId, null);
      await p.getByRole('button', { name: 'Về sảnh', exact: true }).click();
      const quit = await p.evaluate(() => window.__tqsRealLuaE2e.snapshot().sent.filter((packet) => packet.command === 'QuitRoom'));
      assert.equal(quit.length, 1);
      await p.evaluate(() => window.__tqsRealLuaE2e.enterLobby());
      assert.equal(await p.getByRole('heading', { name: 'Bạn đã thắng!', exact: true }).count(), 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Vietnamese display translates generals/cards/skills while preserving hidden generals and wire IDs', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay(true));
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.displayLabels()),
        ['Biện Phu Nhân', 'Điển Vi', 'Cường Tập', 'Vô Giải Khả Kích · Quốc', 'Sát', 'Lôi Sát']);
      await p.getByText('Biện Phu Nhân', { exact: true }).waitFor();
      await p.getByText('Điển Vi', { exact: true }).waitFor();
      await p.getByRole('button', { name: 'Sát', exact: true }).waitFor();
      await p.getByRole('button', { name: 'Cường Tập', exact: true }).waitFor();
      await p.getByRole('button', { name: 'Vô Giải Khả Kích · Quốc', exact: true }).waitFor();
      await p.getByText('Thế lực: Ngụy', { exact: true }).waitFor();
      await p.getByText('Chủ tướng ẩn', { exact: true }).waitFor();
      assert.equal(await p.getByText('ld__bianfuren', { exact: true }).count(), 0);
      if (process.env.TQS_EVIDENCE_DIR) await p.screenshot({
        path: path.join(process.env.TQS_EVIDENCE_DIR, 'vietnamese-board-lua-fixture-2026-10-11.png'), fullPage: true,
      });
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginChoices());
      await p.getByRole('heading', { name: 'Cường Tập', exact: true }).waitFor();
      await p.getByRole('button', { name: 'main', exact: true }).click();
      await p.getByRole('button', { name: 'Xác nhận lựa chọn', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.replies[0].requestId, id);
      assert.equal(s.replies[0].hex, '81446d61696e');
      assert.deepEqual(s.luaErrors, []);
    }],
    ['UI-01 upstream Lua translates Hegemony names, marks, variant rules, prompts and game logs', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const keys = [
        'vanguard_skill&', '#vanguard_skill&', '@!!vanguard',
        'liulongcanjia', 'mobile__liulongcanjia', ':liulongcanjia', ':mobile__liulongcanjia',
        'part_ways', '#part_ways-give', 'hs__shuangxiong', '#hs__shuangxiong',
        'burning_camps', '#burning_camps_skill', '#ChooseHegInitialKingdom',
        '#HegPrepareConvertLord', '#EnterBattleRoyalMode', '#EnterNewBattleRoyalMode',
        'turban_shell_cup', 'overbearing', 'analeptic', 'triblade',
        '#new_battle_royal_event&', '@[:]new_battle_royal_event',
        'battle_royal_fuli', 'battle_royal_shengzheweiwang', 'battle_royal_huoqi',
        'battle_royal_luoshi', 'battle_royal_bujinzetui', 'battle_royal_jili',
      ];
      const labels = await p.evaluate((lookups) => window.__tqsRealLuaE2e.localizedLabels(lookups), keys);
      assert.deepEqual(labels.slice(0, 3), ['Tiên phong',
        'Bạn có thể bỏ 1 dấu Tiên phong, rút bài trên tay đến đủ 4 lá, sau đó xem 1 tướng chưa lật của người chơi khác.',
        'Tiên phong']);
      assert.deepEqual(labels.slice(3, 5), ['Lục Long Tham Giá', 'Lục Long Tham Giá']);
      assert.match(labels[5], /\+1/);
      assert.match(labels[6], /−3/);
      assert.deepEqual(labels.slice(7, 9), ['Phân Đạo Dương Tiêu', 'Hãy giao cho %dest 3 lá bài.']);
      assert.equal(labels[9], 'Song Hùng');
      assert.match(labels[10], /%arg/);
      assert.equal(labels[11], 'Hỏa Thiêu Liên Doanh');
      for (let i = 12; i < labels.length; i++) {
        assert.match(labels[i], /[À-ỹ]/u, `Lua did not receive Vietnamese key ${keys[i]}`);
      }
      assert.deepEqual(labels.slice(17), ['Anh Vũ Bôi', 'Đốt Đốt Bức Nhân', 'Tửu',
        'Tam Tiêm Lưỡng Nhận Đao', 'Quyết chiến', 'Sự kiện vòng này',
        'Phú Lễ', 'Thắng Giả Vi Vương', 'Họa Khởi', 'Lạc Thạch', 'Bất Tiến Tắc Thoái', 'Kích Lệ']);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.localizedLabels(['#TargetCancelled'])),
        ['Mục tiêu %to đã bị hủy khỏi lá %arg do %from sử dụng.']);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.localizedLabels(['ofl_heg__jugu', 'ofl_heg__ziyuan'])),
        ['Cự Cổ', 'Tư Viện']);

      await p.evaluate(() => {
        window.__tqsRealLuaE2e.boardNotify('SetPlayerMark', "{17, '@!!vanguard', 2}");
        window.__tqsRealLuaE2e.boardNotify('SetPlayerMark', "{17, '@hs__shuangxiong-turn', 'red'}");
        window.__tqsRealLuaE2e.boardNotify('SetPlayerMark', "{-1, '__heg_general', 'caocao'}");
        window.__tqsRealLuaE2e.emitLocalizedLogs();
      });
      const own = p.getByRole('article', { name: 'browser-test (bạn)' });
      await own.getByText('Tiên phong: 2', { exact: true }).waitFor();
      await own.getByText('Song Hùng: Đỏ', { exact: true }).waitFor();
      const logs = p.getByRole('region', { name: 'Nhật ký trận đấu' });
      const openLog = p.locator('.board-toolbar .sg-toolbar-log-toggle[aria-expanded="false"]');
      if (await openLog.count()) await openLog.click();
      await logs.getByText('Song Hùng: bạn có thể dùng 1 lá trên tay màu Đỏ như Quyết Đấu.', { exact: true }).waitFor();
      await logs.getByText('Một Dã tâm gia đã chọn quốc hiệu Tần.', { exact: true }).waitFor();
      await logs.getByText('Trận đấu bước vào giai đoạn Quyết chiến.', { exact: true }).waitFor();
      await logs.getByText('Sự kiện vòng này: Họa Khởi. Trong vòng này, sát thương mọi nhân vật phải chịu tăng thêm 1.', { exact: true }).waitFor();
      await logs.getByText('Sự kiện vòng này: Lạc Thạch. Khi lật lá sự kiện này, tất cả nhân vật đã xác định thế lực lần lượt đổi phó tướng.', { exact: true }).waitFor();
      await logs.getByText('Quyết chiến', { exact: true }).waitFor();
      await logs.getByText('Mục tiêu Tướng ẩn / Mã Đại (bạn) đã bị hủy khỏi lá Hỏa Sát[♥4] do Vương Duyệt / Tướng ẩn sử dụng.', { exact: true }).waitFor();
      await logs.getByText('Mục tiêu Phùng Tập / Mã Đại (bạn) đã bị hủy khỏi lá Hỏa Sát[♦4] do Vương Duyệt / Lưu Phu Nhân sử dụng.', { exact: true }).waitFor();
      await logs.getByText('Tướng ẩn / Mi Trúc (bạn) đã phát động kỹ năng〖Cự Cổ〗', { exact: true }).waitFor();
      await logs.getByText('Nhật ký "<img src=x onerror=alert(1)> 中', { exact: true }).waitFor();
      assert.equal(await logs.locator('img, script, font, b').count(), 0);
      assert.equal(await p.locator('.board-center-symbol').innerText(), 'Quốc Chiến');
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].marks, {});
      const snap = await snapshot(p);
      assert.equal(snap.replies.length, 0, 'translating logs or marks cannot emit gameplay replies');
      assert.deepEqual(snap.luaErrors, []);
    }],
  ];
  tests.push(
    ['Native rescue targets the dying opponent and synchronizes HP and hand after server updates', async (p) => {
      const { id, peachId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginRescue());
      const peach = p.locator(`button[data-card-id="${peachId}"]`);
      await peach.waitFor();
      assert.equal(await peach.isEnabled(), true);
      const bot = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await bot.getByText('Hấp hối', { exact: true }).waitFor();
      await p.getByText('Bot fixture đang hấp hối, cần hồi 1 máu.', { exact: false }).waitFor();
      await peach.click();
      await p.getByText('Dùng Đào cứu Bot fixture.', { exact: false }).waitFor();
      if (process.env.TQS_EVIDENCE_DIR) await p.screenshot({
        path: path.join(process.env.TQS_EVIDENCE_DIR, 'peach-rescue-lua-fixture-2026-10-11.png'), fullPage: true,
      });
      const scene = await p.evaluate(() => window.__tqsRealLuaE2e.gameplay());
      assert.equal(scene.items.Photo['17'].enabled, false, 'Fixed target excludes healthy self');
      assert.equal(scene.items.Photo['-1'].enabled, false, 'Lua fixes the target without manual selection');
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.rescueTargets()), [-1]);
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { card: peachId, targets: [] });
      await p.evaluate((cardId) => window.__tqsRealLuaE2e.applyRescue(cardId, -1, 1), peachId);
      const board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[-1].hp, 1);
      assert.equal(board.player[17].handcardNum, 1);
      await bot.getByText('♥ 1 / 4', { exact: true }).waitFor();
      assert.equal(await bot.getByText('Hấp hối', { exact: true }).count(), 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Native battle royal disables ordinary Peach for another player but respects the ignore mark', async (p) => {
      for (const mode of ['new', 'old', 'ignore'] as const) {
        const { peachId } = await p.evaluate((value) => window.__tqsRealLuaE2e.beginRescue(value), mode);
        const peach = p.locator(`button[data-card-id="${peachId}"]`);
        await peach.waitFor();
        assert.equal(await peach.isDisabled(), mode !== 'ignore');
        const reason = (await p.evaluate(() => window.__tqsRealLuaE2e.gameplay())).items.CardItem[peachId].disabledReason;
        assert.equal(reason, mode === 'ignore' ? '' : `#web-peach-battle-${mode}`);
        if (mode !== 'ignore') {
          const reasonNotice = p.locator('.sg-disabled-reason');
          const summary = reasonNotice.locator('summary');
          await summary.getByText(`Quyết chiến ${mode === 'new' ? 'mới' : 'cũ'}: Đào không thể hồi máu`).waitFor();
          assert.equal(await reasonNotice.getAttribute('open'), null, 'Native rule starts collapsed');
          await summary.click();
          await reasonNotice.locator('.sg-disabled-reason-detail').getByText(
            mode === 'new' ? 'Có thể chuyển thành Rượu' : 'Có thể chuyển thành Sát hoặc Thiểm',
            { exact: false },
          ).waitFor();
          await summary.click();
          assert.equal(await reasonNotice.getAttribute('open'), null, 'Rule can be closed without gameplay input');
        } else assert.equal(await p.locator('.sg-disabled-reason').count(), 0);
        assert.equal((await snapshot(p)).replies.length, 0, 'Rule inspection is purely informational');
        if (mode === 'new') {
          assert.match(await p.locator('.board-banners').innerText(), /Quyết chiến mới/);
          // UI translation tests can leave the optional log drawer expanded;
          // measure the active hand with the drawer closed, as in normal play.
          const expandedLog = p.locator('.board-toolbar .sg-toolbar-log-toggle[aria-expanded="true"]');
          if (await expandedLog.count()) await expandedLog.click();
          for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 },
            { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
            await p.setViewportSize(viewport);
            const bounds = await p.evaluate((id) => {
              const card = document.querySelector<HTMLElement>(`button[data-card-id="${id}"]`)!;
              const hand = document.querySelector<HTMLElement>('.sg-hand-fan')!;
              const notice = document.querySelector<HTMLElement>('.sg-disabled-reason')!;
              const action = document.querySelector<HTMLElement>('.sg-btn-cancel')!;
              const info = document.querySelector<HTMLElement>('.board-banners')!;
              const c = card.getBoundingClientRect();
              const h = hand.getBoundingClientRect();
              const n = notice.getBoundingClientRect();
              const a = action.getBoundingClientRect();
              const i = info.getBoundingClientRect();
              const cardAtPoint = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
              const actionAtPoint = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
              return {
                card: { top: c.top, bottom: c.bottom, left: c.left, right: c.right,
                  hit: card === cardAtPoint || card.contains(cardAtPoint) },
                hand: { top: h.top, bottom: h.bottom, left: h.left, right: h.right,
                  scrollLeft: hand.scrollLeft, scrollWidth: hand.scrollWidth, width: h.width,
                  pageScrollX: window.scrollX },
                notice: { top: n.top, bottom: n.bottom, height: n.height },
                cancel: { top: a.top, bottom: a.bottom,
                  hit: action === actionAtPoint || action.contains(actionAtPoint) },
                banner: { top: i.top, bottom: i.bottom },
              };
            }, peachId);
            assert.ok(bounds.card.top >= -1 && bounds.card.bottom <= viewport.height + 1,
              `hand card must remain visible at ${viewport.width}x${viewport.height}: ${JSON.stringify(bounds)}`);
            assert.ok(bounds.card.left >= -1 && bounds.card.right <= viewport.width + 1,
              `hand card horizontal bounds at ${viewport.width}x${viewport.height}: ${JSON.stringify(bounds)}`);
            assert.ok(bounds.card.hit, `native-disabled Peach must still receive hit tests (${viewport.width}x${viewport.height})`);
            assert.ok(bounds.cancel.hit, `Cancel button must remain clickable (${viewport.width}x${viewport.height})`);
            assert.ok(bounds.notice.height <= 26, 'Collapsed card-use rule must be one compact line');
            assert.ok(bounds.notice.bottom <= bounds.hand.top || bounds.notice.top >= bounds.hand.bottom,
              'Rule must never cover the hand');
            assert.ok(bounds.banner.bottom <= bounds.hand.top || bounds.banner.top >= bounds.hand.bottom,
              'Table banner must never cover the hand');
            if (process.env.TQS_EVIDENCE_DIR) {
              mkdirSync(process.env.TQS_EVIDENCE_DIR, { recursive: true });
              await p.screenshot({ path: path.join(process.env.TQS_EVIDENCE_DIR,
                `battle-royal-compact-${viewport.width}x${viewport.height}.png`) });
            }
            const before = await p.locator('.sg-hand-fan').boundingBox();
            await p.locator('.sg-disabled-reason summary').click();
            const after = await p.locator('.sg-hand-fan').boundingBox();
            assert.ok(before && after && Math.abs(before.y - after.y) < 1,
              `Opening the full rule must not push hand at ${viewport.width}x${viewport.height}`);
            const unobstructed = await p.evaluate((id) => {
              const card = document.querySelector<HTMLElement>(`button[data-card-id="${id}"]`)!;
              const cancel = document.querySelector<HTMLElement>('.sg-btn-cancel')!;
              const c = card.getBoundingClientRect();
              const a = cancel.getBoundingClientRect();
              const cHit = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
              const aHit = document.elementFromPoint(a.left + a.width / 2, a.top + a.height / 2);
              return { card: cHit === card || card.contains(cHit),
                cancel: aHit === cancel || cancel.contains(aHit) };
            }, peachId);
            assert.ok(unobstructed.card && unobstructed.cancel,
              `Expanded rule must leave the hand and actions accessible: ${JSON.stringify(unobstructed)}`);
            await p.locator('.sg-disabled-reason summary').click();
            await p.getByRole('button', { name: 'Hủy', exact: true }).click({ trial: true });
            assert.equal((await snapshot(p)).replies.length, 0);
          }
          await p.setViewportSize({ width: 390, height: 844 });
        }
        if (mode === 'new' && process.env.TQS_EVIDENCE_DIR) await p.screenshot({
          path: path.join(process.env.TQS_EVIDENCE_DIR, 'battle-royal-peach-lua-fixture-2026-10-11.png'), fullPage: true,
        });
        assert.deepEqual((await snapshot(p)).luaErrors, []);
        assert.equal((await snapshot(p)).replies.length, 0);
      }
    }],
    ['Blocked native rescue can be declined once without consuming a card or changing HP', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginRescue('new'));
      assert.equal(await p.getByRole('button', { name: 'Xác nhận', exact: true }).isDisabled(), true);
      await p.getByRole('button', { name: 'Hủy', exact: true }).click();
      const s = await reply(p);
      assert.equal(s.replies.length, 1);
      assert.equal(s.replies[0].requestId, id);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), '__cancel');
      const board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[-1].hp, 0);
      assert.equal(board.player[17].handcardNum, 2);
      assert.deepEqual(s.luaErrors, []);
    }],
    ['Negative HP requires successive native rescue requests and only server recovery clears dying', async (p) => {
      const { peachId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginRescue('normal', -1));
      await p.getByText('cần hồi 2 máu.', { exact: false }).waitFor();
      await p.locator(`button[data-card-id="${peachId}"]`).click();
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.gameplay())).items.CardItem[peachId].disabledReason, '');
      assert.equal(await p.getByText('Đào thường không thể', { exact: false }).count(), 0);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reply(p);
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].hp, -1);
      await p.evaluate((id) => window.__tqsRealLuaE2e.applyRescue(id, -1, 0), peachId);
      await p.getByText('Hấp hối', { exact: true }).waitFor();
      const second = await p.evaluate(() => {
        const cardId = window.__tqsRealLuaE2e.drawPeach();
        const id = window.__tqsRealLuaE2e.requestRescue(-1, 0);
        return { id, cardId };
      });
      await p.locator(`button[data-card-id="${second.cardId}"]`).click();
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const s = await reply(p, 2);
      assert.equal(s.replies[1].requestId, second.id);
      await p.evaluate((id) => window.__tqsRealLuaE2e.applyRescue(id, -1, 1), second.cardId);
      assert.equal(await p.getByText('Hấp hối', { exact: true }).count(), 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Anh Vũ Bôi uses Wine with a concealed v1 deck in play and rescue', async (p) => {
      for (const rescue of [true, false]) {
        const id = await p.evaluate((isRescue) => window.__tqsRealLuaE2e.beginTurbanShellCup(isRescue), rescue);
        await p.getByRole('button', { name: 'Anh Vũ Bôi', exact: true }).click();
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.rescueTargets()), [17]);
        await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
        assert.equal((await reply(p)).replies[0].requestId, id);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
          { card: { skill: 'turban_shell_cup_skill&', subcards: [] }, targets: [] });
        assert.deepEqual((await snapshot(p)).luaErrors, []);
      }
    }],
    ['New battle royal converts Peach into Wine for self rescue through native view-as skill', async (p) => {
      const { id, peachId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginRescue('self'));
      await p.getByRole('button', { name: 'Quyết chiến', exact: true }).click();
      await p.locator(`button[data-card-id="${peachId}"]`).click();
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.rescueTargets()), [17]);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      assert.equal((await reply(p)).replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
        { card: { skill: 'new_battle_royal&', subcards: [peachId] }, targets: [] });
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Companion virtual Peach remains usable to rescue another player in battle royal', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRescue('companion'));
      await p.getByRole('button', { name: 'Châu liên hợp bích', exact: true }).click();
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.rescueTargets()), [-1]);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
        { card: { skill: 'companion_skill&', subcards: [] }, targets: [] });
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Founding kingdom uses pinned options with Vietnamese labels and unchanged native reply', async (p) => {
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginWildChoice());
      await p.getByText('Dã tâm gia lập quốc: chọn quốc hiệu của bạn.', { exact: true }).waitFor();
      const labels = ['Tần', 'Tề', 'Sở', 'Yên', 'Triệu', 'Hàn', 'Tấn', 'Hán', 'Hạ', 'Thương', 'Chu', 'Lương'];
      for (const name of labels) await p.getByRole('button', { name, exact: true }).waitFor();
      assert.equal(await p.getByRole('button', { name: 'Hán', exact: true }).isDisabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Bỏ qua lựa chọn', exact: true }).count(), 0);
      if (process.env.TQS_EVIDENCE_DIR) await p.screenshot({
        path: path.join(process.env.TQS_EVIDENCE_DIR, 'wild-kingdom-lua-fixture-2026-10-11.png'), fullPage: true,
      });
      await p.getByRole('button', { name: 'Tần', exact: true }).click();
      assert.equal((await reply(p)).replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['heg_qin']);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Founding kingdom display follows native HegUtil only for Self or a revealed opponent', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const notify = (source: string) => p.evaluate((value) =>
        window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', value), source);
      await notify("{17, 'kingdom', 'wild'}");
      await notify("{17, 'role', 'heg_qin'}");
      const self = p.getByRole('article', { name: 'browser-test (bạn)', exact: true });
      await self.getByText('Thế lực: Tần', { exact: true }).waitFor();
      const bot = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await notify("{-1, 'kingdom', 'wild'}");
      await notify("{-1, 'role', 'heg_chu'}");
      await bot.getByText('Thế lực: Chưa công khai', { exact: true }).waitFor();
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].visibleKingdom, null);
      await notify("{-1, 'role_shown', true}");
      await bot.getByText('Thế lực: Sở', { exact: true }).waitFor();
      await notify("{-1, 'role_shown', false}");
      await bot.getByText('Thế lực: Chưa công khai', { exact: true }).waitFor();
      assert.equal((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).player[-1].visibleKingdom, null);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Initial Hegemony general inspector reads Lua skills without choosing or replying', async (p) => {
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.beginInitialGeneralChoice());
      const panel = p.getByRole('region', { name: 'Chọn chủ tướng và phó tướng' });
      await panel.waitFor();
      const first = panel.locator('.sg-general-choice-entry').first();
      const before = await snapshot(p);
      assert.equal(before.requestId, id);
      const skills = await p.evaluate(() => window.__tqsRealLuaE2e.generalSkills('ld__bianfuren'));
      assert.ok(skills.length > 0, 'the inspector must read real Lua general metadata');
      const metadata = await p.evaluate(() => window.__tqsRealLuaE2e.generalMetadata([
        'ld__bianfuren', 'm_heg__dianwei', 'm_heg__ganning',
      ]));
      assert.equal(metadata.length, 3, 'metadata bridge must stay bounded to the offered identities');
      assert.equal((metadata[0] as { name?: string }).name, 'ld__bianfuren');
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 },
        { width: 844, height: 390 }, { width: 1280, height: 800 }]) {
        await p.setViewportSize(viewport);
        const requestDialog = p.getByRole('dialog', { name: 'Chọn chủ tướng và phó tướng' });
        const requestBox = await requestDialog.boundingBox();
        assert.ok(requestBox && requestBox.x >= -1 && requestBox.y >= -1 &&
          requestBox.x + requestBox.width <= viewport.width + 1 && requestBox.y + requestBox.height <= viewport.height + 1,
          `initial-general dialog must fit ${viewport.width}x${viewport.height}: ${JSON.stringify(requestBox)}`);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true,
          `initial-general dialog must not create horizontal page scroll at ${viewport.width}x${viewport.height}`);
        await first.locator('.sg-general-info-trigger').click();
        const dialog = p.getByRole('dialog', { name: 'Thông tin kỹ năng' });
        await dialog.waitFor();
        await dialog.getByRole('heading', { name: 'Biện Phu Nhân' }).waitFor();
        assert.equal(await dialog.locator('.sg-skill-info-description').count(), skills.length);
        const sheet = await dialog.boundingBox();
        assert.ok(sheet && sheet.x >= -1 && sheet.y >= -1 &&
          sheet.x + sheet.width <= viewport.width + 1 && sheet.y + sheet.height <= viewport.height + 1,
          `inspector must fit ${viewport.width}x${viewport.height}: ${JSON.stringify(sheet)}`);
        assert.equal((await snapshot(p)).replies.length, before.replies.length);
        assert.deepEqual((await snapshot(p)).sent, before.sent);
        assert.equal(await first.locator('.general-choice').getAttribute('aria-pressed'), 'false');
        await p.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
        assert.equal(await first.locator('.sg-general-info-trigger').evaluate((el) => document.activeElement === el), true);
      }
      await p.setViewportSize({ width: 390, height: 844 });
      await first.locator('.general-choice').click();
      assert.match(await panel.locator('.chosen-generals').innerText(), /Biện Phu Nhân/);
      assert.equal((await snapshot(p)).replies.length, 0);
      await panel.locator('.sg-general-choice-entry').nth(1).locator('.general-choice').click();
      assert.match(await panel.locator('.chosen-generals').innerText(), /Điển Vi/);
      assert.equal((await snapshot(p)).replies.length, 0);
      assert.equal(await panel.locator('.sg-general-choice-entry').nth(2).locator('.general-choice').isDisabled(), true,
        'a third card is locked until the player removes one selected position');
      await first.locator('.general-choice').click();
      assert.match(await panel.locator('[data-slot-role="Chủ tướng"]').innerText(), /Điển Vi/,
        'removing the main promotes the deputy');
      assert.match(await panel.locator('[data-slot-role="Phó tướng"]').innerText(), /Chưa chọn/);
      assert.equal((await snapshot(p)).replies.length, 0);
      await panel.getByRole('button', { name: 'Chọn lại' }).click();
      await first.locator('.general-choice').click();
      await panel.locator('.sg-general-choice-entry').nth(1).locator('.general-choice').click();
      await panel.getByRole('button', { name: 'Xác nhận tướng' }).click();
      const result = await reply(p);
      assert.equal(result.replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
        ['ld__bianfuren,m_heg__dianwei', 'kingdom,wei']);
      assert.deepEqual(result.luaErrors, []);
    }],
    ['Initial Hegemony offer grid stays usable across viewport and offer matrices', async (p) => {
      const offer = [
        'm_heg__xiahoudun', 'm_heg__xiahouyuan', 'm_heg__dianwei', 'm_heg__ganfuren',
        'm_heg__ganning', 'm_heg__luxun', 'm_heg__dingfeng', 'm_heg__panfeng',
        'm_heg__caohong', 'm_heg__jiangwei', 'm_heg__jiangwanfeiyi', 'm_heg__jiangqin',
        'm_heg__zhangren', 'm_heg__duyu', 'm_heg__dongcheng', 'm_heg__xiahoushang',
        'm_heg__liaohua', 'm_heg__liwei', 'm_heg__gongsunzan', 'm_heg__huaxiong',
        'm_heg__zhoufang', 'hs__caiwenji', 'hs__caocao', 'hs__caopi', 'hs__caoren',
        'hs__daqiao', 'hs__dianwei', 'hs__diaochan', 'hs__dingfeng', 'hs__ganning',
        'hs__guanyu', 'hs__guojia', 'hs__huanggai', 'hs__huangyueying', 'hs__huangzhong',
        'hs__huatuo', 'hs__jiaxu', 'hs__jiling', 'hs__kongrong', 'hs__liubei',
        'hs__liushan', 'hs__lusu', 'hs__luxun', 'hs__lvbu', 'hs__lvmeng', 'hs__machao',
        'hs__mateng', 'hs__menghuo', 'hs__panfeng', 'hs__pangde',
      ];
      const panel = p.getByRole('region', { name: 'Chọn chủ tướng và phó tướng' });
      const cases = [
        [5, 320, 568], [7, 360, 667], [10, 390, 844], [16, 412, 915], [16, 430, 932],
        [5, 667, 375], [10, 844, 390], [16, 932, 430], [5, 1280, 800], [16, 1440, 900],
        [50, 1280, 800],
      ] as const;
      for (const [count, width, height] of cases) {
        const id = await p.evaluate((names) => window.__tqsRealLuaE2e.beginInitialGeneralChoice(names), offer.slice(0, count));
        await p.waitForFunction((requestId) => window.__tqsRealLuaE2e.snapshot().requestId === requestId, id);
        await p.waitForFunction((expected) => document.querySelectorAll('.sg-general-choice-entry').length === expected, count);
        const viewport = { width, height };
        await p.setViewportSize(viewport);
        const dialog = p.getByRole('dialog', { name: 'Chọn chủ tướng và phó tướng' });
        const box = await dialog.boundingBox();
        assert.ok(box && box.x >= -1 && box.y >= -1 &&
          box.x + box.width <= viewport.width + 1 && box.y + box.height <= viewport.height + 1,
        `offer grid must fit ${count} generals at ${viewport.width}x${viewport.height}: ${JSON.stringify(box)}`);
        assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), true,
          `offer grid must not create horizontal page scroll for ${count} generals`);
        assert.equal(await panel.locator('.sg-general-choice-entry').count(), count);
        assert.equal(await dialog.getByRole('timer').count(), 1);
        assert.equal(await dialog.getByRole('progressbar', { name: 'Tiến trình thời gian' }).count(), 1);
        const firstChoice = panel.locator('.sg-general-choice-entry').first().locator('.general-choice');
        const secondChoice = panel.locator('.sg-general-choice-entry').nth(1).locator('.general-choice');
        if (count === 50) {
          const beforeProgress = Number(await dialog.getByRole('progressbar', { name: 'Tiến trình thời gian' }).getAttribute('value'));
          await p.waitForTimeout(650);
          const afterProgress = Number(await dialog.getByRole('progressbar', { name: 'Tiến trình thời gian' }).getAttribute('value'));
          assert.ok(afterProgress > beforeProgress, 'the deadline timer must continue while 50 cards are mounted');
          assert.equal(await panel.locator('.sg-general-choice-entry').last().locator('.general-choice').isVisible(), true);
          continue;
        }
        await firstChoice.focus();
        await p.keyboard.press('Enter');
        await p.waitForFunction(() => {
          const button = document.querySelectorAll<HTMLButtonElement>('.sg-general-choice-entry .general-choice')[1];
          return Boolean(button && !button.disabled);
        });
        await secondChoice.focus();
        await p.keyboard.press('Space');
        assert.equal((await snapshot(p)).requestId, id);
        assert.equal(await firstChoice.getAttribute('aria-pressed'), 'true');
        assert.equal(await secondChoice.getAttribute('aria-pressed'), 'true');
        assert.equal(await panel.locator('.sg-general-choice-entry').nth(2).locator('.general-choice').isDisabled(), true);
        assert.match(await panel.locator('.sg-general-choice-entry').nth(2).locator('.general-choice').getAttribute('aria-label') ?? '', /Đã đủ cặp/);
        const confirm = panel.getByRole('button', { name: 'Xác nhận tướng' });
        assert.equal(await confirm.isVisible(), true);
        const confirmBox = await confirm.boundingBox();
        assert.ok(confirmBox && confirmBox.x >= -1 && confirmBox.y >= -1 &&
          confirmBox.x + confirmBox.width <= viewport.width + 1 &&
          confirmBox.y + confirmBox.height <= viewport.height + 1,
        `confirm CTA must remain visible for ${count} generals`);
        assert.equal(await p.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), true,
          `focus must remain trapped for ${count} generals`);
        await dialog.locator('button:not(:disabled)').first().focus();
        await p.keyboard.press('Shift+Tab');
        assert.equal(await p.evaluate(() => document.activeElement?.closest('[role="dialog"]') !== null), true,
          `Shift+Tab must stay in the dialog for ${count} generals`);
      }
    }],
    ['Self hidden pair and board states follow Lua without exposing opponent marks', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const notify = (command: string, source: string) => p.evaluate(({ command, source }) =>
        window.__tqsRealLuaE2e.boardNotify(command, source), { command, source });
      for (const source of ["{17, '__heg_general', 'ld__bianfuren'}", "{17, '__heg_deputy', 'm_heg__dianwei'}",
        "{-1, '__heg_general', 'caocao'}", "{-1, '__heg_deputy', 'liubei'}"]) await notify('SetPlayerMark', source);
      for (const source of ["{17, 'general', 'anjiang'}", "{17, 'deputyGeneral', 'anjiang'}",
        "{-1, 'deputyGeneral', 'anjiang'}"]) await notify('PropertyUpdate', source);
      const self = p.getByRole('article', { name: 'browser-test (bạn)', exact: true });
      const bot = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await self.getByText('Biện Phu Nhân · Chưa lật', { exact: true }).waitFor();
      await self.getByText('Điển Vi · Chưa lật', { exact: true }).waitFor();
      await bot.getByText('Chủ tướng ẩn', { exact: true }).waitFor();
      await bot.getByText('Phó tướng ẩn', { exact: true }).waitFor();
      const selfInfo = self.getByRole('button', { name: 'Xem kỹ năng tướng của browser-test' });
      const botInfo = bot.getByRole('button', { name: 'Xem kỹ năng tướng của Bot fixture' });
      assert.equal(await botInfo.count(), 0, 'opponent with two hidden generals has no inspector');
      const beforeInspect = await snapshot(p);
      await selfInfo.click();
      const infoSheet = p.getByRole('dialog', { name: 'Thông tin kỹ năng' });
      await infoSheet.waitFor();
      await infoSheet.getByRole('heading', { name: 'Chủ tướng: Biện Phu Nhân' }).waitFor();
      await infoSheet.getByRole('heading', { name: 'Phó tướng: Điển Vi' }).waitFor();
      const expectedSkillCount = await p.evaluate(() =>
        window.__tqsRealLuaE2e.generalSkills('ld__bianfuren').length +
        window.__tqsRealLuaE2e.generalSkills('m_heg__dianwei').length);
      assert.equal(await infoSheet.locator('.sg-skill-info-description').count(), expectedSkillCount);
      assert.deepEqual((await snapshot(p)).sent, beforeInspect.sent,
        'inspecting owned hidden generals must not send gameplay packets');
      await p.keyboard.press('Escape');
      await infoSheet.waitFor({ state: 'hidden' });
      let board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[-1].selfGeneral, null);
      assert.equal(board.player[-1].selfDeputyGeneral, null);
      assert.deepEqual(board.player[-1].marks, {});
      assert.ok(!JSON.stringify(board).includes('caocao') && !JSON.stringify(board).includes('liubei'));
      await notify('PropertyUpdate', "{-1, 'general', 'ld__bianfuren'}");
      await bot.getByText('Biện Phu Nhân', { exact: true }).waitFor();
      await bot.getByText('Phó tướng ẩn', { exact: true }).waitFor();
      await botInfo.click();
      await infoSheet.waitFor();
      await infoSheet.getByRole('heading', { name: 'Chủ tướng: Biện Phu Nhân' }).waitFor();
      assert.equal(await infoSheet.locator('.sg-skill-info-group').count(), 1,
        'the unrevealed opponent deputy must never enter the DOM');
      assert.ok(!(await infoSheet.innerText()).includes('Lưu Bị'));
      await p.getByRole('button', { name: 'Đóng thông tin kỹ năng' }).click();
      await infoSheet.waitFor({ state: 'hidden' });
      const assertSplitPortrait = async (seat: typeof self, hidden: 'main' | 'deputy') => {
        const sizes = await seat.locator('.sg-portrait-frame').evaluate((frame) => {
          const left = frame.querySelector<HTMLElement>('.sg-portrait-main')!;
          const right = frame.querySelector<HTMLElement>('.sg-portrait-deputy')!;
          return [frame.getBoundingClientRect().width, left.getBoundingClientRect().width, right.getBoundingClientRect().width];
        });
        assert.ok(Math.abs(sizes[1] - sizes[0] / 2) < 1 && Math.abs(sizes[2] - sizes[0] / 2) < 1,
          `Chủ/phó phải chiếm mỗi bên 50%: ${sizes.join(' / ')}`);
        assert.equal(await seat.locator(`.sg-portrait-${hidden} .sg-portrait-card-back`).count(), 1);
        assert.equal(await seat.locator(`.sg-portrait-${hidden} .sg-portrait-name`).count(), 0);
      };
      await assertSplitPortrait(bot, 'deputy');
      for (const source of ["{17, 'chained', true}", "{17, 'faceup', false}", "{17, 'hp', -1}"])
        await notify('PropertyUpdate', source);
      await self.getByText('Đang bị xích', { exact: true }).waitFor();
      await self.getByText('Úp mặt', { exact: true }).waitFor();
      await self.getByText('Hấp hối', { exact: true }).waitFor();
      await self.getByText('♥ -1 / 4', { exact: true }).waitFor();
      if (process.env.TQS_EVIDENCE_DIR) await p.screenshot({ path: path.join(process.env.TQS_EVIDENCE_DIR,
        'board-self-state-lua-fixture-2026-10-11.png'), fullPage: true });
      for (const source of ["{17, 'general', 'ld__bianfuren'}", "{17, 'chained', false}",
        "{17, 'faceup', true}", "{17, 'hp', 1}"]) await notify('PropertyUpdate', source);
      await self.getByText('Biện Phu Nhân', { exact: true }).waitFor();
      await assertSplitPortrait(self, 'deputy');
      await notify('PropertyUpdate', "{17, 'general', 'anjiang'}");
      await notify('PropertyUpdate', "{17, 'deputyGeneral', 'm_heg__dianwei'}");
      await assertSplitPortrait(self, 'main');
      await self.getByText('Biện Phu Nhân · Chưa lật', { exact: true }).waitFor();
      await notify('PropertyUpdate', "{-1, 'general', 'anjiang'}");
      assert.equal(await botInfo.count(), 0, 'the inspector disappears if opponent main is hidden again');
      for (const label of ['Hấp hối', 'Đang bị xích', 'Úp mặt'])
        assert.equal(await self.getByText(label, { exact: true }).count(), 0);
      board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[17].hp, 1);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['Public equipment follows MoveCards and removal without hand IDs', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const equipId = await p.evaluate(() => window.__tqsRealLuaE2e.equipBot());
      const bot = p.getByRole('article', { name: 'Bot fixture', exact: true });
      await bot.getByLabel('Trang bị công khai').waitFor();
      let board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.equal(board.player[-1].equipment.length, 1);
      assert.ok(board.player[-1].equipment.every((c) => !('id' in c)));
      await p.evaluate((id) => window.__tqsRealLuaE2e.boardNotify('MoveCards',
        `{{{from=-1, toArea=Card.DiscardPile, moveReason=fk.ReasonDiscard, moveInfo={{cardId=${id}, fromArea=Card.PlayerEquip}}, moveVisible=true}}, 1}`), equipId);
      board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.deepEqual(board.player[-1].equipment, []);
      assert.equal(await bot.getByLabel('Trang bị công khai').count(), 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['native card-chosen hides opponent hand and sends one integer reply', async (p) => {
      const { id, handId, equipId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection());
      const panel = p.getByRole('region', { name: 'Chọn bài đối thủ' });
      await panel.waitFor();
      const prompt = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt());
      assert.ok(prompt);
      const hidden = prompt.groups.flatMap((g) => g.cards).filter((c) => c.hidden);
      assert.equal(hidden.length, 1);
      assert.deepEqual(Object.keys(hidden[0]).sort(), ['hidden', 'token']);
      assert.ok(!JSON.stringify(prompt).includes(`"id":${handId}`));
      assert.equal(await panel.getByRole('button', { name: 'Bài úp', exact: true }).count(), 1);
      assert.ok(!(await panel.innerText()).includes('Đào'));
      await panel.screenshot({ path: path.join(root, '../../scratch/evidence/card-selection-lua-fixture-2026-10-11.png') });
      await panel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      const snap = await reply(p);
      assert.equal(snap.replies[0].requestId, id);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), handId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.applyChosenMove()),
        { selfHand: 2, otherHand: 0, otherEquip: 1 });
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardAttempt(id, [token]), { id, token: hidden[0].token }));
      assert.equal((await snapshot(p)).replies.length, 1);
      const next = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection());
      const publicCard = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt()!.groups.flatMap((g) => g.cards).find((c) => !c.hidden)!);
      assert.ok(publicCard.name);
      assert.equal(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardAttempt(id, [token]), { id: next.id, token: publicCard.token }), null);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), equipId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.applyChosenMove(true)),
        { selfHand: 1, otherHand: 1, otherEquip: 0 });
    }],
    ['native multi-card Poxi obeys Lua limits, pattern and cancellation', async (p) => {
      const { id, handId, equipId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection(true));
      const panel = p.getByRole('region', { name: 'Chọn bài đối thủ' });
      const ok = panel.getByRole('button', { name: 'Xác nhận chọn bài', exact: true });
      assert.equal(await ok.isDisabled(), true);
      const tokens = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt()!.groups.flatMap((g) => g.cards).map((c) => c.token));
      assert.ok(await p.evaluate(({ id, tokens }) => window.__tqsRealLuaE2e.cardAttempt(id, [tokens[0], tokens[0]]), { id, tokens }));
      await panel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      assert.equal(await ok.isEnabled(), true);
      const equip = panel.getByRole('group').nth(1).getByRole('button');
      await equip.click();
      await ok.click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), [handId, equipId]);
      const limited = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection(true, false, false, 1));
      const limitedTokens = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt()!.groups.flatMap((g) => g.cards).map((c) => c.token));
      assert.ok(await p.evaluate(({ id, tokens }) => window.__tqsRealLuaE2e.cardAttempt(id, tokens), { id: limited.id, tokens: limitedTokens }));
      assert.equal((await snapshot(p)).replies.length, 0);
      await panel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      assert.equal(await panel.getByRole('group').nth(1).getByRole('button').isDisabled(), true);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection(true, false, true));
      assert.equal(await panel.getByRole('button', { name: 'Bài úp', exact: true }).isDisabled(), true);
      await panel.getByRole('button', { name: 'Bỏ qua chọn bài' }).click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), []);
    }],
    ['card tokens reject replacement, expiry and disconnect', async (p) => {
      const first = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection());
      const token = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt()!.groups[0].cards[0].token);
      const next = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection());
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardAttempt(id, [token]), { id: first.id, token }));
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardAttempt(id, [token]), { id: next.id, token }));
      const expired = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardSelection(false, true));
      const expiredToken = await p.evaluate(() => window.__tqsRealLuaE2e.cardPrompt()!.groups[0].cards[0].token);
      const hidden = p.getByRole('region', { name: 'Chọn bài đối thủ' }).getByRole('button', { name: 'Bài úp', exact: true });
      assert.equal(await hidden.isDisabled(), true);
      assert.match((await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardAttempt(id, [token]), { id: expired.id, token: expiredToken }))!, /hết thời gian/);
      assert.equal((await snapshot(p)).replies.length, 0);
      await p.evaluate(() => window.__tqsRealLuaE2e.disconnect());
      assert.equal(await p.getByRole('region', { name: 'Chọn bài đối thủ' }).count(), 0);
    }],
  );
  tests.push(
    ['CardsAndChoice view-only reveals authorized faces and confirms with empty cards', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice());
      const panel = p.getByRole('region', { name: 'Xem bài và chọn phương án' });
      await panel.waitFor();
      await panel.getByRole('heading', { name: 'Xem các lá bài', exact: true }).waitFor();
      assert.equal(await panel.getByRole('group').getByRole('button').count(), 0);
      assert.ok((await panel.innerText()).includes('Sát'));
      assert.ok((await panel.innerText()).includes('Đào'));
      const prompt = await p.evaluate(() => window.__tqsRealLuaE2e.cardsAndChoicePrompt());
      assert.ok(prompt);
      assert.ok(prompt.cards.every((card) => !('id' in card)));
      assert.equal((await snapshot(p)).replies.length, 0, 'opening a view must not auto-reply');
      await panel.screenshot({ path: path.join(root, '../../scratch/evidence/cards-and-choice-view-lua-fixture-2026-10-11.png') });
      await panel.getByRole('button').click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { cards: [], choice: 'OK' });
      assert.ok(await p.evaluate((id) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [], 'OK'), id));
      assert.equal((await snapshot(p)).replies.length, 1);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('empty'));
      await panel.getByText('Không có lá bài để xem.').waitFor();
      await panel.getByRole('button').click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { cards: [], choice: 'OK' });
    }],
    ['CardsAndChoice validates count, disabled cards and actual Lua choiceFilter', async (p) => {
      const { id, cardId } = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('select'));
      const panel = p.getByRole('region', { name: 'Xem bài và chọn phương án' });
      const cards = panel.getByRole('group').getByRole('button');
      const use = panel.getByRole('button', { name: 'Dùng Sát', exact: true });
      const first = panel.getByRole('button', { name: 'Giữ bài', exact: true });
      assert.equal(await first.isDisabled(), true);
      assert.equal(await use.isDisabled(), true);
      assert.equal(await cards.nth(2).isDisabled(), true);
      const tokens = await p.evaluate(() => window.__tqsRealLuaE2e.cardsAndChoicePrompt()!.cards.map((c) => c.token));
      for (const args of [{ tokens: [], choice: 'default' }, { tokens: [tokens[2]], choice: 'default' },
        { tokens: [tokens[0], tokens[1]], choice: 'default' }, { tokens: [tokens[0], tokens[0]], choice: 'default' },
        { tokens: [tokens[1]], choice: 'use' }, { tokens: [tokens[0]], choice: 'forged' }]) {
        assert.ok(await p.evaluate(({ id, tokens, choice }) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, tokens, choice), { id, ...args }));
      }
      assert.equal((await snapshot(p)).replies.length, 0);
      await cards.nth(1).click();
      assert.equal(await first.isEnabled(), true, 'first option bypasses filter after count is valid');
      assert.equal(await use.isDisabled(), true, 'non-slash fails installed Lua filter');
      await cards.nth(1).click();
      await cards.nth(0).click();
      assert.equal(await use.isEnabled(), true);
      assert.equal(await cards.nth(1).isDisabled(), true, 'cannot exceed max');
      await use.click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { cards: [cardId], choice: 'use' });
      await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('missing-filter'));
      await cards.nth(1).click();
      assert.equal(await use.isDisabled(), true);
      assert.equal(await first.isEnabled(), true);
      await first.click();
      await reply(p);
    }],
    ['CardsAndChoice cancel option ignores selection and permits cancel-only dialogs', async (p) => {
      const { id } = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('select'));
      const panel = p.getByRole('region', { name: 'Xem bài và chọn phương án' });
      const token = await p.evaluate(() => window.__tqsRealLuaE2e.cardsAndChoicePrompt()!.cards[0].token);
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [token], 'cancel', true), { id, token }));
      assert.ok(await p.evaluate((id) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [], 'default', true), id));
      await panel.getByRole('group').getByRole('button').nth(0).click();
      await panel.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { cards: [], choice: 'cancel' });
      await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('cancel-only'));
      assert.equal(await panel.getByRole('button', { name: 'Giữ bài', exact: true }).count(), 0);
      await panel.getByRole('button', { name: 'Bỏ qua', exact: true }).click();
      await reply(p);
    }],
    ['CardsAndChoice replacement, expiry, disconnect and unsolicited replies stay blocked', async (p) => {
      const first = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('select'));
      const token = await p.evaluate(() => window.__tqsRealLuaE2e.cardsAndChoicePrompt()!.cards[0].token);
      const next = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('select'));
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [token], 'default'), { id: first.id, token }));
      assert.ok(await p.evaluate(({ id, token }) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [token], 'default'), { id: next.id, token }));
      await p.evaluate(() => window.__tqsRealLuaE2e.unsolicited('1'));
      assert.equal((await snapshot(p)).replies.length, 0);
      const expired = await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice('view', true));
      assert.equal(await p.getByRole('region', { name: 'Xem bài và chọn phương án' }).getByRole('button').isDisabled(), true);
      assert.match((await p.evaluate((id) => window.__tqsRealLuaE2e.cardsAndChoiceAttempt(id, [], 'OK'), expired.id))!, /hết thời gian/);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginCardsAndChoice());
      await p.evaluate(() => window.__tqsRealLuaE2e.disconnect());
      assert.equal(await p.getByRole('region', { name: 'Xem bài và chọn phương án' }).count(), 0);
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
    ['M5 authenticated header utilities and waiting-room roles follow server state', async (p) => {
      const openUtilities = async () => {
        const header = p.locator('.sg-lord-header');
        assert.equal(await header.locator('img').count(), 0);
        assert.doesNotMatch(await header.innerText(), /THẦN|Đại Đô Đốc|Quân Giai Cấp/);
        for (const name of ['Binh Thư Tân Thủ', 'Quân Sư Hỗ Trợ']) {
          const button = header.getByRole('button', { name, exact: true });
          await button.click();
          const dialog = p.getByRole('dialog', { name, exact: true });
          await dialog.waitFor();
          await p.keyboard.press('Escape');
          await dialog.waitFor({ state: 'detached' });
          assert.equal(await button.evaluate(el => el === document.activeElement), true);
        }
        const audio = header.locator('button[title*="hiệu ứng âm thanh"]');
        const previousTitle = await audio.getAttribute('title');
        await audio.click();
        assert.notEqual(await audio.getAttribute('title'), previousTitle);
        await audio.click();
        assert.equal(await audio.getAttribute('title'), previousTitle);
      };
      await p.setViewportSize({ width: 320, height: 568 });
      try {
        await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
        await p.locator('.sg-lord-header').waitFor();
        assert.equal(await p.locator('.sg-lord-role').innerText(), 'Người chơi');
        await openUtilities();
        await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some(item => item.command === 'CreateRoom'));
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
        await p.evaluate(() => window.__tqsRealLuaE2e.store.getState().update({
          capacity: 4,
          players: [
            { id: 17, name: 'Người chủ có tên rất dài để kiểm tra giao diện', avatar: '', owner: true, ready: false },
            { id: 18, name: 'Khách', avatar: '', owner: false, ready: false },
            { id: -1, name: 'Robot', avatar: '', owner: false, ready: true, netState: 'robot' },
          ],
        }));
        await p.locator('.sg-waiting-screen').waitFor();
        assert.equal(await p.locator('.sg-lord-role').innerText(), 'Chủ phòng');
        const cards = p.locator('.sg-seat-card');
        assert.equal(await cards.count(), 4);
        assert.equal(await cards.locator('img').count(), 0);
        assert.doesNotMatch(await p.locator('.sg-roster-grid').innerText(), /Đồng minh|Chủ Tướng/);
        assert.equal(await cards.nth(0).getAttribute('data-readiness'), 'exempt');
        assert.match(await cards.nth(0).innerText(), /Không cần sẵn sàng/);
        assert.equal(await cards.nth(1).getAttribute('data-readiness'), 'waiting');
        assert.equal(await cards.nth(2).getAttribute('data-readiness'), 'ready');
        assert.equal(await cards.nth(2).locator('.sg-tag-bot').innerText(), 'Máy');
        assert.equal(await cards.nth(3).getAttribute('aria-label'), 'Ghế trống 4');
        assert.equal(await p.getByRole('button', { name: 'Sẵn sàng', exact: true }).count(), 0);
        assert.equal(await p.getByRole('button', { name: 'Bắt đầu', exact: true }).isDisabled(), true);
        await openUtilities();
        for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 },
          { width: 844, height: 390 }, { width: 1280, height: 720 }]) {
          await p.setViewportSize(viewport);
          const header = p.locator('.sg-lord-header');
          assert.ok(await header.evaluate(el => el.scrollWidth <= el.clientWidth), 'header overflows');
          assert.equal(await header.locator('button').count(), 3);
          for (const button of await header.locator('button').all()) {
            await button.click({ trial: true });
          }
          const seatLayout = await cards.evaluateAll(elements => elements.filter(card => card.hasAttribute('data-readiness')).map(card => {
            const bounds = card.getBoundingClientRect();
            const body = card.querySelector('.sg-seat-player-body')!;
            const avatar = card.querySelector('.sg-seat-avatar')!;
            const name = card.querySelector('.sg-seat-player-name')!;
            const bodyBounds = body.getBoundingClientRect();
            return {
              inside: [body, avatar, name].every(element => {
                const rect = element.getBoundingClientRect();
                return rect.left >= bounds.left && rect.right <= bounds.right + 1 && rect.width > 0;
              }),
              bodyFits: body.scrollWidth <= body.clientWidth + 1,
              bodyUsesWidth: bodyBounds.width >= card.clientWidth - 24,
              nameEllipsis: getComputedStyle(name).textOverflow === 'ellipsis',
              nameTruncated: name.scrollWidth > name.clientWidth,
            };
          }));
          assert.ok(seatLayout.every(seat => seat.inside && seat.bodyFits && seat.bodyUsesWidth && seat.nameEllipsis),
            `seat layout clips at ${viewport.width}x${viewport.height}: ${JSON.stringify(seatLayout)}`);
          assert.ok(seatLayout[0].nameTruncated, 'long owner name should truncate inside its own seat');
          const evidenceDir = path.resolve(root, '../../scratch/evidence/pregame-m5');
          mkdirSync(evidenceDir, { recursive: true });
          await p.screenshot({ path: path.join(evidenceDir, `waiting-${viewport.width}x${viewport.height}.png`), fullPage: true });
          for (const name of ['Chuyển sang quan sát', 'Rời phòng']) {
            const action = p.getByRole('button', { name, exact: true });
            await action.click({ trial: true });
            assert.ok(await action.evaluate(el => {
              const rect = el.getBoundingClientRect();
              return rect.top >= 0 && rect.bottom <= window.innerHeight + 1;
            }), `${name} is clipped vertically after scrolling`);
          }
          if (viewport.height <= 390) {
            await p.screenshot({ path: path.join(evidenceDir, `waiting-${viewport.width}x${viewport.height}-scrolled.png`) });
          }
        }
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ capacity: 3, players: state.players.map(player => ({ ...player, ready: !player.owner })) });
        });
        assert.equal(await p.getByRole('button', { name: 'Bắt đầu', exact: true }).isEnabled(), true);
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ players: state.players.map(player => ({ ...player, owner: player.id === 18, ready: false })) });
        });
        assert.equal(await p.locator('.sg-lord-role').innerText(), 'Người chơi');
        assert.equal(await p.getByRole('button', { name: 'Sẵn sàng', exact: true }).isEnabled(), true);
        assert.equal(await p.getByRole('button', { name: 'Bắt đầu', exact: true }).count(), 0);
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ roomIsObserver: true, players: state.players.filter(player => player.id !== 17),
            observers: [{ id: 17, name: 'Người quan sát thử', avatar: '' }] });
        });
        assert.equal(await p.locator('.sg-lord-role').innerText(), 'Người quan sát');
        assert.equal(await p.locator('.sg-lord-name').innerText(), 'Người quan sát thử');
        assert.equal(await p.getByRole('button', { name: 'Sẵn sàng', exact: true }).count(), 0);
        assert.equal(await p.getByRole('button', { name: 'Lấy chỗ chơi', exact: true }).isEnabled(), true);
      } finally {
        await p.setViewportSize({ width: 390, height: 844 });
      }
    }],
    ['UI-02 lobby and waiting-room buttons send the expected commands on a short phone', async (p) => {
      await p.setViewportSize({ width: 320, height: 568 });
      try {
        await p.evaluate(() => {
          const api = window.__tqsRealLuaE2e;
          api.beginRoomPacks();
          api.store.getState().update({ rooms: [
            { id: 29, name: 'Quan Độ', mode: 'new_heg_mode', players: 1, capacity: 2, hasPassword: true, outdated: false },
          ] });
        });
        const button = (name: string) => p.getByRole('button', { name, exact: true });
        await button('Làm mới').click();
        assert.equal(await button('Vào phòng').isDisabled(), true);
        assert.equal(await button('Quan sát').isDisabled(), true);
        await button('Nhập mật khẩu').click();
        await p.getByLabel('Mật khẩu phòng Quan Độ').fill('fixture');
        await button('Quan sát').click();
        await button('Vào phòng').click();
        await button('Tạo phòng Quốc Chiến').click();
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
        assert.equal(await button('Bắt đầu').isDisabled(), true);
        await button('+ Thêm bot').click();
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ capacity: 2, players: [
            { id: 17, name: 'Bạn', avatar: '', owner: true, ready: false },
            { id: 18, name: 'Khách', avatar: '', owner: false, ready: true },
          ] });
        });
        assert.equal(await button('+ Thêm bot').isDisabled(), true);
        await button('Bắt đầu').click();
        await button('Chuyển sang quan sát').click();
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ players: state.players.map((player) => ({
            ...player, owner: player.id === 18, ready: player.id === 17,
          })) });
        });
        await button('Bỏ sẵn sàng').click();
        await p.evaluate(() => {
          const state = window.__tqsRealLuaE2e.store.getState();
          state.update({ roomIsObserver: true, players: state.players.filter((player) => player.id !== 17) });
        });
        await button('Lấy chỗ chơi').click();
        await button('Rời phòng').click();
        const sent = (await snapshot(p)).sent.map((packet) => packet.command);
        const commands = ['RefreshRoomList', 'ObserveRoom', 'EnterRoom', 'CreateRoom',
          'AddRobot', 'StartGame', 'SwitchToObserver', 'Ready', 'SwitchToPlayer', 'QuitRoom'];
        assert.deepEqual(sent.filter((command) => commands.includes(command)).slice(-commands.length), commands);
      } finally {
        await p.setViewportSize({ width: 390, height: 844 });
      }
    }],
    ['UI-02 Lua packages toggle in Chrome mobile and reach CreateRoom / EnterRoom', async (p) => {
      const { general, card, baseline } = await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 },
        { width: 740, height: 360 }, { width: 844, height: 390 }, { width: 932, height: 430 },
        { width: 1280, height: 800 }]) {
        await p.setViewportSize(viewport);
        const geometry = await p.evaluate(() => ({
          create: document.querySelector('.sg-create-panel')!.getBoundingClientRect().toJSON(),
          list: document.querySelector('.sg-list-panel')!.getBoundingClientRect().toJSON(),
          grid: document.querySelector('.sg-lobby-grid')!.getBoundingClientRect().toJSON(),
          scrollWidth: document.documentElement.scrollWidth,
        }));
        const info = `${viewport.width}x${viewport.height}: ${JSON.stringify(geometry)}`;
        if (viewport.width < 720) assert.ok(geometry.list.bottom <= geometry.create.top, info);
        else {
          assert.ok(geometry.create.right <= geometry.list.left, info);
          assert.ok(Math.abs(geometry.create.top - geometry.list.top) < 1, info);
          assert.ok(geometry.grid.width >= Math.min(viewport.width - 96, 900), info);
        }
        assert.ok(geometry.scrollWidth <= viewport.width, info);
      }
      await p.setViewportSize({ width: 390, height: 844 });
      assert.equal(await p.locator('.sg-create-pool').getAttribute('open'), null, 'Pool selector starts collapsed on mobile');
      await p.locator('.sg-create-pool > summary').click();
      const packageInputs = p.locator('input[data-pack-id]');
      assert.ok(await packageInputs.count() >= 2);
      const generals = p.locator(`input[data-pack-id="${general}"]`);
      const cards = p.locator(`input[data-pack-id="${card}"]`);
      assert.equal(await generals.isChecked(), true);
      assert.equal(await cards.isChecked(), true);
      assert.match(await p.locator('.pool-summary').innerText(), new RegExp(`${baseline.generals} tướng`));
      await generals.uncheck();
      await cards.uncheck();
      assert.equal(await generals.isChecked(), false);
      assert.equal(await cards.isChecked(), false);
      const reduced = await p.evaluate(([g, c]) => window.__tqsRealLuaE2e.roomPool([g, c]), [general, card]);
      assert.ok(reduced.generals < baseline.generals && reduced.cards < baseline.cards);
      assert.match(await p.locator('.pool-summary').innerText(), new RegExp(`${reduced.generals} tướng.*${reduced.cards} lá`));
      assert.equal(await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).isEnabled(), true);
      const evidenceDir = path.resolve(root, '../../scratch/evidence');
      mkdirSync(evidenceDir, { recursive: true });
      await p.screenshot({ path: path.join(evidenceDir, 'ui-02-mobile-lobby-lua-fixture-2026-10-11.png'), fullPage: true });
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.equal(created.mode, 'new_heg_mode');
      assert.deepEqual(created.disabledPack, [general, card]);
      await p.locator('.waiting-pools > summary').click();
      assert.match(await p.locator('.waiting-pools').innerText(), /máy chủ xác nhận/);
      const waiting = await p.locator('.waiting-pools').innerText();
      assert.ok(!waiting.includes(general) && !waiting.includes(card), 'disabled packs cannot appear as enabled');
      assert.equal(await p.getByRole('button', { name: '+ Thêm bot', exact: true }).isVisible(), true);
      assert.equal(await p.getByRole('button', { name: 'Bắt đầu', exact: true }).isDisabled(), true);
      assert.equal(await p.getByRole('button', { name: 'Sẵn sàng', exact: true }).count(), 0);
      await p.screenshot({ path: path.join(evidenceDir, 'ui-02-mobile-waiting-lua-fixture-2026-10-11.png'), fullPage: true });
      for (const width of [390, 320]) {
        await p.setViewportSize({ width, height: 844 });
        const metrics = await p.evaluate(() => ({ scroll: document.documentElement.scrollWidth, viewport: window.innerWidth }));
        assert.ok(metrics.scroll <= metrics.viewport, `mobile viewport ${width}px overflows: ${JSON.stringify(metrics)}`);
      }
      await p.setViewportSize({ width: 390, height: 844 });
    }],
    ['UI-02 stale admin policy skips invalid and duplicate packs in the actual lobby', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks({
        generals: ['hegemony_nos', 'hegemony_standard', 'hegemony_standard'],
        cards: ['m_lord_cards', 'hegemony_cards', 'missing_pack'],
      }));
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      await p.locator('.sg-create-pool > summary').click();
      const general = p.locator('input[data-pack-id="hegemony_standard"]');
      const card = p.locator('input[data-pack-id="hegemony_cards"]');
      assert.equal(await general.isChecked(), false);
      assert.equal(await general.isDisabled(), true);
      assert.equal(await card.isChecked(), false);
      assert.equal(await card.isDisabled(), true);
      const notice = await p.getByText(/Một số gói trong cấu hình cũ/).innerText();
      assert.match(notice, /tự động bỏ qua.*tạo phòng bình thường/);
      assert.doesNotMatch(notice, /hegemony_nos|m_lord_cards|missing_pack|policy|Lua|ID/i);
      const displayedLobby = await p.locator('.sg-lobby-screen').innerText();
      assert.doesNotMatch(displayedLobby, /hegemony_nos|m_lord_cards|missing_pack|Policy quản trị/);
      // The exact 15/11 baseline has 146 distinct general trueNames and 111
      // playable cards after new_heg_mode's derived-card filtering. Keep this
      // assertion tied to the canonical pin so a stale package checkout cannot
      // silently turn the lobby test green.
      assert.match(await p.locator('.pool-summary').innerText(), /146 tướng.*111 lá/);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.deepEqual(created.disabledPack, ['hegemony_standard', 'hegemony_cards']);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['M4 mid-session admin policy refresh updates locks without losing user pack selections', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      if (await p.locator('.sg-create-pool').getAttribute('open') === null) {
        await p.locator('.sg-create-pool > summary').click();
      }
      const formation = p.locator('input[data-pack-id="formation"]');
      const standard = p.locator('input[data-pack-id="hegemony_standard"]');
      assert.equal(await formation.isChecked(), true);
      assert.equal(await standard.isChecked(), true);
      await formation.uncheck();
      assert.equal(await formation.isChecked(), false);
      // Admin locks hegemony_standard mid-session after a session refresh.
      await p.evaluate(() => window.__tqsRealLuaE2e.refreshAdminPolicy({
        generals: ['hegemony_standard'],
        cards: [],
      }));
      assert.equal(await standard.isChecked(), false, 'Admin-locked pack must immediately uncheck in UI');
      assert.equal(await standard.isDisabled(), true, 'Admin-locked pack must immediately lock in UI');
      assert.equal(await formation.isChecked(), false, 'Player own pack choice must survive admin policy update');
      assert.equal(await formation.isDisabled(), false);
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.deepEqual(created.disabledPack, ['hegemony_standard', 'formation']);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['M4 create-room refresh removes old admin locks and applies new locks while retaining user choices', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks({ generals: ['hegemony_standard'], cards: [] }));
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      if (await p.locator('.sg-create-pool').getAttribute('open') === null) {
        await p.locator('.sg-create-pool > summary').click();
      }
      const formation = p.locator('input[data-pack-id="formation"]');
      const standard = p.locator('input[data-pack-id="hegemony_standard"]');
      const cards = p.locator('input[data-pack-id="hegemony_cards"]');
      assert.equal(await standard.isDisabled(), true);
      await formation.uncheck();
      assert.equal(await cards.isChecked(), true);
      // Change policy during the adapter's awaited refresh, after the UI captured its submission.
      await p.evaluate(() => window.__tqsRealLuaE2e.setPolicyOnNextRoomRefresh({ generals: [], cards: ['hegemony_cards'] }));
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      assert.equal(await standard.isChecked(), true);
      assert.equal(await standard.isEnabled(), true);
      assert.equal(await cards.isChecked(), false);
      assert.equal(await cards.isDisabled(), true);
      assert.equal(await formation.isChecked(), false);
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.deepEqual(created.disabledPack, ['hegemony_cards', 'formation']);
      assert.equal(created.password, '');
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['M6 optional room password sends CreateRoom secret without leaking into store or DOM', async (p) => {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();

      const pwInput = p.locator('#room-password');
      const toggleBtn = p.locator('.sg-password-toggle');
      const submitBtn = p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' });

      assert.equal(await pwInput.getAttribute('type'), 'password');
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'false');

      // Whitespace-only password disables creation with clear error message.
      await pwInput.fill('   ');
      assert.equal(await submitBtn.isDisabled(), true);
      assert.match(await p.locator('#create-room-help').innerText(), /khoảng trắng/);

      // Valid password enables submit and toggle switches masked <-> visible cleanly.
      const secret = 'QuocChien#M6!';
      await pwInput.fill(secret);
      assert.equal(await submitBtn.isDisabled(), false);
      await toggleBtn.click();
      assert.equal(await pwInput.getAttribute('type'), 'text');
      assert.equal(await toggleBtn.getAttribute('aria-pressed'), 'true');
      await toggleBtn.click();
      assert.equal(await pwInput.getAttribute('type'), 'password');

      // Check zero horizontal overflow, vertical reachability, and real hit-test
      // clickability across phone widths and simulated virtual-keyboard short heights.
      for (const size of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
        { width: 390, height: 420 },
        { width: 360, height: 400 },
      ]) {
        await p.setViewportSize(size);
        await pwInput.scrollIntoViewIfNeeded();
        await pwInput.focus();
        const inputMetrics = await p.evaluate(() => {
          const el = document.querySelector('#room-password')?.getBoundingClientRect();
          return {
            inView: Boolean(
              el && el.width > 0 && el.height > 0
              && el.left >= -1 && el.right <= window.innerWidth + 1
              && el.top >= -1 && el.bottom <= window.innerHeight + 1
            ),
          };
        });
        assert.equal(inputMetrics.inView, true, `M6 password input not fully visible at ${size.width}x${size.height}`);

        await submitBtn.scrollIntoViewIfNeeded();
        await submitBtn.click({ trial: true });
        const metrics = await p.evaluate(() => {
          const btn = document.querySelector('.sg-create-btn')?.getBoundingClientRect();
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            btnVisible: Boolean(
              btn && btn.width > 0 && btn.height > 0
              && btn.left >= -1 && btn.right <= window.innerWidth + 1
              && btn.top >= -1 && btn.bottom <= window.innerHeight + 1
            ),
          };
        });
        assert.ok(metrics.overflow <= 1, `M6 create room form overflowed at ${size.width}x${size.height} by ${metrics.overflow}px`);
        assert.equal(metrics.btnVisible, true, `M6 submit button not within viewport bounds at ${size.width}x${size.height}`);
      }

      // Perform the actual create-room click while still in the 360x400 simulated virtual-keyboard viewport.
      await submitBtn.click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.equal(created.password, secret);

      // Once entered into waiting room, verify secret is absent from store, storage, and DOM.
      await p.getByRole('heading', { name: 'TRƯỚNG CHỈ HUY' }).waitFor();
      const leaked = await p.evaluate((needle) => {
        const bodyText = document.body.innerText || '';
        const localDump = JSON.stringify(localStorage);
        const sessionDump = JSON.stringify(sessionStorage);
        const { sent: _sent, ...snapRest } = window.__tqsRealLuaE2e.snapshot();
        const snapDump = JSON.stringify(snapRest);
        return bodyText.includes(needle) || localDump.includes(needle)
          || sessionDump.includes(needle) || snapDump.includes(needle);
      }, secret);
      assert.equal(leaked, false, 'room password must never appear in waiting room DOM, storage, or gameStore');
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ['QA caller pool uses native disabledGenerals without exposing internal IDs', async (p) => {
      await p.evaluate(() => history.replaceState(null, '', '/?tqs-qa-general=hs__pangde&tqs-qa-pack=hegemony_standard'));
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      await p.getByLabel('Số người', { exact: true }).selectOption('2');
      assert.match(await p.locator('.pool-summary').innerText(), /10 tướng khác tên/);
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.equal(created.disabledGenerals.includes('hs__pangde'), false);
      assert.ok(created.disabledGenerals.length > 0);
      await p.evaluate(() => history.replaceState(null, '', '/'));
    }],
    ['QA founding pool keeps the unmapped wild caller and a compatible native pair', async (p) => {
      await p.evaluate(() => history.replaceState(null, '', '/?tqs-qa-general=heg__jiananfeng&tqs-qa-pack=zfxp&tqs-qa-kingdom=same'));
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.getByRole('heading', { name: 'Tạo phòng mới' }).waitFor();
      await p.getByLabel('Số người', { exact: true }).selectOption('2');
      assert.equal(await p.locator('.pool-warning').count(), 0);
      assert.match(await p.locator('.pool-summary').innerText(), /10 tướng khác tên/);
      assert.doesNotMatch(await p.locator('body').innerText(), /heg__jiananfeng/);
      await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).click();
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().sent.some((item) => item.command === 'CreateRoom'));
      const created = await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeCreatedRoom());
      assert.equal(created.disabledGenerals.includes('heg__jiananfeng'), false);
      await p.evaluate(() => history.replaceState(null, '', '/'));
    }],
    ['UI-02 disables room creation when all native GeneralPacks are off', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginRoomPacks());
      await p.locator('.sg-create-pool > summary').click();
      const all = p.locator('input[data-pack-type="generals"]');
      const count = await all.count();
      assert.ok(count > 0);
      for (let index = 0; index < count; index++) await all.nth(index).uncheck();
      assert.match(await p.locator('.pool-summary').innerText(), /0 tướng khác tên/);
      assert.equal(await p.getByRole('button', { name: 'Tạo phòng Quốc Chiến' }).isDisabled(), true);
      assert.equal((await snapshot(p)).sent.some((item) => item.command === 'CreateRoom'), false);
    }],
    ['UI-03 Lua public logs, HP and chain changes appear in the board and reset safely', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const logs = p.getByRole('region', { name: 'Nhật ký trận đấu' });
      const openLog = p.getByRole('button', { name: 'Lịch sử', exact: true });
      assert.equal(await openLog.getAttribute('aria-expanded'), 'false');
      assert.match(await openLog.innerText(), /☷/, 'log shortcut must remain visible in the toolbar');
      assert.doesNotMatch(await openLog.innerText(), /\d/, 'log shortcut must not show an event counter');
      await openLog.click();
      await logs.getByRole('list', { name: 'Các diễn biến trận đấu' }).waitFor();
      assert.equal(await p.locator('.board-ticker').count(), 0);
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', "{-1, 'hp', 2}"));
      await p.waitForFunction(() => window.__tqsRealLuaE2e.boardState().moments.at(-1)?.kind === 'hp');
      await p.evaluate(() => {
        window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', "{-1, 'chained', false}");
        window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', "{-1, 'chained', true}");
      });
      await p.waitForFunction(() => window.__tqsRealLuaE2e.boardState().moments.at(-1)?.kind === 'chain');
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('GameLog', "{type='Sử dụng %arg', arg='slash'}"));
      // The full public history stays available in the drawer while the
      // reducer retains all moments without rendering the ticker.
      await logs.getByText(/Sử dụng/).first().waitFor();
      assert.match(await logs.innerText(), /Sử dụng/);
      assert.equal(await logs.locator('font, b, script').count(), 0, 'server HTML is rendered only as text');
      const board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
      assert.deepEqual(board.moments.slice(-3).map((event) => event.kind), ['hp', 'chain', 'log']);
      assert.equal((await snapshot(p)).replies.length, 0);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame());
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).moments, []);
      await p.evaluate(() => window.__tqsRealLuaE2e.enterLobby());
      assert.deepEqual((await p.evaluate(() => window.__tqsRealLuaE2e.boardState())).logs, []);
    }],
    ['UI-03 responsive log layout and scroll following work with actual Lua notifications', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      const logRegion = p.getByRole('region', { name: 'Nhật ký trận đấu' });
      if (await p.getByRole('button', { name: 'Lịch sử', exact: true }).count()) {
        await p.getByRole('button', { name: 'Lịch sử', exact: true }).click();
      }
      const logList = p.getByRole('list', { name: 'Các diễn biến trận đấu' });
      const addLogs = async (from: number, to: number) => p.evaluate(([start, end]) => {
        for (let i = start; i < end; i++) {
          window.__tqsRealLuaE2e.boardNotify('GameLog', `{type='Diễn biến ${i}: lá Sát nhắm vào Bot fixture'}`);
        }
      }, [from, to]);
      await addLogs(0, 45);
      const nearBottom = () => p.evaluate(() => {
        const el = document.querySelector('.board-logs')!;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 3;
      });
      await p.waitForFunction(() => {
        const el = document.querySelector('.board-logs')!;
        return el.scrollHeight > el.clientHeight && el.scrollHeight - el.scrollTop - el.clientHeight < 3;
      });
      assert.equal(await nearBottom(), true, 'new logs should be followed by default');
      await logList.hover();
      await p.mouse.wheel(0, -2400);
      await p.getByRole('button', { name: 'Theo dõi dòng mới' }).waitFor();
      const savedScroll = await logList.evaluate((el) => el.scrollTop);
      await addLogs(45, 49);
      assert.equal(await logList.evaluate((el) => el.scrollTop), savedScroll, 'reading history must not jump to newest');
      assert.equal(await p.getByRole('button', { name: 'Theo dõi dòng mới' }).count(), 1);
      await p.getByRole('button', { name: 'Theo dõi dòng mới' }).click();
      await p.waitForFunction(() => {
        const el = document.querySelector('.board-logs')!;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 3;
      });
      assert.equal(await p.getByRole('button', { name: 'Theo dõi dòng mới' }).count(), 0);
      const evidenceDir = path.resolve(root, '../../scratch/evidence');
      mkdirSync(evidenceDir, { recursive: true });
      for (const width of [360, 390, 1280]) {
        await p.setViewportSize({ width, height: 844 });
        await p.waitForFunction(() => {
          const el = document.querySelector('.board-logs')!;
          return el.scrollHeight - el.scrollTop - el.clientHeight < 3;
        });
        const metrics = await p.evaluate(() => {
          const log = document.querySelector('.board-log-panel')!.getBoundingClientRect();
          const main = document.querySelector('.board-main')!.getBoundingClientRect();
          return { scroll: document.documentElement.scrollWidth, width: window.innerWidth,
            position: getComputedStyle(document.querySelector('.board-log-panel')!).position,
            logLeft: log.left, logRight: log.right, mainLeft: main.left, mainRight: main.right, mainTop: main.top, logTop: log.top };
        });
        assert.ok(metrics.scroll <= metrics.width, `UI-03 viewport ${width}px overflows: ${JSON.stringify(metrics)}`);
        assert.equal(await p.getByRole('button', { name: 'Theo dõi dòng mới' }).count(), 0,
          `viewport ${width}px must not disable automatic following`);
        assert.equal(await nearBottom(), true, `viewport ${width}px must keep latest log visible`);
        assert.equal(metrics.position, 'absolute', `UI-03 history must be a floating drawer at ${width}px`);
        assert.ok(metrics.logLeft >= metrics.mainLeft - 1 && metrics.logRight <= metrics.mainRight + 1,
          `UI-03 history must remain inside the board at ${width}px: ${JSON.stringify(metrics)}`);
        assert.ok(metrics.logTop >= metrics.mainTop && metrics.logTop <= metrics.mainTop + 80,
          `UI-03 history must open below the corner tools at ${width}px: ${JSON.stringify(metrics)}`);
        await p.screenshot({ path: path.join(evidenceDir, `ui-03-${width}px-target-overlay-lua-fixture-2026-10-14.png`), fullPage: true });
      }
      await p.setViewportSize({ width: 390, height: 844 });
      await logList.focus();
      await p.keyboard.press('Home');
      await p.getByRole('button', { name: 'Theo dõi dòng mới' }).waitFor();
      await p.waitForFunction(() => document.querySelector('.board-logs')!.scrollTop < 1);
      assert.equal(await logList.evaluate((el) => el.scrollTop), 0, 'Home shows oldest log entries');
      await p.setViewportSize({ width: 320, height: 844 });
      await addLogs(49, 52);
      assert.equal(await logList.evaluate((el) => el.scrollTop), 0, 'resize and new logs preserve history position');
      assert.equal(await p.getByRole('button', { name: 'Theo dõi dòng mới' }).count(), 1);
      await p.keyboard.press('End');
      await p.waitForFunction(() => {
        const el = document.querySelector('.board-logs')!;
        return el.scrollHeight - el.scrollTop - el.clientHeight < 3;
      });
      assert.equal(await p.getByRole('button', { name: 'Theo dõi dòng mới' }).count(), 0,
        'End resumes automatic following');
      await addLogs(52, 54);
      assert.equal(await nearBottom(), true, 'follow remains active after keyboard navigation');
      assert.match(await logRegion.innerText(), /lá Sát nhắm vào Bot fixture/,
        'public card and target details remain available in the log drawer');
      await p.setViewportSize({ width: 390, height: 844 });
      await p.getByRole('button', { name: 'Thu gọn' }).click();
      assert.equal(await logList.count(), 0);
      await p.getByRole('button', { name: 'Lịch sử', exact: true }).click();
      await logList.waitFor();
      assert.equal(await nearBottom(), true, 'reopening logs resumes at latest when following');
      assert.deepEqual((await snapshot(p)).luaErrors, []);
      assert.equal((await snapshot(p)).replies.length, 0, 'UI-03 rendering must never reply to gameplay requests');
      await p.getByRole('button', { name: 'Ẩn lịch sử', exact: true }).click();
    }],
    ['UI-03 photo panels keep target actions clear of the table centre and recent-action surfaces', async (p) => {
      const intersects = (a: { left: number; right: number; top: number; bottom: number },
        b: { left: number; right: number; top: number; bottom: number }) =>
        a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      if (await p.getByRole('button', { name: 'Ẩn lịch sử', exact: true }).count()) {
        await p.getByRole('button', { name: 'Ẩn lịch sử', exact: true }).click();
      }
      await p.setViewportSize({ width: 1280, height: 900 });
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      await p.evaluate(() => {
        for (let id = 18; id <= 24; id++) {
          window.__tqsRealLuaE2e.boardNotify('AddPlayer', `{${id}, 'Bot ${id}', 'avatar', true, 0}`);
        }
        window.__tqsRealLuaE2e.boardNotify('ArrangeSeats', '{17, -1, 18, 19, 20, 21, 22, 23, 24}');
      });
      await p.evaluate(() => {
        window.__tqsRealLuaE2e.boardNotify('GameLog', "{type='Hành động gần nhất: Bot fixture bị nhắm mục tiêu'}");
        window.__tqsRealLuaE2e.boardNotify('GameLog', "{type='Bảng diễn biến mới nhất vẫn còn hiển thị'}");
      });
      await p.locator('.sg-gameplay-controls button[data-card-id]:enabled').first().click();
      const target = p.locator('.board-player:not(.board-self) .gameplay-target:enabled').first();
      await target.waitFor({ state: 'attached' });
      await target.scrollIntoViewIfNeeded();
      const desktop = await p.evaluate(() => {
        const target = document.querySelector<HTMLButtonElement>('.board-player:not(.board-self) .gameplay-target:enabled');
        const center = document.querySelector<HTMLElement>('.board-center');
        const local = document.querySelector<HTMLElement>('.board-local-seat');
        const controls = document.querySelector<HTMLElement>('.sg-gameplay-controls');
        if (!target || !center || !local || !controls) throw new Error('board interaction surfaces missing');
        const targetBox = target.getBoundingClientRect();
        const portrait = target.closest<HTMLElement>('.sg-portrait-frame');
        const centerBox = center.getBoundingClientRect();
        const localBox = local.getBoundingClientRect();
        const controlsBox = controls.getBoundingClientRect();
        if (!portrait) throw new Error('target portrait frame missing');
        const portraitBox = portrait.getBoundingClientRect();
        const targetRect = { left: targetBox.left, right: targetBox.right, top: targetBox.top, bottom: targetBox.bottom,
          width: targetBox.width, height: targetBox.height };
        const portraitRect = { left: portraitBox.left, right: portraitBox.right, top: portraitBox.top, bottom: portraitBox.bottom,
          width: portraitBox.width, height: portraitBox.height };
        const point = document.elementFromPoint(targetRect.left + targetRect.width / 2,
          targetRect.top + targetRect.height / 2);
        const panels = [...document.querySelectorAll<HTMLElement>('.board-opponents .sg-photo-panel')].map((panel) => {
          const box = panel.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom,
            width: box.width, height: box.height };
        });
        return { target: targetRect,
          center: { left: centerBox.left, right: centerBox.right, top: centerBox.top, bottom: centerBox.bottom,
            width: centerBox.width, height: centerBox.height },
          local: { left: localBox.left, right: localBox.right, top: localBox.top, bottom: localBox.bottom,
            width: localBox.width, height: localBox.height },
          controls: { left: controlsBox.left, right: controlsBox.right, top: controlsBox.top, bottom: controlsBox.bottom,
            width: controlsBox.width, height: controlsBox.height }, panels,
          targetClass: target.className,
          targetId: target.getAttribute('data-target-id'),
          targetInsidePortrait: targetRect.left >= portraitRect.left && targetRect.right <= portraitRect.right &&
            targetRect.top >= portraitRect.top && targetRect.bottom <= portraitRect.bottom,
          centerPointerEvents: getComputedStyle(center).pointerEvents,
          hitTarget: point?.closest('.gameplay-target') === target,
          viewport: { width: window.innerWidth, height: window.innerHeight } };
      });
      assert.equal(desktop.centerPointerEvents, 'none');
      assert.equal(desktop.hitTarget, true, `desktop target is not the hit-test surface: ${JSON.stringify(desktop)}`);
      assert.match(desktop.targetClass, /sg-portrait-target-overlay/);
      assert.equal(desktop.targetInsidePortrait, true, `desktop target must cover only the portrait: ${JSON.stringify(desktop)}`);
      assert.ok(desktop.targetId, 'desktop target must expose the public player id');
      assert.equal(intersects(desktop.target, desktop.center), false,
        `desktop centre content overlaps target: ${JSON.stringify(desktop)}`);
      assert.equal(intersects(desktop.target, desktop.local), false,
        `desktop local dashboard overlaps opponent target: ${JSON.stringify(desktop)}`);
      assert.equal(intersects(desktop.local, desktop.controls), false,
        `desktop action panel overlaps local photo: ${JSON.stringify(desktop)}`);
      for (let first = 0; first < desktop.panels.length; first++) {
        for (let second = first + 1; second < desktop.panels.length; second++) {
          assert.equal(intersects(desktop.panels[first], desktop.panels[second]), false,
            `desktop seat panels overlap at 8-player layout: ${JSON.stringify(desktop.panels)}`);
        }
      }
      await target.click();
      assert.equal(await target.getAttribute('aria-pressed'), 'true');

      await p.setViewportSize({ width: 390, height: 844 });
      await p.evaluate(() => window.__tqsRealLuaE2e.beginPlay());
      await p.locator('.sg-gameplay-controls button[data-card-id]:enabled').first().click();
      const mobileTarget = p.locator('.board-player:not(.board-self) .gameplay-target:enabled').first();
      await mobileTarget.waitFor({ state: 'attached' });
      await mobileTarget.scrollIntoViewIfNeeded();
      const mobile = await p.evaluate(() => {
        const target = document.querySelector<HTMLElement>('.board-player:not(.board-self) .gameplay-target:enabled');
        const center = document.querySelector<HTMLElement>('.board-center');
        const controls = document.querySelector<HTMLElement>('.sg-gameplay-controls');
        const portrait = target?.closest<HTMLElement>('.sg-portrait-frame');
        if (!target || !portrait || !center || !controls) throw new Error('mobile interaction surfaces missing');
        const targetBox = target.getBoundingClientRect();
        const portraitBox = portrait.getBoundingClientRect();
        const centerBox = center.getBoundingClientRect();
        const controlsBox = controls.getBoundingClientRect();
        const targetRect = { left: targetBox.left, right: targetBox.right, top: targetBox.top, bottom: targetBox.bottom,
          width: targetBox.width, height: targetBox.height };
        const portraitRect = { left: portraitBox.left, right: portraitBox.right, top: portraitBox.top, bottom: portraitBox.bottom,
          width: portraitBox.width, height: portraitBox.height };
        const point = document.elementFromPoint(targetRect.left + targetRect.width / 2,
          targetRect.top + targetRect.height / 2);
        return { target: targetRect,
          center: { left: centerBox.left, right: centerBox.right, top: centerBox.top, bottom: centerBox.bottom,
            width: centerBox.width, height: centerBox.height },
          controls: { left: controlsBox.left, right: controlsBox.right, top: controlsBox.top, bottom: controlsBox.bottom,
            width: controlsBox.width, height: controlsBox.height },
          targetClass: target.className,
          targetId: target.getAttribute('data-target-id'),
          targetInsidePortrait: targetRect.left >= portraitRect.left && targetRect.right <= portraitRect.right &&
            targetRect.top >= portraitRect.top && targetRect.bottom <= portraitRect.bottom,
          centerPointerEvents: getComputedStyle(center).pointerEvents,
          controlsPosition: getComputedStyle(controls).position,
          hitTarget: point?.closest('.gameplay-target') === target,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          documentWidth: document.documentElement.scrollWidth };
      });
      assert.equal(mobile.centerPointerEvents, 'none');
      assert.equal(mobile.controlsPosition, 'relative', 'mobile actions must not cover a lower seat');
      assert.equal(mobile.hitTarget, true, `mobile target is not the hit-test surface: ${JSON.stringify(mobile)}`);
      assert.match(mobile.targetClass, /sg-portrait-target-overlay/);
      assert.equal(mobile.targetInsidePortrait, true, `mobile target must cover only the portrait: ${JSON.stringify(mobile)}`);
      assert.ok(mobile.targetId, 'mobile target must expose the public player id');
      assert.equal(intersects(mobile.target, mobile.center), false,
        `mobile centre content overlaps target: ${JSON.stringify(mobile)}`);
      assert.equal(intersects(mobile.target, mobile.controls), false,
        `mobile action panel overlaps opponent target: ${JSON.stringify(mobile)}`);
      assert.ok(mobile.documentWidth <= mobile.viewport.width,
        `mobile layout overflows horizontally: ${JSON.stringify(mobile)}`);
      await p.evaluate(() => window.__tqsRealLuaE2e.finishGame());
    }],
  );
  tests.push(
    ['AG shows native faces and sends exactly one selected integer, cancellation is empty bytes', async (p) => {
      const data = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('ag'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      await panel.locator('.gameplay-choice').first().click();
      await reply(p);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), data.cardIds[0]);
      assert.match(await p.evaluate((id) => window.__tqsRealLuaE2e.attemptNative(id), data.id) ?? '', /thay đổi/);
      assert.equal((await snapshot(p)).replies.length, 1);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('ag'));
      await panel.getByRole('button', { name: 'Bỏ qua' }).click();
      await reply(p); assert.equal((await snapshot(p)).replies[0].hex, '40');
    }],
    ['ArrangeCards enforces native row limits, ordered moves and Lua nested CBOR arrays', async (p) => {
      const data = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('arrange'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', { name: 'Xác nhận' }).isDisabled(), true);
      await panel.locator('.gameplay-choice').first().click();
      await panel.getByRole('button', { name: 'Đặt cuối nhóm 2' }).click();
      await panel.getByRole('button', { name: 'Xác nhận' }).click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
        [[data.cardIds[1], data.cardIds[2]], [data.cardIds[0]]]);
      assert.deepEqual((await snapshot(p)).luaErrors, []);
    }],
    ...(['hs__guanxing', 'ld__guanxing'] as const).flatMap(skill =>
      (['top', 'bottom', 'mixed'] as const).map((mode): [string, (page: Page) => Promise<void>] =>
        [`Quan Tinh ${skill} ${mode} projected arrange and redraw`, async (p) => {
          const count = mode === 'top' ? 2 : mode === 'bottom' ? 5 : 4;
          const data = await p.evaluate(({ skill, count }) => window.__tqsRealLuaE2e.beginGuanxing(skill, count), {skill, count});
          const panel = p.getByRole('region', {name: 'Lựa chọn bài và sắp xếp'});
          const groups = panel.getByRole('group');
          await panel.locator('.gameplay-choice').first().waitFor();
          assert.equal(await panel.locator('.gameplay-choice').count(), count);
          const before = await p.evaluate(() => window.__tqsRealLuaE2e.guanxingState());
          assert.equal(before.draw, 0);
          assert.equal(before.processing, count);
          const top = data.cards.slice();
          const bottom: number[] = [];
          // Reorder the first row, then move cards to the second row.
          await groups.nth(0).locator('.gameplay-choice').first().click();
          await panel.getByRole('button', {name: 'Đặt cuối nhóm 1'}).click();
          top.push(top.shift()!);
          const moveCount = mode === 'top' ? 0 : mode === 'bottom' ? count : 2;
          for (let i = 0; i < moveCount; i++) {
            await groups.nth(0).locator('.gameplay-choice').first().click();
            await panel.getByRole('button', {name: 'Đặt cuối nhóm 2'}).click();
            bottom.push(top.shift()!);
          }
          await panel.getByRole('button', {name: 'Xác nhận'}).click();
          const arranged = await reply(p);
          assert.equal(arranged.replies.at(-1)?.requestId, data.id);
          const tokenFor = (card: number) => data.tokens[data.cards.indexOf(card)];
          assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
            [top.map(tokenFor), bottom.map(tokenFor)]);
          const result = await p.evaluate(({skill,top,bottom}) => window.__tqsRealLuaE2e.finishGuanxing(skill,top,bottom), {skill,top,bottom});
          assert.equal(result.returned.draw, count);
          assert.equal(result.returned.processing, 0);
          assert.equal(result.returned.anonymous, true);
          assert.equal(result.redrawn.draw, 0);
          assert.equal(result.redrawn.processing, 0);
          assert.deepEqual(result.redrawn.hand, [...top, ...bottom]);
          const snap = await snapshot(p);
          assert.equal(snap.requestId, result.id);
          assert.equal(snap.status, 'online');
          assert.equal(snap.error, null);
          assert.deepEqual(snap.luaErrors, []);
        }])),
    ['Private request faces reach the Tuần Tuần dialog', async (p) => {
      const faces = await p.evaluate(() => window.__tqsRealLuaE2e.beginPrivateArrange());
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      await panel.locator('.gameplay-choice').first().waitFor();
      assert.deepEqual(faces?.map(({name, suit, number}) => [name, suit, number]),
        [['slash', 1, 7], ['jink', 2, 8], ['peach', 3, 9], ['duel', 4, 10]]);
      assert.equal(await panel.locator('.gameplay-choice').count(), 4);
      assert.equal(await panel.getByRole('button', { name: 'Xác nhận' }).isDisabled(), true);
      for (const count of [1, 2]) {
        await panel.locator('.gameplay-choice').first().click();
        await panel.getByRole('button', { name: 'Đặt cuối nhóm 2' }).click();
        assert.equal(await panel.getByRole('button', { name: 'Xác nhận' }).isEnabled(), count === 2);
      }
      await panel.getByRole('button', { name: 'Xác nhận' }).click();
      await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()),
        [[1000000002, 1000000003], [1000000000, 1000000001]]);
    }],
    ['KnownBoth custom dialog reveals only the addressed generals and replies with native cards/choice', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('generals'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      await panel.getByText('Trâu Thị', { exact: true }).waitFor();
      await panel.getByText('Sĩ Nhiếp', { exact: true }).waitFor();
      await panel.getByRole('button', { name: 'Xác nhận' }).click(); await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), { cards: [], choice: 'OK' });
    }],
    ['Native dialog stale tokens, replacement, expiry and disconnect never emit replies', async (p) => {
      const old = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('ag'));
      const active = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('ag'));
      assert.match(await p.evaluate(({id,token}) => window.__tqsRealLuaE2e.attemptNative(id,token),
        {id:active.id,token:old.tokens![0]}) ?? '', /không hợp lệ/);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('arrange', true));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', { name: 'Xác nhận' }).isDisabled(), true);
      assert.equal((await snapshot(p)).replies.length, 0);
      const exp = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('ag', true));
      assert.match(await p.evaluate(({id,token}) => window.__tqsRealLuaE2e.attemptNative(id,token),
        {id:exp.id,token:exp.tokens![0]}) ?? '', /hết thời gian/);
      assert.equal((await snapshot(p)).replies.length, 0);
    }],
  );
  tests.push(
    ['Native Reconnect rebuilds the room in Lua, restores online status and discards the old request', async (p) => {
      const result = await p.evaluate(() => window.__tqsRealLuaE2e.reconnectSummary());
      assert.equal(result.status, 'online'); assert.equal(result.phase, 'playing');
      assert.deepEqual(result.seats, [17,-1]); assert.equal(result.request, null);
      assert.equal(result.ownId, 17);
      assert.equal(result.players[17].selfGeneral, 'ld__bianfuren');
      assert.equal(result.players[17].selfDeputyGeneral, 'm_heg__dianwei');
      assert.equal(result.players[-1].selfGeneral, null);
      assert.equal(result.players[-1].general, null);
      assert.equal(result.players[17].handcardNum, 1);
      assert.deepEqual(result.players[-1].marks['@hs__luanji-turn'], ['log_club']);
      assert.equal(result.players[-1].marks['@[private]&m_heg__jiancai'], 1);
      assert.equal(result.players[-1].specialPiles[0]?.name, 'ld__dengai_field');
      assert.equal(result.players[-1].specialPiles[0]?.cards.length, 1);
      assert.equal(result.players[-1].specialPiles[0]?.count, 1);
      assert.equal('id' in result.players[-1].specialPiles[0].cards[0], false);
      assert.deepEqual(result.fakeSkills, [{ name: 'hs__yiji', prelighted: true, enabled: true }]);
      assert.deepEqual(result.regularSkills, [{ name: 'hs__zhiheng' }]);
      assert.ok(result.reconnectUiPayloadBytes <= 64,
        `Reconnect UI projection must stay bounded, got ${result.reconnectUiPayloadBytes} bytes`);
      assert.deepEqual(result.errors, []);
    }],
    ['AskForOptions uses the native seven-field payload and sends one unchanged option', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('options'));
      const panel = p.getByRole('region', { name: 'Lựa chọn trong trận' });
      // The seventh native field is FreeKill's `single` flag. AskForOptions
      // therefore confirms by clicking the offered option itself; it is not
      // the eight-field AskForChoices contract with a separate OK button.
      await panel.getByRole('button', { name: /^(OK|Xác nhận)$/ }).click();
      await reply(p); assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['OK']);
    }],
  );
  tests.push(
    ['ChooseCardNames returns only offered names and native single-choice auto-confirm', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('cardNames'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', {name:'Thiểm',exact:true}).count(),0);
      await panel.getByRole('button', {name:'Sát',exact:true}).click();
      await reply(p);assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['slash']);
    }],
    ['ChooseGeneralsAndChoice obeys disabled generals and returns native cards/choice or cancel', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('generalOptions'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', {name:'Xác nhận',exact:true}).isEnabled(),false);
      assert.equal(await panel.getByRole('button', {name:'Sĩ Nhiếp',exact:true}).isEnabled(),false);
      await panel.getByRole('button', {name:'Trâu Thị',exact:true}).click();
      await panel.getByRole('button', {name:'Xác nhận',exact:true}).click();
      await reply(p);assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {cards:['hs__zoushi'],choice:'OK'});
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('generalOptions'));
      await panel.getByRole('button', {name:'Hủy',exact:true}).click();
      await reply(p);assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {cards:[],choice:'Cancel'});
    }],
    ['ChooseSkill custom component uses native min/max, selectable skills and empty-byte cancellation', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('skills'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', {name:'Xác nhận',exact:true}).isEnabled(),false);
      await panel.getByRole('button', {name:'Họa Thủy',exact:true}).click();
      assert.equal(await panel.getByRole('button', {name:'Khuynh Thành',exact:true}).isEnabled(),false);
      await panel.getByRole('button', {name:'Xác nhận',exact:true}).click();
      await reply(p);assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['huoshui']);
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('skills'));
      await panel.getByRole('button', {name:'Bỏ qua',exact:true}).click();
      await reply(p);assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), '');
    }],
    ['AskForGeneral validates native selection and sends only the chosen wire name', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('generalChoice'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      assert.equal(await panel.getByRole('button', { name: 'Xác nhận', exact: true }).isDisabled(), true);
      await panel.getByRole('button', { name: 'Trâu Thị', exact: true }).click();
      await panel.getByRole('button', { name: 'Xác nhận', exact: true }).click(); await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['hs__zoushi']);
    }],
    ['MoveCardInBoard sends the native cardId/pos pair without exposing raw IDs to the panel', async (p) => {
      const data = await p.evaluate(() => window.__tqsRealLuaE2e.beginNative('boardMove'));
      const panel = p.getByRole('region', { name: 'Lựa chọn bài và sắp xếp' });
      await panel.locator('.gameplay-choice').nth(1).click(); await reply(p);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {cardId:data.cardIds[1],pos:1});
    }],
  );
  tests.push(
    ['QA Scenario Mode resolves deterministic draws and reaches every required native caller', async (p) => {
      const startScenario = async (scenario: QaScenarioId) => {
        const result = await p.evaluate((id) => window.__tqsRealLuaE2e.beginQaScenario(id), scenario);
        assert.equal(result.expectedCommand, QA_SCENARIOS[scenario].expectedCommand);
        assert.equal((await snapshot(p)).requestId, result.requestId);
        return result;
      };

      const draw = await startScenario('draw-sequence');
      assert.deepEqual(draw.drawPile.slice(0, 3), [
        draw.slotCards.slash, draw.slotCards.peach, draw.slotCards.nullification,
      ]);
      assert.equal(await p.locator(`button[data-card-id="${draw.slotCards.slash}"]`).count(), 1);

      const chosen = await startScenario('card-chosen');
      const chosenPanel = p.getByRole('region', { name: 'Chọn bài đối thủ' });
      await chosenPanel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, chosen.requestId);
      assert.equal(typeof await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), 'number');

      const poxi = await startScenario('poxi');
      const poxiPanel = p.getByRole('region', { name: 'Chọn bài đối thủ' });
      await poxiPanel.getByRole('button', { name: 'Bài úp', exact: true }).click();
      await poxiPanel.getByRole('group').nth(1).getByRole('button').click();
      await poxiPanel.getByRole('button', { name: 'Xác nhận chọn bài', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, poxi.requestId);
      const poxiReply = await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply());
      assert.ok(Array.isArray(poxiReply));
      assert.equal(poxiReply.length, 2);

      const cardsAndChoice = await startScenario('cards-and-choice');
      const cardsPanel = p.getByRole('region', { name: 'Xem bài và chọn phương án' });
      await cardsPanel.getByRole('group').getByRole('button').nth(0).click();
      await cardsPanel.getByRole('button', { name: 'Dùng Sát', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, cardsAndChoice.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        cards: [cardsAndChoice.slotCards.slash], choice: 'use',
      });

      const normalRescue = await startScenario('rescue-normal');
      await p.locator(`button[data-card-id="${normalRescue.slotCards.peach}"]`).click();
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, normalRescue.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: normalRescue.slotCards.peach, targets: [],
      });

      const battleRescue = await startScenario('rescue-battle');
      await p.getByRole('button', { name: 'Quyết chiến', exact: true }).click();
      await p.locator(`button[data-card-id="${battleRescue.slotCards.peach}"]`).click();
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, battleRescue.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: { skill: 'new_battle_royal&', subcards: [battleRescue.slotCards.peach] }, targets: [],
      });

      const founding = await startScenario('founding');
      await p.getByText('Dã tâm gia lập quốc: chọn quốc hiệu của bạn.', { exact: true }).waitFor();
      await p.getByRole('button', { name: 'Tần', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, founding.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['heg_qin']);

      const damageExchange = await startScenario('fazheng-enyuan');
      const damageControls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      const damageCard = damageControls.locator('.gameplay-hand button.gameplay-choice:enabled').first();
      if (await damageCard.count()) await damageCard.click();
      await p.locator('.board-player:not(.board-self) .gameplay-target:enabled').click();
      await damageControls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      await reply(p);
      assert.equal((await snapshot(p)).replies[0].requestId, damageExchange.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: { skill: 'userealcard_skill', subcards: [damageExchange.slotCards['actor-slash-1']] }, targets: [-1],
      });

      const hiddenYiji = await startScenario('hidden-yiji');
      // This fixture deliberately adds only hs__yiji; the translated label is
      // package-dependent, so select the sole fake-skill button by role.
      const fakeYiji = p.locator('button.fake-skill-button').first();
      await fakeYiji.waitFor();
      await fakeYiji.click();
      await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgePrelight(true));
      await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
        skill.name === 'hs__yiji' && skill.prelighted));
      await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
      const hiddenReply = await reply(p);
      assert.equal(hiddenReply.replies[0].requestId, hiddenYiji.requestId);
      assert.equal(hiddenReply.replies[0].hex, '4131');
      await p.evaluate(() => window.__tqsRealLuaE2e.boardNotify('PropertyUpdate', "{17, 'hp', 3}"));
      assert.equal((await snapshot(p)).fakeSkills.find((skill) => skill.name === 'hs__yiji')?.prelighted, true);

      for (const scenarioId of ['hidden-rehide-yiji', 'hidden-rehide-yiji-deputy'] as const) {
        const hiddenRehide = await startScenario(scenarioId);
        const fakeRehide = p.locator('button.fake-skill-button').first();
        await fakeRehide.waitFor();
        await fakeRehide.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgePrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__yiji' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenRehide.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        await p.evaluate((deputy) => window.__tqsRealLuaE2e.rehideHiddenYiji(deputy), scenarioId.endsWith('-deputy'));
        await p.waitForFunction(() => {
          const state = window.__tqsRealLuaE2e.snapshot();
          return state.fakeSkills.some((skill) => skill.name === 'hs__yiji' && skill.prelighted) &&
            !state.regularSkills.some((skill) => skill.name === 'hs__yiji');
        });
        const afterRehide = await snapshot(p);
        assert.equal(afterRehide.fakeSkills.find((skill) => skill.name === 'hs__yiji')?.prelighted, true,
          `${scenarioId} must retain prelight after re-hide`);
        assert.equal(afterRehide.regularSkills.some((skill) => skill.name === 'hs__yiji'), false,
          `${scenarioId} must not retain a regular duplicate after re-hide`);
        const board = await p.evaluate(() => window.__tqsRealLuaE2e.boardState());
        assert.equal(board.player[17]?.general, null, `${scenarioId} main slot must be hidden again`);
        assert.equal(board.player[17]?.deputyGeneral, null, `${scenarioId} deputy slot must be hidden again`);
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-jianxiong', 'hidden-jianxiong-deputy'] as const) {
        const hiddenJianxiong = await startScenario(scenarioId);
        const fakeJianxiong = p.locator('button.fake-skill-button').first();
        await fakeJianxiong.waitFor();
        await fakeJianxiong.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeJianxiongPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__jianxiong' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const invokeReply = await reply(p);
        assert.equal(invokeReply.replies.at(-1)?.requestId, hiddenJianxiong.requestId);
        const choiceRequestId = await p.evaluate(() => window.__tqsRealLuaE2e.continueHiddenJianxiong());
        const jianxiongChoices = p.getByRole('region', { name: 'Lựa chọn trong trận' });
        await jianxiongChoices.waitFor();
        const obtain = jianxiongChoices.locator('button.gameplay-choice:enabled')
          .filter({ hasText: /hs__jianxiong-obtain|obtain|获得|lá Sát|gây sát thương/i }).first();
        assert.ok(await obtain.count(), `${scenarioId} must render the native obtain-damage-card choice`);
        // Native room:askToChoice() emits AskForChoices with single=true.
        // ChoicePanel therefore replies on option click and intentionally does
        // not render the multi-select confirmation button.
        await obtain.click();
        const choiceReply = await reply(p, 2);
        assert.equal(choiceReply.replies.at(-1)?.requestId, choiceRequestId);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), ['hs__jianxiong-obtain']);
        assert.deepEqual(choiceReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-fankui', 'hidden-fankui-deputy'] as const) {
        const hiddenFankui = await startScenario(scenarioId);
        const fakeFankui = p.locator('button.fake-skill-button').filter({ hasText: /Phản Quỹ|反馈|fankui/i }).first();
        await fakeFankui.waitFor();
        await fakeFankui.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeFankuiPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'fankui' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenFankui.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-luoshen', 'hidden-luoshen-deputy'] as const) {
        const hiddenLuoshen = await startScenario(scenarioId);
        const fakeLuoshen = p.locator('button.fake-skill-button').filter({ hasText: /洛神|Lạc Thần|luoshen/i }).first();
        await fakeLuoshen.waitFor();
        await fakeLuoshen.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeLuoshenPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__luoshen' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenLuoshen.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-tiandu', 'hidden-tiandu-deputy'] as const) {
        const hiddenTiandu = await startScenario(scenarioId);
        const fakeTiandu = p.locator('button.fake-skill-button').filter({ hasText: /Thiên Đố|天妒|tiandu/i }).first();
        await fakeTiandu.waitFor();
        await fakeTiandu.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeTianduPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'tiandu' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenTiandu.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-jizhi', 'hidden-jizhi-deputy'] as const) {
        const hiddenJizhi = await startScenario(scenarioId);
        const fakeJizhi = p.locator('button.fake-skill-button').filter({ hasText: /集智|Tập Trí|jizhi/i }).first();
        await fakeJizhi.waitFor();
        await fakeJizhi.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeJizhiPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__jizhi' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenJizhi.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-mingshi', 'hidden-mingshi-deputy'] as const) {
        const hiddenMingshi = await startScenario(scenarioId);
        const fakeMingshi = p.locator('button.fake-skill-button').filter({ hasText: /名士|Danh Sĩ|mingshi/i }).first();
        await fakeMingshi.waitFor();
        await fakeMingshi.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeMingshiPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'mingshi' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenMingshi.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-fuyin', 'hidden-fuyin-deputy'] as const) {
        const hiddenFuyin = await startScenario(scenarioId);
        const fakeFuyin = p.locator('button.fake-skill-button').filter({ hasText: /父荫|Phụ Âm|bóng mát của cha|fuyin/i }).first();
        await fakeFuyin.waitFor();
        await fakeFuyin.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeFuyinPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'fuyin' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenFuyin.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-gongqing', 'hidden-gongqing-deputy'] as const) {
        const hiddenGongqing = await startScenario(scenarioId);
        const fakeGongqing = p.locator('button.fake-skill-button')
          .filter({ hasText: /公清|Công Thanh|gongqing/i }).first();
        await fakeGongqing.waitFor();
        await fakeGongqing.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeGongqingPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'gongqing' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenGongqing.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-qianxun', 'hidden-qianxun-deputy'] as const) {
        const hiddenQianxun = await startScenario(scenarioId);
        const fakeQianxun = p.locator('button.fake-skill-button').filter({ hasText: /谦逊|Khiêm Tốn|qianxun/i }).first();
        await fakeQianxun.waitFor();
        await fakeQianxun.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeQianxunPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__qianxun' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenQianxun.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-qianxun-indulgence', 'hidden-qianxun-indulgence-deputy'] as const) {
        const hiddenQianxun = await startScenario(scenarioId);
        const fakeQianxun = p.locator('button.fake-skill-button').filter({ hasText: /谦逊|Khiêm Tốn|qianxun/i }).first();
        await fakeQianxun.waitFor();
        await fakeQianxun.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeQianxunPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__qianxun' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenQianxun.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-kongcheng', 'hidden-kongcheng-deputy'] as const) {
        const hiddenKongcheng = await startScenario(scenarioId);
        const fakeKongcheng = p.locator('button.fake-skill-button').filter({ hasText: /空城|Không Thành|kongcheng/i }).first();
        await fakeKongcheng.waitFor();
        await fakeKongcheng.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeKongchengPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__kongcheng' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenKongcheng.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of [
        'hidden-weimu', 'hidden-weimu-deputy',
        'hidden-weimu-indulgence', 'hidden-weimu-indulgence-deputy',
      ] as const) {
        const hiddenWeimu = await startScenario(scenarioId);
        const fakeWeimu = p.locator('button.fake-skill-button').filter({ hasText: /帷幕|tấm màn|Vi Mộ|weimu/i }).first();
        await fakeWeimu.waitFor();
        await fakeWeimu.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeWeimuPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__weimu' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenWeimu.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-tianxiang', 'hidden-tianxiang-deputy'] as const) {
        const hiddenTianxiang = await startScenario(scenarioId);
        const fakeTianxiang = p.locator('button.fake-skill-button')
          .filter({ hasText: /天香|Thiên Hương|tianxiang/i }).first();
        await fakeTianxiang.waitFor();
        await fakeTianxiang.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeTianxiangPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__tianxiang' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenTianxiang.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-yingzi', 'hidden-yingzi-deputy'] as const) {
        const hiddenYingzi = await startScenario(scenarioId);
        const fakeYingzi = p.locator('button.fake-skill-button')
          .filter({ hasText: /英姿|Anh Tư|yingzi/i }).first();
        await fakeYingzi.waitFor();
        await fakeYingzi.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeYingziPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'ex__yingzi' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenYingzi.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-duanchang', 'hidden-duanchang-deputy'] as const) {
        const hiddenDuanchang = await startScenario(scenarioId);
        const fakeDuanchang = p.locator('button.fake-skill-button')
          .filter({ hasText: /断肠|Đoạn Trường|duanchang/i }).first();
        await fakeDuanchang.waitFor();
        await fakeDuanchang.click();
        await p.evaluate(() => window.__tqsRealLuaE2e.acknowledgeDuanchangPrelight(true));
        await p.waitForFunction(() => window.__tqsRealLuaE2e.snapshot().fakeSkills.some((skill) =>
          skill.name === 'hs__duanchang' && skill.prelighted));
        await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
        const gateReply = await reply(p);
        assert.equal(gateReply.replies.at(-1)?.requestId, hiddenDuanchang.requestId);
        assert.equal(gateReply.replies.at(-1)?.hex, '4131');
        assert.deepEqual(gateReply.luaErrors, []);
      }

      const hiddenReveal = await startScenario('hidden-reveal');
      const reveal = p.locator('button.sg-skill-button').filter({ hasText: /Mở tướng|reveal_skill&/ }).first();
      await reveal.waitFor();
      // AskForUseActiveSkill already selects reveal_skill& on the native
      // request.  Its SkillButton remains visible but disabled; the legal
      // action is the Lua-owned interaction choice below, not a second skill
      // switch inside the active-skill scene.
      assert.equal(await reveal.isDisabled(), true,
        'hidden compulsory active reveal must not allow a second SkillButton switch');
      const revealChoices = p.getByRole('combobox', { name: 'Chọn phương án' });
      await revealChoices.waitFor();
      assert.deepEqual(await revealChoices.locator('option').evaluateAll((options) =>
        options.map((option) => (option as HTMLOptionElement).value)), ['revealMain:::hs__luxun']);
      await p.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const revealReply = await reply(p);
      assert.equal(revealReply.replies.at(-1)?.requestId, hiddenReveal.requestId);

      const hiddenActive = await startScenario('hidden-active');
      const activeControls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      const zhiheng = p.locator('.board-local-skill-rail button.sg-skill-button')
        .filter({ hasText: /Chế Hành|制衡|zhiheng/i }).first();
      await zhiheng.waitFor();
      assert.equal(await zhiheng.isEnabled(), true,
        'hidden active skill must be a Lua-enabled PlayCard SkillButton');
      await zhiheng.click();
      await p.locator(`button[data-card-id="${hiddenActive.slotCards['zhiheng-card']}"]:enabled`).click();
      await activeControls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const hiddenActiveReply = await reply(p);
      assert.equal(hiddenActiveReply.replies.at(-1)?.requestId, hiddenActive.requestId);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: { skill: 'hs__zhiheng', subcards: [hiddenActive.slotCards['zhiheng-card']] }, targets: [],
      });

      for (const scenarioId of ['hidden-fanjian', 'hidden-fanjian-deputy'] as const) {
        const hiddenFanjian = await startScenario(scenarioId);
        const fanjianControls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      const fanjian = p.locator('.board-local-skill-rail button.sg-skill-button')
          .filter({ hasText: /Phản Gián|反间|fanjian/i }).first();
        await fanjian.waitFor();
        assert.equal(await fanjian.isEnabled(), true,
          `${scenarioId} must expose hidden Phản Gián as a Lua-enabled PlayCard SkillButton`);
        await fanjian.click();
        await p.locator(`button[data-card-id="${hiddenFanjian.slotCards['fanjian-card']}"]:enabled`).click();
        await p.locator('.board-player:not(.board-self) .gameplay-target:enabled').first().click();
        await fanjianControls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
        const hiddenFanjianReply = await reply(p);
        assert.equal(hiddenFanjianReply.replies.at(-1)?.requestId, hiddenFanjian.requestId);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
          card: { skill: 'ex__fanjian', subcards: [hiddenFanjian.slotCards['fanjian-card']] }, targets: [-1],
        });
        assert.deepEqual(hiddenFanjianReply.luaErrors, []);
      }

      for (const scenarioId of ['hidden-view-as', 'hidden-view-as-main'] as const) {
        const hiddenViewAs = await startScenario(scenarioId);
        const viewAsControls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      const longdan = p.locator('.board-local-skill-rail button.sg-skill-button')
          .filter({ hasText: /Long Đảm|龙胆|longdan/i }).first();
        await longdan.waitFor();
        assert.equal(await longdan.isEnabled(), true,
          `${scenarioId} must expose hidden Long Đảm as a Lua-enabled PlayCard SkillButton`);
        await longdan.click();
        await p.locator(`button[data-card-id="${hiddenViewAs.slotCards['longdan-card']}"]:enabled`).click();
        const target = p.locator('.board-player:not(.board-self) .gameplay-target:enabled').first();
        await target.click();
        await viewAsControls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
        const hiddenViewAsReply = await reply(p);
        assert.equal(hiddenViewAsReply.replies.at(-1)?.requestId, hiddenViewAs.requestId);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
          card: { skill: 'hs__longdan', subcards: [hiddenViewAs.slotCards['longdan-card']] }, targets: [-1],
        });
        assert.deepEqual(hiddenViewAsReply.luaErrors, []);
      }
    }],
  );
  tests.push(
    ['QA Scenario Mode Longdan converts Slash to Jink and Jink to Slash through actual Lua', async (p) => {
      for (const direction of ['defend', 'attack'] as const) {
        const { id, cardId } = await p.evaluate((value) => window.__tqsRealLuaE2e.beginLongdan(value), direction);
        const controls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
        await p.locator('.board-local-skill-rail').getByRole('button', { name: 'Long Đảm', exact: true }).click();
        await controls.locator(`button[data-card-id="${cardId}"]:enabled`).click();
        if (direction === 'attack') await p.locator('.board-player:not(.board-self) .gameplay-target:enabled').click();
        await controls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
        const s = await reply(p);
        assert.equal(s.replies.length, 1);
        assert.equal(s.replies[0].requestId, id);
        assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
          card: { skill: 'hs__longdan', subcards: [cardId] }, targets: direction === 'attack' ? [-1] : [],
        });
        assert.deepEqual(s.luaErrors, []);
      }
    }],
    ['QA Scenario Mode Yiji and Fankui each allow Invoke and Skip', async (p) => {
      for (const skill of ['hs__yiji', 'fankui'] as const) {
        for (const invoke of [true, false]) {
          const { id } = await p.evaluate((value) => window.__tqsRealLuaE2e.beginFankui(value), skill);
          assert.equal((await snapshot(p)).skill?.skill, skill);
          assert.equal(await p.getByRole('button', { name: 'Kích hoạt', exact: true }).isEnabled(), true);
          assert.equal(await p.getByRole('button', { name: 'Bỏ qua', exact: true }).isEnabled(), true);
          await p.getByRole('button', { name: invoke ? 'Kích hoạt' : 'Bỏ qua', exact: true }).click();
          const s = await reply(p);
          assert.equal(s.replies.length, 1);
          assert.equal(s.replies[0].requestId, id);
          assert.equal(s.replies[0].hex, invoke ? '4131' : '485f5f63616e63656c');
          assert.deepEqual(s.luaErrors, []);
        }
      }
    }],
    ['QA Scenario Mode invoked Yiji gives both expanded cards to self; Fankui chooses one source card', async (p) => {
      await p.evaluate(() => window.__tqsRealLuaE2e.beginFankui('hs__yiji'));
      await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
      await reply(p);
      const yiji = await p.evaluate(() => window.__tqsRealLuaE2e.continueYiji());
      const controls = p.getByRole('region', { name: 'Điều khiển lượt chơi' });
      for (const cardId of yiji.cards) await controls.locator(`button[data-card-id="${cardId}"]:enabled`).click();
      await p.locator('.board-self .gameplay-target:enabled').click();
      await controls.getByRole('button', { name: 'Xác nhận', exact: true }).click();
      const distributed = await reply(p, 2);
      assert.equal(distributed.replies[1].requestId, yiji.id);
      assert.deepEqual(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), {
        card: { skill: 'ex__choose_skill', subcards: yiji.cards }, targets: [17],
      });
      assert.deepEqual(distributed.luaErrors, []);

      const fankui = await p.evaluate(() => window.__tqsRealLuaE2e.beginFankui('fankui'));
      await p.getByRole('button', { name: 'Kích hoạt', exact: true }).click();
      await reply(p);
      const id = await p.evaluate(() => window.__tqsRealLuaE2e.continueFankui());
      await p.getByRole('region', { name: 'Chọn bài đối thủ' }).getByRole('button', { name: 'Bài úp', exact: true }).click();
      const chosen = await reply(p, 2);
      assert.equal(chosen.replies[1].requestId, id);
      assert.equal(await p.evaluate(() => window.__tqsRealLuaE2e.decodedReply()), fankui.cardId);
      assert.deepEqual(chosen.luaErrors, []);
    }],
  );
  const testsToRun = process.argv.includes('--player-piles')
    ? tests.filter(([name]) => name.startsWith('Native player piles') || name.startsWith('Native Reconnect rebuilds'))
    : process.argv.includes('--recent-actions')
    ? tests.filter(([name]) => name === RECENT_ACTIONS_SCENARIO)
    : process.argv.includes('--liaoye')
    ? tests.filter(([name]) => name.startsWith('Liêu Dã '))
    : process.argv.includes('--jilix')
    ? tests.filter(([name]) => name.startsWith('Ký Ly '))
    : process.argv.includes('--guanxing')
    ? tests.filter(([name]) => name.startsWith('Quan Tinh '))
    : process.argv.includes('--turban-shell-cup')
    ? tests.filter(([name]) => name.startsWith('Anh Vũ Bôi'))
    : process.argv.includes('--transformation-skills')
    ? tests.filter(([name]) => name.startsWith('Transformation '))
    : process.argv.includes('--qa-scenarios')
    ? tests.filter(([name]) => name.startsWith('QA Scenario Mode'))
    : process.argv.includes('--battle-royal')
    ? tests.filter(([name]) => name.startsWith('Native battle royal') || name.startsWith('Blocked native rescue')
      || name.startsWith('New battle royal converts') || name.startsWith('Companion virtual Peach'))
    : process.argv.includes('--table-piles')
    ? tests.filter(([name]) => name.startsWith('Native Lua MoveCards keeps draw/discard'))
    : process.argv.includes('--private-card-faces')
    ? tests.filter(([name]) => name.startsWith('Private request faces'))
    : process.argv.includes('--waiting-m5')
    ? tests.filter(([name]) => name.startsWith('M5 ') || name.startsWith('UI-02 lobby and waiting-room buttons'))
    : process.argv.includes('--password-m6')
    ? tests.filter(([name]) => name.startsWith('M6 '))
    : process.argv.includes('--lobby-m4')
    ? tests.filter(([name]) => name.startsWith('M4 '))
    : process.argv.includes('--room-pools')
    ? tests.filter(([name]) => name.startsWith('UI-02'))
    : tests.filter(([name]) => !name.startsWith('Anh Vũ Bôi') && !name.startsWith('Quan Tinh ')
      && !name.startsWith('Liêu Dã '));
  let passed = 0;
  const failures: string[] = [];
  for (const [name, test] of testsToRun) {
    let scenarioPage = page;
    try {
      if (name === PLAYER_PILES_SCENARIO || name === RECENT_ACTIONS_SCENARIO) scenarioPage = await openFixture(cardWireBundle());
      if (name.startsWith('M5 ')) scenarioPage = await openFixture(zipped, true);
      await test(scenarioPage);
      console.log(`PASS ${name}`);
      passed++;
    } catch (err) {
      failures.push(name);
      console.error(`FAIL ${name}:`, err);
      console.error('Snapshot:', JSON.stringify(await snapshot(scenarioPage)).slice(0, 1300));
    } finally {
      if (scenarioPage !== page) await scenarioPage.close();
    }
  }
  console.log(`Real Lua Browser E2E${testsToRun.length === 1 ? ' QA Scenario Mode' : ''}: ${passed}/${testsToRun.length} PASS`);
  assert.equal(failures.length, 0, `Failed scenarios: ${failures.join(', ')}`);
  assert.deepEqual(errors, [], 'Browser runtime errors');
} finally {
  await browser?.close();
  await vite.close();
}
