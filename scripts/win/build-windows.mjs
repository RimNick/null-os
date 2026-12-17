/**
 * Builds the Windows release on any OS (tested on Linux):
 *   1. vite build (renderer) + vite build -c vite.desktop.config.ts (main-process market data services)
 *   2. electron-builder --win dir   -> release/win-unpacked/NULL.exe (icon + version set by afterPack, no Wine)
 *   3. electron-builder portable    -> release/NULL-<v>-portable.exe
 *   4. makensis                     -> release/NULL-Setup-<v>.exe (per-user installer)
 * Requires `makensis` on PATH (apt install nsis / choco install nsis).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..', '..');
const { version } = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const run = (cmd, args) => execFileSync(cmd, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });

rmSync(resolve(root, 'release'), { recursive: true, force: true });
run('npx', ['vite', 'build']);
run('npx', ['vite', 'build', '-c', 'vite.desktop.config.ts']); // market data services for the main process
run('npm', ['run', 'build:server-desktop']); // online server for "Host on this PC"
run('npx', ['electron-builder', '--win', 'dir', '--x64']);
run('npx', ['electron-builder', '--win', 'portable', '--x64', '--prepackaged', 'release/win-unpacked']);
const out = resolve(root, 'release', `NULL-Setup-${version}.exe`);
run('makensis', ['-V2', `-DVERSION=${version}`, `-DSRC_DIR=${resolve(root, 'release', 'win-unpacked')}`, `-DOUT_FILE=${out}`, `-DICON=${resolve(root, 'build', 'icon.ico')}`, resolve(root, 'installer', 'null-setup.nsi')]);
if (!existsSync(out)) throw new Error('Installer was not produced');
console.log(`\nWindows release ready:\n  release/NULL-Setup-${version}.exe\n  release/NULL-${version}-portable.exe\n  release/win-unpacked/NULL.exe`);
