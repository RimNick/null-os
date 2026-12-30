/**
 * Clothes and effects that move on their own while the body stays still. An avatar arrives as its drawn sheets
 * (`avatarLayers`); each sheet, or a loose piece of one, gets a way to move, and `dress` stacks them again at four times
 * the detail so movement is smooth. Whole rows move together, so it is cheap and never tears a hole. No DOM.
 */
import type { AvatarLayer, PartSlot } from '../../core/avatar/avatar';
import { tones } from '../../core/avatar/pen';
import { GRID } from './warp';

/** Steps per avatar pixel. */
export const FINE = 4;
const SIDE = GRID * FINE;

/** Where one row of the output reads from: avatar row `y`, moved `dx` and scaled `kx` around the piece's axis. */
type Row = { y: number; dx: number; kx: number };
type Piece = { cells: Uint8Array; base: Uint32Array; lit: Uint32Array; glow: Uint32Array | null; x0: number; x1: number; y0: number; y1: number; axis: number; /** Rows it may stray from where it was drawn. */ far: number; seed: number; move: Move | null };
/** `t` seconds, `gust` the swing left from a poke. Changes `r`, which starts as "stay where you are". */
type Move = (r: Row, t: number, gust: number, p: Piece) => void;
type Block = { at: number; color: number };
export type Look = { floor: Uint32Array; steps: Array<Piece | Block[]> };

const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** A light breeze that comes and goes. Lower rows follow a little later, which reads as cloth. */
const breeze = (t: number, y: number) => Math.sin(t * 1.7 - y * 0.2) * (0.7 + 0.3 * Math.sin(t * 0.43));

const hang = (top: number, amp: number, low = 39): Move => (r, t, g) => { r.dx = amp * clamp((r.y - top) / (low - top)) * (breeze(t, r.y) + g); };
const stand = (root: number, amp: number): Move => (r, t, g) => { r.dx = amp * clamp((root - r.y) / root) * (breeze(t * 1.2, -r.y) + g); };
const hair: Move = (r, t, g) => { r.dx = (r.y > 17 ? 1.1 * clamp((r.y - 17) / 18) : 0.55 * clamp((9 - r.y) / 9)) * (breeze(t, r.y) + g); };
const billow = (amp: number): Move => (r, t, g) => { r.kx = 1 + amp * clamp((r.y - 33) / 4) * (breeze(t, r.y * 2.4) + Math.abs(g)); };
const cape: Move = (r, t, g) => { const w = clamp((r.y - 28) / 11); r.dx = 1.3 * w * (breeze(t, r.y * 1.8) + g); r.kx = 1 - 0.04 * w * (1 + Math.sin(t * 1.1)); };
const flap: Move = (r, t, g) => { const b = 0.5 + 0.5 * Math.sin(t * 1.5); r.kx = 1 - 0.1 * b - 0.05 * Math.abs(g); r.y -= 0.7 * b; };
const flag = (axis: number, amp = 0.16): Move => (r, t, g) => { r.kx = 1 - amp * (0.5 + 0.5 * Math.sin(t * 2.4 - r.y * 0.5)) + 0.1 * g; r.dx = (axis - GRID / 2) * (1 - r.kx); r.y -= 0.4 * Math.sin(t * 1.9); };
const spin: Move = (r, t, g) => { const k = Math.cos(t * 3 + g * 2); r.kx = Math.sign(k || 1) * Math.max(0.12, Math.abs(k)); };
const bob = (amp: number): Move => (r, t, g, p) => { r.y -= amp * Math.sin(t * 1.4 + p.seed) - Math.abs(g) * 0.4; };
/** Pieces cross the whole picture and come back on the other side; their spacing stays as drawn. */
const cross = (speed: number, drift = 0.8): Move => (r, t, _g, p) => { const tall = p.y1 - p.y0 + 1, span = GRID + tall, to = p.y0 + tall + t * speed; r.y -= to - Math.floor(to / span) * span - tall - p.y0; r.dx = drift * Math.sin(t * 1.1 + p.seed); };
const twinkle: Move = (r, t, _g, p) => { const k = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.9 + p.seed)), mid = (p.y0 + p.y1 + 1) / 2; r.kx = k; r.y = mid + (r.y - mid) / k; };
const flame = (foot: number): Move => (r, t, g) => { const up = clamp((foot - r.y) / foot); r.dx = up * (0.9 * Math.sin(r.y * 0.55 + t * 5) + g); r.y = foot - (foot - r.y) / (1 + 0.05 * Math.sin(t * 6.3) + 0.04 * Math.sin(t * 9.7)); };
const smoke: Move = (r, t) => { r.dx = 1.1 * clamp((GRID - r.y) / GRID) * Math.sin(r.y * 0.3 + t * 1.3); };

/** `pick`: which part of the sheet this rule moves (the rest falls through). `each`: every separate shape on its own, around
 * its own middle instead of the picture's. `fill`: close the gap it leaves with the colour beside it. */
type Rule = { move: Move; pick?: (x: number, y: number, color: string) => boolean; each?: boolean; fill?: boolean };
const right = (x0: number, move: Move, y0 = 0, y1 = 39): Rule => ({ move, pick: (x, y) => x >= x0 && y >= y0 && y <= y1 });
const top = (y1: number, move: Move): Rule => ({ move, pick: (_x, y) => y <= y1 });
const RULES: Partial<Record<PartSlot, Record<string, Rule[]>>> = {
  hat: {
    beanie: [top(4, stand(5, 0.8))], party: [{ move: stand(9, 0.7) }], chef: [{ move: stand(9, 0.6) }], wizard: [{ move: stand(9, 0.9) }], bunny: [{ move: stand(10, 1) }], cateears: [{ move: stand(10, 0.5) }], antenna: [{ move: stand(8, 0.6) }], swanhat: [{ move: stand(8, 0.5) }],
    headband: [right(31, flag(31))], propeller: [{ move: spin, pick: (x, y) => y <= 4 && (x < 18 || x > 21) }], grad: [right(30, hang(8, 1.1, 15), 9)], santa: [right(30, hang(6, 0.8, 16), 6)],
    jester: [{ move: flag(9), pick: (x, y) => x <= 9 && y < 12 }, right(30, flag(30), 0, 11)], feather: [right(29, stand(10, 1.1), 0, 9)], whalehat: [top(2, stand(4, 0.8))], koi: [right(33, flag(33))],
    earflaps: [{ move: hang(15, 0.7, 28), pick: (_x, y) => y >= 15 }], pilot: [{ move: hang(15, 0.6, 28), pick: (_x, y) => y >= 15 }], halo: [{ move: bob(0.7) }],
  },
  hair: { fire: [{ move: flame(16) }], serpents: [{ move: stand(11, 1.4) }], crystal: [], bun: [], mohawk: [{ move: stand(12, 0.9) }] },
  mask: { bandana: [{ move: hang(28, 0.7, 37) }], ninja: [right(31, flag(31))] },
  neck: {
    tie: [{ move: hang(34, 0.7) }], scarf: [{ move: hang(34, 1.2), pick: (x, y) => x >= 21 && y >= 35 }], bandana: [{ move: hang(33, 0.5) }], choker: [], collar: [], ruff: [], cans: [], bow: [],
  },
  outfit: {
    hoodie: [{ move: hang(34, 0.9), pick: (x, y, c) => (x === 16 || x === 23) && y >= 35 && c === '#f0ffe4', fill: true }, { move: billow(0.025) }],
    robe: [{ move: billow(0.045) }], cloak: [{ move: billow(0.05) }], trench: [{ move: billow(0.04) }], royal: [{ move: billow(0.035) }], puffer: [{ move: billow(0.03) }], labcoat: [{ move: billow(0.035) }],
    armor: [], dragon: [], spacesuit: [], nullarmor: [], stormplate: [], hazmat: [],
  },
  aura: {
    sparkles: [{ move: twinkle, each: true }], comets: [{ move: twinkle, each: true }], frost: [{ move: cross(1.6), each: true }], petals: [{ move: cross(2.6, 1.4), each: true }], coins: [{ move: cross(5, 0), each: true }],
    bubbles: [{ move: cross(-2.4), each: true }], arrows: [{ move: cross(-3.5, 0), each: true }], pixels: [{ move: cross(-1.8, 0), each: true }], ghosts: [{ move: bob(1.4), each: true }], null: [{ move: bob(0.9), each: true }],
    smoke: [{ move: smoke }], flames: [{ move: flame(40) }], wings: [{ move: flap }],
  },
};
/** Effects this file moves smoothly on its own: their drawings for each picture of the loop (`core/avatar/live.ts`) are not needed here. */
export const movedHere = (slot: PartSlot, id: string) => (slot === 'aura' && !!RULES.aura![id]) || (slot === 'hat' && id === 'propeller');
const BEHIND: Partial<Record<PartSlot, Record<string, Rule[]>>> = { outfit: { cape: [{ move: cape }], wings: [{ move: flap }] }, hat: { koi: [right(33, flag(33))], hood: [] } };
const USUAL: Partial<Record<PartSlot, Rule[]>> = { hair: [{ move: hair }], neck: [{ move: hang(33, 0.7) }], outfit: [{ move: billow(0.025) }] };

/** Parts with their own light: their bright colours swell and fade slowly. */
const GLOWS: Partial<Record<PartSlot, string>> = {
  outfit: 'circuit jacketnull nullarmor cloak chartshirt spacesuit stormplate', hat: 'antenna darklord visorknight nullcrown candlehat halo crystalcrown cyborg knight', glasses: 'visor scouter vr nightvision chart ledlens goggles', mask: 'circuitveil phantom',
  neck: 'slashes candle gem', eyes: 'glow laser slashes candles cyber third', aura: 'bolts ring halo crown null orbit blackhole pixels ghosts comets sparkles', hair: 'static galaxy',
};
/** Metal catches a passing light far more than cloth does. */
const METAL = new Set(['#edca77', '#a27f35', '#fff0ae', '#b5beb9', '#77837c'].flatMap((c) => tones(c)));
/** How much a passing light brightens each slot; skin is left alone. */
const LIT: Partial<Record<PartSlot, number>> = { outfit: 0.09, neck: 0.3, hat: 0.1, hair: 0.09, glasses: 0.42, mask: 0.1 };

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** '#rrggbb' as the number an ImageData buffer holds. */
export const pack = (c: string) => { const [r, g, b] = rgb(c); return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0; };
/** Between two packed colours, `k` from 0 to 1. */
function blend(a: number, b: number, k: number) {
  const q = Math.round(k * 256), p = 256 - q;
  return (0xff000000 | ((((a & 0xff00ff) * p + (b & 0xff00ff) * q) / 256) & 0xff00ff) | ((((a & 0xff00) * p + (b & 0xff00) * q) / 256) & 0xff00)) >>> 0;
}
const PALE = pack('#f4ffe6');
const vivid = (c: string) => { const v = rgb(c), hi = Math.max(...v); return hi > 215 || (hi > 125 && (hi - Math.min(...v)) / hi > 0.3); };

/** The separate shapes in a sheet, corners touching counts as together. */
function shapes(px: readonly string[]): string[][] {
  const left = [...px], out: string[][] = [];
  for (let i = 0; i < left.length; i++) {
    if (!left[i]) continue;
    const one: string[] = new Array(px.length).fill(''), todo = [i]; one[i] = left[i]; left[i] = '';
    while (todo.length) {
      const at = todo.pop()!, x = at % GRID, y = Math.floor(at / GRID);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, k = Y * GRID + X;
        if (X >= 0 && Y >= 0 && X < GRID && Y < GRID && left[k]) { one[k] = left[k]; left[k] = ''; todo.push(k); }
      }
    }
    out.push(one);
  }
  return out;
}

function piece(px: readonly string[], move: Move | null, slot: PartSlot, glows: boolean, seed: number, own: boolean): Piece | null {
  const colors: string[] = [], cells = new Uint8Array(GRID * GRID);
  let x0 = GRID, x1 = -1, y0 = GRID, y1 = -1;
  px.forEach((c, i) => {
    if (!c) return;
    let k = colors.indexOf(c); if (k < 0) k = colors.push(c) - 1;
    cells[i] = k + 1; const x = i % GRID, y = Math.floor(i / GRID);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  if (x1 < 0) return null;
  const base = Uint32Array.from([0, ...colors.map(pack)]), light = LIT[slot] ?? 0;
  const lit = Uint32Array.from([0, ...colors.map((c) => blend(pack(c), PALE, light && METAL.has(c) ? 0.8 : light))]);
  const glow = glows && colors.some(vivid) ? Uint32Array.from([0, ...colors.map((c) => (vivid(c) ? 1 : 0))]) : null;
  return { cells, base, lit, glow, x0, x1, y0, y1, axis: own ? (x0 + x1 + 1) / 2 : GRID / 2, far: !move ? 0 : own ? GRID : 3, seed, move };
}

/** Sort an avatar's sheets into what stays and what moves. Done once for each look. */
export function lookFrom(layers: AvatarLayer[], ids: Record<PartSlot, string>): Look {
  const steps: Look['steps'] = [], floor = new Uint32Array(SIDE * SIDE);
  let still: string[] | null = null, first = true;
  const settle = () => {
    if (!still) return;
    const blocks: Block[] = []; still.forEach((c, i) => { if (c) blocks.push({ at: Math.floor(i / GRID) * FINE * SIDE + (i % GRID) * FINE, color: pack(c) }); });
    if (first) lay(blocks, floor); else steps.push(blocks);
    still = null; first = false;
  };
  for (const { slot, behind, px } of layers) {
    const id = ids[slot], glows = !!GLOWS[slot]?.split(' ').includes(id), rules = (behind ? BEHIND : RULES)[slot]?.[id] ?? USUAL[slot] ?? [];
    const rest = [...px], moving: Array<Piece | null> = [];
    for (const rule of rules) {
      const part = rest.map((c, i) => (c && (!rule.pick || rule.pick(i % GRID, Math.floor(i / GRID), c)) ? c : ''));
      part.forEach((c, i) => { if (c) rest[i] = rule.fill ? rest[i + 1] : ''; });
      if (rule.each) shapes(part).forEach((s, i) => moving.push(piece(s, rule.move, slot, glows, i * 2.4, true)));
      // Loose pieces lie on top of the sheet they came from.
      else moving[rule.pick ? 'push' : 'unshift'](piece(part, rule.move, slot, glows, 0, false));
    }
    const kept = piece(rest, null, slot, glows, 0, false);
    if (kept && (LIT[slot] || kept.glow)) moving.unshift(kept);
    else if (kept) { still ??= new Array(GRID * GRID).fill(''); rest.forEach((c, i) => { if (c) still![i] = c; }); }
    const found = moving.filter((p): p is Piece => !!p);
    if (found.length) { settle(); first = false; steps.push(...found); }
  }
  settle();
  return { floor, steps };
}

function lay(blocks: Block[], out: Uint32Array) {
  for (const { at, color } of blocks) for (let j = 0, k = at; j < FINE; j++, k += SIDE) { out[k] = color; out[k + 1] = color; out[k + 2] = color; out[k + 3] = color; }
}

const EVERY = 6.5, PASS = 1.5, BAND = 4;
const now = new Uint32Array(256), nowLit = new Uint32Array(256), row: Row = { y: 0, dx: 0, kx: 1 };
/** Stack the look into `out` (40 × `FINE` each way) as it is at `t` seconds. `moving` false gives the still picture. */
export function dress(look: Look, out: Uint32Array, t: number, gust = 0, moving = true) {
  out.set(look.floor);
  // Now and then a light from the street runs over the clothes, top left to bottom right.
  const beam = moving ? ((t % EVERY) / PASS) * (GRID * 1.6 + BAND * 2) - BAND : -1e6;
  for (const p of look.steps) {
    if (Array.isArray(p)) { lay(p, out); continue; }
    let { base, lit } = p;
    if (p.glow && moving) {
      const swell = Math.sin(t * 2.1 + p.seed);
      for (let i = 1; i < base.length; i++) { now[i] = p.glow[i] ? blend(base[i], swell > 0 ? PALE : 0, Math.abs(swell) * (swell > 0 ? 0.35 : 0.3)) : base[i]; nowLit[i] = p.glow[i] ? now[i] : lit[i]; }
      base = now; lit = nowLit;
    }
    const from = Math.max(0, (p.y0 - p.far) * FINE), to = Math.min(SIDE, (p.y1 + 1 + p.far) * FINE);
    for (let j = from; j < to; j++) {
      const y = (j + 0.5) / FINE; row.y = y; row.dx = 0; row.kx = 1;
      if (p.move && moving) p.move(row, t, gust, p);
      if (row.y < p.y0 || row.y >= p.y1 + 1) continue;
      const line = (row.y | 0) * GRID, mid = p.axis + row.dx, a = mid + (p.x0 - p.axis) * row.kx, b = mid + (p.x1 + 1 - p.axis) * row.kx, step = 1 / (FINE * row.kx);
      const i0 = Math.max(0, Math.floor(Math.min(a, b) * FINE)), i1 = Math.min(SIDE, Math.ceil(Math.max(a, b) * FINE)), glint = (beam - y * 0.6) * FINE;
      for (let i = i0, k = j * SIDE + i0, x = p.axis + ((i0 + 0.5) / FINE - mid) / row.kx; i < i1; i++, k++, x += step) {
        if (x < 0 || x >= GRID) continue;
        const c = p.cells[line + (x | 0)];
        if (c) out[k] = i > glint - BAND * FINE && i < glint ? lit[c] : base[c];
      }
    }
  }
}
