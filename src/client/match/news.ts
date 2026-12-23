import type { Headline } from '../../core/market/types';

/** Which stories are worth interrupting the player for. Everything else stays quietly in the feed. */
export const isBig = (h: Headline) => !!h.major;
/** The coin a story is about: where a click on it goes. */
export const coinOf = (h: Headline): string | null => h.symbols[0] ?? null;
export const plainTitle = (h: Headline) => h.title.replace(/^(Market event|Recap) · /, '');

/** Big stories that have started and have not had their recap yet, newest first. Uses published headlines only. */
export function runningStories(headlines: Headline[], max = 4): Headline[] {
  const over = new Set(headlines.filter((h) => h.major === 'recap').map((h) => h.id.replace(/-recap$/, '')));
  const seen = new Set<string>();
  // One entry per coin, and one for the whole market, however many stories overlap.
  return headlines.filter((h) => h.major === 'live' && !over.has(h.id)).reverse()
    .filter((h) => { const key = h.symbols.length === 1 ? h.symbols[0] : h.symbols.join(); return !seen.has(key) && !!seen.add(key); }).slice(0, max);
}
