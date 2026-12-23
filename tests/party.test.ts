import { describe, expect, it } from 'vitest';
import { FORMATS, type MatchFormat } from '../src/core/match/match';
import { formatFor, PARTY_PLACES, PLACE_ORDER } from '../src/client/state/party';

describe('lobby party places', () => {
  it('keeps the format when the party already fits', () => {
    expect(formatFor('five', 2)).toBe('five');
    expect(formatFor('trio', 3)).toBe('trio');
    expect(formatFor('solo', 1)).toBe('solo');
  });
  it('moves to the closest format that fits, and head to head stays two teams', () => {
    expect(formatFor('solo', 2)).toBe('duo');
    expect(formatFor('duel', 2)).toBe('twos');
    expect(formatFor('duo', 3)).toBe('trio');
    expect(formatFor('trio', 4)).toBe('five');
  });
  it('always finds room for a full party', () => {
    for (const f of Object.keys(FORMATS) as MatchFormat[]) for (let n = 1; n <= PARTY_PLACES; n++) expect(FORMATS[formatFor(f, n)].teamSize).toBeGreaterThanOrEqual(n);
  });
  it('puts you in the middle and uses every place once', () => {
    expect(PLACE_ORDER[0]).toBe(2);
    expect([...PLACE_ORDER].sort()).toEqual([0, 1, 2, 3, 4]);
  });
});
