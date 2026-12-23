import { useEffect, useRef, useState } from 'react';
import { emitAudio } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import { ordinal, usd } from '../format';
import type { MatchView } from '../net/view';
import { boardOrder } from './board';
import { pulse, RollNum } from './fx';
import { hasLeft } from './leave';
import { RIVAL_RULES, RivalryTracker, type Call, type Entrant, type RivalLine } from './rivals';
import { FORMATS } from '../../core/match/match';
import './emotes.css';

/** Everyone still playing, best first. In team formats each entrant is a team, by its members' average money. */
export function entrantsOf(match: MatchView): Entrant[] {
  const rows = boardOrder(match).filter((c) => !match.isOut(c.id) && !hasLeft(c));
  if (match.mode === 'boss' || FORMATS[match.setup.format].teamSize === 1) return rows.map((c) => ({ id: c.id, name: c.name, equity: c.account.equity(), avatar: avatarOf(c), mine: c === match.player }));
  const teams = new Map<number, MatchView['competitors']>();
  for (const c of boardOrder(match)) teams.set(c.teamId, [...(teams.get(c.teamId) ?? []), c]);
  return [...teams].map(([t, m]) => ({ id: `team-${t}`, name: match.teamName(t), equity: m.reduce((s, c) => s + c.account.equity(), 0) / m.length, avatar: avatarOf(m[0]), mine: t === match.player.teamId })).sort((a, b) => b.equity - a.equity || a.id.localeCompare(b.id));
}

/** Anything bigger on screen: news, a bounty card, a win takeover, a match banner or the scenario's opening. */
const LOUDER = '.big-news-at, .bounty-show, .match > .hit, .moment, .mm-flash, .out-back, .tw';

export type Rivalry = { line: RivalLine | null; call: Call | null };
/** Follows the standings (call it on every draw). Silent before the start, after you are out, and while watching. */
export function useRivalry(match: MatchView, on: boolean): Rivalry {
  const teams = FORMATS[match.setup.format].teamSize > 1 && match.mode !== 'boss';
  const tracker = useRef<RivalryTracker>();
  tracker.current ??= new RivalryTracker(match.config.startingCapital, teams ? { me: 'your team', first: 'Your team' } : undefined);
  const view = useRef<Rivalry>({ line: null, call: null });
  const [, redraw] = useState(0);
  const until = useRef(0);
  const louder = useRef<number | null>(null);
  const live = on && match.phase === 'live' && !match.isOut(match.player.id);
  useEffect(() => {
    // The screen already redraws with every price, so only a new or finished call-out asks for another draw.
    const put = (v: Rivalry) => { const was = view.current; view.current = v; if (was.call !== v.call || !was.line !== !v.line) redraw((n) => n + 1); };
    if (!live) { put({ line: null, call: null }); return; }
    // The first seconds only shuffle people who paid their first fee.
    const now = performance.now(), quiet = match.liveElapsedMs < 6000;
    // News stays up for 8 seconds: call-outs give it the first three, then they may speak again.
    louder.current = document.querySelector(LOUDER) ? louder.current ?? now : null;
    const { line, call } = tracker.current!.step(now, entrantsOf(match), quiet || (louder.current !== null && now - louder.current < 3000));
    if (call) {
      until.current = now + RIVAL_RULES.showMs;
      // First place has its own fanfare on the match screen; gaps are silent.
      if (call.kind === 'passedYou' || call.kind === 'lostLead') emitAudio('moment.rank_down');
      else if (call.kind === 'youPassed') emitAudio('moment.rank_up');
      if (call.kind !== 'newLeader' && call.kind !== 'chased' && document.querySelector('.fx-full')) pulse(document.querySelector('[data-place]'), call.tone === 'down' ? 'down' : 'up');
    }
    put({ line, call: call ?? (now < until.current ? view.current.call : null) });
  }, [match.liveElapsedMs, live]); // eslint-disable-line react-hooks/exhaustive-deps
  return view.current;
}

export function RivalCall({ call, play }: { call: Call; play: boolean }) {
  return (
    <div className={`rv-call tone-${call.tone} ${play ? 'emo-moves' : ''}`} key={call.id} role="status" data-testid="rival-call" data-kind={call.kind}>
      {call.who.avatar && <Avatar code={call.who.avatar} size={40} />}
      <span><b>{call.title}</b><small>{call.sub}</small></span>
    </div>
  );
}

/** The strip on the leaderboard: your nearest rival and the money between you. Call-outs take its place for a moment. */
export function RivalStrip({ match, rivalry, play }: { match: MatchView; rivalry: Rivalry; play: boolean }) {
  const { line, call } = rivalry;
  if (match.phase !== 'live' || (!line && !call)) return null;
  const close = !!line && line.gap <= match.config.startingCapital * RIVAL_RULES.close;
  return (
    <div className="rv-strip" data-testid="rival-strip">
      {line && (
        <div className={`rv-line ${line.ahead ? 'ahead' : 'behind'} ${close ? 'close' : ''}`} aria-hidden={!!call}>
          {line.who.avatar && <Avatar code={line.who.avatar} size={32} />}
          <span className="rv-who"><small>{line.ahead ? `To catch ${ordinal(line.place - 1)}` : 'Your lead over'}</small><b>{line.who.name}</b></span>
          <span className="rv-gap mono"><b><RollNum value={line.gap} format={(v) => (v < 0.5 ? 'Level' : usd(v, 0))} disabled={!play} /></b>{line.you + line.them > 0 && <small title="Times you passed them, and times they passed you">{line.you}{'\u2013'}{line.them}</small>}</span>
        </div>
      )}
      {call && <RivalCall call={call} play={play} />}
    </div>
  );
}
