import type { Settings, DisplayMode } from '../state/settings';
import { MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../../core/config';
import { MarketDataPanel } from './MarketDataPanel';

export function toggleFullscreen() {
  if (window.nullDesktop) { void window.nullDesktop.toggleFullscreen(); return; }
  (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined);
}

export function SettingsScreen({ settings, setSettings, onResetProfile }: { settings: Settings; setSettings: (s: Settings) => void; onResetProfile: () => void }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...settings, [k]: v });
  const desktop = typeof window !== 'undefined' && !!window.nullDesktop;
  return (
    <div className="page settings-page">
      <h1>Settings</h1>
      <div className="settings-grid">
        <section className="panel pad">
          <h3 className="caps faint">Display</h3>
          <label className="set-row"><span>Interface scale <b className="mono">{Math.round(settings.uiScale * 100)}%</b></span>
            <input type="range" min={0.8} max={1.3} step={0.05} value={settings.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} /></label>
          <label className="set-row"><span>Default trading display mode</span>
            <select value={settings.displayMode} onChange={(e) => set('displayMode', e.target.value as DisplayMode)}>
              <option value="focus">Focus</option><option value="essential">Essential</option><option value="advanced">Advanced</option>
            </select></label>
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
          <p className="faint">No audio assets ship in this build. Volumes are saved and passed to the audio event hooks for the future audio engine.</p>
          <label className="set-row"><span>Master volume <b className="mono">{Math.round(settings.masterVolume * 100)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.masterVolume} onChange={(e) => set('masterVolume', Number(e.target.value))} /></label>
          <label className="set-row"><span>Market Wire notifications <b className="mono">{Math.round(settings.wireVolume * 100)}</b></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.wireVolume} onChange={(e) => set('wireVolume', Number(e.target.value))} /></label>
        </section>
        <section className="panel pad">
          <h3 className="caps faint">Local match (development)</h3>
          <label className="set-row"><span>Match length</span>
            <select value={settings.matchLength} onChange={(e) => set('matchLength', e.target.value as MatchLengthPreset)} data-testid="match-length">
              {(Object.keys(MATCH_LENGTH_PRESETS) as MatchLengthPreset[]).map((k) => <option key={k} value={k}>{MATCH_LENGTH_PRESETS[k].label}</option>)}
            </select></label>
          <p className="faint">All presets replay 2 hours of market time (synthetic or historical). Standard is 15:00 at 8×; shorter presets increase acceleration for internal testing only.</p>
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
