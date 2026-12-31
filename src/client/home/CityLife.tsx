import { useEffect, useRef } from 'react';
import { CITY } from '../components/lobbyArt';
import { specks } from '../components/Particles';
import { rnd } from '../finish/engine';
import { onBeat } from '../pace';
import { beams, boats, mist, swell, train, walls } from './cityShow';

/**
 * Life in the city behind the party. Large (cityShow.ts): mist, searchlights, candles running over the towers, a train and
 * ferries. Small: people turn lights on and off, warning lights blink, traffic runs along the shore, the water glints and
 * now and then an aircraft crosses. It lies exactly over `CityScene` on its own layer, so the big picture itself is
 * never painted again. It has one pixel for
 * every CELL by CELL of the screen: a canvas costs by its size, even an empty one, and the city under it is made of larger blocks still.
 * With `air` it draws the lobby's floating specks too: a second canvas the size of the window took a third of the
 * lobby's frames on a slow PC. It draws on the shared beat (pace.ts), and nothing at all with calm effects or reduced motion.
 */
const LAMPS = CITY.windows.filter((_, i) => rnd(i, 1) < 0.12).map((w, i) => ({ ...w, every: 7 + rnd(i, 2) * 26, from: rnd(i, 3) * 30, dark: rnd(i, 4) < 0.55 }));
const CARS = Array.from({ length: 46 }, (_, i) => ({ way: i % 2 ? 1 : -1, from: rnd(i, 5), pace: 26 + rnd(i, 6) * 22, bright: 0.35 + rnd(i, 7) * 0.5 }));
const GLINTS = Array.from({ length: 54 }, (_, i) => { const d = rnd(i, 8) ** 1.5; return { x: 800 + (rnd(i, 9) - 0.5) * (1100 + d * 1500), y: CITY.shore + 7 + d * 210, w: 12 + d * 46, from: rnd(i, 10) * 6, every: 2.6 + rnd(i, 11) * 4 }; });

/** Screen pixels to one pixel of the canvas, on the PC. home.css shows it as blocks. */
const CELL = 2;

export function CityLife({ still, air = false }: { still: boolean; air?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current, g = c?.getContext('2d'); if (still || !c || !g) return;
    const dust = air ? specks('230,236,232', 60, 0.12) : null;
    const cell = document.documentElement.classList.contains('mobile') ? 1 : CELL;
    let tint = '#baff86', looked = -1e9;
    const { left, width, height, shore } = CITY, bump = (k: number) => Math.max(0, Math.sin(k * Math.PI));
    const frame = (now: number) => {
      if (now - looked > 250) { looked = now; tint = getComputedStyle(c).color; }
      const w = Math.ceil(c.clientWidth / cell), h = Math.ceil(c.clientHeight / cell); if (!w || !h) return;
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      // The same fit as the picture: fill the box, keep the middle.
      const k = Math.max(w / width, h / height), t = now / 1000;
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
      g.setTransform(k, 0, 0, k, w / 2 - (left + width / 2) * k, h / 2 - (height / 2) * k);
      beams(g, t, tint);
      for (const l of LAMPS) {
        const at = ((t + l.from) % l.every) / l.every; if (at > 0.5) continue;
        const a = Math.min(1, at * 60, (0.5 - at) * 60);
        g.globalAlpha = a * (l.dark ? 0.8 : 0.75); g.fillStyle = l.dark ? '#0e191c' : '#ffeecb'; g.fillRect(l.x - 0.4, l.y - 0.4, l.w + 0.8, l.h + 0.8);
      }
      walls(g, t, tint); mist(g, t, 455, 200, -19, 0.55); swell(g, t, tint); train(g, t);
      for (const r of CARS) {
        const x = left + ((((r.from + (t * r.pace * r.way) / width) % 1) + 1) % 1) * width, y = shore - (r.way > 0 ? 3 : 6), long = 13 * r.way;
        g.fillStyle = r.way > 0 ? '#fff3d6' : '#ff8d78';
        g.globalAlpha = r.bright; g.fillRect(x, y, 3.2, 1.8); g.globalAlpha = r.bright * 0.25; g.fillRect(Math.min(x, x - long), y + 0.3, Math.abs(long), 1.2);
        g.globalAlpha = r.bright * 0.16; g.fillRect(x, shore + 3, 2.4, 13);
      }
      g.fillStyle = tint;
      for (const r of GLINTS) { const p = (t + r.from) / r.every, a = bump((p % 1) * 1.6); g.globalAlpha = a * 0.34; const wide = r.w * (0.5 + 0.5 * a); g.fillRect(r.x - wide / 2 + Math.sin(p * 2) * 6, r.y, wide, 1.5); }
      boats(g, t, tint);
      g.fillStyle = tint;
      CITY.beacons.forEach(([x, y], i) => {
        const at = ((t + i * 1.3) % 4) / 4, a = at < 0.6 ? 0 : at < 0.75 ? (at - 0.6) / 0.15 : (1 - at) / 0.25;
        if (a > 0) { g.globalAlpha = a * a * (3 - 2 * a); g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
      });
      const trip = (t + 8) % 47; if (trip < 30) {
        const x = left - 60 + (trip / 30) * (width + 120), y = 236 - trip * 2.4, on = (t % 1.3) < 0.12;
        g.globalAlpha = 0.7; g.fillStyle = '#dfeee6'; g.fillRect(x, y, 2.2, 1.6); g.globalAlpha = on ? 1 : 0.18; g.fillStyle = '#ff7f86'; g.beginPath(); g.arc(x - 6, y + 1, on ? 2.6 : 1.4, 0, 7); g.fill();
      }
      g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
      dust?.(g, now, w, h, 1 / cell);
    };
    return onBeat(frame);
  }, [still, air]);
  return still ? null : <canvas ref={ref} className="city-life" aria-hidden />;
}
