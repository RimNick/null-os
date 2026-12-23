import { Icon } from '../components/Icon';
import { useState } from 'react';
import { BOSSES, type BossDef } from '../../core/boss/bosses';
import { describeCheck } from '../../core/boss/objective';
import type { MatchLengthPreset } from '../../core/config';
import { PageHead } from '../components/Spark';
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
  const [open, setOpen] = useState<string | null>(null);
  const beaten = BOSSES.filter((b) => (props.records[b.id]?.wins ?? 0) > 0).length;
  return (
    <div className="page bosses" data-testid="bosses">
      <PageHead eyebrow="You against the market" title="Boss Battles"
        sub="Each boss is a market condition built to test one skill. Meet its objective to win its trophy. Practice market: simulated prices and fictional news. No LP, and your rank and Seasonal Bank never change.">
        <div className="bb-head">
          <div className="bb-count"><b className="mono">{beaten}</b><span className="faint">of {BOSSES.length} trophies</span></div>
          <div className="seg" role="radiogroup" aria-label="Battle length">
            <button className={preset === 'standard' ? 'on' : ''} onClick={() => setPreset('standard')} data-testid="boss-standard">Standard 15:00</button>
            <button className={preset === 'blitz' ? 'on' : ''} onClick={() => setPreset('blitz')} data-testid="boss-blitz">Blitz 5:00</button>
          </div>
        </div>
      </PageHead>
      <div className="bb-grid">
        {BOSSES.map((b, i) => {
          const rec = props.records[b.id];
          const won = (rec?.wins ?? 0) > 0;
          return (
            <article key={b.id} className={`bb-card rise ${won ? 'won' : ''} ${open === b.id ? 'open' : ''}`} style={{ ['--bc' as string]: b.color, ['--i' as string]: i }} data-testid={`boss-${b.id}`}>
              <div className="bb-top">
                <span className="caps bb-tag">{b.tagline}</span>
                <span className="bb-pips" title={`Difficulty ${b.difficulty} of 5`} aria-label={`Difficulty ${b.difficulty} of 5`}>
                  {[1, 2, 3, 4, 5].map((n) => <i key={n} className={n <= b.difficulty ? 'on' : ''} />)}
                </span>
              </div>
              <h2>{b.name}</h2>
              <p className="bb-desc">{b.description}</p>
              <BossLine id={b.id} color={b.color} />
              <div className="bb-goal">
                <div className="caps faint">To win</div>
                <ul>{b.checks.map((c, k) => <li key={k}>{describeCheck(c)}</li>)}</ul>
              </div>
              {open === b.id && <p className="bb-tip"><span className="caps faint">Tip</span> {b.tip}</p>}
              <div className="bb-foot">
                <div className={`bb-trophy ${won ? 'on' : ''}`} title={won ? `Won ${new Date(rec!.firstWinAt!).toLocaleDateString('en-GB')}` : 'Beat this boss to earn it'}>
                  <span aria-hidden><Icon name={won ? 'trophy' : 'lock'} size={18} /></span>
                  <div><span className="caps faint">Trophy</span><b>{b.trophy}</b></div>
                </div>
                <div className="bb-rec faint">{rec ? `${rec.wins}/${rec.attempts} won${rec.bestReturn !== null ? ` · best ${upDown(rec.bestReturn)}` : ''}` : 'Not fought yet'}</div>
              </div>
              <div className="bb-actions">
                <button className="btn ghost small" onClick={() => setOpen(open === b.id ? null : b.id)}>{open === b.id ? 'Hide tip' : 'Tip'}</button>
                <button className="btn primary" onClick={() => props.onFight(b, preset)} data-testid={`fight-${b.id}`}>{won ? 'Fight again' : 'Fight'}</button>
              </div>
            </article>
          );
        })}
      </div>
      <p className="faint bb-note">Every boss runs on the simulated practice market, with the same $10,000 of virtual capital and the same tools as any match. Where and when each boss strikes shifts a little every time. Balancing values are proposals for playtesting.</p>
    </div>
  );
}
