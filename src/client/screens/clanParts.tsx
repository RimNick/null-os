import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { FORMATS } from '../../core/match/match';
import { weekStart } from '../../core/clans/hq';
import { CLAN_MEDALS, CLAN_XP, MEDAL_TIERS, clanLevel, medalFor, type ClanTotals } from '../../core/clans/progress';
import { emitAudio } from '../audio/hooks';
import { CREST_SHAPES, CREST_SYMBOLS, Crest, type CrestShape, type CrestSymbol } from '../components/Crest';
import { BannerArt } from '../components/art';
import { Icon } from '../components/Icon';
import { signedUsd } from '../format';
import { glide, glideWay } from '../glide/glide';
import type { Clan } from '../state/local';
import type { Profile } from '../state/profile';

/** Pieces the clan on this device (Clans.tsx) and online clans (OnlineClans.tsx) share. */

export const COLORS = ['#baff86', '#edca77', '#b48cff', '#6fc3ff', '#ff8a7a', '#5fe0b5'];
export const COLOR_NAMES = ['Green', 'Gold', 'Violet', 'Blue', 'Coral', 'Teal'];
export const RIVAL_COLOR = '#d98f98';
export const DAY = 86_400_000;
export const usd = (v: number) => signedUsd(Math.abs(v)).replace('+', '');
export const whole = (v: number) => `$${Math.round(Math.abs(v)).toLocaleString()}`;
export const tone = (v: number) => (v > 0 ? 'up' : v < 0 ? 'down' : '');
export const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`;
export const date = (at: string | number) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
export const ago = (iso: string) => {
  const m = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 60_000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.floor(m / 60)}h ago` : m < 43_200 ? `${Math.floor(m / 1440)}d ago` : date(iso);
};
export const timeLeft = (ms: number) => (ms >= DAY ? `${Math.floor(ms / DAY)}d ${Math.floor((ms % DAY) / 3_600_000)}h left` : `${Math.floor(ms / 3_600_000)}h ${Math.floor((ms % 3_600_000) / 60_000)}m left`);
export const formatName = (f: string) => (FORMATS as Record<string, { label: string }>)[f]?.label ?? f;

/** The clan's hanging banner, the same shape as the player banners in the arena. */
export function ClanBanner({ clan, level, children }: { clan: Pick<Clan, 'name' | 'tag' | 'color' | 'motto' | 'shape' | 'symbol'>; level?: number; children?: ReactNode }) {
  return (
    <aside className="clan-banner" style={{ ['--clan' as string]: clan.color }}>
      <i className="cloth-shadow" />
      <div className="clan-banner-art"><BannerArt id="obsidian" uid="clan" pattern="rays" accent={clan.color} /></div>
      <div className="clan-banner-in">
        <Crest uid="banner" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={124} />
        <span className="clan-banner-tag mono">{clan.tag || 'TAG'}</span>
        <h1>{clan.name || 'Your clan'}</h1>
        {level !== undefined && <span className="clan-level">Level {level}</span>}
        <p>{clan.motto}</p>
        {children}
      </div>
    </aside>
  );
}

export function SectionHead({ title, sub, children }: { title: string; sub: string; children?: ReactNode }) {
  return <header className="section-head"><div><h1>{title}</h1><p>{sub}</p></div>{children && <div className="section-end">{children}</div>}</header>;
}

export type DuelSide = { name: string; crest: ReactNode; value: number; note: string };
/** Two clans head to head: the one lit thing on Home and in the war room. */
export function Duel({ a, b, chip, verdict, children }: { a: DuelSide; b: DuelSide; chip: string; verdict: string; children: ReactNode }) {
  const x = Math.max(0, a.value), y = Math.max(0, b.value), share = x + y > 0 ? x / (x + y) : 0.5;
  return (
    <section className="hq-war" data-testid="clan-war">
      <div className="hq-foes">
        <div className="hq-foe">{a.crest}<div><h2>{a.name}</h2><b className={`mono ${tone(a.value)}`}>{signedUsd(a.value)}</b><span>{a.note}</span></div></div>
        <div className="hq-verdict"><span>{chip}</span><h1>{verdict}</h1></div>
        <div className="hq-foe b"><div><h2>{b.name}</h2><b className="mono">{signedUsd(b.value)}</b><span>{b.note}</span></div>{b.crest}</div>
      </div>
      <div className="hq-tug" role="img" aria-label={`${a.name} ${signedUsd(a.value)}, ${b.name} ${signedUsd(b.value)}`}><i style={{ width: `${Math.max(4, Math.min(96, share * 100))}%` }} /></div>
      <footer>{children}</footer>
    </section>
  );
}

/** Leaving is one press away on every section, so it always asks first and says what happens. */
export function LeaveDialog({ clan, others, founder, onLeave, onClose }: { clan: Pick<Clan, 'name' | 'online'>; /** Real players who stay behind. */ others: number; founder?: boolean; onLeave: () => Promise<unknown> | void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const says = !clan.online ? 'This clan lives on this device only. Leaving deletes it with its level and medals, and that can\'t be undone.'
    : others === 0 ? 'You are the last one in it, so the clan is deleted with its level and medals. That can\'t be undone.'
    : `${founder ? 'The longest-serving officer, or else member, becomes the new founder. ' : ''}What you earned stays with the clan. You can join another one right away.`;
  const leave = async () => { setBusy(true); try { await onLeave(); onClose(); } catch (e) { setError((e as Error).message); setBusy(false); } };
  return <Ask title={`Leave ${clan.name}?`} text={says} yes="Leave clan" no="Stay" danger busy={busy} error={error} onYes={() => void leave()} onClose={onClose} />;
}

export function Ask({ title, text, yes, no = 'Cancel', danger, busy, error, onYes, onClose }: { title: string; text: string; yes: string; no?: string; danger?: boolean; busy?: boolean; error?: string | null; onYes: () => void; onClose: () => void }) {
  const close = useRef(onClose);
  close.current = onClose;
  // Before the game's own Escape, which would open the menu behind the question.
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);
  return createPortal(
    <div className="modal-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal panel hq-ask" role="alertdialog" aria-modal="true" aria-label={title} data-testid="clan-ask">
        <h2>{title}</h2><p>{text}</p>{error && <p className="hq-err" role="alert">{error}</p>}
        <div><button className="btn" autoFocus onClick={onClose}>{no}</button><button className={`btn ${danger ? 'danger' : 'primary'}`} disabled={busy} onClick={onYes} data-testid="clan-ask-yes">{yes}</button></div>
      </div>
    </div>, document.body);
}

export const medalValue = (id: string, v: number) => (id === 'profit' ? `${v < 0 ? '-' : ''}${whole(v)}` : Math.round(v).toLocaleString());

export function Medals({ clan, profile, totals, season }: { clan: Clan; profile: Profile; totals: Omit<ClanTotals, 'through'>; /** Online clans: earned by everybody this season. */ season?: number }) {
  const { level, into, need } = clanLevel(totals.xp);
  const kept = profile.history.filter((h) => h.at >= clan.createdAt && h.profit !== undefined);
  const best = kept.length ? Math.max(...kept.map((h) => h.profit!)) : null;
  const facts: Array<[string, string, string]> = [
    ['Matches', totals.matches.toLocaleString(), ''], ['Win rate', totals.matches ? `${Math.round((totals.wins / totals.matches) * 100)}%` : 'None yet', ''],
    ['Earned', signedUsd(totals.profit), tone(totals.profit)], ['Per match', totals.matches ? signedUsd(totals.profit / totals.matches) : 'None yet', totals.matches ? tone(totals.profit) : ''],
    season !== undefined ? ['This season', signedUsd(season), tone(season)] : ['Best recent match', best === null ? 'None yet' : signedUsd(best), tone(best ?? 0)],
  ];
  return (
    <>
      <SectionHead title="Medals" sub="Earned by the clan over its whole life. For show, with no effect in matches." />
      <section className="hq-plate hq-level">
        <span className="clan-diamond"><b>{level}</b></span>
        <div><div className="clan-bar tall"><i style={{ width: `${(into / need) * 100}%` }} /></div><p><span>{(need - into).toLocaleString()} XP to level {level + 1}</span><span>{CLAN_XP.match} XP a match, {CLAN_XP.win} more for a win, {CLAN_XP.perLp} for each LP gained</span></p></div>
        <span className="clan-diamond next"><b>{level + 1}</b></span>
      </section>
      <div className="hq-case">
        {CLAN_MEDALS.map((m) => {
          const v = totals[m.id], r = medalFor(v, m.steps);
          return (
            <section key={m.id} className="hq-plate">
              <header><h2>{m.name}</h2><span className="mono">{medalValue(m.id, v)}</span></header>
              <ol>{m.steps.map((step, i) => <li key={step} className={`t${i + 1} ${i < r.earned ? 'got' : i === r.earned ? 'now' : ''}`}><i><Icon name="trophy" size={44} /></i><div><b>{MEDAL_TIERS[i]}</b><span>{medalValue(m.id, step)} {m.unit}</span>{i === r.earned && <div className="clan-bar"><i style={{ width: `${r.progress * 100}%` }} /></div>}</div><em>{i < r.earned ? 'Earned' : i === r.earned ? `${medalValue(m.id, step - v)} to go` : ''}</em></li>)}</ol>
            </section>
          );
        })}
      </div>
      <dl className="hq-facts">{facts.map(([k, v, t]) => <div key={k}><dt>{k}</dt><dd className={`mono ${t}`}>{v}</dd></div>)}</dl>
    </>
  );
}


export type Look = { color: string; shape: CrestShape; symbol: CrestSymbol };
export function CrestPicker({ look, set }: { look: Look; set: (l: Look) => void }) {
  return (
    <>
      <div className="clan-field"><span>Colour</span><div className="clan-swatches">{COLORS.map((c, i) => <button type="button" key={c} className={c === look.color ? 'on' : ''} style={{ ['--c' as string]: c }} onClick={() => set({ ...look, color: c })} aria-label={COLOR_NAMES[i]} aria-pressed={c === look.color} />)}</div></div>
      <div className="clan-field"><span>Crest shape</span><div className="clan-picks">{(Object.keys(CREST_SHAPES) as CrestShape[]).map((s) => <button type="button" key={s} className={s === look.shape ? 'on' : ''} onClick={() => set({ ...look, shape: s })} aria-label={`Shape: ${s}`} aria-pressed={s === look.shape}><svg width="26" height="30" viewBox="0 0 100 116" aria-hidden><path d={CREST_SHAPES[s]} fill="none" stroke="currentColor" strokeWidth="7" /></svg></button>)}</div></div>
      <div className="clan-field"><span>Symbol</span><div className="clan-picks">{(Object.keys(CREST_SYMBOLS) as CrestSymbol[]).map((s) => <button type="button" key={s} className={s === look.symbol ? 'on' : ''} onClick={() => set({ ...look, symbol: s })} aria-label={`Symbol: ${s}`} aria-pressed={s === look.symbol}><svg width="30" height="30" viewBox="16 26 68 64" aria-hidden><path d={CREST_SYMBOLS[s]} fill="currentColor" fillRule="evenodd" /></svg></button>)}</div></div>
    </>
  );
}

export const pick = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];
export const anyLook = (): Look => ({ color: pick(COLORS), shape: pick(Object.keys(CREST_SHAPES) as CrestShape[]), symbol: pick(Object.keys(CREST_SYMBOLS) as CrestSymbol[]) });


export type MenuItem<T extends string> = { id: T; label: string; icon: Parameters<typeof Icon>[0]['name']; says: string };
/** The headquarters around every section: the clan's banner, the menu that says what is going on, and the way out. */
export function ClanShell<T extends string>({ clan, xp, menu, tab, setTab, onPlay, onLeave, extra, children }: { clan: Clan; xp: number; menu: ReadonlyArray<MenuItem<T>>; tab: T; setTab: (t: T) => void; onPlay: () => void; onLeave: () => void; extra?: ReactNode; children: ReactNode }) {
  const { level, into, need } = clanLevel(xp);
  const go = goTo(menu, tab, setTab);
  return (
    <div className="clan-app hq" style={{ ['--clan' as string]: clan.color }}>
      <div className="page clans hq-page" data-testid="clans">
        <aside className="hq-side">
          <header className="hq-id">
            <Crest uid="hq" color={clan.color} shape={clan.shape} symbol={clan.symbol} size={96} />
            <div><span className="mono">[{clan.tag}]</span><h1>{clan.name}</h1></div>
            {clan.motto && <p>{clan.motto}</p>}
            <div className="hq-lv"><b>Level {level}</b><span className="mono">{into.toLocaleString()} / {need.toLocaleString()} XP</span><div className="clan-bar"><i style={{ width: `${(into / need) * 100}%` }} /></div></div>
          </header>
          <nav className="hq-menu" aria-label="Clan">
            {menu.map((m) => <button key={m.id} className={tab === m.id ? 'on' : ''} aria-current={tab === m.id ? 'page' : undefined} onClick={() => go(m.id)} data-testid={`sub-${m.id}`}><Icon name={m.icon} size={24} /><b>{m.label}</b><span>{m.says}</span></button>)}
          </nav>
          <div className="hq-foot">
            {extra}
            <button className="btn primary hq-play" onClick={onPlay}>Play for the clan</button>
            <button className="btn hq-leave" onClick={onLeave} data-testid="clan-leave">Leave clan</button>
          </div>
        </aside>
        <div className="hq-main" key={tab}>{children}</div>
      </div>
    </div>
  );
}
export const goTo = <T extends string>(menu: ReadonlyArray<{ id: T }>, tab: T, setTab: (t: T) => void) => (t: T) => {
  if (t === tab) return;
  emitAudio('ui.tab'); glide(() => setTab(t), 'section', glideWay(menu.map((x) => x.id), tab, t), 'y');
};
export const medalCount = (totals: Record<'matches' | 'wins' | 'profit', number>) => `${CLAN_MEDALS.reduce((n, m) => n + medalFor(totals[m.id], m.steps).earned, 0)} of ${CLAN_MEDALS.length * MEDAL_TIERS.length} earned`;

export type Goal = { label: string; have: number; need: number };
/** Your own goals for the week, from the matches on your profile. */
export function weeklyGoals(profile: Profile): Goal[] {
  const start = weekStart(Date.now()), week = profile.history.filter((h) => Date.parse(h.at) >= start);
  return [
    { label: 'Play 3 matches', have: week.length, need: 3 },
    { label: 'Win a match', have: week.filter((h) => h.victory).length, need: 1 },
    { label: 'Finish 3 in profit', have: week.filter((h) => h.netReturn > 0).length, need: 3 },
  ];
}
export const goalsSay = (goals: Goal[]) => `${goals.filter((g) => g.have >= g.need).length} of ${goals.length} weekly goals done`;
export function GoalsPlate({ goals }: { goals: Goal[] }) {
  return (
    <section className="hq-plate hq-goals">
      <header><h2>Weekly goals</h2><span>New every Monday</span></header>
      <ul>{goals.map((g) => <li key={g.label} className={g.have >= g.need ? 'done' : ''}><i>{g.have >= g.need && <Icon name="check" size={18} />}</i><span>{g.label}</span><b className="mono">{Math.min(g.have, g.need)}/{g.need}</b></li>)}</ul>
    </section>
  );
}
export function NextMedals({ totals, onAll }: { totals: Record<'matches' | 'wins' | 'profit', number>; onAll: () => void }) {
  const next = CLAN_MEDALS.map((m) => ({ m, v: totals[m.id], r: medalFor(totals[m.id], m.steps) })).sort((a, b) => Number(a.r.next === null) - Number(b.r.next === null) || b.r.progress - a.r.progress);
  return (
    <section className="hq-plate hq-next">
      <header><h2>Next medals</h2><button className="hq-link" onClick={onAll}>All medals</button></header>
      <ul>{next.map(({ m, v, r }) => <li key={m.id} className={`t${r.next === null ? 3 : r.earned + 1}`}><Icon name="trophy" size={26} /><div><b>{r.next === null ? `${m.name} complete` : `${MEDAL_TIERS[r.earned]} ${m.name}`}</b><span className="mono">{medalValue(m.id, v)}{r.next !== null && ` / ${medalValue(m.id, r.next)}`}</span><div className="clan-bar"><i style={{ width: `${r.progress * 100}%` }} /></div></div></li>)}</ul>
    </section>
  );
}

/** The clan's look. `onSave` may be the server's answer, so it can fail. */
export function Manage({ clan, title = 'Edit banner', onSave, children }: { clan: Clan; title?: string; onSave: (l: Look & { motto: string }) => Promise<unknown> | void; children?: ReactNode }) {
  const [motto, setMotto] = useState(clan.motto);
  const [look, setLook] = useState<Look>({ color: clan.color, shape: clan.shape ?? 'hex', symbol: clan.symbol ?? 'slash' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed = motto.trim() !== clan.motto || look.color !== clan.color || look.shape !== (clan.shape ?? 'hex') || look.symbol !== (clan.symbol ?? 'slash');
  const save = async () => { setBusy(true); setError(null); try { await onSave({ ...look, motto: motto.trim() }); emitAudio('clan.action'); } catch (e) { setError((e as Error).message); } setBusy(false); };
  return (
    <>
      <SectionHead title={title} sub={`Founded ${new Date(clan.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}. The name and tag stay.`} />
      <div className="cm">
        <ClanBanner clan={{ ...clan, ...look, motto }} />
        <section className="hq-plate cm-side">
          <CrestPicker look={look} set={setLook} />
          <label className="clan-field"><span>Motto</span><input value={motto} maxLength={60} onChange={(e) => setMotto(e.target.value)} /></label>
          {error && <p className="hq-err" role="alert">{error}</p>}
          <div className="cm-go">
            <button className="btn primary cm-save" disabled={!changed || busy} onClick={() => void save()}>{changed ? 'Raise the new banner' : 'Banner is up to date'}</button>
            <button type="button" className="btn clan-dice" onClick={() => setLook(anyLook())}><Icon name="dice" size={18} /> Surprise me</button>
          </div>
          {children}
        </section>
      </div>
    </>
  );
}
