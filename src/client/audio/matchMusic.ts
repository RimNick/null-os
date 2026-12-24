import { useEffect } from 'react';
import type { LocalMatch } from '../../core/match/match';
import { endMatchMusic, setMusic, setMusicCountdown, setMusicLevel } from './music';

/** What the music needs to know about a match. */
export type MusicClock = Pick<LocalMatch, 'phase' | 'liveElapsedMs' | 'liveRemainingMs' | 'inFinalPhase' | 'mode'> & { config: { matchSeconds: number; finalPhaseSeconds: number } };

/**
 * How full the match music is, from the clock alone (never from prices, places or news, so it gives nothing away):
 * 0 before trading opens, 1 to 3 in equal thirds up to the last minute, 4 in the last minute.
 * Personal Trading has no race to the end, so it stays at the calm levels.
 */
export function musicLevel(m: MusicClock): number {
  if (m.phase === 'prep') return 0;
  if (m.phase === 'settled') return 4;
  const before = Math.max(1, (m.config.matchSeconds - m.config.finalPhaseSeconds) * 1000);
  const third = 1 + Math.min(2, Math.floor((m.liveElapsedMs / before) * 3));
  if (m.mode === 'personal') return Math.min(2, third);
  return m.inFinalPhase ? 4 : third;
}

/** Runs the match music for as long as a match is on screen (PC and phone). */
export function useMatchMusic(match: MusicClock) {
  useEffect(() => {
    if (match.phase === 'settled') return;
    setMusic('match');
    const timer = setInterval(() => {
      if (match.phase === 'settled') { clearInterval(timer); endMatchMusic(); return; }
      setMusicLevel(musicLevel(match));
      if (match.phase === 'live' && match.mode !== 'personal') setMusicCountdown(match.liveRemainingMs);
    }, 100);
    return () => clearInterval(timer);
  }, [match]);
}
