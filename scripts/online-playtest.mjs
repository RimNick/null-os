// Real-browser online playtest: N app windows (separate profiles) play one match on a local server.
// Usage: node scripts/online-playtest.mjs <appUrl> <serverAddr> [players=2] [outDir=/tmp/online-shots] [chrome]
import puppeteer from 'puppeteer-core';
const base = process.argv[2] ?? 'http://localhost:5173/';
const server = process.argv[3] ?? 'localhost:8787';
const n = Number(process.argv[4] ?? 2);
const out = process.argv[5] ?? '/tmp/online-shots';
const chrome = process.argv[6] ?? '/usr/bin/google-chrome';
const names = ['Nick', 'Riley', 'Sam', 'Jo'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--no-sandbox', '--window-size=1600,900'], defaultViewport: { width: 1600, height: 900 } });
const errors = [];
const pages = [];
for (let i = 0; i < n; i++) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${names[i]}: ${e}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${names[i]}: ${m.text()}`); });
  await page.goto(base);
  await page.evaluate((name, server) => {
    localStorage.clear();
    localStorage.setItem('null.settings.v1', JSON.stringify({ matchLength: 'quick', hasLaunchedBefore: true, walkthroughDone: true }));
    const p = JSON.parse(localStorage.getItem('null.profile.v1') || '{}');
    localStorage.setItem('null.profile.v1', JSON.stringify({ ...p, name }));
    localStorage.setItem('null.online.prefs', JSON.stringify({ enabled: true, server, market: 'synthetic' }));
  }, names[i], server);
  await page.reload();
  pages.push(page);
}
const shot = async (i, name) => { await pages[i].screenshot({ path: `${out}/${names[i].toLowerCase()}-${name}.png` }); console.log('shot', names[i], name); };
const clickText = async (page, sel, text) => {
  for (const h of await page.$$(sel)) { const t = await h.evaluate((e) => e.textContent); if (t && t.includes(text)) { await h.click(); return; } }
  throw new Error(`no ${sel} with ${text}`);
};
for (const [i, p] of pages.entries()) { await p.waitForSelector('[data-testid=banner-row]', { timeout: 15000 }); await p.waitForFunction(() => document.querySelector('[data-testid=online-status]')?.textContent?.includes('Online'), { timeout: 10000 }); }
await wait(800);
await shot(0, '01-lobby-online');
for (const p of pages) await p.click('[data-testid=find-match]');
await pages[0].waitForSelector('[data-testid=online-searching]', { timeout: 10000 });
await shot(0, '02-searching');
for (const p of pages) await p.waitForSelector('[data-testid=online-match-found]', { timeout: 30000 });
await shot(0, '03-match-found');
for (const p of pages) await p.click('[data-testid=online-accept]');
for (const p of pages) await p.waitForSelector('[data-testid=match-screen]', { timeout: 15000 });
await wait(1200);
await shot(0, '04-prep');
for (const p of pages) await clickText(p, '.m-timer button', 'Ready');
await pages[0].waitForFunction(() => !document.querySelector('.m-timer')?.className.includes('prep'), { timeout: 20000 });
await wait(1500);
for (const p of pages) { await p.click('[data-testid=submit-order]'); await wait(200); }
await wait(1500);
await shot(0, '05-live-buy');
await shot(1, '05-live-buy');
await pages[0].waitForSelector('[data-testid=outcome]', { timeout: 180000 });
await wait(1500);
await shot(0, '06-outcome');
for (const p of pages) { await p.waitForSelector('[data-testid=outcome]', { timeout: 30000 }); await p.click('[data-testid=outcome]'); await p.waitForSelector('[data-testid=results]'); }
await wait(2500);
await shot(0, '07-results');
for (const p of pages) { await p.click('[data-testid=return-lobby]'); await p.waitForSelector('[data-testid=banner-row]'); }
await wait(1500);
await shot(0, '08-lobby-banks');
await shot(1, '08-lobby-banks');
console.log('errors:', JSON.stringify(errors));
await browser.close();
process.exit(errors.length ? 1 : 0);
