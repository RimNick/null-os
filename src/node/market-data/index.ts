/**
 * Node-side market data services (Electron main process, CLI tools, tests).
 * NEVER imported by the renderer bundle: it needs network and disk access.
 */
export { HttpClient, HttpError, mapLimit, type FetchLike } from './http';
export { DiskCache } from './cache';
export { BinancePublicDataProvider, ChecksumMismatchError, concatSeries } from './binance';
export { CoinGeckoMetadataProvider, resolveFromSnapshot, normaliseTicker } from './coingecko';
export { PackStore, newPackId, type PackSummary } from './packs';
export { prepareHistoricalPack, resolveWindow, type PrepareOptions, type WindowRequest } from './prepare';
export { readZip, writeZip, sha256Hex, crc32 } from './zip';
