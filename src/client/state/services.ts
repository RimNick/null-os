import { useEffect, useState } from 'react';
import type { Settings } from './settings';

/** The PC program's outside services (0.3.65): which ones are set up. Always both false in a browser and on a phone. */
export function useServices() {
  const [has, setHas] = useState({ discord: false, crash: false });
  useEffect(() => { let on = true; void window.nullDesktop?.services?.().then((s) => { if (on) setHas(s); }).catch(() => undefined); return () => { on = false; }; }, []);
  return has;
}

/** Keeps Discord and crash reports in step with the settings and with the part of the game that is open. */
export function useServiceLink(settings: Settings, place: string) {
  const discord = settings.discordStatus !== false, crash = settings.crashReports === true;
  useEffect(() => { void window.nullDesktop?.discordEnable?.(discord).catch(() => undefined); }, [discord]);
  useEffect(() => { void window.nullDesktop?.crashEnable?.(crash).catch(() => undefined); }, [crash]);
  useEffect(() => { window.nullDesktop?.discordPlace?.(place); }, [place]);
}

/** Errors in the window go to the main process, which drops them unless the player turned crash reports on. */
export function reportError(e: unknown) {
  const x = e instanceof Error ? e : new Error(String(e));
  window.nullDesktop?.crashError?.({ name: x.name, message: x.message, stack: x.stack });
}
export function watchErrors() {
  if (!window.nullDesktop?.crashError) return;
  window.addEventListener('error', (e) => { if (e.error) reportError(e.error); });
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
}
