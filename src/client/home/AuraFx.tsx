import { useEffect, useRef } from 'react';
import { DEFAULT_AVATAR, DYES, decodeAvatar, renderAvatar } from '../../core/avatar/avatar';
import { rarityOf } from '../../core/cosmetics/rarity';
import { onBeat } from '../pace';
import { AROUND, boltAt, countOf, pieceAt, planOf, wildness } from './auraPlan';

/** Cells the picture has for one avatar pixel, and its side in avatar pixels. */
const FINE = 4, SIDE = 40 + AROUND * 2, CELL = 8;
/** One character a cell: speck, petal, glint, puff, bubble, petal turned. Greys, tinted as they are drawn. */
const ART = [
  ['wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww'],
  ['........', '..ww....', '.wwwww..', 'wwwwwww.', '.llwwwww', '..llwww.', '....ll..', '........'],
  ['...ww...', '...ww...', '...ww...', 'wwwwwwww', 'wwwwwwww', '...ww...', '...ww...', '...ww...'],
  ['..wwww..', '.wwwwww.', 'wwwwwwww', 'wwwwwwww', 'wwwwwwww', 'lwwwwwwl', '.lwwwwl.', '..llll..'],
  ['..wwww..', '.w....w.', 'w.ww...w', 'w.w....w', 'w......w', 'w......l', '.w....l.', '..llll..'],
  ['...w....', '..www...', '..www...', '..wwww..', '..lwww..', '...lww..', '...lw...', '....l...'],
];
const mix = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * k).toString(16).padStart(2, '0'); }).join('')}`;

/**
 * The aura's light and movement around the big avatar on the home screen (0.3.65), drawn by the graphics card with PixiJS. Pieces behind the
 * body are left out where the avatar is, so they seem to pass behind it. LiveFigure shows it only when avatars move, so never with calm
 * effects or reduced motion. The drawn aura stays as it is underneath, and is all there is on a computer without WebGL.
 */
export function AuraFx({ code }: { code: string }) {
  const box = useRef<HTMLSpanElement>(null);
  const look = decodeAvatar(code) ?? DEFAULT_AVATAR, plan = planOf(look.aura);
  useEffect(() => {
    if (!plan || !box.current) return;
    const host = box.current, rarity = rarityOf(`avatar.aura:${look.aura}`), wild = wildness(rarity), phone = document.documentElement.classList.contains('mobile');
    const own = DYES.find((d) => d.id === look.auraC)?.color ?? '#baff86', tones = plan.colors ?? [mix(own, '#050806', 0.45), own, mix(own, '#ffffff', 0.35), mix(own, '#ffffff', 0.8)];
    const body = renderAvatar({ ...look, aura: 'none', bg: 'none', frame: 'none' }, { background: false });
    let gone = false, end = () => { gone = true; };
    void (async () => {
      try {
        const P = await import('pixi.js');
        // @ts-expect-error it has no types of its own
        await import('pixi.js/unsafe-eval');
        if (gone) return;
        const r = new P.WebGLRenderer();
        await r.init({ width: SIDE * FINE, height: SIDE * FINE, backgroundAlpha: 0, antialias: false, resolution: 1, powerPreference: 'low-power' });
        const sheet = document.createElement('canvas'); sheet.width = CELL * ART.length; sheet.height = CELL;
        const g = sheet.getContext('2d')!;
        ART.forEach((rows, i) => rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== '.') { g.fillStyle = ch === 'w' ? '#ffffff' : '#b0b0b0'; g.fillRect(i * CELL + x, y, 1, 1); } })));
        const base = P.Texture.from(sheet); base.source.scaleMode = 'nearest';
        const pic = ART.map((_, i) => new P.Texture({ source: base.source, frame: new P.Rectangle(i * CELL, 0, CELL, CELL) }));
        const stage = new P.Container(), all = new P.ParticleContainer({ texture: pic[0], dynamicProperties: { position: true, vertex: true, uvs: true, color: true, rotation: false } }), bolt = new P.Graphics();
        const move = plan.move, many = Array.from({ length: countOf(move, rarity, phone) }, () => new P.Particle({ texture: pic[0], anchorX: 0.5, anchorY: 0.5 }));
        all.addParticle(...many); stage.addChild(all, bolt);
        const cv = r.canvas as HTMLCanvasElement; host.append(cv);
        let seen = true, shown = -1; const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; }); io.observe(host);
        const start = performance.now(), snap = (v: number) => Math.round((v + AROUND) * FINE);
        const draw = (now: number) => {
          if (!seen) return;
          const t = (now - start) / 1000 + 20;
          many.forEach((s, i) => {
            const p = pieceAt(move, i, t, wild), X = Math.floor(p.x), Y = Math.floor(p.y);
            // Nothing crosses the face, in front or behind, so the eyes and mouth always read.
            const face = X > 10 && X < 29 && Y > 12 && Y < 32, hid = (p.behind || face) && X >= 0 && Y >= 0 && X < 40 && Y < 40 && !!body[Y * 40 + X];
            s.x = snap(p.x); s.y = snap(p.y); s.scaleX = s.scaleY = Math.max(0.5, Math.round(p.size * FINE / 2) * 2 / CELL); s.texture = pic[p.pic]; s.tint = tones[p.tone];
            s.alpha = hid ? 0 : Math.round(Math.max(0, p.alpha) * 4) / 4 * Math.min(1, (t - 20) * 1.5);
          });
          if (plan.bolts) {
            const beat = t * plan.bolts * wild, n = Math.floor(beat), into = (beat - n) / (plan.bolts * wild), on = into < 0.05 ? 2 : into < 0.17 ? 1 : 0;
            if (on * 1e6 + n !== shown) {
              shown = on * 1e6 + n; bolt.clear();
              if (on) { const pts = boltAt(n).map(([x, y]) => [snap(x), snap(y)]); for (const [w, c] of [[6, tones[1]], [2, on === 2 ? '#ffffff' : tones[3]]] as const) { pts.forEach(([x, y], i) => { if (i) bolt.lineTo(x, y); else bolt.moveTo(x, y); }); bolt.stroke({ width: w, color: c, alpha: on === 2 ? 1 : 0.75 }); } }
            }
          }
          r.render(stage);
        };
        const stop = onBeat(draw, true);
        end = () => { gone = true; stop(); io.disconnect(); cv.remove(); stage.destroy({ children: true }); r.destroy(); pic.forEach((x) => x.destroy()); base.destroy(true); };
      } catch { /* the drawn aura is still there */ }
    })();
    return () => end();
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  return plan ? <span ref={box} className="aura-fx" aria-hidden /> : null;
}
