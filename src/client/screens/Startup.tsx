import { useEffect, useRef } from 'react';
import { SLASH_A, SLASH_B } from '../components/Logo';
import { emitAudio } from '../audio/hooks';

/**
 * Cinematic startup: irregular electrical flicker on each slash -> restrained glow -> wordmark.
 * ~3.6s on first launch, ~1.3s for returning players, static fade under reduced motion. Skippable.
 */
export function Startup({ returning, reducedMotion, onDone }: { returning: boolean; reducedMotion: boolean; onDone: () => void }) {
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    onDone();
  };
  useEffect(() => {
    const total = reducedMotion ? 700 : returning ? 1300 : 3600;
    emitAudio('startup.flicker');
    const t1 = setTimeout(() => emitAudio('startup.glow'), reducedMotion ? 0 : returning ? 500 : 1550);
    const t2 = setTimeout(() => emitAudio('startup.wordmark'), reducedMotion ? 0 : returning ? 600 : 2100);
    const t3 = setTimeout(finish, total);
    const key = () => finish();
    window.addEventListener('keydown', key);
    return () => { clearTimeout(t1); clearTimeout(t2); clearTimeout(t3); window.removeEventListener('keydown', key); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const cls = reducedMotion ? 'still' : returning ? 'run short' : 'run';
  return (
    <div className={`startup ${cls}`} onClick={finish} role="presentation" data-testid="startup">
      <div className="startup-inner">
        <svg width="168" height="168" viewBox="0 0 128 128" aria-label="NULL">
          <g className="logo-glow"><path d={`${SLASH_A} ${SLASH_B}`} fill="#baff86" /></g>
          <path className="slash a" d={SLASH_A} />
          <path className="slash b" d={SLASH_B} />
        </svg>
        <div className="wordmark">NULL</div>
      </div>
      <div className="startup-skip">Click or press any key to skip</div>
    </div>
  );
}
