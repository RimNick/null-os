/**
 * One clock for everything that moves by itself in the scenery: the city, avatars, specks and banners (0.3.58).
 *
 * They used to draw 30 pictures a second, each on its own timer. Next to menus that move at the speed of a 144 or 175 Hz screen
 * that looks choppy however fast the PC is. Now they share one beat: every n-th picture of the screen, so the steps are even, about
 * 60 a second. A PC that cannot keep up, and a phone (battery), get about 30.
 */
const SAMPLE = 40, HOLD = 20_000, LONGEST = 300_000;

export class Pace {
  private gaps: number[] = [];
  private last = 0;
  private count = 0;
  /** Milliseconds between two pictures of this screen, as measured. */
  private screen = 1000 / 60;
  private slowUntil = 0;
  private hold = HOLD;
  constructor(private gentle = false) {}

  /** How many pictures of the screen go by for each one drawn. */
  every(now: number) { return Math.max(1, Math.round((this.gentle || now < this.slowUntil ? 1000 / 30 : 1000 / 60) / this.screen)); }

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
    if (late > 0.3 && now >= this.slowUntil) { this.slowUntil = now + this.hold; this.hold = Math.min(LONGEST, this.hold * 2); }
    this.gaps = [];
  }
}

type Draw = (now: number) => void;
const draws = new Set<Draw>();
let raf = 0, pace: Pace | null = null;
function frame(now: number) {
  raf = requestAnimationFrame(frame);
  pace ??= new Pace(document.documentElement.classList.contains('mobile'));
  if (pace.beat(now)) for (const d of draws) d(now);
}
/** Draws on the shared beat until the returned function is called. */
export function onBeat(draw: Draw): () => void {
  draws.add(draw);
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
