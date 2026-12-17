import { useCallback, useEffect, useState } from 'react';
import type { Settings } from '../state/settings';
import { EXCLUSION_LABELS, formatBytes, historicalAvailable } from '../data/historical';

type Status = Awaited<ReturnType<NullDataBridge['status']>>;
const CAPS: Array<{ v: number | null; label: string }> = [
  { v: 50, label: '50 assets' }, { v: 100, label: '100 assets' }, { v: 150, label: '150 assets' }, { v: 250, label: '250 assets' }, { v: 400, label: '400 assets' }, { v: null, label: 'Every eligible asset' },
];
const STAGE: Record<NullDataProgress['stage'], string> = {
  discover: 'Discovering trading pairs', download: 'Downloading and verifying', verify: 'Verifying', parse: 'Reading', build: 'Synchronising assets', write: 'Saving pack', done: 'Done',
};

/**
 * Settings > Market data. Chooses the market source for local matches and manages
 * offline historical packs (desktop app only; download + checksum checks run in the main process).
 */
export function MarketDataPanel({ settings, setSettings }: { settings: Settings; setSettings: (s: Settings) => void }) {
  const available = historicalAvailable();
  const [status, setStatus] = useState<Status | null>(null);
  const [progress, setProgress] = useState<NullDataProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [pickDate, setPickDate] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('14:00');

  const refresh = useCallback(async () => {
    if (!window.nullData) return;
    try { setStatus(await window.nullData.status()); } catch (e) { setMessage((e as Error).message); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => (window.nullData ? window.nullData.onProgress(setProgress) : undefined), []);

  const set = (patch: Partial<Settings>) => setSettings({ ...settings, ...patch });
  const packs = status?.packs ?? [];
  const selected = packs.find((p) => p.id === settings.historicalPackId) ?? null;

  const prepare = async () => {
    if (!window.nullData) return;
    setBusy(true); setMessage(null); setProgress(null);
    try {
      const r = await window.nullData.prepare({ maxAssets: settings.historicalMaxAssets, ...(pickDate && date ? { date, time } : {}) });
      const ex = Object.entries(r.excluded).filter(([k]) => k !== 'duplicate_base' && k !== 'not_listed_on_date').map(([k, n]) => `${EXCLUSION_LABELS[k] ?? k}: ${n}`).join(' · ');
      setMessage(`Pack ready: ${r.summary.assets} assets synchronised (${r.discovered} eligible pairs found${r.chosenDate ? '' : ', date hidden'}). ${ex ? `Excluded: ${ex}.` : ''}`);
      set({ historicalPackId: r.summary.id, marketSource: 'historical' });
    } catch (e) {
      setMessage(`Preparation stopped: ${(e as Error).message}`);
    } finally {
      setBusy(false);
      void refresh();
    }
  };

  if (!available) {
    return (
      <section className="panel pad market-data">
        <h3 className="caps faint">Market data</h3>
        <div className="set-row"><span>Market source</span><b>Synthetic practice</b></div>
        <p className="faint">Historical market data (Binance Public Data) needs the NULL desktop app, which downloads, verifies and caches it. <span className="tag na">Unavailable in browser</span></p>
      </section>
    );
  }

  return (
    <section className="panel pad market-data" data-testid="market-data">
      <h3 className="caps faint">Market data</h3>
      <div className="set-row"><span>Market source for local matches</span>
        <div className="seg" role="radiogroup" aria-label="Market source">
          <button className={settings.marketSource === 'synthetic' ? 'on' : ''} onClick={() => set({ marketSource: 'synthetic' })}>Synthetic practice</button>
          <button className={settings.marketSource === 'historical' ? 'on' : ''} disabled={!selected} title={selected ? '' : 'Prepare a historical pack first'} onClick={() => set({ marketSource: 'historical' })}>Historical</button>
        </div>
      </div>
      <p className="faint">
        <span className="tag sim">Synthetic</span> generated prices and fictional news for practice.{' '}
        <span className="tag hist">Historical</span> genuine Binance spot prices and volumes (1-second candles), every asset on the same hidden date, replayed at the match's acceleration. Fills, spreads and liquidity are estimated: there is no historical order book. No news is shown.
      </p>

      <div className="md-packs">
        {packs.length === 0 && <div className="faint">No historical packs prepared yet.</div>}
        {packs.map((p) => (
          <div key={p.id} className={`md-pack ${p.id === settings.historicalPackId ? 'on' : ''}`}>
            <div>
              <b className="mono">Pack {p.id}</b> <span className="faint">· {p.assets} assets · {p.sessionMinutes} min session + {p.historyMinutes} min history · {p.tickSeconds}s ticks · {formatBytes(p.bytes)}</span>
              <div className="faint">{p.providerName} {p.market} · {p.played ? 'played (date revealed in results)' : 'date hidden'}</div>
            </div>
            <div className="md-pack-btns">
              <button className="btn small" disabled={p.id === settings.historicalPackId} onClick={() => set({ historicalPackId: p.id, marketSource: 'historical' })}>{p.id === settings.historicalPackId ? 'Selected' : 'Use'}</button>
              <button className="btn small danger" disabled={busy} onClick={async () => { await window.nullData!.remove(p.id); if (p.id === settings.historicalPackId) set({ historicalPackId: null, marketSource: 'synthetic' }); void refresh(); }}>Delete</button>
            </div>
          </div>
        ))}
      </div>

      <h4 className="caps faint">Prepare a historical session</h4>
      <label className="set-row"><span>Assets</span>
        <select value={settings.historicalMaxAssets ?? 'all'} onChange={(e) => set({ historicalMaxAssets: e.target.value === 'all' ? null : Number(e.target.value) })} disabled={busy}>
          {CAPS.map((c) => <option key={c.label} value={c.v ?? 'all'}>{c.label}</option>)}
        </select></label>
      <label className="set-row"><span>Choose the date myself (practice only: you will know the outcome)</span>
        <input type="checkbox" checked={pickDate} onChange={(e) => setPickDate(e.target.checked)} disabled={busy} /></label>
      {pickDate && (
        <div className="set-row"><span>Session open (UTC)</span>
          <span><input type="date" value={date} min="2021-01-01" onChange={(e) => setDate(e.target.value)} disabled={busy} /> <input type="time" step={300} value={time} onChange={(e) => setTime(e.target.value)} disabled={busy} /></span>
        </div>
      )}
      <div className="set-row">
        <span className="faint">Every 1-second archive is checked against Binance's SHA-256 checksum and cached for offline play. Expect about 1–2 MB per asset.</span>
        {busy
          ? <button className="btn small" onClick={() => void window.nullData!.cancel()}>Cancel</button>
          : <button className="btn small primary" onClick={() => void prepare()} disabled={pickDate && !date} data-testid="prepare-pack">Download and prepare</button>}
      </div>
      {busy && progress && (
        <div className="md-progress" aria-live="polite">
          <div className="faint">{STAGE[progress.stage]} · {progress.done}/{progress.total}{progress.message && progress.stage !== 'discover' ? ` · ${progress.message}` : ''}</div>
          <div className="loading-bar static"><div style={{ width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%` }} /></div>
        </div>
      )}
      {message && <p className="dim">{message}</p>}

      <div className="set-row"><span>Local cache {status ? `· ${formatBytes(status.cacheBytes)} (raw archives ${formatBytes(status.rawBytes)})` : ''}</span>
        <button className="btn small" disabled={busy} onClick={async () => { await window.nullData!.clearRaw(); void refresh(); }}>Clear raw archives</button></div>
      <p className="faint">Prepared packs keep working offline after raw archives are cleared.</p>
      <p className="faint small-note">Historical market data: Binance Vision (data.binance.vision), licensed CC BY-NC-SA 4.0 for non-commercial use. Asset names and sectors may come from CoinGecko. NULL is not affiliated with or endorsed by Binance or CoinGecko. Paper trading only: no exchange account, API key or wallet is used.</p>
    </section>
  );
}
