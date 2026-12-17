import { load, save } from '../storage';

/** Academy progress on this device (0.3.6): lessons read, quiz answers and chart-drill record. */
export type DrillRecord = { at: string; kind: 'entry' | 'exit'; symbol: string; source: 'synthetic' | 'historical'; action: string; process: 'good' | 'fine' | 'poor'; r: number | null };
export type AcademyProgress = {
  version: 1;
  lessons: Record<string, string>;
  /** Lesson id -> best number of quiz answers right. */
  quiz: Record<string, number>;
  drills: { played: number; good: number; fine: number; poor: number; streak: number; bestStreak: number; recent: DrillRecord[] };
};
export const DEFAULT_ACADEMY: AcademyProgress = { version: 1, lessons: {}, quiz: {}, drills: { played: 0, good: 0, fine: 0, poor: 0, streak: 0, bestStreak: 0, recent: [] } };
const KEY = 'null.academy.v1';
export const loadAcademy = () => load<AcademyProgress>(KEY, DEFAULT_ACADEMY);
export const saveAcademy = (a: AcademyProgress) => save(KEY, a);

export function recordDrill(a: AcademyProgress, r: DrillRecord): AcademyProgress {
  const d = a.drills;
  const streak = r.process === 'poor' ? 0 : d.streak + 1;
  return { ...a, drills: { played: d.played + 1, good: d.good + (r.process === 'good' ? 1 : 0), fine: d.fine + (r.process === 'fine' ? 1 : 0), poor: d.poor + (r.process === 'poor' ? 1 : 0), streak, bestStreak: Math.max(d.bestStreak, streak), recent: [r, ...d.recent].slice(0, 30) } };
}
/** Share of drills graded good or fine. */
export const drillAccuracy = (a: AcademyProgress) => (a.drills.played ? (a.drills.good + a.drills.fine) / a.drills.played : null);
