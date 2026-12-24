import { isSeasonKey } from '../src/core/season/items';
import { isFinishKey } from '../src/core/cosmetics/finish-items';
import { randomBytes, randomInt } from 'node:crypto';
import { setImmediate as nextTurn } from 'node:timers/promises';
import type { WebSocket } from 'ws';
import { FORMATS, type MatchFormat } from '../src/core/match/match';
import { isFixedMode, MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../src/core/config';
import { canStake, isStake, potOf } from '../src/core/match/pot';
import type { TwistId } from '../src/core/match/twists';
import { createRng } from '../src/core/rng';
import { rankLabel } from '../src/core/scoring/ranks';
import { PROTOCOL_VERSION, QUEUE_LABEL, QUEUE_MODES, queueKey, type ClientMsg, type LiveMatch, type LobbyPlayer, type PartyInfo, type QueueMode, type Seat, type ServerMsg } from '../src/core/net/protocol';
import { claimDaily, countMatch, dayOf, makeItem, openChest, playedSeconds, REPORT_RULES, type SpinOutcome } from '../src/core/loot/loot';
import { isLootKey } from '../src/core/cosmetics/loot-items';
import type { ServerConfig } from './config';
import { AccountError, AccountStore } from './accounts';
import { isBanned, PlayerStore, type InboxMessage, type PlayerRecord } from './store';
import { CupStore } from './cups';
import { serverOnly } from '../src/core/cosmetics/avatar-items';
import { AuditLog } from './admin';
import { LiveSettings } from './live';
import { Beta, BETA_CLOSED } from './beta';
import { cleanSnapshot, opNeeds, versionAtLeast, type RemoteOp } from '../src/core/remote/remote';
import { OAuthService } from './oauth';
import { Room, seatPlan, type HumanEntry, type SeatResult } from './room';
import type { HistoricalSource } from './markets';

/** Chests and the wheel use the system's own randomness: nobody can predict or repeat a result. */
const roll = () => randomInt(2 ** 47) / 2 ** 47;
export const SERVER_VERSION = '0.1.0';

type Conn = { ws: WebSocket; player: PlayerRecord | null; rank?: string; /** What this very game says it is; unknown until its first report. */ version?: string; bucket: number; bucketAt: number; alive: boolean };
type QueueEntry = { playerId: string; joinedAt: number; party?: string };
type Party = { id: string; leader: string; members: string[]; invited: Map<string, number> };
export const PARTY_RULES = { maxSize: 5, inviteSeconds: 120 };
type Queue = { key: string; /** Winner Takes All. */ stake?: number; format: MatchFormat; preset: MatchLengthPreset; market: 'synthetic' | 'historical'; /** 0.3.18 */ mode?: QueueMode; entries: QueueEntry[]; formAt: number | null };
type Pending = { id: string; queue: Queue; players: string[]; plan: Map<string, string>; accepted: Set<string>; declined: Set<string>; deadline: number; timer: NodeJS.Timeout };
/** A finished match whose players may play each other again. `answers`: true = wants it, false = no. */
type Rematch = { room: Pick<Room, 'format' | 'preset' | 'mode' | 'rosterSeed'> & { market: 'synthetic' | 'historical' }; seats: Map<string, string>; answers: Map<string, boolean>; startsAt: number | null; timer: NodeJS.Timeout };
/** Proposed: how long the offer stands, and how long the others get once somebody asks for it. */
export const REMATCH_RULES = { offerSeconds: 120, answerSeconds: 15 };
/**
 * Only messages made of words are compressed. Prices are packed numbers that shrink by a third at best, and squeezing them
 * for every player on every tick took about two thirds of the processor time of a full server.
 */
const COMPRESSED = new Set<ServerMsg['t']>(['lobby', 'result', 'cosmetics']);
type HeldResult = { msg: ServerMsg; until: number };

const NAME_RE = /[^\p{L}\p{N} _.\-]/gu;
export const cleanName = (n: unknown) => (typeof n === 'string' ? n.replace(NAME_RE, '').trim().slice(0, 20) : '') || 'Trader';

/** Lobby, matchmaking, rooms and the Seasonal Bank. One instance per server process. */
export class Hub {
  readonly store: PlayerStore;
  readonly accounts: AccountStore;
  /** 0.3.12 Clan Cups. */
  readonly cups: CupStore;
  /** 0.3.14 developer panel audit log. */
  readonly audit: AuditLog;
  /** 0.3.14 sign in with Google / Discord / Microsoft. */
  readonly oauth: OAuthService;
  /** 0.3.32 settings changed from the admin panel. */
  readonly live: LiveSettings;
  /** Closed beta: spots, and whether online matches are open. */
  readonly beta: Beta;
  private conns = new Set<Conn>();
  private online = new Map<string, Conn>();
  private queues = new Map<string, Queue>();
  private pending = new Map<string, Pending>();
  readonly rooms = new Map<string, Room>();
  private inRoom = new Map<string, string>();
  /** 0.3.10: who is watching which room. */
  private watching = new Map<string, string>();
  /** 0.3.11 parties. */
  private parties = new Map<string, Party>();
  private partyOf = new Map<string, string>();
  private held = new Map<string, HeldResult>();
  private rematches = new Map<string, Rematch>();
  private lobbyDirty = false;
  private timers: NodeJS.Timeout[] = [];
  /** Matches are set up one at a time, see startRoom. */
  private lastSetup: Promise<void> = Promise.resolve();
  private rng = createRng(`hub:${Date.now()}`);

  constructor(readonly cfg: ServerConfig, readonly historical: HistoricalSource | null, readonly log: (m: string) => void = console.log) {
    this.live = new LiveSettings(cfg);
    this.store = new PlayerStore(cfg.dataDir, cfg.seasonId);
    this.accounts = new AccountStore(cfg.dataDir);
    this.beta = new Beta(cfg, this.live, this.accounts, this.store);
    this.cups = new CupStore(cfg.dataDir);
    this.audit = new AuditLog(cfg.dataDir);
    this.audit.nameOf = (id) => this.store.get(id)?.name;
    this.oauth = new OAuthService(cfg.oauth, this.accounts, (cs) => {
      const closed = this.beta.signupsClosed();
      if (closed) throw new AccountError(closed, 403);
      return this.store.createForAccount(cs).id;
    });
    this.timers.push(setInterval(() => this.tickCups(), 30_000));
    this.timers.push(setInterval(() => this.tickQueues(), 500));
    this.timers.push(setInterval(() => { if (this.lobbyDirty) { this.lobbyDirty = false; this.broadcastLobby(); } }, 500));
  }

  shutdown() {
    for (const t of this.timers) clearInterval(t);
    for (const r of this.rooms.values()) r.stop();
    for (const p of this.pending.values()) clearTimeout(p.timer);
    for (const r of this.rematches.values()) clearTimeout(r.timer);
    this.store.flush();
    this.accounts.flush();
    this.cups.flush();
  }

  // ---------------------------------------------------------------- 0.3.14 developer panel
  isOnline(playerId: string) { return this.online.has(playerId); }
  roomOf(playerId: string) { return this.inRoom.get(playerId); }

  /** Disconnect a player (they may reconnect unless banned). */
  kick(playerId: string, reason = 'Disconnected by the NULL team.') {
    const c = this.online.get(playerId);
    if (!c) return false;
    this.send(c, { t: 'error', code: 'kicked', message: reason });
    this.online.delete(playerId); this.leaveQueue(playerId); c.player = null; c.ws.close(4004, 'kicked');
    this.lobbyDirty = true;
    return true;
  }

  /** Team message to one player or everyone. Stored in each inbox; online players get it now. */
  message(text: string, to: string | 'all'): number {
    const at = new Date().toISOString();
    const targets = to === 'all' ? this.store.all().map((p) => p.id) : [to];
    let live = 0;
    for (const pid of targets) {
      const m: InboxMessage = { id: `msg_${randomBytes(5).toString('hex')}`, text, from: 'NULL team', at, broadcast: to === 'all', delivered: false };
      this.store.addInbox(pid, m);
      if (this.online.has(pid)) { this.deliverInbox(this.store.get(pid)!); live++; }
    }
    return live;
  }

  /**
   * 0.3.32: the one place that runs after a player's cosmetics change (admin grant or block, or something earned).
   * Sends the new record to the player if they are online.
   */
  cosmeticsChanged(playerId: string) {
    // 0.3.34: take off anything on the avatar that is no longer owned.
    const worn = this.store.get(playerId)?.avatar;
    if (worn && this.store.setAvatar(playerId, worn)) this.avatarChanged(playerId);
    this.store.setFinish(playerId, this.store.get(playerId)?.finish);
    const rec = this.store.get(playerId);
    if (rec?.banner && !this.store.mayShow(playerId, `banner:${rec.banner}`)) { rec.banner = undefined; this.avatarChanged(playerId); }
    this.sendTo(playerId, { t: 'cosmetics', cosmetics: this.store.cosmeticsOf(playerId) });
    this.lobbyDirty = true;
  }

  /** 0.3.34: show a new avatar in the lobby and to the player's party. Running matches keep the look they started with. */
  private avatarChanged(playerId: string) {
    const party = this.parties.get(this.partyOf.get(playerId) ?? '');
    if (party) this.sendParty(party);
    this.lobbyDirty = true;
  }

  /** 0.3.34: a player saved an avatar, or reports completed tasks. Items only the server can count are not taken from a client. */
  private saveAvatar(playerId: string, msg: Extract<ClientMsg, { t: 'avatar' }>) {
    const earned = Array.isArray(msg.earned) ? msg.earned.slice(0, 1000).filter((k): k is string => typeof k === 'string' && !isLootKey(k) && !isSeasonKey(k) && (isFinishKey(k) || (k.startsWith('avatar.') && !serverOnly(k)))) : [];
    if (earned.length && this.store.markEarned(playerId, earned)) this.cosmeticsChanged(playerId);
    if (msg.avatar !== undefined && this.store.setAvatar(playerId, msg.avatar)) this.avatarChanged(playerId);
    if (msg.finish !== undefined) this.store.setFinish(playerId, msg.finish);
    if (msg.banner !== undefined && this.store.setBanner(playerId, msg.banner)) this.avatarChanged(playerId);
    if (msg.badge !== undefined && this.store.setBadge(playerId, msg.badge)) this.avatarChanged(playerId);
  }

  // ---------------------------------------------------------------- 0.3.44 chests, wheel, daily chest
  /** Call after changing a player's chests from outside, for example with store.giveChests. */
  lootChanged(playerId: string) { this.sendLoot(playerId); }
  private sendLoot(playerId: string, extra: Omit<Extract<ServerMsg, { t: 'loot' }>, 't' | 'book' | 'now'> = {}) { this.sendTo(playerId, { t: 'loot', book: this.store.lootOf(playerId), now: Date.now(), ...extra }); }

  /** A finished online match: spin the wheel (or add a third of a spin) and keep the chest before anybody sees it. */
  private spin(room: Room, r: SeatResult, left: boolean): SpinOutcome | undefined {
    if (this.live.isOff('loot')) return undefined;
    const pl = r.result.player;
    const got = countMatch(this.store.lootOf(r.playerId), { mode: room.mode, victory: r.result.victory, trades: pl.metrics.completedTrades, seconds: playedSeconds(room.match, pl.id), autopilot: !!r.result.autopilot?.length, forfeited: left }, roll);
    if (!got) return undefined;
    this.store.setLoot(r.playerId, got.book);
    this.sendLoot(r.playerId);
    return got.outcome;
  }

  private loot(playerId: string, msg: Extract<ClientMsg, { t: 'lootOpen' | 'lootMake' | 'lootDaily' | 'lootMatch' }>) {
    if (this.live.isOff('loot')) return this.sendLoot(playerId, msg.t === 'lootMatch' ? { spin: null } : { error: 'Chests are switched off right now. Yours are kept.' });
    const book = this.store.lootOf(playerId), has = (key: string) => this.store.hasItem(playerId, key);
    if (msg.t === 'lootOpen') {
      const got = openChest(book, msg.chest, has, roll);
      if (!got) return this.sendLoot(playerId, { error: 'You have no chest of that kind.' });
      this.store.setLoot(playerId, got.book);
      if (!got.prize.shards && this.store.markEarned(playerId, [got.prize.key])) this.cosmeticsChanged(playerId);
      return this.sendLoot(playerId, { prize: got.prize });
    }
    if (msg.t === 'lootMake') {
      const got = makeItem(book, String(msg.key), has);
      if (!got) return this.sendLoot(playerId, { error: 'You need more shards for that, or you have it already.' });
      this.store.setLoot(playerId, got.book);
      if (this.store.markEarned(playerId, [got.item.key])) this.cosmeticsChanged(playerId);
      return this.sendLoot(playerId, { made: got.item.key });
    }
    if (msg.t === 'lootDaily') {
      const got = claimDaily(book, Date.now());
      if (!got) return this.sendLoot(playerId, { error: 'You already collected today\'s chest.' });
      this.store.setLoot(playerId, got.book);
      return this.sendLoot(playerId, { daily: got.chest });
    }
    // The server did not see this match, so it is only ever worth a third of a spin, and only so often.
    const p = this.store.get(playerId)!, now = Date.now(), day = dayOf(now), seen = p.lootReports?.day === day ? p.lootReports : { day, count: 0, at: p.lootReports?.at ?? 0 };
    const seconds = Number(msg.seconds) || 0, trades = Number(msg.trades) || 0;
    const early = now - seen.at < Math.max(REPORT_RULES.gapSeconds, Math.min(seconds, 3600)) * 1000 * REPORT_RULES.clockSlack;
    const got = early || seen.count >= REPORT_RULES.perDay ? null : countMatch(book, { mode: 'bots', victory: false, trades, seconds }, roll);
    if (!got) return this.sendLoot(playerId, { spin: null });
    p.lootReports = { day, count: seen.count + 1, at: now };
    this.store.setLoot(playerId, got.book);
    this.sendLoot(playerId, { spin: got.outcome });
  }

  // ---------------------------------------------------------------- 0.3.32 admin panel
  /** Queue a change for a player's profile. Returns true when their game has it now, false when it waits for them. */
  remote(playerId: string, change: RemoteOp): boolean {
    this.store.queueOp(playerId, change);
    this.sendRemote(playerId);
    return this.online.has(playerId);
  }
  private sendRemote(playerId: string) {
    // A change that this player's game is too old for waits until they have updated.
    const version = this.online.get(playerId)?.version;
    const ops = this.store.get(playerId)?.remote?.filter((q) => opNeeds(q.change) === '0.3.32' || versionAtLeast(version, opNeeds(q.change)));
    if (ops?.length) this.sendTo(playerId, { t: 'remote', ops });
  }
  /** Pay the Seasonal Bank milestones a player has just reached, and show them the new items and chests. */
  private payMilestones(playerId: string): number[] {
    const reached = this.store.payMilestones(playerId);
    if (reached.length) { this.cosmeticsChanged(playerId); this.lootChanged(playerId); }
    return reached;
  }
  /** The bank or name changed on the server: tell the player's game and the lobby. */
  playerChanged(playerId: string, what: 'bank' | 'name') {
    const p = this.store.get(playerId);
    if (!p) return;
    if (what === 'bank') this.payMilestones(playerId);
    this.sendTo(playerId, what === 'bank' ? { t: 'bank', bank: this.store.bank(p) } : { t: 'name', name: p.name });
    this.lobbyDirty = true;
  }
  /** Live settings changed: apply switches now. */
  settingsChanged() {
    for (const [pid] of this.online) this.sendTo(pid, { t: 'switches', off: this.live.data.off });
    for (const q of this.queues.values()) for (const e of [...q.entries]) {
      const why = this.closedReason(q.mode ?? 'ranked', q.format, q.preset, q.stake);
      if (why) this.unqueue(e.playerId, why);
    }
    if (this.live.isOff('parties')) for (const id of [...this.parties.keys()]) this.disbandParty(id);
    if (this.live.isOff('rematch')) for (const id of [...this.rematches.keys()]) this.closeRematch(id, 'Rematches are switched off right now.');
    if (this.live.isOff('spectating')) for (const pid of [...this.watching.keys()]) this.stopWatching(pid);
  }
  private closedReason(mode: QueueMode, format: string, preset: string, stake?: number): string | null {
    if (this.live.data.maintenance !== null) return this.live.data.maintenance;
    if (this.beta.waiting) return BETA_CLOSED;
    if (this.live.isOff(mode)) return `${QUEUE_LABEL[mode]} online matches are switched off right now.`;
    if (stake && this.live.data.pot.stakesOff.includes(stake)) return `The $${stake.toLocaleString('en-US')} stake is switched off right now.`;
    if (this.live.data.formatsOff.includes(format)) return `${FORMATS[format as MatchFormat]?.label ?? 'That format'} is switched off right now.`;
    if (!isFixedMode(mode) && !this.cfg.presets.includes(preset)) return 'This server does not offer that match length.';
    return null;
  }
  adminQueues() {
    return [...this.queues.values()].filter((q) => q.entries.length).map((q) => ({ key: q.key, format: q.format, preset: q.preset, market: q.market, mode: q.mode ?? 'ranked', startsInMs: Math.max(0, (q.formAt ?? Date.now()) - Date.now()), players: q.entries.map((e) => ({ playerId: e.playerId, name: this.store.get(e.playerId)?.name ?? 'Player', waitingMs: Date.now() - e.joinedAt })) }));
  }
  adminParties() {
    return [...this.parties.values()].map((p) => ({ id: p.id, members: p.members.map((m) => ({ playerId: m, name: this.store.get(m)?.name ?? 'Player', leader: m === p.leader })), invited: [...p.invited].filter(([, u]) => u > Date.now()).map(([m]) => this.store.get(m)?.name ?? 'Player') }));
  }
  /** Take a player (and their party) out of the queue. */
  unqueue(playerId: string, reason: string) {
    const party = this.parties.get(this.partyOf.get(playerId) ?? '');
    for (const m of party?.members ?? [playerId]) { this.leaveQueue(m); this.sendTo(m, { t: 'queue', state: 'idle', reason }); }
  }
  /** Start a queue now; bots fill the empty seats. */
  startQueue(key: string): boolean {
    const q = this.queues.get(key);
    if (!q?.entries.length) return false;
    q.formAt = 0;
    this.tickQueues();
    return true;
  }
  disbandParty(id: string): boolean {
    const party = this.parties.get(id);
    if (!party) return false;
    party.invited.clear();
    for (const m of [...party.members]) if (this.partyOf.get(m) === id) this.leaveParty(m);
    this.parties.delete(id);
    this.lobbyDirty = true;
    return true;
  }
  /** Put chosen online players straight into a match together. Throws with the reason when it cannot. */
  async startFor(players: string[], o: { format: MatchFormat; preset: MatchLengthPreset; market: 'synthetic' | 'historical'; mode: QueueMode; stake?: number; twist?: TwistId | null }) {
    if (players.length > this.seatsFor(o.format)) throw new Error(`${FORMATS[o.format].label} has ${this.seatsFor(o.format)} seats.`);
    if (o.market === 'historical' && !this.historical?.available) throw new Error('This server has no real-history packs yet. Use the practice market.');
    const busy = () => { for (const pid of players) {
      const name = this.store.get(pid)?.name ?? 'That player';
      if (!this.online.has(pid)) throw new Error(`${name} is not online.`);
      if (this.inRoom.has(pid)) throw new Error(`${name} is already in a match.`);
      if ([...this.pending.values()].some((p) => p.players.includes(pid))) throw new Error(`${name} is about to start a match.`);
      if (o.stake && !canStake(this.store.bank(this.store.get(pid)!).net, o.stake)) throw new Error(`${name} does not have $${o.stake.toLocaleString('en-US')} in the Seasonal Bank.`);
    } };
    busy();
    for (const pid of players) { this.leaveQueue(pid); this.sendTo(pid, { t: 'queue', state: 'idle' }); this.stopWatching(pid, false); }
    return this.startRoom(o, players);
  }
  /** End a running match: 'settle' pays out on the current standings, 'cancel' counts for nobody. */
  endRoom(id: string, how: 'settle' | 'cancel', reason: string): boolean {
    const room = this.rooms.get(id);
    if (!room || room.finished) return false;
    if (how === 'settle') { room.endNow(); return true; }
    const players = [...room.byPlayer.keys()];
    room.callOff(reason);
    // A match that is called off costs nobody anything: whoever left it early gets their stake back.
    const stake = room.match.pot?.stake;
    if (stake) for (const pid of room.leavers) if (this.store.adjustBank(pid, stake, 'Stake returned: the match was called off')) this.playerChanged(pid, 'bank');
    for (const pid of players) this.inRoom.delete(pid);
    for (const [pid, rid] of this.watching) if (rid === id) this.watching.delete(pid);
    this.rooms.delete(id);
    this.lobbyDirty = true;
    return true;
  }
  /** Take one player out of their match. For them it counts as leaving. */
  removeFromMatch(playerId: string): boolean {
    const room = this.rooms.get(this.inRoom.get(playerId) ?? '');
    if (!room) return false;
    const r = room.leave(playerId);
    if (r) this.payOut(room, r, !!r.result.forfeited);
    this.lobbyDirty = true;
    return true;
  }

  private deliverInbox(p: PlayerRecord) {
    const c = this.online.get(p.id);
    if (!c || !p.inbox?.some((m) => !m.delivered)) return;
    for (const m of [...p.inbox].reverse()) if (!m.delivered) { this.send(c, { t: 'announce', id: m.id, text: m.text, from: m.from, at: m.at, broadcast: m.broadcast }); m.delivered = true; }
    this.store.save();
  }

  /** 0.3.12: move Clan Cups along and hand out prizes when one finishes. */
  tickCups(now?: string) {
    for (const a of this.cups.tick(now)) {
      this.store.addTrophy(a.playerId, { cupId: a.cup.id, cup: a.cup.name, tag: a.tag, place: a.prize.place, trophy: a.prize.trophy, title: a.prize.title, banner: a.prize.banner, at: new Date().toISOString() });
    }
  }

  stats() {
    return { online: this.online.size, connections: this.conns.size, rooms: this.rooms.size, queued: [...this.queues.values()].reduce((a, q) => a + q.entries.length, 0), players: this.store.size };
  }

  // ---------------------------------------------------------------- connections
  connect(ws: WebSocket) {
    if (this.conns.size >= this.cfg.maxClients) { ws.close(1013, 'Server full'); return; }
    const c: Conn = { ws, player: null, bucket: 40, bucketAt: Date.now(), alive: true };
    this.conns.add(c);
    ws.on('pong', () => { c.alive = true; });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return;
      if (!this.allow(c)) { this.send(c, { t: 'error', code: 'rate', message: 'Too many messages.' }); return; }
      let msg: ClientMsg;
      try { msg = JSON.parse(data.toString()); } catch { return; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;
      try { this.handle(c, msg); } catch (e) { this.log(`handler error: ${(e as Error).stack}`); }
    });
    ws.on('close', () => this.disconnect(c));
    ws.on('error', () => {});
  }

  /** Heartbeat: drop sockets that stopped answering pings. */
  heartbeat() {
    for (const c of this.conns) {
      if (!c.alive) { c.ws.terminate(); continue; }
      c.alive = false;
      try { c.ws.ping(); } catch { /* closed */ }
    }
  }

  private allow(c: Conn) {
    const now = Date.now();
    c.bucket = Math.min(40, c.bucket + ((now - c.bucketAt) / 1000) * 20);
    c.bucketAt = now;
    if (c.bucket < 1) return false;
    c.bucket -= 1;
    return true;
  }

  private send(c: Conn, msg: ServerMsg) {
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg), { compress: COMPRESSED.has(msg.t) });
  }

  private sendTo(playerId: string, msg: ServerMsg) {
    const c = this.online.get(playerId);
    if (c) this.send(c, msg);
  }

  private disconnect(c: Conn) {
    this.conns.delete(c);
    const p = c.player;
    if (!p || this.online.get(p.id) !== c) return;
    this.online.delete(p.id);
    this.leaveQueue(p.id);
    const roomId = this.inRoom.get(p.id);
    if (roomId) this.rooms.get(roomId)?.detach(p.id);
    this.stopWatching(p.id, false);
    this.leaveParty(p.id);
    this.dropRematch(p.id);
    this.lobbyDirty = true;
  }

  // ---------------------------------------------------------------- parties (0.3.11)
  private partyInfo(party: Party, forPlayer: string): PartyInfo {
    const name = (pid: string) => this.store.get(pid)?.name ?? 'Player';
    const now = Date.now();
    return {
      id: party.id, leader: name(party.leader),
      members: party.members.map((pid) => ({ id: pid, name: name(pid), rank: this.online.get(pid)?.rank, avatar: this.store.get(pid)?.avatar, banner: this.store.get(pid)?.banner, badge: this.store.get(pid)?.badge, you: pid === forPlayer })),
      pending: [...party.invited].filter(([, until]) => until > now).map(([pid]) => name(pid)),
    };
  }

  private sendParty(party: Party) { for (const pid of party.members) this.sendTo(pid, { t: 'party', party: this.partyInfo(party, pid) }); }

  private partyInvite(c: Conn, rawName: unknown) {
    const p = c.player!;
    const fail = (message: string) => this.send(c, { t: 'error', code: 'party', message });
    const want = typeof rawName === 'string' ? rawName.trim().toLowerCase() : '';
    const target = [...this.online.values()].find((x) => x.player && x.player.name.toLowerCase() === want)?.player;
    if (!target) return fail('That player is not online on this server.');
    if (target.id === p.id) return fail('That is you.');
    let party = this.parties.get(this.partyOf.get(p.id) ?? '');
    if (party && party.members.includes(target.id)) return fail(`${target.name} is already in your party.`);
    if (party && party.members.length >= PARTY_RULES.maxSize) return fail(`Parties hold up to ${PARTY_RULES.maxSize} players.`);
    if (!party) {
      party = { id: `p_${randomBytes(4).toString('hex')}`, leader: p.id, members: [p.id], invited: new Map() };
      this.parties.set(party.id, party);
      this.partyOf.set(p.id, party.id);
    }
    party.invited.set(target.id, Date.now() + PARTY_RULES.inviteSeconds * 1000);
    this.sendTo(target.id, { t: 'partyInvite', partyId: party.id, from: p.name });
    this.sendParty(party);
  }

  private partyAnswer(c: Conn, partyId: unknown, accept: boolean) {
    const p = c.player!;
    const party = this.parties.get(String(partyId));
    const until = party?.invited.get(p.id);
    if (!party || !until) return this.send(c, { t: 'error', code: 'party', message: 'That invite has expired.' });
    party.invited.delete(p.id);
    if (!accept || until < Date.now()) { this.sendParty(party); if (accept) this.send(c, { t: 'error', code: 'party', message: 'That invite has expired.' }); return; }
    if (party.members.length >= PARTY_RULES.maxSize) return this.send(c, { t: 'error', code: 'party', message: 'That party is full.' });
    this.leaveParty(p.id);
    this.leaveQueue(p.id);
    // Joining a party that is already searching would split it: take the party out of the queue.
    for (const m of party.members) this.leaveQueue(m);
    party.members.push(p.id);
    this.partyOf.set(p.id, party.id);
    this.sendParty(party);
    this.lobbyDirty = true;
  }

  private leaveParty(playerId: string) {
    const party = this.parties.get(this.partyOf.get(playerId) ?? '');
    this.partyOf.delete(playerId);
    if (!party) return;
    party.members = party.members.filter((m) => m !== playerId);
    for (const m of party.members) this.leaveQueue(m);
    if (this.online.has(playerId)) this.sendTo(playerId, { t: 'party', party: null });
    if (party.members.length <= 1 && ![...party.invited.values()].some((u) => u > Date.now())) {
      for (const m of party.members) { this.partyOf.delete(m); this.sendTo(m, { t: 'party', party: null }); }
      this.parties.delete(party.id);
      return;
    }
    if (party.leader === playerId) party.leader = party.members[0];
    this.sendParty(party);
  }

  private stopWatching(playerId: string, notify = true) {
    const rid = this.watching.get(playerId);
    if (!rid) return;
    this.watching.delete(playerId);
    const room = this.rooms.get(rid);
    if (!room) return;
    if (notify) room.unspectate(playerId);
    else room.spectators.delete(playerId);
  }

  private spectate(c: Conn, matchId?: string, seatId?: string) {
    const p = c.player!;
    const fail = (message: string) => this.send(c, { t: 'error', code: 'spectate', message });
    if (this.inRoom.has(p.id)) return fail('Finish your own match first.');
    const live = [...this.rooms.values()].filter((r) => !r.finished);
    const room = matchId ? this.rooms.get(String(matchId)) : live.sort((a, b) => b.byPlayer.size - a.byPlayer.size || a.startedAt - b.startedAt)[0];
    if (!room || room.finished) return fail(matchId ? 'That match has ended.' : 'No online matches are running right now.');
    this.leaveQueue(p.id);
    if (this.watching.get(p.id) !== room.id) this.stopWatching(p.id, false);
    const err = room.spectate(p.id, (m) => this.sendTo(p.id, m), seatId);
    if (err) return fail(err);
    this.watching.set(p.id, room.id);
    this.lobbyDirty = true;
  }

  /** 0.3.10 friends: whether a player is connected, and what they are doing. */
  presence(playerId: string): { online: boolean; status: 'offline' | 'idle' | 'queue' | 'match'; matchId?: string; rank?: string } {
    const c = this.online.get(playerId);
    if (!c) return { online: false, status: 'offline' };
    const matchId = this.inRoom.get(playerId);
    if (matchId) return { online: true, status: 'match', matchId, rank: c.rank };
    const queued = [...this.queues.values()].some((q) => q.entries.some((e) => e.playerId === playerId));
    return { online: true, status: queued ? 'queue' : 'idle', rank: c.rank };
  }

  liveMatches(): LiveMatch[] {
    return [...this.rooms.values()].filter((r) => !r.finished).map((r) => ({
      matchId: r.id, format: r.format, preset: r.preset, humans: [...r.seats.values()].filter((s) => !s.left).map((s) => s.name),
      phase: r.match.phase, spectators: r.spectators.size, startedAt: r.startedAt,
    })).sort((a, b) => b.humans.length - a.humans.length || a.startedAt - b.startedAt).slice(0, 12);
  }

  // ---------------------------------------------------------------- messages
  private handle(c: Conn, msg: ClientMsg) {
    if (msg.t === 'hello') return this.hello(c, msg);
    if (msg.t === 'ping') return this.send(c, { t: 'pong', c: Number(msg.c) || 0, s: Date.now() });
    const p = c.player;
    if (!p) return this.send(c, { t: 'error', code: 'hello', message: 'Say hello first.' });
    const room = this.rooms.get(this.inRoom.get(p.id) ?? '');
    switch (msg.t) {
      case 'queue': this.stopWatching(p.id, false); return this.joinQueue(c, msg);
      case 'unqueue': { const party = this.parties.get(this.partyOf.get(p.id) ?? ''); for (const m of party?.members ?? [p.id]) { this.leaveQueue(m); this.sendTo(m, { t: 'queue', state: 'idle', reason: m === p.id ? undefined : `${p.name} left the queue.` }); } return; }
      case 'accept': case 'decline': return this.respond(p.id, String(msg.matchId), msg.t === 'accept');
      case 'ready': return room?.ready(p.id);
      case 'order': { if (!room) return this.send(c, { t: 'orderAck', clientOrderId: '', ok: false, error: 'You are not in a match.' }); const r = room.order(p.id, msg.req); return this.send(c, { t: 'orderAck', clientOrderId: r.clientOrderId, ok: r.ok, error: r.error }); }
      case 'cancel': { const ok = room?.cancel(p.id, msg.orderId) ?? false; return this.send(c, { t: 'cancelAck', orderId: String(msg.orderId).slice(0, 80), ok }); }
      case 'history': return room?.history(p.id, msg.symbol);
      case 'emote': if (!p.flags?.muted) room?.emote(p.id, msg.emote); return;
      case 'spectate': if (this.live.isOff('spectating')) return this.send(c, { t: 'error', code: 'spectate', message: 'Watching matches is switched off right now.' }); return this.spectate(c, typeof msg.matchId === 'string' ? msg.matchId.slice(0, 40) : undefined, typeof msg.seatId === 'string' ? msg.seatId.slice(0, 20) : undefined);
      case 'unspectate': this.stopWatching(p.id); this.lobbyDirty = true; return;
      case 'partyInvite': if (this.live.isOff('parties')) return this.send(c, { t: 'error', code: 'party', message: 'Parties are switched off right now.' }); return this.partyInvite(c, msg.name);
      case 'partyAccept': case 'partyDecline': return this.partyAnswer(c, msg.partyId, msg.t === 'partyAccept');
      case 'avatar': return this.saveAvatar(p.id, msg);
      case 'lootOpen': case 'lootMake': case 'lootDaily': case 'lootMatch': return this.loot(p.id, msg);
      case 'partyLeave': this.leaveParty(p.id); this.lobbyDirty = true; return;
      case 'autopilot': { if (!room) return this.send(c, { t: 'autopilot', model: null, thoughts: [], error: 'You are not in a match.' }); const choice = (msg as { choice?: unknown }).choice ?? null; const err = choice !== null && this.live.isOff('autopilot') ? 'Autopilot is switched off right now.' : room.autopilot(p.id, choice); if (err) room.autopilotError(p.id, err); return; }
      // 0.3.30: leaving is a choice and is final. A dropped connection still keeps the seat (see disconnect).
      case 'profile': {
        // Reported by the player's own game: shown in the admin panel and the lobby, never used to decide a result.
        p.game = { ...cleanSnapshot(msg.profile), at: new Date().toISOString() };
        const rank = rankLabel(p.game.rank);
        if (rank !== c.rank) { c.rank = rank; this.lobbyDirty = true; }
        p.rank = rank;
        this.store.save();
        if (c.version !== p.game.version) { c.version = p.game.version; if (p.remote?.some((q) => opNeeds(q.change) !== '0.3.32')) this.sendRemote(p.id); }
        return;
      }
      case 'remoteAck': if (Array.isArray(msg.ids)) this.store.dropOps(p.id, msg.ids.slice(0, 500).map(String)); return;
      case 'rematch': return this.answerRematch(p.id, String(msg.matchId), msg.want === true);
      case 'leave': { if (!room) return; const r = room.leave(p.id); if (r) this.payOut(room, r, !!r.result.forfeited); this.lobbyDirty = true; return; }
    }
  }

  private hello(c: Conn, msg: Extract<ClientMsg, { t: 'hello' }>) {
    if (msg.protocol !== PROTOCOL_VERSION) {
      this.send(c, { t: 'error', code: 'protocol', message: `This server speaks protocol ${PROTOCOL_VERSION}; update NULL to play online.` });
      c.ws.close(1008, 'protocol');
      return;
    }
    let name = cleanName(msg.name);
    let player: PlayerRecord | null = null;
    let token = '';
    const account = this.accounts.session(msg.session);
    if (account) {
      // Signed in: the account's player record, under the account callsign.
      player = this.store.get(account.playerId) ?? null;
      if (!player) { player = this.store.createForAccount(account.callsign); account.playerId = player.id; this.accounts.save(); }
      name = account.callsign;
      this.store.touch(player, name, typeof msg.rank === 'string' ? msg.rank.slice(0, 24) : undefined);
    } else if (this.cfg.accounts === 'required') {
      this.send(c, { t: 'error', code: 'account', message: msg.session ? 'Your sign-in has expired. Sign in again to play online.' : 'Sign in to play online. Create a free account in Settings > Online.' });
      c.ws.close(4001, 'account');
      return;
    } else {
      player = this.store.find(msg.token);
      token = msg.token ?? '';
      if (!player) ({ player, token } = this.store.create(name));
      else this.store.touch(player, name);
    }
    if (isBanned(player)) {
      const b = player.banned!;
      this.send(c, { t: 'error', code: 'account', message: `This account is banned${b.until ? ` until ${b.until.slice(0, 10)}` : ''}: ${b.reason}` });
      c.ws.close(4003, 'banned');
      return;
    }
    // One live connection per player: a new one takes over (e.g. after a crash or on another PC).
    const prev = this.online.get(player.id);
    if (prev && prev !== c) { prev.player = null; prev.ws.close(4000, 'Signed in elsewhere'); }
    c.player = player;
    c.rank = typeof msg.rank === 'string' ? msg.rank.slice(0, 24) : undefined;
    this.online.set(player.id, c);
    this.store.payMilestones(player.id); // banks from before milestones existed
    const markets = this.cfg.rankedMarket === 'historical' && this.historical?.available ? ['historical'] : ['synthetic', ...(this.historical?.available ? ['historical'] : [])];
    this.send(c, { t: 'welcome', playerId: player.id, token, name: player.name, avatar: player.avatar, finish: player.finish, bank: this.store.bank(player), server: { name: this.cfg.name, version: SERVER_VERSION, markets, queueWaitSeconds: this.cfg.queueWaitSeconds, modes: QUEUE_MODES }, protocol: PROTOCOL_VERSION });
    const roomId = this.inRoom.get(player.id);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (room && !room.finished) room.attach(player.id, (m) => this.sendTo(player!.id, m));
    const held = this.held.get(player.id);
    if (held) { this.send(c, held.msg); this.held.delete(player.id); }
    this.cosmeticsChanged(player.id);
    this.sendLoot(player.id);
    if (this.live.data.off.length) this.send(c, { t: 'switches', off: this.live.data.off });
    this.sendRemote(player.id);
    this.deliverInbox(player);
    this.lobbyDirty = true;
    this.broadcastLobby();
  }

  // ---------------------------------------------------------------- lobby
  private lobbyPlayers(): LobbyPlayer[] {
    return [...this.online.values()].filter((c) => c.player).map((c) => {
      const p = c.player!;
      const status = this.inRoom.has(p.id) ? 'match' : [...this.queues.values()].some((q) => q.entries.some((e) => e.playerId === p.id)) ? 'queue' : 'idle';
      return { id: p.id, name: p.name, seasonBank: this.store.bank(p).net, rank: c.rank, status, avatar: p.avatar, banner: p.banner } as LobbyPlayer;
    }).sort((a, b) => b.seasonBank - a.seasonBank || a.name.localeCompare(b.name));
  }

  broadcastLobby() {
    const players = this.lobbyPlayers();
    const queues: Record<string, number> = {};
    for (const q of this.queues.values()) if (q.entries.length) queues[q.key] = q.entries.length;
    const live = this.liveMatches();
    for (const c of this.online.values()) this.send(c, { t: 'lobby', players: players.map((p) => ({ ...p, you: p.id === c.player?.id })), queues, online: players.length, live });
  }

  // ---------------------------------------------------------------- matchmaking
  private joinQueue(c: Conn, msg: Extract<ClientMsg, { t: 'queue' }>) {
    const mode: QueueMode = QUEUE_MODES.includes(msg.mode!) ? msg.mode! : 'ranked';
    // Last Trader Standing and Winner Takes All have one shape: eight traders, their own length, the practice market.
    if (isFixedMode(mode)) msg = { ...msg, format: 'solo', preset: mode };
    const p = c.player!;
    if (this.inRoom.has(p.id)) return this.send(c, { t: 'queue', state: 'idle', reason: 'You are already in a match.' });
    if (!(msg.format in FORMATS)) return this.send(c, { t: 'queue', state: 'idle', reason: 'Unknown format.' });
    if (!(msg.preset in MATCH_LENGTH_PRESETS) || (!isFixedMode(mode) && !this.cfg.presets.includes(msg.preset))) return this.send(c, { t: 'queue', state: 'idle', reason: 'This server does not offer that match length.' });
    const hasHistory = !!this.historical?.available;
    // 0.3.13: ranked runs on real history whenever the server has it (RANKED_MARKET=player restores the old choice).
    // 0.3.18: Casual is a separate queue. 0.3.39 (owner's choice): it plays the practice market, where explosions, crashes and rumours happen.
    const closed = this.closedReason(mode, msg.format, msg.preset, mode === 'winner' ? msg.stake : undefined);
    if (closed) return this.send(c, { t: 'queue', state: 'idle', reason: closed });
    const market = queueMarketFor(mode, this.cfg.rankedMarket, msg.market, hasHistory);
    if (market === 'historical' && !hasHistory) return this.send(c, { t: 'queue', state: 'idle', reason: 'This server has no historical packs yet. Queue for the synthetic market instead.' });
    const party = this.parties.get(this.partyOf.get(p.id) ?? '');
    const group = party ? party.members.filter((m) => this.online.has(m)) : [p.id];
    if (party && party.leader !== p.id) return this.send(c, { t: 'queue', state: 'idle', reason: 'Your party leader starts the search for everyone.' });
    if (group.some((m) => this.inRoom.has(m))) return this.send(c, { t: 'queue', state: 'idle', reason: 'Someone in your party is still in a match.' });
    if (group.length > this.seatsFor(msg.format)) return this.send(c, { t: 'queue', state: 'idle', reason: `Your party has ${group.length} players; pick a format with at least that many seats.` });
    const stake = mode === 'winner' ? msg.stake : undefined;
    if (mode === 'winner') {
      const no = (reason: string) => this.send(c, { t: 'queue', state: 'idle', reason });
      if (!isStake(stake)) return no('Pick one of the stakes on offer.');
      if (group.length > 1) return no('Winner Takes All is every trader for themselves. Leave your party to play it.');
      if (!canStake(this.store.bank(p).net, stake)) return no(`You need $${stake.toLocaleString('en-US')} in your Seasonal Bank for that stake.`);
    }
    for (const m of group) { this.leaveQueue(m); this.stopWatching(m, false); this.dropRematch(m); }
    const key = queueKey(msg.format, msg.preset, market, mode, stake);
    let q = this.queues.get(key);
    if (!q) this.queues.set(key, (q = { key, stake, format: msg.format, preset: msg.preset, market, mode, entries: [], formAt: null }));
    const at = Date.now();
    for (const m of group) q.entries.push({ playerId: m, joinedAt: at, party: party?.id });
    if (q.formAt === null) q.formAt = Date.now() + this.cfg.queueWaitSeconds * 1000;
    this.lobbyDirty = true;
    this.tickQueues();
  }

  private leaveQueue(playerId: string) {
    for (const q of this.queues.values()) {
      const n = q.entries.length;
      q.entries = q.entries.filter((e) => e.playerId !== playerId);
      if (q.entries.length !== n) this.lobbyDirty = true;
      if (!q.entries.length) q.formAt = null;
    }
  }

  private seatsFor(format: MatchFormat) { const f = FORMATS[format]; return f.teams * f.teamSize; }

  private tickQueues() {
    const now = Date.now();
    for (const q of this.queues.values()) {
      q.entries = q.entries.filter((e) => this.online.has(e.playerId));
      if (!q.entries.length) { q.formAt = null; continue; }
      const seats = this.seatsFor(q.format);
      if (q.entries.length >= seats || (q.formAt !== null && now >= q.formAt)) {
        const take = takeGroups(q.stake ? this.mayMeet(q.entries) : q.entries, seats);
        if (!take.length) continue;
        const ids = new Set(take.map((e) => e.playerId));
        q.entries = q.entries.filter((e) => !ids.has(e.playerId));
        q.formAt = q.entries.length ? now + this.cfg.queueWaitSeconds * 1000 : null;
        this.propose(q, take.map((e) => e.playerId), groupsOf(take));
        this.lobbyDirty = true;
        continue;
      }
      for (const e of q.entries) this.sendTo(e.playerId, { t: 'queue', state: 'searching', key: q.key, humans: q.entries.length, seats, startsInMs: Math.max(0, (q.formAt ?? now) - now) });
    }
  }

  /** For a pot: from the longest waiting on, everyone who may still meet all the others picked. The rest wait for the next match. */
  private mayMeet(entries: QueueEntry[]) {
    const ok: QueueEntry[] = [];
    for (const e of entries) if (ok.every((o) => this.store.mayMeetForPot(o.playerId, e.playerId, undefined, this.live.data.pot.sameRivalPerDay))) ok.push(e);
    return ok;
  }

  private previewSeats(format: MatchFormat, plan: Map<string, string>): Seat[] {
    const bySeat = new Map([...plan].map(([pid, sid]) => [sid, pid]));
    const f = FORMATS[format];
    const out: Seat[] = [];
    for (let team = 0; team < f.teams; team++) for (let slot = 0; slot < f.teamSize; slot++) {
      const id = team === 0 && slot === 0 ? 'player' : `c${team}-${slot}`;
      const pid = bySeat.get(id);
      const p = pid ? this.store.get(pid) : undefined;
      out.push({ id, name: p?.name ?? 'Bot', teamId: team, isBot: !p, human: !!p, you: false, seasonBank: p ? this.store.bank(p).net : undefined, rank: pid ? this.online.get(pid)?.rank : undefined, avatar: p?.avatar, banner: p?.banner });
    }
    return out;
  }

  private propose(q: Queue, players: string[], groups: string[][] = players.map((x) => [x])) {
    const plan = seatPlan(q.format, groups);
    const id = `m_${randomBytes(5).toString('hex')}`;
    const deadline = Date.now() + this.cfg.acceptSeconds * 1000;
    const pend: Pending = { id, queue: q, players, plan, accepted: new Set(), declined: new Set(), deadline, timer: setTimeout(() => this.resolvePending(id), this.cfg.acceptSeconds * 1000 + 50) };
    this.pending.set(id, pend);
    const seats = this.previewSeats(q.format, plan);
    for (const pid of players) this.sendTo(pid, { t: 'matchFound', matchId: id, format: q.format, seats: seats.map((s) => ({ ...s, you: s.human && s.name === this.store.get(pid)?.name })), deadlineMs: this.cfg.acceptSeconds * 1000, market: q.market, mode: q.mode ?? 'ranked', ...(q.stake ? { pot: potOf(q.stake, players.length, seats.length - players.length) } : {}) });
  }

  private respond(playerId: string, matchId: string, accept: boolean) {
    const p = this.pending.get(matchId);
    if (!p || !p.players.includes(playerId)) return;
    (accept ? p.accepted : p.declined).add(playerId);
    if (!accept) this.sendTo(playerId, { t: 'queue', state: 'idle', reason: 'Match declined.' });
    if (p.accepted.size + p.declined.size === p.players.length) this.resolvePending(matchId);
  }

  private async resolvePending(id: string) {
    const p = this.pending.get(id);
    if (!p) return;
    this.pending.delete(id);
    clearTimeout(p.timer);
    const stake = p.queue.stake, poor = (pid: string) => !!stake && !canStake(this.store.bank(this.store.get(pid)!).net, stake);
    const going = p.players.filter((pid) => p.accepted.has(pid) && this.online.has(pid) && !poor(pid));
    for (const pid of p.players) if (p.accepted.has(pid) && poor(pid)) this.sendTo(pid, { t: 'matchCancelled', reason: 'Your Seasonal Bank no longer covers the stake.', requeued: false });
    for (const pid of p.players) if (!p.accepted.has(pid) && !p.declined.has(pid)) this.sendTo(pid, { t: 'matchCancelled', reason: 'You did not accept in time.', requeued: false });
    if (!going.length) return;
    try {
      await this.startRoom(p.queue, going, id, p.plan);
    } catch (e) {
      this.log(`room start failed: ${(e as Error).message}`);
      for (const pid of going) this.sendTo(pid, { t: 'matchCancelled', reason: `The server could not start the match: ${(e as Error).message}`, requeued: false });
    }
  }

  /**
   * Setting up a match takes long enough to be felt by everyone else on the server (it makes up a whole price history), so
   * matches that start together are set up one after another, and the server answers everybody else in between.
   */
  async startRoom(q: Pick<Queue, 'format' | 'preset' | 'market'> & { mode?: QueueMode; stake?: number; /** Casual: this scenario, or none, instead of a drawn one. */ twist?: TwistId | null }, players: string[], id = `m_${randomBytes(5).toString('hex')}`, plan?: Map<string, string>, rosterSeed?: string) {
    // Theirs from now on: nobody can queue for another match while this one waits its turn.
    for (const pid of players) this.inRoom.set(pid, id);
    const before = this.lastSetup;
    let done = () => {};
    this.lastSetup = new Promise((r) => { done = r; });
    try {
      await before;
      await nextTurn();
      return await this.setUpRoom(q, players, id, plan, rosterSeed);
    } catch (e) {
      for (const pid of players) if (this.inRoom.get(pid) === id && !this.rooms.has(id)) this.inRoom.delete(pid);
      throw e;
    } finally { done(); }
  }

  private async setUpRoom(q: Parameters<Hub['startRoom']>[0], players: string[], id: string, plan?: Map<string, string>, rosterSeed?: string) {
    const humans: HumanEntry[] = players.map((pid) => {
      const rec = this.store.get(pid)!;
      return { playerId: pid, name: rec.name, rank: this.online.get(pid)?.rank, seasonBank: this.store.bank(rec).net, avatar: rec.avatar, banner: rec.banner, best: rec.bestTrade, finish: rec.finish, seatId: plan?.get(pid) };
    });
    // Two humans with the same name get a suffix inside the match.
    const seen = new Map<string, number>();
    for (const h of humans) { const k = h.name.toLowerCase(); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); if (n > 1) h.name = `${h.name} #${n}`; }
    const historical = q.market === 'historical' && this.historical ? await this.historical.pick(() => this.rng.next()) : undefined;
    const tuning = this.live.tuningFor(q.mode ?? 'ranked');
    const room = new Room({
      id, format: q.format, preset: q.preset, mode: q.mode ?? 'ranked', stake: q.stake, humans, historical, loopMs: this.cfg.tickMs, timeScale: this.cfg.timeScale,
      // The seed is secret (it generates every price): players only ever see the match id.
      seed: `online-${id}-${randomBytes(12).toString('hex')}`, rosterSeed,
      emotesOn: () => !this.live.isOff('emotes'), tradesOn: () => !this.live.isOff('rivaltrades'),
      tuning: q.twist === undefined ? tuning : { ...tuning, twist: q.twist },
      onSettled: (r, results) => this.settled(r, results),
      log: this.log,
    });
    this.rooms.set(id, room);
    if (q.stake) this.store.metForPot(players);
    for (const h of humans) this.inRoom.set(h.playerId, id);
    for (const h of humans) if (this.online.has(h.playerId)) room.attach(h.playerId, (m) => this.sendTo(h.playerId, m));
    room.start();
    this.lobbyDirty = true;
    return room;
  }

  /** Where a player stands, or nowhere while the leaderboard is off. */
  private standingOf(playerId: string) { return this.live.isOff('leaderboard') ? { place: null, players: 0, ahead: null } : this.store.standingOf(playerId); }

  /** Bank a player's result and send it (or hold it until they reconnect). Frees them for the next match. */
  private payOut(room: Room, r: SeatResult, left = false, rematch?: { matchId: string; others: number }) {
    const pm = r.result.player, placeBefore = this.standingOf(r.playerId).place;
    // 0.3.18: Casual pays into the Seasonal Bank like ranked; LP is applied by the client from the result, and Casual's is always 0.
    const bank = this.store.addProfit(r.playerId, r.profit, { format: room.format, preset: room.preset, placement: pm.placement, of: r.result.competitors.length, netReturn: pm.metrics.netReturn, ...(room.mode !== 'ranked' ? { mode: room.mode } : {}), ...(left ? { left: true } : {}) }) ?? { seasonId: this.cfg.seasonId, net: 0 };
    this.store.recordTrades(r.playerId, r.result);
    const reached = this.payMilestones(r.playerId);
    if (!left && this.store.countOnline(r.playerId, r.result.victory)) this.cosmeticsChanged(r.playerId);
    // Clan Cup and Championship tallies count ranked matches only (in Casual a model may have traded).
    // 0.3.30: leaving never adds to a tally, but a loss still counts.
    if (room.mode === 'ranked' && (!left || r.profit < 0)) this.cups.recordMatch(r.playerId, new Date().toISOString(), r.profit);
    const loot = this.spin(room, r, left);
    const msg: ServerMsg = { t: 'result', result: r.result, curves: r.curves, bank, profit: r.profit, season: { reached, next: this.store.nextMilestone(r.playerId), placeBefore, ...this.standingOf(r.playerId) }, ...(rematch ? { rematch } : {}), ...(loot ? { loot } : {}) };
    this.inRoom.delete(r.playerId);
    if (this.online.has(r.playerId)) this.sendTo(r.playerId, msg);
    else this.held.set(r.playerId, { msg, until: Date.now() + this.cfg.resultHoldMinutes * 60_000 });
  }

  private settled(room: Room, results: SeatResult[]) {
    const here = results.filter((r) => this.online.has(r.playerId));
    // No rematch for a pot: you choose to put your stake in again, and the limit on meeting the same rival stands.
    const again = here.length > 0 && room.mode !== 'winner' && !this.live.isOff('rematch');
    if (again) this.offerRematch(room, here);
    for (const r of results) this.payOut(room, r, false, again && here.includes(r) ? { matchId: room.id, others: here.length - 1 } : undefined);
    for (const [pid, rid] of this.watching) if (rid === room.id) this.watching.delete(pid);
    this.rooms.delete(room.id);
    for (const [k, h] of this.held) if (h.until < Date.now()) this.held.delete(k);
    this.lobbyDirty = true;
  }

  // ---------------------------------------------------------------- rematch
  /** The players still here may play again: same seats, same bots, new market. Seats of players who don't return go to bots. */
  private offerRematch(room: Room, here: SeatResult[]) {
    const seats = new Map(here.map((r) => [r.playerId, room.byPlayer.get(r.playerId)!.seatId]));
    const market = room.match.market.kind === 'historical' ? 'historical' : 'synthetic';
    this.rematches.set(room.id, {
      room: { format: room.format, preset: room.preset, mode: room.mode, rosterSeed: room.rosterSeed, market }, seats, answers: new Map(), startsAt: null,
      timer: setTimeout(() => this.closeRematch(room.id, 'The rematch offer has run out.'), REMATCH_RULES.offerSeconds * 1000),
    });
  }

  private closeRematch(id: string, reason: string, tell?: string[]) {
    const m = this.rematches.get(id);
    if (!m) return;
    clearTimeout(m.timer);
    this.rematches.delete(id);
    for (const pid of tell ?? m.seats.keys()) if (m.answers.get(pid) !== false && !this.inRoom.has(pid)) this.sendTo(pid, { t: 'rematch', matchId: id, state: 'closed', reason });
  }

  /** This player is doing something else (queueing, gone): the others should not wait for them. */
  private dropRematch(playerId: string) {
    for (const [id, m] of this.rematches) if (m.seats.has(playerId) && m.answers.get(playerId) !== false) this.answerRematch(playerId, id, false);
  }

  private answerRematch(playerId: string, id: string, want: boolean) {
    const m = this.rematches.get(id);
    if (!m || !m.seats.has(playerId) || (want && (this.inRoom.has(playerId) || [...this.pending.values()].some((x) => x.players.includes(playerId))))) {
      if (want) this.sendTo(playerId, { t: 'rematch', matchId: id, state: 'closed', reason: 'The rematch offer has run out.' });
      return;
    }
    const closed = want ? this.closedReason(m.room.mode, m.room.format, m.room.preset) : null;
    if (closed) return this.sendTo(playerId, { t: 'rematch', matchId: id, state: 'closed', reason: closed });
    if (want) { this.leaveQueue(playerId); this.stopWatching(playerId, false); }
    m.answers.set(playerId, want);
    const left = [...m.seats.keys()].filter((pid) => m.answers.get(pid) !== false && !this.inRoom.has(pid));
    const ready = left.filter((pid) => m.answers.get(pid));
    if (!left.length) return this.closeRematch(id, '');
    if (!ready.length) {
      // Whoever asked changed their mind: the offer stands, but nothing is counting down.
      if (m.startsAt !== null) { clearTimeout(m.timer); m.startsAt = null; m.timer = setTimeout(() => this.closeRematch(id, 'The rematch offer has run out.'), REMATCH_RULES.offerSeconds * 1000); }
    } else if (ready.length === left.length) return void this.startRematch(id);
    else if (m.startsAt === null) {
      clearTimeout(m.timer);
      m.startsAt = Date.now() + REMATCH_RULES.answerSeconds * 1000;
      m.timer = setTimeout(() => void this.startRematch(id), REMATCH_RULES.answerSeconds * 1000);
    }
    const names = ready.map((pid) => this.store.get(pid)?.name ?? 'Player');
    for (const pid of left) this.sendTo(pid, { t: 'rematch', matchId: id, state: 'open', ready: names, startsInMs: m.startsAt === null ? 0 : Math.max(0, m.startsAt - Date.now()) });
  }

  private async startRematch(id: string) {
    const m = this.rematches.get(id);
    if (!m) return;
    const going = [...m.seats.keys()].filter((pid) => m.answers.get(pid) && this.online.has(pid) && !this.inRoom.has(pid));
    this.closeRematch(id, 'The rematch started without you.', [...m.seats.keys()].filter((pid) => !going.includes(pid)));
    if (!going.length) return;
    // Ranked needs a real opponent: alone, you go back to the queue, so LP can't be farmed from the same bots without a search.
    if (m.room.mode === 'ranked' && going.length < 2) return this.joinQueue(this.online.get(going[0])!, { t: 'queue', format: m.room.format, preset: m.room.preset, market: m.room.market, mode: 'ranked' });
    try {
      await this.startRoom(m.room, going, undefined, new Map(going.map((pid) => [pid, m.seats.get(pid)!])), m.room.rosterSeed);
    } catch (e) {
      this.log(`rematch start failed: ${(e as Error).message}`);
      for (const pid of going) this.sendTo(pid, { t: 'rematch', matchId: id, state: 'closed', reason: 'The server could not start the rematch.' });
    }
  }
}

/** 0.3.13: which market a ranked queue uses. 'historical' policy: real history whenever the server has packs. */
export function rankedMarketFor(policy: 'historical' | 'player', requested: unknown, hasHistory: boolean): 'historical' | 'synthetic' {
  if (policy === 'historical') return hasHistory ? 'historical' : 'synthetic';
  return requested === 'historical' ? 'historical' : 'synthetic';
}

/** 0.3.11: take queue entries in order, keeping each party whole; a party that does not fit waits for the next match. */
export function takeGroups<E extends { playerId: string; party?: string }>(entries: E[], seats: number): E[] {
  const out: E[] = [];
  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.playerId)) continue;
    const group = e.party ? entries.filter((x) => x.party === e.party) : [e];
    group.forEach((x) => seen.add(x.playerId));
    if (out.length + group.length <= seats) out.push(...group);
  }
  return out;
}

export function groupsOf(entries: Array<{ playerId: string; party?: string }>): string[][] {
  const m = new Map<string, string[]>();
  for (const e of entries) { const k = e.party ?? e.playerId; m.set(k, [...(m.get(k) ?? []), e.playerId]); }
  return [...m.values()];
}

/** 0.3.39 (owner's choice): Casual always plays the practice market, where big moves and rumours happen. Ranked follows the server's rule. */
export function queueMarketFor(mode: QueueMode, policy: 'historical' | 'player', requested: unknown, hasHistory: boolean): 'historical' | 'synthetic' {
  return mode !== 'ranked' ? 'synthetic' : rankedMarketFor(policy, requested, hasHistory);
}
