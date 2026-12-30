import { afterEach, describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { createServer, type Server, type Socket } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scrub } from '../src/node/crash/scrub';

const { createDiscord } = createRequire(import.meta.url)('../desktop/discord.cjs');
const until = async (ok: () => boolean) => { for (let i = 0; i < 300 && !ok(); i++) await new Promise((r) => setTimeout(r, 10)); expect(ok()).toBe(true); };
const frame = (op: number, data: unknown) => { const b = Buffer.from(JSON.stringify(data)), h = Buffer.alloc(8); h.writeInt32LE(op, 0); h.writeInt32LE(b.length, 4); return Buffer.concat([h, b]); };

/** A stand-in for the Discord program: answers the greeting and keeps what it is told. */
function fakeDiscord(file: string) {
  const got: Array<{ op: number; m: any }> = [], socks: Socket[] = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  const server = createServer((s) => {
    socks.push(s); let buf = Buffer.alloc(0);
    s.on('error', () => undefined);
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 8 && buf.length >= 8 + buf.readInt32LE(4)) {
        const op = buf.readInt32LE(0), len = buf.readInt32LE(4); got.push({ op, m: JSON.parse(buf.subarray(8, 8 + len).toString()) }); buf = buf.subarray(8 + len);
        if (op === 0) { const r = frame(1, { evt: 'READY' }); s.write(r.subarray(0, 5)); setTimeout(() => s.write(r.subarray(5)), 5); } // in two pieces, as a pipe may
      }
    });
  });
  return new Promise<{ server: Server; got: typeof got; socks: Socket[] }>((r) => server.listen(file, () => r({ server, got, socks })));
}

describe('Playing NULL on Discord', () => {
  const dir = mkdtempSync(join(tmpdir(), 'null-dc-')); let d: { enable(on: boolean): void; place(p: string): void; connected(): boolean }, f: Awaited<ReturnType<typeof fakeDiscord>> | undefined;
  afterEach(() => { d?.enable(false); f?.socks.forEach((s) => s.destroy()); f?.server.close(); });
  const sets = () => f!.got.filter((x) => x.op === 1).map((x) => x.m.args.activity?.details);

  it('finds Discord on a later pipe, says where the player is, joins quick changes and leaves when switched off', async () => {
    const file = join(dir, 'b'); f = await fakeDiscord(file);
    d = createDiscord('123', { list: () => [join(dir, 'missing'), file], gapMs: 80 });
    d.place('menu'); expect(f.got.length).toBe(0); // nothing before the setting is on
    d.enable(true); await until(() => sets().length === 1);
    expect(f.got[0].m).toEqual({ v: 1, client_id: '123' }); expect(sets()).toEqual(['In the lobby']);
    d.place('search'); d.place('ranked'); d.place('nonsense'); d.place('constructor');
    await until(() => sets().length === 2); expect(sets()[1]).toBe('In a ranked match');
    expect(Object.keys(f.got.at(-1)!.m.args.activity).sort()).toEqual(['details', 'timestamps']);
    d.enable(false); await until(() => f!.socks[0].destroyed); expect(d.connected()).toBe(false);
  });

  it('comes back when Discord starts later or is closed and opened', async () => {
    const file = join(dir, 'c'); d = createDiscord('123', { list: () => [file], retryMs: 40, gapMs: 10 });
    d.place('boss'); d.enable(true); await new Promise((r) => setTimeout(r, 60)); expect(d.connected()).toBe(false);
    f = await fakeDiscord(file); await until(() => sets().length === 1);
    f.socks[0].destroy(); await until(() => sets().length === 2); expect(sets()[1]).toBe('In a boss battle');
  });
});

describe('crash reports', () => {
  it('leave out everything that points at a person', () => {
    const e = scrub({
      message: 'x', user: { ip_address: '1.2.3.4' }, server_name: 'ANNAS-PC', breadcrumbs: [{ message: 'secret' }], request: { url: 'u' }, extra: { a: 1 },
      contexts: { os: { name: 'Windows' }, device: { name: 'ANNAS-PC' }, app: { app_name: 'NULL' } },
      exception: { values: [{ type: 'Error', value: "no C:\\Users\\Anna\\AppData\\x.json for anna@mail.com at http://h/x?token=abc", stacktrace: { frames: [{ filename: '/home/anna/null/a.js', lineno: 3, vars: { password: 'p' } }] } }] },
    });
    const text = JSON.stringify(e);
    for (const bad of ['1.2.3.4', 'ANNAS', 'Anna', 'anna', 'secret', 'token=abc', 'password']) expect(text).not.toContain(bad);
    expect(e.contexts).toEqual({ os: { name: 'Windows' } });
    expect(text).toContain('player'); expect(text).toContain('a.js');
  });
});
