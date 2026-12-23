import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Press } from 'react';
import { emitAudio } from '../audio/hooks';
import { Icon } from '../components/Icon';
import { loadBossRecords } from '../state/bosses';
import type { Profile } from '../state/profile';
import { load, save } from '../storage';
import { castTrophy, TALL, WIDE, type Trophy } from './cast';
import { FIRST_PRIZE, prizesOf } from './trophies';

const VIEWS = 96, TURN = Math.PI * 2, KEY = 'null.home.trophy.v1';
/** Each side is drawn the first time it is seen and kept while the trophy stands there. */
function views(t: Trophy) {
  const made = new Map<number, HTMLCanvasElement>();
  return (yaw: number) => {
    const i = ((Math.round((yaw / TURN) * VIEWS) % VIEWS) + VIEWS) % VIEWS, hit = made.get(i); if (hit) return hit;
    const c = document.createElement('canvas'); c.width = WIDE; c.height = TALL;
    const g = c.getContext('2d'); if (g) castTrophy(t, (i / VIEWS) * TURN).forEach((col, k) => { if (col) { g.fillStyle = col; g.fillRect(k % WIDE, Math.floor(k / WIDE), 1, 1); } });
    made.set(i, c); return c;
  };
}

/** One of your trophies, standing beside the party. Drag it round, flick it, or click for a full spin. */
export function TrophyStand({ profile, still }: { profile: Profile; still: boolean }) {
  const own = useMemo(() => prizesOf(profile, loadBossRecords()), [profile]);
  const [key, setKey] = useState(() => load<{ key: string }>(KEY, { key: '' }).key);
  const at = Math.max(0, own.findIndex((p) => p.key === key)), prize = own[at] ?? FIRST_PRIZE, none = own.length === 0;
  const cv = useRef<HTMLCanvasElement>(null), spin = useRef({ yaw: -0.45, v: 0, held: false, x: 0, t: 0, moved: 0, wake: 0 });
  const pick = (d: number) => { const n = own[(at + d + own.length) % own.length]; emitAudio('ui.tab'); setKey(n.key); save(KEY, { key: n.key }); spin.current.v = d * 9; spin.current.wake++; };

  useEffect(() => {
    const c = cv.current, g = c?.getContext('2d'); if (!c || !g) return;
    c.width = WIDE; c.height = TALL;
    const view = views(prize.make()), s = spin.current;
    let raf = 0, last = performance.now(), shown: HTMLCanvasElement | null = null, tick = s.yaw;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!s.held) {
        // Let go, it runs down to a slow turn. With calm effects it simply stops.
        const idle = still || none ? 0 : 0.35;
        s.v = idle + (s.v - idle) * Math.exp(-dt * (still ? 8 : 1.1)); s.yaw += s.v * dt;
      }
      if (Math.abs(s.yaw - tick) > Math.PI / 2) { tick = s.yaw; if (Math.abs(s.v) > 3) emitAudio('ui.hover'); }
      const v = view(s.yaw); if (v === shown) return;
      shown = v; g.clearRect(0, 0, WIDE, TALL); g.drawImage(v, 0, 0);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [prize.key, still, none]); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: Press<HTMLButtonElement>) => { if (e.button) return; e.currentTarget.setPointerCapture(e.pointerId); Object.assign(spin.current, { held: true, x: e.clientX, t: e.timeStamp, moved: 0, v: 0 }); };
  const move = (e: Press) => {
    const s = spin.current; if (!s.held) return;
    const d = (e.clientX - s.x) * 0.016, dt = Math.max(0.004, (e.timeStamp - s.t) / 1000);
    s.yaw += d; s.v = s.v * 0.5 + (d / dt) * 0.5; s.moved += Math.abs(e.clientX - s.x); s.x = e.clientX; s.t = e.timeStamp;
  };
  const up = (e: Press) => { const s = spin.current; if (!s.held) return; s.held = false; if (e.timeStamp - s.t > 90) s.v = 0; s.v = Math.max(-26, Math.min(26, s.v)); };
  const whirl = () => { const s = spin.current; if (s.moved > 5) { s.moved = 0; return; } emitAudio('cosmetic.equip'); if (still) s.yaw += Math.PI / 4; else s.v = s.v < -1 ? -16 : 16; };
  const keys = (e: KeyboardEvent) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); spin.current.yaw += e.key === 'ArrowLeft' ? -0.35 : 0.35; } };
  return (
    <section className={`stand trophy ${none ? 'none' : ''}`} aria-label="Your trophies" data-testid="trophy-stand">
      <button type="button" className="stand-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={whirl} onKeyDown={keys} data-no-cue aria-label={`Spin the trophy: ${prize.name}`} title={none ? undefined : prize.how} data-testid="trophy-spin">
        <i className="stand-light" aria-hidden /><canvas ref={cv} aria-hidden />
      </button>
      <div className="stand-text">
        <b>{none ? 'Your first trophy' : prize.name}</b><span>{none ? 'Finish a match to win it' : prize.how}</span>
        {own.length > 1 && <div className="stand-pick"><button type="button" onClick={() => pick(-1)} aria-label="Previous trophy"><Icon name="chevron" size={14} /></button><i className="mono">{at + 1}/{own.length}</i><button type="button" onClick={() => pick(1)} aria-label="Next trophy" data-testid="trophy-next"><Icon name="chevron" size={14} /></button></div>}
      </div>
    </section>
  );
}
