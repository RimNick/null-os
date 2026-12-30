import { useState, type ReactNode } from 'react';
import { emitAudio } from '../audio/hooks';
import { Avatar, avatarOf } from '../components/Avatar';
import { AchievementIcon, BannerArt, RankMark } from '../components/art';
import { myBanner, nameFit, PlayerBanner } from '../components/Banner';
import { Icon } from '../components/Icon';
import { Pennant, Stage } from '../components/Stage';
import { SubNav } from '../components/SubNav';
import { FinishPicker, Still } from '../finish/FinishPicker';
import { online, useOnline } from '../net/online';
import { COSMETICS, cosmetic } from '../../core/cosmetics/catalog';
import { LOOT_BANNERS, LOOT_HOW, LOOT_TITLES } from '../../core/cosmetics/loot-items';
import { SEASON_BANNERS, SEASON_TITLES } from '../../core/season/items';
import { RARITY } from '../../core/loot/loot';
import { finishDef, type FinishKind } from '../../core/cosmetics/finish-items';
import { decodeAvatar, DEFAULT_AVATAR, encodeAvatar, type Avatar as Look } from '../../core/avatar/avatar';
import { unlockText } from '../../core/avatar/unlocks';
import { rankLabel, RANK_TIERS } from '../../core/scoring/ranks';
import { myAvatar, nextGoals } from '../state/avatar';
import { myFinish, owns } from '../state/cosmetics';
import { ACHIEVEMENTS, BANNERS, seasonBank, type Profile } from '../state/profile';
import { ACCENTS, PATTERNS, SEASON_TRACK, TITLES, titleName } from '../state/progression';
import { AvatarMaker } from './AvatarMaker';
import { LootBannerArt } from '../loot/LootBannerArt';
import { effectiveBorder } from './ProfileScreens';

export type CollectionTab = 'loadout' | 'avatar' | 'banner' | 'border' | 'titles' | 'finish' | 'featured' | 'name';
const TABS: ReadonlyArray<{ id: CollectionTab; label: string }> = [
  { id: 'loadout', label: 'Loadout' }, { id: 'avatar', label: 'Avatar' }, { id: 'banner', label: 'Banner' }, { id: 'border', label: 'Border' }, { id: 'titles', label: 'Titles' },
  { id: 'finish', label: 'Win and loss' }, { id: 'featured', label: 'Featured' }, { id: 'name', label: 'Name and motto' },
];
type SetProfile = (p: Profile) => void;
/** An item tried on without owning it. */
type Trial = { wear: Partial<Profile>; name: string; how: string; /** It comes out of chests. */ chest?: boolean };

/** Collection (0.3.41): one loadout page, and a page for each thing you can change. Your avatar or card is always in view. */
export function CollectionScreen({ profile, setProfile, still = false, initial = 'loadout', onLoot }: { /** Go to the Loot tab. */ onLoot?: () => void; profile: Profile; setProfile: SetProfile; /** Reduced motion. */ still?: boolean; initial?: CollectionTab }) {
  useOnline(); // redraw when the server grants or takes away an item
  const [tab, setTab] = useState<CollectionTab>(initial);
  const [finish, setFinish] = useState<FinishKind>('win');
  const [mineOnly, setMineOnly] = useState(false);
  const [trial, setTrial] = useState<Trial | null>(null);
  const [name, setName] = useState(profile.name);
  const go = (t: CollectionTab) => { setTrial(null); setTab(t); };
  const wear = (change: Partial<Profile>) => { setTrial(null); emitAudio('cosmetic.equip'); setProfile({ ...profile, ...change }); };
  const pick = (p: { key: string; on: boolean; wear: Partial<Profile>; name: string; how: string }) => {
    if (!p.key || owns(profile, p.key)) { if (!p.on || trial) wear(p.wear); } else { emitAudio('ui.navigate'); setTrial({ wear: p.wear, name: p.name, how: p.how, chest: p.how === LOOT_HOW }); }
  };
  const shared = { profile, mineOnly, trial, pick };
  const filters = tab === 'banner' || tab === 'border' || tab === 'titles';
  return (
    <>
      <SubNav label="Collection" active={tab} onPick={go} tabs={TABS}>
        {filters && <div className="co-filter" role="group" aria-label="Show">{[false, true].map((m) => <button key={String(m)} className={mineOnly === m ? 'picked' : ''} aria-pressed={mineOnly === m} onClick={() => setMineOnly(m)}>{m ? 'Unlocked' : 'All'}</button>)}</div>}
      </SubNav>
      {tab === 'loadout' && <Loadout profile={profile} setBadge={(badge) => wear({ badge })} still={still} go={go} goFinish={(k) => { setFinish(k); go('finish'); }} />}
      {tab === 'avatar' && <AvatarMaker profile={profile} setProfile={setProfile} still={still} />}
      {tab === 'finish' && <div className="page me-page co-finish"><FinishPicker key={finish} initial={finish} profile={profile} setProfile={setProfile} still={still} /></div>}
      {(filters || tab === 'featured' || tab === 'name') && (
        <div className="page me-page co-page">
          <CardStage profile={{ ...profile, ...trial?.wear, ...(tab === 'name' && name.trim() ? { name: name.trim() } : {}) }} trial={trial} still={still} onStop={() => setTrial(null)} onLoot={onLoot} />
          <div className="co-main" key={tab}>
            {tab === 'banner' && <Banners {...shared} />}
            {tab === 'border' && <Borders {...shared} />}
            {tab === 'titles' && <Titles {...shared} />}
            {tab === 'featured' && <Featured profile={profile} setProfile={setProfile} />}
            {tab === 'name' && <NameAndMotto profile={profile} setProfile={setProfile} name={name} setName={setName} />}
          </div>
        </div>
      )}
    </>
  );
}

/** Your player card, large, exactly as other players see it. */
function CardStage({ profile, trial, still, onStop, onLoot }: { profile: Profile; trial: Trial | null; still: boolean; onStop: () => void; onLoot?: () => void }) {
  const accent = ACCENTS.find((a) => a.id === profile.accent && a.id !== 'default')?.color, tier = effectiveBorder(profile);
  return (
    <aside className="co-side">
      <Stage view="card" code="" tier={tier} banner={profile.banner} pattern={profile.pattern} accent={profile.accent} still={still}>
        <PlayerBanner uid="preview" seasonBank={seasonBank(profile)} {...myBanner(profile)} pattern={profile.pattern} accent={accent} title={titleName(profile.title)} border={tier} />
        <div className={`co-status ${trial ? 'trying' : ''}`} role="status">
          {trial ? <><b><Icon name="lock" /> {trial.name}</b><span>{trial.how}</span>{trial.chest && onLoot && <button className="btn primary" onClick={onLoot}>See the chests</button>}<button className="btn" onClick={onStop}>Back to what you wear</button></> : <span>This is how other players see you.</span>}
        </div>
      </Stage>
    </aside>
  );
}

/* ---------- Loadout ---------- */

function Loadout({ profile, setBadge, still, go, goFinish }: { profile: Profile; setBadge: (on: boolean) => void; still: boolean; go: (t: CollectionTab) => void; goFinish: (k: FinishKind) => void }) {
  const code = myAvatar(profile), tier = effectiveBorder(profile), fin = myFinish(profile);
  const count = (...kinds: string[]) => { const l = COSMETICS.filter((c) => kinds.some((k) => c.kind === k || (k === 'avatar' && c.kind.startsWith('avatar.')))); return { have: l.filter((c) => owns(profile, c.key)).length, all: l.length }; };
  const total = count('avatar', 'banner', 'pattern', 'accent', 'border', 'title', 'win', 'loss');
  const title = titleName(profile.title);
  const banner = cosmetic(`banner:${profile.banner}`)?.name ?? 'Banner';
  const goals = nextGoals(profile).filter((g) => g.at).slice(0, 4);
  const feats = profile.featured.map((id) => ACHIEVEMENTS.find((a) => a.id === id)).filter((a) => !!a);
  return (
    <div className="page me-page lo" data-testid="loadout">
      <div className="lo-col">
        <Slot label="Avatar" name="Your look" n={count('avatar')} onClick={() => go('avatar')} testid="open-avatar"><Avatar code={code} size={80} /></Slot>
        <Slot label="Banner" name={banner} n={count('banner', 'pattern', 'accent')} onClick={() => go('banner')}><Pennant banner={profile.banner} pattern={profile.pattern} accent={profile.accent} tier="Iron" uid="lo-banner" /></Slot>
        <Slot label="Border" name={profile.border === 'auto' ? `${tier}, follows your rank` : tier} n={count('border')} onClick={() => go('border')}><Pennant banner="obsidian" pattern="plain" tier={tier} uid="lo-border" /></Slot>
        <Slot label="Title" name={title || 'No title'} n={count('title')} onClick={() => go('titles')}><span className="lo-ic"><Icon name="crown" size={40} /></span></Slot>
      </div>

      <Stage code={code} tier={tier} banner={profile.banner} pattern={profile.pattern} accent={profile.accent} still={still} mark={profile.badge && <RankMark className="stage-you" tier={profile.rank.tier} division={profile.rank.division} size={360} live={!still} />}
        top={<div className="lo-total"><span>Collected</span><b className="mono">{total.have}<i> / {total.all}</i></b></div>}>
        <div className="stage-plate">
          <h1 style={nameFit(profile.name)}>{profile.name}</h1>
          {title && <em>{title}</em>}
          <span style={{ color: 'var(--metal)' }}>{rankLabel(profile.rank)}</span>
          {profile.motto && <p>{profile.motto}</p>}
          <div className="lo-face" role="radiogroup" aria-label="On your card in the lobby">
            {[false, true].map((on) => <button key={String(on)} role="radio" aria-checked={!!profile.badge === on} className={!!profile.badge === on ? 'picked' : ''} onClick={() => setBadge(on)} data-testid={on ? 'face-badge' : 'face-avatar'}>{on ? 'Rank badge' : 'Avatar'}</button>)}
          </div>
          <button className="btn primary" onClick={() => go('avatar')}>Edit avatar</button>
        </div>
      </Stage>

      <div className="lo-col">
        <Slot label="When you win" name={finishDef('win', fin.win)?.name ?? ''} n={count('win')} onClick={() => goFinish('win')} wide><Still kind="win" id={fin.win} code={code} /></Slot>
        <Slot label="When you lose" name={finishDef('loss', fin.loss)?.name ?? ''} n={count('loss')} onClick={() => goFinish('loss')} wide><Still kind="loss" id={fin.loss} code={code} /></Slot>
        <Slot label="Featured achievements" name={feats.length ? feats.map((a) => a.name).join(', ') : 'None chosen yet'} note={`${feats.length} of 3 chosen`} onClick={() => go('featured')}><span className="lo-ic gold"><AchievementIcon icon={feats[0]?.icon ?? 'trophy'} size={40} /></span></Slot>
        <Slot label="Name and motto" name={profile.name} note={profile.motto || 'Add a motto'} onClick={() => go('name')}><span className="lo-ic"><Icon name="edit" size={36} /></span></Slot>
      </div>

      {goals.length > 0 && <section className="lo-next">
        <h2>Closest unlocks</h2>
        <ul>{goals.map((g) => (
          <li key={g.u.join(':')}>
            <GoalPic itemKey={g.keys[0]} base={code} />
            <div><b>{cosmetic(g.keys[0])?.name}{g.keys.length > 1 && <i> and {g.keys.length - 1} more</i>}</b><span>{unlockText(g.u)}</span>
              <div className="lo-bar"><em><i style={{ width: `${g.share * 100}%` }} /></em><small className="mono">{g.at!.have.toLocaleString('en-US')} / {g.at!.need.toLocaleString('en-US')}</small></div></div>
          </li>))}</ul>
      </section>}
    </div>
  );
}

function GoalPic({ itemKey, base }: { itemKey: string; base: string }) {
  const [, slot, id] = /^avatar\.(\w+):(.+)$/.exec(itemKey) ?? [];
  const me = decodeAvatar(base) ?? DEFAULT_AVATAR;
  const look = { ...DEFAULT_AVATAR, skin: me.skin, hair: me.hair, hairC: me.hairC, ...(slot && slot !== 'dye' ? { [slot]: id } : { outfitC: id ?? DEFAULT_AVATAR.outfitC }) } as Look;
  return <Avatar code={slot ? encodeAvatar(look) : base} size={56} />;
}

function Slot({ label, name, n, note, wide, onClick, testid, children }: { label: string; name: string; n?: { have: number; all: number }; note?: string; wide?: boolean; onClick: () => void; testid?: string; children: ReactNode }) {
  return (
    <button className="lo-slot" onClick={() => { emitAudio('ui.tab'); onClick(); }} data-testid={testid}>
      <span className={`lo-pic ${wide ? 'wide' : ''}`}>{children}</span>
      <span className="lo-txt"><small>{label}</small><b>{name}</b>
        {n ? <span className="lo-bar"><em><i style={{ width: `${(n.have / n.all) * 100}%` }} /></em><small className="mono">{n.have} / {n.all}</small></span> : <span className="lo-note">{note}</span>}
      </span>
    </button>
  );
}

/* ---------- Pickers ---------- */

type PickerProps = { profile: Profile; mineOnly: boolean; trial: Trial | null; pick: (p: { key: string; on: boolean; wear: Partial<Profile>; name: string; how: string }) => void };
const trackLevel = (kind: string, id: string) => { const r = SEASON_TRACK.find((x) => x.kind === kind && x.id === id); return r ? `Season Track level ${r.level}` : 'Season Track reward'; };
const achievement = (id: string | null) => `Earn ${ACHIEVEMENTS.find((a) => a.id === id)?.name ?? 'an achievement'}`;

/** Unlocked items first, so what you can use is never hidden among locked ones. */
function useShelf({ profile, mineOnly }: PickerProps) {
  const has = (key: string) => owns(profile, key);
  return {
    has,
    order: <T extends { id: string }>(kind: string, list: readonly T[]) => [...list].sort((a, b) => Number(has(`${kind}:${b.id}`)) - Number(has(`${kind}:${a.id}`))).filter((x) => !mineOnly || has(`${kind}:${x.id}`)),
    count: (kind: string, list: readonly { id: string }[]) => `${list.filter((x) => has(`${kind}:${x.id}`)).length} of ${list.length} unlocked`,
  };
}

function Banners(p: PickerProps) {
  const { profile, trial, pick } = p, { has, order, count } = useShelf(p);
  const shown = { ...profile, ...trial?.wear }, art = ACCENTS.find((a) => a.id === shown.accent && a.id !== 'default')?.color;
  return <>
    <Shelf title="Banner" note={count('banner', BANNERS)}>{order('banner', BANNERS).map((b) => { const how = achievement(b.unlock); return (
      <ItemTile key={b.id} name={b.name} on={profile.banner === b.id} trying={trial?.wear.banner === b.id} owned={has(`banner:${b.id}`)} how={how} onPick={() => pick({ key: `banner:${b.id}`, on: profile.banner === b.id, wear: { banner: b.id }, name: b.name, how })}><BannerArt id={b.id} uid={`pick-${b.id}`} /></ItemTile>); })}</Shelf>
    <Shelf title="From chests" note={count('banner', LOOT_BANNERS)}>{order('banner', LOOT_BANNERS).map((b) => (
      <ItemTile key={b.id} name={b.name} edge={RARITY[b.rarity].color} tag={b.animated ? 'Animated' : undefined} on={profile.banner === b.id} trying={trial?.wear.banner === b.id} owned={has(`banner:${b.id}`)} how={LOOT_HOW} onPick={() => pick({ key: `banner:${b.id}`, on: profile.banner === b.id, wear: { banner: b.id }, name: b.name, how: LOOT_HOW })}><LootBannerArt id={b.id} still /></ItemTile>))}</Shelf>
    <Shelf title="Seasonal Bank" note={count('banner', SEASON_BANNERS)}>{order('banner', SEASON_BANNERS).map((b) => (
      <ItemTile key={b.id} name={b.name} edge="var(--gold)" tag={b.animated ? 'Animated' : undefined} on={profile.banner === b.id} trying={trial?.wear.banner === b.id} owned={has(`banner:${b.id}`)} how={b.how} onPick={() => pick({ key: `banner:${b.id}`, on: profile.banner === b.id, wear: { banner: b.id }, name: b.name, how: b.how })}><LootBannerArt id={b.id} still /></ItemTile>))}</Shelf>
    <Shelf title="Accent colour" note={count('accent', ACCENTS)} kind="dots">{order('accent', ACCENTS).map((b) => { const how = trackLevel('accent', b.id), ok = has(`accent:${b.id}`), on = (profile.accent ?? 'default') === b.id; return (
      <button key={b.id} className={`co-dot ${on ? 'on' : ''} ${ok ? '' : 'locked'} ${trial?.wear.accent === b.id ? 'trying' : ''}`} aria-pressed={on} title={ok ? b.name : `${b.name}: ${how}`} onClick={() => pick({ key: `accent:${b.id}`, on, wear: { accent: b.id }, name: `${b.name} accent`, how })}>
        <i style={{ background: b.id === 'default' ? 'linear-gradient(135deg, #2a4433, #0c130f)' : b.color }}>{!ok && <Icon name="lock" size={15} />}</i><span>{b.name}</span></button>); })}</Shelf>
    <Shelf title="Pattern" note={count('pattern', PATTERNS)}>{order('pattern', PATTERNS).map((b) => { const how = trackLevel('pattern', b.id), on = (profile.pattern ?? 'default') === b.id; return (
      <ItemTile key={b.id} name={b.name} on={on} trying={trial?.wear.pattern === b.id} owned={has(`pattern:${b.id}`)} how={how} onPick={() => pick({ key: `pattern:${b.id}`, on, wear: { pattern: b.id }, name: `${b.name} pattern`, how })}><BannerArt id={shown.banner} uid={`pp-${b.id}`} pattern={b.id} accent={art ?? '#baff86'} /></ItemTile>); })}</Shelf>
  </>;
}

function Borders(p: PickerProps) {
  const { profile, trial, pick } = p, { has, order, count } = useShelf(p);
  const tiers = RANK_TIERS.map((id) => ({ id })), cloth = { banner: profile.banner, pattern: profile.pattern, accent: profile.accent };
  return (
    <Shelf title="Rank border" note={count('border', tiers)}>
      <ItemTile name="Follow my rank" on={profile.border === 'auto'} owned how="" sub={`${profile.rank.tier} now`} onPick={() => pick({ key: '', on: profile.border === 'auto', wear: { border: 'auto' }, name: 'Follow my rank', how: '' })}><Pennant {...cloth} tier={profile.rank.tier} uid="b-auto" /></ItemTile>
      {order('border', tiers).map(({ id }) => <ItemTile key={id} name={id} on={profile.border === id} trying={trial?.wear.border === id} owned={has(`border:${id}`)} how={`Reach ${id}`} onPick={() => pick({ key: `border:${id}`, on: profile.border === id, wear: { border: id }, name: `${id} border`, how: `Reach ${id} rank` })}><Pennant {...cloth} tier={id} uid={`b-${id}`} /></ItemTile>)}
    </Shelf>
  );
}

const ALL_TITLES = [...TITLES, ...LOOT_TITLES.map((t) => ({ id: t.id, name: t.name, how: LOOT_HOW })), ...SEASON_TITLES];
function Titles(p: PickerProps) {
  const { profile, trial, pick } = p, { has, order, count } = useShelf(p);
  return (
    <Shelf title="Titles" note={count('title', ALL_TITLES)} kind="rows">{order('title', ALL_TITLES).map((t) => { const ok = has(`title:${t.id}`), on = (profile.title ?? 'trader') === t.id; return (
      <button key={t.id} className={`co-row ${on ? 'on' : ''} ${ok ? '' : 'locked'} ${trial?.wear.title === t.id ? 'trying' : ''}`} aria-pressed={on} onClick={() => pick({ key: `title:${t.id}`, on, wear: { title: t.id }, name: t.name, how: t.how })}>
        <b>{t.name}</b><span>{t.how}</span><Mark on={on} owned={ok} /></button>); })}</Shelf>
  );
}

function Featured({ profile, setProfile }: { profile: Profile; setProfile: SetProfile }) {
  const got = ACHIEVEMENTS.filter((a) => profile.achievements[a.id]), rest = ACHIEVEMENTS.filter((a) => !profile.achievements[a.id]), full = profile.featured.length >= 3;
  const toggle = (id: string) => { emitAudio('cosmetic.equip'); setProfile({ ...profile, featured: profile.featured.includes(id) ? profile.featured.filter((x) => x !== id) : [...profile.featured, id] }); };
  return <>
    <Shelf title="On your card" note={`${profile.featured.length} of 3 chosen`} kind="medals">{[0, 1, 2].map((i) => { const a = ACHIEVEMENTS.find((x) => x.id === profile.featured[i]); return a
      ? <button key={i} className="co-medal" onClick={() => toggle(a.id)} title={`Take off ${a.name}`}><i><AchievementIcon icon={a.icon} size={44} /></i><b>{a.name}</b><span>Take off</span></button>
      : <div key={i} className="co-medal empty"><i /><b>Empty</b><span>{got.length ? 'Choose one below' : 'Earn one in a match'}</span></div>; })}</Shelf>
    <Shelf title="Achievements" note={`${got.length} of ${ACHIEVEMENTS.length} earned`} kind="rows">{[...got, ...rest].map((a) => { const ok = !!profile.achievements[a.id], on = profile.featured.includes(a.id); return (
      <button key={a.id} className={`co-row ach ${on ? 'on' : ''} ${ok ? '' : 'locked'}`} aria-pressed={on} disabled={!ok || (full && !on)} onClick={() => toggle(a.id)}>
        <i><AchievementIcon icon={a.icon} size={26} /></i><b>{a.name}</b><span>{a.description}</span><Mark on={on} owned={ok} /></button>); })}</Shelf>
  </>;
}

function NameAndMotto({ profile, setProfile, name, setName }: { profile: Profile; setProfile: SetProfile; name: string; setName: (n: string) => void }) {
  // When signed in online, the player name is the account's callsign: one name everywhere (0.3.16).
  const net = useOnline(), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [motto, setMotto] = useState(profile.motto ?? '');
  const saveName = async () => {
    setMsg(null);
    const n = name.trim().slice(0, 24);
    if (!n) return;
    try {
      const saved = net.account ? await online.renameAccount(n) : n;
      setProfile({ ...profile, name: saved }); setName(saved); setMsg({ ok: true, text: net.account ? 'Saved. This is your name online too.' : 'Saved.' });
    } catch (x) { setMsg({ ok: false, text: (x as Error).message }); }
  };
  return (
    <Shelf title="Name and motto" note="" kind="forms">
      <form onSubmit={(e) => { e.preventDefault(); void saveName(); }}>
        <label className="clan-field"><span>Player name</span><input value={name} onChange={(e) => setName(e.target.value)} maxLength={net.account ? 16 : 24} aria-label="Player name" /></label>
        <button className="btn primary" type="submit" disabled={!name.trim() || name.trim() === profile.name}>Save name</button>
        <p className={msg && !msg.ok ? 'down' : ''} role="status">{msg?.text ?? (net.account ? 'You are signed in, so this is your callsign everywhere: 3 to 16 letters, numbers or _.' : 'Shown on your card, leaderboards and in matches.')}</p>
      </form>
      <form onSubmit={(e) => { e.preventDefault(); setProfile({ ...profile, motto: motto.trim().slice(0, 40) }); }}>
        <label className="clan-field"><span>Motto</span><input value={motto} onChange={(e) => setMotto(e.target.value)} maxLength={40} placeholder="Buy the dip, respect the stop" aria-label="Motto" /></label>
        <button className="btn primary" type="submit" disabled={motto.trim() === (profile.motto ?? '')}>Save motto</button>
        <p>Shown on your profile and profile card. {motto.length} of 40 characters.</p>
      </form>
      <div className="co-seen">
        <h3>In a match</h3>
        <div className="co-board">{([[1, 'Kevin', avatarOf({ name: 'Kevin', isBot: true })], [2, name.trim() || profile.name, myAvatar(profile)], [3, 'Quiet Ledger', avatarOf({ name: 'Quiet Ledger', isBot: true })]] as const).map(([n, who, code]) => (
          <div key={n} className={n === 2 ? 'me' : ''}><span className="mono">{n}</span><Avatar code={code} size={40} /><b>{who}</b><span>{n === 2 ? 'You' : 'Simulated'}</span></div>))}</div>
        <h3>On your profile</h3>
        <div className="co-id"><Avatar code={myAvatar(profile)} size={96} /><div><b>{name.trim() || profile.name}</b><span>{titleName(profile.title)}</span><p>{motto.trim() || 'Your motto goes here.'}</p></div></div>
      </div>
    </Shelf>
  );
}

function Shelf({ title, note, kind = 'tiles', children }: { title: string; note: string; kind?: 'tiles' | 'dots' | 'rows' | 'medals' | 'forms'; children: ReactNode }) {
  const none = Array.isArray(children) && children.flat().length === 0;
  return <section className="co-shelf"><header><h2>{title}</h2><span>{note}</span></header><div className={`co-${kind}`}>{none ? <p className="co-none">Nothing unlocked here yet.</p> : children}</div></section>;
}

const Mark = ({ on, owned }: { on: boolean; owned: boolean }) => (on ? <em className="co-mark on"><Icon name="check" size={14} /></em> : owned ? null : <em className="co-mark"><Icon name="lock" size={14} /></em>);

/** A tall tile with the item's art. `edge` colours the rim (rarity) and `tag` is a short label over the art. */
export function ItemTile({ name, on, owned, trying, how, sub, edge, tag, onPick, children }: { name: string; on: boolean; owned: boolean; trying?: boolean; how: string; sub?: string; edge?: string; tag?: string; onPick: () => void; children: ReactNode }) {
  return (
    <button className={`co-tile ${on ? 'on' : ''} ${owned ? '' : 'locked'} ${trying ? 'trying' : ''}`} style={edge ? { ['--rim' as string]: edge } : undefined} aria-pressed={on} onClick={onPick} title={owned ? name : `${name}: ${how}`}>
      <span className="co-art">{children}</span>{tag && <small className="co-tag">{tag}</small>}<Mark on={on} owned={owned} />
      <b>{name}</b><span className="co-how">{owned ? sub ?? (on ? 'Equipped' : 'Unlocked') : how}</span>
    </button>
  );
}
