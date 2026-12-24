import { CITY } from '../components/lobbyArt';
import { rnd } from '../finish/engine';

/** The large movement in the city behind the party, drawn by CityLife on its one canvas. Units are the picture's own. */
type G = CanvasRenderingContext2D;
const { left, width, height, shore, near } = CITY, right = left + width;
const wrap = (n: number, by: number) => ((n % by) + by) % by;

/** Mist: one soft strip, painted once at low detail and slid along. It repeats, and is long enough to slide a whole repeat without a seam. */
let strip: HTMLCanvasElement | null = null;
const LONG = 1800;
function mistStrip() {
  if (strip) return strip;
  strip = document.createElement('canvas'); strip.width = (LONG + width) / 6; strip.height = 40;
  const g = strip.getContext('2d')!;
  const again = LONG / 6;
  for (let i = 0; i < 34; i++) {
    const x = rnd(i, 21) * again, y = 13 + rnd(i, 22) * 14, r = 10 + rnd(i, 23) * 22, a = 0.1 + rnd(i, 24) * 0.14;
    for (let at = x - again; at < strip.width + again; at += again) {
      const s = g.createRadialGradient(0, 0, 0, 0, 0, r); s.addColorStop(0, `rgba(150,190,184,${a})`); s.addColorStop(1, 'rgba(150,190,184,0)');
      g.setTransform(1, 0, 0, 0.42, at, y); g.fillStyle = s; g.fillRect(-r, -r, 2 * r, 2 * r);
    }
  }
  return strip;
}
export function mist(g: G, t: number, y: number, tall: number, pace: number, alpha: number) {
  const s = mistStrip(); g.globalAlpha = alpha;
  g.drawImage(s, wrap(-t * pace, LONG) / 6, 0, width / 6, s.height, left, y, width, tall);
}

/** Searchlights on two roofs. They sway across the sky and never sweep the players' cards. */
export function beams(g: G, t: number, tint: string) {
  for (const [i, lamp] of CITY.lamps.entries()) {
    const out = i % 2 ? 1 : -1, a = out * (0.12 + 0.34 * Math.sin(t * 0.21 + i * 1.7)), far = 620, w = 46;
    g.save(); g.translate(lamp[0], lamp[1]); g.rotate(a);
    const s = g.createLinearGradient(0, 0, 0, -far); s.addColorStop(0, tint); s.addColorStop(1, 'transparent');
    g.fillStyle = s; g.globalAlpha = 0.13; g.beginPath(); g.moveTo(-3, 0); g.lineTo(-w, -far); g.lineTo(w, -far); g.lineTo(3, 0); g.fill();
    g.globalAlpha = 0.16; g.beginPath(); g.moveTo(-1.5, 0); g.lineTo(-w * 0.42, -far); g.lineTo(w * 0.42, -far); g.lineTo(1.5, 0); g.fill();
    g.globalAlpha = 0.9; g.fillStyle = '#fbfff2'; g.fillRect(-3, -2, 6, 3); g.restore();
  }
}

/** A made-up price for the walls of light: smooth, and always inside 0 to 1. */
const price = (n: number, wall: number) => 0.5 + 0.27 * Math.sin(n * 0.33 + wall * 2.1) + 0.14 * Math.sin(n * 0.87 + wall) + 0.09 * Math.sin(n * 2.3 + wall * 5);
const STEP = 9, BEAT = 0.9, DOT = 4;
/** Candles made of lights run over the front of some towers. Decoration: no numbers, and not the game's market. */
export function walls(g: G, t: number, tint: string) {
  CITY.walls.forEach((i, wall) => {
    const b = near[i], x0 = b.x + 7, cols = Math.floor((b.w - 14) / STEP), y0 = b.top + 52, tall = 190, beat = t / BEAT + wall * 7, first = Math.floor(beat), live = beat - first;
    g.globalAlpha = 1; g.fillStyle = '#080e10'; g.fillRect(b.x + 3, y0 - 8, b.w - 6, tall + 16);
    g.fillStyle = tint;
    for (let c = 0; c < cols; c++) {
      const n = first - (cols - 1 - c), open = price(n, wall), full = price(n + 1, wall), close = c === cols - 1 ? open + (full - open) * live : full, up = close >= open;
      const hi = Math.max(open, close), lo = Math.min(open, close), x = x0 + c * STEP, y = (v: number) => y0 + Math.round(((1 - v) * tall) / DOT) * DOT;
      g.globalAlpha = up ? 0.42 : 0.2; g.fillRect(x + 2.4, y(Math.min(1, hi + 0.05)), 1.4, y(Math.max(0, lo - 0.05)) - y(Math.min(1, hi + 0.05)));
      g.globalAlpha = c === cols - 1 ? 1 : up ? 0.8 : 0.32;
      for (let v = y(hi); v <= y(lo); v += DOT) g.fillRect(x, v, 6.2, DOT - 1);
    }
  });
}

/** A lit train on a raised track along the shore, one way and then the other. */
const CARS = 9, CAR = 58, TRACK = shore - 25, TURN = 15, RUN = 9;
export function train(g: G, t: number) {
  g.globalAlpha = 1; g.fillStyle = '#0b1517'; g.fillRect(left, TRACK, width, 3);
  for (let x = left + 20; x < right; x += 74) g.fillRect(x, TRACK, 4, shore - TRACK);
  const turn = Math.floor((t + 9) / TURN), at = ((t + 9) % TURN) / RUN; if (at > 1) return;
  const way = turn % 2 ? -1 : 1, long = CARS * CAR, run = width + long, nose = way > 0 ? left + at * run : right - at * run;
  for (let i = 0; i < CARS; i++) {
    const x = way > 0 ? nose - (i + 1) * CAR : nose + i * CAR; if (x > right || x < left - CAR) continue;
    g.globalAlpha = 1; g.fillStyle = '#15262a'; g.fillRect(x + 1, TRACK - 15, CAR - 2, 14); g.fillStyle = '#2c4a4c'; g.fillRect(x + 1, TRACK - 15, CAR - 2, 1.5);
    g.fillStyle = '#ffeecb'; for (let k = 0; k < 6; k++) { g.globalAlpha = 0.92; g.fillRect(x + 5 + k * 8.4, TRACK - 11, 6, 5.5); g.globalAlpha = 0.13; g.fillRect(x + 5 + k * 8.4, shore + 6, 6, 26); }
  }
  g.fillStyle = '#fffbe8'; g.globalAlpha = 1; g.fillRect(nose - 1.5, TRACK - 7, 3, 3);
  const ahead = g.createLinearGradient(nose, 0, nose + way * 130, 0); ahead.addColorStop(0, 'rgba(255,251,232,0.3)'); ahead.addColorStop(1, 'rgba(255,251,232,0)');
  g.fillStyle = ahead; g.beginPath(); g.moveTo(nose, TRACK - 6); g.lineTo(nose + way * 130, TRACK - 16); g.lineTo(nose + way * 130, TRACK + 4); g.fill();
}

/** Ferries cross the water on two lanes, two to a lane, so one is nearly always in view. Each has its lights drawn out below it. */
const BOATS = [0.36, 0.86, 0.19, 0.69].map((from, i) => (i < 2 ? { y: shore + 38, size: 1, pace: 30, from } : { y: shore + 84, size: 1.5, pace: -40, from }));
export function boats(g: G, t: number, tint: string) {
  for (const b of BOATS) {
    const span = width + 400, x = left - 200 + wrap(b.from * span + t * b.pace, span), way = Math.sign(b.pace);
    g.save(); g.translate(x, b.y + Math.sin(t * 1.3 + b.from * 9) * 0.8); g.scale(b.size * way, b.size);
    g.globalAlpha = 0.95; g.fillStyle = '#060c0e'; g.beginPath(); g.moveTo(-46, -7); g.lineTo(52, -7); g.lineTo(42, 2); g.lineTo(-42, 2); g.fill(); g.fillRect(-36, -15, 66, 8); g.fillRect(-22, -22, 38, 7); g.fillRect(-9, -30, 7, 8);
    g.fillStyle = '#ffeecb'; for (let i = 0; i < 9; i++) { g.globalAlpha = 0.95; g.fillRect(-32 + i * 6.8, -13, 4.2, 3.6); g.globalAlpha = 0.2; g.fillRect(-32 + i * 6.8 + Math.sin(t * 2 + i) * 1.6, 5, 4, 15 + 5 * Math.sin(t * 1.7 + i * 1.9)); }
    for (let i = 0; i < 5; i++) { g.globalAlpha = 0.75; g.fillRect(-19 + i * 6.8, -20, 4.2, 3); }
    g.fillStyle = tint; g.globalAlpha = 1; g.fillRect(-7, -33, 3, 3); g.globalAlpha = 0.3; g.fillRect(-46, 3, 96, 1);
    for (let i = 0; i < 5; i++) { const far = wrap(t * 14 + i * 26, 130); g.globalAlpha = 0.3 * (1 - far / 130); g.fillRect(-54 - far, 2 + (i % 2) * 3, 22, 1); }
    g.restore();
  }
}

/** Light lying on the water moves in slow bands towards you. */
export function swell(g: G, t: number, tint: string) {
  g.fillStyle = tint;
  for (let i = 0; i < 16; i++) {
    const d = wrap(i / 16 + t * 0.016, 1), y = shore + 5 + d * d * (height - shore), a = Math.sin(d * Math.PI);
    for (let k = 0; k < 7; k++) { const w = (60 + rnd(i, 31 + k) * 150) * (0.4 + d), x = 800 + (rnd(i, 41 + k) - 0.5) * (900 + d * 1700) + Math.sin(t * 0.7 + i * 2 + k) * 16; g.globalAlpha = a * 0.15 * (0.6 + 0.4 * Math.sin(t * 1.5 + i + k * 2)); g.fillRect(x - w / 2, y, w, 1 + d * 1.8); }
  }
}
