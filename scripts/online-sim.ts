/**
 * Load / soak test with simulated clients against a running NULL server.
 *   npm run sim:online -- --url ws://localhost:8787/ws --clients 16 --format solo --preset quick
 * Each client queues, accepts, readies and trades randomly through RemoteMatch (the app's own
 * network layer). Prints per-client bandwidth, tick spacing and order round-trip times.
 */
import { NetClient } from '../src/client/net/connection';
import { RemoteMatch } from '../src/client/net/RemoteMatch';
import type { MatchFormat } from '../src/core/match/match';
import type { MatchLengthPreset } from '../src/core/config';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const url = opt('url', 'ws://localhost:8787/ws');
const N = Number(opt('clients', '8'));
const format = opt('format', 'solo') as MatchFormat;
const preset = opt('preset', 'quick') as MatchLengthPreset;
const drop = args.includes('--drop');

type Stat = { name: string; bytes: number; ticks: number; gaps: number[]; lastTick: number; rtts: number[]; pending: Map<string, number>; result?: { place: number; profit: number; bank: number }; rejected: number; reconnects: number };
const stats: Stat[] = [];

function client(i: number) {
  const name = `Sim${String(i + 1).padStart(2, '0')}`;
  const net = new NetClient(url, { name, rank: 'Sim' });
  const st: Stat = { name, bytes: 0, ticks: 0, gaps: [], lastTick: 0, rtts: [], pending: new Map(), rejected: 0, reconnects: 0 };
  stats.push(st);
  let match: RemoteMatch | null = null;
  let seq = 0;
  const origConnect = net.connect.bind(net);
  net.connect = () => {
    origConnect();
    const ws = (net as unknown as { ws: WebSocket | null }).ws;
    ws?.addEventListener('message', (ev) => { st.bytes += typeof ev.data === 'string' ? ev.data.length : 0; });
  };
  net.on('welcome', () => { if (!match) net.send({ t: 'queue', format, preset }); else st.reconnects++; });
  net.on('matchFound', (m) => net.send({ t: 'accept', matchId: m.matchId }));
  net.on('matchStart', (m) => { if (!match) { match = new RemoteMatch(net, m); match.skipPrep(); } });
  net.on('tick', () => {
    const now = performance.now();
    if (st.lastTick) st.gaps.push(now - st.lastTick);
    st.lastTick = now; st.ticks++;
    if (!match || match.phase !== 'live' || Math.random() > 0.04) return;
    const a = match.player.account;
    const assets = match.market.assets.filter((x) => x.tier <= 2);
    const pos = a.openPositions();
    const cid = `${name}-${++seq}`;
    if (pos.length && Math.random() < 0.5) {
      const p = pos[Math.floor(Math.random() * pos.length)];
      match.submitOrder({ clientOrderId: cid, symbol: p.symbol, side: 'sell', type: 'market', quantity: p.quantity });
    } else {
      const sym = assets[Math.floor(Math.random() * assets.length)].symbol;
      const q = match.market.quote(sym);
      match.submitOrder({ clientOrderId: cid, symbol: sym, side: 'buy', type: 'market', quantity: (a.cash * 0.2) / q.ask });
    }
    st.pending.set(cid, performance.now());
  });
  net.on('orderAck', (m) => { const t0 = st.pending.get(m.clientOrderId); if (t0) { st.rtts.push(performance.now() - t0); st.pending.delete(m.clientOrderId); } if (!m.ok) st.rejected++; });
  net.on('result', (m) => { st.result = { place: m.result.player.placement, profit: m.profit, bank: m.bank.net }; });
  net.connect();
  if (drop && i === 0) setTimeout(() => net.simulateDrop(), 15_000);
  return net;
}

const pct = (a: number[], p: number) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const nets = Array.from({ length: N }, (_, i) => client(i));
const t0 = Date.now();
const timer = setInterval(() => {
  const done = stats.filter((s) => s.result).length;
  process.stdout.write(`\r${Math.round((Date.now() - t0) / 1000)}s  results ${done}/${N}  ticks ${stats.map((s) => s.ticks).join(',')}   `);
  if (done === N) finish();
}, 1000);

function finish() {
  clearInterval(timer);
  const secs = (Date.now() - t0) / 1000;
  console.log('\n');
  console.table(stats.map((s) => ({
    client: s.name, place: s.result?.place, profit: s.result?.profit.toFixed(2), bank: s.result?.bank, ticks: s.ticks,
    'KB/s': (s.bytes / 1024 / secs).toFixed(1), 'tick gap p50 ms': pct(s.gaps, 50).toFixed(0), 'tick gap p99 ms': pct(s.gaps, 99).toFixed(0),
    orders: s.rtts.length, 'order rtt p50 ms': pct(s.rtts, 50).toFixed(1), 'order rtt p99 ms': pct(s.rtts, 99).toFixed(1), rejected: s.rejected, reconnects: s.reconnects,
  })));
  for (const n of nets) n.disconnect();
  process.exit(0);
}
