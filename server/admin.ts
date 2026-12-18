import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AccountError, isSupporter, publicAccount, type Account } from './accounts';
import { isBanned, type PlayerRecord } from './store';
import { publicCup } from './cups';
import type { Hub } from './hub';

/**
 * DEVELOPER PANEL API (0.3.14). Every route needs the `x-admin-token` header (ADMIN_TOKEN); without ADMIN_TOKEN set
 * the routes do not exist. Every change is written to admin-log.jsonl (who did what, when, and why) and kept in memory
 * for the panel. Money here is the game's paper Seasonal Bank, never real money.
 */
export type AuditEntry = { at: string; action: string; target?: string; detail?: string };

export class AuditLog {
  private file: string;
  recent: AuditEntry[] = [];
  constructor(dir: string) {
    this.file = join(dir, 'admin-log.jsonl');
    if (existsSync(this.file)) {
      const lines = readFileSync(this.file, 'utf8').trim().split('\n').filter(Boolean).slice(-200);
      this.recent = lines.map((l) => { try { return JSON.parse(l) as AuditEntry; } catch { return null; } }).filter((x): x is AuditEntry => !!x).reverse();
    }
  }
  add(action: string, target?: string, detail?: string) {
    const e: AuditEntry = { at: new Date().toISOString(), action, target, detail };
    this.recent = [e, ...this.recent].slice(0, 200);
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

export function adminApi(hub: Hub, url: string, method: string, query: URLSearchParams, b: Record<string, unknown>): { status: number; data: unknown } {
  const audit = hub.audit;
  const accountFor = (p: PlayerRecord) => hub.accounts.byPlayer(p.id);
  const player = (id: unknown): PlayerRecord => {
    const p = typeof id === 'string' ? hub.store.get(id) : undefined;
    if (!p) throw new AccountError('No such player.', 404);
    return p;
  };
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
          cups: hub.cups.all().filter((c) => c.entries.some((e) => e.members.includes(p.id))).map((c) => ({ id: c.id, name: c.name, status: c.status, tag: c.entries.find((e) => e.members.includes(p.id))!.tag })),
          audit: audit.recent.filter((e) => e.target === p.id).slice(0, 30),
        });
      }
      case 'cups': return ok({ cups: hub.cups.all().map((c) => publicCup(c, (pid) => hub.accounts.byPlayer(pid)?.callsign ?? hub.store.get(pid)?.name ?? pid)) });
      case 'audit': return ok({ audit: audit.recent });
    }
    throw new AccountError('Not found.', 404);
  }

  const reason = typeof b.reason === 'string' ? b.reason.trim().slice(0, 200) : '';
  switch (route) {
    case 'player/bank': {
      const p = player(b.playerId);
      const delta = Math.round(Number(b.delta) * 100) / 100;
      if (!Number.isFinite(delta) || delta === 0 || Math.abs(delta) > 1_000_000) throw new AccountError('Enter an amount between -1,000,000 and 1,000,000 (not 0).');
      if (!reason) throw new AccountError('Give a reason (it is kept on the record).');
      const bank = hub.store.adjustBank(p.id, delta, reason);
      audit.add('bank', p.id, `${delta > 0 ? '+' : ''}${delta} (${reason}) -> ${bank?.net}`);
      return ok({ bank });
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
    case 'cup/cancel': { const c = hub.cups.cancel(b.cupId); audit.add('cup-cancel', c.id, reason); return ok(); }
    case 'cup/remove-entry': { const c = hub.cups.removeEntry(b.cupId, b.tag); audit.add('cup-remove-entry', c.id, String(b.tag)); return ok(); }
  }
  throw new AccountError('Not found.', 404);
}
