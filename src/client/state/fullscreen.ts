import { useEffect, useState } from 'react';

/**
 * Full screen or a window. In the desktop app the main process owns this (`desktop/main.cjs`): it remembers the
 * player's choice for the next launch, and full screen is the default. A browser only knows about the current page.
 */
export function setFullscreen(on: boolean) {
  if (window.nullDesktop) { void window.nullDesktop.setFullscreen(on); return; }
  if (on === !!document.fullscreenElement) return;
  (on ? document.documentElement.requestFullscreen() : document.exitFullscreen()).catch(() => undefined);
}

export function toggleFullscreen() {
  if (window.nullDesktop) { void window.nullDesktop.toggleFullscreen(); return; }
  setFullscreen(!document.fullscreenElement);
}

/** Whether the game fills the screen now. Follows F11 and the operating system too. */
export function useFullscreen(): boolean {
  const [on, setOn] = useState(() => !!document.fullscreenElement);
  useEffect(() => {
    const desktop = window.nullDesktop;
    if (desktop) {
      let live = true;
      const stop = desktop.onFullscreen((v) => { live = false; setOn(v); });
      void desktop.isFullscreen().then((v) => { if (live) setOn(v); }); // a change that arrived first is newer
      return () => { live = false; stop(); };
    }
    const sync = () => setOn(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  return on;
}
