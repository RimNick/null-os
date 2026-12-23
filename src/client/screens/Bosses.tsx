import { Icon } from '../components/Icon';
import { useState } from 'react';
import { BOSSES, type BossDef } from '../../core/boss/bosses';
import { describeCheck } from '../../core/boss/objective';
import type { MatchLengthPreset } from '../../core/config';
import { BossFace, BossTrophy } from '../boss/BossFigure';
import { BossScene } from '../boss/BossScene';
import { upDown } from '../format';
import type { BossRecords } from '../state/bosses';
import './bosses.css';

/**
 * BOSS BATTLES. Eight scripted market conditions on the practice market, each with an objective.
 * You fight alone (Kevin brings his own portfolio). No LP, rank or Seasonal Bank: a win earns the boss's trophy.
 */
export function BossesScreen(props: { records: BossRecords; still: boolean; onFight: (boss: BossDef, preset: MatchLengthPreset) => void }) {
  const [preset, setPreset] = useState<MatchLengthPreset>('standard');
  const won = (b: BossDef) => (props.records[b.id]?.wins ?? 0) > 0;
  const [id, setId] = useState(() => (BOSSES.find((b) => !won(b)) ?? BOSSES[0]).id);
  const b = BOSSES.find((x) => x.id === id)!;
  const rec = props.records[b.id];
  const beaten = BOSSES.filter(won).length;
  return (
    <div className="bs" style={{ ['--bc' as string]: b.color }} data-testid="bosses">
      <BossScene key={b.id} id={b.id} still={props.still} />
      <div className="bs-ui">
        <section className="bs-info" key={b.id}>
          <span className="bs-tag">{b.tagline}</span>
          <h1>{b.name}</h1>
          <p>{b.description}</p>
          <div className="bs-diff"><span>Difficulty</span><span className="bb-pips" aria-label={`${b.difficulty} of 5`}>{[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= b.difficulty ? 'on' : ''} />)}</span></div>
          <h2>To win</h2>
          <ul>{b.checks.map((c, k) => <li key={k}>{describeCheck(c)}</li>)}</ul>
          <h2>Tip</h2>
          <p className="bs-tip">{b.tip}</p>
        </section>
        <aside className="bs-side" key={`s${b.id}`}>
          <BossTrophy id={b.id} won={won(b)} />
          <span className="bs-tname">{b.trophy}</span>
          <span className={`bs-tstate ${won(b) ? 'won' : ''}`}>{won(b) ? 'Trophy won' : 'Win the fight to claim it'}</span>
          <dl>
            <div><dt>Your record</dt><dd>{rec ? `${rec.wins} of ${rec.attempts} won` : 'Not fought yet'}</dd></div>
            <div><dt>Best result</dt><dd>{rec && rec.bestReturn !== null ? upDown(rec.bestReturn) : 'None yet'}</dd></div>
          </dl>
          <div className="seg" role="radiogroup" aria-label="Battle length">
            <button className={preset === 'standard' ? 'on' : ''} onClick={() => setPreset('standard')} data-testid="boss-standard">Standard 15:00</button>
            <button className={preset === 'blitz' ? 'on' : ''} onClick={() => setPreset('blitz')} data-testid="boss-blitz">Blitz 5:00</button>
          </div>
          <button className="btn primary big bs-fight" onClick={() => props.onFight(b, preset)} data-testid={`fight-${b.id}`}>{won(b) ? 'Fight again' : 'Fight'}</button>
        </aside>
      </div>
      <div className="bs-dock">
        <div className="bs-dock-in">
          <div className="bs-tally"><b>{beaten}<i>/{BOSSES.length}</i></b><span>trophies</span></div>
          <div className="bs-roster" role="radiogroup" aria-label="Choose a boss">
            {BOSSES.map((x) => (
              <button key={x.id} role="radio" aria-checked={x.id === id} className={`${x.id === id ? 'on' : ''} ${won(x) ? 'won' : ''}`} style={{ ['--bc' as string]: x.color }} onClick={() => setId(x.id)} data-testid={`boss-${x.id}`}>
                <BossFace id={x.id} /><b>{x.name}</b>{won(x) && <span className="bs-won" aria-label="Beaten"><Icon name="trophy" size={14} /></span>}
              </button>
            ))}
          </div>
        </div>
        <p>Practice market and fictional news, with $10,000 of virtual capital. Your rank and Seasonal Bank are never at stake.</p>
      </div>
    </div>
  );
}
