import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { lootDef, lootKind } from '../../core/cosmetics/loot-items';
import { RARITY, RARITY_ORDER, type Prize, type Rarity } from '../../core/loot/loot';
import { emitAudio } from '../audio/hooks';
import { pixelFx, type PixelFx } from '../components/pixelFx';
import { burst, clamp, faceOf, in3, inOut, mix, motes, out3, rays, rgba, seg, shock, type Stage } from '../finish/engine';
import { myAvatar } from '../state/avatar';
import type { Profile } from '../state/profile';
import { ItemArt, useCanvas } from './art';
import { gain, isWorn, openOne, useLoot, wearItem, type Where } from './bank';
import { cellOf, chestGlow, chestName, drawChest } from './chest';
import { fall, pulled, usePull } from '../home/pull';

const CHARGE = 1.5;
/** A lid pulled up by hand has already done part of the work. */
const HAND = 0.55;
const SOUND = { common: 'trade.exit.silver', uncommon: 'trade.exit.emerald', rare: 'trade.exit.amethyst', epic: 'trade.exit.gold', legendary: 'results.promotion' } as const;
/** The light climbs from the chest's own colour to the colour of what is inside. */
function tell(chest: Rarity, prize: Rarity, k: number) { const a = Math.min(RARITY_ORDER.indexOf(chest), RARITY_ORDER.indexOf(prize)), b = RARITY_ORDER.indexOf(prize); const r = RARITY_ORDER[Math.min(b, a + Math.floor(clamp(k) * (b - a + 0.999)))]; return r === chest ? chestGlow(r) : RARITY[r].color; }

/** Opening a chest, full screen (0.3.44). What is inside is decided before the lid moves, so closing early loses nothing. */
export function ChestOpening({ tier, where, profile, setProfile, still = false, onClose }: { tier: Rarity; where: Where; profile: Profile; setProfile: (p: Profile) => void; /** Reduced motion or calm effects. */ still?: boolean; onClose: () => void }) {
  const state = useLoot(), book = where === state.where ? state.book : state.offline ?? state.book, left = book.chests[tier];
  const [prize, setPrize] = useState<Prize | null>(null), [phase, setPhase] = useState<'shut' | 'ask' | 'charge' | 'open'>('shut'), [error, setError] = useState<string | null>(null);
  const at = useRef(performance.now()), alive = useRef(true), me = useRef(profile); me.current = profile;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const head = useRef(0), box = useRef<HTMLDivElement>(null), fx = useRef<PixelFx | null>(null);
  useEffect(() => {
    if (still || !box.current) return;
    let gone = false;
    void pixelFx(box.current).then((f) => { if (gone) f?.destroy(); else fx.current = f; });
    return () => { gone = true; fx.current?.destroy(); fx.current = null; };
  }, [still]);
  const open = async (hand = false) => {
    head.current = hand ? HAND : 0; setError(null); setPrize(null); setPhase('ask');
    try {
      const p = await openOne(where, tier, me.current);
      if (where === 'device' && !p.shards) setProfile(gain(me.current, p.key));
      if (!alive.current) return;
      at.current = performance.now() - head.current * CHARGE * 1000; setPrize(p); setPhase(still ? 'open' : 'charge'); if (!still) emitAudio('ui.panel.open');
    } catch (e) { if (alive.current) { setPhase('shut'); setError((e as Error).message); } }
  };
  useEffect(() => { if (phase !== 'charge') return; const t = setTimeout(() => { at.current = performance.now(); setPhase('open'); }, CHARGE * 1000 * (1 - head.current)); return () => clearTimeout(t); }, [phase]);
  // Sparks are drawn into the chest while it charges, and shards fly out with the lid: more of them for a rarer prize.
  useEffect(() => {
    if (still || !prize || (phase !== 'charge' && phase !== 'open')) return;
    const w = window.innerWidth, h = window.innerHeight, S = Math.min(w * 0.52, h * 0.44, 470), n = RARITY_ORDER.indexOf(prize.rarity), small = w < 900 ? 0.5 : 1;
    if (phase === 'charge') { fx.current?.gather(w / 2, h * 0.5, 160 * small, chestGlow(tier), Math.min(w, h) * 0.55); return; }
    const c = RARITY[prize.rarity].color, floor = Math.min(h * 0.775, h - 96 - S * 0.26) + S * 0.2;
    fx.current?.burst(w / 2, h * 0.47, (140 + n * n * 90) * small, [c, c, '#ffffff', chestGlow(tier)], 0.8 + n * 0.09, floor);
  }, [phase, prize, still, tier]);
  useEffect(() => { if (phase === 'open' && prize) emitAudio(SOUND[prize.rarity]); }, [phase, prize]);
  const { pull, hands, clicked } = usePull(() => void open(true), () => emitAudio('ui.panel.open'), () => emitAudio('ui.panel.close'), () => Math.max(90, window.innerHeight * 0.16), phase === 'shut');
  const last = useRef(0);
  const main = phase === 'shut' ? () => void open() : phase === 'charge' ? () => { at.current = performance.now(); setPhase('open'); } : phase === 'open' ? (left > 0 ? () => void open() : onClose) : () => undefined;
  const mainRef = useRef(main); mainRef.current = main;
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } else if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); e.stopPropagation(); mainRef.current(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  const item = prize && lootDef(prize.key), color = phase === 'open' && prize ? RARITY[prize.rarity].color : chestGlow(tier), code = myAvatar(profile);
  const ref = useCanvas((c, w, h, t) => {
    const e = still ? 9 : (performance.now() - at.current) / 1000, S = Math.min(w * 0.52, h * 0.44, 470), up = phase === 'open' ? out3(seg(e, 0, 0.75)) : 0, ch = phase === 'charge' ? inOut(clamp(e / CHARGE)) : phase === 'open' ? 1 : phase === 'ask' ? head.current : 0, hand = pull.current;
    if (phase === 'shut') fall(hand, Math.min(0.05, Math.max(0, t - last.current))); else hand.at = 0;
    last.current = t; const grip = phase === 'shut' ? hand.at : 0;
    const light = prize ? tell(tier, prize.rarity, phase === 'charge' ? (e / CHARGE) ** 1.4 : 1) : chestGlow(tier), x = w / 2, size = S * mix(1, 0.6, up), y = mix(h * 0.5, Math.min(h * 0.775, h - 96 - S * 0.26), up);
    const s: Stage = { c, w, h, t: phase === 'open' ? e : -1, x, y: y - size * 0.2, S: size * 0.62, face: faceOf(code) };
    if (phase === 'open' && !still) rays(c, x, y - size * 0.25, 16, t * 0.09, Math.max(w, h) * 0.62, light, 0.24 * seg(e, 0.1, 0.8));
    if (phase === 'open' && still) rays(c, x, y - size * 0.25, 16, 0.2, Math.max(w, h) * 0.62, light, 0.2);
    const quake = phase === 'charge' ? in3(clamp(e / CHARGE)) * S * 0.014 : still ? 0 : grip ** 2 * S * 0.012;
    drawChest(c, x + Math.sin(t * 71) * quake, y + Math.cos(t * 83) * quake * 0.6, size, tier, { t, cell: cellOf(S), yaw: phase === 'open' ? mix(-0.36, 0, up) : phase === 'charge' ? mix(-0.36, -0.1, ch) : -0.36 + (still ? 0 : Math.sin(t * 0.8) * 0.22) * (1 - grip * 0.6), charge: phase === 'open' ? 1 - up : Math.max(ch, grip), open: phase === 'open' ? mix(pulled(head.current).open!, 1, out3(seg(e, 0, 0.6))) : pulled(Math.max(grip, head.current && ch)).open, light });
    if (phase === 'open' && !still) {
      const n = prize ? RARITY_ORDER.indexOf(prize.rarity) : 0;
      shock(s, 0.02, light, 3 + n, 0.35); burst(s, 0.02, 60 + n * 45, ['#ffffff', light], { reach: 3 + n * 0.7, fall: 1.6, from: -Math.PI / 2, spread: 2.4, len: 1.5 });
      motes(s, 30 + n * 16, light, { up: 0.09, a: 0.75, size: 0.014, from: 0.2 });
      if (n >= 3 && e < 0.4) { c.fillStyle = rgba(light, 0.2 * (1 - e / 0.4)); c.fillRect(0, 0, w, h); }
    }
  }, !still, [phase, prize]);
  return (
    <div ref={box} className={`loot-full opening ${phase}`} style={{ '--r': color } as CSSProperties} role="dialog" aria-modal="true" aria-label={`Open: ${chestName(tier)}`} data-testid="opening">
      <canvas ref={ref} className="opening-canvas" aria-hidden {...hands} onClick={() => phase !== 'open' && clicked() && mainRef.current()} />
      {phase !== 'open' && <header><h1>{chestName(tier)}</h1><p>{where !== state.where ? 'Earned offline on this device.' : left > 1 && phase === 'shut' ? `You have ${left}. Pull the lid up, or press Open.` : phase === 'shut' ? 'Pull the lid up, or press Open.' : '\u00a0'}</p></header>}
      {phase === 'open' && prize && item && (
        <div className="prize" key={`${prize.key}:${book.opened}`} data-testid="prize">
          <ItemArt itemKey={prize.key} code={code} still={still} big />
          <div className="prize-txt"><small>{RARITY[prize.rarity].label} · {lootKind(item)}</small>{!prize.key.startsWith('title:') && <h2>{item.name}</h2>}
            {prize.shards ? <p>You already have this one, so it became <b>{prize.shards} shards</b>.</p> : <p>{item.about ?? 'New in your collection.'}</p>}</div>
        </div>
      )}
      <footer>
        {error && <p className="loot-err" role="alert">{error}</p>}
        <div className="loot-act">
          {phase === 'open' && prize ? <>
            {!prize.shards && <button className="btn primary" disabled={isWorn(profile, prize.key)} onClick={() => { emitAudio('cosmetic.equip'); setProfile(wearItem(profile, prize.key)); }} data-testid="prize-wear">{isWorn(profile, prize.key) ? 'Equipped' : 'Equip'}</button>}
            {left > 0 && <button className={`btn ${prize.shards ? 'primary' : ''}`} onClick={() => void open()} data-testid="open-next">Open another ({left})</button>}
            <button className={`btn ${prize.shards && !left ? 'primary' : ''}`} onClick={onClose} data-testid="opening-done">Done</button>
          </> : <>
            <button className="btn primary" disabled={phase !== 'shut'} onClick={() => void open()} data-testid="open-chest">{phase === 'shut' ? 'Open' : 'Opening'}</button>
            <button className="btn" onClick={onClose}>{phase === 'shut' ? 'Not now' : 'Close'}</button>
          </>}
        </div>
      </footer>
    </div>
  );
}
