// Browser smoke test of the full playable loop (requires `npm run build` + `npm run preview`).
// Usage: node scripts/smoke-ui.mjs [baseUrl] [chromePath] [outDir]
import puppeteer from 'puppeteer-core';
const base = process.argv[2] ?? 'http://localhost:4173/';
const chrome = process.argv[3] ?? '/usr/bin/google-chrome';
const out = process.argv[4] ?? '/tmp/shots';
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } });
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const step = async (name, fn) => { await fn(); await page.screenshot({ path: `${out}/${name}.png` }); console.log('ok', name); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const clickText = async (sel, text) => {
  const handles = await page.$$(sel);
  for (const h of handles) { const t = await h.evaluate((e) => e.textContent); if (t && t.includes(text)) { await h.click(); return true; } }
  throw new Error(`no ${sel} with ${text}`);
};

await page.goto(base);
await page.evaluate(() => { localStorage.clear(); localStorage.setItem('null.signin.skip.v1', '1'); localStorage.setItem('null.settings.v1', JSON.stringify({ matchLength: 'quick', walkthroughDone: true })); });
await page.reload();
await step('01-startup', () => wait(1800));
await step('02-lobby', async () => { await page.waitForSelector('[data-testid=banner-row]', { timeout: 8000 }); await wait(600); });
await step('03-duo-invite', async () => { await clickText('.format', 'Trio'); await wait(300); await clickText('.friend button', 'Invite'); await wait(500); });
await step('04-match-found', async () => { await page.click('[data-testid=find-match]'); await page.waitForSelector('[data-testid=match-found]', { timeout: 10000 }); });
await step('05-loading', async () => { await page.click('[data-testid=accept-match]'); await page.waitForSelector('[data-testid=faceoff]'); await wait(800); });
await step('06-prep', async () => { await page.waitForSelector('[data-testid=match-screen]', { timeout: 8000 }); await wait(800); });
await step('07-live-buy', async () => {
  await clickText('.m-timer button', 'Ready');
  await wait(1500);
  await page.click('[data-testid=submit-order]');
  await wait(1200);
});
await step('08-stop-order', async () => {
  await clickText('.oe-types button', 'Stop');
  await wait(200);
  await page.click('[data-testid=submit-order]');
  await wait(800);
  await clickText('.tabs button', 'Pending orders');
  await wait(300);
});
await step('09-advanced-intel', async () => {
  await clickText('.m-modes button', 'Advanced');
  await clickText('.tabs button', 'Intelligence');
  await page.type('[data-testid=asset-search]', 'pe');
  await wait(1500);
});
await step('10-focus', async () => { await clickText('.m-modes button', 'Focus'); await wait(500); });
await step('11-final-minute', async () => { await clickText('.m-modes button', 'Essential'); await page.waitForSelector('.match.final', { timeout: 120000 }); await wait(1500); });
await step('12-outcome', async () => { await page.waitForSelector('[data-testid=outcome]', { timeout: 120000 }); await wait(1800); });
await step('13-results', async () => { await page.click('[data-testid=outcome]'); await page.waitForSelector('[data-testid=results]'); await wait(500); });
await step('14-lp', async () => { await clickText('.results-tabs button', 'LP breakdown'); await wait(3500); });
await step('15-trades', async () => { await clickText('.results-tabs button', 'Trades'); await wait(300); });
await step('16-highlights', async () => { await clickText('.results-tabs button', 'Highlights'); await wait(300); });
await step('17-back-lobby', async () => { await page.click('[data-testid=return-lobby]'); await page.waitForSelector('[data-testid=banner-row]'); await wait(500); });
await step('18-profile', async () => { await clickText('.nav-item', 'Profile'); await wait(400); });
await step('19-collection', async () => { await clickText('.nav-item', 'Collection'); await wait(400); });
await step('20-settings', async () => { await clickText('.nav-item', 'Settings'); await wait(300); });
await step('21-workshop', async () => { await clickText('.nav-item', 'Workshop'); await wait(300); });
console.log('errors:', JSON.stringify(errors));
await browser.close();
process.exit(errors.length ? 1 : 0);
