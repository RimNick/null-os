// Desktop (Electron) smoke test of full screen at launch, the setting, F11, Escape and what the next launch remembers.
// Usage: npm run build && node scripts/smoke-fullscreen.mjs [outDir] [choice|update]
//   choice: launch, Escape, the setting, F11. update: files from older versions and damaged files. Both when left out;
//   to run them side by side give each its own xvfb-run, because the keys go to the whole display.
//   Needs a display with a window manager and xdotool for real key presses, e.g.
//   xvfb-run -a -s "-screen 0 1920x1080x24" sh -c 'openbox & sleep 1; node scripts/smoke-fullscreen.mjs /tmp/full-shots'
// NULL_APP_PATH=<path to app.asar> tests a packaged build instead of the working tree.
import puppeteer from 'puppeteer-core';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const out = resolve(process.argv[2] ?? '/tmp/full-shots');
mkdirSync(out, { recursive: true });
const userData = mkdtempSync(join(tmpdir(), 'null-ud-'));
const stateFile = join(userData, 'window-state.json');
const electron = createRequire(import.meta.url)('electron');
const part = process.argv[3];
const port = part === 'update' ? 9335 : 9334;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (k) => execFileSync('xdotool', ['key', k]);
let proc, page, failed = 0;

async function launch() {
  proc = spawn(electron, [process.env.NULL_APP_PATH ?? '.', `--remote-debugging-port=${port}`, '--no-sandbox'], { env: { ...process.env, NULL_USER_DATA: userData }, stdio: 'ignore' });
  let browser;
  for (let i = 0; i < 100 && !browser; i++) { await wait(200); try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null }); } catch { /* starting */ } }
  if (!browser) throw new Error('Electron did not start');
  page = undefined;
  for (let i = 0; i < 20 && !page; i++) { page = (await browser.pages()).find((p) => p.url().startsWith('file:')); if (!page) await wait(500); }
  await page.waitForFunction(() => document.body.innerText.length > 20 || document.querySelector('.nav-item'), { timeout: 20000 });
  await wait(800);
}
async function quit() {
  const gone = new Promise((r) => proc.once('exit', r));
  await page.evaluate(() => { void window.nullDesktop.quit(); }).catch(() => {});
  await gone;
}
/** Full screen according to the program, and the page really covering the display. */
const look = () => page.evaluate(async () => ({ full: await window.nullDesktop.isFullscreen(), covers: innerWidth === screen.width && innerHeight === screen.height, size: `${innerWidth}x${innerHeight}` }));
async function expect(name, full) {
  const s = await look();
  const ok = s.full === full && s.covers === full;
  if (!ok) failed++;
  console.log(ok ? 'ok  ' : 'FAIL', name, JSON.stringify(s));
}
const saved = () => JSON.parse(readFileSync(stateFile, 'utf8'));
function check(name, ok) { if (!ok) failed++; console.log(ok ? 'ok  ' : 'FAIL', name); }

try {
  if (part !== 'update') {
  await launch();
  await expect('first launch is full screen', true);
  await page.waitForSelector('[data-testid=sign-quit]', { timeout: 15000 });
  await page.screenshot({ path: `${out}/sign-in.png` });
  await page.evaluate(() => [...document.querySelectorAll('button, a')].find((e) => e.textContent.includes('Play offline as a guest')).click());
  await page.waitForSelector('.nav-item');
  await wait(1000);
  // The welcome for new players takes Escape first.
  await page.evaluate(() => [...document.querySelectorAll('button')].find((e) => e.textContent === 'Not now')?.click());
  await wait(600);
  await page.screenshot({ path: `${out}/lobby.png` });
  key('Escape');
  await page.waitForSelector('[data-testid=game-menu]', { timeout: 5000 });
  await expect('Escape opens the menu and stays full screen', true);
  await page.click('[data-testid=gm-settings]'); await wait(300);
  check('menu shows Full screen', await page.$eval('[data-testid=gm-screen]', (e) => e.value) === 'full');
  await page.screenshot({ path: `${out}/menu.png` });
  await page.select('[data-testid=gm-screen]', 'window'); await wait(1200);
  await expect('choosing Window leaves full screen', false);
  await quit(); await launch();
  await expect('the next launch is a window', false);
  key('F11'); await wait(1200);
  await expect('F11 goes to full screen', true);
  await quit(); await launch();
  await expect('the next launch is full screen again', true);

  key('F11'); await wait(1200);
  await expect('F11 goes back to a window', false);
  await quit();
  }
  if (part !== 'choice') {
  // An update from a version without the choice: saved, maximized window.
  writeFileSync(stateFile, JSON.stringify({ x: 100, y: 80, width: 1400, height: 800, maximized: true }));
  await launch();
  await expect('after an update from an older version it is full screen', true);
  await quit();
  check('the window behind it keeps its size and maximized', saved().maximized === true && saved().width === 1400 && saved().height === 800);
  await launch();
  key('F11'); await wait(1500);
  await expect('back to the window from there', false);
  await quit();
  check('that window is maximized', saved().maximized === true && saved().fullScreen === false);
  writeFileSync(stateFile, 'not json');
  await launch();
  await expect('a damaged file still gives full screen', true);
  await quit();
  }
} finally { proc?.kill(); }
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
