// Temporary: a scripted online player for screenshots (not committed).
import { NetClient } from './src/client/net/connection';
import { RemoteMatch } from './src/client/net/RemoteMatch';

const net = new NetClient('ws://127.0.0.1:8787/ws', { name: 'Atlas_Kai', rank: 'Gold II', session: process.env.SESS });
let match: RemoteMatch | null = null;
net.on('welcome', () => { if (!process.env.PARTY) net.send({ t: 'queue', format: 'solo', preset: 'standard' }); });
net.on('partyInvite', (m) => net.send({ t: 'partyAccept', partyId: m.partyId }));
net.on('matchFound', (m) => net.send({ t: 'accept', matchId: m.matchId }));
net.on('matchStart', (m) => { if (!match) { match = new RemoteMatch(net, m); match.skipPrep(); } });
let n = 0;
setInterval(() => {
  if (!match || match.phase !== 'live') return;
  n++;
  const sym = ['BTC', 'ETH', 'SOL'][n % 3];
  match.submitOrder({ clientOrderId: `k-${n}`, symbol: sym, side: n % 4 === 3 ? 'sell' : 'buy', type: 'market', quantity: sym === 'BTC' ? 0.02 : sym === 'ETH' ? 0.3 : 4 });
}, 4000);
net.connect();
