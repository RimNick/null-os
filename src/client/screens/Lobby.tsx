import { ActivityFeed, AmbientLine, MarketTicker } from '../components/Alive';
import { Avatar, avatarOf } from '../components/Avatar';
import type { Clan, JournalEntry } from '../state/local';
import type { ChallengeView } from '../state/challenges';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import type { Rank, RankTier } from '../../core/scoring/ranks';
import { MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../../core/config';
import { EmptySlot, myBanner, PlayerBanner } from '../components/Banner';
import { Particles } from '../components/Particles';
import { NullMark } from '../components/Logo';
import { CURRENT_SEASON, seasonBank, type BannerId, type EmblemId, type Profile } from '../state/profile';
import { rankLabel } from '../../core/scoring/ranks';
import { ordinal, signedUsd } from '../format';
import { emitAudio } from '../audio/hooks';
import { CustomLobbyModal, type CustomSetup } from './CustomLobby';

export type PartyMember = { id: string; name: string; emblem: EmblemId; banner: BannerId; rank: Rank; featured: string[]; ready: boolean };

/** Local demo friends. Online presence is NOT connected in this build; these are simulated. */
export const DEMO_FRIENDS: PartyMember[] = [
  { id: 'f1', name: 'Darth Trader', emblem: 'apex', banner: 'ember', rank: { tier: 'Gold', division: 1, lp: 40 }, featured: ['victory', 'gold_trade', 'top_lobby'], ready: false },
  { id: 'f2', name: 'Kevin', emblem: 'ledger', banner: 'meridian', rank: { tier: 'Bronze', division: 3, lp: 12 }, featured: ['first_match'], ready: false },
  { id: 'f3', name: 'Buy Hard', emblem: 'candle-crown', banner: 'verdant', rank: { tier: 'Platinum', division: 0, lp: 77 }, featured: ['capital_keeper', 'protected', 'victory'], ready: false },
  { id: 'f4', name: 'Better Call SOL', emblem: 'orbit', banner: 'aurora', rank: { tier: 'Silver', division: 2, lp: 55 }, featured: ['amethyst_trade', 'first_profit'], ready: false },
  { id: 'f5', name: 'Game of Loans', emblem: 'monolith', banner: 'obsidian', rank: { tier: 'Diamond', division: 0, lp: 18 }, featured: ['top_lobby', 'gold_trade', 'victory'], ready: false },
  { id: 'f6', name: 'Buylo Ren', emblem: 'twin-slash', banner: 'ember', rank: { tier: 'Iron', division: 2, lp: 63 }, featured: [], ready: false },
];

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
  onFindMatch: () => void;
  /** Desktop app only: open Settings → Market data (first-run hint for historical sessions). */
  onOpenMarketData?: () => void;
  /** Open another area (Personal Trading, Workshop, Clans) from the lobby tiles. */
  onNav?: (t: 'personal' | 'workshop' | 'season' | 'clans' | 'profile' | 'bosses') => void;
  clanTag?: string;
  /** Local activity sources for the lobby feed (0.3.5). */
  journal?: JournalEntry[];
  clan?: Clan | null;
  /**
   * Real players from the online layer (multiplayer thread). Their Seasonal Bank shows under their name on
   * party banners and in the "Online" list. Omitted in local play.
   */
  onlinePlayers?: Array<{ name: string; seasonBank: number; rank?: string; avatar?: string }>;
  /** 0.3.11: invite a real online player to your party. */
  onInvite?: (name: string) => void;
  /** True when matchmaking goes to the online server (set by the multiplayer layer). */
  online?: boolean;
  /** Ranked/Casual queue switch (built by App), shown above the title. */
  queueSwitch?: ReactNode;
  /** Which queue is picked; the title follows it. */
  queueMode?: 'ranked' | 'casual' | 'standing' | 'bots';
  /** Start a match against bots only, straight away. */
  onPlayBots?: () => void;
  /** Today's challenges, shown beside the party (0.3.35). */
  goals?: ChallengeView[];
  /** Online Local/Online dock, rendered at the top of the side column. */
  dock?: ReactNode;
}) {
  const { profile, format, party, setParty } = props;
  const size = FORMATS[format].teamSize;
  const [selfReady, setSelfReady] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [chat, setChat] = useState<ChatMsg[]>([{ from: 'NULL', text: 'Party chat stays on this PC. The friends shown are simulated demo players.', system: true }]);
  const [draft, setDraft] = useState('');
  const chatRef = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => { chatRef.current?.scrollTo({ top: 1e6 }); }, [chat]);

  // Trim party when format shrinks.
  useEffect(() => {
    if (party.length > size - 1) {
      setParty(party.slice(0, size - 1));
      setChat((c) => [...c, { from: 'NULL', text: `Party reduced to ${FORMATS[format].label}.`, system: true }]);
    }
  }, [format]); // eslint-disable-line react-hooks/exhaustive-deps

  const invite = (f: PartyMember) => {
    if (party.length >= size - 1 || party.some((p) => p.id === f.id)) return;
    setParty([...party, { ...f, ready: false }]);
    setInviting(false);
    emitAudio('lobby.party.join');
    setChat((c) => [...c, { from: 'NULL', text: `${f.name} joined the party (simulated).`, system: true }]);
  };
  const remove = (id: string) => setParty(party.filter((p) => p.id !== id));

  const bots = props.queueMode === 'bots';
  /** 0.3.40: one shape, so there is no format or length to pick. */
  const standing = props.queueMode === 'standing';
  const startReadyCheck = () => {
    if (bots) { props.onPlayBots?.(); return; } // nobody to wait for
    setSelfReady(true);
    emitAudio('lobby.ready');
    if (party.length === 0) {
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

  const slots = Array.from({ length: size - 1 }, (_, i) => party[i]);
  const p = MATCH_LENGTH_PRESETS[props.preset];
  const available = DEMO_FRIENDS.filter((f) => !party.some((x) => x.id === f.id));
  const online = new Map((props.onlinePlayers ?? []).map((o) => [o.name, o.seasonBank]));
  const recent = profile.history.slice(0, 5);
  const bank = seasonBank(profile);

  return (
    <div className="lobby">
      <div className="lobby-art" aria-hidden>
        <SeasonArt />
        <Particles disabled={props.reducedMotion} count={46} />
        <AmbientLine disabled={props.reducedMotion} />
      </div>
      <main className="lobby-main">
        <MarketTicker still={props.reducedMotion} />

        <header className="lobby-top">
          <div className="lobby-title">
            {props.queueSwitch && <div className="lobby-queue-switch">{props.queueSwitch}</div>}
            <span className="caps season-kicker">{CURRENT_SEASON.name}</span>
            <h1>{props.queueMode === 'casual' ? 'Casual' : standing ? 'Last Trader Standing' : bots ? 'Against bots' : 'Ranked Arena'}</h1>
            <p className="dim">{props.historical ? 'Real markets' : 'Practice market'}. Trade together. Compete globally.</p>
          </div>
        </header>

        <section className={`lobby-stage wings-${size}`}>
          <aside className="lobby-wing" data-testid="season-strip">
            <div title="Seasonal Bank: your net earnings this season beyond the $10,000 each match starts with. It goes up with profits, down with losses, and resets each season."><span>Season bank</span><b className={`mono big ${bank > 0 ? 'up' : bank < 0 ? 'down' : ''}`}>{signedUsd(bank)}</b></div>
            <div><span>Rank</span><b>{rankLabel(profile.rank)}</b>{profile.rank.division !== null && <><span className="ss-bar"><i style={{ width: `${Math.min(100, profile.rank.lp)}%` }} /></span><span>{profile.rank.lp} of 100 LP</span></>}</div>
            <div><span>{recent.length === 1 ? 'Last match' : `Last ${recent.length || 5} matches`}</span><span className="ss-form">{recent.length ? recent.map((h, i) => <i key={i} className={h.victory ? 'w' : 'l'} title={`${h.victory ? 'Victory' : 'Defeat'}, ${ordinal(h.placement)}, ${signedUsd(h.profit ?? 0)}`}>{h.victory ? 'W' : 'L'}</i>) : <span>None yet</span>}</span></div>
          </aside>
          <div className="lobby-party">
          <div className={`banner-row size-${size}`} data-testid="banner-row">
            <PlayerBanner uid="me" seasonBank={seasonBank(profile)} clanTag={props.clanTag} {...myBanner(profile)} border={props.border} isLeader={size > 1} ready={size > 1 ? selfReady || checking : undefined} />
            {slots.map((m, i) =>
              m ? (
                <PlayerBanner key={m.id} uid={m.id} seasonBank={online.get(m.name)} name={m.name} rank={m.rank} border={m.rank.tier} emblem={m.emblem} banner={m.banner} featured={m.featured} tag="Simulated" ready={m.ready} onRemove={checking ? undefined : () => remove(m.id)} />
              ) : (
                <EmptySlot key={`e${i}`} onInvite={() => setInviting(true)} />
              ),
            )}
          </div>
          {size > 1 && party.length < size - 1 && <div className="faint small-note">Empty slots are filled by simulated teammates.</div>}
          </div>
          <aside className="lobby-wing right">
            {(props.goals ?? []).length > 0 && <><span>Today's challenges</span>
              {props.goals!.map((g) => <button key={g.id} className={g.done ? 'done' : ''} onClick={() => props.onNav?.('season')}><b>{g.text}</b><span className="ss-bar"><i style={{ width: `${Math.max(0, Math.min(1, g.have / g.need)) * 100}%` }} /></span><span>{g.claimed ? 'Claimed' : g.done ? `Ready to claim, +${g.xp} XP` : `+${g.xp} XP`}</span></button>)}</>}
          </aside>
        </section>

        <footer className="lobby-deck">
          <div className="deck-setup">
            {standing ? <div className="deck-group"><span className="caps faint deck-label">How it works</span><p className="deck-how">Eight traders start together. After two minutes, last place is knocked out every minute until one is left.</p></div> : <div className="deck-group">
              <span className="caps faint deck-label">Format <span className="deck-sub">{FORMATS[format].description}</span></span>
              <div className="format-select" role="radiogroup" aria-label="Party format">
                {(Object.keys(FORMATS) as MatchFormat[]).map((f) => (
                  <button key={f} role="radio" aria-checked={format === f} className={`format ${format === f ? 'on' : ''}`} onClick={() => props.setFormat(f)} disabled={checking} title={FORMATS[f].description}>
                    <span className="format-name">{FORMATS[f].label}</span>
                  </button>
                ))}
              </div>
            </div>}
          </div>

          <div className="deck-play lobby-actions">
            <button className="btn primary find-match" onClick={startReadyCheck} disabled={checking} data-testid="find-match">
              {checking ? 'Ready check…' : bots ? 'Play now' : 'Find Match'}
            </button>
            <div className="queue-info">
              {props.historical
                ? <span className="tag hist" title="Genuine historical prices and volumes (Binance Public Data). Execution conditions are estimated.">Historical market</span>
                : <span className="tag sim" title="Prices and news are generated by a simulator">Synthetic practice</span>}
              <span className="dim">$10,000 virtual capital · {bots ? 'Every opponent is a bot, starts at once' : props.online ? 'Online, bots fill empty seats' : 'Local simulated opponents'}</span>
            </div>
            <div className="deck-play-links">
              {props.onCustom && !props.online && <button className="link-btn plain" onClick={() => setCustomOpen(true)} disabled={checking} data-testid="open-custom" title="Unranked match with your own rules">Custom lobby</button>}
              {!bots && !props.historical && props.onOpenMarketData && (
                <button className="link-btn" onClick={props.onOpenMarketData} data-testid="hint-market-data">Play real historical markets →</button>
              )}
            </div>
          </div>

          <div className="deck-setup end">
            {standing ? <div className="deck-group"><span className="caps faint deck-label">Bounty on the leader</span><p className="deck-how">Take first place and hold it to collect the bounty, $100 to $500. Holding no trades puts you next in line.</p></div> : props.setPreset && <div className="deck-group">
              <span className="caps faint deck-label">Mode <span className="deck-sub">{props.preset === 'blitz' ? '5:00 · 4 market hours at 48×' : props.preset === 'standard' ? '15:00 · 2 market hours at 8×' : p.label}</span></span>
              <div className="mode-select" role="radiogroup" aria-label="Match mode" data-testid="mode-select">
                {(['standard', 'blitz'] as MatchLengthPreset[]).map((k) => (
                  <button key={k} role="radio" aria-checked={props.preset === k} className={`mode-chip ${props.preset === k ? 'on' : ''} ${k}`} onClick={() => props.setPreset!(k)} disabled={checking} data-testid={`mode-${k}`} title={k === 'blitz' ? '5:00 · 4 market hours at 48× · fast and wild' : '15:00 · 2 market hours at 8×'}>
                    <b>{k === 'blitz' ? 'Blitz' : 'Standard'}</b>
                  </button>
                ))}
                {props.setMultiAsset && !props.historical && <button className={`mode-chip markets ${props.multiAsset ? 'on' : ''}`} role="switch" aria-checked={!!props.multiAsset} onClick={() => props.setMultiAsset!(!props.multiAsset)} disabled={checking} data-testid="multi-asset" title="Practice market only: adds simulated stocks, forex and metals to the coin list">
                  <b>{props.multiAsset ? '+ Stocks, FX, gold' : 'Crypto only'}</b>
                </button>}
              </div>
            </div>}
          </div>
        </footer>
      </main>

      <aside className="lobby-side">
        {props.dock}
        <section className="panel friends">
          <div className="panel-h"><h3>{props.online ? 'Players' : 'Friends'}</h3>{props.online ? <span className="faint">{(props.onlinePlayers?.length ?? 0)} online</span> : <span className="tag sim">Demo</span>}</div>
          {props.online && (
            <div className="online-list" data-testid="online-players">
              {(props.onlinePlayers ?? []).length === 0
                ? <div className="faint friends-empty">Nobody else is on this server right now. Queue anyway: simulated opponents fill empty seats, and anyone who joins in the next few seconds plays with you.</div>
                : (props.onlinePlayers ?? []).map((o) => <div key={o.name} className="friend"><span className="friend-dot" aria-hidden="true" /><Avatar code={avatarOf(o)} size={28} /><div className="friend-meta"><div>{o.name}</div><div className="faint">{o.rank ?? 'Online'}</div></div><b className={`mono ${o.seasonBank > 0 ? 'up' : o.seasonBank < 0 ? 'down' : ''}`}>{signedUsd(o.seasonBank)}</b>{props.onInvite && <button className="btn small ghost" onClick={() => props.onInvite!(o.name)} data-testid="player-invite">Invite</button>}</div>)}
              <div className="caps faint friends-sub">Practice partners (simulated)</div>
            </div>
          )}
          <div className="friends-list">
            {DEMO_FRIENDS.slice(0, props.online ? 3 : DEMO_FRIENDS.length).map((f) => {
              const inParty = party.some((x) => x.id === f.id);
              return (
                <div key={f.id} className="friend">
                  <Avatar code={avatarOf({ name: f.name, isBot: true })} size={28} />
                  <div className="friend-meta">
                    <div>{f.name}</div>
                    <div className="faint">{inParty ? 'In your party' : 'Available (simulated)'}</div>
                  </div>
                  <button className="btn small" disabled={inParty || party.length >= size - 1 || checking} onClick={() => invite(f)}>Invite</button>
                </div>
              );
            })}
          </div>
          <div className="faint friends-note">{props.online ? 'Everyone on this server is listed above. Invite anyone here to a party to queue together, or add friends in Settings > Online.' : 'Switch to Online (top of this column) to see real players on a NULL server, add friends and watch live matches.'}</div>
        </section>
        <section className="panel activity-panel">
          <div className="panel-h"><h3>Activity</h3><span className="faint">This device</span></div>
          <ActivityFeed profile={profile} journal={props.journal ?? []} clan={props.clan ?? null} limit={6} />
        </section>
        <section className="panel chat">
          <div className="panel-h"><h3>Party chat</h3></div>
          <div className="chat-log" ref={chatRef}>
            {chat.map((m, i) => (
              <div key={i} className={`chat-msg ${m.system ? 'sys' : ''}`}><b>{m.from}</b> {m.text}</div>
            ))}
          </div>
          <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(); }}>
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Message party" maxLength={240} aria-label="Party message" />
          </form>
        </section>
      </aside>

      {customOpen && props.onCustom && <CustomLobbyModal format={format} initial={props.customRules} historyReady={!!props.historyReady} multiAsset={!!props.multiAsset} onClose={() => setCustomOpen(false)} onStart={(r, m) => { setCustomOpen(false); props.onCustom!(r, m); }} />}
      {inviting && (
        <div className="modal-back" onClick={() => setInviting(false)}>
          <div className="modal panel" onClick={(e) => e.stopPropagation()}>
            <h2>Invite to party</h2>
            <p className="dim">Demo friends are simulated locally.</p>
            <div className="invite-list">
              {available.length === 0 && <div className="faint">No friends available.</div>}
              {available.map((f) => (
                <button key={f.id} className="btn invite-item" onClick={() => invite(f)}>
                  <Avatar code={avatarOf({ name: f.name, isBot: true })} size={24} /> {f.name}
                </button>
              ))}
            </div>
            <button className="btn ghost" onClick={() => setInviting(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Provisional Season 0 key art: original vector composition (replaceable). */
function SeasonArt() {
  return (
    <svg className="season-art" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
      <defs>
        <radialGradient id="sa-glow" cx="50%" cy="62%" r="60%">
          <stop offset="0" stopColor="#385c2a" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#16261a" stopOpacity="0.4" />
          <stop offset="1" stopColor="#090e0b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="sa-mono" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a2b20" />
          <stop offset="1" stopColor="#070b08" />
        </linearGradient>
        <linearGradient id="sa-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="#090e0b" stopOpacity="0" />
          <stop offset="1" stopColor="#090e0b" stopOpacity="1" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="#090e0b" />
      <rect width="1600" height="900" fill="url(#sa-glow)" />
      <g opacity="0.06" transform="translate(511.7 130) scale(4.6)">
        <path d="M30 90L55 38H66L41 90Z M57 90L82 38H93L68 90Z" fill="#baff86" />
      </g>
      {/* Mirrored around the middle, so the party banners stand in a clear avenue. */}
      {[[60, 300, 110], [236, 390, 84], [386, 470, 62]].flatMap(([x, y, w], i) => [x, 1600 - x - w].map((xx) => (
        <rect key={`${i}-${xx}`} x={xx} y={y} width={w} height={900 - y} fill="url(#sa-mono)" opacity={0.6 - i * 0.14} />
      )))}
      <path d="M0 640 H1600" stroke="#baff86" strokeOpacity="0.08" />
      <rect width="1600" height="900" fill="url(#sa-fade)" />
    </svg>
  );
}
export { NullMark };
