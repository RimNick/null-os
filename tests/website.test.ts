import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';

const html = readFileSync('website/index.html', 'utf8');

describe('website (V47)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  beforeAll(async () => {
    srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-site-')), SITE_FILE: 'website/index.html', PUBLIC_URL: 'https://null.example' }, () => {});
  });
  afterAll(async () => { await srv?.close(); });
  const get = (path: string, headers: Record<string, string> = {}) => fetch(`http://127.0.0.1:${srv.port}${path}`, { headers });

  it('gives browsers and link previews the page, and the game its JSON', async () => {
    for (const h of <Record<string, string>[]>[{ accept: 'text/html' }, { accept: '*/*', 'user-agent': 'Twitterbot/1.0' }]) {
      const page = await (await get('/', h)).text();
      expect(page).toContain('<meta name="twitter:image" content="https://null.example/site/share.jpg">');
      expect(page).not.toContain('__SITE_URL__');
    }
    expect((await (await get('/', { accept: '*/*' })).json()).ok).toBe(true);
  });

  it('serves its pictures and nothing else from the folder', async () => {
    const r = await get('/site/share.jpg');
    expect([r.status, r.headers.get('content-type')]).toEqual([200, 'image/jpeg']);
    expect((await r.arrayBuffer()).byteLength).toBe(readFileSync('website/site/share.jpg').length);
    for (const p of ['/site/nope.webp', '/site/', '/site/..%2findex.html', '/site/%2e%2e/index.html']) expect((await get(p)).status, p).toBe(404);
  });

  it('every picture on the page exists', () => {
    const used = [...html.matchAll(/site\/([\w-]+\.(?:webp|jpg|png))/g)].map((m) => m[1]);
    for (const m of html.matchAll(/s:'([a-z]+)',m:/g)) used.push(`b-${m[1]}.webp`);
    expect(used.length).toBeGreaterThan(20);
    for (const f of used) expect(existsSync(`website/site/${f}`), f).toBe(true);
  });
});
