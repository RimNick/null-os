/**
 * Static checks of the Windows release (runs on any OS; it does NOT execute the binaries).
 * Verifies PE headers/architecture, NSIS signatures, version resources and the packaged app contents.
 */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';

const root = resolve(import.meta.dirname, '..', '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const rel = (p) => resolve(root, 'release', p);
const results = [];
const check = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail });

function pe(file) {
  const b = readFileSync(file);
  if (b.readUInt16LE(0) !== 0x5a4d) return null;
  const off = b.readUInt32LE(0x3c);
  if (b.toString('latin1', off, off + 4) !== 'PE\0\0') return null;
  const machine = b.readUInt16LE(off + 4);
  return { b, machine: machine === 0x8664 ? 'x64' : machine === 0x14c ? 'x86' : machine.toString(16) };
}

const files = { setup: rel(`NULL-Setup-${version}.exe`), portable: rel(`NULL-${version}-portable.exe`), app: rel('win-unpacked/NULL.exe') };
for (const [k, f] of Object.entries(files)) check(`${k} exists`, existsSync(f), existsSync(f) ? `${(statSync(f).size / 1e6).toFixed(1)} MB` : f);
const app = pe(files.app);
check('NULL.exe is a valid x64 PE', app?.machine === 'x64', app?.machine);
const utf16 = (s) => Buffer.from(s, 'utf16le');
check('NULL.exe has version resource', app && app.b.includes(utf16(version)) && app.b.includes(utf16('NULL (development prototype)')));
for (const k of ['setup', 'portable']) {
  const p = pe(files[k]);
  check(`${k} is a valid PE`, !!p, p?.machine);
  check(`${k} contains an NSIS archive`, p && p.b.includes(Buffer.from('NullsoftInst')));
}
const asar = rel('win-unpacked/resources/app.asar');
const list = execFileSync('npx', ['--yes', '@electron/asar', 'list', asar], { encoding: 'utf8' });
for (const f of ['/desktop/main.cjs', '/desktop/preload.cjs', '/desktop/generated/market-data.cjs', '/desktop/generated/devtrade.cjs', '/desktop/generated/null-server.cjs', '/desktop/generated/crash.cjs', '/desktop/discord.cjs', '/dist/index.html', '/package.json']) check(`app.asar contains ${f}`, list.includes(f));
check('app.asar contains no source maps or node_modules', !/\.map\b|node_modules/.test(list));
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? `  (${r.detail})` : ''}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
