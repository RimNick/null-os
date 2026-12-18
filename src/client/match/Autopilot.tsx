import type { LocalMatch } from '../../core/match/match';
import { AUTOPILOT_MODELS, AUTOPILOT_ORDER, type AutopilotModelKey, type Thought } from '../../core/match/autopilot';
import type { MatchView } from '../net/view';
import { simTime } from '../format';

/**
 * Autopilot (0.3.15): let one of NULL's trading models trade your account, and read what it is thinking.
 * Casual modes only: Personal Trading and custom lobbies. Ranked and online matches never show it.
 */
export type AutopilotMatch = MatchView & Pick<LocalMatch, 'setAutopilot' | 'autopilot' | 'thoughts' | 'autopilotAllowed'>;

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
      {!on && <p className="ap-last faint">Let a trading model trade for you and explain each move. Casual modes only.</p>}
    </div>
  );
}

/** Full panel in the bottom tabs: model picker and the thinking feed, newest first. */
export function AutopilotPanel({ match }: { match: AutopilotMatch }) {
  const current = match.autopilot?.model.key ?? null;
  const settled = match.phase === 'settled';
  const feed = [...match.thoughts].reverse();
  return (
    <div className="ap-panel" data-testid="autopilot-panel">
      <div className="ap-models">
        {AUTOPILOT_ORDER.map((k) => {
          const m = AUTOPILOT_MODELS[k];
          return (
            <button key={k} className={`ap-model ${current === k ? 'on' : ''}`} disabled={settled} onClick={() => match.setAutopilot(current === k ? null : k)} data-testid={`autopilot-${k}`}
              aria-pressed={current === k} title={m.blurb}>
              <span className="ap-model-h"><b>{m.label}</b><span className="faint">{RISK[k]}</span></span>
              <span className="ap-model-go">{current === k ? 'Running · stop' : current ? 'Switch' : 'Turn on'}</span>
            </button>
          );
        })}
        <p className="dim ap-blurb">{current ? AUTOPILOT_MODELS[current].blurb : 'Pick a model to trade your account for you. Hover one to see how it trades.'}</p>
        <p className="faint ap-note">
          Paper trading, casual modes only. It trades your account with the same fees, spreads and data as you and never sees the future.
          You can still trade yourself. Turning it off leaves its coins and orders with you.
        </p>
      </div>
      <div className="ap-feed" aria-live="polite">
        <div className="caps faint ap-feed-h">What it's thinking</div>
        {feed.length === 0 && <div className="faint ap-empty">{match.phase === 'prep' ? 'Pick a model. It starts trading when the market opens.' : 'Pick a model and its reasoning appears here, move by move.'}</div>}
        {feed.map((t, i) => (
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
