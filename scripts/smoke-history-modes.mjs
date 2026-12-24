// Desktop (Electron) smoke test for 0.3.19: Personal Trading and custom lobbies replay real history by default,
// using the rotating packs (no pack pinned in Settings).
// Usage: xvfb-run -a node scripts/smoke-history-modes.mjs <marketDataCacheDir> [outDir]
// NULL_APP_PATH=<path to app.asar> tests a packaged build. The cache dir needs a prepared 4-hour pack; it is copied, not modified.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const cacheDir = resolve(process.argv[2] ?? '.market-data');
const out = resolve(process.argv[3] ?? '/tmp/hist-modes-shots');
mkdirSync(out, { recursive: true });
const userData = mkdtempSync(join(tmpdir(), 'null-ud-'));
cpSync(join(cacheDir, 'packs'), join(userData, 'market-data', 'packs'), { recursive: true });
const electron = createRequire(import.meta.url)('electron');
const port = 9334;
const proc = spawn(electron, [process.env.NULL_APP_PATH ?? '.', `--remote-debugging-port=${port}`, '--no-sandbox'], { env: { ...process.env, NULL_USER_DATA: userData }, stdio: 'inherit' });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let browser;
for (let i = 0; i < 40 && !browser; i++) { await wait(500); try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null }); } catch { /* starting */ } }
if (!browser) throw new Error('Electron did not start');
let page;
for (let i = 0; i < 20 && !page; i++) { page = (await browser.pages()).find((p) => p.url().startsWith('file:')); if (!page) await wait(500); }
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error' && !/net::ERR|Failed to load resource|WebSocket|fetch/i.test(m.text())) errors.push(m.text()); });
const step = async (name, fn) => { await fn(); await page.screenshot({ path: `${out}/${name}.png` }); console.log('ok', name); };
const clickText = async (sel, text) => {
  for (const h of await page.$$(sel)) { const t = await h.evaluate((e) => e.textContent); if (t && t.includes(text)) { await h.click(); return; } }
  throw new Error(`no ${sel} with ${text}`);
};
const text = (sel) => page.$eval(sel, (e) => e.textContent);
const fresh = async () => {
  await page.evaluate(() => {
    localStorage.clear();
    localStorage.setItem('null.settings.v1', JSON.stringify({ guideDone: true, matchLength: 'quick', hasLaunchedBefore: true, historyDefault: true, marketSource: 'historical' }));
    localStorage.setItem('null.signin.skip.v1', '1');
  });
  await page.reload();
  await wait(3000);
};
const skipTour = async () => { if (await page.$('[data-testid=tour-skip]')) { await page.click('[data-testid=tour-skip]'); await wait(400); } };
const result = {};
try {
  await fresh();
  // Personal Trading: the Historical market choice is on by default once a rotating pack is ready.
  await step('m01-personal', async () => { await clickText('.nav-item', 'Personal Trading'); await page.waitForSelector('[data-testid=personal]'); await wait(800); });
  result.personalDefaultOn = await page.$eval('[data-testid=personal-market-historical]', (e) => e.classList.contains('on'));
  await step('m02-personal-match', async () => {
    await clickText('.solo-times button', '2 minutes');
    await page.click('[data-testid=personal-start]');
    await page.waitForSelector('[data-testid=match-screen]', { timeout: 20000 });
    await wait(1500); await skipTour();
  });
  result.personalMarket = await text('[data-testid=market-kind]');
  await step('m03-personal-results', async () => {
    const ready = await page.$$('.m-timer button'); for (const b of ready) { if ((await b.evaluate((e) => e.textContent)).includes('Ready')) await b.click(); }
    // Personal Trading results open straight on the details (no outcome sequence).
    for (let i = 0; i < 100 && !(await page.$('[data-testid=revealed-date]')); i++) { await wait(3000); if (await page.$('[data-testid=outcome]')) await page.click('[data-testid=outcome]').catch(() => {}); }
    await wait(800);
  });
  result.personalRevealed = await text('[data-testid=revealed-date]');

  // Custom lobby: Real history is the default market; news, volatility and coin sets are off for it.
  await fresh();
  await step('m04-custom-modal', async () => { await page.click('[data-testid=open-custom]'); await page.waitForSelector('[data-testid=custom-lobby]'); await wait(600); });
  result.customDefaultOn = await page.$eval('[data-testid=custom-market-historical]', (e) => e.classList.contains('on'));
  result.customNote = await text('[data-testid=custom-market-note]');
  await step('m05-custom-practice-toggle', async () => { await page.click('[data-testid=custom-market-practice]'); await wait(300); });
  result.customPracticeNote = await text('[data-testid=custom-market-note]');
  await page.click('[data-testid=custom-market-historical]'); await wait(300);
  await step('m06-custom-match', async () => {
    await page.click('[data-testid=custom-start]');
    await page.waitForSelector('[data-testid=match-screen]', { timeout: 20000 });
    await wait(2500); await skipTour();
  });
  result.customMarket = await text('[data-testid=market-kind]');
  result.errors = errors;
  console.log(JSON.stringify(result, null, 2));
  const ok = result.personalDefaultOn && /Historical/.test(result.personalMarket) && /Binance/.test(result.personalRevealed)
    && result.customDefaultOn && /Historical/.test(result.customMarket) && errors.length === 0;
  if (!ok) { console.error('FAILED'); process.exitCode = 1; } else console.log('PASS');
} finally {
  await browser.disconnect();
  proc.kill();
}
