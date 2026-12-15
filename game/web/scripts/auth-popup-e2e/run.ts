/** A real browser verifies a blocked OAuth popup is attempted from the click
 * event and produces a visible retry path. No Google account is used. */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
const chrome = [process.env.TQS_CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
].find((candidate): candidate is string => !!candidate && existsSync(candidate));
if (!chrome) throw new Error('Chrome missing: set TQS_CHROME_PATH');

const vite = await createServer({ root, configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
  server: { host: '127.0.0.1', port: 0 } });
try {
  await vite.listen();
  const baseURL = vite.resolvedUrls?.local[0];
  if (!baseURL) throw new Error('Missing Vite URL');
  const browser = await chromium.launch({ executablePath: chrome, headless: true });
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 568 }, hasTouch: true });
    await page.addInitScript(() => {
      const state = window as Window & {
        __authPopupProbe?: { active: boolean; url: string };
      };
      window.open = (url) => {
        state.__authPopupProbe = {
          active: navigator.userActivation.isActive,
          url: String(url),
        };
        return null; // Simulate popup blocking without contacting a Google account.
      };
    });
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/auth-e2e.html');
    const guide = page.getByRole('button', { name: 'Binh Thư Tân Thủ' });
    await guide.tap();
    await page.getByRole('dialog', { name: 'Binh Thư Tân Thủ' }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.getByRole('dialog').count(), 0);
    assert.equal(await guide.evaluate((element) => document.activeElement === element), true);
    await page.getByRole('button', { name: 'Quân Sư Hỗ Trợ' }).tap();
    await page.getByRole('dialog', { name: 'Quân Sư Hỗ Trợ' }).getByRole('button', { name: 'Đóng' }).tap();
    const accessTrigger = page.getByRole('button', { name: 'Cần hỗ trợ lệnh bài truy cập?' });
    await accessTrigger.focus();
    await page.keyboard.press('Space');
    await page.getByRole('dialog', { name: 'Lệnh Bài Chiến Trường' })
      .getByRole('button', { name: 'Gặp Quân Sư Hỗ Trợ' }).tap();
    const switchedDialog = page.getByRole('dialog', { name: 'Quân Sư Hỗ Trợ' });
    await switchedDialog.waitFor();
    assert.equal(await switchedDialog.evaluate((dialog) => dialog.contains(document.activeElement)), true,
      'Switching dialogs must keep keyboard focus inside the active dialog');
    await switchedDialog.getByRole('button', { name: 'Đóng' }).tap();
    assert.equal(await accessTrigger.evaluate((element) => document.activeElement === element), true,
      'Closing a switched dialog must restore focus to the original trigger button');
    const audioEnabled = () => page.evaluate(async () => {
      const source = '/src/engine/webAudioSfx.ts';
      return (await import(source)).soundManager.isEnabled();
    });
    await page.getByRole('button', { name: 'Tắt hiệu ứng âm thanh' }).tap();
    assert.equal(await audioEnabled(), false);
    await page.getByRole('button', { name: 'Bật hiệu ứng âm thanh' }).tap();
    assert.equal(await audioEnabled(), true);
    await page.getByRole('button', { name: 'Đổi Võ Tướng' }).tap();
    await page.getByRole('img', { name: 'Tào Tháo' }).waitFor();
    const help = page.getByText('Chơi mượt hơn từ Màn hình chính', { exact: true });
    await help.tap();
    await page.getByText('Android (Chrome):', { exact: true }).waitFor();
    await help.tap();
    assert.equal(await page.getByText('Android (Chrome):', { exact: true }).isVisible(), false);
    console.log('PASS Login controls: guide, support, access, sound engine, hero and install help at 320×568');
    const button = page.getByRole('button', { name: 'Tiếp tục với Google' });
    await button.waitFor({ timeout: 15_000 });
    await assert.doesNotReject(() => button.waitFor({ state: 'visible' }));
    await page.waitForFunction(() => !(document.querySelector('.sg-btn-hero') as HTMLButtonElement)?.disabled);
    await page.evaluate(() => {
      document.scrollingElement?.scrollTo(0, 0);
      document.querySelector('.shell')?.scrollTo(0, 0);
      document.querySelector('.sg-login-canvas')?.scrollTo(0, 0);
    });
    const primary = await button.boundingBox();
    const footer = await page.locator('.tqs-status-footer').boundingBox();
    assert.ok(primary && footer && primary.y >= 0 && primary.y + primary.height <= footer.y,
      'The primary login button must fit above the fixed footer on a short phone');
    await button.tap();
    await page.waitForFunction(() => !!(window as any).__authPopupProbe, null, { timeout: 15_000 });
    const probe = await page.evaluate(() => (window as any).__authPopupProbe as {
      active: boolean; url: string;
    });
    assert.equal(probe.active, true, 'Google popup must retain user activation');
    assert.match(probe.url, /\/__\/auth\/handler/);
    await page.getByRole('alert').getByText('Không mở được cửa sổ đăng nhập Google.', { exact: false })
      .waitFor({ timeout: 15_000 });
    // Capture EntryStage persistent DOM nodes before transitioning login -> boot -> login
    // to prove shell, logo and HeroShowcase never remount and keep selected state.
    await page.evaluate(async () => {
      const w = window as Window & {
        __entryNodes?: { shell: Element | null; logo: Element | null; hero: Element | null };
      };
      w.__entryNodes = {
        shell: document.querySelector('.sg-pregame-shell'),
        logo: document.querySelector('.sg-brand-lockup'),
        hero: document.querySelector('.sg-hero-frame'),
      };
      const source = '/src/store/gameStore.ts';
      (await import(source)).useGameStore.getState().update({ phase: 'boot', bootStage: 'checksum', error: 'Lỗi kiểm thử tải dữ liệu' });
    });
    await page.locator('[data-boot-stage="error"]').waitFor();
    assert.equal(await page.locator('button.sg-tip-card').count(), 1, 'Boot tip card must use a semantic <button>');
    await page.getByRole('img', { name: 'Tào Tháo' }).waitFor();
    await page.getByRole('button', { name: 'Tắt hiệu ứng âm thanh' }).tap();
    assert.equal(await audioEnabled(), false);
    await page.getByRole('button', { name: 'Thử lại', exact: true }).tap();
    await page.getByRole('button', { name: 'Tiếp tục với Google' }).waitFor({ timeout: 15_000 });
    assert.equal(await page.locator('[data-boot-stage]').count(), 0, 'BootView must unmount on transition to login');
    await page.getByRole('img', { name: 'Tào Tháo' }).waitFor();
    const preserved = await page.evaluate(() => {
      const w = window as Window & {
        __entryNodes?: { shell: Element | null; logo: Element | null; hero: Element | null };
      };
      return {
        shellSame: !!w.__entryNodes?.shell && w.__entryNodes.shell === document.querySelector('.sg-pregame-shell'),
        logoSame: !!w.__entryNodes?.logo && w.__entryNodes.logo === document.querySelector('.sg-brand-lockup'),
        heroSame: !!w.__entryNodes?.hero && w.__entryNodes.hero === document.querySelector('.sg-hero-frame'),
      };
    });
    assert.deepEqual(preserved, { shellSame: true, logoSame: true, heroSame: true },
      'EntryStage shell, logo and HeroShowcase must stay mounted without remounting across Boot <-> Login');
    await page.getByRole('button', { name: 'Bật hiệu ứng âm thanh' }).tap();
    assert.equal(await audioEnabled(), true);
    console.log('PASS EntryStage continuity, BootView unmount, retry and effect-sound persistence across Boot <-> Login');
    assert.deepEqual(errors, []);
    console.log('PASS Google OAuth popup: synchronous user activation, blocked-popup guidance, no real account');

    // Until the Google OAuth callback is allowlisted, an installed iOS PWA
    // must offer a working Safari path without opening an unfinishable popup.
    const iosPage = await browser.newPage({
      baseURL, viewport: { width: 390, height: 844 }, hasTouch: true,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
    });
    await iosPage.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
    });
    await iosPage.goto('/auth-e2e.html');
    const iosLogin = iosPage.getByRole('button', { name: 'Tiếp tục với Google' });
    await iosLogin.waitFor();
    assert.equal(await iosLogin.isDisabled(), true);
    const safariLink = iosPage.getByRole('link', { name: 'mở trò chơi bằng Safari' });
    assert.equal(await safariLink.getAttribute('href'), 'https://tqsvn.pages.dev/');
    console.log('PASS iOS standalone PWA: blocked broken popup and displayed Safari recovery link');

    // Simulate a transient failure during the first setPersistence() call, then
    // verify "Thử lại khởi tạo" clears the rejected promise via createRetryableOnce,
    // re-runs real setPersistence(), and enables Google login.
    const retryPage = await browser.newPage({ baseURL, viewport: { width: 320, height: 568 }, hasTouch: true });
    const retryErrors: string[] = [];
    retryPage.on('pageerror', (error) => retryErrors.push(error.message));
    await retryPage.goto('/auth-e2e.html?fail-persistence-once=1');
    const retryInitBtn = retryPage.getByRole('button', { name: 'Thử lại khởi tạo', exact: true });
    await retryInitBtn.waitFor({ timeout: 15_000 });
    assert.equal(await retryInitBtn.isEnabled(), true);
    await retryPage.getByRole('alert').getByText('Không khởi tạo được phiên đăng nhập', { exact: false }).waitFor();
    await retryInitBtn.tap();
    const recoveredLoginBtn = retryPage.getByRole('button', { name: 'Tiếp tục với Google' });
    await recoveredLoginBtn.waitFor({ timeout: 15_000 });
    await retryPage.waitForFunction(() => !(document.querySelector('.sg-btn-hero') as HTMLButtonElement)?.disabled);
    assert.deepEqual(retryErrors, []);
    console.log('PASS Auth persistence retry: transient failure recovers cleanly via Thử lại khởi tạo');
  } finally {
    await browser.close();
  }
} finally {
  await vite.close();
}
