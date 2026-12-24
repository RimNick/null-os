/**
 * NULL ONLINE PROTOCOL (v1): JSON messages over one WebSocket per client.
 *
 * The server is authoritative for the market clock, execution, balances, results,
 * LP and the Seasonal Bank. Clients send intents (orders, cancels, ready) and receive
 * only revealed market data: every number in a tick frame comes from the
 * MarketSession's reveal-only API on the server, so future prices never leave it.
 * Shared by server/ and src/client/net/. Pure TypeScript, no DOM, no Node APIs.
 */
import type { SeenTrade } from '../match/rivalTrades';
import type { SeasonStep } from '../season/season';
import { isFixedMode, type MatchConfig, type TradeRules } from '../config';
import type { Pot } from '../match/pot';
import type { Asset } from '../market/assets';
import type { Headline, RevealedEvent } from '../market/types';
import type { DataProvenance } from '../data/types';
import type { AccountState } from '../trading/account';
import type { OrderRequest } from '../trading/types';
import type { MatchFormat, MatchResult } from '../match/match';
import type { MatchLengthPreset } from '../config';
import type { FinishPair } from '../cosmetics/finish-items';
import type { CosmeticsRecord } from '../cosmetics/types';
import type { GameSnapshot, QueuedOp } from '../remote/remote';
import type { Out } from '../match/standing';
import type { LootBook, Prize, Rarity, SpinOutcome } from '../loot/loot';
import type { BestTrade } from '../scoring/bestTrade';
import type { BountyView } from '../match/bounty';
import type { AutopilotChoice, Thought } from '../match/autopilot';
import type { EmoteId } from '../match/emotes';

/** 0.3.18: online queues. Casual pays into the Seasonal Bank but never changes LP, and allows the Autopilot. */
export type QueueMode = 'ranked' | 'casual' | 'standing' | 'winner';
export const QUEUE_LABEL: Record<QueueMode, string> = { ranked: 'Ranked', casual: 'Casual', standing: 'Last Trader Standing', winner: 'Winner Takes All' };
/** The mode with its format, for modes that have a choice of format. */
export const queueTitle = (mode: QueueMode, format: string) => (isFixedMode(mode) ? QUEUE_LABEL[mode] : `${QUEUE_LABEL[mode]} ${format}`);
/** 0.3.40: queues this server knows. A server that sends none is older and only has Ranked and Casual. */
export const QUEUE_MODES: QueueMode[] = ['ranked', 'casual', 'standing', 'winner'];
/** 0.3.40: Last Trader Standing and the bounty as they are now. Sent with every tick of a match that has either. */
export type MatchExtras = { outs: Out[]; sittingOut: string[]; bounty: BountyView | null };
/** What the client shows for a running Autopilot. */
export type AutopilotInfo = { key: string; label: string; blurb: string };

export const PROTOCOL_VERSION = 1;
/** Number of Float64 fields per asset in a tick frame (see FRAME_FIELDS). */
export const FRAME_FIELDS = ['open', 'high', 'low', 'close', 'volume', 'bid', 'ask', 'halfSpreadBps', 'tickVolume', 'depth1Pct', 'flags', 'changeSession', 'change1h', 'volatility1h', 'volume24h', 'marketCap'] as const;
export const FRAME_STRIDE = FRAME_FIELDS.length;
/**
 * Wire layout of a frame: fields the execution model reads (close = mid, bid, ask, tickVolume, depth1Pct)
 * travel as Float64 so a client's order preview matches the server exactly; the rest as Float32.
 */
export const FRAME_EXACT = [3, 5, 6, 8, 9];
export const FRAME_APPROX = Array.from({ length: FRAME_STRIDE }, (_, i) => i).filter((i) => !FRAME_EXACT.includes(i));
export function packFrame(frame: Float64Array): string {
  const n = frame.length / FRAME_STRIDE;
  const buf = new ArrayBuffer(n * (FRAME_EXACT.length * 8 + FRAME_APPROX.length * 4));
  const f64 = new Float64Array(buf, 0, n * FRAME_EXACT.length);
  const f32 = new Float32Array(buf, n * FRAME_EXACT.length * 8, n * FRAME_APPROX.length);
  for (let a = 0; a < n; a++) {
    FRAME_EXACT.forEach((f, k) => { f64[a * FRAME_EXACT.length + k] = frame[a * FRAME_STRIDE + f]; });
    FRAME_APPROX.forEach((f, k) => { f32[a * FRAME_APPROX.length + k] = frame[a * FRAME_STRIDE + f]; });
  }
  return toBase64(new Uint8Array(buf));
}
export function unpackFrame(b64: string): Float64Array {
  const u = fromBase64(b64);
  const per = FRAME_EXACT.length * 8 + FRAME_APPROX.length * 4;
  const n = u.byteLength / per;
  const buf = u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
  const f64 = new Float64Array(buf, 0, n * FRAME_EXACT.length);
  const f32 = new Float32Array(buf, n * FRAME_EXACT.length * 8, n * FRAME_APPROX.length);
  const out = new Float64Array(n * FRAME_STRIDE);
  for (let a = 0; a < n; a++) {
    FRAME_EXACT.forEach((f, k) => { out[a * FRAME_STRIDE + f] = f64[a * FRAME_EXACT.length + k]; });
    FRAME_APPROX.forEach((f, k) => { out[a * FRAME_STRIDE + f] = f32[a * FRAME_APPROX.length + k]; });
  }
  return out;
}
/** History bars: Float32 per asset per tick, [open, high, low, close, volume]. */
export const BAR_STRIDE = 5;
export const FLAG_ESTIMATED = 1;
export const FLAG_STALE = 2;

export type SeasonBank = { seasonId: string; net: number };
export type AccountDelta = Omit<AccountState, 'orders' | 'fills' | 'trades'> & {
  orders: AccountState['orders']; ordersLen: number;
  fillsFrom: number; fills: AccountState['fills'];
  tradesFrom: number; trades: AccountState['trades'];
};

/** Client side: apply a delta to the last full account state. */
export function applyAccountDelta(prev: AccountState, d: AccountDelta): AccountState {
  const orders = prev.orders.slice(0, d.ordersLen);
  const idx = new Map(orders.map((o, i) => [o.id, i]));
  for (const o of d.orders) { const i = idx.get(o.id); if (i === undefined) { idx.set(o.id, orders.length); orders.push(o); } else orders[i] = o; }
  const { ordersLen: _l, fillsFrom, tradesFrom, ...rest } = d;
  void _l;
  return { ...rest, orders, fills: [...prev.fills.slice(0, fillsFrom), ...d.fills], trades: [...prev.trades.slice(0, tradesFrom), ...d.trades] };
}

export type PartyInfo = { id: string; leader: string; members: Array<{ id: string; name: string; rank?: string; avatar?: string; /** 0.3.44 */ banner?: string; /** 0.3.56: shows their rank badge in place of their avatar. */ badge?: boolean; you: boolean }>; pending: string[] };
export type LobbyPlayer = { id: string; name: string; seasonBank: number; rank?: string; status: 'idle' | 'queue' | 'match'; you?: boolean; /** 0.3.34 */ avatar?: string; /** 0.3.44: the banner this player chose. */ banner?: string };
export type Seat = { id: string; name: string; teamId: number; isBot: boolean; human: boolean; you: boolean; rank?: string; seasonBank?: number; connected?: boolean; /** 0.3.30: this player left the match for good. */ left?: boolean; /** 0.3.34: avatar code (players only; bots get theirs from their name). */ avatar?: string; /** 0.3.44 */ banner?: string; /** Their best online trade. Absent = none yet, or an older server. */ best?: BestTrade };

export type MarketInit = {
  kind: 'synthetic' | 'historical';
  provenance: DataProvenance;
  assets: Asset[];
  historyTicks: number;
  sessionTicks: number;
  totalTicks: number;
  sessionOpenTime: number;
  marketConfig: MatchConfig['market'];
};

export type MatchStart = {
  t: 'matchStart';
  matchId: string;
  seed: string;
  format: MatchFormat;
  preset: MatchLengthPreset;
  config: MatchConfig;
  seatId: string;
  seats: Seat[];
  teamNames: string[];
  market: MarketInit;
  /** First tick index covered by `bars`. */
  barsFrom: number;
  /** Base64 Float32 [asset][tick][BAR_STRIDE] for ticks barsFrom..tickIndex. */
  bars: string;
  tickIndex: number;
  /** Packed frame for tickIndex (see packFrame). */
  frame: string;
  headlines: Headline[];
  events: RevealedEvent[];
  phase: 'prep' | 'live' | 'settled';
  prepRemainingMs: number;
  liveElapsedMs: number;
  account: AccountState;
  /** Equity per seat (same order as seats) for every tick from session open (or barsFrom) to now. */
  equityFrom: number;
  equity: number[][];
  readyIds: string[];
  /** 0.3.10: true when this client watches the match (read-only; seatId is the watched seat). */
  spectator?: boolean;
  /** 0.3.40: shorts and boosts in this match. Absent = a server that knows neither these nor trailing stops. */
  rules?: TradeRules;
  /** 0.3.40 Casual: the scenario of this match (core/match/twists.ts). */
  twist?: string;
  /** 0.3.40: see MatchExtras. */
  extras?: MatchExtras;
  /** 0.3.51: everyone's recent trades, already held back (see core/match/rivalTrades.ts). Absent = an older server. */
  trades?: SeenTrade[];
  /** 0.3.18: absent = ranked. */
  mode?: QueueMode;
  /** 0.3.52 Winner Takes All: the stake and the pot. */
  pot?: Pot;
  /** This server passes emotes on. Absent = an older server, or they are switched off. */
  emotes?: true;
  /** 0.3.18 Casual: this seat's Autopilot and its recent thinking (resync after reconnect). */
  autopilot?: AutopilotInfo | null;
  thoughts?: Thought[];
};

/** 0.3.10: a running online match that anyone in the lobby may watch. */
export type LiveMatch = { matchId: string; format: MatchFormat; preset: MatchLengthPreset; humans: string[]; phase: 'prep' | 'live' | 'settled'; spectators: number; startedAt: number };

export type ServerMsg =
  | { t: 'welcome'; playerId: string; token: string; name: string; /** 0.3.34 */ avatar?: string; /** 0.3.38: chosen win and loss animations. */ finish?: FinishPair; bank: SeasonBank; server: { name: string; version: string; markets: string[]; queueWaitSeconds: number; /** 0.3.40 */ modes?: QueueMode[] }; protocol: number }
  | { t: 'lobby'; players: LobbyPlayer[]; queues: Record<string, number>; online: number; live?: LiveMatch[] }
  /** 0.3.10 spectating: the watched match ended (or the watcher stopped). Final standings by equity, best first. */
  | { t: 'spectateEnd'; matchId: string; reason: string; standings: Array<{ name: string; teamId: number; equity: number; human: boolean }> }
  | { t: 'queue'; state: 'searching'; key: string; humans: number; seats: number; startsInMs: number }
  | { t: 'queue'; state: 'idle'; reason?: string }
  | { t: 'matchFound'; matchId: string; format: MatchFormat; seats: Seat[]; deadlineMs: number; market: 'synthetic' | 'historical'; mode?: QueueMode; /** Winner Takes All: the pot if everyone accepts. */ pot?: Pot }
  /** 0.3.18 Casual: your Autopilot changed, or it has new thoughts (append `thoughts`, keep the last THOUGHT_LIMIT). */
  | { t: 'autopilot'; model: AutopilotInfo | null; thoughts: Thought[]; error?: string }
  /** `matchId` (0.3.32): the NULL team called off this running match; it does not count for anyone. */
  | { t: 'matchCancelled'; reason: string; requeued: boolean; matchId?: string }
  | MatchStart
  | { t: 'tick'; tickIndex: number; frame: string; headlines?: Headline[]; events?: RevealedEvent[]; equity: number[]; phase: 'prep' | 'live' | 'settled'; liveElapsedMs: number; prepRemainingMs: number; /** 0.3.40 */ extras?: MatchExtras; /** 0.3.51: trades the others may see from now on. */ trades?: SeenTrade[] }
  | { t: 'phase'; phase: 'prep' | 'live' | 'settled'; liveElapsedMs: number; prepRemainingMs: number; readyIds: string[] }
  | { t: 'account'; state: AccountState; tickIndex: number }
  /** Incremental account update: fills/trades are append-only, orders are upserted by id. */
  | { t: 'accountDelta'; delta: AccountDelta; tickIndex: number }
  /** Someone in the match used an emote (also sent back to the sender). */
  | { t: 'emote'; seatId: string; emote: EmoteId }
  | { t: 'orderAck'; clientOrderId: string; ok: boolean; error?: string }
  | { t: 'cancelAck'; orderId: string; ok: boolean }
  | { t: 'history'; symbol: string; barsFrom: number; bars: string }
  | { t: 'seat'; seatId: string; connected: boolean; /** 0.3.30: left for good (no reconnect). */ left?: boolean }
  | { t: 'result'; result: MatchResult; curves: Record<string, number[]>; bank: SeasonBank; profit: number; /** A rematch is on offer; `others` = other real players who could join it. */ rematch?: { matchId: string; others: number }; /** 0.3.44: the rewards wheel, already decided and in the book. Absent = this match earned none, or an older server. */ loot?: SpinOutcome; /** What the match did for the milestones and the global leaderboard. Absent from older servers. */ season?: SeasonStep }
  /** Rematch: who wants one and when it starts, or that the offer is over. */
  | { t: 'rematch'; matchId: string; state: 'open'; ready: string[]; startsInMs: number }
  | { t: 'rematch'; matchId: string; state: 'closed'; reason: string }
  | { t: 'pong'; c: number; s: number }
  /** 0.3.11 parties: your party (null when you are in none). Members are on one team whenever the format has room. */
  | { t: 'party'; party: PartyInfo | null }
  | { t: 'partyInvite'; partyId: string; from: string }
  /** 0.3.32: which cosmetics the server recorded, granted or blocked for you (after welcome and on every change). */
  | { t: 'cosmetics'; cosmetics: CosmeticsRecord }
  /**
   * 0.3.44: the player's chests, shards and daily chest as the server keeps them (after welcome and on every change).
   * `now` is the server's clock. The other fields answer one request: what was in a chest, what was made, the daily chest.
   */
  | { t: 'loot'; book: LootBook; now: number; prize?: Prize; made?: string; daily?: Rarity; spin?: SpinOutcome | null; error?: string }
  /** 0.3.32 admin panel: changes for this player's profile. Apply each id once, then answer remoteAck. */
  | { t: 'remote'; ops: QueuedOp[] }
  /** 0.3.32: parts of the game switched off by the NULL team (see SWITCHES). */
  | { t: 'switches'; off: string[] }
  /** 0.3.32: the Seasonal Bank or callsign was changed on the server. */
  | { t: 'bank'; bank: SeasonBank }
  | { t: 'name'; name: string }
  | { t: 'error'; code: string; message: string }
  /** 0.3.14: a message from the NULL team (developer panel): to one player or everyone. Delivered on next login if offline. */
  | { t: 'announce'; id: string; text: string; from: string; at: string; broadcast: boolean };

export type ClientMsg =
  | { t: 'hello'; protocol: number; token?: string; name: string; rank?: string; version?: string; /** 0.3.9 account session token. */ session?: string }
  | { t: 'queue'; format: MatchFormat; preset: MatchLengthPreset; market?: 'synthetic' | 'historical'; /** 0.3.18, absent = ranked. */ mode?: QueueMode; /** Winner Takes All: one of STAKES. */ stake?: number }
  /** 0.3.18 Casual only: run a premade model or one of your Workshop strategies on your seat (null = off). */
  | { t: 'autopilot'; choice: AutopilotChoice | null }
  | { t: 'unqueue' }
  | { t: 'accept'; matchId: string }
  | { t: 'decline'; matchId: string }
  | { t: 'ready' }
  | { t: 'order'; req: OrderRequest }
  | { t: 'cancel'; orderId: string }
  | { t: 'history'; symbol: string }
  /** Use an emote. Too many too fast are dropped without an answer. */
  | { t: 'emote'; emote: EmoteId }
  /** 0.3.30: leave the running match for good. The server answers with this player's `result` (last place, forfeited). */
  | { t: 'leave' }
  /** Answer the rematch offer of a finished match. */
  | { t: 'rematch'; matchId: string; want: boolean }
  /** 0.3.10: watch a live match read-only (no matchId: the busiest one). */
  | { t: 'spectate'; matchId?: string; /** Follow this seat (default: the best-placed human). */ seatId?: string }
  | { t: 'unspectate' }
  | { t: 'ping'; c: number }
  /** 0.3.11 parties: invite an online player by name, answer an invite, leave. */
  | { t: 'partyInvite'; name: string }
  | { t: 'partyAccept'; partyId: string }
  | { t: 'partyDecline'; partyId: string }
  | { t: 'partyLeave' }
  /** 0.3.34: save your avatar, and report items whose task you completed. The server keeps only items you own. */
  | { t: 'avatar'; avatar?: string; earned?: string[]; /** 0.3.38: chosen win and loss animations. */ finish?: FinishPair; /** 0.3.44 */ banner?: string; /** 0.3.56: show the rank badge in place of the avatar in the lobby. */ badge?: boolean }
  /** 0.3.44: open a chest, make an item from shards, collect the daily chest. The server decides and answers with `loot`. */
  | { t: 'lootOpen'; chest: Rarity }
  | { t: 'lootMake'; key: string }
  | { t: 'lootDaily' }
  /** 0.3.44: a match against bots finished on this device. It counts for a third of a spin, a limited number of times a day. */
  | { t: 'lootMatch'; trades: number; seconds: number }
  /** 0.3.32: this player's profile, for the admin panel (sent after connecting and when it changes), and applied changes. */
  | { t: 'profile'; profile: GameSnapshot }
  | { t: 'remoteAck'; ids: string[] };

// ---------------------------------------------------------------- binary helpers (Node 16+ and browsers both have atob/btoa)
/** The server encodes every price tick and price history, so it uses Node's own encoder (many times faster, same text). */
const nodeBuffer = (globalThis as { Buffer?: { from(b: ArrayBufferLike, at: number, n: number): { toString(e: 'base64'): string } } }).Buffer;
export function toBase64(bytes: Uint8Array): string {
  if (nodeBuffer) return nodeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('base64');
  return browserBase64(bytes);
}
/** The same text where there is no Buffer: in the game itself. */
export function browserBase64(bytes: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH) as unknown as number[]);
  return btoa(s);
}
export function fromBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export const f64ToB64 = (a: Float64Array) => toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
export const f32ToB64 = (a: Float32Array) => toBase64(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
export function b64ToF64(b64: string): Float64Array { const u = fromBase64(b64); return new Float64Array(u.buffer, u.byteOffset, u.byteLength / 8); }
export function b64ToF32(b64: string): Float32Array { const u = fromBase64(b64); return new Float32Array(u.buffer, u.byteOffset, u.byteLength / 4); }

export const queueKey = (format: MatchFormat, preset: MatchLengthPreset, market: 'synthetic' | 'historical' = 'synthetic', mode: QueueMode = 'ranked', stake?: number) =>
  mode !== 'ranked' ? `${mode}:${format}:${preset}:${market}${stake ? `:${stake}` : ''}` : `${format}:${preset}:${market}`;
