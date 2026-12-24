/**
 * Load test: 100 pretend players against a private copy of the server on this computer.
 *   npm run test:load                         the full test (about 20 minutes)
 *   npm run test:load -- --trial              a short run with 2-minute matches, to check that the test itself works
 *   npm run test:load -- --players 50 --packs <folder with packs/> --out <folder>
 * It builds the server from this checkout and starts it with an empty data folder of its own, so it can never touch the
 * live server: there is no option to point it at another address.
 * On Linux as root (cgroup v1) the copy gets what Render's Starter plan gives: half a processor and 512 MB. Anywhere else
 * it runs without the processor limit, and the report says so.
 */
import { execFileSync, fork, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { cpSync, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const TRIAL = args.includes('--trial');
const N = Number(opt('players', '100')), WORKERS = Number(opt('workers', '3'));
const CPU = Number(opt('cpu', '0.5')), MB = Number(opt('memory', '512'));
const PACKS = opt('packs', ''), OUT = resolve(opt('out', join(tmpdir(), 'null-load-test')));
/** What counts as coping. Proposed limits. */
const LIMITS = { signupP95Ms: 10_000, healthMaxMs: 5_000, orderP95Ms: 500, lateP99Ms: 1_000, matchP95Ms: 45_000, memoryShare: 0.9 };
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (a, p) => { if (!a.length) return null; const s = Float64Array.from(a).sort(); return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]); };
const max = (a) => (a.length ? Math.round(a.reduce((x, y) => Math.max(x, y))) : null);
const stats = (a) => ({ count: a.length, p50: pct(a, 50), p95: pct(a, 95), p99: pct(a, 99), max: max(a) });

mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'null-load-'));
const data = join(work, 'data');
mkdirSync(data);
const banner = { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" };
const bundle = (from, to) => build({ entryPoints: [join(root, from)], outfile: join(work, to), bundle: true, platform: 'node', target: 'node20', format: 'esm', banner, logLevel: 'error' });
await Promise.all([bundle('server/main.ts', 'server.mjs'), bundle('scripts/load-test/players.ts', 'players.mjs')]);
let packs = 0;
if (PACKS) { cpSync(join(PACKS, 'packs'), join(data, 'packs', 'packs'), { recursive: true }); packs = readdirSync(join(PACKS, 'packs')).length; }

// ---------------------------------------------------------------- the server copy, as big as Render's
const cgName = `null-load-${process.pid}`, cg = (kind, f = '') => `/sys/fs/cgroup/${kind}/${cgName}${f && `/${f}`}`;
let limited = false;
try {
  mkdirSync(cg('cpu')); mkdirSync(cg('memory'));
  writeFileSync(cg('cpu', 'cpu.cfs_period_us'), '100000'); writeFileSync(cg('cpu', 'cpu.cfs_quota_us'), String(Math.round(CPU * 100_000)));
  writeFileSync(cg('memory', 'memory.limit_in_bytes'), `${MB}M`);
  limited = true;
} catch (e) { console.log(`No processor or memory limit on this computer (${e.message}). Results will look better than on Render.`); }
const port = await new Promise((ok) => { const s = createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
const adminToken = randomBytes(24).toString('hex');
const env = {
  PATH: process.env.PATH, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(port), DATA_DIR: data, SITE_FILE: join(root, 'website/index.html'),
  SERVER_NAME: 'Load test copy', BETA_TESTERS: String(N), PRESETS: 'standard,blitz,short,quick', ADMIN_TOKEN: adminToken, TRUST_PROXY: '1', ...(PACKS ? { PACKS_DIR: join(data, 'packs') } : {}),
};
const node = [...(limited ? [] : [`--max-old-space-size=${Math.round(MB / 2)}`]), join(work, 'server.mjs')];
const server = limited
  ? spawn('/bin/sh', ['-c', `echo $$ > ${cg('cpu', 'cgroup.procs')} && echo $$ > ${cg('memory', 'cgroup.procs')} && exec "$0" "$@"`, process.execPath, ...node], { env })
  : spawn(process.execPath, node, { env });
const log = createWriteStream(join(OUT, 'server.log'));
let serverLog = '', died = null;
for (const s of [server.stdout, server.stderr]) s.on('data', (d) => { log.write(d); serverLog += d; });
const t0 = Date.now(), clock = () => Math.round((Date.now() - t0) / 1000);
server.on('exit', (code, signal) => { if (!ending) { died = { at: clock(), code, signal }; console.log(`THE SERVER STOPPED at ${clock()}s (code ${code}, signal ${signal})`); } });
let ending = false;
/** Leave nothing behind: not the server copy, its data or its limits. */
function tidy() {
  if (server.exitCode === null && server.signalCode === null) server.kill('SIGKILL');
  rmSync(work, { recursive: true, force: true });
  if (limited) for (const k of ['cpu', 'memory']) for (let i = 0; i < 20; i++) try { rmdirSync(cg(k)); break; } catch { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); }
}
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { ending = true; process.exit(130); });
process.on('exit', tidy);

// ---------------------------------------------------------------- watching it from outside, as Render's health check does
const samples = [];
let health = [];
/** Milliseconds of processor time the server has used so far (Linux). */
function cpuMs() { try { const f = readFileSync(`/proc/${server.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) * 10; } catch { return null; } }
function rssMb() { try { return Math.round(Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${server.pid}/status`, 'utf8'))[1]) / 1024); } catch { return null; } }
async function checkHealth() {
  const t = performance.now();
  try {
    const r = await fetch(`http://127.0.0.1:${port}/health`, { signal: AbortSignal.timeout(10_000) });
    const j = await r.json(), ms = performance.now() - t;
    health.push(ms);
    return { ms, ...j };
  } catch { if (!died && !ending) health.push(10_000); return null; }
}
for (let i = 0; i < 100 && !(await checkHealth())?.ok; i++) await wait(200);
health = [];
if (died) { console.log(serverLog); process.exit(1); }
const idle = rssMb();
let lastCpu = cpuMs(), lastAt = performance.now(), step = 'start';
const watch = setInterval(async () => {
  const cpu = cpuMs(), now = performance.now();
  const x = { at: clock(), step, healthMs: null, online: null, rooms: null, queued: null, rssMb: rssMb(), cpu: cpu === null || lastCpu === null ? null : Math.round(((cpu - lastCpu) / (now - lastAt)) * 100) / 100 };
  lastCpu = cpu; lastAt = now;
  const h = await checkHealth();
  if (h) { x.healthMs = Math.round(h.ms); x.online = h.online; x.rooms = h.rooms; x.queued = h.queued; }
  samples.push(x);
}, 1000);
const admin = async (path, body) => { const r = await fetch(`http://127.0.0.1:${port}/api/admin/${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-admin-token': adminToken }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`); return r.json(); };

// ---------------------------------------------------------------- the players
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const workers = Array.from({ length: WORKERS }, (_, i) => fork(join(work, 'players.mjs'), [String(port), String(Math.round((i * N) / WORKERS)), String(Math.round(((i + 1) * N) / WORKERS)), version], { env: { PATH: process.env.PATH } }));
await Promise.all(workers.map((w) => new Promise((r) => w.once('message', r))));
const all = (cmd) => workers.forEach((w) => w.send(cmd));
async function report() {
  const parts = await Promise.all(workers.map((w) => new Promise((ok) => { const f = (m) => { if (m.report) { w.off('message', f); ok(m.report); } }; w.on('message', f); w.send({ do: 'report' }); })));
  const join2 = (k) => parts.flatMap((p) => p[k]), errors = {};
  for (const p of parts) for (const [k, v] of Object.entries(p.errors)) errors[k] = (errors[k] ?? 0) + v;
  return { players: join2('players'), errors, busyMs: Math.max(...parts.map((p) => p.busyMs)), signup: stats(join2('signupMs')), site: stats(join2('siteMs')), api: stats(join2('apiMs')), order: stats(join2('orderMs')), late: stats(join2('tickGapMs')), found: stats(join2('foundMs')) };
}
const steps = [];
/** Close a step: gather what the players and the watcher saw during it. */
async function close(name, startedAt) {
  const r = await report(), s = samples.filter((x) => x.step === name), h = health; health = [];
  const cpu = s.map((x) => x.cpu).filter((x) => x !== null), mem = s.map((x) => x.rssMb).filter((x) => x !== null);
  const out = { name, seconds: clock() - startedAt, health: stats(h), cpuMean: cpu.length ? Math.round((cpu.reduce((a, b) => a + b, 0) / cpu.length) * 100) / 100 : null, cpuMax: cpu.length ? Math.max(...cpu) : null, memoryMaxMb: mem.length ? Math.max(...mem) : null, roomsMax: Math.max(0, ...s.map((x) => x.rooms ?? 0)), onlineMax: Math.max(0, ...s.map((x) => x.online ?? 0)), ...r };
  steps.push(out);
  const { players: _p, ...show } = out;
  console.log(`\n== ${name} (${out.seconds}s): processor ${out.cpuMean} average, ${out.cpuMax} at most; memory ${out.memoryMaxMb} MB; ${out.roomsMax} matches; ${out.onlineMax} online`);
  for (const k of ['health', 'site', 'signup', 'api', 'found', 'order', 'late']) if (show[k].count) console.log(`   ${k.padEnd(7)} ${JSON.stringify(show[k])}`);
  if (Object.keys(r.errors).length) console.log(`   problems ${JSON.stringify(r.errors)}`);
  if (r.busyMs > 250) console.log(`   NOTE: the pretend players themselves were busy for ${Math.round(r.busyMs)} ms, so waiting times here may be too high`);
  return out;
}
async function doStep(name, seconds, act, until) {
  if (died) return null;
  step = name; const at = clock();
  await act?.();
  for (const end = Date.now() + seconds * 1000; Date.now() < end && !died;) { await wait(500); if (until?.()) break; }
  return close(name, at);
}
const now = () => samples[samples.length - 1] ?? {};
/** The mixed evening: most play Solo, some 1v1, one 5v5, some Last Trader Standing. */
const length = TRIAL ? 'quick' : 'blitz';
const mixed = Object.fromEntries(Array.from({ length: N }, (_, i) => { const x = i / N; return [i, x < 0.4 ? { mode: 'ranked', format: 'solo', preset: length } : x < 0.64 ? { mode: 'casual', format: 'solo', preset: length } : x < 0.8 ? { mode: 'ranked', format: 'duel', preset: length } : x < 0.9 || TRIAL ? { mode: 'casual', format: 'five', preset: length } : { mode: 'standing', format: 'solo', preset: 'standing' }]; }));
const duels = Object.fromEntries(Array.from({ length: N }, (_, i) => [i, { mode: 'ranked', format: 'duel', preset: length }]));
const played = (startedAt) => () => clock() - startedAt > 45 && now().rooms === 0 && now().queued === 0;
const LIVE = TRIAL ? 230 : 640;

await doStep('Everyone signs up at the same moment', 60, () => all({ do: 'signup', overMs: 1000 }), () => now().online === N);
await doStep('Everyone sits in the lobby', TRIAL ? 15 : 60);
let at = clock();
await doStep('Live matches open and everyone queues at once', 50, async () => { await admin('beta/open', { open: true }); all({ do: 'queue', plans: mixed, overMs: 3000 }); });
await doStep('A third lose their connection and come back', 20, () => all({ do: 'drop', share: 0.33 }));
await doStep('Matches play out and end', LIVE, undefined, played(at));
if (!args.includes('--no-duels')) {
  await wait(3000);
  at = clock();
  await doStep(`Hardest case: everyone in 1v1 (${Math.floor(N / 2)} matches)`, LIVE, () => all({ do: 'queue', plans: duels, overMs: 3000 }), played(at));
}

// ---------------------------------------------------------------- was everything kept?
ending = true; clearInterval(watch);
const memoryPeak = Math.max(0, ...steps.map((s) => s.memoryMaxMb ?? 0));
let throttled = null, oom = null;
if (limited) { try { throttled = Object.fromEntries(readFileSync(cg('cpu', 'cpu.stat'), 'utf8').trim().split('\n').map((l) => l.split(' ').map((x, i) => (i ? Number(x) : x)))); oom = Number(readFileSync(cg('memory', 'memory.failcnt'), 'utf8')); } catch { /* not available */ } }
all({ do: 'bye' });
if (!died) { server.kill('SIGTERM'); await Promise.race([new Promise((r) => server.once('exit', r)), wait(10_000).then(() => server.kill('SIGKILL'))]); }
const last = steps[steps.length - 1].players, saved = existsSync(join(data, 'players.json')) ? JSON.parse(readFileSync(join(data, 'players.json'), 'utf8')).players : [];
const accounts = existsSync(join(data, 'accounts.json')) ? JSON.parse(readFileSync(join(data, 'accounts.json'), 'utf8')).accounts.length : 0;
const byName = new Map(saved.map((p) => [p.name, p]));
const lost = last.filter((p) => p.results !== (byName.get(p.name)?.matches ?? 0) || Math.abs(p.bank - (byName.get(p.name)?.season.bank ?? 0)) > 0.011).map((p) => p.name);
const sum = (f) => last.reduce((a, p) => a + f(p), 0);
const worst = (k, p) => Math.max(0, ...steps.map((s) => s[k][p] ?? 0));
const checks = [
  ['The server never stopped', !died, died ? `stopped at ${died.at}s (${died.signal ?? died.code})` : 'ran to the end'],
  ['Everyone could sign up', sum((p) => +p.signedUp) === N && accounts === N, `${accounts} of ${N} accounts`],
  ['Signing up was quick enough', worst('signup', 'p95') <= LIMITS.signupP95Ms, `95% within ${worst('signup', 'p95')} ms (limit ${LIMITS.signupP95Ms})`],
  ["Render's health check would pass", worst('health', 'max') < LIMITS.healthMaxMs, `slowest answer ${worst('health', 'max')} ms (limit ${LIMITS.healthMaxMs})`],
  ['Nobody was thrown out', sum((p) => p.drops) === 0, `${sum((p) => p.drops)} lost connections, not counting the planned ones`],
  ['Matches were found in time', worst('found', 'p95') <= LIMITS.matchP95Ms, `95% within ${worst('found', 'p95')} ms (limit ${LIMITS.matchP95Ms})`],
  ['Trades went through quickly', worst('order', 'p95') <= LIMITS.orderP95Ms, `slowest step: 95% within ${worst('order', 'p95')} ms (limit ${LIMITS.orderP95Ms})`],
  ['Prices kept moving', worst('late', 'p99') <= LIMITS.lateP99Ms, `slowest step: 99% less than ${worst('late', 'p99')} ms late (limit ${LIMITS.lateP99Ms})`],
  ['Every match gave everyone a result', sum((p) => p.matches) > 0 && sum((p) => p.matches) === sum((p) => p.results), `${sum((p) => p.results)} results for ${sum((p) => p.matches)} seats played`],
  ['Banks and matches were saved', saved.length === N && !lost.length, lost.length ? `wrong for ${lost.length} players` : `${saved.length} players checked`],
  ['Memory stayed under the limit', memoryPeak <= MB * LIMITS.memoryShare, `${memoryPeak} of ${MB} MB (limit ${Math.round(MB * LIMITS.memoryShare)}), ${idle} MB when idle`],
];
const summary = { version, commit: (() => { try { return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root }).toString().trim(); } catch { return '?'; } })(), players: N, trial: TRIAL, limited, cpu: CPU, memoryMb: MB, packs, playerKBps: Math.round((sum((p) => p.bytes) / 1024 / N / clock()) * 10) / 10, throttled, memoryLimitHits: oom, died, checks: checks.map(([name, ok, detail]) => ({ name, ok, detail })), steps: steps.map(({ players: _p, ...s }) => s), samples };
writeFileSync(join(OUT, 'result.json'), JSON.stringify(summary, null, 1));
console.log(`\nNULL ${version} (${summary.commit}), ${N} pretend players, ${limited ? `${CPU} processor and ${MB} MB` : 'NO processor limit'}, ${packs} real-history packs${TRIAL ? ', SHORT TRIAL' : ''}`);
for (const [name, ok, detail] of checks) console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}: ${detail}`);
const bad = serverLog.split('\n').filter((l) => /error|failed|Error/.test(l));
if (bad.length) console.log(`Server log lines to read (${bad.length}):\n${[...new Set(bad)].slice(0, 10).join('\n')}`);
console.log(`Full numbers: ${join(OUT, 'result.json')}`);
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
