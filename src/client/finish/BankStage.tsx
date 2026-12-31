import { Figures } from '../components/Figures';
import { useEffect, useRef, useState } from 'react';
import { bankedProfit, type MatchResult } from '../../core/match/match';
import { BANK_RULES } from '../../core/season/season';
import { emitAudio } from '../audio/hooks';
import { sparks } from '../components/sparks';
import { signedUsd } from '../format';
import { useCountUp } from '../screens/ResultsFx';

/** When each part happens, in milliseconds. */
const AT = { slam: 1700, drop: 2050, bank: 3100, vault: 4300, done: 6400 };
const tone = (n: number) => (n > 0 ? 'up' : n < 0 ? 'down' : '');

/**
 * What a match the Autopilot helped to win puts into the Seasonal Bank: the full earnings first, then the stamp comes
 * down on the Autopilot's part and the number falls to what is banked. The match result itself never changes.
 * `skip` jumps to the end state; `calm` shows the same steps without the slam. With `vault` the bank itself is left out:
 * the money goes into it in the next stage.
 */
export function BankStage({ result: r, bankBefore, bankAfter, calm, skip, vault, onDone }: { result: MatchResult; bankBefore?: number; bankAfter?: number; calm?: boolean; skip: boolean; vault?: boolean; onDone: () => void }) {
  const total = Math.round((r.player.metrics.finalEquity - r.player.metrics.startingCapital) * 100) / 100, banked = bankedProfit(r);
  const pilot = r.autopilotProfit ?? 0, own = Math.round((total - pilot) * 100) / 100, cut = r.autopilotCut ?? 0;
  // With your own profit beside it, the stamp lands on the Autopilot's line. Otherwise it lands on the whole amount.
  const split = own > 0, off = `−${Math.round((1 - BANK_RULES.autopilotShare) * 100)}%`;
  const [step, setStep] = useState(0);
  const stamp = useRef<HTMLElement>(null), done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const ts = [setTimeout(() => setStep((s) => Math.max(s, 1)), AT.slam), setTimeout(() => setStep((s) => Math.max(s, 2)), AT.drop), setTimeout(() => setStep((s) => Math.max(s, 3)), AT.bank), setTimeout(() => done.current(), vault ? AT.vault : AT.done)];
    return () => ts.forEach(clearTimeout);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (skip) setStep(3); }, [skip]);
  useEffect(() => {
    if (step !== 1) return;
    emitAudio('moment.stop');
    if (calm || !stamp.current) return;
    const el = stamp.current, t = setTimeout(() => sparks(el, 'var(--sell)', 26, 150), 130);
    return () => clearTimeout(t);
  }, [step, calm]);
  useEffect(() => { if (step === 3 && !vault) emitAudio('results.lp.total'); }, [step, vault]);
  const full = useCountUp(total, { ms: 1100, still: skip }), fall = useCountUp(banked, { play: step >= 2, ms: 800, from: total, still: skip });
  const part = useCountUp(pilot - cut, { play: step >= 2, ms: 800, from: pilot, still: skip });
  const bank = useCountUp(bankAfter ?? 0, { play: step >= 3, ms: 1000, from: bankBefore ?? 0, still: skip });
  const mark = <i ref={stamp} className="bks-stamp" aria-label={`${off} on Autopilot profits`}>{off}</i>;
  return (
    <div className={`bks ${step >= 1 ? 'hit' : ''} ${step >= 2 ? 'cut' : ''} ${calm ? 'calm' : ''} ${skip ? 'skip' : ''}`} data-testid="bank-stage">
      <div className="bks-inner">
        <div className="caps">{step >= 2 ? 'Into your Seasonal Bank' : 'You earned'}</div>
        <div className={`bks-total mono ${tone(step >= 2 ? banked : total)}`}><Figures text={signedUsd(step >= 2 ? fall : full)} />{!split && step >= 1 && mark}</div>
        {split && (
          <dl className="bks-parts">
            <div><dt>{r.player.bounty ? 'Your trades and bounties' : 'Your trades'}</dt><dd className={`mono ${tone(own)}`}>{signedUsd(own)}</dd></div>
            <div className="ap"><dt>Autopilot</dt><dd className="mono up">{signedUsd(step >= 2 ? part : pilot)}{step >= 1 && mark}</dd></div>
          </dl>
        )}
        <p className="bks-why">Autopilot profits count half. Your result and place stay the same.</p>
        {bankAfter !== undefined && !vault && <div className={`bks-bank ${step >= 3 ? 'in' : ''}`}><span>Seasonal Bank</span><b className={`mono ${tone(bankAfter)}`}><Figures text={signedUsd(bank)} /></b></div>}
      </div>
    </div>
  );
}
