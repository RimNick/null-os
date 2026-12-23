import type { ReactNode } from 'react';
import { PageHead } from '../components/Spark';
import { THEMES, type Settings, type DisplayMode, type Theme } from '../state/settings';
import { MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../../core/config';
import { MarketDataPanel } from './MarketDataPanel';

export function toggleFullscreen() {
  if (window.nullDesktop) { void window.nullDesktop.toggleFullscreen(); return; }
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
}

export function SettingsScreen({ settings, setSettings, onResetProfile, extra }: { settings: Settings; setSettings: (s: Settings) => void; onResetProfile: () => void; extra?: ReactNode }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...settings, [k]: v });
  const desktop = typeof window !== 'undefined' && !!window.nullDesktop;
  return (
    <div className="page settings-page">
      <PageHead eyebrow="This device" title="Settings" sub="Display, sound and market data. Changes save straight away on this device." />
      <div className="settings-grid">
        {extra}
        <section className="panel pad">
          <h3 className="caps faint">Display</h3>
          <label className="set-row"><span>Interface scale <b className="mono">{Math.round(settings.uiScale * 100)}%</b></span>
            <input type="range" min={0.8} max={1.3} step={0.05} value={settings.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} /></label>
          <div className="set-row"><span>Theme</span>
            <div className="theme-picks" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.id} role="radio" aria-checked={settings.theme === t.id} className={`theme-pick th-${t.id} ${settings.theme === t.id ? 'on' : ''}`} onClick={() => set('theme', t.id as Theme)} title={t.note} data-testid={`theme-${t.id}`}>
                  <span className="sw"><i /><i /><i /></span>{t.label}
                </button>
              ))}
            </div></div>
          <p className="faint">{THEMES.find((t) => t.id === settings.theme)?.note} Themes change colours only, never what information you see.</p>
          <label className="set-row"><span>Chart style</span>
            <select value={settings.chartStyle} onChange={(e) => set('chartStyle', e.target.value as Settings['chartStyle'])}>
              <option value="candles">Candles</option><option value="line">Line / area</option>
            </select></label>
          <label className="set-row"><span>Trading keyboard shortcuts <span className="faint">(press ? in a match)</span></span>
            <input type="checkbox" checked={settings.shortcuts} onChange={(e) => set('shortcuts', e.target.checked)} /></label>
          <label className="set-row"><span>Default trading display mode</span>
            <select value={settings.displayMode} onChange={(e) => set('displayMode', e.target.value as DisplayMode)}>
              <option value="focus">Simple (focus)</option><option value="essential">Standard</option><option value="advanced">Advanced</option>
            </select></label>
          <label className="set-row"><span>Show advanced order options <span className="faint">(limit, stop-loss, take profit)</span></span>
            <input type="checkbox" checked={settings.advancedTrade} onChange={(e) => set('advancedTrade', e.target.checked)} /></label>
          <div className="set-row"><span>First-match walkthrough</span>
            <button className="btn small" onClick={() => set('walkthroughDone', false)} disabled={!settings.walkthroughDone}>{settings.walkthroughDone ? 'Show it next match' : 'Will show next match'}</button></div>
          <label className="set-row"><span>Effects <span className="faint">(big wins, coins, confetti)</span></span>
            <select value={settings.effects ?? 'full'} onChange={(e) => set('effects', e.target.value as Settings['effects'])} data-testid="effects">
              <option value="full">Full</option><option value="calm">Calm</option>
            </select></label>
          <p className="faint">Calm keeps the colours and messages, without the full-screen wins, confetti or pulsing. Reduced motion goes further and stops almost all movement.</p>
          <label className="set-row"><span>Reduced motion</span>
            <select value={settings.reducedMotion} onChange={(e) => set('reducedMotion', e.target.value as Settings['reducedMotion'])}>
              <option value="system">Follow system</option><option value="on">On</option><option value="off">Off</option>
            </select></label>
          <div className="set-row"><span>Full screen</span>
            <button className="btn small" onClick={toggleFullscreen}>Toggle (F11)</button></div>
          {!desktop && <p className="faint">Running in a browser. Window management (multi-monitor, saved layouts) requires the desktop shell.</p>}
        </section>
        <section className="panel pad">
          <h3 className="caps faint">Audio</h3>
          <label className="set-row"><span>Sound effects</span>
            <input type="checkbox" checked={settings.sfx} onChange={(e) => set('sfx', e.target.checked)} data-testid="sfx" /></label>
          <p className="faint">Rendered effects for orders, fills, trade tiers and match moments. Trade cues follow trade quality, never market direction, and Market Wire always uses one neutral cue.</p>
          <label className="set-row"><span>Music</span>
            <input type="checkbox" checked={settings.music ?? true} onChange={(e) => set('music', e.target.checked)} data-testid="music" /></label>
          <label className="set-row"><span>Music volume <b className="mono">{Math.round((settings.musicVolume ?? 0.35) * 100)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.musicVolume ?? 0.35} onChange={(e) => set('musicVolume', Number(e.target.value))} disabled={settings.music === false} /></label>
          <label className="set-row"><span>Master volume <b className="mono">{Math.round(settings.masterVolume * 100)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => set('masterVolume', Number(e.target.value))} /></label>
          <label className="set-row"><span>Market Wire notifications <b className="mono">{Math.round(settings.wireVolume * 100)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.wireVolume} onChange={(e) => set('wireVolume', Number(e.target.value))} /></label>
        </section>
        <section className="panel pad">
          <h3 className="caps faint">Local match</h3>
          <label className="set-row"><span>Match length</span>
            <select value={settings.matchLength} onChange={(e) => set('matchLength', e.target.value as MatchLengthPreset)} data-testid="match-length">
              {(Object.keys(MATCH_LENGTH_PRESETS) as MatchLengthPreset[]).map((k) => <option key={k} value={k}>{MATCH_LENGTH_PRESETS[k].label}</option>)}
            </select></label>
          <p className="faint">Standard replays 2 hours of market in 15:00 (8×). Blitz replays 4 hours in 5:00 (48×) with livelier synthetic prices; you can also pick it in the lobby. The shorter test lengths squeeze the same 2 hours of market into less time.</p>
        </section>
        <MarketDataPanel settings={settings} setSettings={setSettings} />
        <section className="panel pad">
          <h3 className="caps faint">About</h3>
          <div className="set-row"><span>Version</span><b className="mono">{__APP_VERSION__}{desktop ? ` · desktop (${window.nullDesktop!.platform})` : ' · browser'}</b></div>
          <p className="faint">Development prototype. Paper trading only: no real money, exchange accounts or wallets. Synthetic sessions use simulated prices and fictional news; historical sessions replay genuine Binance spot data with estimated execution. Opponents and friends are simulated.</p>
        </section>
        <section className="panel pad">
          <h3 className="caps faint">Data</h3>
          <div className="set-row"><span>Replay the full startup sequence next launch</span><button className="btn small" onClick={() => set('hasLaunchedBefore', false)}>Reset</button></div>
          <div className="set-row"><span>Reset local profile, rank and history</span><button className="btn small danger" onClick={() => { if (window.confirm('Reset local profile? This cannot be undone.')) onResetProfile(); }}>Reset profile</button></div>
        </section>
      </div>
    </div>
  );
}
