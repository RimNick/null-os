# Market data providers and historical sessions

Status: **implemented in 0.3.0** (local/desktop). Server streaming for ranked play is **not implemented** (see Limitations).

## Approved requirements (from the owner, 2026-12-16)
Binance Public Data as the primary historical provider; genuine spot data; 1-second candles and aggregated trades where available;
8× acceleration, configurable; standard 15-minute matches; every asset synchronised to the same historical period; automatic pair
discovery; hundreds of assets (≈660 aspirational, not a limit); crashes, rallies, volatility and volume preserved; no future data in
competitive matches; offline cache; checksum verification; correct timestamps, missing data and unavailable pairs; realistic simulated
fees/spreads/liquidity/slippage, never presented as historical order-book data; historical clearly distinguished from synthetic practice;
modular providers; CoinGecko as supplementary metadata; verify licensing before public deployment; paper trading only.

## Architecture
```
            ┌──────────────── Node / Electron main process (network + disk) ────────────────┐
 Binance    │ BinancePublicDataProvider ──► HttpClient (polite, retries, base fallback)        │
 archive ──►│   discover(window)  : list symbols → eligibility → per-date availability          │
            │   loadSeries(...)   : download → SHA-256 vs .CHECKSUM → cache → unzip → parse     │
 CoinGecko ►│ CoinGeckoMetadataProvider (names, sectors, supply; cached; optional)             │
            │ prepareHistoricalPack → buildTape (core) → PackStore (gzip + sha256 + seal)       │
            └────────────────────────────────┬──────────────────────────────────────────────────┘
                                             │ IPC: verified tape bytes (no date)
            ┌──────────────── NULL Core (pure TS, renderer) ─────┴────────────────────────────┐
            │ decodeTape → HistoricalMarketSession ──implements── MarketSession ◄── SimulatedMarketSession
            │                      │ (sealed reader: reads above the revealed tick throw)       │
            │ LocalMatch / PaperAccount / bots / scoring: unchanged API, provider-agnostic       │
            └─────────────────────────────────────────────────────────────────────────────────┘
```
Files: `src/core/data/*` (types, Binance CSV/symbol/path parsing, tape builder + binary format, sealed reader, curated metadata),
`src/core/market/marketSession.ts` (shared contract), `src/core/market/historical.ts` (replay + execution estimates),
`src/node/market-data/*` (provider, HTTP, zip, cache, CoinGecko, pack store, prepare), `desktop/main.cjs` (IPC), `scripts/market-data.ts` (CLI).

### Adding another exchange or data provider
Implement `MarketDataProvider` (`src/core/data/types.ts`): `discover(window)` returns instruments + exclusions, `loadSeries()` returns
genuine 1-second `SecondSeries`. Everything after that (synchronisation, pack format, replay, execution model, UI labels, scoring) is
shared. Nothing in the trading engine changes. Metadata sources implement `MetadataProvider`.

## Binance Public Data specifics
- Source: `data/spot/daily/klines/<SYM>/1s/<SYM>-1s-<date>.zip` (+ `.CHECKSUM`). If a 1s archive is missing for a date, the provider
  rebuilds genuine 1-second bars from `data/spot/daily/aggTrades/...` (bar order follows the aggregate trade id, taker side from
  `is_buyer_maker`). Live check: for ARBUSDT on 2025-10-10, 37,715 seconds compared, closes identical in 100%, volume difference ~1e-16.
- Download host `https://data.binance.vision`, falling back to its S3 bucket endpoint `https://s3-ap-northeast-1.amazonaws.com/data.binance.vision`
  (the same bucket Binance's own index page lists). Discovery uses the bucket's ListObjects API.
- Timestamps: spot files use **milliseconds before 2025-01-01 and microseconds from 2025-01-01**. Units are detected per value
  (s/ms/µs/ns), so headers, mixed files and windows spanning the change parse correctly.
- Missing data: Binance 1s files already contain zero-volume rows for quiet seconds. Seconds with no row at all (outages, aggTrades
  fallback) are carried forward at the last genuine close with zero volume and flagged; nothing is interpolated.
- Invalid rows (non-numeric, non-positive, high < low, close outside range) are dropped and counted; duplicates keep the last row;
  out-of-order rows are sorted. Counts are kept per asset.
- Checksums: every archive is verified against Binance's SHA-256 `.CHECKSUM`; a mismatch is retried once, then the asset is excluded with
  reason `checksum_mismatch`. Cached archives are re-verified on every read; a damaged cache entry is re-downloaded.
- Packs: tapes are SHA-256 checked on every load (`PackStore.loadBytes`); a tampered or truncated pack is refused.

## Eligibility (automatic, no hardcoded coin list)
1. List every spot symbol in the archive (≈3,000).
2. Keep pairs quoted in USDT, then FDUSD, USDC, BUSD (priority order; one pair per base asset).
3. Exclude leveraged tokens (BTCUP, ETHDOWN… only for the real leveraged-token underlyings, so JUP is kept), stablecoins/fiat bases,
   wrapped/staked copies (WBTC, WBETH, BNSOL…).
4. Keep a base only if an archive exists for every UTC day the window touches. Delisted pairs that traded on that date are included
   (no survivorship bias); pairs not yet listed are excluded.
5. While building the tape: exclude assets with no price before session open (listing during the window) or fewer than 20 genuine trades
   in the session.
6. Optional asset cap: pre-ranked by the **previous day's** archive size, then cut by **pre-session** quote volume. The session day's
   future activity never influences which assets are offered.
Every exclusion is recorded with a reason (`Exclusion`), shown in counts after preparation and stored in the pack's seal.
Live result for 2025-10-10: **414 eligible assets**, including majors, altcoins, meme coins (PEPE, BONK, WIF, 1000SATS, TURBO…),
DeFi and small speculative listings.

## Session timing
Standard match: 15:00 real time × 8 = **2 market hours**, plus 3 hours of visible pre-session history (configurable:
`DEFAULT_HISTORICAL_DATA`). Source resolution is 1 second; packs store 5-second ticks by default (each tick is the exact OHLCV
aggregate of its five genuine 1s bars) to keep 400-asset packs small. `tickSeconds: 1` is supported. Acceleration and match length
come from the existing presets (`MATCH_LENGTH_PRESETS`); a pack shorter than a preset needs is refused with a clear message.

## Future-data protection
- The tape is captured in a closure; the session reads it only through a sealed reader that **throws** for any tick above the revealed
  index. No property of the session exposes the tape (tested by scanning the object graph).
- Asset statistics fixed at session open (tier, daily volume, volatility, beta, opening spread) use pre-session ticks only (tested:
  sessions that differ only after open produce identical assets, quotes and stats at open).
- The calendar date is **sealed**: the public pack header has the time of day only; the UI shows the genuine UTC time of day on a placeholder
  date, labelled "date hidden". The real date is revealed by the main process only when the results screen asks for it after settlement.
- No news is shown in historical sessions: there is no licensed historical news feed, and fictional headlines are never attached to genuine moves.
- **Limitation:** prices themselves can hint at the period (BTC at 117k → 2025). Masking options (price normalisation, rotating
  sessions) are a pending product decision. On a player's own PC, memory inspection is always possible; ranked play needs server
  streaming of revealed ticks only (`MatchAuthority`), which is not built yet.

## Execution model for historical sessions (ESTIMATED, not order-book data)
Binance Public Data has no historical order book, so execution conditions are modelled from genuine data and labelled
"Estimated fills" in the match header, order entry and results.
- Half-spread = max(half a tick, 8 bps / √(daily USD volume in $M), 0.5 bps) + 0.35 × recent RMS 5-second return (bps);
  ×1.5 when no trades for 1 minute; capped at 150 bps. Widens automatically in crashes and in thin markets.
- Depth within 1% = 1% of blended daily USD volume (50% pre-session daily, 50% trailing hour ×24) / (1 + RMS/25 bps).
- Slippage: the existing square-root impact model on that depth; orders above 8× depth fill partially.
- Limit orders: fill at the limit when the touch crosses, capped at 20% of the tick's **genuine** traded volume.
- Fees: 0.1% maker and taker (Binance spot regular tier without BNB discount).
All values are **proposed** balancing defaults in `DEFAULT_HISTORICAL_EXECUTION` / `HISTORICAL_FEES`.

## CoinGecko (supplementary)
Names, sector classification (CoinGecko categories mapped to NULL sectors) and circulating supply, cached 7 days, keyless by default
(`COINGECKO_API_KEY` env for a Demo key). Majors keep the curated "Major" label; otherwise CoinGecko, then a curated list of 255
assets, then "Unclassified". Supply is **current**, so market cap for a past session is shown as "est.". Binance multiplier tickers
(1000SATS, 1MBABYDOGE) are normalised. **Not verified live**: api.coingecko.com is blocked in the development sandbox; the code path is
tested with fixtures and the category ids should be confirmed against `/coins/categories/list`.

## Coverage
≈414 eligible spot assets on a late-2025 date; fewer on older dates. Binance alone will not reach ≈660 assets on one date; reaching the
aspirational target needs additional providers through the same interface.

## Licensing (checked 2026-12-16; NOT legal advice)
- **Binance Vision Dataset Terms v1.0 (updated 26 Aug 2026)** (`data.binance.vision/Binance_Vision-Terms_of_Use.pdf`): data licensed
  **CC BY-NC-SA 4.0**; commercial use **excluded** and requires a written enterprise data licence (data.licensing@binance.com); no hosting
  or commercial exploitation of derivative historical feeds; attribution to Binance Vision; derivatives under the same licence; Binance
  names/trademarks may not be used to market consumer software or imply endorsement; respect rate limits.
- The repository `binance/binance-public-data` code is MIT; the data terms above govern the data.
- CoinGecko API terms: attribution required; commercial use generally needs a paid plan. Review before launch.
- Consequence: development and personal non-commercial testing fit the terms. **A public or commercial NULL release, a NULL Cloud
  server that streams Binance data, and any marketing that names Binance all need a Binance commercial licence (or another provider)
  first.** In-app attribution is shown in Settings and on historical results.

## Commands
```
npm run data -- discover --open 2025-10-10T20:00         # eligible pairs for a window (no downloads)
npm run data -- prepare --open 2025-10-10T20:00 --max 80 # build a pack (date known: tooling/practice)
npm run data -- prepare --random --max 150               # random hidden date
npm run data -- list | reveal <packId>
npm run validate:engine -- 24 --pack .market-data        # invariant validation on a historical pack
NULL_LIVE_DATA=1 npx vitest run tests/live-binance.test.ts
xvfb-run -a node scripts/smoke-historical.mjs .market-data /tmp/hist-shots   # desktop end-to-end
```
Desktop: Settings → Market data → choose an asset count → Download and prepare → Historical. Cache: `%APPDATA%\NULL\market-data`.

## Pending decisions
1. Commercial data licence (Binance) or alternative provider before any public deployment.
2. Price masking / session rotation for ranked play to reduce recognition.
3. Asset-count default (150 proposed) versus download size (≈1–2 MB per asset per day; the 97 most active archives for 10 Oct 2025 were 144 MB).
4. Whether new listings during a session should become tradable mid-match (currently excluded).
5. Execution-model calibration against real order-book snapshots (would need a licensed depth source).
