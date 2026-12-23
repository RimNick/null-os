/**
 * WINNER TAKES ALL (0.3.50, asked for by the owner): every trader puts the same stake from their Seasonal Bank into a
 * pot, and first place takes all of it. Everyone else loses their stake. What you make in the match itself only decides
 * the places. Shared by the server, which moves the money, and the client, which shows it.
 *
 * Paper money only (AGENTS.md rule 1 e): the bank cannot be bought, cashed out or sent to another player, and the pot
 * has no link to cash prizes. Every number is a balancing proposal (rule 9).
 */
export const STAKES = [1_000, 5_000, 25_000] as const;
export type Stake = (typeof STAKES)[number];
export const isStake = (x: unknown): x is Stake => (STAKES as readonly unknown[]).includes(x);

export const POT_RULES = {
  /** A bot puts in this share of the stake, so beating bots pays far less than beating players. */
  botShare: 0.25,
  /** Finished trades you need to be able to win: sitting in cash while others lose must not take the pot. */
  minTrades: 3,
  /** The same two players meet at most this often in 24 hours, so friends cannot keep passing one pot to one account. */
  sameRivalPerDay: 3,
};
export const DAY_WINDOW_MS = 86_400_000;

export type Pot = { stake: number; size: number };
export type PotResult = Pot & {
  /** What the match does to this player's Seasonal Bank: the pot less their own stake, or minus the stake. */
  net: number;
};
const cents = (x: number) => Math.round(x * 100) / 100;
export const potOf = (stake: number, players: number, bots: number): Pot => ({ stake, size: cents(stake * (players + bots * POT_RULES.botShare)) });
export const potResult = (pot: Pot, won: boolean): PotResult => ({ ...pot, net: cents(won ? pot.size - pot.stake : -pot.stake) });
/** You can only stake what is in the bank. */
export const canStake = (bank: number, stake: number) => bank >= stake;
