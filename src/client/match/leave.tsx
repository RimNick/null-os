import { FORMATS } from '../../core/match/match';
import { usd } from '../format';
import { leaveLpCost } from '../../core/scoring/lp';
import type { RemoteMatch } from '../net/RemoteMatch';

/** 0.3.30: whether a competitor's player left the match for good (online only). */
export const hasLeft = (c: object) => !!(c as { left?: boolean }).left;

/** What leaving an online match means, for the in-game menu and the phone. */
export function onlineLeave(match: RemoteMatch) {
  const onConfirm = () => match.leave();
  if (match.lastStanding) return { label: 'End match', confirmTitle: 'End the match now?', confirmText: <p>Everyone else has left. The match ends here and counts as usual: this is not a forfeit.</p>, confirmLabel: 'End match', onConfirm };
  const team = FORMATS[match.format].teamSize > 1;
  const stay = <p className="faint">You can't come back to this match. If your connection drops instead, your seat is kept.</p>;
  if (match.mode === 'standing') return match.isOut(match.player.id)
    ? { label: 'See my results', confirmTitle: 'Stop watching?', confirmText: <p>You are already out, so your place and your money stay as they are. You go straight to your results.</p>, confirmLabel: 'See my results', onConfirm }
    : { label: 'Leave match', confirmTitle: 'Leave this match?', confirmText: <><p>Your coins are sold at current prices and you are knocked out now. Your profit or loss still goes to your Seasonal Bank. Last Trader Standing never changes your LP.</p>{stay}</>, confirmLabel: 'Leave match', onConfirm };
  if (match.pot) return { label: 'Leave match', confirmTitle: `Give up your ${usd(match.pot.stake, 0)} stake?`, confirmText: <><p>Your coins are sold and you finish last. <b>You lose your {usd(match.pot.stake, 0)} stake</b>, and the money you have now stays in the pot for whoever wins. Your LP does not change.</p>{stay}</>, confirmLabel: 'Leave and lose my stake', onConfirm };
  if (match.mode === 'casual') return { label: 'Leave match', confirmTitle: 'Leave this match?', confirmText: <><p>Your coins are sold at current prices and you finish last. Your profit or loss still goes to your Seasonal Bank. Casual never changes your LP.{team ? ' If your team loses without you, your teammates lose less from their Seasonal Bank. You do not.' : ''}</p>{stay}</>, confirmLabel: 'Leave match', onConfirm };
  return {
    label: 'Leave match', confirmTitle: 'Leave this ranked match?',
    confirmText: <><p>Your coins are sold at current prices and you take a <b>defeat in last place: at least {leaveLpCost(team)} LP lost</b>, however the match ends. No XP.{team ? ' If your team loses without you, your teammates lose less LP. You do not.' : ''}</p>{stay}</>,
    confirmLabel: 'Leave and lose LP', onConfirm,
  };
}
