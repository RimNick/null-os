import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Stage } from '../components/Stage';
import { emitAudio } from '../audio/hooks';
import { colorsUsed, decodeAvatar, DEFAULT_AVATAR, DYES, encodeAvatar, isLive, PARTS, SKINS, type Avatar as Look, type ColorSlot, type PartSlot } from '../../core/avatar/avatar';
import { randomAvatar, RIVALS } from '../../core/avatar/looks';
import { unlockText, type Unlock } from '../../core/avatar/unlocks';
import { rarityOf, RARITY_STEPS } from '../../core/cosmetics/rarity';
import { RARITY } from '../../core/loot/loot';
import { AVATAR_ITEMS, AVATAR_UNLOCKS, itemsIn, onlyOwned } from '../../core/cosmetics/avatar-items';
import { cosmetic } from '../../core/cosmetics/catalog';
import { rankLabel } from '../../core/scoring/ranks';
import { useOnline } from '../net/online';
import { loadLooks, metricsOf, myAvatar, nextGoals, ownedCount, progressOf, saveLooks } from '../state/avatar';
import { owns } from '../state/cosmetics';
import type { Profile } from '../state/profile';
import { effectiveBorder } from './ProfileScreens';

type Tab = 'skin' | PartSlot | 'looks' | 'goals';
const GROUPS: Array<{ name: string; tabs: Array<[Tab, string]> }> = [
  { name: 'Face', tabs: [['skin', 'Skin'], ['face', 'Head'], ['eyes', 'Eyes'], ['brows', 'Brows'], ['mouth', 'Mouth'], ['beard', 'Beard'], ['mark', 'Marks']] },
  { name: 'Wear', tabs: [['hair', 'Hair'], ['hat', 'Hats'], ['glasses', 'Eyewear'], ['mask', 'Masks'], ['outfit', 'Outfit'], ['neck', 'Neck']] },
  { name: 'Scene', tabs: [['bg', 'Background'], ['aura', 'Effect'], ['frame', 'Frame']] },
  { name: 'More', tabs: [['looks', 'Looks'], ['goals', 'Next unlocks']] },
];
const COLOR_NAME: Record<ColorSlot, string> = {
  eyesC: 'Eye colour', hairC: 'Hair colour', hairD: 'Second colour', markC: 'Mark colour', hatC: 'Hat colour', hatD: 'Hat detail', glassesC: 'Frame colour', glassesD: 'Lens colour', maskC: 'Mask colour', maskD: 'Mask detail',
  outfitC: 'Outfit colour', outfitD: 'Outfit detail', neckC: 'Colour', neckD: 'Detail', auraC: 'Effect colour', bgC: 'Background colour', frameC: 'Frame colour',
};
const slotOfKey = (key: string): Tab => key.slice('avatar.'.length, key.indexOf(':')) as Tab;

/** An unsaved look, kept while the player visits another page. It belongs to the avatar it was started from. */
let draft: { from: string; code: string } | null = null;

/** The avatar maker (0.3.34): change every part and colour, try locked items on, and wear what you own. */
export function AvatarMaker({ profile, setProfile, onBack, still }: { profile: Profile; setProfile: (p: Profile) => void; /** Phone only: PC has the Collection tabs. */ onBack?: () => void; /** Reduced motion. */ still?: boolean }) {
  useOnline(); // redraw when the server grants or takes away an item
  const saved = myAvatar(profile);
  const [steps, setSteps] = useState<{ list: Look[]; at: number }>(() => { const list = [decodeAvatar(saved)!], kept = draft?.from === saved && decodeAvatar(draft.code); if (kept) list.push(kept); return { list, at: list.length - 1 }; });
  const look = steps.list[steps.at];
  const code = encodeAvatar(look);
  const [tab, setTab] = useState<Tab>('hair');
  const [show, setShow] = useState<'all' | 'owned' | 'locked' | 'moving'>('all');
  const [pinned, setPinned] = useState<Set<Tab>>(new Set());
  const [slots, setSlots] = useState(loadLooks);
  const [note, setNote] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const has = (key: string) => owns(profile, key);
  const metrics = metricsOf(profile);
  const locked = itemsIn(look).filter((k) => !has(k));
  const count = ownedCount(profile);
  const dirty = code !== saved;
  useEffect(() => { draft = dirty ? { from: saved, code } : null; }, [dirty, saved, code]);

  const put = (next: Look) => {
    if (encodeAvatar(next) === code) return;
    setNote(null);
    setSteps((s) => { const list = [...s.list.slice(Math.max(0, s.at - 48), s.at + 1), next]; return { list, at: list.length - 1 }; });
  };
  const step = (d: number) => setSteps((s) => ({ ...s, at: Math.max(0, Math.min(s.list.length - 1, s.at + d)) }));
  const save = () => {
    if (locked.length || !dirty) return;
    setProfile({ ...profile, avatar: code });
    emitAudio('ui.confirm');
    setNote('Saved. This is how other players see you.');
  };
  const shuffle = () => {
    const keep: Partial<Look> = {};
    for (const t of pinned) {
      if (t === 'skin') keep.skin = look.skin;
      else if (t !== 'looks' && t !== 'goals') { keep[t] = look[t]; for (const c of colorsUsed(t, look[t])) keep[c] = look[c]; }
    }
    put(randomAvatar(Math.random, has, keep));
  };
  const keys = useRef({ step, save });
  keys.current = { step, save };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'INPUT') return;
      const key = e.key.toLowerCase();
      if (key === 'z') { e.preventDefault(); keys.current.step(e.shiftKey ? 1 : -1); }
      else if (key === 'y') { e.preventDefault(); keys.current.step(1); }
      else if (key === 's') { e.preventDefault(); keys.current.save(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);

  // On a phone the tabs scroll sideways: keep the open one in view.
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => { const n = tabs.current, on = n?.querySelector<HTMLElement>('button.on'); if (n && on) n.scrollLeft += on.getBoundingClientRect().left - n.getBoundingClientRect().left - (n.clientWidth - on.offsetWidth) / 2; }, [tab]);

  const work = useRef<HTMLDivElement>(null);
  useEffect(() => { if (work.current) work.current.scrollTop = 0; }, [tab]);

  const setSlot = (i: number, v: string | null) => { const next = slots.map((x, j) => (j === i ? v : x)); setSlots(next); saveLooks(next); };
  const usePasted = () => { const a = decodeAvatar(paste.trim()); if (a) { put(a); setPaste(''); } else setNote('That is not a look code.'); };
  const copy = () => { void navigator.clipboard?.writeText(code).then(() => setNote('Look code copied. A friend can paste it in their Looks tab.'), () => setNote('Could not copy the code.')); };

  const counts = useMemo(() => { const m = new Map<string, [number, number]>(); for (const it of AVATAR_ITEMS) { const t = slotOfKey(it.key); const c = m.get(t) ?? [0, 0]; m.set(t, [c[0] + (has(it.key) ? 1 : 0), c[1] + 1]); } return m; }, [profile, count]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = GROUPS.flatMap((g) => g.tabs).find(([t]) => t === tab)![1];
  const isPart = tab !== 'looks' && tab !== 'goals';
  const colors = isPart && tab !== 'skin' ? colorsUsed(tab, look[tab]) : [];

  const framed = tab === 'bg' || tab === 'aura' || tab === 'frame';
  const miss = locked.length;

  return (
    <div className="page av-page" data-testid="avatar-maker">
      <header className="av-title"><h1>Avatar maker</h1><p>{count} of {AVATAR_ITEMS.length} parts and colours unlocked. Earned by playing, never bought.</p></header>
      <div className="av-layout">
        <aside className="av-stage">
          <Stage code={code} tier={effectiveBorder(profile)} view={framed ? 'portrait' : 'figure'} banner={profile.banner} pattern={profile.pattern} accent={profile.accent} still={still}
            top={<div className="av-row" aria-label="How you look on a leaderboard"><span className="mono">1</span><Avatar code={code} size={28} /><b>{profile.name}</b><span>{rankLabel(profile.rank)}</span></div>}>
            <div className="av-deck">
              {miss > 0 && (
                <div className="av-locked" role="status">
                  <b><Icon name="lock" /> Trying on {miss} locked {miss === 1 ? 'item' : 'items'}</b>
                  {locked.slice(0, 3).map((k) => <span key={k}>{cosmetic(k)?.name}: {unlockText(AVATAR_UNLOCKS.get(k) ?? null)}</span>)}
                  {miss > 3 && <span>and {miss - 3} more</span>}
                </div>
              )}
              {note && miss === 0 && <p className="av-note" role="status">{note}</p>}
              <div className="av-acts">
                <button className="av-tool" onClick={() => step(-1)} disabled={steps.at === 0} title="Undo (Ctrl Z)" aria-label="Undo"><Icon name="undo" size={20} /></button>
                <button className="av-tool" onClick={() => step(1)} disabled={steps.at >= steps.list.length - 1} title="Redo (Ctrl Y)" aria-label="Redo"><Icon name="redo" size={20} /></button>
                <button className="av-tool" onClick={shuffle} title="Shuffle" aria-label="Shuffle" data-testid="av-shuffle"><Icon name="dice" size={20} /></button>
                {miss > 0
                  ? <button className="btn av-save" onClick={() => put(onlyOwned(look, has))} data-testid="av-drop">Take off locked</button>
                  : <button className="btn primary av-save" onClick={save} disabled={!dirty} data-testid="av-save">{dirty ? 'Save avatar' : 'Saved'}</button>}
              </div>
              {(onBack || dirty) && <div className="av-leave">
                {dirty && <button className="link-btn" onClick={() => put(decodeAvatar(saved)!)}>Back to my saved avatar</button>}
                {onBack && <button className="link-btn" onClick={() => { draft = null; onBack(); }} data-testid="av-back">{dirty ? 'Leave without saving' : 'Back to profile'}</button>}
              </div>}
            </div>
          </Stage>
        </aside>

        <nav ref={tabs} className="av-tabs" aria-label="Avatar parts">
          {GROUPS.map((g) => (
            <div key={g.name} className="av-group"><span>{g.name}</span>
              <div>{g.tabs.map(([t, label]) => <button key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => { emitAudio('ui.tab'); setTab(t); }} data-testid={`av-tab-${t}`}>{label}{pinned.has(t) && <i title="Kept when you shuffle" />}{counts.has(t) && <small className="mono">{counts.get(t)![0]}/{counts.get(t)![1]}</small>}</button>)}</div>
            </div>
          ))}
        </nav>

        <section className="av-work">
          <div className="av-head">
            <h2>{title}</h2>
            {isPart && <span className="av-n">{counts.get(tab)?.[0]} of {counts.get(tab)?.[1]}<i> unlocked</i></span>}
            <span className="av-gap" />
            {isPart && <>
              <button className={`av-pin ${pinned.has(tab) ? 'on' : ''}`} aria-pressed={pinned.has(tab)} title="Shuffle leaves this as it is" onClick={() => setPinned((p) => { const n = new Set(p); if (!n.delete(tab)) n.add(tab); return n; })}><Icon name={pinned.has(tab) ? 'check' : 'lock'} size={14} /><span>Keep<i> when shuffling</i></span></button>
              <div className="av-filter" role="group" aria-label="Show">{(['all', 'owned', 'locked', ...(tab === 'skin' ? [] : ['moving' as const])] as const).map((f) => <button key={f} className={show === f ? 'on' : ''} aria-pressed={show === f} onClick={() => setShow(f)}>{f === 'all' ? 'All' : f === 'owned' ? 'Unlocked' : f === 'locked' ? 'Locked' : 'Moving'}</button>)}</div>
            </>}
          </div>

          <div ref={work} className="av-scroll">
          {colors.length > 0 && <div className="av-colors">{colors.map((c) => <Swatches key={c} name={COLOR_NAME[c]} value={look[c]} has={has} onPick={(id) => put({ ...look, [c]: id })} />)}</div>}

          {isPart && <div className="av-grid">
            {[...(tab === 'skin' ? SKINS : PARTS[tab])].filter((o) => show === 'all' || (show === 'moving' ? isLive(tab, o.id) : has(`avatar.${tab}:${o.id}`) === (show === 'owned')))
              .sort((x, y) => Number(has(`avatar.${tab}:${y.id}`)) - Number(has(`avatar.${tab}:${x.id}`)) || RARITY_STEPS.indexOf(rarityOf(`avatar.${tab}:${x.id}`)) - RARITY_STEPS.indexOf(rarityOf(`avatar.${tab}:${y.id}`))).map((o) => {
              const next = { ...look, [tab]: o.id } as Look;
              // Show the part itself: a helmet would hide hair, and a mask would hide a mouth.
              const view: Look = ['hair', 'eyes', 'brows', 'mouth', 'beard', 'mark', 'glasses', 'face', 'skin'].includes(tab) ? { ...next, ...(tab === 'hat' ? {} : { hat: 'none' }), mask: 'none', ...(tab === 'glasses' ? {} : tab === 'eyes' || tab === 'brows' ? { glasses: 'none' } : {}), ...(tab === 'mouth' ? { beard: 'none' } : {}) } : tab === 'mask' ? { ...next, hat: 'none' } : next;
              return <Tile key={o.id} item={`avatar.${tab}:${o.id}`} moves={isLive(tab, o.id)} code={encodeAvatar(view)} name={o.name} unlock={o.u ?? null} owned={has(`avatar.${tab}:${o.id}`)} on={look[tab] === o.id} progress={progressOf(o.u ?? null, metrics)} onPick={() => put(next)} />;
            })}
            {show === 'locked' && counts.get(tab)?.[0] === counts.get(tab)?.[1] && <p className="faint av-empty">Everything here is unlocked.</p>}
          </div>}

          {tab === 'looks' && <div className="av-looks">
            <h3>Saved looks</h3>
            <div className="av-grid">
              {slots.map((s, i) => s ? (
                <div key={i} className="av-slot"><button className="av-tile" onClick={() => put(decodeAvatar(s)!)}><Avatar code={s} size={88} /><span>Look {i + 1}</span></button><button className="link-btn" onClick={() => setSlot(i, null)}>Clear</button></div>
              ) : <button key={i} className="av-tile empty" onClick={() => setSlot(i, code)}><span className="av-plus" aria-hidden>+</span><span>Keep this look</span></button>)}
            </div>
            <h3>The rivals</h3>
            <div className="av-grid">{Object.entries(RIVALS).map(([n, a]) => { const miss = itemsIn(a).filter((k) => !has(k)).length; return <button key={n} className="av-tile" onClick={() => put(a)}><Avatar code={encodeAvatar(a)} size={88} /><span>{n}</span>{miss > 0 && <small className="faint">{miss} locked</small>}</button>; })}</div>
            <h3>Share a look</h3>
            <form className="name-row" onSubmit={(e) => { e.preventDefault(); usePasted(); }}>
              <button type="button" className="btn" onClick={copy}>Copy my look code</button>
              <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a look code" aria-label="Look code" />
              <button className="btn" type="submit" disabled={!paste.trim()}>Try it on</button>
            </form>
            <button className="btn ghost" onClick={() => put(DEFAULT_AVATAR)}>Start over from the first look</button>
          </div>}

          {tab === 'goals' && <Goals look={look} profile={profile} onTry={(key) => { const [, slot, id] = /^avatar\.(\w+):(.+)$/.exec(key)!; put(slot === 'dye' ? { ...look, outfitC: id } : { ...look, [slot]: id }); }} />}
          </div>
        </section>
      </div>
    </div>
  );
}

type Progress = { have: number; need: number } | null;
function Tile({ item, moves, code, name, unlock, owned, on, progress, onPick }: { item: string; /** It has a moving picture: played when you point at it or wear it. */ moves: boolean; code: string; name: string; unlock: Unlock; owned: boolean; on: boolean; progress: Progress; onPick: () => void }) {
  const [near, setNear] = useState(false), r = rarityOf(item);
  return (
    <button className={`av-tile rar ${r} ${on ? 'on' : ''} ${owned ? '' : 'locked'}`} style={{ '--rar': RARITY[r].color } as CSSProperties} aria-pressed={on} onClick={onPick} title={owned ? name : `${name}: ${unlockText(unlock)}`}
      onPointerEnter={() => setNear(true)} onPointerLeave={() => setNear(false)} onFocus={() => setNear(true)} onBlur={() => setNear(false)}>
      <Avatar code={code} size={88} live={moves && (near || on)} />
      {moves && <em className="av-moves" title="Moves"><i /></em>}
      {!owned && <em className="av-lock"><Icon name="lock" size={13} /></em>}{on && owned && <em className="av-lock on"><Icon name="check" size={13} /></em>}
      <span>{name}</span>
      <b className="av-rar">{RARITY[r].label}{moves && <span className="sr-only">, moves</span>}</b>
      {!owned && <small>{unlockText(unlock)}</small>}
      {!owned && progress && progress.need > 1 && <em className="av-bar" aria-label={`${progress.have} of ${progress.need}`}><i style={{ width: `${(progress.have / progress.need) * 100}%` }} /></em>}
    </button>
  );
}

function Swatches({ name, value, has, onPick }: { name: string; value: string; has: (k: string) => boolean; onPick: (id: string) => void }) {
  const cur = DYES.find((d) => d.id === value);
  return (
    <div className="av-dyes">
      <span>{name}<b>{cur?.name}</b></span>
      <div role="group" aria-label={name}>{DYES.map((d) => { const ok = has(`avatar.dye:${d.id}`); return (
        <button key={d.id} className={`${value === d.id ? 'on' : ''} ${ok ? '' : 'locked'}`} aria-pressed={value === d.id} aria-label={ok ? d.name : `${d.name}, locked: ${unlockText(d.u ?? null)}`} title={ok ? d.name : `${d.name}: ${unlockText(d.u ?? null)}`} style={{ background: d.color }} onClick={() => onPick(d.id)}>{!ok && <Icon name="lock" size={11} />}</button>
      ); })}</div>
    </div>
  );
}

/** Locked items grouped by task, closest first. */
function Goals({ look, profile, onTry }: { look: Look; profile: Profile; onTry: (key: string) => void }) {
  const rows = nextGoals(profile);
  if (!rows.length) return <p className="faint av-empty">You have unlocked everything.</p>;
  return (
    <ul className="av-goals">{rows.map((g) => (
      <li key={g.u.join(':')}>
        <div className="av-goal-t"><b>{unlockText(g.u)}</b><span className="mono faint">{g.at ? `${g.at.have.toLocaleString('en-US')} / ${g.at.need.toLocaleString('en-US')}` : 'counted by the server'}</span><em><i style={{ width: `${Math.max(0, g.share) * 100}%` }} /></em></div>
        <div className="av-goal-i">{g.keys.map((k) => { const [, slot, id] = /^avatar\.(\w+):(.+)$/.exec(k)!; const dye = slot === 'dye' ? DYES.find((d) => d.id === id) : null; const a = { ...DEFAULT_AVATAR, skin: look.skin, hair: look.hair, hairC: look.hairC, ...(dye ? {} : { [slot]: id }) } as Look;
          return <button key={k} onClick={() => onTry(k)} title={`Try on ${cosmetic(k)?.name}`}>{dye ? <span className="av-dye" style={{ background: dye.color }} /> : <Avatar code={encodeAvatar(a)} size={48} />}<span style={{ color: RARITY[rarityOf(k)].color }} title={RARITY[rarityOf(k)].label}>{cosmetic(k)?.name}</span></button>; })}</div>
      </li>
    ))}</ul>
  );
}
