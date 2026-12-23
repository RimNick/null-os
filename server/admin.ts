import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AccountError, isSupporter, publicAccount, type Account } from './accounts';
import { isBanned, type PlayerRecord } from './store';
import { publicCup } from './cups';
import type { Hub } from './hub';
import { COSMETICS } from '../src/core/cosmetics/catalog';
import { ACHIEVEMENTS } from '../src/core/cosmetics/items';
import { ownsItem, type ItemChange } from '../src/core/cosmetics/ownership';
import { BOSSES } from '../src/core/boss/bosses';
import { isFixedMode, MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../src/core/config';
import { FORMATS, type MatchFormat } from '../src/core/match/match';
import { checkOp, describeOp, STAT_FIELDS, SWITCHES, WORN_KINDS } from '../src/core/remote/remote';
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
          items: Object.fromEntries(COSMETICS.map((c) => { const rec = hub.store.cosmeticsOf(p.id); const own = ownsItem(c.key, rec, p.game?.owned.includes(c.key)); return [c.key, rec.blocked.includes(c.key) ? 'blocked' : !own ? 'locked' : ownsItem(c.key, { ...rec, granted: [], all: false }, p.game?.owned.includes(c.key)) ? 'own' : 'given']; })),
          friendList: a ? hub.accounts.friendsOf(a).map((f) => f.callsign) : [],
          cups: hub.cups.all().filter((c) => c.entries.some((e) => e.members.includes(p.id))).map((c) => ({ id: c.id, name: c.name, status: c.status, tag: c.entries.find((e) => e.members.includes(p.id))!.tag })),
          audit: audit.recent.filter((e) => e.target === p.id).slice(0, 30),
        });
      }
      case 'cups': return ok({ cups: hub.cups.all().map((c) => publicCup(c, (pid) => hub.accounts.byPlayer(pid)?.callsign ?? hub.store.get(pid)?.name ?? pid)) });
      case 'audit': return ok({ audit: audit.recent });
      // 0.3.32
      case 'catalog': return ok({
        items: COSMETICS, worn: WORN_KINDS, achievements: ACHIEVEMENTS.map((x) => ({ id: x.id, name: x.name, description: x.description })), bosses: BOSSES.map((x) => ({ id: x.id, name: x.name })),
        stats: STAT_FIELDS, tiers: RANK_TIERS, divisions: DIVISIONS, switches: SWITCHES,
        formats: Object.entries(FORMATS).map(([id, f]) => ({ id, label: f.label, seats: f.teams * f.teamSize })), presets: Object.entries(MATCH_LENGTH_PRESETS).filter(([id]) => !isFixedMode(id)).map(([id, x]) => ({ id, label: x.label })),
      });
      case 'live': return ok({
        matches: [...hub.rooms.values()].filter((r) => !r.finished).map((r) => r.overview()), queues: hub.adminQueues(), parties: hub.adminParties(),
        online: hub.store.all().filter((p) => hub.isOnline(p.id)).map((p) => ({ playerId: p.id, name: p.name, ...hub.presence(p.id) })), historyPacks: hub.historical?.packs.length ?? 0,
      });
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
    // ---------------------------------------------------------------- 0.3.32: live matches, queues, parties
    case 'match/start': {
      const ids = Array.isArray(b.players) ? [...new Set(b.players)] : [];
      if (!ids.length || !ids.every((x) => typeof x === 'string')) throw new AccountError('Choose at least one online player.');
      const names = ids.map((id) => player(id).name);
      if (typeof b.format !== 'string' || !Object.hasOwn(FORMATS, b.format)) throw new AccountError('Unknown format.');
      if (typeof b.preset !== 'string' || !Object.hasOwn(MATCH_LENGTH_PRESETS, b.preset)) throw new AccountError('Unknown match length.');
      const room = await hub.startFor(ids as string[], b.mode === 'standing' ? { format: 'solo', preset: 'standing', market: 'synthetic', mode: 'standing' } : { format: b.format as MatchFormat, preset: b.preset as MatchLengthPreset, market: b.market === 'synthetic' ? 'synthetic' : 'historical', mode: b.mode === 'ranked' ? 'ranked' : 'casual' })
        .catch((e: Error) => { throw new AccountError(e.message, 409); });
      audit.add('match-start', room.id, `${room.mode} ${room.format} ${room.preset}: ${names.join(', ')}`);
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
      const flat = () => { const v = hub.live.view(); return { maintenance: v.maintenance ?? 'off', 'switched off': v.off.join(', ') || 'nothing', 'formats off': v.formatsOff.join(', ') || 'none', ...v.now } as Record<string, unknown>; };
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
    case 'cup/start': { const c = hub.cups.startNow(b.cupId); hub.tickCups(); audit.add('cup-start', c.id, c.name); return ok(); }
    case 'cup/cancel': { const c = hub.cups.cancel(b.cupId); audit.add('cup-cancel', c.id, reason); return ok(); }
    case 'cup/remove-entry': { const c = hub.cups.removeEntry(b.cupId, b.tag); audit.add('cup-remove-entry', c.id, String(b.tag)); return ok(); }
  }
  throw new AccountError('Not found.', 404);
}
