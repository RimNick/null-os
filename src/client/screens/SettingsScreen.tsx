import { useState, type ReactNode } from 'react';
import { emitAudio, previewPlace, type AudioPlace } from '../audio/hooks';
import { glide, glideWay } from '../glide/glide';
import { THEMES, type Settings, type DisplayMode, type Theme } from '../state/settings';
import { useServices } from '../state/services';
import { setFullscreen, useFullscreen } from '../state/fullscreen';
import { LENGTH_CHOICES, MATCH_LENGTH_PRESETS, type MatchLengthPreset } from '../../core/config';
import { MarketDataPanel } from './MarketDataPanel';
import { endingLine, lastEnding } from '../finish/lastEnding';

export type SettingsSection = 'game' | 'display' | 'audio' | 'online' | 'market' | 'device';
const SECTIONS: Array<[SettingsSection, string]> = [['game', 'Game'], ['display', 'Display'], ['audio', 'Audio'], ['online', 'Online and account'], ['market', 'Market data'], ['device', 'This device']];

/** Settings (0.3.35): sections on the left, one at a time on the right, every option with a plain line on what it does. */
export function SettingsScreen({ settings, setSettings, onResetProfile, onTour, extra, initial }: { settings: Settings; setSettings: (s: Settings) => void; onResetProfile: () => void; /** Start the guided tour of the tabs. */ onTour: () => void; extra?: ReactNode; /** Section to open first, when another screen links here. */ initial?: SettingsSection }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setSettings({ ...settings, [k]: v });
  const desktop = typeof window !== 'undefined' && !!window.nullDesktop;
  const [section, setSection] = useState<SettingsSection>(initial ?? 'game');
  const full = useFullscreen(), has = useServices();
  const [sure, setSure] = useState(false);
  const [ending] = useState(lastEnding);
  const toggle = (k: 'shortcuts' | 'advancedTrade' | 'sfx', title: string, note: string, id?: string) => (
    <Opt title={title} note={note}><input type="checkbox" checked={settings[k]} onChange={(e) => set(k, e.target.checked)} data-testid={id} /></Opt>
  );
  const volume = (k: 'musicVolume' | 'masterVolume' | 'wireVolume' | 'menuVolume' | 'matchVolume', title: string, note: string, value: number, off = false, place?: AudioPlace) => (
    <Opt title={title} note={note}><span className="set-slide"><input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => set(k, Number(e.target.value))} onPointerUp={place && (() => previewPlace(place))} onKeyUp={place && (() => previewPlace(place))} disabled={off} data-testid={`vol-${k}`} /><b>{Math.round(value * 100)}</b></span></Opt>
  );
  return (
    <div className="page settings-page">
      <div className="set-layout">
        <nav className="set-nav" aria-label="Settings sections">
          <h1>Settings</h1>
          {SECTIONS.map(([id, label]) => <button key={id} className={section === id ? 'on' : ''} aria-current={section === id ? 'true' : undefined} onClick={() => { if (section !== id) emitAudio('ui.tab'); glide(() => setSection(id), 'settings', glideWay(SECTIONS.map(([x]) => x), section, id), 'y'); }} data-testid={`set-${id}`}>{label}</button>)}
          <p>Changes save straight away.</p>
        </nav>
        <div className="set-body"><div className="set-pane" key={section}>
          {section === 'game' && <>
            <h2>Trading</h2>
            <Opt title="Trading view" note="Simple hides most tools, Advanced shows them all. You can switch during a match too.">
              <select value={settings.displayMode} onChange={(e) => set('displayMode', e.target.value as DisplayMode)}>
                <option value="focus">Simple (focus)</option><option value="essential">Standard</option><option value="advanced">Advanced</option>
              </select></Opt>
            <Opt title="Chart style" note="How prices are drawn on the main chart.">
              <select value={settings.chartStyle} onChange={(e) => set('chartStyle', e.target.value as Settings['chartStyle'])}>
                <option value="candles">Candles</option><option value="line">Line / area</option>
              </select></Opt>
            {toggle('advancedTrade', 'Advanced order options', 'Show limit, stop-loss and take profit in the trade panel.')}
            {toggle('shortcuts', 'Trading keyboard shortcuts', 'Press ? in a match to see them all.')}
            <Opt title="Guided tour" note="A quick look at every tab and what it is for."><button className="btn" onClick={onTour} data-testid="start-tour">Start the tour</button></Opt>
            <Opt title="First-match walkthrough" note="A short guided tour of the trading screen."><button className="btn" onClick={() => set('walkthroughDone', false)} disabled={!settings.walkthroughDone}>{settings.walkthroughDone ? 'Show it next match' : 'Will show next match'}</button></Opt>
            <h2>Local matches</h2>
            <Opt title="Match length" note="Standard replays 2 hours of market in 15:00 and Blitz replays 4 hours in 5:00. The shorter test lengths squeeze the same 2 hours into less time.">
              <select value={settings.matchLength} onChange={(e) => set('matchLength', e.target.value as MatchLengthPreset)} data-testid="match-length">
                {LENGTH_CHOICES.map((k) => <option key={k} value={k}>{MATCH_LENGTH_PRESETS[k].label}</option>)}
              </select></Opt>
          </>}
          {section === 'display' && <>
            <h2>Look</h2>
            <div className="set-themes" role="radiogroup" aria-label="Theme">
              {THEMES.map((t) => (
                <button key={t.id} role="radio" aria-checked={settings.theme === t.id} className={`theme-pick th-${t.id} ${settings.theme === t.id ? 'on' : ''}`} onClick={() => set('theme', t.id as Theme)} data-testid={`theme-${t.id}`}>
                  <span className="sw"><i /><i /><i /></span><b>{t.label}</b><span>{t.note}</span>
                </button>
              ))}
            </div>
            <Opt title="Interface scale" note="Makes text and panels larger or smaller."><span className="set-slide"><input type="range" min={0.8} max={1.3} step={0.05} value={settings.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} /><b>{Math.round(settings.uiScale * 100)}%</b></span></Opt>
            <Opt title="Screen" note={desktop ? 'NULL opens the way you leave this. F11 switches it from anywhere.' : 'F11 switches it from anywhere.'}>
              <select value={full ? 'full' : 'window'} onChange={(e) => setFullscreen(e.target.value === 'full')} data-testid="screen-mode">
                <option value="full">Full screen</option><option value="window">Window</option>
              </select></Opt>
            <h2>Motion</h2>
            <Opt title="Effects" note="Calm keeps the colours and messages, without the full-screen wins, confetti or pulsing.">
              <select value={settings.effects ?? 'full'} onChange={(e) => set('effects', e.target.value as Settings['effects'])} data-testid="effects">
                <option value="full">Full</option><option value="calm">Calm</option>
              </select></Opt>
            <Opt title="Reduced motion" note="Goes further than Calm and stops almost all movement.">
              <select value={settings.reducedMotion} onChange={(e) => set('reducedMotion', e.target.value as Settings['reducedMotion'])}>
                <option value="system">Follow system</option><option value="on">On</option><option value="off">Off</option>
              </select></Opt>
            <h2>Matches</h2>
            <Opt title="Other players' emotes" note="Turn off to mute everyone's reactions on the leaderboard. You can also mute one player from the Emotes panel in a match."><input type="checkbox" checked={!settings.muteEmotes} onChange={(e) => set('muteEmotes', !e.target.checked)} data-testid="emotes" /></Opt>
          </>}
          {section === 'audio' && <>
            <h2>Audio</h2>
            {volume('masterVolume', 'Master volume', 'Everything you hear.', settings.masterVolume)}
            {volume('menuVolume', 'Menus', 'Music and sounds in the lobby and every tab.', settings.menuVolume ?? 1, false, 'menu')}
            {volume('matchVolume', 'Matches', 'Music and sounds from the line-up to the results.', settings.matchVolume ?? 1, false, 'match')}
            <h2>What you hear</h2>
            {toggle('sfx', 'Sound effects', 'Orders, fills, trade tiers and match moments. Trade cues follow trade quality, never market direction.', 'sfx')}
            <Opt title="Music" note="Plays in the menus and during matches."><input type="checkbox" checked={settings.music ?? true} onChange={(e) => set('music', e.target.checked)} data-testid="music" /></Opt>
            {volume('musicVolume', 'Music volume', 'The balance between music and sound effects.', settings.musicVolume ?? 0.35, settings.music === false)}
            {volume('wireVolume', 'Market Wire', 'The one neutral cue for every news story.', settings.wireVolume)}
          </>}
          {section === 'online' && extra}
          {section === 'market' && <MarketDataPanel settings={settings} setSettings={setSettings} />}
          {section === 'device' && <>
            <h2>About</h2>
            <Opt title="Version" note="Paper trading only: no real money, exchange accounts or wallets."><b className="mono">{__APP_VERSION__}{desktop ? `, desktop (${window.nullDesktop!.platform})` : ', browser'}</b></Opt>
            {ending && <Opt title="Your last match ending" note="If the bank safe didn't play, this line says why."><span>{endingLine(ending)}</span></Opt>}
            <p className="set-note">Synthetic sessions use simulated prices and fictional news. Historical sessions replay genuine Binance spot data with estimated execution. Offline opponents and friends are simulated.</p>
            {!desktop && <p className="set-note">Running in a browser. Window management (multi-monitor, saved layouts) needs the desktop app.</p>}
            {(has.discord || has.crash) && <h2>Discord and crash reports</h2>}
            {has.discord && <Opt title="Show NULL on Discord" note="Your Discord profile shows that you are playing NULL and which part of the game is open. Never your money or your opponents."><input type="checkbox" checked={settings.discordStatus !== false} onChange={(e) => set('discordStatus', e.target.checked)} data-testid="discord-status" /></Opt>}
            {has.crash && <Opt title="Send crash reports" note="When NULL breaks, send the error, the version and your Windows version to the NULL team through Sentry. No name, no screenshot, nothing you typed."><input type="checkbox" checked={settings.crashReports === true} onChange={(e) => set('crashReports', e.target.checked)} data-testid="crash-reports" /></Opt>}
            <h2>Saved data</h2>
            <Opt title="Startup sequence" note="Play the full opening again next time you launch NULL."><button className="btn" onClick={() => set('hasLaunchedBefore', false)} disabled={!settings.hasLaunchedBefore}>{settings.hasLaunchedBefore ? 'Replay next launch' : 'Will play next launch'}</button></Opt>
            <Opt title="Reset profile" note={sure ? 'This deletes your rank, history and rewards on this device. It cannot be undone.' : 'Deletes your rank, history and rewards on this device.'}>
              {sure ? <span className="set-two"><button className="btn danger" onClick={() => { onResetProfile(); setSure(false); }}>Yes, reset it</button><button className="btn" onClick={() => setSure(false)}>Keep it</button></span> : <button className="btn danger" onClick={() => setSure(true)}>Reset profile</button>}</Opt>
          </>}
        </div></div>
      </div>
    </div>
  );
}

function Opt({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <label className="set-opt"><span><b>{title}</b>{note && <span>{note}</span>}</span><span className="set-ctl">{children}</span></label>;
}
