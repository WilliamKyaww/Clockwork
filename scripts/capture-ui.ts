/**
 * Captures screenshots of the main Clockwork screens for design review.
 * Expects a running server with the mock provider enabled, e.g.:
 *   CLOCKWORK_ENABLE_MOCK_PROVIDER=1 CLOCKWORK_PORT=4546 pnpm start
 * Usage: node scripts/capture-ui.ts [baseUrl] [outDir]
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4546';
const outDir = path.resolve(process.argv[3] ?? 'apps/web/.impeccable/review');
mkdirSync(outDir, { recursive: true });

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
}

/**
 * The app scrolls inside its own regions (marked `data-scroll-region`), not
 * the document. For a full-page capture, let every region grow to its content
 * so the document holds the whole page.
 */
const EXPAND_CSS = `
  html, body, #root { height: auto !important; }
  #root > div { height: auto !important; min-height: 100vh !important; }
  #main > div { height: auto !important; min-height: 100% !important; }
  [data-scroll-region] { height: auto !important; max-height: none !important; overflow: visible !important; }
  /* Columns that normally fill the viewport stretch to the grown row instead. */
  div:has(> aside[data-scroll-region]) { height: auto !important; display: flex !important; align-self: stretch !important; }
  div:has(> aside[data-scroll-region]) > aside { height: auto !important; flex: 1 1 auto !important; min-width: 0 !important; }
  @media (min-width: 901px) {
    /* The rail is hidden below 901px; only stretch it where it is shown. */
    #root > div > div:has(> nav[aria-label='Main']) { height: auto !important; display: flex !important; align-self: stretch !important; min-width: 0 !important; }
    #root > div > div:has(> nav[aria-label='Main']) > nav { height: auto !important; flex: 1 1 auto !important; width: 100% !important; min-width: 0 !important; }
  }
`;

/** True when some scroll region holds more than it shows, so a full-page capture needs expansion. */
async function overflows(page: Page): Promise<boolean> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[data-scroll-region]')].some(
      (element) => element.scrollHeight > element.clientHeight + 1,
    ),
  );
}

async function shot(page: Page, name: string, fullPage = false): Promise<void> {
  await settle(page);
  const expansion =
    fullPage && (await overflows(page)) ? await page.addStyleTag({ content: EXPAND_CSS }) : null;
  if (expansion) {
    await page.waitForTimeout(150);
  }
  const file = path.join(outDir, `${name}.png`);
  await page.screenshot({ path: file, fullPage });
  if (expansion) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await expansion.evaluate((node) => (node as Element).remove());
    console.log(`captured ${name}.png (full page, ${height}px tall)`);
  } else {
    console.log(`captured ${name}.png`);
  }
}

/** Sends a message and waits until its reply has finished streaming. */
async function sendAndWait(page: Page, text: string): Promise<void> {
  const before = await page.locator('article').count();
  const input = page.getByLabel('Message', { exact: true });
  await input.fill(text);
  await input.press('Enter');
  await page.waitForFunction(
    (count) => document.querySelectorAll('article').length > count,
    before,
    { timeout: 15_000 },
  );
  await page.waitForFunction(
    () => document.querySelector('article[aria-busy="true"]') === null,
    undefined,
    {
      timeout: 15_000,
    },
  );
}

async function setTheme(page: Page, theme: 'light' | 'dark' | 'system'): Promise<void> {
  await page.evaluate(async (value) => {
    await fetch('/api/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ theme: value }),
    });
  }, theme);
}

const browser = await chromium.launch();
try {
  const desktop = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
  });
  await desktop.goto(`${baseUrl}/chat`);
  await shot(desktop, 'desktop-chat-empty');

  const input = desktop.getByLabel('Message', { exact: true });
  await input.fill(
    'How should an agent platform record tool calls so a crash never repeats a side effect?',
  );
  await input.press('Enter');
  await desktop.waitForURL(/\/chat\/conv_/);
  await desktop.getByText('No real model was called').waitFor({ timeout: 15_000 });
  await desktop.waitForFunction(() => document.querySelector('article[aria-busy="true"]') === null);
  for (const text of [
    'Summarise that as three short rules. [[usage:estimated]]',
    'Which of those rules matters most after a power cut?',
    'And how should the interface show an action whose outcome is unknown?',
  ]) {
    await sendAndWait(desktop, text);
  }
  await desktop.waitForTimeout(600);
  await shot(desktop, 'desktop');
  await shot(desktop, 'desktop-chat-full', true);

  await desktop.goto(`${baseUrl}/overview`);
  await shot(desktop, 'desktop-overview', true);
  await desktop.goto(`${baseUrl}/usage`);
  await shot(desktop, 'desktop-usage', true);
  await desktop.goto(`${baseUrl}/settings/providers`);
  await desktop
    .getByRole('button', { name: /^Models/ })
    .first()
    .click();
  await shot(desktop, 'desktop-settings-providers', true);
  await desktop.goto(`${baseUrl}/settings/appearance`);
  await shot(desktop, 'desktop-settings-appearance');

  await setTheme(desktop, 'dark');
  await desktop.goto(`${baseUrl}/chat`);
  await desktop
    .getByRole('link', { name: /How should an agent platform/ })
    .first()
    .click();
  await desktop.waitForTimeout(400);
  await shot(desktop, 'desktop-chat-dark');
  await desktop.goto(`${baseUrl}/overview`);
  await shot(desktop, 'desktop-overview-dark');
  await setTheme(desktop, 'system');

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
    isMobile: true,
    hasTouch: true,
  });
  await mobile.goto(`${baseUrl}/chat`);
  await mobile.getByRole('button', { name: 'Open navigation' }).click();
  await shot(mobile, 'mobile-drawer');
  await mobile
    .getByRole('link', { name: /How should an agent platform/ })
    .first()
    .click();
  await shot(mobile, 'mobile');
  await mobile.goto(`${baseUrl}/overview`);
  await shot(mobile, 'mobile-overview', true);
} finally {
  await browser.close();
}
