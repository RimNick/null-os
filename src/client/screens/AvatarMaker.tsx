import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { PageHead } from '../components/Spark';
import { emitAudio } from '../audio/hooks';
import { colorsUsed, decodeAvatar, DEFAULT_AVATAR, DYES, encodeAvatar, PARTS, SKINS, type Avatar as Look, type ColorSlot, type PartSlot } from '../../core/avatar/avatar';
import { randomAvatar, RIVALS } from '../../core/avatar/looks';
import { unlockText, type Unlock } from '../../core/avatar/unlocks';
import { AVATAR_ITEMS, AVATAR_UNLOCKS, itemsIn, onlyOwned } from '../../core/cosmetics/avatar-items';
import { cosmetic } from '../../core/cosmetics/catalog';
import { rankLabel } from '../../core/scoring/ranks';
import { useOnline } from '../net/online';
import { loadLooks, metricsOf, myAvatar, ownedCount, progressOf, saveLooks } from '../state/avatar';
import { owns } from '../state/cosmetics';
import type { Profile } from '../state/profile';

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

/** The avatar maker (0.3.34): change every part and colour, try locked items on, and wear what you own. */
export function AvatarMaker({ profile, setProfile, onBack }: { profile: Profile; setProfile: (p: Profile) => void; onBack: () => void }) {
  useOnline(); // redraw when the server grants or takes away an item
  const saved = myAvatar(profile);
  const [steps, setSteps] = useState<{ list: Look[]; at: number }>(() => ({ list: [decodeAvatar(saved)!], at: 0 }));
  const look = steps.list[steps.at];
  const code = encodeAvatar(look);
  const [tab, setTab] = useState<Tab>('hair');
  const [show, setShow] = useState<'all' | 'owned' | 'locked'>('all');
  const [pinned, setPinned] = useState<Set<Tab>>(new Set());
  const [slots, setSlots] = useState(loadLooks);
  const [note, setNote] = useState<string | null>(null);
  const [paste, setPaste] = useState('');
  const has = (key: string) => owns(profile, key);
  const metrics = metricsOf(profile);
  const locked = itemsIn(look).filter((k) => !has(k));
  const count = ownedCount(profile);
  const dirty = code !== saved;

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

  const setSlot = (i: number, v: string | null) => { const next = slots.map((x, j) => (j === i ? v : x)); setSlots(next); saveLooks(next); };
  const usePasted = () => { const a = decodeAvatar(paste.trim()); if (a) { put(a); setPaste(''); } else setNote('That is not a look code.'); };
  const copy = () => { void navigator.clipboard?.writeText(code).then(() => setNote('Look code copied. A friend can paste it in their Looks tab.'), () => setNote('Could not copy the code.')); };

  const counts = useMemo(() => { const m = new Map<string, [number, number]>(); for (const it of AVATAR_ITEMS) { const t = slotOfKey(it.key); const c = m.get(t) ?? [0, 0]; m.set(t, [c[0] + (has(it.key) ? 1 : 0), c[1] + 1]); } return m; }, [profile, count]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = GROUPS.flatMap((g) => g.tabs).find(([t]) => t === tab)![1];
  const isPart = tab !== 'looks' && tab !== 'goals';
  const colors = isPart && tab !== 'skin' ? colorsUsed(tab, look[tab]) : [];

  return (
    <div className="page av-page" data-testid="avatar-maker">
      <PageHead eyebrow="Your look" title="Avatar maker" sub={`${count} of ${AVATAR_ITEMS.length} parts and colours unlocked. Try anything on; locked ones are earned by playing, never bought.`} />
      <div className="av-layout">
        <aside className="av-stage panel">
          <div className="av-preview"><Avatar code={code} size={320} label="Your avatar" /></div>
          <div className="av-tools">
            <button className="btn" onClick={shuffle} data-testid="av-shuffle">Shuffle</button>
            <button className="btn" onClick={() => step(-1)} disabled={steps.at === 0} title="Undo (Ctrl Z)">Undo</button>
            <button className="btn" onClick={() => step(1)} disabled={steps.at >= steps.list.length - 1} title="Redo (Ctrl Y)">Redo</button>
          </div>
          <div className="av-row" aria-label="How you look on a leaderboard">
            <span className="mono faint">1</span><Avatar code={code} size={28} /><b>{profile.name}</b><span className="faint">{rankLabel(profile.rank)}</span>
          </div>
          {locked.length > 0 ? (
            <div className="av-locked" role="status">
              <b>Trying on {locked.length} locked {locked.length === 1 ? 'item' : 'items'}</b>
              {locked.slice(0, 4).map((k) => <span key={k}>{cosmetic(k)?.name}: <i>{unlockText(AVATAR_UNLOCKS.get(k) ?? null)}</i></span>)}
              {locked.length > 4 && <span>and {locked.length - 4} more</span>}
              <button className="btn" onClick={() => put(onlyOwned(look, has))} data-testid="av-drop">Take off locked items</button>
            </div>
          ) : (
            <button className="btn primary av-save" onClick={save} disabled={!dirty} data-testid="av-save">{dirty ? 'Save avatar' : 'Saved'}</button>
          )}
          <button className="btn ghost" onClick={onBack} data-testid="av-back">{dirty ? 'Leave without saving' : 'Back to profile'}</button>
          {note && <p className="av-note" role="status">{note}</p>}
        </aside>

        <section className="av-work panel">
          <nav ref={tabs} className="av-tabs" aria-label="Avatar parts">
            {GROUPS.map((g) => (
              <div key={g.name} className="av-group"><span className="caps faint">{g.name}</span>
                <div>{g.tabs.map(([t, label]) => <button key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => setTab(t)} data-testid={`av-tab-${t}`}>{label}{pinned.has(t) && <i title="Kept when you shuffle" />}</button>)}</div>
              </div>
            ))}
          </nav>

          <div className="av-head">
            <h3>{title}</h3>
            {isPart && <span className="faint">{counts.get(tab)?.[0]} of {counts.get(tab)?.[1]}</span>}
            <span className="av-gap" />
            {isPart && <>
              <label className="av-pin"><input type="checkbox" checked={pinned.has(tab)} onChange={() => setPinned((p) => { const n = new Set(p); if (!n.delete(tab)) n.add(tab); return n; })} /> Keep when shuffling</label>
              <div className="av-filter" role="group" aria-label="Show">{(['all', 'owned', 'locked'] as const).map((f) => <button key={f} className={show === f ? 'on' : ''} aria-pressed={show === f} onClick={() => setShow(f)}>{f === 'all' ? 'All' : f === 'owned' ? 'Unlocked' : 'Locked'}</button>)}</div>
            </>}
          </div>

          {colors.length > 0 && <div className="av-colors">{colors.map((c) => <Swatches key={c} name={COLOR_NAME[c]} value={look[c]} has={has} onPick={(id) => put({ ...look, [c]: id })} />)}</div>}

          {isPart && <div className="av-grid">
            {(tab === 'skin' ? SKINS : PARTS[tab]).filter((o) => show === 'all' || has(`avatar.${tab}:${o.id}`) === (show === 'owned')).map((o) => {
              const next = { ...look, [tab]: o.id } as Look;
              // Show the part itself: a helmet would hide hair, and a mask would hide a mouth.
              const view: Look = ['hair', 'eyes', 'brows', 'mouth', 'beard', 'mark', 'glasses', 'face', 'skin'].includes(tab) ? { ...next, ...(tab === 'hat' ? {} : { hat: 'none' }), mask: 'none', ...(tab === 'glasses' ? {} : tab === 'eyes' || tab === 'brows' ? { glasses: 'none' } : {}), ...(tab === 'mouth' ? { beard: 'none' } : {}) } : tab === 'mask' ? { ...next, hat: 'none' } : next;
              return <Tile key={o.id} code={encodeAvatar(view)} name={o.name} unlock={o.u ?? null} owned={has(`avatar.${tab}:${o.id}`)} on={look[tab] === o.id} progress={progressOf(o.u ?? null, metrics)} onPick={() => put(next)} />;
            })}
            {show === 'locked' && counts.get(tab)?.[0] === counts.get(tab)?.[1] && <p className="faint av-empty">Everything here is unlocked.</p>}
          </div>}

          {tab === 'looks' && <div className="av-looks">
            <div className="caps faint">Saved looks</div>
            <div className="av-grid">
              {slots.map((s, i) => s ? (
                <div key={i} className="av-slot"><button className="av-tile" onClick={() => put(decodeAvatar(s)!)}><Avatar code={s} size={88} /><span>Look {i + 1}</span></button><button className="link-btn" onClick={() => setSlot(i, null)}>Clear</button></div>
              ) : <button key={i} className="av-tile empty" onClick={() => setSlot(i, code)}><span className="av-plus" aria-hidden>+</span><span>Keep this look</span></button>)}
            </div>
            <div className="caps faint">The rivals</div>
            <div className="av-grid">{Object.entries(RIVALS).map(([n, a]) => { const miss = itemsIn(a).filter((k) => !has(k)).length; return <button key={n} className="av-tile" onClick={() => put(a)}><Avatar code={encodeAvatar(a)} size={88} /><span>{n}</span>{miss > 0 && <small className="faint">{miss} locked</small>}</button>; })}</div>
            <div className="caps faint">Share a look</div>
            <form className="name-row" onSubmit={(e) => { e.preventDefault(); usePasted(); }}>
              <button type="button" className="btn" onClick={copy}>Copy my look code</button>
              <input value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste a look code" aria-label="Look code" />
              <button className="btn" type="submit" disabled={!paste.trim()}>Try it on</button>
            </form>
            <button className="btn ghost" onClick={() => put(DEFAULT_AVATAR)}>Start over from the first look</button>
          </div>}

          {tab === 'goals' && <Goals look={look} has={has} metrics={metrics} onTry={(key) => { const [, slot, id] = /^avatar\.(\w+):(.+)$/.exec(key)!; put(slot === 'dye' ? { ...look, outfitC: id } : { ...look, [slot]: id }); }} />}
        </section>
      </div>
    </div>
  );
}

type Progress = { have: number; need: number } | null;
function Tile({ code, name, unlock, owned, on, progress, onPick }: { code: string; name: string; unlock: Unlock; owned: boolean; on: boolean; progress: Progress; onPick: () => void }) {
  return (
    <button className={`av-tile ${on ? 'on' : ''} ${owned ? '' : 'locked'}`} aria-pressed={on} onClick={onPick} title={owned ? name : `${name}: ${unlockText(unlock)}`}>
      <Avatar code={code} size={88} />
      <span>{!owned && <Icon name="lock" size={12} />}{name}</span>
      {!owned && <small>{unlockText(unlock)}</small>}
      {!owned && progress && progress.need > 1 && <em aria-label={`${progress.have} of ${progress.need}`}><i style={{ width: `${(progress.have / progress.need) * 100}%` }} /></em>}
    </button>
  );
}

function Swatches({ name, value, has, onPick }: { name: string; value: string; has: (k: string) => boolean; onPick: (id: string) => void }) {
  const cur = DYES.find((d) => d.id === value);
  return (
    <div className="av-dyes">
      <span className="caps faint">{name} <b>{cur?.name}</b></span>
      <div role="group" aria-label={name}>{DYES.map((d) => { const ok = has(`avatar.dye:${d.id}`); return (
        <button key={d.id} className={`${value === d.id ? 'on' : ''} ${ok ? '' : 'locked'}`} aria-pressed={value === d.id} aria-label={ok ? d.name : `${d.name}, locked: ${unlockText(d.u ?? null)}`} title={ok ? d.name : `${d.name}: ${unlockText(d.u ?? null)}`} style={{ background: d.color }} onClick={() => onPick(d.id)}>{!ok && <Icon name="lock" size={11} />}</button>
      ); })}</div>
    </div>
  );
}

/** Locked items grouped by task, closest first. */
function Goals({ look, has, metrics, onTry }: { look: Look; has: (k: string) => boolean; metrics: ReturnType<typeof metricsOf>; onTry: (key: string) => void }) {
  const groups = new Map<string, { u: NonNullable<Unlock>; keys: string[] }>();
  for (const it of AVATAR_ITEMS) { const u = AVATAR_UNLOCKS.get(it.key); if (!u || has(it.key)) continue; const id = u.join(':'); const g = groups.get(id) ?? { u, keys: [] }; g.keys.push(it.key); groups.set(id, g); }
  const rows = [...groups.values()].map((g) => { const p = progressOf(g.u, metrics); return { ...g, p, share: p ? p.have / p.need : -1 }; }).sort((a, b) => b.share - a.share || a.u[1] - b.u[1]);
  if (!rows.length) return <p className="faint av-empty">You have unlocked everything.</p>;
  return (
    <ul className="av-goals">{rows.map((g) => (
      <li key={g.u.join(':')}>
        <div className="av-goal-t"><b>{unlockText(g.u)}</b><span className="mono faint">{g.p ? `${g.p.have.toLocaleString('en-US')} / ${g.p.need.toLocaleString('en-US')}` : 'counted by the server'}</span><em><i style={{ width: `${Math.max(0, g.share) * 100}%` }} /></em></div>
        <div className="av-goal-i">{g.keys.map((k) => { const [, slot, id] = /^avatar\.(\w+):(.+)$/.exec(k)!; const dye = slot === 'dye' ? DYES.find((d) => d.id === id) : null; const a = { ...DEFAULT_AVATAR, skin: look.skin, hair: look.hair, hairC: look.hairC, ...(dye ? {} : { [slot]: id }) } as Look;
          return <button key={k} onClick={() => onTry(k)} title={`Try on ${cosmetic(k)?.name}`}>{dye ? <span className="av-dye" style={{ background: dye.color }} /> : <Avatar code={encodeAvatar(a)} size={48} />}<span>{cosmetic(k)?.name}</span></button>; })}</div>
      </li>
    ))}</ul>
  );
}
