import { Scene } from '../art/scenes';
import { Figures } from '../components/Figures';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { DEFAULT_FINISH, finishForName, type FinishPair } from '../../core/cosmetics/finish-items';
import type { MatchResult } from '../../core/match/match';
import type { Rank } from '../../core/scoring/ranks';
import { emitAudio } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import { Particles } from '../components/Particles';
import { ordinal, signedUsd, upDown, usd } from '../format';
import { RankBar, RankUp, useCountUp } from '../screens/ResultsFx';
import { FinishCanvas, useLanded } from './Finish';
import { BankStage } from './BankStage';
import { VaultStage } from './VaultStage';
import { bankGain } from './vault-plan';
import { noteEnding } from './lastEnding';
import { sceneOf } from './scenes';
import { PotCard } from '../match/Pot';
import { TallyReveal } from './TallyReveal';

const Letters = ({ text }: { text: string }) => <>{[...text].map((ch, i) => <span key={i} style={{ '--i': i } as CSSProperties}>{ch === ' ' ? '\u00a0' : ch}</span>)}</>;

/** Who took first place, with their own win animation. Skipped when that is you: your own moment follows. */
function WinnerMoment({ result: r, onDone }: { result: MatchResult; onDone: () => void }) {
  const team = r.player.teamPlacement ? r.teams.find((t) => t.placement === 1) : undefined;
  // For a team, its best trader stands in the light.
  const who = [...r.competitors].filter((c) => !team || c.teamId === team.teamId).sort((a, b) => a.placement - b.placement)[0];
  const id = (who.isBot ? finishForName(who.name) : who.finish ?? DEFAULT_FINISH).win;
  const landed = useLanded('win', id);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => { const t = setTimeout(() => done.current(), sceneOf('win', id).hit * 1000 + 2300); return () => clearTimeout(t); }, [id]);
  useEffect(() => { if (landed) emitAudio('results.lp.total'); }, [landed]);
  const money = team ? r.competitors.filter((c) => c.teamId === team.teamId).reduce((a, c) => a + c.metrics.finalEquity - c.metrics.startingCapital, 0) : who.metrics.finalEquity - who.metrics.startingCapital;
  return (
    <>
      <FinishCanvas kind="win" id={id} code={avatarOf(who)} />
      <div className={`fin-text ${landed ? 'in' : ''}`} style={{ '--fin': sceneOf('win', id).color } as CSSProperties} data-testid="winner">
        <div className="caps">First place</div>
        <h1 className="name">{team ? team.name : who.name}</h1>
        <div className="fin-sub mono">{r.pot ? `takes the ${usd(r.pot.size, 0)} pot` : signedUsd(money)}{team && <span> · best trader {who.name}</span>}</div>
      </div>
    </>
  );
}

/**
 * Full-screen reveal after a match: the final tally, the winner, then your own victory or defeat with your animation, your
 * numbers, your earnings going into the Seasonal Bank and, after a promotion, the new rank. Click or any key skips ahead. `calm` goes straight to a still outcome.
 */
export function RevealSequence(props: {
  result: MatchResult; finish: FinishPair; art: (tier: Rank['tier'], size: number, division?: number | null) => ReactNode; rankBefore: Rank; rankAfter: Rank; promoted: boolean; demoted: boolean;
  calm?: boolean; onOutcome: () => void; onDone: () => void; bankBefore?: number; bankAfter?: number; online?: boolean;
}) {
  const { result: r } = props;
  const pl = r.player, boss = r.mode === 'boss' ? r.boss ?? null : null;
  const kind = r.victory ? 'win' : 'loss', id = props.finish[kind], scene = sceneOf(kind, id);
  const tally = !props.calm && !r.forfeited && !r.midMatch && r.competitors.length > 1;
  const winner = tally && !boss && (pl.teamPlacement ? pl.teamPlacement > 1 : pl.placement > 1);
  const [stage, setStage] = useState<'tally' | 'winner' | 'outcome' | 'rank' | 'bank' | 'vault'>(tally ? 'tally' : 'outcome');
  const [step, setStep] = useState(0);
  /** Autopilot profits go into the bank at half: shown on its own, last, so it never looks like part of the result. */
  const halved = !!r.autopilotCut;
  const [bankEnd, setBankEnd] = useState(false);
  /** What the vault takes in. Nothing to show after a loss, in an unranked mode, or with calm effects. */
  const gain = props.calm ? 0 : bankGain(r, props.bankBefore, props.bankAfter);
  const [vaultEnd, setVaultEnd] = useState(false);
  // What this ending showed, for Settings: a missing safe can then be explained afterwards.
  const safe = useRef(false); if (stage === 'vault') safe.current = true;
  useEffect(() => () => noteEnding({ mode: r.mode ?? 'ranked', online: !!props.online, calm: !!props.calm, before: props.bankBefore, after: props.bankAfter, gain, safe: safe.current }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const me = useMemo(() => avatarOf(r.competitors.find((c) => c.isPlayer) ?? { name: pl.name }), [r]); // eslint-disable-line react-hooks/exhaustive-deps
  const outcome = useRef(props.onOutcome), done = useRef(props.onDone);
  outcome.current = props.onOutcome; done.current = props.onDone;
  const hit = props.calm ? 0 : scene.hit * 1000;
  useEffect(() => {
    if (stage !== 'outcome') return;
    // The sound and the title wait for the animation to land.
    const ts = [setTimeout(() => outcome.current(), hit), ...[0, 900, 1700, 2600, 4400].map((ms, i) => setTimeout(() => setStep((s) => Math.max(s, i + 1)), hit + ms))];
    return () => ts.forEach(clearTimeout);
  }, [stage, hit]);
  /** After the outcome, in this order, whatever applies: the Autopilot's half, the vault, the new rank. */
  const later = [halved && 'bank', gain > 0 && 'vault', props.promoted && !props.calm && 'rank'].filter(Boolean) as Array<'bank' | 'vault' | 'rank'>;
  const leave = () => { const next = later[later.indexOf(stage as 'bank') + 1]; if (next) setStage(next); else done.current(); };
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  useEffect(() => {
    if (step < 5 || stage === 'bank' || stage === 'vault') return;
    const t = setTimeout(() => leaveRef.current(), stage === 'rank' ? 4200 : props.promoted && !props.calm && !gain ? 1200 : gain ? 2400 : 4000);
    return () => clearTimeout(t);
  }, [step, stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const advance = () => (stage === 'bank' ? (bankEnd ? leave() : setBankEnd(true)) : stage === 'vault' ? (vaultEnd ? leave() : setVaultEnd(true)) : stage === 'tally' || stage === 'winner' ? setStage('outcome') : step < 5 ? setStep(5) : leave());
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.repeat) return; e.preventDefault(); advance(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const profit = pl.metrics.finalEquity - pl.metrics.startingCapital;
  const all = step >= 5;
  const place = useCountUp(pl.placement, { play: step >= 2, ms: 700, from: r.competitors.length });
  const money = useCountUp(profit, { play: step >= 3, ms: 1200 });
  const lp = useCountUp(pl.lp.total, { play: step >= 4, ms: 1000 });
  if (stage !== 'outcome') {
    return (
      <div className="outcome unknown" onClick={advance} data-testid="outcome">
        {!props.calm && stage !== 'winner' && !document.documentElement.classList.contains('mobile') && <Scene id="stadium" quiet={false} tint={stage === 'tally' ? undefined : 'var(--gold)'} />}
        {stage === 'tally' && <><Particles count={40} /><TallyReveal result={r} onDone={() => setStage(winner ? 'winner' : 'outcome')} /></>}
        {stage === 'winner' && <WinnerMoment result={r} onDone={() => setStage('outcome')} />}
        {stage === 'rank' && <><Particles count={50} /><div className="outcome-inner"><RankUp before={props.rankBefore} after={props.rankAfter} art={props.art} /></div></>}
        {stage === 'bank' && <BankStage result={r} bankBefore={props.bankBefore} bankAfter={props.bankAfter} calm={props.calm} skip={bankEnd} vault={gain > 0} onDone={leave} />}
        {stage === 'vault' && <VaultStage gain={gain} before={props.bankBefore ?? 0} after={props.bankAfter ?? 0} skip={vaultEnd} onDone={leave} />}
        <div className="startup-skip rv-hint">{later[later.length - 1] === stage && (stage === 'rank' || (stage === 'bank' && bankEnd) || (stage === 'vault' && vaultEnd)) ? 'Click or press any key to see your match review' : 'Click or press any key to skip'}</div>
      </div>
    );
  }
  const ranked = (r.mode ?? 'ranked') === 'ranked';
  const title = r.victory ? 'Victory' : 'Defeat';
  const met = boss?.checks.filter((c) => c.met).length ?? 0;
  return (
    <div className={`outcome fin ${r.victory ? 'victory' : 'defeat'} rv-step-${step} ${props.calm ? 'calm' : ''}`} style={{ '--fin': scene.color } as CSSProperties} onClick={advance} data-testid="outcome" data-finish={`${kind}:${id}`}>
      {props.calm ? <div className="fin-still"><Avatar code={me} size={200} /></div> : <FinishCanvas key="mine" kind={kind} id={id} code={me} />}
      <div className={`fin-text ${step >= 1 ? 'in' : ''}`}>
        <h1 aria-label={title}><Letters text={title} /></h1>
        <div className="rv-row">
          {boss ? (
            <div className={`rv-card ${step >= 2 ? 'in' : ''}`}>
              <div className="caps">{boss.name}</div>
              <div className="rv-big mono">{met} / {boss.checks.length}</div>
              <div className="rv-sub">{boss.won ? `Beaten. Trophy: ${boss.trophy}` : 'objectives met'}</div>
            </div>
          ) : (
            <div className={`rv-card ${step >= 2 ? 'in' : ''}`}>
              <div className="caps">Your place</div>
              <div className="rv-big mono"><Figures text={ordinal(Math.round(all ? pl.placement : place))} /></div>
              <div className="rv-sub">of {r.competitors.length}{pl.teamPlacement ? ` · team ${ordinal(pl.teamPlacement)}` : ''}</div>
            </div>
          )}
          <div className={`rv-card ${step >= 3 ? 'in' : ''}`}>
            <div className="caps">{r.pot ? 'Match profit' : 'Profit'}</div>
            <div className={`rv-big mono ${profit > 0 ? 'up' : profit < 0 ? 'down' : ''}`} style={{ minWidth: `${signedUsd(profit).length * 0.56}em` }}><Figures text={signedUsd(all ? profit : money)} /></div>
            <div className="rv-sub">{upDown(pl.metrics.netReturn)} on {usd(pl.metrics.startingCapital, 0)}</div>
            {props.bankAfter !== undefined && !halved && !gain && (ranked || r.mode === 'casual' || r.mode === 'standing') && <div className="rv-bank"><span className="caps faint">Season bank</span> <b className={`mono ${props.bankAfter > 0 ? 'up' : props.bankAfter < 0 ? 'down' : ''}`}>{signedUsd(all || step >= 4 ? props.bankAfter : (props.bankBefore ?? 0) + (step >= 3 ? money : 0))}</b></div>}
          </div>
          {r.pot && <PotCard result={r} on={step >= 4} bankAfter={gain ? undefined : props.bankAfter} />}
          {ranked && (
            <div className={`rv-card ${step >= 4 ? 'in' : ''}`}>
              <div className="caps">League Points</div>
              <div className={`rv-big mono ${pl.lp.total >= 0 ? 'lp-pos' : 'lp-neg'}`}><Figures text={`${pl.lp.total >= 0 ? '+' : '−'}${Math.abs(Math.round(all ? pl.lp.total : lp))} LP`} /></div>
              <RankBar before={props.rankBefore} after={props.rankAfter} promoted={props.promoted} demoted={props.demoted} play={step >= 4} still={false} />
            </div>
          )}
        </div>
      </div>
      <div className={`startup-skip rv-hint ${all ? 'ready' : ''}`}>{all ? (later.length ? 'Click or press any key to go on' : 'Click or press any key to see your match review') : 'Click or press any key to skip'}</div>
    </div>
  );
}
