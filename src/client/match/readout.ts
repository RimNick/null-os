/** Where the live profit stands on the match graph: beside the price it belongs to, on nothing. Boxes are [left, top, right, bottom]. */
export type Box = [left: number, top: number, right: number, bottom: number];

const cover = (a: Box, b: Box) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));

/**
 * The top of a box of `h` high between `left` and `right` that covers none of `blocks`, as near to `want` as it can be. `was` is where it stood:
 * it only jumps over the candles when that is clearly nearer, so it does not hop to and fro. Without a free place it takes the one that hides least.
 */
export function placeRead(want: number, was: number | null, h: number, left: number, right: number, top: number, bottom: number, blocks: readonly Box[]): number {
  const most = Math.max(top, bottom - h), clamp = (v: number) => Math.min(most, Math.max(top, v));
  const near = blocks.filter((q) => q[0] < right && q[2] > left), GAP = 4;
  // Only the wished-for place and the edges of what is in the way can be the nearest free one.
  const at = [want, ...(was === null ? [] : [was]), top, most, ...near.flatMap((q) => [q[3] + GAP, q[1] - h - GAP])].map(clamp);
  let best = clamp(want), least = Infinity;
  for (const y of at) {
    const hidden = near.reduce((a, q) => a + cover([left, y, right, y + h], q), 0);
    const cost = Math.abs(y - want) + (was === null ? 0 : Math.abs(y - was) * 0.6) + (hidden ? 1e4 + hidden : 0);
    if (cost < least) { least = cost; best = y; }
  }
  return best;
}
