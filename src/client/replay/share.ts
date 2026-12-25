import type { ReplayClip } from '../../core/scoring/replay';
import { signedPct, signedUsd } from '../format';

/** The Android app, where a page cannot save files by itself. */
export const inApp = () => !!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.();
export const fileName = (c: ReplayClip) => `null-${c.symbol.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Math.round(c.pnl)}-${c.at.slice(0, 10)}.mp4`;
/** Says that it is paper money, like the picture does. */
export const postText = (c: ReplayClip) => `${signedUsd(c.pnl)} (${signedPct(c.ret, 1)}) on ${c.symbol} in NULL${c.pilot ? ', traded by the Autopilot' : ''}. Paper trading, no real money.`;

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** X cannot be handed a file from here, so it opens with the words and the player adds the saved video. */
export const postOnX = (c: ReplayClip) => { window.open(`https://x.com/intent/post?text=${encodeURIComponent(postText(c))}`, '_blank', 'noopener'); };

const base64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = () => no(r.error); r.readAsDataURL(b); });
/** The phone's own share menu, with the video in it: every app that takes videos, and saving to the gallery or files. */
export async function shareSheet(blob: Blob, c: ReplayClip) {
  if (inApp()) {
    const [{ Share }, { Filesystem, Directory }] = await Promise.all([import('@capacitor/share'), import('@capacitor/filesystem')]);
    // The cache is Android's to clear. One fixed folder, emptied first, so clips do not pile up.
    await Filesystem.rmdir({ path: 'replays', directory: Directory.Cache, recursive: true }).catch(() => undefined);
    const { uri } = await Filesystem.writeFile({ path: `replays/${fileName(c)}`, directory: Directory.Cache, data: await base64(blob), recursive: true });
    await Share.share({ text: postText(c), files: [uri] });
    return;
  }
  await navigator.share({ files: [new File([blob], fileName(c), { type: 'video/mp4' })], text: postText(c) });
}
export const canShareSheet = () => inApp() || (typeof navigator.canShare === 'function' && navigator.canShare({ files: [new File([], 'a.mp4', { type: 'video/mp4' })] }));
