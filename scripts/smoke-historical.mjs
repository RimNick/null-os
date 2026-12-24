// Desktop (Electron) smoke test of a HISTORICAL match: Settings > Market data > select pack > play > results reveal.
// Usage: node scripts/smoke-historical.mjs <marketDataCacheDir> [outDir]
//   (run under a display, e.g. `xvfb-run -a node scripts/smoke-historical.mjs .market-data /tmp/hist-shots`)
// NULL_APP_PATH=<path to app.asar> tests a packaged build instead of the working tree.
// The cache dir must contain at least one prepared pack (npm run data -- prepare ...). It is copied, not modified.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const cacheDir = resolve(process.argv[2] ?? '.market-data');
const out = resolve(process.argv[3] ?? '/tmp/hist-shots');
mkdirSync(out, { recursive: true });
const userData = mkdtempSync(join(tmpdir(), 'null-ud-'));
cpSync(join(cacheDir, 'packs'), join(userData, 'market-data', 'packs'), { recursive: true });
const electron = createRequire(import.meta.url)('electron');
const port = 9333;
const proc = spawn(electron, [process.env.NULL_APP_PATH ?? '.', `--remote-debugging-port=${port}`, '--no-sandbox'], { env: { ...process.env, NULL_USER_DATA: userData }, stdio: 'inherit' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
for (let i = 0; i < 40 && !browser; i++) { await wait(500); try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null }); } catch { /* starting */ } }
if (!browser) throw new Error('Electron did not start');
let page;
for (let i = 0; i < 20 && !page; i++) { page = (await browser.pages()).find((p) => p.url().startsWith('file:')); if (!page) await wait(500); }
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const step = async (name, fn) => { await fn(); await page.screenshot({ path: `${out}/${name}.png` }); console.log('ok', name); };
const clickText = async (sel, text) => {
  for (const h of await page.$$(sel)) { const t = await h.evaluate((e) => e.textContent); if (t && t.includes(text)) { await h.click(); return; } }
  throw new Error(`no ${sel} with ${text}`);
};
const text = (sel) => page.$eval(sel, (e) => e.textContent);
try {
  await page.evaluate(() => { localStorage.clear(); localStorage.setItem('null.settings.v1', JSON.stringify({ guideDone: true, matchLength: 'quick', hasLaunchedBefore: true })); });
  await page.reload();
  await wait(2500);
  await step('h01-settings-market-data', async () => { await clickText('.nav-item', 'Settings'); await page.click('[data-testid=set-market]'); await page.waitForSelector('[data-testid=market-data]'); await wait(800); });
  await step('h02-pack-selected', async () => { await clickText('.md-pack button', 'Use'); await wait(400); await page.$eval('[data-testid=market-data]', (e) => e.scrollIntoView()); });
  await step('h03-lobby-historical', async () => { await clickText('.nav-item', 'Play'); await page.waitForSelector('.tag.hist'); await wait(500); });
  await step('h04-loading', async () => {
    await page.click('[data-testid=find-match]');
    await page.waitForSelector('[data-testid=accept-match]', { timeout: 10000 });
    await page.click('[data-testid=accept-match]');
    await page.waitForSelector('[data-testid=loading]', { timeout: 15000 });
    await wait(600);
  });
  await step('h05-prep', async () => { await page.waitForSelector('[data-testid=match-screen]', { timeout: 15000 }); await page.waitForSelector('[data-testid=walkthrough]', { timeout: 5000 }); await wait(800); });
  await step('h05b-walkthrough', async () => { await page.click('[data-testid=tour-next]'); await wait(500); await page.click('[data-testid=tour-skip]'); await wait(400); });
  const kind = await text('[data-testid=market-kind]');
  if (!kind.includes('Historical')) throw new Error(`market label was "${kind}"`);
  await step('h06-live-buy', async () => { await clickText('.m-timer button', 'Ready'); await wait(1500); await page.click('[data-testid=submit-order]'); await wait(1500); });
  const note = await text('[data-testid=estimated-note]');
  await step('h06b-position-card', async () => { await page.waitForSelector('[data-testid=position-card]', { timeout: 5000 }); await page.click('[data-testid=advanced-toggle]'); await wait(500); });
  await step('h07-advanced', async () => { await clickText('.m-modes button', 'Advanced'); await page.type('[data-testid=asset-search]', 'DOGE'); await wait(1500); });
  await step('h08-outcome', async () => { await page.waitForSelector('[data-testid=outcome]', { timeout: 180000 }); await wait(1500); });
  await step('h09-results-revealed', async () => { for (let i = 0; i < 6 && await page.$('[data-testid=outcome]'); i++) { await page.click('[data-testid=outcome]').catch(() => {}); await wait(400); } await page.waitForSelector('[data-testid=revealed-date]', { timeout: 10000 }); await wait(500); });
  const revealed = await text('[data-testid=revealed-date]');
  await step('h10-recap', async () => { await clickText('.results-tabs button', 'Trades on the chart'); await wait(600); });
  await step('h10b-highlights', async () => { await clickText('.results-tabs button', 'Highlights'); await wait(300); });
  await step('h11-profile', async () => { await page.click('[data-testid=return-lobby]'); await wait(500); await clickText('.nav-item', 'Profile'); await wait(400); });
  console.log(JSON.stringify({ marketLabel: kind, estimatedNote: note, revealed, errors }, null, 2));
  if (errors.length) process.exitCode = 1;
} finally {
  await browser.disconnect();
  proc.kill();
}
