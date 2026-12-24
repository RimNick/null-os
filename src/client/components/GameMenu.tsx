import { useEffect, useRef, useState, type ReactNode } from 'react';
import { THEMES, type DisplayMode, type Settings, type Theme } from '../state/settings';
import { setFullscreen, useFullscreen } from '../state/fullscreen';
import { emitAudio, previewPlace } from '../audio/hooks';
import './gamemenu.css';

/** "Leave" entry: either an action with a confirmation, or shown greyed out with the reason. */
export type MenuLeave =
  | { label: string; confirmTitle: string; confirmText: ReactNode; confirmLabel: string; onConfirm: () => void }
  | { label: string; disabled: string };

/**
 * The in-game menu (Escape). Resume, quick settings, how to play, leave, and quit to desktop.
 * Escape goes back a step (confirm → menu → closed). Settings here save straight away, like the Settings page.
 */
export function GameMenu(props: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  settings: Settings;
  setSettings: (s: Settings) => void;
  displayMode?: DisplayMode;
  setDisplayMode?: (d: DisplayMode) => void;
  onHowToPlay?: () => void;
  /** What that entry is called. */
  howLabel?: string;
  onOpenSettingsPage?: () => void;
  leave?: MenuLeave;
  /** What happens to the current game when quitting (shown in the confirmation). */
  quitNote?: string;
}) {
  const [page, setPage] = useState<'main' | 'settings' | 'leave' | 'quit'>('main');
  const pageRef = useRef(page);
  pageRef.current = page;
  const canQuit = typeof window !== 'undefined' && !!window.nullDesktop?.quit;
  const full = useFullscreen();
  const s = props.settings;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => props.setSettings({ ...s, [k]: v });
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (pageRef.current === 'main') props.onClose();
      else setPage('main');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [props.onClose]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { first.current?.focus(); }, [page]);
  useEffect(() => { emitAudio('ui.panel.open'); return () => emitAudio('ui.panel.close'); }, []);

  const leave = props.leave;
  return (
    <div className="gm-scrim" role="dialog" aria-modal="true" aria-label="Game menu" data-testid="game-menu" onMouseDown={(e) => { if (e.target === e.currentTarget) props.onClose(); }}>
      <div className="gm-box">
        {page === 'main' && <>
          <div className="gm-head"><h2>{props.title}</h2>{props.subtitle && <p className="faint">{props.subtitle}</p>}</div>
          <nav className="gm-items">
            <button ref={first} className="gm-item primary" onClick={props.onClose} data-testid="gm-resume">Resume <kbd>Esc</kbd></button>
            <button className="gm-item" onClick={() => setPage('settings')} data-testid="gm-settings">Settings</button>
            {props.onHowToPlay && <button className="gm-item" onClick={() => { props.onClose(); props.onHowToPlay!(); }} data-testid="gm-howto">{props.howLabel ?? 'How to play'}</button>}
            {leave && ('disabled' in leave
              ? <button className="gm-item" disabled title={leave.disabled} data-testid="gm-leave">{leave.label}<small>{leave.disabled}</small></button>
              : <button className="gm-item warn" onClick={() => setPage('leave')} data-testid="gm-leave">{leave.label}</button>)}
            {canQuit && <button className="gm-item warn" onClick={() => setPage('quit')} data-testid="gm-quit">Quit to desktop</button>}
          </nav>
        </>}

        {page === 'settings' && <>
          <div className="gm-head"><h2>Settings</h2><p className="faint">Saved straight away on this device.</p></div>
          <div className="gm-settings">
            {props.displayMode && props.setDisplayMode && (
              <div className="gm-row"><span>Display mode</span>
                <div className="seg">{(['focus', 'essential', 'advanced'] as DisplayMode[]).map((d) => <button key={d} className={props.displayMode === d ? 'on' : ''} onClick={() => props.setDisplayMode!(d)}>{d === 'focus' ? 'Simple' : d === 'essential' ? 'Standard' : 'Advanced'}</button>)}</div></div>
            )}
            <label className="gm-row"><span>Theme</span>
              <select value={s.theme} onChange={(e) => set('theme', e.target.value as Theme)}>{THEMES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
            <label className="gm-row"><span>Interface scale <b className="mono">{Math.round(s.uiScale * 100)}%</b></span>
              <input type="range" min={0.8} max={1.3} step={0.05} value={s.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} /></label>
            <label className="gm-row"><span>Effects</span>
              <select value={s.effects ?? 'full'} onChange={(e) => set('effects', e.target.value as Settings['effects'])} data-testid="gm-effects"><option value="full">Full</option><option value="calm">Calm</option></select></label>
            <label className="gm-row"><span>Other players' emotes</span><input type="checkbox" checked={!s.muteEmotes} onChange={(e) => set('muteEmotes', !e.target.checked)} data-testid="gm-emotes" /></label>
            <label className="gm-row"><span>Sound effects</span><input type="checkbox" checked={s.sfx} onChange={(e) => set('sfx', e.target.checked)} data-testid="gm-sfx" /></label>
            <label className="gm-row"><span>Master volume <b className="mono">{Math.round(s.masterVolume * 100)}</b></span>
              <input type="range" min={0} max={1} step={0.05} value={s.masterVolume} onChange={(e) => set('masterVolume', Number(e.target.value))} /></label>
            <label className="gm-row"><span>Menus volume <b className="mono">{Math.round((s.menuVolume ?? 1) * 100)}</b></span>
              <input type="range" min={0} max={1} step={0.05} value={s.menuVolume ?? 1} onChange={(e) => set('menuVolume', Number(e.target.value))} onPointerUp={() => previewPlace('menu')} onKeyUp={() => previewPlace('menu')} data-testid="gm-menuVolume" /></label>
            <label className="gm-row"><span>Matches volume <b className="mono">{Math.round((s.matchVolume ?? 1) * 100)}</b></span>
              <input type="range" min={0} max={1} step={0.05} value={s.matchVolume ?? 1} onChange={(e) => set('matchVolume', Number(e.target.value))} onPointerUp={() => previewPlace('match')} onKeyUp={() => previewPlace('match')} data-testid="gm-matchVolume" /></label>
            <label className="gm-row"><span>Music</span><input type="checkbox" checked={s.music ?? true} onChange={(e) => set('music', e.target.checked)} /></label>
            <label className="gm-row"><span>Music volume <b className="mono">{Math.round((s.musicVolume ?? 0.35) * 100)}</b></span>
              <input type="range" min={0} max={1} step={0.05} value={s.musicVolume ?? 0.35} onChange={(e) => set('musicVolume', Number(e.target.value))} disabled={s.music === false} /></label>
            <label className="gm-row"><span>Keyboard shortcuts</span><input type="checkbox" checked={s.shortcuts} onChange={(e) => set('shortcuts', e.target.checked)} /></label>
            <label className="gm-row"><span>Screen (F11)</span>
              <select value={full ? 'full' : 'window'} onChange={(e) => setFullscreen(e.target.value === 'full')} data-testid="gm-screen"><option value="full">Full screen</option><option value="window">Window</option></select></label>
          </div>
          <div className="gm-foot">
            {props.onOpenSettingsPage && <button className="btn ghost small" onClick={() => { props.onClose(); props.onOpenSettingsPage!(); }}>All settings</button>}
            <button ref={first} className="btn primary" onClick={() => setPage('main')}>Back</button>
          </div>
        </>}

        {page === 'leave' && leave && !('disabled' in leave) && <>
          <div className="gm-head"><h2>{leave.confirmTitle}</h2></div>
          <div className="gm-text">{leave.confirmText}</div>
          <div className="gm-foot">
            <button ref={first} className="btn ghost" onClick={() => setPage('main')}>Cancel</button>
            <button className="btn danger" onClick={() => { props.onClose(); leave.onConfirm(); }} data-testid="gm-leave-confirm">{leave.confirmLabel}</button>
          </div>
        </>}

        {page === 'quit' && <>
          <div className="gm-head"><h2>Quit NULL?</h2></div>
          <div className="gm-text">{props.quitNote ?? 'NULL will close.'}</div>
          <div className="gm-foot">
            <button ref={first} className="btn ghost" onClick={() => setPage('main')}>Cancel</button>
            <button className="btn danger" onClick={() => void window.nullDesktop?.quit?.()} data-testid="gm-quit-confirm">Quit to desktop</button>
          </div>
        </>}
      </div>
    </div>
  );
}
