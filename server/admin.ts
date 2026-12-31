import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AccountError, isSupporter, publicAccount, type Account } from './accounts';
import { isBanned, type LootChange, type PlayerRecord } from './store';
import { publicCup } from './cups';
import type { Hub } from './hub';
import { BETA_OPEN_MESSAGE } from './beta';
import { COSMETICS } from '../src/core/cosmetics/catalog';
import { ACHIEVEMENTS } from '../src/core/cosmetics/items';
import { ownsItem, type ItemChange } from '../src/core/cosmetics/ownership';
import { BOSSES } from '../src/core/boss/bosses';
import { isFixedMode, MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../src/core/config';
import { FORMATS, type MatchFormat } from '../src/core/match/match';
import { checkOp, describeOp, STAT_FIELDS, SWITCHES, WORN_KINDS } from '../src/core/remote/remote';
import { CHEST_ODDS, dailyView, RARITY, RARITY_ORDER, wheelOdds, type Rarity } from '../src/core/loot/loot';
import { isStake, STAKES } from '../src/core/match/pot';
import { TUNED_MODES, tuneKeysFor, TUNING } from '../src/core/match/tuning';
import { RARITIES, twistById, TWISTS } from '../src/core/match/twists';
import { canWinPrize, CURRENT_SEASON, MILESTONES, PRIZE_RULES, prizesFor, seasonName } from '../src/core/season/season';
import { latestUpdate } from './updates';
import { APP_VERSION } from './version';
import { DIVISIONS, RANK_TIERS } from '../src/core/scoring/ranks';
import { randomBytes } from 'node:crypto';

/**
 * DEVELOPER PANEL API (0.3.14). Every route needs the `x-admin-token` header (ADMIN_TOKEN); without ADMIN_TOKEN set
 * the routes do not exist. Every change is written to admin-log.jsonl (who did what, when, and why) and kept in memory
 * for the panel. Money here is the game's paper Seasonal Bank, never real money.
 */
export type AuditEntry = { at: string; action: string; target?: string; detail?: string; /** 0.3.32: the player's name at the time. */ name?: string };
const AUDIT_KEEP = 1000;

export class AuditLog {
  private file: string;
  recent: AuditEntry[] = [];
  constructor(dir: string) {
    this.file = join(dir, 'admin-log.jsonl');
    if (existsSync(this.file)) {
      const lines = readFileSync(this.file, 'utf8').trim().split('\n').filter(Boolean).slice(-AUDIT_KEEP);
      this.recent = lines.map((l) => { try { return JSON.parse(l) as AuditEntry; } catch { return null; } }).filter((x): x is AuditEntry => !!x).reverse();
    }
  }
  /** 0.3.32: gives entries a readable name (set by the hub). */
  nameOf: (id: string) => string | undefined = () => undefined;
  add(action: string, target?: string, detail?: string) {
    const e: AuditEntry = { at: new Date().toISOString(), action, target, detail, name: target ? this.nameOf(target) : undefined };
    this.recent = [e, ...this.recent].slice(0, AUDIT_KEEP);
    try { appendFileSync(this.file, `${JSON.stringify(e)}\n`); } catch { /* disk issue: keep in memory */ }
  }
}

type Row = ReturnType<typeof playerRow>;
function playerRow(hub: Hub, p: PlayerRecord, a?: Account) {
  return {
    playerId: p.id, accountId: a?.id ?? null, callsign: a?.callsign ?? p.name, email: a?.email ?? null, guest: !a,
    online: hub.isOnline(p.id), inMatch: !!hub.roomOf(p.id), rank: p.rank ?? null, bank: hub.store.bank(p).net,
    seasonMatches: p.season.matches, matches: p.matches, createdAt: p.createdAt, lastSeen: p.lastSeen,
    supporter: a ? { active: isSupporter(a), until: a.supporter?.until ?? null, source: a.supporter?.source ?? null } : null,
    banned: isBanned(p) ? p.banned! : null,
  };
}

export async function adminApi(hub: Hub, url: string, method: string, query: URLSearchParams, b: Record<string, unknown>): Promise<{ status: number; data: unknown }> {
  const audit = hub.audit;
  const accountFor = (p: PlayerRecord) => hub.accounts.byPlayer(p.id);
  const player = (id: unknown): PlayerRecord => {
    const p = typeof id === 'string' ? hub.store.get(id) : undefined;
    if (!p) throw new AccountError('No such player.', 404);
    return p;
  };
  /** 0.3.32: one player, or every player when `all` is true and the word EVERYONE was typed. */
  const targets = (): { list: PlayerRecord[]; label: string | undefined } => {
    if (b.all !== true) { const p = player(b.playerId); return { list: [p], label: p.id }; }
    if (b.confirm !== 'EVERYONE') throw new AccountError('Type EVERYONE to change every player.');
    return { list: hub.store.all(), label: undefined };
  };
  const everyone = (n: number) => (b.all === true ? `every player (${n}): ` : '');
  /** Core checks throw plain errors with readable messages. */
  const check = <T>(f: () => T): T => { try { return f(); } catch (e) { throw e instanceof AccountError ? e : new AccountError((e as Error).message); } };
  const ok = (data: unknown = { ok: true }) => ({ status: 200, data });
  const route = url.slice('/api/admin/'.length);

  if (method === 'GET') {
    switch (route) {
      case 'overview': {
        const players = hub.store.all();
        const accounts = hub.accounts.all();
        const cups = hub.cups.all();
        return ok({
          version: APP_VERSION, update: latestUpdate(hub.cfg.dataDir),
          server: { name: hub.cfg.name, season: hub.cfg.seasonId, ...hub.stats() },
          accounts: accounts.length, guests: players.length - accounts.length,
          supporters: accounts.filter((a) => isSupporter(a)).length,
          banned: players.filter((p) => isBanned(p)).length,
          cups: { open: cups.filter((c) => c.status === 'open').length, running: cups.filter((c) => c.status === 'running').length, done: cups.filter((c) => c.status === 'done').length },
          pendingPayouts: cups.flatMap((c) => c.official?.payouts?.filter((p) => p.status === 'pending').map((p) => ({ cupId: c.id, cup: c.name, tag: p.tag, amount: p.amount, currency: c.official!.prize.currency })) ?? []),
          audit: audit.recent.slice(0, 30),
        });
      }
      case 'players': {
        const q = (query.get('q') ?? '').trim().toLowerCase();
        const filter = query.get('filter') ?? 'all';
        const rows: Row[] = hub.store.all().map((p) => playerRow(hub, p, accountFor(p)))
          .filter((r) => !q || r.callsign.toLowerCase().includes(q) || (r.email ?? '').toLowerCase().includes(q) || r.playerId === q || r.accountId === q)
          .filter((r) => filter === 'all' || (filter === 'online' && r.online) || (filter === 'supporters' && r.supporter?.active) || (filter === 'banned' && r.banned) || (filter === 'guests' && r.guest))
          .sort((x, y) => Number(y.online) - Number(x.online) || y.lastSeen.localeCompare(x.lastSeen));
        return ok({ total: rows.length, players: rows.slice(0, 100) });
      }
      case 'player': {
        const p = player(query.get('id'));
        const a = accountFor(p);
        return ok({
          ...playerRow(hub, p, a),
          account: a ? { ...publicAccount(a), friends: a.friends?.length ?? 0, sessions: hub.accounts.sessionCount(a), stripeCustomer: a.stripe?.customerId ?? null } : null,
          history: p.history ?? [], trophies: p.trophies ?? [], inbox: p.inbox ?? [], adjustments: p.adjustments ?? [],
          season: p.season,
          // 0.3.32
          game: p.game ?? null, waiting: (p.remote ?? []).map((q) => ({ id: q.id, at: q.at, text: describeOp(q.change) })),
          cosmetics: hub.store.cosmeticsOf(p.id),
          // 0.3.54
          loot: hub.store.lootOf(p.id), daily: dailyView(hub.store.lootOf(p.id), Date.now()), wheel: wheelOdds(hub.store.lootOf(p.id).grown), lootGiven: p.lootGiven ?? [],
          standing: hub.store.standingOf(p.id), pastSeasons: p.pastSeasons ?? [], flags: p.flags ?? {}, avatar: p.avatar ?? null,
          rivals: Object.entries((p.rivals ?? []).reduce<Record<string, number>>((n, r) => { if (Date.now() - r.at < 86_400_000) n[r.id] = (n[r.id] ?? 0) + 1; return n; }, {})).map(([id, n]) => ({ name: hub.store.get(id)?.name ?? 'Player', times: n })),
          items: Object.fromEntries(COSMETICS.map((c) => { const rec = hub.store.cosmeticsOf(p.id); const own = ownsItem(c.key, rec, p.game?.owned.includes(c.key)); return [c.key, rec.blocked.includes(c.key) ? 'blocked' : !own ? 'locked' : ownsItem(c.key, { ...rec, granted: [], all: false }, p.game?.owned.includes(c.key)) ? 'own' : 'given']; })),
          friendList: a ? hub.accounts.friendsOf(a).map((f) => f.callsign) : [],
          cups: hub.cups.all().filter((c) => c.entries.some((e) => e.members.includes(p.id))).map((c) => ({ id: c.id, name: c.name, status: c.status, tag: c.entries.find((e) => e.members.includes(p.id))!.tag })),
          audit: audit.recent.filter((e) => e.target === p.id).slice(0, 30),
        });
      }
      case 'clans': return ok({ clans: hub.clans.all() });
      case 'cups': return ok({ cups: hub.cups.all().map((c) => publicCup(c, (pid) => hub.accounts.byPlayer(pid)?.callsign ?? hub.store.get(pid)?.name ?? pid)) });
      case 'audit': return ok({ audit: audit.recent });
      case 'beta': {
        const b = hub.beta, row = (a: Account) => { const p = hub.store.get(a.playerId); return p ? { ...playerRow(hub, p, a), registered: a.createdAt, played: p.game?.at ?? null, version: p.game?.version ?? null } : null; };
        const testers = b.testers().map(row).flatMap((r, i) => (r ? [{ n: i + 1, ...r }] : [])).reverse();
        return ok({ on: b.on, ...b.view(), registered: testers.length, openedAt: b.openedAt, testers, team: hub.accounts.all().filter((a) => !b.takesSpot(a)).map(row).filter((r) => !!r) });
      }
      // 0.3.32
      case 'catalog': return ok({
        items: COSMETICS, worn: WORN_KINDS, achievements: ACHIEVEMENTS.map((x) => ({ id: x.id, name: x.name, description: x.description })), bosses: BOSSES.map((x) => ({ id: x.id, name: x.name })),
        stats: STAT_FIELDS, tiers: RANK_TIERS, divisions: DIVISIONS, switches: SWITCHES,
        formats: Object.entries(FORMATS).map(([id, f]) => ({ id, label: f.label, seats: f.teams * f.teamSize })), presets: Object.entries(MATCH_LENGTH_PRESETS).filter(([id]) => !isFixedMode(id)).map(([id, x]) => ({ id, label: x.label })),
        // 0.3.54
        scenarios: TWISTS.map((t) => ({ id: t.id, name: t.name, rarity: RARITIES[t.rarity].label, rule: t.rule })), stakes: STAKES, milestones: MILESTONES,
        rarities: RARITY_ORDER.map((id) => ({ id, label: RARITY[id].label, color: RARITY[id].color, odds: CHEST_ODDS[id] })),
        tuning: TUNED_MODES.map((id) => ({ id, name: { casual: 'Casual', standing: 'Last Trader Standing', winner: 'Winner Takes All' }[id], rows: tuneKeysFor(id).map((k) => ({ id: k, ...TUNING[k] })) })),
      });
      case 'live': return ok({
        matches: [...hub.rooms.values()].filter((r) => !r.finished).map((r) => r.overview()), queues: hub.adminQueues(), parties: hub.adminParties(),
        online: hub.store.all().filter((p) => hub.isOnline(p.id)).map((p) => ({ playerId: p.id, name: p.name, ...hub.presence(p.id) })), historyPacks: hub.historical?.packs.length ?? 0,
      });
      // 0.3.54
      case 'season': {
        const all = hub.store.standings(), winners = new Map(all.filter(canWinPrize).map((s, i) => [s.id, i + 1])), id = hub.cfg.seasonId;
        const named = (keys: string[]) => [...new Set(keys.map((k) => COSMETICS.find((c) => c.key === k)?.name ?? k))]; // a banner and a title may share a name
        return ok({
          season: { id, name: seasonName(id), endsAt: id === CURRENT_SEASON.id ? CURRENT_SEASON.endsAt : null }, prizeMatches: PRIZE_RULES.minMatches, off: hub.live.isOff('leaderboard'), players: all.length,
          rows: all.slice(0, 200).map((s, i) => ({ place: i + 1, playerId: s.id, name: s.name, net: s.net, matches: s.matches, prize: winners.has(s.id) ? named(prizesFor(id, winners.get(s.id)!)) : [] })),
          hidden: hub.store.all().filter((p) => p.flags?.hidden).map((p) => ({ playerId: p.id, name: p.name, net: hub.store.bank(p).net })),
        });
      }
      case 'settings': return ok({ ...hub.live.view(), historyPacks: hub.historical?.packs.length ?? 0, season: hub.cfg.seasonId });
    }
    throw new AccountError('Not found.', 404);
  }

  const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 200) : '';
  switch (route) {
    case 'player/bank': {
      const { list, label } = targets();
      // 0.3.32: `set` puts one player's bank at an exact amount.
      const want = b.set === undefined ? null : typeof b.set === 'number' ? b.set : NaN;
      if (want !== null && b.all === true) throw new AccountError('Set an exact amount for one player at a time.');
      const delta = Math.round((want === null ? Number(b.delta) : want - hub.store.bank(list[0]).net) * 100) / 100;
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1_000_000) throw new AccountError('Enter an amount between -1,000,000 and 1,000,000 (not 0).');
      if (!reason) throw new AccountError('Give a reason (it is kept on the record).');
      let bank = null;
      for (const p of list) { bank = hub.store.adjustBank(p.id, delta, reason); hub.playerChanged(p.id, 'bank'); }
      audit.add('bank', label, `${everyone(list.length)}${delta > 0 ? '+' : ''}${delta} (${reason})${label ? ` -> ${bank?.net}` : ''}`);
      return ok({ bank, players: list.length });
    }
    case 'player/supporter': {
      const p = player(b.playerId); const a = accountFor(p);
      if (!a) throw new AccountError('Guests have no account to subscribe.');
      hub.accounts.grantSupporter(a.callsign, b.days, 'manual');
      audit.add('supporter', p.id, `${b.days} days -> until ${a.supporter?.until}`);
      return ok({ supporter: publicAccount(a).supporter });
    }
    case 'player/ban': {
      const p = player(b.playerId);
      if (!reason) throw new AccountError('Give a reason for the ban.');
      const days = Number(b.days);
      const until = Number.isFinite(days) && days > 0 ? new Date(Date.now() + days * 86_400_000).toISOString() : null;
      p.banned = { reason, at: new Date().toISOString(), until };
      hub.store.save();
      const a = accountFor(p); if (a) hub.accounts.revokeSessions(a);
      hub.kick(p.id, `Your account has been banned${until ? ` until ${until.slice(0, 10)}` : ''}: ${reason}`);
      audit.add('ban', p.id, `${until ? `until ${until}` : 'permanent'}: ${reason}`);
      return ok({ banned: p.banned });
    }
    case 'player/unban': {
      const p = player(b.playerId);
      delete p.banned; hub.store.save();
      audit.add('unban', p.id);
      return ok();
    }
    case 'player/kick': {
      const p = player(b.playerId);
      const done = hub.kick(p.id, reason ? `Disconnected by the NULL team: ${reason}` : undefined);
      audit.add('kick', p.id, reason);
      return ok({ kicked: done });
    }
    case 'player/password': {
      const p = player(b.playerId); const a = accountFor(p);
      if (!a) throw new AccountError('Guests have no password.');
      const temp = hub.accounts.resetPassword(a);
      hub.kick(p.id, 'Your password was reset by the NULL team. Sign in with the temporary password you were given.');
      audit.add('password-reset', p.id);
      return ok({ temporaryPassword: temp });
    }
    case 'player/rename': {
      const p = player(b.playerId); const a = accountFor(p);
      const old = a?.callsign ?? p.name;
      if (a) hub.accounts.rename(a, b.callsign);
      p.name = a ? a.callsign : String(b.callsign ?? '').slice(0, 20) || p.name;
      hub.store.save();
      hub.playerChanged(p.id, 'name');
      audit.add('rename', p.id, `${old} -> ${p.name}`);
      return ok({ callsign: p.name });
    }
    case 'player/delete': {
      const p = player(b.playerId); const a = accountFor(p);
      if (b.confirm !== (a?.callsign ?? p.name)) throw new AccountError('Type the callsign exactly to confirm deletion.');
      hub.kick(p.id, 'Your account was removed by the NULL team.');
      hub.clans.forget(p.id);
      if (a) hub.accounts.remove(a);
      hub.store.remove(p.id);
      audit.add('delete', p.id, a?.callsign ?? p.name);
      return ok();
    }
    case 'message': {
      const text = typeof b.text === 'string' ? b.text.trim().slice(0, 500) : '';
      if (text.length < 2) throw new AccountError('Write a message.');
      if (b.all === true) { const live = hub.message(text, 'all'); audit.add('broadcast', undefined, text); return ok({ sentTo: 'everyone', live }); }
      const p = player(b.playerId);
      const live = hub.message(text, p.id);
      audit.add('message', p.id, text);
      return ok({ sentTo: p.name, live });
    }
    case 'cup/create': {
      const c = hub.cups.create({ playerId: 'admin', callsign: 'NULL' }, b, Date.now(), true);
      audit.add('cup-create', c.id, `${c.name} · ${c.size} clans · ${c.startsAt}`);
      return ok({ cup: c.id });
    }
    case 'cup/update': {
      const c = hub.cups.update(b.cupId, b);
      audit.add('cup-update', c.id, JSON.stringify({ name: b.name, size: b.size, startsAt: b.startsAt, amount: b.amount }));
      return ok({ cup: c.id });
    }
    // ---------------------------------------------------------------- 0.3.32: items and progress
    case 'player/items': {
      const { list, label } = targets();
      const change = b.change as ItemChange;
      if (change !== 'grant' && change !== 'block' && change !== 'reset') throw new AccountError('Unknown change.');
      const what = b.items === 'all' ? 'all' as const : Array.isArray(b.items) && b.items.length && b.items.length <= 300 && b.items.every((x) => typeof x === 'string') ? (b.items as string[]) : null;
      if (!what) throw new AccountError('Choose at least one item.');
      for (const p of list) { check(() => hub.store.changeItems(p.id, change, what)); hub.cosmeticsChanged(p.id); }
      const names = what === 'all' ? 'every item' : what.length > 6 ? `${what.slice(0, 6).join(', ')} and ${what.length - 6} more` : what.join(', ');
      audit.add(`items-${change}`, label, `${everyone(list.length)}${names}`);
      return ok({ players: list.length });
    }
    case 'player/change': {
      const { list, label } = targets();
      const change = check(() => checkOp(b.change));
      let live = 0;
      const full: string[] = [];
      for (const p of list) { try { if (hub.remote(p.id, change)) live++; } catch (e) { if (label) throw new AccountError((e as Error).message); full.push(p.name); } }
      audit.add('change', label, `${everyone(list.length - full.length)}${describeOp(change)}`);
      return ok({ players: list.length - full.length, live, skipped: full });
    }
    case 'player/withdraw': {
      const p = player(b.playerId);
      if (!hub.store.dropOps(p.id, [String(b.id)])) throw new AccountError('Their game has already applied that change.', 409);
      audit.add('change-withdrawn', p.id, String(b.id));
      return ok();
    }
    case 'player/season-matches': {
      const p = player(b.playerId); const n = Number(b.matches);
      if (!Number.isInteger(n) || n < 0 || n > 100_000) throw new AccountError('Matches: a whole number from 0 to 100,000.');
      hub.store.bank(p); p.season.matches = n; hub.store.save();
      audit.add('season-matches', p.id, `online season matches set to ${n}`);
      return ok();
    }
    case 'player/clear-history': { const p = player(b.playerId); p.history = []; hub.store.save(); audit.add('clear-history', p.id); return ok(); }
    case 'player/trophy': {
      const p = player(b.playerId);
      if (b.remove !== undefined) { if (!hub.store.removeTrophy(p.id, String(b.remove))) throw new AccountError('No such trophy.', 404); audit.add('trophy-remove', p.id, String(b.remove)); return ok(); }
      const place = Number(b.place), cup = String(b.cup ?? '').trim().slice(0, 40), tag = String(b.tag ?? '').trim().toUpperCase().slice(0, 4) || 'NULL';
      if (place !== 1 && place !== 2 && place !== 3) throw new AccountError('Place: 1, 2 or 3.');
      if (cup.length < 3) throw new AccountError('Name the cup or event (3 to 40 characters).');
      const title = String(b.title ?? '').trim().slice(0, 40) || ['Champion', 'Runner-up', 'Third place'][place - 1];
      hub.store.addTrophy(p.id, { cupId: `given_${randomBytes(5).toString('hex')}`, cup, tag, place, trophy: (['gold', 'silver', 'bronze'] as const)[place - 1], title, at: new Date().toISOString() });
      audit.add('trophy-add', p.id, `${title} · ${cup}`);
      return ok();
    }
    case 'player/friend': {
      const p = player(b.playerId); const a = accountFor(p);
      if (!a) throw new AccountError('Guests have no friends list.');
      if (b.remove === true) hub.accounts.removeFriend(a, b.callsign); else hub.accounts.addFriend(a, b.callsign);
      audit.add(b.remove === true ? 'friend-remove' : 'friend-add', p.id, String(b.callsign));
      return ok();
    }
    case 'player/email': {
      const p = player(b.playerId); const a = accountFor(p);
      if (!a) throw new AccountError('Guests have no email.');
      hub.accounts.setEmail(a, b.email);
      audit.add('email', p.id, 'email changed');
      return ok();
    }
    case 'player/sign-out': {
      const p = player(b.playerId); const a = accountFor(p);
      if (!a) throw new AccountError('Guests have no sign-ins.');
      hub.accounts.revokeSessions(a);
      hub.kick(p.id, 'You were signed out by the NULL team. Please sign in again.');
      audit.add('sign-out', p.id, 'signed out on every device');
      return ok();
    }
    case 'player/delete-message': {
      const p = player(b.playerId);
      const before = p.inbox?.length ?? 0;
      p.inbox = (p.inbox ?? []).filter((m) => m.id !== b.id);
      if (p.inbox.length === before) throw new AccountError('No such message.', 404);
      hub.store.save(); audit.add('message-delete', p.id);
      return ok();
    }
    // ---------------------------------------------------------------- 0.3.54: chests, milestones, leaderboard, emotes
    case 'player/loot': {
      const { list, label } = targets();
      const n = (v: unknown, min: number, max: number, what: string) => {
        if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw new AccountError(`${what}: a whole number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')}.`);
        return v;
      };
      const change: LootChange = {}, said: string[] = [], low = b.all === true ? 0 : -1;
      for (const [k, v] of Object.entries((b.chests ?? {}) as Record<string, unknown>)) {
        if (!RARITY_ORDER.includes(k as Rarity)) throw new AccountError('Unknown chest.');
        const x = n(v, low * 1000, 1000, 'Chests');
        if (x) { (change.chests ??= {})[k as Rarity] = x; said.push(`${x > 0 ? '+' : ''}${x} ${k} chest${Math.abs(x) === 1 ? '' : 's'}`); }
      }
      if (b.shards !== undefined && b.shards !== 0) { change.shards = n(b.shards, low * 1_000_000, 1_000_000, 'Shards'); said.push(`${change.shards > 0 ? '+' : ''}${change.shards} shards`); }
      if (b.all !== true) {
        if (b.grown !== undefined) { change.grown = n(b.grown, 0, 36, 'Wins on the wheel'); said.push(`wheel at ${change.grown} wins`); }
        if (b.step !== undefined) { change.step = n(b.step, 0, 10_000, 'Daily chests collected'); said.push(`daily chest step ${change.step}`); }
        if (b.dailyReady === true) { change.dailyReady = true; said.push('today\'s chest can be collected'); }
      }
      if (!said.length) throw new AccountError('Choose what to change.');
      for (const p of list) { hub.store.changeLoot(p.id, change, reason || 'Given by the NULL team'); hub.lootChanged(p.id); }
      audit.add('chests', label, `${everyone(list.length)}${said.join(', ')}${reason ? ` (${reason})` : ''}`);
      return ok({ players: list.length });
    }
    case 'player/milestone': {
      const p = player(b.playerId), at = Number(b.at), on = b.on === true;
      if (!MILESTONES.some((m) => m.at === at)) throw new AccountError('Unknown milestone.');
      if (!on && hub.store.bank(p).net >= at) throw new AccountError('Their Seasonal Bank is above this milestone, so it would pay out again at once. Lower the bank first.');
      if (!hub.store.setMilestone(p.id, at, on)) throw new AccountError(on ? 'They already have that one.' : 'They have not reached that one.', 409);
      if (on) { hub.cosmeticsChanged(p.id); hub.lootChanged(p.id); }
      audit.add('milestone', p.id, `$${at.toLocaleString('en-US')} ${on ? 'given' : 'can be earned again'}`);
      return ok();
    }
    case 'beta/open': {
      if (!hub.beta.on) throw new AccountError('This server has no beta.', 409);
      const open = b.open === true;
      if (open !== hub.beta.waiting) throw new AccountError(open ? 'Live matches are open already.' : 'Live matches are closed already.', 409);
      hub.live.update({ beta: { open } });
      hub.settingsChanged();
      const live = open ? hub.message(BETA_OPEN_MESSAGE, 'all') : 0;
      audit.add(open ? 'beta-open' : 'beta-close', undefined, open ? `live matches opened for ${hub.beta.taken} testers` : 'live matches closed');
      return ok({ live });
    }
    case 'beta/spots': {
      if (!hub.beta.on) throw new AccountError('This server has no beta.', 409);
      const before = hub.beta.spots;
      hub.live.update({ beta: { spots: b.spots } });
      if (hub.beta.spots !== before) audit.add('beta-spots', undefined, `${before} -> ${hub.beta.spots}`);
      return ok(hub.beta.view());
    }
    case 'player/flag': {
      const p = player(b.playerId), flag = b.flag, on = b.on === true;
      if (flag !== 'hidden' && flag !== 'muted' && flag !== 'team') throw new AccountError('Unknown setting.');
      hub.store.setFlag(p.id, flag, on);
      audit.add(flag === 'team' ? (on ? 'team-member' : 'beta-tester') : flag === 'hidden' ? (on ? 'leaderboard-hide' : 'leaderboard-show') : on ? 'emotes-off' : 'emotes-on', p.id, reason);
      return ok();
    }
    case 'player/clear-rivals': { const p = player(b.playerId); hub.store.clearRivals(p.id); audit.add('clear-rivals', p.id, 'Winner Takes All: may meet everyone again today'); return ok(); }
    // ---------------------------------------------------------------- 0.3.54: inside a running match
    case 'match/news': case 'match/move': case 'match/stop-autopilot': case 'match/open': {
      const room = hub.rooms.get(String(b.id));
      if (!room || room.finished) throw new AccountError('That match has already ended.', 409);
      const symbol = typeof b.symbol === 'string' && b.symbol ? b.symbol : null;
      const done = (error: string | null, action: string, detail: string) => { if (error) throw new AccountError(error, 409); audit.add(action, room.id, detail); return ok(); };
      if (route === 'match/news') {
        const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
        const title = text(b.title, 90), body = text(b.body, 200);
        if (title.length < 4) throw new AccountError('Write a headline.');
        return done(room.addNews(title, body, symbol), 'match-news', `${symbol ? `${symbol}: ` : ''}${title}`);
      }
      if (route === 'match/move') {
        const percent = Number(b.percent), seconds = Number(b.seconds);
        if (!Number.isFinite(percent) || !percent || percent < -90 || percent > 500) throw new AccountError('Move: from -90 to 500 percent, and not 0.');
        if (!Number.isInteger(seconds) || seconds < 2 || seconds > 300) throw new AccountError('Over: 2 to 300 seconds.');
        return done(room.addMove(symbol, percent / 100, seconds), 'match-price', `${symbol ?? 'the whole market'} ${percent > 0 ? '+' : ''}${percent}% over ${seconds} s`);
      }
      if (route === 'match/open') return done(room.openTrading() ? null : 'Trading has already started.', 'match-open', 'trading started early');
      const p = player(b.playerId);
      return done(room.stopAutopilot(p.id) ? null : 'They have no Autopilot running in this match.', 'match-stop-autopilot', p.name);
    }
    // ---------------------------------------------------------------- 0.3.32: live matches, queues, parties
    case 'match/start': {
      const ids = Array.isArray(b.players) ? [...new Set(b.players)] : [];
      if (!ids.length || !ids.every((x) => typeof x === 'string')) throw new AccountError('Choose at least one online player.');
      const names = ids.map((id) => player(id).name);
      if (typeof b.format !== 'string' || !Object.hasOwn(FORMATS, b.format)) throw new AccountError('Unknown format.');
      if (typeof b.preset !== 'string' || !Object.hasOwn(MATCH_LENGTH_PRESETS, b.preset)) throw new AccountError('Unknown match length.');
      if (b.mode === 'winner' && !isStake(b.stake)) throw new AccountError('Pick one of the stakes on offer.');
      const scenario = b.mode !== 'casual' || b.scenario === undefined || b.scenario === '' ? undefined : b.scenario === 'none' ? null : twistById(String(b.scenario))?.id;
      if (scenario === undefined && b.mode === 'casual' && b.scenario) throw new AccountError('Unknown scenario.');
      if (scenario && b.market !== 'synthetic') throw new AccountError('Scenarios need the practice market.');
      const fixed = isFixedMode(b.mode) ? b.mode : null;
      const room = await hub.startFor(ids as string[], fixed ? { format: 'solo', preset: fixed, market: 'synthetic', mode: fixed, ...(fixed === 'winner' ? { stake: b.stake as number } : {}) } : { twist: scenario, format: b.format as MatchFormat, preset: b.preset as MatchLengthPreset, market: b.market === 'synthetic' ? 'synthetic' : 'historical', mode: b.mode === 'ranked' ? 'ranked' : 'casual' })
        .catch((e: Error) => { throw new AccountError(e.message, 409); });
      audit.add('match-start', room.id, `${room.mode} ${room.format} ${room.preset}${room.match.twist && scenario ? ` (${room.match.twist.name})` : ''}${fixed === 'winner' ? ` for $${Number(b.stake).toLocaleString('en-US')}` : ''}: ${names.join(', ')}`);
      return ok({ match: room.id });
    }
    case 'match/end': {
      const how = b.how === 'settle' ? 'settle' : b.how === 'cancel' ? 'cancel' : null;
      if (!how) throw new AccountError('Choose how to end it.');
      if (!hub.endRoom(String(b.id), how, `The NULL team called this match off${reason ? `: ${reason}` : ''}. It does not count for anyone.`)) throw new AccountError('That match has already ended.', 409);
      audit.add(how === 'settle' ? 'match-end' : 'match-cancel', String(b.id), reason);
      return ok();
    }
    case 'match/remove-player': {
      const p = player(b.playerId);
      if (!hub.removeFromMatch(p.id)) throw new AccountError(`${p.name} is not in a match.`, 409);
      audit.add('match-remove-player', p.id, reason);
      return ok();
    }
    case 'queue/start': { if (!hub.startQueue(String(b.key))) throw new AccountError('That queue is empty now.', 409); audit.add('queue-start', undefined, String(b.key)); return ok(); }
    case 'queue/remove': { const p = player(b.playerId); hub.unqueue(p.id, 'The NULL team took you out of the queue.'); audit.add('queue-remove', p.id); return ok(); }
    case 'party/disband': { if (!hub.disbandParty(String(b.id))) throw new AccountError('That party no longer exists.', 409); audit.add('party-disband', undefined, String(b.id)); return ok(); }
    // ---------------------------------------------------------------- 0.3.32: server
    case 'settings/update': {
      const flat = () => { const v = hub.live.view(); return { maintenance: v.maintenance ?? 'off', 'switched off': v.off.join(', ') || 'nothing', 'formats off': v.formatsOff.join(', ') || 'none', scenario: v.scenarios.force ?? 'drawn', 'scenarios off': v.scenarios.off.join(', ') || 'none', ...Object.fromEntries(TUNED_MODES.map((m) => [`${m} rules`, JSON.stringify(v.tune[m] ?? 'normal')])), 'stakes off': v.pot.stakesOff.join(', ') || 'none', 'same rival a day': v.pot.sameRivalPerDay, ...v.now } as Record<string, unknown>; };
      const before = flat();
      hub.live.update(b);
      hub.settingsChanged();
      const changed = Object.entries(flat()).filter(([k, v]) => String(v) !== String(before[k])).map(([k, v]) => `${k}: ${String(before[k])} -> ${String(v)}`);
      if (changed.length) audit.add('settings', undefined, changed.join('; ').slice(0, 500));
      return ok(hub.live.view());
    }
    case 'season/reset-banks': {
      if (b.confirm !== 'RESET') throw new AccountError('Type RESET to confirm.');
      if (!reason) throw new AccountError('Give a reason (it is kept on every record).');
      const copy = hub.store.resetBanks(reason);
      for (const p of hub.store.all()) hub.playerChanged(p.id, 'bank');
      audit.add('season-reset-banks', undefined, `${reason} (copy saved as ${copy})`);
      return ok({ copy });
    }
    case 'clan/remove': { const c = hub.clans.remove(b.clanId); audit.add('clan-remove', c.id, `${c.name} [${c.tag}] ${reason}`); return ok(); }
    case 'cup/start': { const c = hub.cups.startNow(b.cupId); hub.tickCups(); audit.add('cup-start', c.id, c.name); return ok(); }
    case 'cup/cancel': { const c = hub.cups.cancel(b.cupId); audit.add('cup-cancel', c.id, reason); return ok(); }
    case 'cup/remove-entry': { const c = hub.cups.removeEntry(b.cupId, b.tag); audit.add('cup-remove-entry', c.id, String(b.tag)); return ok(); }
  }
  throw new AccountError('Not found.', 404);
}
