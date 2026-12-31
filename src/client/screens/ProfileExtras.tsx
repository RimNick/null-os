import { Emblem } from '../components/Reward';
import { cardFonts } from './cardFonts';
import { useRef, useState, useEffect } from 'react';
import { avatarUrl } from '../components/Avatar';
import { myAvatar } from '../state/avatar';
import { createPortal } from 'react-dom';
import { seasonBank, seasonLevel, CURRENT_SEASON, type Profile } from '../state/profile';
import { ACCENTS, EMPTY_STATS, titleName } from '../state/progression';
import { FORMATS, type MatchFormat } from '../../core/match/match';
import { RANK_TIERS, rankIndex, rankLabel } from '../../core/scoring/ranks';
import { RankMark } from '../components/art';
import { signedPct, signedUsd } from '../format';

/** Profile stats charts (0.3.6): rank over time, return per match, and record by format. */
export function ProfileCharts({ profile, onGo }: { profile: Profile; onGo?: (where: 'play' | 'academy' | 'season') => void }) {
  const st = { ...EMPTY_STATS, ...(profile.stats ?? {}) };
  const hist = [...profile.history].reverse();
  const trail = st.rankTrail;
  const W = 520, H = 150;
  const formats = (Object.keys(FORMATS) as MatchFormat[]).map((f) => ({ f, m: st.formatMatches[f] ?? 0, w: st.formatWins[f] ?? 0 }));
  const maxAbs = Math.max(0.01, ...hist.map((h) => Math.abs(h.netReturn)));
  const lo = trail.length ? Math.min(...trail) - 20 : 0, hi = trail.length ? Math.max(...trail) + 20 : 100;
  const fresh = trail.length < 2 && hist.length === 0;
  return (
    <div className="pf-charts">
      {fresh ? (
        <section className="panel pad pf-start" data-testid="profile-start">
          <svg className="pf-ghost" viewBox="0 0 520 150" preserveAspectRatio="none" aria-hidden="true"><polyline points="0,130 60,118 110,124 170,96 230,102 290,74 350,82 410,50 470,58 520,30" /></svg>
          <div className="caps faint">Your story starts here</div>
          <h3>Three steps to fill this page</h3>
          <ol>
            <li><b>Play a ranked match.</b> Your climb, return chart and record by format start drawing after it.<button className="link-btn" onClick={() => onGo?.('play')}>Play →</button></li>
            <li><b>Take the first Academy lesson.</b> Three minutes on reading a candle chart, with a quiz.<button className="link-btn" onClick={() => onGo?.('academy')}>Academy →</button></li>
            <li><b>Check today's challenges.</b> Three daily goals pay extra Season Track XP.<button className="link-btn" onClick={() => onGo?.('season')}>Season →</button></li>
          </ol>
        </section>
      ) : <>
      <section className="panel pad">
        <div className="caps faint">Rank over time</div>
        {trail.length < 2 ? <div className="pf-empty"><Emblem id="chart" /><p>Play two ranked matches to draw your climb.</p></div> : (
          <svg viewBox={`0 0 ${W} ${H}`} className="pf-chart" preserveAspectRatio="none">
            {RANK_TIERS.map((t) => { const y = H - ((rankIndex({ tier: t, division: ['Master', 'Grandmaster', 'NULL'].includes(t) ? null : 0, lp: 0 }) * 100 - lo) / (hi - lo)) * H; return y > 0 && y < H ? <g key={t}><line x1={0} x2={W} y1={y} y2={y} className="pf-grid" /><text x={4} y={y - 3} className="pf-axis">{t}</text></g> : null; })}
            <polyline className="pf-line" points={trail.map((v, i) => `${(i / (trail.length - 1)) * W},${H - ((v - lo) / (hi - lo)) * H}`).join(' ')} />
          </svg>
        )}
      </section>
      <section className="panel pad">
        <div className="caps faint">Return per match (last {hist.length || 25})</div>
        {hist.length === 0 ? <div className="pf-empty"><Emblem id="candles" /><p>Your matches will show up here.</p></div> : (
          <svg viewBox={`0 0 ${W} ${H}`} className="pf-chart" preserveAspectRatio="none">
            <line x1={0} x2={W} y1={H / 2} y2={H / 2} className="pf-grid" />
            {hist.map((h, i) => { const bw = W / hist.length; const v = (h.netReturn / maxAbs) * (H / 2 - 6); return <rect key={i} x={i * bw + bw * 0.15} width={bw * 0.7} y={v >= 0 ? H / 2 - v : H / 2} height={Math.max(1, Math.abs(v))} className={h.netReturn >= 0 ? 'pf-bar up' : 'pf-bar down'}><title>{`${FORMATS[h.format as MatchFormat]?.label ?? h.format} · ${signedPct(h.netReturn)}`}</title></rect>; })}
          </svg>
        )}
      </section>
      </>}
      <section className="panel pad">
        <div className="caps faint">Record by format</div>
        <div className="pf-formats">
          {formats.map(({ f, m, w }) => (
            <div key={f} className="pf-format"><span>{FORMATS[f].label}</span><span className="pf-fbar"><i style={{ width: m ? `${(w / m) * 100}%` : '0%' }} /></span><b className="mono">{w}-{m - w}</b></div>
          ))}
          <div className="pf-format"><span>Blitz</span><span className="pf-fbar gold"><i style={{ width: st.blitzMatches ? `${(st.blitzWins / st.blitzMatches) * 100}%` : '0%' }} /></span><b className="mono">{st.blitzWins}-{st.blitzMatches - st.blitzWins}</b></div>
        </div>
        <div className="pf-streaks faint">Current streak <b className="mono">{st.curStreak}</b> · Best <b className="mono">{st.bestStreak}</b></div>
      </section>
    </div>
  );
}

const DISPLAY = "'NULL Display', 'Segoe UI', sans-serif", TEXT = "Barlow, 'Segoe UI', sans-serif";

/** Shareable profile card (an SVG you can save as a PNG). */
export function ProfileCardModal({ profile, clanTag, onClose }: { profile: Profile; clanTag?: string; onClose: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const ref = useRef<SVGSVGElement>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const accent = ACCENTS.find((a) => a.id === profile.accent && a.id !== 'default')?.color ?? '#baff86';
  const bank = seasonBank(profile);
  const l = profile.lifetime;
  const shown = `${clanTag ? `[${clanTag}] ` : ''}${profile.name}`.toUpperCase();
  const nameSize = Math.min(84, Math.round(1080 / shown.length));
  const save = async () => {
    const svg = ref.current;
    if (!svg) return;
    const copy = svg.cloneNode(true) as SVGSVGElement;
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = await cardFonts().catch(() => '');
    copy.prepend(style);
    const xml = new XMLSerializer().serializeToString(copy);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
    await img.decode().catch(() => undefined);
    const c = document.createElement('canvas');
    c.width = 1200; c.height = 630;
    // The picture's own fonts are ready a moment after the picture is.
    await new Promise((r) => setTimeout(r, 150));
    c.getContext('2d')!.drawImage(img, 0, 0, 1200, 630);
    const a = document.createElement('a');
    a.download = `null-${profile.name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}-card.png`;
    a.href = c.toDataURL('image/png');
    a.click();
    setSaved(a.download);
  };
  const stat = (x: number, label: string, value: string, color = '#e6ece8') => (
    <g transform={`translate(${x} 470)`}><text y="0" fill="#66736b" fontSize="20" fontFamily={TEXT}>{label}</text><text y="54" fill={color} fontSize="44" fontWeight="600" fontFamily={DISPLAY}>{value}</text></g>
  );
  return createPortal(
    <div className="modal-back" onClick={onClose}>
      <div className="modal panel card-modal" onClick={(e) => e.stopPropagation()} data-testid="profile-card">
        <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="100%" className="pcard">
          <defs>
            <linearGradient id="pc-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#142219" /><stop offset="1" stopColor="#070b08" /></linearGradient>
            <radialGradient id="pc-glow" cx="18%" cy="30%" r="60%"><stop offset="0" stopColor={accent} stopOpacity="0.28" /><stop offset="1" stopColor={accent} stopOpacity="0" /></radialGradient>
          </defs>
          <rect width="1200" height="630" fill="url(#pc-bg)" />
          <rect width="1200" height="630" fill="url(#pc-glow)" />
          {Array.from({ length: 16 }, (_, i) => <path key={i} d={`M${700 + i * 40} 630L${900 + i * 40} 0`} stroke={accent} strokeOpacity="0.06" />)}
          <rect x="1" y="1" width="1198" height="628" fill="none" stroke={accent} strokeOpacity="0.5" strokeWidth="2" />
          <image href={avatarUrl(myAvatar(profile))} x="70" y="90" width="220" height="220" style={{ imageRendering: 'pixelated' }} />
          <g transform="translate(940 40)"><RankMark tier={profile.rank.tier} division={profile.rank.division} size={220} /></g>
          <text x="330" y="130" fill="#e6ece8" fontSize={nameSize} fontWeight="900" fontFamily={DISPLAY}>{shown}</text>
          {titleName(profile.title) && <text x="332" y="178" fill={accent} fontSize="28" fontFamily={TEXT}>{titleName(profile.title)}</text>}
          <text x="332" y="232" fill="#edca77" fontSize="38" fontWeight="600" letterSpacing="2" fontFamily={DISPLAY}>{rankLabel(profile.rank).toUpperCase()} · {profile.rank.lp} LP</text>
          {profile.motto && <text x="332" y="290" fill="#9aa79f" fontSize="24" fontFamily={TEXT}>“{profile.motto}”</text>}
          <text x="332" y="360" fill="#66736b" fontSize="20" fontFamily={TEXT}>{CURRENT_SEASON.name} · Track level {seasonLevel(profile)} · {Object.keys(profile.achievements).length} achievements</text>
          {stat(70, 'Season bank', signedUsd(bank), bank >= 0 ? '#baff86' : '#e0848e')}
          {stat(430, 'Matches', String(l.matches))}
          {stat(600, 'Win rate', l.matches ? `${Math.round((l.wins / l.matches) * 100)}%` : 'None')}
          {stat(770, 'Best match', l.bestReturn === null ? 'None' : signedPct(l.bestReturn))}
          {stat(1010, 'Trades', String(l.trades))}
          <text x="70" y="590" fill="#baff86" fontSize="30" fontWeight="900" letterSpacing="6" fontFamily={DISPLAY}>// NULL</text>
          <text x="1130" y="590" textAnchor="end" fill="#66736b" fontSize="16" fontFamily={TEXT}>Paper trading · real markets · no real money</text>
        </svg>
        <div className="card-actions">
          <span className="faint">{saved ? `Saved as ${saved}` : 'Share your card: save it as an image.'}</span>
          <button className="btn" onClick={onClose}>Close</button>
          <button className="btn primary" onClick={() => void save()} data-testid="save-card">Save as image</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
