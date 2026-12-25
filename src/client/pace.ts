/**
 * One clock for everything that moves by itself in the scenery: the city, avatars, specks, banners and the sparks of the match intro.
 *
 * It draws with every picture of the screen, so the scenery moves as smoothly as the menus in front of it. It was held to about 30
 * and then 60 a second before: on a 175 Hz screen both look choppy, however fast the PC is (measured on one, 0.3.60). Above 190 Hz
 * it draws every second picture. A PC that cannot keep up gets half as many, then a quarter, and a phone (battery) about 30.
 */
const SAMPLE = 40, HOLD = 10_000, LONGEST = 120_000, FEWEST = 28;

export class Pace {
  private gaps: number[] = [];
  private last = 0;
  private count = 0;
  /** Milliseconds between two pictures of this screen, as measured. */
  private screen = 1000 / 60;
  /** How many times the work has been halved, and until when. */
  private halved = 0;
  private slowUntil = 0;
  private hold = HOLD;
  constructor(private gentle = false) {}

  /** How many pictures of the screen go by for each one drawn. */
  every(now: number) {
    const hz = 1000 / this.screen;
    if (this.gentle) return Math.max(1, Math.round(hz / 30));
    let n = hz > 190 ? 2 : 1;
    if (now < this.slowUntil) for (let i = 0; i < this.halved && hz / (n * 2) >= FEWEST; i++) n *= 2;
    return n;
  }

  /** Call once for every picture of the screen; true when the scenery should draw. */
  beat(now: number): boolean {
    const gap = now - this.last;
    this.last = now;
    // A long gap is a hidden window or a page being built, not the speed of the PC.
    if (gap > 1 && gap < 250) { this.gaps.push(gap); if (this.gaps.length >= SAMPLE) this.judge(now); }
    if (++this.count < this.every(now)) return false;
    this.count = 0;
    return true;
  }

  private judge(now: number) {
    const g = this.gaps.sort((a, b) => a - b), usual = g[Math.floor(SAMPLE / 5)];
    // The fastest it has been, easing off slowly in case the window has moved to a slower screen.
    this.screen = this.screen > usual ? usual : Math.min(usual, this.screen * 1.03);
    const late = g.filter((x) => x > this.screen * 1.6).length / SAMPLE;
    if (late > 0.3) {
      // Still late with half the work: halve it again. Late again after a rest: rest longer next time.
      this.halved = now < this.slowUntil ? Math.min(2, this.halved + 1) : 1;
      if (now >= this.slowUntil) { this.slowUntil = now + this.hold; this.hold = Math.min(LONGEST, this.hold * 2); }
    }
    this.gaps = [];
  }
}

type Draw = (now: number) => void;
/** Each drawing, and whether it is heavy: those skip every other beat on a fast screen. */
const draws = new Map<Draw, boolean>();
let raf = 0, pace: Pace | null = null, last = 0, odd = false;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  pace ??= new Pace(document.documentElement.classList.contains('mobile'));
  if (!pace.beat(now)) return;
  odd = now - last < 11 && !odd; // under 11 ms between beats: more than 90 a second
  last = now;
  for (const [d, heavy] of draws) if (!heavy || !odd) d(now);
}
/** Draws on the shared beat until the returned function is called. `heavy` is for large light effects that come on top of a busy screen. */
export function onBeat(draw: Draw, heavy = false): () => void {
  draws.set(draw, heavy);
  if (!raf) raf = requestAnimationFrame(frame);
  return () => { draws.delete(draw); if (!draws.size && raf) { cancelAnimationFrame(raf); raf = 0; } };
}

const waiting: Array<() => void> = [];
let channel: MessageChannel | undefined;
/** Lets the screen draw in the middle of long work. Timers are not used for it: they wait at least 4 ms each time. */
export const breathe = () => new Promise<void>((go) => {
  if (!channel) { channel = new MessageChannel(); channel.port1.onmessage = () => waiting.shift()?.(); }
  waiting.push(go);
  channel.port2.postMessage(0);
});
