import type { LocalMatch } from '../../core/match/match';

/**
 * Intelligence Network (subset). Observations computed ONLY from revealed data.
 * They are descriptions with evidence, never predictions. Departments not yet
 * implemented are listed explicitly as unavailable.
 */
export type Observation = { dept: string; role: string; title: string; evidence: string; explanation: string };

export const DEPARTMENTS: Array<{ dept: string; role: string; implemented: boolean }> = [
  { dept: 'ORACLE', role: 'Market trends', implemented: true },
  { dept: 'ECHO', role: 'Unusual activity', implemented: true },
  { dept: 'HUNTER', role: 'Potential setups', implemented: false },
  { dept: 'SENTINEL', role: 'Portfolio risk', implemented: true },
  { dept: 'PHANTOM', role: 'Manipulation indicators', implemented: false },
  { dept: 'FORESIGHT', role: 'Scenario analysis', implemented: false },
  { dept: 'CORTEX', role: 'Strategy performance', implemented: false },
  { dept: 'GENESIS', role: 'Emerging assets', implemented: false },
  { dept: 'VELOCITY', role: 'Momentum', implemented: true },
  { dept: 'ATLAS', role: 'Market relationships', implemented: true },
  { dept: 'REAPER', role: 'Threats', implemented: false },
  { dept: 'NEXUS', role: 'Intelligence synthesis', implemented: false },
];

const p = (x: number) => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(2)}%`;

export function observe(match: LocalMatch, symbol: string): Observation[] {
  const m = match.market;
  const out: Observation[] = [];
  const hour = Math.round(3600 / m.config.tickSeconds);
  const btc = m.recentPrices('BTC', hour + 1);
  if (btc.length > 10) {
    const ch = btc[btc.length - 1] / btc[0] - 1;
    out.push({ dept: 'ORACLE', role: 'Market trends', title: `BTC ${Math.abs(ch) < 0.003 ? 'range-bound' : ch > 0 ? 'higher' : 'lower'} over the last hour`, evidence: `BTC change over 60 simulated minutes: ${p(ch)}.`, explanation: 'Describes what has happened. It does not indicate what happens next.' });
  }
  const liquid = m.assets.filter((a) => a.tier <= 3);
  const moves = liquid.map((a) => ({ s: a.symbol, r: m.stats(a.symbol).change1h })).sort((a, b) => Math.abs(b.r) - Math.abs(a.r)).slice(0, 3);
  out.push({ dept: 'VELOCITY', role: 'Momentum', title: `Largest 1h moves: ${moves.map((x) => x.s).join(', ')}`, evidence: moves.map((x) => `${x.s} ${p(x.r)}`).join(' · '), explanation: 'Momentum can continue or reverse; past movement is not a signal on its own.' });
  const unusual = m.assets
    .map((a) => {
      const v = m.candles(a.symbol, 300, 13);
      if (v.length < 13) return null;
      const last = v[v.length - 1].volume;
      const avg = v.slice(0, -1).reduce((s, c) => s + c.volume, 0) / (v.length - 1);
      return { s: a.symbol, k: last / avg };
    })
    .filter((x): x is { s: string; k: number } => !!x && x.k > 2.5)
    .sort((a, b) => b.k - a.k)
    .slice(0, 3);
  out.push(unusual.length
    ? { dept: 'ECHO', role: 'Unusual activity', title: `Elevated volume: ${unusual.map((u) => u.s).join(', ')}`, evidence: unusual.map((u) => `${u.s} ${u.k.toFixed(1)}× its recent 5-minute average`).join(' · '), explanation: 'Volume spikes show attention, not direction.' }
    : { dept: 'ECHO', role: 'Unusual activity', title: 'No unusual volume detected', evidence: 'No asset traded above 2.5× its recent 5-minute average.', explanation: 'Threshold is a prototype default.' });
  const a = match.player.account;
  const eq = a.equity();
  const pos = a.openPositions();
  if (pos.length) {
    const biggest = pos.map((x) => ({ s: x.symbol, v: x.quantity * m.quote(x.symbol).bid })).sort((x, y) => y.v - x.v)[0];
    const unprotected = pos.filter((x) => !a.openOrders().some((o) => o.symbol === x.symbol && o.type === 'stop_loss')).map((x) => x.symbol);
    out.push({ dept: 'SENTINEL', role: 'Portfolio risk', title: `Largest position ${biggest.s} at ${((biggest.v / eq) * 100).toFixed(0)}% of equity`, evidence: `${pos.length} open position(s). ${unprotected.length ? `No stop-loss on: ${unprotected.join(', ')}.` : 'All positions have a stop-loss.'} Cash ${((a.cash / eq) * 100).toFixed(0)}%.`, explanation: 'Concentration and unprotected positions increase exposure to sudden moves.' });
  } else {
    out.push({ dept: 'SENTINEL', role: 'Portfolio risk', title: 'No open exposure', evidence: `Portfolio is ${((a.cash / Math.max(eq, 1)) * 100).toFixed(0)}% cash.`, explanation: 'Idle capital carries no market risk and earns no return.' });
  }
  if (symbol !== 'BTC') {
    const x = m.recentPrices(symbol, hour + 1), y = m.recentPrices('BTC', hour + 1);
    const rx = x.slice(1).map((v, i) => Math.log(v / x[i])), ry = y.slice(1).map((v, i) => Math.log(v / y[i]));
    const n = Math.min(rx.length, ry.length);
    if (n > 20) {
      const mx = rx.reduce((s, v) => s + v, 0) / n, my = ry.reduce((s, v) => s + v, 0) / n;
      let c = 0, vx = 0, vy = 0;
      for (let i = 0; i < n; i++) { c += (rx[i] - mx) * (ry[i] - my); vx += (rx[i] - mx) ** 2; vy += (ry[i] - my) ** 2; }
      const corr = c / Math.sqrt(vx * vy);
      out.push({ dept: 'ATLAS', role: 'Market relationships', title: `${symbol} correlation with BTC: ${corr.toFixed(2)}`, evidence: `Computed from ${n} tick returns over the last simulated hour.`, explanation: 'High correlation means the asset has recently moved with the broad market.' });
    }
  }
  return out;
}
