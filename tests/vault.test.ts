import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render } from '../src/client/loot/chest3d';
import { DOOR, PILE, PILES, safe, swing, WHEEL } from '../src/client/finish/vaultModel';
import { AUDIO_FILES } from '../src/client/audio/engine';
import { bankGain, landed, landing, VAULT } from '../src/client/finish/vault-plan';
import { endingLine } from '../src/client/finish/lastEnding';

describe('money into the Seasonal Bank', () => {
  it('shows exactly what the bank gained, and nothing otherwise', () => {
    expect(bankGain({ mode: 'ranked' }, 100.1, 532.42)).toBe(432.32);
    expect(bankGain({ mode: 'casual' }, -300, 130)).toBe(430);
    expect(bankGain({ mode: 'winner' }, 1000, 0)).toBe(0);
    expect(bankGain({ mode: 'ranked' }, 500, 500)).toBe(0);
    expect(bankGain({ mode: 'ranked' }, undefined, 500)).toBe(0);
    for (const mode of ['bots', 'custom', 'boss', 'personal'] as const) expect(bankGain({ mode }, 0, 500)).toBe(0);
  });
  it('says in Settings why there was no safe', () => {
    const e = { mode: 'casual', online: true, calm: false, before: 10, after: 25, gain: 15, safe: true };
    expect(endingLine(e)).toBe('Casual, online: bank +$10.00 to +$25.00, safe shown');
    expect(endingLine({ ...e, safe: false })).toContain('safe skipped');
    expect(endingLine({ ...e, safe: false, calm: true, gain: 0 })).toContain('calm effects are on');
    expect(endingLine({ ...e, safe: false, after: 5, gain: 0 })).toContain('did not go up');
    expect(endingLine({ ...e, mode: 'bots', online: false, safe: false, gain: 0 })).toContain('does not pay the bank');
  });
  it('lands every note before the door shuts, each sooner after the last', () => {
    const at = Array.from({ length: VAULT.notes }, (_, i) => landing(i)), gaps = at.slice(1).map((t, i) => t - at[i]);
    gaps.slice(1).forEach((g, i) => expect(g).toBeLessThan(gaps[i]));
    expect(at[0] - VAULT.flight).toBeLessThan(VAULT.wide);
    expect(landed(at[0] - 0.001)).toBe(0);
    expect(landed(VAULT.shut)).toBe(VAULT.notes);
    expect(VAULT.slam).toBeGreaterThan(VAULT.shut);
  });
  it('has its sounds, and the riffle follows the same timetable', () => {
    for (const e of ['bank.open', 'bank.pour', 'bank.shut'] as const) { expect(AUDIO_FILES).toContain(e); expect(existsSync(`public/assets/audio/${e}.ogg`)).toBe(true); }
    const py = readFileSync('scripts/audio/render_audio.py', 'utf8');
    expect(py).toContain(`n, span, ease = ${VAULT.notes}, ${+(VAULT.last - VAULT.first).toFixed(3)}, ${VAULT.ease}`);
  });
  it('draws the door and the cash into the kept picture exactly as if the whole safe were drawn', () => {
    const m = safe(), frame = { l: -1.2, r: 1.8, t: -1.2, b: 1 }, pose = { yaw: -0.34, open: 0, beat: 1, light: [255, 190, 84] as [number, number, number], glow: [186, 255, 134] as [number, number, number], move: swing(1, 0.4) };
    const base = { frame, ...render(m, 60, pose, undefined, frame) }, before = base.data.slice();
    const show = (p: number) => p === DOOR || p === WHEEL || p < PILE + 6, a = render(m, 60, { ...pose, show }, base), b = render(m, 60, { ...pose, show });
    const solid = (s: { data: Uint8ClampedArray }) => { let n = 0; for (let i = 3; i < s.data.length; i += 4) if (s.data[i]) n++; return n; };
    expect(solid(a)).toBe(solid(b));
    expect(base.data).toEqual(before);
    expect(new Set(m.quads.map((q) => q.part).filter((p) => p >= PILE)).size).toBe(PILES);
  });
});
