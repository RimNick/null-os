import { AUTOPILOT_LEARNED, AUTOPILOT_MODELS, AUTOPILOT_ORDER, type AutopilotChoice, type AutopilotModelKey, type Thought } from '../../core/match/autopilot';
import { describeMemory } from '../../core/match/edge';
import { loadModelMemories } from '../state/local';
import { useState } from 'react';
import { GREED_NAMES, greedOf, type StrategySpec } from '../../core/workshop/strategy';
import type { MatchView } from '../net/view';
import { simTime } from '../format';

/**
 * Autopilot (0.3.16): let one of NULL's trading models trade your account, and read what it is thinking.
 * Casual modes only: Personal Trading and custom lobbies. Ranked and online matches never show it.
 */
export type AutopilotMatch = MatchView & {
  readonly autopilotAllowed: boolean;
  readonly autopilot: { model: { key: string; label: string; blurb: string } } | null;
  readonly thoughts: Thought[];
  setAutopilot(choice: AutopilotChoice | null): boolean;
};

export const hasAutopilot = (m: MatchView): m is AutopilotMatch =>
  'setAutopilot' in m && (m as AutopilotMatch).autopilotAllowed === true;

const RISK: Record<AutopilotModelKey, string> = { conservative: 'Low risk', balanced: 'Medium risk', aggressive: 'High risk', speculative: 'Highest risk' };
const KIND_LABEL: Record<Thought['kind'], string> = { scan: 'Watching', idea: 'Decision', buy: 'Bought', sell: 'Sold', risk: 'Risk', info: 'Autopilot' };

/** Compact card in the right column: on/off state and the latest thought. */
export function AutopilotCard({ match, onOpen }: { match: AutopilotMatch; onOpen: () => void }) {
  const on = match.autopilot;
  const last = match.thoughts[match.thoughts.length - 1];
  return (
    <div className={`panel ap-card ${on ? 'on' : ''}`} data-testid="autopilot-card">
      <div className="ap-card-h">
        <span className="caps">Autopilot</span>
        <b className={on ? 'ap-state on' : 'ap-state'}>{on ? on.model.label : 'Off'}</b>
        <button className="btn ghost sm" onClick={onOpen} data-testid="autopilot-open">{on ? 'See its thinking' : 'Choose a model'}</button>
      </div>
      {on && last && <p className="ap-last dim" title={last.text}>{last.text}</p>}
      {!on && <p className="ap-last faint">Let a trading model trade for you and explain each move. Casual modes only.{pays(match) && ' Its profits go into your Seasonal Bank at half.'}</p>}
    </div>
  );
}

const botLabel = (s: StrategySpec) => { const g = greedOf(s); return g ? GREED_NAMES[g] : 'Your own rules'; };
const pays = (m: MatchView) => m.mode === 'casual' || m.mode === 'standing';
/** Full panel in the bottom tabs: model picker and the thinking feed, newest first. */
export function AutopilotPanel({ match, strategies = [] }: { match: AutopilotMatch; strategies?: StrategySpec[] }) {
  const current = match.autopilot?.model.key ?? null;
  const toggle = (key: string, choice: AutopilotChoice) => match.setAutopilot(current === key ? null : choice);
  const settled = match.phase === 'settled';
  const feed = [...match.thoughts].reverse();
  const [memories] = useState(loadModelMemories);
  const [about, setAbout] = useState<AutopilotModelKey | null>(null);
  const [view, setView] = useState<'thinking' | 'learned'>('thinking');
  const shownL: AutopilotModelKey = about ?? (current && current in AUTOPILOT_MODELS ? (current as AutopilotModelKey) : 'balanced');
  /** A premade model starts from what it learned in this player's earlier matches. */
  const premade = (k: AutopilotModelKey): AutopilotChoice => (memories[k]?.matches ? { model: k, memory: memories[k] } : k);
  return (
    <div className="ap-panel" data-testid="autopilot-panel">
      <div className="ap-models">
        {pays(match) && <p className="faint small-note">Autopilot profits go into your Seasonal Bank at half. Trades you open yourself count in full.</p>}
        {AUTOPILOT_ORDER.map((k) => {
          const m = AUTOPILOT_MODELS[k];
          return (
            <button key={k} className={`ap-model ${current === k ? 'on' : ''}`} disabled={settled} onClick={() => toggle(k, premade(k))} data-testid={`autopilot-${k}`}
              aria-pressed={current === k} title={m.blurb}>
              <span className="ap-model-h"><b>{m.label}</b><span className="faint">{RISK[k]}</span></span>
              <span className="ap-model-go">{current === k ? 'Running · stop' : current ? 'Switch' : 'Turn on'}</span>
            </button>
          );
        })}
        <div className="ap-mine">
          <div className="caps faint">My bots</div>
          {strategies.length === 0 && <span className="faint">None yet. Make one in Workshop and it appears here.</span>}
          {strategies.map((s) => {
            const key = `custom:${s.id}`;
            return (
              <button key={s.id} className={`ap-model mine ${current === key ? 'on' : ''}`} disabled={settled} onClick={() => toggle(key, s)} data-testid="autopilot-custom" aria-pressed={current === key}>
                <span className="ap-model-h"><b>{s.name}</b><span className="faint">{botLabel(s)}</span></span>
                <span className="ap-model-go">{current === key ? 'Running · stop' : current ? 'Switch' : 'Turn on'}</span>
              </button>
            );
          })}
        </div>
        <p className="dim ap-blurb">{match.autopilot ? match.autopilot.model.blurb : 'Pick a model or one of your bots to trade your account for you. Hover a model to see how it trades.'}</p>
        <p className="faint ap-note">
          Paper trading. Casual, Personal Trading, custom lobbies and bot matches only, never ranked. It trades your account with the same fees, spreads and data as you and never sees the future.
          You can still trade yourself. Turning it off leaves its coins and orders with you.
        </p>
      </div>
      <div className="ap-feed" aria-live="polite">
        <div className="ap-feed-tabs">
          <button className={`caps ap-feed-h ${view === 'thinking' ? 'on' : 'faint'}`} onClick={() => setView('thinking')} aria-pressed={view === 'thinking'}>What it's thinking</button>
          <button className={`caps ap-feed-h ${view === 'learned' ? 'on' : 'faint'}`} onClick={() => setView('learned')} aria-pressed={view === 'learned'} data-testid="autopilot-learned-tab">What it has learned</button>
        </div>
        {view === 'learned' && (
          <div className="ap-learned" data-testid="autopilot-learned">
            <div className="ap-learned-tabs">
              {AUTOPILOT_ORDER.map((k) => (
                <button key={k} className={shownL === k ? 'on' : ''} onClick={() => setAbout(k)} aria-pressed={shownL === k}>{AUTOPILOT_MODELS[k].label}</button>
              ))}
            </div>
            {AUTOPILOT_LEARNED[shownL].map((line, i) => <p key={i}>{line}</p>)}
            <div className="caps faint ap-learned-sub">With you so far</div>
            {describeMemory(memories[shownL]).map((line, i) => <p key={`m${i}`} className="dim">{line}</p>)}
          </div>
        )}
        {view === 'thinking' && feed.length === 0 && <div className="faint ap-empty">{match.phase === 'prep' ? 'Pick a model. It starts trading when the market opens.' : 'Pick a model and its reasoning appears here, move by move.'}</div>}
        {view === 'thinking' && feed.map((t, i) => (
          <div key={`${t.tick}-${i}`} className={`ap-thought k-${t.kind}`}>
            <span className="mono faint ap-time">{simTime(t.time)}</span>
            <span className="ap-kind">{KIND_LABEL[t.kind]}</span>
            <span className="ap-text">{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
