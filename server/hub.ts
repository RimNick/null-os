import { randomBytes } from 'node:crypto';
import type { WebSocket } from 'ws';
import { FORMATS, type MatchFormat } from '../src/core/match/match';
import { MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../src/core/config';
import { createRng } from '../src/core/rng';
import { PROTOCOL_VERSION, queueKey, type ClientMsg, type LiveMatch, type LobbyPlayer, type PartyInfo, type QueueMode, type Seat, type ServerMsg } from '../src/core/net/protocol';
import type { ServerConfig } from './config';
import { AccountStore } from './accounts';
import { isBanned, PlayerStore, type InboxMessage, type PlayerRecord } from './store';
import { CupStore } from './cups';
import { serverOnly } from '../src/core/cosmetics/avatar-items';
import { AuditLog } from './admin';
import { OAuthService } from './oauth';
import { Room, seatPlan, type HumanEntry, type SeatResult } from './room';
import type { HistoricalSource } from './markets';

export const SERVER_VERSION = '0.1.0';

type Conn = { ws: WebSocket; player: PlayerRecord | null; rank?: string; bucket: number; bucketAt: number; alive: boolean };
type QueueEntry = { playerId: string; joinedAt: number; party?: string };
type Party = { id: string; leader: string; members: string[]; invited: Map<string, number> };
export const PARTY_RULES = { maxSize: 5, inviteSeconds: 120 };
type Queue = { key: string; format: MatchFormat; preset: MatchLengthPreset; market: 'synthetic' | 'historical'; /** 0.3.18 */ mode?: QueueMode; entries: QueueEntry[]; formAt: number | null };
type Pending = { id: string; queue: Queue; players: string[]; plan: Map<string, string>; accepted: Set<string>; declined: Set<string>; deadline: number; timer: NodeJS.Timeout };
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
  private lobbyDirty = false;
  private timers: NodeJS.Timeout[] = [];
  private rng = createRng(`hub:${Date.now()}`);

  constructor(readonly cfg: ServerConfig, readonly historical: HistoricalSource | null, readonly log: (m: string) => void = console.log) {
    this.store = new PlayerStore(cfg.dataDir, cfg.seasonId);
    this.accounts = new AccountStore(cfg.dataDir);
    this.cups = new CupStore(cfg.dataDir);
    this.audit = new AuditLog(cfg.dataDir);
    this.oauth = new OAuthService(cfg.oauth, this.accounts, (cs) => this.store.createForAccount(cs).id);
    this.timers.push(setInterval(() => this.tickCups(), 30_000));
    this.timers.push(setInterval(() => this.tickQueues(), 500));
    this.timers.push(setInterval(() => { if (this.lobbyDirty) { this.lobbyDirty = false; this.broadcastLobby(); } }, 500));
  }

  shutdown() {
    for (const t of this.timers) clearInterval(t);
    for (const r of this.rooms.values()) r.stop();
    for (const p of this.pending.values()) clearTimeout(p.timer);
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
    // 0.3.33: take off anything on the avatar that is no longer owned.
    const worn = this.store.get(playerId)?.avatar;
    if (worn && this.store.setAvatar(playerId, worn)) this.avatarChanged(playerId);
    this.sendTo(playerId, { t: 'cosmetics', cosmetics: this.store.cosmeticsOf(playerId) });
    this.lobbyDirty = true;
  }

  /** 0.3.33: show a new avatar in the lobby and to the player's party. Running matches keep the look they started with. */
  private avatarChanged(playerId: string) {
    const party = this.parties.get(this.partyOf.get(playerId) ?? '');
    if (party) this.sendParty(party);
    this.lobbyDirty = true;
  }

  /** 0.3.33: a player saved an avatar, or reports completed tasks. Items only the server can count are not taken from a client. */
  private saveAvatar(playerId: string, msg: Extract<ClientMsg, { t: 'avatar' }>) {
    const earned = Array.isArray(msg.earned) ? msg.earned.slice(0, 1000).filter((k): k is string => typeof k === 'string' && k.startsWith('avatar.') && !serverOnly(k)) : [];
    if (earned.length && this.store.markEarned(playerId, earned)) this.cosmeticsChanged(playerId);
    if (msg.avatar !== undefined && this.store.setAvatar(playerId, msg.avatar)) this.avatarChanged(playerId);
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
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify(msg));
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
    this.lobbyDirty = true;
  }

  // ---------------------------------------------------------------- parties (0.3.11)
  private partyInfo(party: Party, forPlayer: string): PartyInfo {
    const name = (pid: string) => this.store.get(pid)?.name ?? 'Player';
    const now = Date.now();
    return {
      id: party.id, leader: name(party.leader),
      members: party.members.map((pid) => ({ id: pid, name: name(pid), rank: this.online.get(pid)?.rank, avatar: this.store.get(pid)?.avatar, you: pid === forPlayer })),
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
      case 'spectate': return this.spectate(c, typeof msg.matchId === 'string' ? msg.matchId.slice(0, 40) : undefined, typeof msg.seatId === 'string' ? msg.seatId.slice(0, 20) : undefined);
      case 'unspectate': this.stopWatching(p.id); this.lobbyDirty = true; return;
      case 'partyInvite': return this.partyInvite(c, msg.name);
      case 'partyAccept': case 'partyDecline': return this.partyAnswer(c, msg.partyId, msg.t === 'partyAccept');
      case 'avatar': return this.saveAvatar(p.id, msg);
      case 'partyLeave': this.leaveParty(p.id); this.lobbyDirty = true; return;
      case 'autopilot': { if (!room) return this.send(c, { t: 'autopilot', model: null, thoughts: [], error: 'You are not in a match.' }); const err = room.autopilot(p.id, (msg as { choice?: unknown }).choice ?? null); if (err) room.autopilotError(p.id, err); return; }
      // 0.3.30: leaving is a choice and is final. A dropped connection still keeps the seat (see disconnect).
      case 'leave': { if (!room) return; const r = room.leave(p.id); if (r) this.payOut(room, r, true); this.lobbyDirty = true; return; }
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
    const markets = this.cfg.rankedMarket === 'historical' && this.historical?.available ? ['historical'] : ['synthetic', ...(this.historical?.available ? ['historical'] : [])];
    this.send(c, { t: 'welcome', playerId: player.id, token, name: player.name, avatar: player.avatar, bank: this.store.bank(player), server: { name: this.cfg.name, version: SERVER_VERSION, markets, queueWaitSeconds: this.cfg.queueWaitSeconds }, protocol: PROTOCOL_VERSION });
    const roomId = this.inRoom.get(player.id);
    const room = roomId ? this.rooms.get(roomId) : undefined;
    if (room && !room.finished) room.attach(player.id, (m) => this.sendTo(player!.id, m));
    const held = this.held.get(player.id);
    if (held) { this.send(c, held.msg); this.held.delete(player.id); }
    this.cosmeticsChanged(player.id);
    this.deliverInbox(player);
    this.lobbyDirty = true;
    this.broadcastLobby();
  }

  // ---------------------------------------------------------------- lobby
  private lobbyPlayers(): LobbyPlayer[] {
    return [...this.online.values()].filter((c) => c.player).map((c) => {
      const p = c.player!;
      const status = this.inRoom.has(p.id) ? 'match' : [...this.queues.values()].some((q) => q.entries.some((e) => e.playerId === p.id)) ? 'queue' : 'idle';
      return { id: p.id, name: p.name, seasonBank: this.store.bank(p).net, rank: c.rank, status, avatar: p.avatar } as LobbyPlayer;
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
    const p = c.player!;
    if (this.inRoom.has(p.id)) return this.send(c, { t: 'queue', state: 'idle', reason: 'You are already in a match.' });
    if (!(msg.format in FORMATS)) return this.send(c, { t: 'queue', state: 'idle', reason: 'Unknown format.' });
    if (!(msg.preset in MATCH_LENGTH_PRESETS) || !this.cfg.presets.includes(msg.preset)) return this.send(c, { t: 'queue', state: 'idle', reason: 'This server does not offer that match length.' });
    const hasHistory = !!this.historical?.available;
    // 0.3.13: ranked runs on real history whenever the server has it (RANKED_MARKET=player restores the old choice).
    // 0.3.18: Casual is a separate queue. It follows the same market rule as ranked so both feel the same.
    const mode: QueueMode = msg.mode === 'casual' ? 'casual' : 'ranked';
    const market = rankedMarketFor(this.cfg.rankedMarket, msg.market, hasHistory);
    if (market === 'historical' && !hasHistory) return this.send(c, { t: 'queue', state: 'idle', reason: 'This server has no historical packs yet. Queue for the synthetic market instead.' });
    const party = this.parties.get(this.partyOf.get(p.id) ?? '');
    const group = party ? party.members.filter((m) => this.online.has(m)) : [p.id];
    if (party && party.leader !== p.id) return this.send(c, { t: 'queue', state: 'idle', reason: 'Your party leader starts the search for everyone.' });
    if (group.some((m) => this.inRoom.has(m))) return this.send(c, { t: 'queue', state: 'idle', reason: 'Someone in your party is still in a match.' });
    if (group.length > this.seatsFor(msg.format)) return this.send(c, { t: 'queue', state: 'idle', reason: `Your party has ${group.length} players; pick a format with at least that many seats.` });
    for (const m of group) { this.leaveQueue(m); this.stopWatching(m, false); }
    const key = queueKey(msg.format, msg.preset, market, mode);
    let q = this.queues.get(key);
    if (!q) this.queues.set(key, (q = { key, format: msg.format, preset: msg.preset, market, mode, entries: [], formAt: null }));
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
        const take = takeGroups(q.entries, seats);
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

  private previewSeats(format: MatchFormat, plan: Map<string, string>): Seat[] {
    const bySeat = new Map([...plan].map(([pid, sid]) => [sid, pid]));
    const f = FORMATS[format];
    const out: Seat[] = [];
    for (let team = 0; team < f.teams; team++) for (let slot = 0; slot < f.teamSize; slot++) {
      const id = team === 0 && slot === 0 ? 'player' : `c${team}-${slot}`;
      const pid = bySeat.get(id);
      const p = pid ? this.store.get(pid) : undefined;
      out.push({ id, name: p?.name ?? 'Bot', teamId: team, isBot: !p, human: !!p, you: false, seasonBank: p ? this.store.bank(p).net : undefined, rank: pid ? this.online.get(pid)?.rank : undefined, avatar: p?.avatar });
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
    for (const pid of players) this.sendTo(pid, { t: 'matchFound', matchId: id, format: q.format, seats: seats.map((s) => ({ ...s, you: s.human && s.name === this.store.get(pid)?.name })), deadlineMs: this.cfg.acceptSeconds * 1000, market: q.market, mode: q.mode ?? 'ranked' });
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
    const going = p.players.filter((pid) => p.accepted.has(pid) && this.online.has(pid));
    for (const pid of p.players) if (!p.accepted.has(pid) && !p.declined.has(pid)) this.sendTo(pid, { t: 'matchCancelled', reason: 'You did not accept in time.', requeued: false });
    if (!going.length) return;
    try {
      await this.startRoom(p.queue, going, id, p.plan);
    } catch (e) {
      this.log(`room start failed: ${(e as Error).message}`);
      for (const pid of going) this.sendTo(pid, { t: 'matchCancelled', reason: `The server could not start the match: ${(e as Error).message}`, requeued: false });
    }
  }

  async startRoom(q: Pick<Queue, 'format' | 'preset' | 'market'> & { mode?: QueueMode }, players: string[], id = `m_${randomBytes(5).toString('hex')}`, plan?: Map<string, string>) {
    const humans: HumanEntry[] = players.map((pid) => {
      const rec = this.store.get(pid)!;
      return { playerId: pid, name: rec.name, rank: this.online.get(pid)?.rank, seasonBank: this.store.bank(rec).net, avatar: rec.avatar, seatId: plan?.get(pid) };
    });
    // Two humans with the same name get a suffix inside the match.
    const seen = new Map<string, number>();
    for (const h of humans) { const k = h.name.toLowerCase(); const n = (seen.get(k) ?? 0) + 1; seen.set(k, n); if (n > 1) h.name = `${h.name} #${n}`; }
    const historical = q.market === 'historical' && this.historical ? await this.historical.pick(() => this.rng.next()) : undefined;
    const room = new Room({
      id, format: q.format, preset: q.preset, mode: q.mode ?? 'ranked', humans, historical, loopMs: this.cfg.tickMs, timeScale: this.cfg.timeScale,
      seed: `online-${id}`,
      onSettled: (r, results) => this.settled(r, results),
      log: this.log,
    });
    this.rooms.set(id, room);
    for (const h of humans) this.inRoom.set(h.playerId, id);
    for (const h of humans) if (this.online.has(h.playerId)) room.attach(h.playerId, (m) => this.sendTo(h.playerId, m));
    room.start();
    this.lobbyDirty = true;
    return room;
  }

  /** Bank a player's result and send it (or hold it until they reconnect). Frees them for the next match. */
  private payOut(room: Room, r: SeatResult, left = false) {
    const pm = r.result.player;
    // 0.3.18: Casual pays into the Seasonal Bank like ranked; LP is applied by the client from the result, and Casual's is always 0.
    const bank = this.store.addProfit(r.playerId, r.profit, { format: room.format, preset: room.preset, placement: pm.placement, of: r.result.competitors.length, netReturn: pm.metrics.netReturn, ...(room.mode === 'casual' ? { mode: 'casual' } : {}), ...(left ? { left: true } : {}) }) ?? { seasonId: this.cfg.seasonId, net: 0 };
    if (!left && this.store.countOnline(r.playerId, r.result.victory)) this.cosmeticsChanged(r.playerId);
    // Clan Cup and Championship tallies count ranked matches only (in Casual a model may have traded).
    // 0.3.30: leaving never adds to a tally, but a loss still counts.
    if (room.mode !== 'casual' && (!left || r.profit < 0)) this.cups.recordMatch(r.playerId, new Date().toISOString(), r.profit);
    const msg: ServerMsg = { t: 'result', result: r.result, curves: r.curves, bank, profit: r.profit };
    this.inRoom.delete(r.playerId);
    if (this.online.has(r.playerId)) this.sendTo(r.playerId, msg);
    else this.held.set(r.playerId, { msg, until: Date.now() + this.cfg.resultHoldMinutes * 60_000 });
  }

  private settled(room: Room, results: SeatResult[]) {
    for (const r of results) this.payOut(room, r);
    for (const [pid, rid] of this.watching) if (rid === room.id) this.watching.delete(pid);
    this.rooms.delete(room.id);
    for (const [k, h] of this.held) if (h.until < Date.now()) this.held.delete(k);
    this.lobbyDirty = true;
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
