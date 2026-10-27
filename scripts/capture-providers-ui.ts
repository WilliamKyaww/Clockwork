/**
 * Captures the first-run and add-provider screens for design review.
 * Expects a fresh server with no providers (the mock provider off), e.g.:
 *   CLOCKWORK_SECRET_STORE=memory CLOCKWORK_PORT=4546 pnpm start
 * Usage: node scripts/capture-providers-ui.ts [baseUrl] [outDir]
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { chromium, type Page } from '@playwright/test';

const baseUrl = process.argv[2] ?? 'http://127.0.0.1:4546';
const outDir = path.resolve(process.argv[3] ?? 'apps/web/.impeccable/review');
mkdirSync(outDir, { recursive: true });

async function shot(page: Page, name: string, fullPage = true): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(outDir, `${name}.png`), fullPage });
  console.log(`captured ${name}.png`);
}

const browser = await chromium.launch();
try {
  const errors: string[] = [];
  const watch = (page: Page) => {
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('pageerror', (error) => errors.push(error.message));
  };

  const desktop = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  watch(desktop);
  await desktop.goto(`${baseUrl}/chat`);
  await shot(desktop, 'm5-chat-setup', false);
  await desktop.goto(`${baseUrl}/overview`);
  await shot(desktop, 'm6-overview-first-run');
  await desktop.goto(`${baseUrl}/settings/providers?add=anthropic`);
  await shot(desktop, 'm5-provider-anthropic');
  await desktop.getByRole('button', { name: 'Connect' }).click();
  await shot(desktop, 'm5-provider-missing-key');

  const dark = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    colorScheme: 'dark',
  });
  watch(dark);
  await dark.goto(`${baseUrl}/settings/providers?add=openai`);
  await shot(dark, 'm5-provider-openai-dark');
  await dark.goto(`${baseUrl}/overview`);
  await shot(dark, 'm6-overview-first-run-dark');
  await dark.goto(`${baseUrl}/settings/data`);
  await dark.getByRole('button', { name: 'Make a backup' }).click();
  await dark.getByText('Saved as').waitFor();
  await dark.getByText('To restore one').scrollIntoViewIfNeeded();
  await shot(dark, 'm6-backups-dark', false);

  const mobile = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  watch(mobile);
  await mobile.goto(`${baseUrl}/settings/providers?add=anthropic`);
  await shot(mobile, 'm5-mobile-provider');
  await mobile.goto(`${baseUrl}/chat`);
  await shot(mobile, 'm5-mobile-chat-setup');
  await mobile.goto(`${baseUrl}/overview`);
  await shot(mobile, 'm6-mobile-overview-first-run');

  console.log(errors.length > 0 ? `Console errors:\n${errors.join('\n')}` : 'No console errors.');
} finally {
  await browser.close();
}
