/**
 * Binance Public Data layout (https://github.com/binance/binance-public-data):
 *   data/spot/daily/klines/<SYMBOL>/<INTERVAL>/<SYMBOL>-<INTERVAL>-<YYYY-MM-DD>.zip (+ .CHECKSUM)
 *   data/spot/daily/aggTrades/<SYMBOL>/<SYMBOL>-aggTrades-<YYYY-MM-DD>.zip (+ .CHECKSUM)
 */
export const BINANCE_DOWNLOAD_BASES = [
  'https://data.binance.vision',
  // The S3 bucket behind data.binance.vision. Binance's own listing page reads it; used as fallback.
  'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision',
];
/** Bucket listing endpoint (S3 ListObjects XML), as used by the data.binance.vision index page. */
export const BINANCE_LISTING_BASE = 'https://s3-ap-northeast-1.amazonaws.com/data.binance.vision';

export type BinanceDataset = 'klines-1s' | 'aggTrades';

export function utcDate(ms: number) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Every UTC date (YYYY-MM-DD) touched by [startMs, endMs). */
export function datesInWindow(startMs: number, endMs: number): string[] {
  const out: string[] = [];
  const day = 86_400_000;
  for (let d = Math.floor(startMs / day) * day; d < endMs; d += day) out.push(utcDate(d));
  return out;
}

export function dailyKey(dataset: BinanceDataset, symbol: string, date: string) {
  return dataset === 'klines-1s'
    ? `data/spot/daily/klines/${symbol}/1s/${symbol}-1s-${date}.zip`
    : `data/spot/daily/aggTrades/${symbol}/${symbol}-aggTrades-${date}.zip`;
}

export function symbolsPrefix(dataset: BinanceDataset) {
  return dataset === 'klines-1s' ? 'data/spot/daily/klines/' : 'data/spot/daily/aggTrades/';
}

/** Parse an S3 ListBucketResult (XML) without a DOM. */
export function parseS3Listing(xml: string): { keys: Array<{ key: string; size: number }>; prefixes: string[]; truncated: boolean; nextMarker: string | null } {
  const keys: Array<{ key: string; size: number }> = [];
  const re = /<Contents>([\s\S]*?)<\/Contents>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const k = /<Key>([^<]*)<\/Key>/.exec(m[1]);
    const s = /<Size>(\d+)<\/Size>/.exec(m[1]);
    if (k) keys.push({ key: decodeXml(k[1]), size: s ? Number(s[1]) : 0 });
  }
  const prefixes: string[] = [];
  const pre = /<CommonPrefixes>\s*<Prefix>([^<]*)<\/Prefix>\s*<\/CommonPrefixes>/g;
  while ((m = pre.exec(xml))) prefixes.push(decodeXml(m[1]));
  const truncated = /<IsTruncated>true<\/IsTruncated>/.test(xml);
  const nm = /<NextMarker>([^<]*)<\/NextMarker>/.exec(xml);
  const nextMarker = nm ? decodeXml(nm[1]) : truncated ? (prefixes[prefixes.length - 1] ?? keys[keys.length - 1]?.key ?? null) : null;
  return { keys, prefixes, truncated, nextMarker };
}

function decodeXml(s: string) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
