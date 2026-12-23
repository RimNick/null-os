import { Icon } from '../components/Icon';
import { useState } from 'react';
import { BOSSES, type BossDef } from '../../core/boss/bosses';
import { describeCheck } from '../../core/boss/objective';
import type { MatchLengthPreset } from '../../core/config';
import { BossLine } from '../components/art';
import { upDown } from '../format';
import type { BossRecords } from '../state/bosses';
import './bosses.css';

/**
 * BOSS BATTLES. Eight scripted market conditions on the practice market, each with an objective.
 * You fight alone (Kevin brings his own portfolio). No LP, rank or Seasonal Bank: a win earns the boss's trophy.
 */
export function BossesScreen(props: { records: BossRecords; onFight: (boss: BossDef, preset: MatchLengthPreset) => void }) {
  const [preset, setPreset] = useState<MatchLengthPreset>('standard');
  const won = (b: BossDef) => (props.records[b.id]?.wins ?? 0) > 0;
  const [id, setId] = useState(() => (BOSSES.find((b) => !won(b)) ?? BOSSES[0]).id);
  const b = BOSSES.find((x) => x.id === id)!;
  const rec = props.records[b.id];
  const beaten = BOSSES.filter(won).length;
  return (
    <div className="page bosses" data-testid="bosses">
      <header className="section-head"><div><h1>Boss Battles</h1><p>Eight market conditions, each testing one skill. Your rank and Seasonal Bank are never at stake.</p></div>
        <div className="section-end boss-tally"><Icon name="trophy" size={26} /><b>{beaten}</b><span>of {BOSSES.length} trophies</span></div></header>
      <div className="boss-stage" style={{ ['--bc' as string]: b.color }}>
        <div className="boss-pick" role="radiogroup" aria-label="Choose a boss">
          {BOSSES.map((x) => (
            <button key={x.id} role="radio" aria-checked={x.id === id} className={`boss-tile ${x.id === id ? 'on' : ''} ${won(x) ? 'won' : ''}`} style={{ ['--bc' as string]: x.color }} onClick={() => setId(x.id)} data-testid={`boss-${x.id}`}>
              <BossLine id={x.id} color={x.color} /><b>{x.name}</b>{won(x) && <span className="boss-won"><Icon name="trophy" size={16} /></span>}
            </button>
          ))}
        </div>
        <section className="boss-show" key={b.id}>
          <div className="boss-art"><BossLine id={b.id} color={b.color} /></div>
          <div className="boss-info">
            <span className="boss-tagline">{b.tagline}</span>
            <h2>{b.name}</h2>
            <p>{b.description}</p>
            <div className="boss-cols">
              <div><h3>To win</h3><ul>{b.checks.map((c, k) => <li key={k}>{describeCheck(c)}</li>)}</ul></div>
              <div><h3>Tip</h3><p>{b.tip}</p></div>
            </div>
          </div>
          <footer>
            <dl>
              <div><dt>Difficulty</dt><dd className="bb-pips" aria-label={`${b.difficulty} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= b.difficulty ? 'on' : ''} />)}</dd></div>
              <div><dt>Trophy</dt><dd className={won(b) ? 'gold' : ''}><Icon name={won(b) ? 'trophy' : 'lock'} size={16} />{b.trophy}</dd></div>
              <div><dt>Your record</dt><dd>{rec ? `${rec.wins} of ${rec.attempts} won${rec.bestReturn !== null ? `, best ${upDown(rec.bestReturn)}` : ''}` : 'Not fought yet'}</dd></div>
            </dl>
            <div className="seg" role="radiogroup" aria-label="Battle length">
              <button className={preset === 'standard' ? 'on' : ''} onClick={() => setPreset('standard')} data-testid="boss-standard">Standard 15:00</button>
              <button className={preset === 'blitz' ? 'on' : ''} onClick={() => setPreset('blitz')} data-testid="boss-blitz">Blitz 5:00</button>
            </div>
            <button className="btn primary big" onClick={() => props.onFight(b, preset)} data-testid={`fight-${b.id}`}>{won(b) ? 'Fight again' : 'Fight'}</button>
          </footer>
        </section>
      </div>
      <p className="page-note">Simulated practice market and fictional news, with $10,000 of virtual capital. Where and when a boss strikes shifts a little every time.</p>
    </div>
  );
}
