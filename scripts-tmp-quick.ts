// Temporary: play one quick online match as NickTest so the account has a real history entry (not committed).
import { NetClient } from './src/client/net/connection';
import { RemoteMatch } from './src/client/net/RemoteMatch';

const r = await fetch('http://127.0.0.1:8787/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: 'NickTest', password: 'example-pass-1' }) });
const { token } = await r.json();
const net = new NetClient('ws://127.0.0.1:8787/ws', { name: 'NickTest', rank: 'Gold II', session: token });
let match: RemoteMatch | null = null;
net.on('welcome', () => net.send({ t: 'queue', format: 'solo', preset: process.env.PRESET ?? 'quick' }));
net.on('matchFound', (m) => net.send({ t: 'accept', matchId: m.matchId }));
net.on('matchStart', (m) => { if (!match) { match = new RemoteMatch(net, m); match.skipPrep(); } });
net.on('result', (m) => { console.log('result', m.result.player.placement, m.profit.toFixed(2)); process.exit(0); });
let n = 0;
setInterval(() => {
  if (!match || match.phase !== 'live') return;
  n++;
  match.submitOrder({ clientOrderId: `n-${n}`, symbol: 'ETH', side: n % 3 === 0 ? 'sell' : 'buy', type: 'market', quantity: 0.4 });
}, 700);
net.connect();
