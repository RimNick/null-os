import { useCallback, useEffect, useState } from 'react';
import { CHAMPIONSHIP_RULES, CUP_RULES, roundName, type CupPairing } from '../../core/clans/cup';
import { normaliseServerUrl } from '../net/connection';
import { httpBase, loadSession, useOnline } from '../net/online';
import type { Clan } from '../state/local';
import { Crest } from '../components/Crest';
import { Emblem } from '../components/Reward';
import { signedUsd } from '../format';
import './cups.css';

/**
 * CLAN CUPS + MONTHLY CHAMPIONSHIP (0.3.12). Everything here comes from the online server (server/cups.ts):
 * the list, brackets, live round scores, prizes and payout status. Nothing is simulated.
 * Supporter subscriptions can't be bought yet (billing not connected), so the button says so.
 */
type PubEntry = { tag: string; name: string; color: string; members: string[] };
type PubRound = { index: number; startsAt: string; endsAt: string; pairings: CupPairing[]; settled: boolean };
type Payout = { tag: string; place: number; amount: number; perPlayer: number; members: string[]; status: 'pending' | 'paid' };
type PubCup = {
  id: string; name: string; hostName: string; size: 4 | 8; startsAt: string; status: 'open' | 'running' | 'done' | 'cancelled';
  entries: PubEntry[]; rounds: PubRound[]; placements?: Array<{ tag: string; place: number }>;
  official?: { prize: { amount: number; currency: string; label: string; sponsor?: string }; terms: string; payouts?: Payout[] };
};
type Me = { callsign: string; supporter: { active: boolean; until: string | null; manageable?: boolean }; seasonMatches: number; trophies: Array<{ cup: string; tag: string; place: number; trophy: string; title: string }> };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function CupsPanel({ clan, onSettings }: { clan: Clan | null; onSettings: () => void }) {
  const net = useOnline();
  const [cups, setCups] = useState<PubCup[] | null>(null);
  const [billing, setBilling] = useState(false);
  const [me, setMe] = useState<Me | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  let base = '';
  try { base = net.prefs.server ? httpBase(normaliseServerUrl(net.prefs.server)) : ''; } catch { base = ''; }
  const token = base ? loadSession(base)?.token : undefined;

  const call = useCallback(async (path: string, body?: unknown) => {
    const r = await fetch(`${base}${path}`, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `The server said no (${r.status}).`);
    return j;
  }, [base, token]);

  const refresh = useCallback(async () => {
    if (!base) return;
    try {
      const j = await call('/api/cups'); setCups(j.cups); setBilling(!!j.billing);
      if (token) { const m = await call('/api/auth/me'); setMe({ callsign: m.account.callsign, supporter: m.account.supporter, seasonMatches: m.seasonMatches ?? 0, trophies: m.trophies ?? [] }); }
      setErr(null);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  }, [base, token, call]);
  useEffect(() => { void refresh(); const t = setInterval(() => void refresh(), 20_000); return () => clearInterval(t); }, [refresh]);

  /** 0.3.14: Stripe's hosted pages open in the browser (desktop: system browser). Cards never touch NULL. */
  const openBilling = async (path: '/api/billing/checkout' | '/api/billing/portal') => {
    setBusy(true);
    try { const j = await call(path, {}); window.open(j.url, '_blank', 'noopener'); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const act = async (path: string, body: unknown) => {
    setBusy(true);
    try { await call(path, body); await refresh(); setErr(null); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  if (!base || !net.prefs.enabled) return (
    <section className="cups" data-testid="cups">
      <CupsHead />
      <div className="cups-off">
        <CupStage />
        <div>
          <h3>Clans against clans, knockout rounds</h3>
          <p>Cups run on the online server, so nothing shows while you play offline. Turn on online play to see the brackets, live scores and the Monthly Championship.</p>
          <button className="btn primary big" onClick={onSettings}>Open online settings</button>
        </div>
      </div>
      <ul className="cups-facts">
        <li><b>{CUP_RULES.roundHours} hour rounds</b><span>Each round, the clan with the bigger profit goes through.</span></li>
        <li><b>4 or 8 clans</b><span>One loss and you are out.</span></li>
        <li><b>Trophies for the top three</b><span>With a title, and a banner for the winner.</span></li>
      </ul>
    </section>
  );

  const champ = cups?.find((c) => c.official && c.status !== 'cancelled');
  const others = (cups ?? []).filter((c) => !c.official);
  const supporter = !!me?.supporter.active;
  const freeOk = (me?.seasonMatches ?? 0) >= CHAMPIONSHIP_RULES.freeEntryMatches;

  return (
    <section className="cups" data-testid="cups">
      <CupsHead />
      {err && <p className="cups-err">{err}</p>}
      {!token && <p className="cups-signin"><span>Sign in to your NULL account to enter cups.</span><button className="btn small" onClick={onSettings}>Sign in</button></p>}

      {champ && <Championship cup={champ} me={me} clan={clan} eligible={supporter || freeOk} freeOk={freeOk} busy={busy} onEnter={(b) => act('/api/cups/enter', b)} onLeave={() => act('/api/cups/leave', { cupId: champ.id })} />}

      <div className="cups-cols">
        <div>
          <h2>Clan Cups</h2>
          {cups === null ? <p className="cups-none">Loading cups.</p> : others.length === 0 ? <p className="cups-none">No cups scheduled yet.{supporter ? ' Host the first one.' : ''}</p> : (
            <div className="cups-list">{others.map((c) => <CupCard key={c.id} cup={c} me={me} clan={clan} canEnter={supporter} busy={busy} onEnter={(b) => act('/api/cups/enter', b)} onLeave={() => act('/api/cups/leave', { cupId: c.id })} />)}</div>
          )}
        </div>
        <aside>
          {me && me.trophies.length > 0 && (
            <div className="cups-trophies"><h2>Your trophies</h2>{me.trophies.map((t, i) => <span key={i} className={`cups-trophy ${t.trophy}`}><Emblem id={t.trophy === 'gold' ? 'trophy' : t.trophy === 'silver' ? 'silver-cup' : 'bronze-cup'} /><span><b>{t.title}</b>{t.cup}, [{t.tag}]</span></span>)}</div>
          )}
          {supporter && <HostCup busy={busy} onCreate={(b) => act('/api/cups/create', b)} />}
          <div className="cups-sup">
            <h2>Supporter{supporter && <span className="tag up">Active</span>}</h2>
            {supporter
              ? <><p>You can host and enter Clan Cups until {new Date(me!.supporter.until!).toLocaleDateString()}. Thank you for funding NULL.</p>{me!.supporter.manageable && billing && <button className="btn" disabled={busy} onClick={() => void openBilling('/api/billing/portal')}>Manage subscription</button>}</>
              : <><p>Supporters can host and enter Clan Cups, and help fund NULL. It gives no gameplay advantage.</p>
                {billing && token
                  ? <button className="btn primary" disabled={busy} onClick={() => void openBilling('/api/billing/checkout')} data-testid="subscribe">Become a Supporter</button>
                  : <button className="btn" disabled title={billing ? 'Sign in first' : "Billing isn't connected yet"}>{billing ? 'Sign in to subscribe' : 'Subscriptions are coming soon'}</button>}</>}
          </div>
        </aside>
      </div>
    </section>
  );
}

function CupsHead() {
  return <header className="section-head"><div><h1>Cups</h1><p>Clan tournaments and the Monthly Championship, live from the online server.</p></div></header>;
}

function EnterForm({ clan, official, busy, onEnter, cupId, tags }: { clan: Clan | null; official?: boolean; busy: boolean; cupId: string; tags: string[]; onEnter: (b: Record<string, unknown>) => void }) {
  const [tag, setTag] = useState(clan?.tag ?? '');
  const [name, setName] = useState(clan?.name ?? '');
  const [age, setAge] = useState(false);
  const [terms, setTerms] = useState(false);
  const joining = tags.includes(tag);
  const ok = /^[A-Z0-9]{2,4}$/.test(tag) && (joining || name.trim().length >= 3) && (!official || (age && terms));
  return (
    <div className="cups-enter">
      <input className="mono" value={tag} maxLength={4} placeholder="TAG" onChange={(e) => setTag(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} aria-label="Clan tag" />
      {!joining && <input value={name} maxLength={28} placeholder="Clan name" onChange={(e) => setName(e.target.value)} aria-label="Clan name" />}
      {official && <label className="cups-check"><input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} /> I am {CHAMPIONSHIP_RULES.minAge} or older</label>}
      {official && <label className="cups-check"><input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} /> I accept the terms</label>}
      <button className="btn primary" disabled={!ok || busy} onClick={() => onEnter({ cupId, tag, clanName: name.trim(), color: clan?.color, confirmAge: age, acceptTerms: terms })}>{joining ? `Join [${tag}]` : 'Enter clan'}</button>
    </div>
  );
}

function Championship({ cup, me, clan, eligible, busy, onEnter, onLeave }: { cup: PubCup; me: Me | null; clan: Clan | null; eligible: boolean; freeOk: boolean; busy: boolean; onEnter: (b: Record<string, unknown>) => void; onLeave: () => void }) {
  const o = cup.official!;
  const mine = me ? cup.entries.find((e) => e.members.includes(me.callsign)) : undefined;
  return (
    <div className="cups-champ" data-testid="championship">
      <div className="cups-champ-top">
        <Emblem id="trophy" />
        <div>
          <span className="cups-gold">Official championship, held monthly</span>
          <h2>{cup.name}</h2>
          <p>{cup.status === 'open' ? `Starts ${when(cup.startsAt)}` : cup.status === 'running' ? 'In progress' : 'Finished'}. {cup.entries.length} of {cup.size} clans in, {CUP_RULES.roundHours} hour rounds.</p>
        </div>
        <div className="cups-prize"><span>Cash prize</span><b>{o.prize.label}</b><span>Split equally by the winning clan{o.prize.sponsor ? `, sponsored by ${o.prize.sponsor}` : ''}</span></div>
      </div>
      {cup.rounds.length === 0 && <Slots cup={cup} clan={clan} />}
      <p className="cups-how">Free to enter for anyone with {CHAMPIONSHIP_RULES.freeEntryMatches} online ranked matches this season{me ? ` (you have ${me.seasonMatches})` : ''}, or as a Supporter. Entrants must be {CHAMPIONSHIP_RULES.minAge}+. The prize is paid by the NULL team, never from entry money.</p>
      {cup.status === 'open' && me && (mine
        ? <div className="cups-in"><span className="tag up">Entered</span> with [{mine.tag}] {mine.name} <button className="btn small ghost" disabled={busy} onClick={onLeave}>Leave</button></div>
        : eligible ? <EnterForm clan={clan} official busy={busy} cupId={cup.id} tags={cup.entries.map((e) => e.tag)} onEnter={onEnter} />
          : <p className="faint">Play {CHAMPIONSHIP_RULES.freeEntryMatches - (me?.seasonMatches ?? 0)} more online ranked matches to enter free, or become a Supporter.</p>)}
      <Bracket cup={cup} />
      {o.payouts && o.payouts.length > 0 && <div className="cups-pay">{o.payouts.map((p) => <span key={p.tag}>[{p.tag}] {p.members.join(', ')} · {o.prize.currency} {p.amount.toLocaleString()} ({o.prize.currency} {p.perPlayer.toLocaleString()} each) · <b className={p.status === 'paid' ? 'up' : ''}>{p.status === 'paid' ? 'Paid' : 'Payment pending'}</b></span>)}</div>}
      <details className="cups-terms"><summary>Championship terms</summary><p>{o.terms}</p></details>
    </div>
  );
}

function CupCard({ cup, me, clan, canEnter, busy, onEnter, onLeave }: { cup: PubCup; me: Me | null; clan: Clan | null; canEnter: boolean; busy: boolean; onEnter: (b: Record<string, unknown>) => void; onLeave: () => void }) {
  const mine = me ? cup.entries.find((e) => e.members.includes(me.callsign)) : undefined;
  const [open, setOpen] = useState(false);
  return (
    <div className={`cups-card ${cup.status}`}>
      <div className="cups-card-top">
        <div><b>{cup.name}</b><span>Hosted by {cup.hostName}</span></div>
        <em>{cup.status === 'open' ? `Starts ${when(cup.startsAt)}` : cup.status === 'running' ? 'Live' : cup.status === 'done' ? 'Finished' : 'Cancelled'}</em>
      </div>
      {cup.rounds.length === 0 && <Slots cup={cup} clan={clan} />}
      {cup.status === 'open' && me && (mine
        ? <div className="cups-in"><span className="tag up">Entered</span> with [{mine.tag}] <button className="btn small ghost" disabled={busy} onClick={onLeave}>Leave</button></div>
        : canEnter ? (open ? <EnterForm clan={clan} busy={busy} cupId={cup.id} tags={cup.entries.map((e) => e.tag)} onEnter={onEnter} /> : <button className="btn primary" onClick={() => setOpen(true)}>Enter this cup</button>)
          : <span className="cups-none">Supporters can enter this cup.</span>)}
      {cup.status !== 'open' && <Bracket cup={cup} />}
    </div>
  );
}

/** Who is in so far: a crest per clan, and an empty shield for each open place. */
function Slots({ cup, clan }: { cup: PubCup; clan: Clan | null }) {
  return (
    <ul className="cups-slots">
      {cup.entries.map((e) => <li key={e.tag}><Crest uid={`cup-${cup.id}-${e.tag}`} color={e.color} shape={clan?.tag === e.tag ? clan.shape : undefined} symbol={clan?.tag === e.tag ? clan.symbol : undefined} size={56} /><b>{e.name}</b><span>{e.members.length} {e.members.length === 1 ? 'player' : 'players'}</span></li>)}
      {Array.from({ length: cup.size - cup.entries.length }, (_, i) => <li key={`x${i}`} className="empty"><i aria-hidden /><b>Open place</b></li>)}
    </ul>
  );
}

function Bracket({ cup }: { cup: PubCup }) {
  if (cup.rounds.length === 0) return null;
  const color = (t: string | null) => cup.entries.find((e) => e.tag === t)?.color ?? 'var(--text-dim)';
  const winTag = cup.placements?.find((p) => p.place === 1)?.tag, champion = cup.entries.find((e) => e.tag === winTag);
  const rounds = cup.rounds.filter((r) => r.pairings.some((p) => p.a && p.b) || r.index === cup.rounds.length - 1);
  return (
    <div className="cups-bracket">
      {rounds.map((r) => (
        <div key={r.index} className="cups-round">
          <div className="cups-rn"><b>{roundName(cup.size, r.index)}</b>{!r.settled && <span>Ends {when(r.endsAt)}</span>}</div>
          {r.pairings.map((p, i) => (
            <div key={i} className="cups-pair">
              {([['a', p.a, p.scoreA], ['b', p.b, p.scoreB]] as const).map(([k, t, s]) => (
                <div key={k} className={`cups-side ${p.winner && p.winner === t && r.settled ? 'win' : ''} ${!t ? 'bye' : ''}`}>
                  <span className="cups-t" style={{ ['--c' as string]: color(t) }}>{t ? cup.entries.find((e) => e.tag === t)?.name ?? t : p.a || p.b ? 'Bye' : 'To be decided'}</span>
                  {t && p.a && p.b && <span className={`mono ${(s ?? 0) >= 0 ? 'up' : 'down'}`}>{s === undefined ? 'No score' : signedUsd(s)}</span>}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      {champion && <div className="cups-champion"><Emblem id="trophy" /><span>Champion</span><b>{champion.name}</b></div>}
    </div>
  );
}

function HostCup({ busy, onCreate }: { busy: boolean; onCreate: (b: Record<string, unknown>) => void }) {
  const [name, setName] = useState('');
  const [size, setSize] = useState<4 | 8>(4);
  const [start, setStart] = useState(() => { const d = new Date(Date.now() + 86_400_000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); });
  return (
    <div className="cups-host">
      <h2>Host a cup</h2>
      <input value={name} maxLength={40} placeholder="Cup name" onChange={(e) => setName(e.target.value)} aria-label="Cup name" />
      <div className="cups-sizes">{CUP_RULES.sizes.map((s) => <button key={s} className={`btn small ${size === s ? 'primary' : ''}`} onClick={() => setSize(s)}>{s} clans</button>)}</div>
      <input type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-label="Start time" />
      <button className="btn primary" disabled={busy || name.trim().length < 3} onClick={() => onCreate({ name: name.trim(), size, startsAt: new Date(start).toISOString() })}>Create cup</button>
      <p className="faint">Rounds last {CUP_RULES.roundHours} hours. A clan scores the profit of its best {CUP_RULES.countTopMembers} players from online ranked matches in the round. Prizes are trophies, titles and banners.</p>
    </div>
  );
}

/** The three cups on their podium. PROVISIONAL ORIGINAL VECTOR ART. */
function CupStage() {
  const cup = (x: number, y: number, k: number, [hi, mid, lo]: [string, string, string], place: number, h: number) => (
    <g key={place}>
      <path d={`M${x - 104} ${y}h208v${h}h-208z`} fill="#1d2723" /><path d={`M${x - 104} ${y}h208l-14-16h-180z`} fill="#33423b" /><path d={`M${x - 104} ${y}h208v7h-208z`} fill={mid} opacity="0.8" /><text x={x} y={y + 74} textAnchor="middle" fontFamily="var(--font-display)" fontWeight="700" fontSize="58" fill={mid}>{place}</text>
      <g transform={`translate(${x} ${y - 8}) scale(${k})`}>
        <path d="M-46-26h92v26h-92z" fill="#121a16" /><path d="M-34-46h68l8 20h-84z" fill={lo} /><path d="M-11-86h22l6 40h-34z" fill={mid} />
        <path d="M-58-206c-56 0-52 78 22 86M58-206c56 0 52 78-22 86" fill="none" stroke={mid} strokeWidth="13" strokeLinecap="round" />
        <path d="M-64-226H64c0 84-18 132-64 146-46-14-64-62-64-146z" fill={mid} /><path d="M-64-226h34c0 78 8 122 30 146-46-14-64-62-64-146z" fill={hi} /><path d="M40-226h24c0 84-18 132-64 146 28-26 40-70 40-146z" fill={lo} /><ellipse cy="-226" rx="64" ry="12" fill={lo} /><ellipse cy="-226" rx="54" ry="8" fill="#120f08" opacity="0.7" />
        <path d="M-22-138l18-42H8l-18 42zM2-138l18-42h12l-18 42z" fill="#120f08" opacity="0.55" />
      </g>
    </g>
  );
  return (
    <svg className="cups-stage" viewBox="0 0 700 470" aria-hidden>
      <defs><radialGradient id="cs-g"><stop offset="0" stopColor="#ffe2a0" stopOpacity="0.5" /><stop offset="1" stopColor="#ffe2a0" stopOpacity="0" /></radialGradient></defs>
      <ellipse cx="350" cy="190" rx="340" ry="230" fill="url(#cs-g)" />
      <path d="M210 0h50l110 330H250zM490 0h-50L330 330h120z" fill="#fff0c8" opacity="0.07" />
      {cup(130, 340, 0.86, ['#f2f6f4', '#b5beb9', '#6f7974'], 2, 130)}{cup(570, 364, 0.76, ['#f0b487', '#c07a48', '#74431f'], 3, 106)}{cup(350, 292, 1.12, ['#fff0c2', '#edca77', '#a07a2c'], 1, 178)}
    </svg>
  );
}
