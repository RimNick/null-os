import { ActivityFeed, MarketTicker } from '../components/Alive';
import { Avatar, avatarOf } from '../components/Avatar';
import type { Clan, JournalEntry } from '../state/local';
import { challengeMark, type ChallengeView } from '../state/challenges';
import { Icon } from '../components/Icon';
import { Emblem } from '../components/Reward';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import { RANK_TIERS, rankLabel, type Rank, type RankTier } from '../../core/scoring/ranks';
import { isFixedMode, type MatchLengthPreset } from '../../core/config';
import { POT_RULES } from '../../core/match/pot';
import { potRange, StakePicker, stakeProblem } from '../match/Pot';
import { EmptySlot, myBanner, PlayerBanner } from '../components/Banner';
import { Particles } from '../components/Particles';
import { followPointer } from '../home/drift';
import { CityLife } from '../home/CityLife';
import { CityScene, ModeArt, type LobbyMode } from '../components/lobbyArt';
import { CURRENT_SEASON, levelOf, seasonBank, type BannerId, type Profile } from '../state/profile';
import { formatFor, PARTY_PLACES, PLACE_ORDER } from '../state/party';
import { seasonLevel, seasonXp } from '../state/profile';
import { xpIntoLevel, XP_PER_LEVEL } from '../state/progression';
import { ordinal, signedUsd, usd } from '../format';
import { emitAudio } from '../audio/hooks';
import { CustomLobbyModal, type CustomSetup } from './CustomLobby';

export type PartyMember = { id: string; name: string; banner: BannerId; rank: Rank; featured: string[]; ready: boolean };

/** Local demo friends. Online presence is NOT connected in this build; these are simulated. */
export const DEMO_FRIENDS: PartyMember[] = [
  { id: 'f1', name: 'Darth Trader', banner: 'ember', rank: { tier: 'Gold', division: 1, lp: 40 }, featured: ['victory', 'gold_trade', 'top_lobby'], ready: false },
  { id: 'f2', name: 'Kevin', banner: 'meridian', rank: { tier: 'Bronze', division: 3, lp: 12 }, featured: ['first_match'], ready: false },
  { id: 'f3', name: 'Buy Hard', banner: 'verdant', rank: { tier: 'Platinum', division: 0, lp: 77 }, featured: ['capital_keeper', 'protected', 'victory'], ready: false },
  { id: 'f4', name: 'Better Call SOL', banner: 'aurora', rank: { tier: 'Silver', division: 2, lp: 55 }, featured: ['amethyst_trade', 'first_profit'], ready: false },
  { id: 'f5', name: 'Game of Loans', banner: 'obsidian', rank: { tier: 'Diamond', division: 0, lp: 18 }, featured: ['top_lobby', 'gold_trade', 'victory'], ready: false },
  { id: 'f6', name: 'Buylo Ren', banner: 'ember', rank: { tier: 'Iron', division: 2, lp: 63 }, featured: [], ready: false },
];

/** What a mode tile says: its name, what makes it different, and what is at stake. `note` is the full rule. */
export type LobbyModeInfo = { id: LobbyMode; label: string; line: string; stake: string; note: string };

type ChatMsg = { from: string; text: string; system?: boolean };

export function Lobby(props: {
  profile: Profile;
  border: RankTier;
  format: MatchFormat;
  setFormat: (f: MatchFormat) => void;
  party: PartyMember[];
  setParty: (p: PartyMember[]) => void;
  preset: MatchLengthPreset;
  /** Pick the match mode (Standard or Blitz). Dev presets stay in Settings. */
  setPreset?: (p: MatchLengthPreset) => void;
  /** 0.3.6: stocks, forex and gold alongside crypto (practice market). */
  multiAsset?: boolean;
  setMultiAsset?: (v: boolean) => void;
  customRules?: CustomSetup;
  onCustom?: (r: CustomSetup, multiAsset: boolean) => void;
  /** 0.3.19: a real-history pack is ready, so custom lobbies can replay real history. */
  historyReady?: boolean;
  /** true when the next match replays a prepared historical pack. */
  historical?: boolean;
  reducedMotion: boolean;
  /** Calm effects or reduced motion: the home screen keeps still. */
  calm?: boolean;
  onFindMatch: () => void;
  /** A search is running (PC): Find Match cancels it, and what you picked stays as it is until it ends. */
  search?: { note: string; cancel: () => void };
  /** Desktop app only: open Settings → Market data (first-run hint for historical sessions). */
  onOpenMarketData?: () => void;
  /** Open another area (Personal Trading, Workshop, Clans) from the lobby tiles. */
  onNav?: (t: 'season' | 'avatar') => void;
  /** Your card shows your rank badge or your avatar: swap them. */
  onSwapBadge?: () => void;
  clanTag?: string;
  /** Local activity sources for the lobby feed (0.3.5). */
  journal?: JournalEntry[];
  clan?: Clan | null;
  /**
   * Real players from the online layer (multiplayer thread). Their Seasonal Bank shows under their name on
   * party banners and in the "Online" list. Omitted in local play.
   */
  onlinePlayers?: Array<{ name: string; seasonBank: number; rank?: string; level?: number; avatar?: string }>;
  /** 0.3.11: invite a real online player to your party. */
  onInvite?: (name: string) => void;
  /** True when matchmaking goes to the online server (set by the multiplayer layer). */
  online?: boolean;
  /** The match types on offer and the one picked. */
  modes: LobbyModeInfo[];
  queueMode: LobbyMode;
  setQueueMode: (m: LobbyMode) => void;
  /** Winner Takes All: what you put in. */
  stake: number;
  setStake: (s: number) => void;
  /** 0.3.42: the real party on the online server. Takes the places beside you instead of the demo friends. */
  onlineParty?: { leader: string; members: Array<{ id: string; name: string; rank?: string; level?: number; avatar?: string; badge?: boolean; banner?: string; you: boolean }>; pending: string[] } | null;
  /** Start a match against bots only, straight away. */
  onPlayBots?: () => void;
  /** Today's challenges, shown under the party. */
  goals?: ChallengeView[];
  /** Online Local/Online dock, rendered at the top of the side column. */
  dock?: ReactNode;
}) {
  const { profile, format, party, setParty } = props, calm = props.calm ?? props.reducedMotion, live = calm ? 'still' : 'moves';
  const size = FORMATS[format].teamSize;
  const [inviting, setInviting] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const { search } = props, locked = checking || !!search;
  const [chat, setChat] = useState<ChatMsg[]>([{ from: 'NULL', text: 'Party chat stays on this PC. The friends shown are simulated demo players.', system: true }]);
  const [draft, setDraft] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { chatRef.current?.scrollTo({ top: 1e6 }); }, [chat]);

  // Escape closes the invite box instead of opening the game menu.
  useEffect(() => {
    if (!inviting) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setInviting(false); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [inviting]);

  // Trim party when format shrinks.
  useEffect(() => {
    if (party.length > size - 1) {
      setParty(party.slice(0, size - 1));
      setChat((c) => [...c, { from: 'NULL', text: `Party reduced to ${FORMATS[format].label}.`, system: true }]);
    }
  }, [format]); // eslint-disable-line react-hooks/exhaustive-deps

  const invite = (f: PartyMember) => {
    if (party.length >= PARTY_PLACES - 1 || party.some((p) => p.id === f.id)) return;
    const fit = formatFor(format, party.length + 2);
    if (fit !== format) props.setFormat(fit);
    setParty([...party, { ...f, ready: false }]);
    setInviting(false);
    emitAudio('lobby.party.join');
    setChat((c) => [...c, { from: 'NULL', text: `${f.name} joined the party (simulated).${fit !== format ? ` Format is now ${FORMATS[fit].label}.` : ''}`, system: true }]);
  };
  const remove = (id: string) => setParty(party.filter((p) => p.id !== id));

  // Online, a friend joining makes the format grow to fit the party. You can still pick a smaller one to play each other.
  const mates = (props.online && props.onlineParty?.members.filter((m) => !m.you)) || [];
  const leads = !props.onlineParty || !!props.onlineParty.members.find((m) => m.you && m.name === props.onlineParty!.leader);
  const matesBefore = useRef(mates.length);
  useEffect(() => {
    if (leads && mates.length > matesBefore.current) props.setFormat(formatFor(format, mates.length + 1));
    matesBefore.current = mates.length;
  }, [mates.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const bots = props.queueMode === 'bots';
  /** 0.3.40: one shape, so there is no format or length to pick. */
  const winner = props.queueMode === 'winner', bank = seasonBank(profile);
  const standing = isFixedMode(props.queueMode);
  /** Winner Takes All: why you cannot enter right now. */
  const blocked = winner ? stakeProblem(bank, props.stake) : null;
  /** A double click on Find Match must not start a search and cancel it. */
  const pressed = useRef(0);
  const startReadyCheck = () => {
    if (Date.now() - pressed.current < 500) return;
    pressed.current = Date.now();
    if (search) { search.cancel(); return; }
    if (bots) { props.onPlayBots?.(); return; } // nobody to wait for
    emitAudio('lobby.ready');
    if (party.length === 0 || standing || props.online) {
      props.onFindMatch();
      return;
    }
    setChecking(true);
    setParty(party.map((p) => ({ ...p, ready: false })));
    party.forEach((m, i) => {
      timers.current.push(window.setTimeout(() => {
        setParty(party.map((p, j) => ({ ...p, ready: j <= i })));
        if (i === party.length - 1) {
          timers.current.push(window.setTimeout(() => { setChecking(false); props.onFindMatch(); }, 450));
        }
      }, 450 + i * 380 + (m.name.length % 4) * 90));
    });
  };

  const send = () => {
    const t = draft.trim();
    if (!t) return;
    setChat((c) => [...c, { from: profile.name, text: t.slice(0, 240) }]);
    setDraft('');
  };

  const available = DEMO_FRIENDS.filter((f) => !party.some((x) => x.id === f.id));
  const players = props.onlinePlayers ?? [];
  const banks = new Map(players.map((o) => [o.name, o.seasonBank]));
  const inParty = props.online ? mates.length : party.length;
  const pending = (props.online && props.onlineParty?.pending) || [];
  const mode = props.modes.find((m) => m.id === props.queueMode)!;
  const form = profile.history.slice(0, 5).map((h) => ({ win: h.victory, text: `${h.victory ? 'Victory' : 'Defeat'}, ${ordinal(h.placement)}, ${signedUsd(h.profit ?? 0)}` }));
  const partied = winner && !!props.online && mates.length > 0;
  const waiting = props.online && !bots && !leads;
  const next = formatFor(format, inParty + 2);
  const place = (i: number): CSSProperties => ({ order: PLACE_ORDER[i], ['--i' as string]: Math.abs(PLACE_ORDER[i] - 2) });

  /** The four places beside you: real party members online, demo friends locally, hollow where nobody stands. */
  const beside = Array.from({ length: PARTY_PLACES - 1 }, (_, i) => {
    const at = i + 1;
    // Last Trader Standing and Winner Takes All have no teams, so nobody can stand beside you there.
    if (standing) return <div key={`s${i}`} className="play-place" style={place(at)}><EmptySlot uid={`s${i}`} label="Rival" note="Joins at the start" /></div>;
    if (props.online && mates[i]) {
      const m = mates[i];
      return <div key={m.id} className="play-place" style={place(at)}><PlayerBanner uid={m.id} live={live} name={m.name} rank={{ tier: 'Iron', division: null, lp: 0 }} rankText={m.rank ?? 'Online'} border={tierOf(m.rank)} avatar={avatarOf(m)} badge={m.badge} banner={(m.banner ?? 'obsidian') as BannerId} featured={[]} level={m.level} seasonBank={banks.get(m.name)} tag={m.name === props.onlineParty!.leader ? 'Party leader' : undefined} /></div>;
    }
    if (!props.online && party[i]) {
      const m = party[i];
      return <div key={m.id} className="play-place" style={place(at)}><PlayerBanner uid={m.id} live={live} name={m.name} rank={m.rank} border={m.rank.tier} avatar={avatarOf({ name: m.name, isBot: true })} banner={m.banner} featured={m.featured} tag="Simulated" ready={checking ? m.ready : undefined} onRemove={locked ? undefined : () => remove(m.id)} /></div>;
    }
    const invited = pending[i - inParty];
    if (invited) return <div key={`p${invited}`} className="play-place" style={place(at)}><EmptySlot uid={`p${i}`} inTeam label={invited} note="Invited, waiting for an answer" /></div>;
    const inTeam = at < size;
    const note = inTeam ? (props.online ? 'Open to other players, or a bot' : 'A bot plays here for now') : next === format ? undefined : `Switches to ${FORMATS[next].label}`;
    return <div key={`e${i}`} className="play-place" style={place(at)}><EmptySlot uid={`e${i}`} inTeam={inTeam} label="Invite" note={note} onInvite={locked ? undefined : () => setInviting(true)} /></div>;
  });

  // The city shifts a little against the pointer, as if you were standing in front of it.
  const drift = useRef<HTMLDivElement>(null);
  useEffect(() => (calm ? undefined : followPointer(drift.current!)), [calm]);

  const goals = props.goals ?? [];
  const xp = seasonXp(profile);
  /** What the button starts, so nobody queues for the wrong match. */
  const summary = winner ? `${mode.label} · ${usd(props.stake, 0)}` : standing ? mode.label
    : [mode.label, FORMATS[format].label, props.preset === 'blitz' ? 'Blitz, 5 min' : props.preset === 'standard' ? 'Standard, 15 min' : 'Test length'].join(' · ');
  return (
    <div className={`play mode-${props.queueMode}`}>
      <div className="play-scene" aria-hidden><div className="city-drift" ref={drift}><CityScene /><CityLife still={calm} air /></div><Particles disabled={props.reducedMotion || !calm} count={60} color="230,236,232" /></div>
      <main className="play-main">
        <MarketTicker still={props.reducedMotion} />

        <h1 className="sr-only">Play {mode.label}</h1>
        <div className="play-modes" role="radiogroup" aria-label="Match type">
          {props.modes.map((m) => (
            <button key={m.id} role="radio" aria-checked={m.id === props.queueMode} className={`mode-tile mode-${m.id} ${m.id === props.queueMode ? 'on' : ''}`} onClick={() => props.setQueueMode(m.id)} disabled={locked} title={m.note} data-testid={`queue-${m.id}`}>
              <ModeArt mode={m.id} />
              <b>{m.label}</b><span>{m.line}</span><small>{m.stake}</small>
            </button>
          ))}
        </div>

        <section className="play-stage" aria-label="Your party">
          <div className="play-cards" data-testid="banner-row">
            <div className="play-place me" style={place(0)}>
              <PlayerBanner uid="me" live={live} level={levelOf(profile).level} seasonBank={seasonBank(profile)} clanTag={props.clanTag} {...myBanner(profile)} border={props.border} form={form} isLeader={inParty > 0 && !standing && leads} ready={checking || undefined} onSwap={props.onSwapBadge} onCustomise={props.onNav ? () => props.onNav!('avatar') : undefined} />
            </div>
            {beside}
          </div>
        </section>

        <footer className="play-deck">
          <div className="deck-row">
            {winner ? <div className="deck-set"><h2>Your stake <span>from your Seasonal Bank</span></h2>
              <StakePicker className="deck-seg" stake={props.stake} setStake={props.setStake} bank={bank} disabled={locked} />
              {(partied || blocked) && <p className="deck-why" data-testid="stake-problem">{partied ? 'Everyone plays for themselves here. Leave your party to enter.' : blocked}</p>}</div>
              : standing ? <div className="deck-set"><h2>How it works</h2><p>Eight traders start together. After two minutes, last place is knocked out every minute until one is left.</p></div> : <div className="deck-set">
              <h2>Format <span>{FORMATS[format].description}</span></h2>
              <div className="deck-seg" role="radiogroup" aria-label="Party format">
                {(Object.keys(FORMATS) as MatchFormat[]).map((f) => (
                  <button key={f} role="radio" aria-checked={format === f} className={`format ${format === f ? 'on' : ''}`} onClick={() => props.setFormat(f)} disabled={locked} title={FORMATS[f].description}>{FORMATS[f].label}</button>
                ))}
              </div>
            </div>}

            <div className="deck-go">
              <button className={`btn primary find-match ${search ? 'searching' : ''}`} onClick={startReadyCheck} disabled={checking || (!search && (waiting || !!blocked || partied))} data-testid="find-match">
                <b>{checking ? 'Ready check…' : search ? 'Cancel search' : waiting ? 'Leader starts' : bots ? 'Play now' : 'Find Match'}</b><span>{search ? search.note : summary}</span>
              </button>
              <div className="deck-info">
                {props.historical
                  ? <span className="tag hist" title="Genuine historical prices and volumes (Binance Public Data). Execution conditions are estimated.">Historical market</span>
                  : <span className="tag sim" title="Prices and news are generated by a simulator">Synthetic practice</span>}
                <span>{bots ? (inParty > 0 && props.online ? 'You play without your party' : 'Every opponent is a bot') : props.online ? 'Online, bots fill empty seats' : 'Local simulated opponents'}</span>
                {props.onCustom && !props.online && <button className="link-btn" onClick={() => setCustomOpen(true)} disabled={checking} data-testid="open-custom" title="Unranked match with your own rules">Custom lobby</button>}
                {!bots && !props.historical && props.onOpenMarketData && <button className="link-btn" onClick={props.onOpenMarketData} data-testid="hint-market-data">Play real markets</button>}
              </div>
            </div>

            {winner ? <div className="deck-set end"><h2>First place takes everyone's money</h2><p>You trade with your {usd(props.stake, 0)}. The pot starts at {potRange(props.stake)}. Lose and your stake is gone. Make {POT_RULES.minTrades} trades to win.</p></div>
              : standing ? <div className="deck-set end"><h2>Bounties</h2><p>Hold first place to collect $250 to $2,000, or win a challenge. Holding no trades puts you next in line.</p></div> : props.setPreset && <div className="deck-set end">
              <h2>Match length <span>{props.preset === 'blitz' ? '4 market hours at 48×' : props.preset === 'standard' ? '2 market hours at 8×' : 'Test length, set in Settings'}</span>
                {props.setMultiAsset && !props.historical && <button className={`deck-switch ${props.multiAsset ? 'on' : ''}`} role="switch" aria-checked={!!props.multiAsset} onClick={() => props.setMultiAsset!(!props.multiAsset)} disabled={locked} data-testid="multi-asset" title="Practice market only: adds simulated stocks, forex and metals to the coin list"><i aria-hidden />Stocks, FX, gold</button>}</h2>
              <div className="deck-seg" role="radiogroup" aria-label="Match length" data-testid="mode-select">
                {(['standard', 'blitz'] as MatchLengthPreset[]).map((k) => (
                  <button key={k} role="radio" aria-checked={props.preset === k} className={props.preset === k ? 'on' : ''} onClick={() => props.setPreset!(k)} disabled={locked} data-testid={`mode-${k}`}>{k === 'blitz' ? 'Blitz' : 'Standard'}<span>{k === 'blitz' ? '5 min' : '15 min'}</span></button>
                ))}
              </div>
            </div>}
          </div>

          <div className="deck-goals" data-testid="season-strip">
            <button className="goal season" onClick={() => props.onNav?.('season')}>
              <span className="goal-lv" aria-hidden>{seasonLevel(profile)}</span>
              <span className="goal-text"><b>{CURRENT_SEASON.name}</b>
                <span className="goal-bar"><i style={{ width: `${(xpIntoLevel(xp) / XP_PER_LEVEL) * 100}%` }} /></span>
                <small>Level {seasonLevel(profile)} · {xpIntoLevel(xp)} / {XP_PER_LEVEL} XP</small></span>
            </button>
            {goals.map((g) => {
              const have = Math.max(0, Math.min(g.have, g.need)), [text, note] = g.text.split(/ \((.+)\)$/);
              return (
                <button key={g.id} className={`goal ${g.done ? 'done' : ''} ${g.claimed ? 'claimed' : ''}`} onClick={() => props.onNav?.('season')} title={`Today's challenge: ${g.text}`}>
                  <span className="goal-ic">{g.done ? <Icon name="check" /> : <Emblem id={challengeMark(g)} small />}</span>
                  <span className="goal-text"><b>{text}</b>
                    {/* A bar only says something when there are steps to count. */}
                    {g.need > 1 && !g.done && <span className="goal-bar"><i style={{ width: `${(have / g.need) * 100}%` }} /></span>}
                    {g.need > 1 && !g.done ? <small>{Math.floor(have)} of {g.need}</small> : note && <small>{note[0]!.toUpperCase() + note.slice(1)}</small>}</span>
                  <em>{g.claimed ? 'Claimed' : g.done ? `Claim ${g.xp} XP` : `+${g.xp} XP`}</em>
                </button>
              );
            })}
          </div>
        </footer>
      </main>

      <aside className="play-side">
        {props.dock}
        <section className="side-sec side-people">
          <header><h2>{props.online ? 'Players' : 'Friends'}</h2>{props.online ? <span>{players.length} online</span> : <span className="tag sim">Demo</span>}</header>
          {props.online ? (
            <div className="side-list" data-testid="online-players">
              {players.length === 0
                ? <p className="side-note">Nobody else is on this server right now. Queue anyway: bots fill empty seats, and anyone who joins in the next few seconds plays with you.</p>
                : players.map((o) => { const here = mates.some((m) => m.name === o.name); return <div key={o.name} className="friend"><Avatar code={avatarOf(o)} size={36} /><div><b>{o.name}{o.level !== undefined && <i className="lv-tag">Lv {o.level}</i>}</b><span>{here ? 'In your party' : <>{o.rank ?? 'Online'} · <i className={`mono ${o.seasonBank > 0 ? 'up' : o.seasonBank < 0 ? 'down' : ''}`}>{signedUsd(o.seasonBank)}</i></>}</span></div>{props.onInvite && !here && <button className="btn small" onClick={() => props.onInvite!(o.name)} data-testid="player-invite">Invite</button>}</div>; })}
            </div>
          ) : (
            <div className="side-list">
              {DEMO_FRIENDS.map((f) => {
                const here = party.some((x) => x.id === f.id);
                return (
                  <div key={f.id} className="friend">
                    <Avatar code={avatarOf({ name: f.name, isBot: true })} size={36} />
                    <div><b>{f.name}</b><span>{here ? 'In your party' : 'Simulated player'}</span></div>
                    <button className="btn small" disabled={here || standing || party.length >= PARTY_PLACES - 1 || locked} onClick={() => invite(f)}>{here ? 'Joined' : 'Invite'}</button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
        <section className="side-sec side-activity">
          <header><h2>Activity</h2><span>This device</span></header>
          <ActivityFeed profile={profile} journal={props.journal ?? []} clan={props.clan ?? null} limit={6} />
        </section>
        <section className="side-sec side-chat">
          <header><h2>Party chat</h2></header>
          <div className="chat-log" ref={chatRef}>
            {props.online && <div className="sys">Party chat is not connected between players yet. What you type here stays on this PC.</div>}
            {chat.filter((m, i) => !(props.online && i === 0 && m.system)).map((m, i) => <div key={i} className={m.system ? 'sys' : ''}>{!m.system && <b>{m.from}</b>} {m.text}</div>)}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message your party" maxLength={240} aria-label="Party message" />
          </form>
        </section>
      </aside>

      {customOpen && props.onCustom && <CustomLobbyModal format={format} initial={props.customRules} historyReady={!!props.historyReady} multiAsset={!!props.multiAsset} onClose={() => setCustomOpen(false)} onStart={(r, m) => { setCustomOpen(false); props.onCustom!(r, m); }} />}
      {inviting && (
        <div className="modal-back" onClick={() => setInviting(false)}>
          <div className="modal panel invite-box" role="dialog" aria-label="Invite to party" onClick={(e) => e.stopPropagation()}>
            <h2>Invite to your party</h2>
            <p className="dim">{next !== format ? `${FORMATS[format].label} has no room for another player, so this switches you to ${FORMATS[next].label}.` : `You are playing ${FORMATS[format].label}.`}{props.online ? '' : ' These friends are simulated on this PC.'}</p>
            <div className="invite-list">
              {props.online ? <>
                {players.filter((o) => !mates.some((m) => m.name === o.name)).map((o) => <button key={o.name} className="invite-row" onClick={() => { props.onInvite?.(o.name); setInviting(false); }}><Avatar code={avatarOf(o)} size={44} /><b>{o.name}</b><span>{o.rank ?? 'Online'}</span></button>)}
                {players.length === mates.length && <p className="dim">Nobody else is online to invite right now.</p>}
              </> : <>
                {available.map((f) => <button key={f.id} className="invite-row" onClick={() => invite(f)}><Avatar code={avatarOf({ name: f.name, isBot: true })} size={44} /><b>{f.name}</b><span>{rankLabel(f.rank)}</span></button>)}
              </>}
            </div>
            <button className="btn ghost" onClick={() => setInviting(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** The rank metal for a rank that arrived as text, such as "Gold II". */
const tierOf = (label?: string): RankTier => (RANK_TIERS.find((t) => label?.startsWith(t)) ?? 'Iron');
