import { useEffect, useRef, useState } from 'react';
import { beats, type ReplayClip } from '../../core/scoring/replay';
import type { Profile } from '../state/profile';
import { Empty } from '../components/Empty';
import { signedPct, signedUsd } from '../format';
import { positionTag } from '../match/tradeWords';
import { drawReplay, fontsReady, heldFor, modeName, type Who } from './draw';
import { ReplayPlayer, useWho } from './ReplayPlayer';
import { removeReplay, useReplays } from './store';
import './replay.css';

/** The moment of the sale, as a still. */
function Still({ clip, who }: { clip: ReplayClip; who: Who }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let on = true; void fontsReady().then(() => { if (on && ref.current) drawReplay(ref.current.getContext('2d', { alpha: false })!, clip, who, beats(clip).sell + 1.2); }); return () => { on = false; }; }, [clip, who.name, who.portrait]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} width={960} height={540} aria-hidden />;
}

/** Your best trades as clips: on the Profile page of the PC and the phone. */
export function BestTrades({ profile, still, phone, onPlay }: { profile: Profile; still?: boolean; phone?: boolean; onPlay?: () => void }) {
  const clips = useReplays(), who = useWho(profile);
  const [open, setOpen] = useState<ReplayClip | null>(null);
  if (!clips.length) return phone
    ? <p className="m-empty">Your best trades from now on land here as clips you can watch and share.</p>
    : <div className="me-empty tall"><Empty icon="chart" title="No clips yet" action={onPlay && <button className="btn primary big" onClick={onPlay}>Play a match</button>}>Make a profit on a trade in any match, Casual included. When the match ends, your best trades land here as clips you can watch, save and share.</Empty></div>;
  return (
    <>
      <div className={`bt-grid ${phone ? 'phone' : ''}`} data-testid="best-trades">
        {clips.map((c, i) => (
          <article key={c.id}>
            <button className="bt-watch" onClick={() => setOpen(c)} aria-label={`Watch ${c.symbol}, ${signedUsd(c.pnl)}`}><Still clip={c} who={who} /><span>Watch</span></button>
            <div className="bt-facts">
              <b>{i + 1}. {c.symbol}{positionTag(c) ? ` ${positionTag(c)}` : ''}</b><b className="mono up">{signedUsd(c.pnl)}</b>
              <span>{modeName(c.mode)}, {c.pilot ? 'Autopilot, ' : ''}held {heldFor(c)}</span><span className="mono">{signedPct(c.ret, 1)}</span>
            </div>
            <button className="bt-x" onClick={() => removeReplay(c.id)} aria-label={`Remove the ${c.symbol} clip`} title="Remove this clip">×</button>
          </article>
        ))}
      </div>
      {open && <ReplayPlayer clip={open} profile={profile} still={still} phone={phone} onClose={() => setOpen(null)} />}
    </>
  );
}

/** "Watch the replay" on the results. */
export function ReplayButton({ clip, profile, still, phone, className = 'btn primary rp-open' }: { clip: ReplayClip; profile: Profile; still?: boolean; phone?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return <><button className={className} onClick={() => setOpen(true)} data-testid="watch-replay">Watch replay</button>{open && <ReplayPlayer clip={clip} profile={profile} still={still} phone={phone} onClose={() => setOpen(false)} />}</>;
}
