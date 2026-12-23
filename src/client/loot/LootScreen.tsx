import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { LOOT, lootKind, type LootDef } from '../../core/cosmetics/loot-items';
import { CHEST_ODDS, DAILY, dailyChest, dailyView, RARITY, RARITY_ORDER, SHARDS, WHEEL, wheelOdds, type Rarity } from '../../core/loot/loot';
import { emitAudio } from '../audio/hooks';
import { Icon } from '../components/Icon';
import { SubNav } from '../components/SubNav';
import { useOnline } from '../net/online';
import { myAvatar } from '../state/avatar';
import { owns } from '../state/cosmetics';
import type { Profile } from '../state/profile';
import { ChestArt, ItemArt, useCanvas } from './art';
import { collectDaily, gain, isWorn, makeOne, untilNextDay, useLoot, wearItem, type LootState, type Where } from './bank';
import { chestName } from './chest';
import { ChestOpening } from './Opening';
import { drawWheel } from './wheel';

export type LootTab = 'chests' | 'inside' | 'odds';
const pc = (v: number) => `${Number(v.toFixed(1))}%`;
const tint = (r: Rarity) => ({ '--r': RARITY[r].color }) as CSSProperties;
const BEST = [...RARITY_ORDER].reverse();
type Props = { profile: Profile; setProfile: (p: Profile) => void; /** Reduced motion. */ still?: boolean; calm?: boolean; onPlay: () => void };

/** The Loot tab (0.3.44): your chests, the daily chest and the wheel; everything a chest can hold; and every chance. */
export function LootScreen({ profile, setProfile, still = false, calm = still, onPlay }: Props) {
  const net = useOnline(); // also redraws when the server records a new item
  const state = useLoot(), [tab, setTab] = useState<LootTab>('chests');
  const [opening, setOpening] = useState<{ tier: Rarity; where: Where } | null>(null);
  const waiting = RARITY_ORDER.reduce((n, r) => n + state.book.chests[r], 0);
  return (
    <>
      <SubNav label="Loot" active={tab} onPick={setTab} tabs={[{ id: 'chests', label: 'Chests', badge: waiting }, { id: 'inside', label: 'What\u2019s inside' }, { id: 'odds', label: 'Odds' }]}>
        <span className="loot-shards" title="Items you already have turn into shards. Shards make any chest item you choose."><i /><b className="mono">{state.book.shards.toLocaleString('en-US')}</b> shards</span>
      </SubNav>
      <div className="page loot-page" key={tab}>
        {state.away && <p className="loot-note" role="status">{net.status === 'online' ? 'This server does not have chests yet, so these are kept on this device.' : 'You are not connected, so this is what you earned offline on this device. The chests on your account are safe and come back when you connect.'}</p>}
        {tab === 'chests' && <Chests state={state} still={still} onOpen={(tier, where) => setOpening({ tier, where })} onPlay={onPlay} />}
        {tab === 'inside' && <Inside state={state} profile={profile} setProfile={setProfile} still={still} />}
        {tab === 'odds' && <OddsPage state={state} />}
      </div>
      {opening && <ChestOpening {...opening} profile={profile} setProfile={setProfile} still={calm} onClose={() => setOpening(null)} />}
    </>
  );
}

/* ---------- chests ---------- */

function Chests({ state, still, onOpen, onPlay }: { state: LootState; still: boolean; onOpen: (r: Rarity, w: Where) => void; onPlay: () => void }) {
  const { book } = state, best = BEST.find((r) => book.chests[r] > 0);
  const [pick, setPick] = useState<Rarity | null>(null), sel = pick ?? best ?? 'legendary', have = book.chests[sel];
  const extra = state.offline ? BEST.filter((r) => state.offline!.chests[r] > 0) : [];
  return (
    <div className="loot-home">
      <section className="loot-hero" style={tint(sel)}>
        <div className="loot-stage">
          <i className="loot-ring" aria-hidden /><i className="loot-beam" aria-hidden />
          <ChestArt key={sel} tier={sel} live={!still} />
          <div className="loot-name"><h1>{chestName(sel)}</h1>
            <p>{have ? `You have ${have}` : 'You have none right now'} · {bestOf(sel)}</p>
            {have ? <button className="btn primary" onClick={() => onOpen(sel, state.where)} data-testid="loot-open">Open</button> : <button className="btn primary" onClick={onPlay}>Play a match</button>}</div>
        </div>
        <div className="loot-shelf" role="group" aria-label="Your chests">{RARITY_ORDER.map((r) => (
          <button key={r} style={tint(r)} className={`${r === sel ? 'on' : ''} ${book.chests[r] ? '' : 'none'}`} aria-pressed={r === sel} onClick={() => { emitAudio('ui.tab'); setPick(r); }} data-testid={`chest-${r}`}>
            <ChestArt tier={r} empty={!book.chests[r]} /><span>{RARITY[r].label}</span><b className="mono">{book.chests[r]}</b></button>))}</div>
        {extra.length > 0 && <p className="loot-extra"><span>Earned offline on this device:</span>{extra.map((r) => <button key={r} className="btn" style={tint(r)} onClick={() => onOpen(r, 'device')}>{state.offline!.chests[r]} {RARITY[r].label}</button>)}</p>}
      </section>
      <div className="loot-side">
        <Daily state={state} onGot={setPick} />
        <WheelCard state={state} />
      </div>
    </div>
  );
}
/** The strongest promise a chest can make, from its real odds. */
function bestOf(r: Rarity) { const o = CHEST_ODDS[r], floor = RARITY_ORDER.find((k) => o[k] > 0)!; return floor === 'common' ? `${pc(100 - o.common)} chance of better than Common` : `${RARITY[floor].label} or better, every time`; }

function useNow() { const [now, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), 15_000); return () => clearInterval(i); }, []); return now; }

/** One free chest a day. */
function Daily({ state, onGot }: { state: LootState; onGot: (r: Rarity) => void }) {
  const now = useNow() + state.skew, v = dailyView(state.book, now), [busy, setBusy] = useState(false), [msg, setMsg] = useState<string | null>(null);
  const week = DAILY.week.length, first = Math.floor((v.step - 1) / week) * week, weekNo = (Math.floor((v.step - 1) / week) % DAILY.weeksToLegendary) + 1;
  const collect = async () => {
    setBusy(true); setMsg(null);
    try { const r = await collectDaily(state.where); emitAudio('cosmetic.unlock'); onGot(r); } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  return (
    <section className="loot-card daily" data-testid="daily">
      <header><h2>Daily chest</h2><span>Week {weekNo} of {DAILY.weeksToLegendary}</span></header>
      <ol>{Array.from({ length: week }, (_, i) => { const step = first + i + 1, r = dailyChest(step), done = step < v.step || (step === v.step && !v.ready), today = step === v.step && v.ready; return (
        <li key={step} style={tint(r)} className={done ? 'done' : today ? 'today' : ''}><span>Day {i + 1}</span><ChestArt tier={r} />{done && <em><Icon name="check" size={16} /></em>}<b>{RARITY[r].label}</b></li>); })}</ol>
      <div className="loot-row">
        <p>{msg ?? (!v.ready ? `Come back in ${untilNextDay(now)} for the next one.` : v.lost ? `You were away for ${v.missed} days, so you are ${v.lost} ${v.lost === 1 ? 'step' : 'steps'} back.` : v.missed ? 'You missed a day. That one is free.' : weekNo === DAILY.weeksToLegendary ? 'Finish this week for a Legendary chest.' : 'The chests get better through the week.')}</p>
        <button className={`btn ${v.ready ? 'primary' : ''}`} disabled={!v.ready || busy} onClick={() => void collect()} data-testid="daily-collect">{v.ready ? `Collect ${RARITY[v.chest].label}` : 'Collected'}</button>
      </div>
      <small>One missed day costs nothing. Each one after that takes you back a step, but never out of the week you are in.</small>
    </section>
  );
}

function WheelPic({ grown }: { grown: number }) {
  const odds = wheelOdds(grown), ref = useCanvas((c, w, h) => drawWheel(c, w / 2, h / 2 + h * 0.02, Math.min(w, h) / 2.55, odds, { rot: 0 }), false, [grown]);
  return <canvas ref={ref} className="loot-wheelpic" aria-hidden />;
}
function WheelCard({ state }: { state: LootState }) {
  const { grown, thirds } = state.book, odds = wheelOdds(grown);
  return (
    <section className="loot-card wheelcard">
      <WheelPic grown={grown} />
      <div>
        <h2>Rewards wheel</h2>
        <p>Finish a match and it spins for a chest.</p>
        <div className="loot-big" style={tint('legendary')}><b className="mono">{pc(odds.legendary)}</b><span>Legendary slice right now</span></div>
        <p>{grown ? `${grown} ${grown === 1 ? 'win' : 'wins'} since your last one. ` : ''}Every win adds {WHEEL.growth} points until it hits.</p>
        <p className="loot-part"><span className="loot-thirds">{Array.from({ length: WHEEL.thirds }, (_, i) => <i key={i} className={i < thirds ? 'on' : ''} />)}</span>{thirds} of {WHEEL.thirds} bot matches towards a spin</p>
      </div>
    </section>
  );
}

/* ---------- what's inside ---------- */

const KINDS: Array<[string, string, (k: string) => boolean]> = [
  ['all', 'Everything', () => true], ['banner', 'Banners', (k) => k.startsWith('banner:')], ['avatar', 'Avatar', (k) => k.startsWith('avatar.')], ['finish', 'Win and loss', (k) => /^(win|loss):/.test(k)], ['title', 'Titles', (k) => k.startsWith('title:')],
];
function Inside({ state, profile, setProfile, still }: { state: LootState; profile: Profile; setProfile: (p: Profile) => void; still: boolean }) {
  const [kind, setKind] = useState('all'), [sel, setSel] = useState<LootDef | null>(null), [sure, setSure] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const code = useMemo(() => myAvatar(profile), [profile]), test = KINDS.find((k) => k[0] === kind)![2], has = (k: string) => owns(profile, k);
  const shown = sel ?? LOOT.find((x) => x.rarity === 'legendary' && test(x.key)) ?? LOOT.find((x) => test(x.key))!, ok = has(shown.key), cost = SHARDS[shown.rarity].cost, rich = state.book.shards >= cost;
  const choose = (x: LootDef) => { emitAudio('ui.tab'); setSure(false); setError(null); setSel(x); };
  const make = async () => {
    if (!sure) { setSure(true); return; }
    setBusy(true); setError(null);
    try { await makeOne(state.where, shown.key, profile); if (state.where === 'device') setProfile(gain(profile, shown.key)); emitAudio('cosmetic.unlock'); } catch (e) { setError((e as Error).message); }
    setBusy(false); setSure(false);
  };
  return (
    <div className="loot-inside">
      <aside className={`loot-look ${sel ? 'picked' : ''}`} style={tint(shown.rarity)} data-testid="loot-look">
        <button className="loot-shut" aria-label="Close" onClick={() => setSel(null)}>×</button>
        <div className="loot-frame" key={shown.key}><ItemArt itemKey={shown.key} code={code} still={still} big /></div>
        <small>{RARITY[shown.rarity].label} · {lootKind(shown)}</small><h2>{shown.name}</h2>{shown.about && <p>{shown.about}</p>}
        {ok ? <button className="btn primary" disabled={isWorn(profile, shown.key)} onClick={() => { emitAudio('cosmetic.equip'); setProfile(wearItem(profile, shown.key)); }}>{isWorn(profile, shown.key) ? 'Equipped' : 'Equip'}</button>
          : <button className="btn primary" disabled={!rich || busy} onClick={() => void make()} data-testid="loot-make">{sure ? `Yes, use ${cost.toLocaleString('en-US')} shards` : `Make it for ${cost.toLocaleString('en-US')} shards`}</button>}
        {!ok && <p className="loot-dim">{error ?? (rich ? 'Or keep opening chests.' : `You have ${state.book.shards.toLocaleString('en-US')}. Items you find twice turn into shards.`)}</p>}
      </aside>
      <div className="loot-lists">
        <div className="loot-chips" role="group" aria-label="Kind">{KINDS.map(([id, label, f]) => { const l = LOOT.filter((x) => f(x.key)); return <button key={id} className={kind === id ? 'on' : ''} aria-pressed={kind === id} onClick={() => { emitAudio('ui.tab'); setKind(id); setSel(null); setSure(false); }}>{label} <span className="mono">{l.filter((x) => has(x.key)).length}/{l.length}</span></button>; })}</div>
        {BEST.map((r) => { const l = LOOT.filter((x) => x.rarity === r && test(x.key)); return l.length ? (
          <section key={r} style={tint(r)} className="loot-tier"><header><h2>{RARITY[r].label}</h2><span>{l.filter((x) => has(x.key)).length} of {l.length} found</span></header>
            <div className="loot-grid">{l.map((x) => { const mine = has(x.key); return (
              <button key={x.key} className={`loot-tile ${mine ? 'mine' : ''} ${shown.key === x.key ? 'on' : ''}`} aria-pressed={shown.key === x.key} onClick={() => choose(x)} data-testid={`item-${x.key}`}>
                <ItemArt itemKey={x.key} code={code} />{mine && <i><Icon name="check" size={14} /></i>}<b>{x.name}</b><small>{lootKind(x)}</small></button>); })}</div></section>) : null; })}
      </div>
    </div>
  );
}

/* ---------- odds ---------- */

function OddsPage({ state }: { state: LootState }) {
  const now = wheelOdds(state.book.grown), start = wheelOdds(0), heads = RARITY_ORDER.map((r) => <th key={r} style={tint(r)}>{RARITY[r].label}</th>);
  return (
    <div className="loot-odds">
      <section><h2>What each chest gives</h2><p>One item per chest. First the rarity is drawn with these chances, then one item of that rarity, each as likely as the next.</p>
        <div className="loot-scroll"><table><thead><tr><th>Chest</th>{heads}</tr></thead><tbody>{RARITY_ORDER.map((c) => <tr key={c} style={tint(c)}><th><ChestArt tier={c} />{RARITY[c].label}</th>{RARITY_ORDER.map((r) => <td key={r} className={`mono ${CHEST_ODDS[c][r] ? '' : 'nil'}`}>{CHEST_ODDS[c][r] ? pc(CHEST_ODDS[c][r]) : '0%'}</td>)}</tr>)}
          <tr className="sum"><th>Items to find</th>{RARITY_ORDER.map((r) => <td key={r} className="mono">{LOOT.filter((x) => x.rarity === r).length}</td>)}</tr></tbody></table></div></section>
      <section><h2>The rewards wheel</h2><p>The slices on the wheel are drawn from these numbers, so what you see is the real chance.</p>
        <div className="loot-scroll"><table><thead><tr><th>Slice</th>{heads}</tr></thead><tbody>
          <tr><th>Your wheel now</th>{RARITY_ORDER.map((r) => <td key={r} className="mono">{pc(now[r])}</td>)}</tr>
          <tr><th>With no wins</th>{RARITY_ORDER.map((r) => <td key={r} className="mono">{pc(start[r])}</td>)}</tr></tbody></table></div>
        <ul><li>Every win makes the Legendary slice {WHEEL.growth} points larger, taken from Common, up to {WHEEL.max}%. When it hits, it goes back to {WHEEL.base.legendary}%.</li><li>Ranked, Casual, Last Trader Standing and Winner Takes All give a full spin, win or lose.</li><li>Matches against bots, with Autopilot, or under four minutes count for a third of a spin.</li><li>Leaving early or making no trades gives nothing. Personal Trading, Boss Battles and custom lobbies have no wheel.</li></ul></section>
      <section><h2>Shards</h2><p>An item you already have becomes shards. Shards make the item you want.</p>
        <div className="loot-scroll"><table><thead><tr><th />{heads}</tr></thead><tbody><tr><th>From a repeat</th>{RARITY_ORDER.map((r) => <td key={r} className="mono">{SHARDS[r].value}</td>)}</tr><tr><th>To make one</th>{RARITY_ORDER.map((r) => <td key={r} className="mono">{SHARDS[r].cost.toLocaleString('en-US')}</td>)}</tr></tbody></table></div></section>
      <p className="loot-fair">Chests are earned by playing and by coming back. They cannot be bought, sold or traded, and they only change how you look, never how you trade.</p>
    </div>
  );
}
