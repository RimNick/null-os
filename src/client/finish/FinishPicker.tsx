import { memo, useEffect, useState, type CSSProperties } from 'react';
import { FINISHES, finishDef, finishHow, finishKey, type FinishKind } from '../../core/cosmetics/finish-items';
import { ACHIEVEMENTS } from '../../core/cosmetics/items';
import { emitAudio } from '../audio/hooks';
import { Icon } from '../components/Icon';
import { myAvatar } from '../state/avatar';
import { myFinish, owns, withFinish } from '../state/cosmetics';
import type { Profile } from '../state/profile';
import { FinishCanvas, useLanded } from './Finish';
import { sceneOf } from './scenes';

/** One frame of an animation, for tiles. */
export const Still = memo(function Still({ kind, id, code }: { kind: FinishKind; id: string; code: string }) {
  return <FinishCanvas kind={kind} id={id} code={code} framing="preview" at={sceneOf(kind, id).still} />;
});

/** Full-screen look at an animation, the way it plays after a match. */
function Theatre({ kind, id, code, onClose }: { kind: FinishKind; id: string; code: string; onClose: () => void }) {
  const landed = useLanded(kind, id);
  useEffect(() => { if (landed) emitAudio(kind === 'win' ? 'results.victory' : 'results.defeat'); }, [landed, kind]);
  useEffect(() => { const k = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); onClose(); }; window.addEventListener('keydown', k, true); return () => window.removeEventListener('keydown', k, true); }, [onClose]);
  const title = kind === 'win' ? 'Victory' : 'Defeat';
  return (
    <div className={`outcome fin theatre ${kind === 'win' ? 'victory' : 'defeat'}`} style={{ '--fin': sceneOf(kind, id).color } as CSSProperties} onClick={onClose} role="dialog" aria-label={`${finishDef(kind, id)?.name} preview`} data-testid="finish-theatre">
      <FinishCanvas kind={kind} id={id} code={code} />
      <div className={`fin-text ${landed ? 'in' : ''}`}><h1 aria-label={title}>{[...title].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch}</span>)}</h1></div>
      <div className="startup-skip">Click or press any key to close</div>
    </div>
  );
}

/** Choose the animations that play on your avatar when you win and when you lose (0.3.38). */
export function FinishPicker({ profile, setProfile, still = false, onBack, initial = 'win' }: { profile: Profile; setProfile: (p: Profile) => void; /** Reduced motion: pictures only. */ still?: boolean; onBack?: () => void; initial?: FinishKind }) {
  const [kind, setKind] = useState<FinishKind>(initial);
  const worn = myFinish(profile), code = myAvatar(profile);
  const [seen, setSeen] = useState<Record<FinishKind, string>>(worn);
  const [full, setFull] = useState(false);
  const id = seen[kind], f = finishDef(kind, id)!, has = owns(profile, finishKey(f)), scene = sceneOf(kind, id);
  const list = FINISHES.filter((x) => x.kind === kind), count = list.filter((x) => owns(profile, finishKey(x))).length;
  const need = ACHIEVEMENTS.find((a) => a.id === f.unlock);
  return (
    <section className="panel fp" data-testid="finish-picker">
      <div className="panel-h">
        <h3>Win and loss animations</h3><span className="faint">They play on your avatar when the result comes up, and other players see your win.</span>
        {onBack && <button className="btn" onClick={onBack}>Back</button>}
      </div>
      <div className="fp-body">
        <div className="fp-stage">
          <div className="fp-screen"><FinishCanvas key={`${kind}:${id}`} kind={kind} id={id} code={code} framing="preview" {...(still ? { at: scene.still } : { loop: scene.hit + 4.6 })} /></div>
          <div className="fp-info">
            <div><b>{f.name}</b><p className="dim">{f.about}</p></div>
            {!has && <p className="fp-need"><Icon name="lock" /> {need ? <>Earn <b>{need.name}</b>: {need.description}</> : finishHow(f)}</p>}
            <div className="fp-act">
              <button className="btn primary" disabled={!has || worn[kind] === id} onClick={() => { emitAudio('cosmetic.equip'); setProfile(withFinish(profile, kind, id)); }} data-testid="finish-use">{worn[kind] === id ? 'In use' : has ? 'Use this' : 'Locked'}</button>
              {!still && <button className="btn" onClick={() => setFull(true)} data-testid="finish-full">Play full screen</button>}
            </div>
          </div>
        </div>
        <div className="fp-list">
          <div className="fp-tabs" role="tablist">
            {(['win', 'loss'] as const).map((k) => <button key={k} role="tab" aria-selected={kind === k} className={kind === k ? 'on' : ''} onClick={() => { emitAudio('ui.navigate'); setKind(k); }} data-testid={`finish-tab-${k}`}>{k === 'win' ? 'When you win' : 'When you lose'}</button>)}
            <span className="faint mono">{count} of {list.length}</span>
          </div>
          <div className="fp-grid">
            {list.map((x) => { const ok = owns(profile, finishKey(x)); return (
              <button key={x.id} className={`fp-tile ${x.id === id ? 'on' : ''} ${ok ? '' : 'locked'}`} onClick={() => setSeen({ ...seen, [kind]: x.id })} aria-pressed={x.id === id} data-testid={`finish-${x.kind}-${x.id}`}>
                <Still kind={kind} id={x.id} code={code} />
                <span><b>{!ok && <Icon name="lock" />}{x.name}</b><small>{worn[kind] === x.id ? 'In use' : ok ? (x.unlock ? 'Unlocked' : 'Free') : ACHIEVEMENTS.find((a) => a.id === x.unlock)?.name ?? finishHow(x)}</small></span>
              </button>); })}
          </div>
        </div>
      </div>
      {full && <Theatre kind={kind} id={id} code={code} onClose={() => setFull(false)} />}
    </section>
  );
}
