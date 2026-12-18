import { createRng } from '../rng';

/**
 * Simulated asset universe for the development prototype.
 *
 * IMPORTANT: Symbols and names refer to real cryptocurrencies so the market
 * feels authentic, but EVERY price, volume, market cap and statistic produced
 * by this prototype is SIMULATED. No real or historical market data is used.
 * The UI must label sessions built from this universe as simulated.
 *
 * When licensed historical data is integrated, a HistoricalMarketProvider
 * replaces this module (see src/core/integration/boundary.ts).
 */
export type Sector =
  | 'Major'
  | 'Layer 1'
  | 'Layer 2'
  | 'DeFi'
  | 'Meme'
  | 'AI & Compute'
  | 'Gaming'
  | 'Infrastructure'
  | 'RWA'
  | 'Emerging'
  /** 0.3.6 multi-asset practice markets (synthetic only). */
  | 'Stocks'
  | 'Forex'
  | 'Metals'
  /** Historical sessions only: no metadata classified this asset. */
  | 'Unclassified';

export const SECTORS: Sector[] = [
  'Major', 'Layer 1', 'Layer 2', 'DeFi', 'Meme', 'AI & Compute', 'Gaming', 'Infrastructure', 'RWA', 'Emerging', 'Stocks', 'Forex', 'Metals', 'Unclassified',
];
/** Non-crypto sectors (0.3.6): only present when a synthetic universe includes stocks, forex or metals. */
export const MULTI_SECTORS: Sector[] = ['Stocks', 'Forex', 'Metals'];
/** Crypto sectors used by the synthetic simulator (it never generates Unclassified assets). Order matters for determinism. */
export const SIM_SECTORS: Sector[] = SECTORS.filter((s) => s !== 'Unclassified' && !MULTI_SECTORS.includes(s));

/** Liquidity tier: 1 = deepest market, 5 = thin microcap. */
export type LiquidityTier = 1 | 2 | 3 | 4 | 5;

export type AssetSpec = {
  symbol: string;
  name: string;
  sector: Sector;
  tier: LiquidityTier;
  /** Reference price used to seed the simulation (simulated, not a quote). */
  refPrice: number;
  /** 0.3.6: non-crypto practice assets. Absent = crypto. */
  assetClass?: 'stock' | 'forex' | 'metal';
};

export type Asset = AssetSpec & {
  /** Simulated circulating market capitalisation in USD. */
  marketCap: number;
  /** Simulated 24h volume in USD. */
  dailyVolume: number;
  /** Annualised volatility used by the generator (fraction, e.g. 0.8 = 80%). */
  annualVol: number;
  /** Base half-spread in basis points before liquidity conditions. */
  baseSpreadBps: number;
  /** Sensitivity to the market-wide factor. */
  beta: number;
  /** Sensitivity to its sector factor. */
  sectorLoading: number;
  /** Days since listing (simulated in synthetic sessions; NaN when unknown in historical sessions). */
  listingAgeDays: number;
  /** Historical sessions: quote currency of the source pair (e.g. USDT). */
  quote?: string;
};

const S = (symbol: string, name: string, sector: Sector, tier: LiquidityTier, refPrice: number): AssetSpec => ({
  symbol, name, sector, tier, refPrice,
});

export const ASSET_SPECS: AssetSpec[] = [
  S('BTC', 'Bitcoin', 'Major', 1, 64000), S('ETH', 'Ethereum', 'Major', 1, 3200), S('SOL', 'Solana', 'Layer 1', 1, 145),
  S('BNB', 'BNB', 'Major', 1, 560), S('XRP', 'XRP', 'Major', 1, 0.58), S('ADA', 'Cardano', 'Layer 1', 2, 0.45),
  S('AVAX', 'Avalanche', 'Layer 1', 2, 32), S('DOT', 'Polkadot', 'Layer 1', 2, 6.8), S('TRX', 'TRON', 'Layer 1', 2, 0.12),
  S('TON', 'Toncoin', 'Layer 1', 2, 6.2), S('NEAR', 'NEAR Protocol', 'Layer 1', 2, 5.4), S('ATOM', 'Cosmos', 'Layer 1', 2, 8.1),
  S('APT', 'Aptos', 'Layer 1', 2, 8.6), S('SUI', 'Sui', 'Layer 1', 2, 1.05), S('SEI', 'Sei', 'Layer 1', 3, 0.42),
  S('ALGO', 'Algorand', 'Layer 1', 3, 0.17), S('HBAR', 'Hedera', 'Layer 1', 2, 0.09), S('ICP', 'Internet Computer', 'Layer 1', 2, 11.5),
  S('KAS', 'Kaspa', 'Layer 1', 3, 0.14), S('EGLD', 'MultiversX', 'Layer 1', 3, 34), S('FTM', 'Fantom', 'Layer 1', 3, 0.62),
  S('INJ', 'Injective', 'Layer 1', 3, 24), S('TIA', 'Celestia', 'Infrastructure', 3, 9.2), S('XLM', 'Stellar', 'Major', 2, 0.11),
  S('LTC', 'Litecoin', 'Major', 1, 78), S('BCH', 'Bitcoin Cash', 'Major', 2, 420), S('ETC', 'Ethereum Classic', 'Layer 1', 2, 26),
  S('ARB', 'Arbitrum', 'Layer 2', 2, 1.02), S('OP', 'Optimism', 'Layer 2', 2, 2.3), S('MATIC', 'Polygon', 'Layer 2', 2, 0.72),
  S('IMX', 'Immutable', 'Layer 2', 3, 2.1), S('STRK', 'Starknet', 'Layer 2', 3, 1.2), S('MNT', 'Mantle', 'Layer 2', 3, 0.95),
  S('METIS', 'Metis', 'Layer 2', 4, 58), S('ZK', 'ZKsync', 'Layer 2', 3, 0.19), S('BLAST', 'Blast', 'Layer 2', 4, 0.021),
  S('UNI', 'Uniswap', 'DeFi', 2, 9.8), S('AAVE', 'Aave', 'DeFi', 2, 98), S('MKR', 'Maker', 'DeFi', 2, 2600),
  S('LDO', 'Lido DAO', 'DeFi', 2, 2.1), S('CRV', 'Curve DAO', 'DeFi', 3, 0.48), S('SNX', 'Synthetix', 'DeFi', 3, 2.9),
  S('COMP', 'Compound', 'DeFi', 3, 56), S('PENDLE', 'Pendle', 'DeFi', 3, 5.1), S('JUP', 'Jupiter', 'DeFi', 3, 1.1),
  S('DYDX', 'dYdX', 'DeFi', 3, 2.2), S('GMX', 'GMX', 'DeFi', 4, 31), S('SUSHI', 'SushiSwap', 'DeFi', 4, 1.15),
  S('1INCH', '1inch', 'DeFi', 4, 0.42), S('RAY', 'Raydium', 'DeFi', 3, 1.8), S('ENA', 'Ethena', 'DeFi', 3, 0.85),
  S('DOGE', 'Dogecoin', 'Meme', 1, 0.15), S('SHIB', 'Shiba Inu', 'Meme', 2, 0.000024), S('PEPE', 'Pepe', 'Meme', 2, 0.0000115),
  S('WIF', 'dogwifhat', 'Meme', 3, 2.6), S('BONK', 'Bonk', 'Meme', 3, 0.000028), S('FLOKI', 'Floki', 'Meme', 3, 0.00021),
  S('BOME', 'Book of Meme', 'Meme', 4, 0.011), S('MEW', 'cat in a dogs world', 'Meme', 4, 0.0058), S('POPCAT', 'Popcat', 'Meme', 4, 0.62),
  S('BRETT', 'Brett', 'Meme', 4, 0.14), S('TURBO', 'Turbo', 'Meme', 5, 0.0058), S('MOG', 'Mog Coin', 'Meme', 5, 0.0000016),
  S('FET', 'Fetch.ai', 'AI & Compute', 2, 1.6), S('RNDR', 'Render', 'AI & Compute', 2, 8.4), S('TAO', 'Bittensor', 'AI & Compute', 2, 410),
  S('AKT', 'Akash Network', 'AI & Compute', 3, 3.6), S('AR', 'Arweave', 'AI & Compute', 3, 32), S('WLD', 'Worldcoin', 'AI & Compute', 3, 3.1),
  S('AGIX', 'SingularityNET', 'AI & Compute', 3, 0.72), S('OCEAN', 'Ocean Protocol', 'AI & Compute', 4, 0.74), S('GRT', 'The Graph', 'AI & Compute', 3, 0.24),
  S('IO', 'io.net', 'AI & Compute', 4, 3.4), S('ARKM', 'Arkham', 'AI & Compute', 4, 1.9), S('NOS', 'Nosana', 'AI & Compute', 5, 3.2),
  S('AXS', 'Axie Infinity', 'Gaming', 3, 6.9), S('SAND', 'The Sandbox', 'Gaming', 3, 0.41), S('MANA', 'Decentraland', 'Gaming', 3, 0.43),
  S('GALA', 'Gala', 'Gaming', 3, 0.028), S('BEAM', 'Beam', 'Gaming', 4, 0.021), S('PRIME', 'Echelon Prime', 'Gaming', 4, 11.2),
  S('ILV', 'Illuvium', 'Gaming', 4, 68), S('YGG', 'Yield Guild Games', 'Gaming', 5, 0.62), S('PIXEL', 'Pixels', 'Gaming', 5, 0.31),
  S('LINK', 'Chainlink', 'Infrastructure', 1, 15.4), S('PYTH', 'Pyth Network', 'Infrastructure', 3, 0.41), S('FIL', 'Filecoin', 'Infrastructure', 2, 5.6),
  S('QNT', 'Quant', 'Infrastructure', 3, 78), S('STX', 'Stacks', 'Infrastructure', 3, 1.9), S('API3', 'API3', 'Infrastructure', 4, 2.2),
  S('BAND', 'Band Protocol', 'Infrastructure', 5, 1.4), S('W', 'Wormhole', 'Infrastructure', 4, 0.42), S('ZRO', 'LayerZero', 'Infrastructure', 3, 3.6),
  S('ONDO', 'Ondo', 'RWA', 2, 1.05), S('OM', 'MANTRA', 'RWA', 3, 1.1), S('POLYX', 'Polymesh', 'RWA', 4, 0.34),
  S('CFG', 'Centrifuge', 'RWA', 5, 0.52), S('TRU', 'TrueFi', 'RWA', 5, 0.09), S('CPOOL', 'Clearpool', 'RWA', 5, 0.16),
  S('ZETA', 'ZetaChain', 'Emerging', 4, 0.78), S('DYM', 'Dymension', 'Emerging', 4, 2.4), S('ALT', 'AltLayer', 'Emerging', 4, 0.21),
  S('PORTAL', 'Portal', 'Emerging', 5, 0.62), S('XAI', 'Xai', 'Emerging', 5, 0.38), S('AEVO', 'Aevo', 'Emerging', 5, 0.71),
  S('SAGA', 'Saga', 'Emerging', 5, 1.9), S('OMNI', 'Omni Network', 'Emerging', 5, 11.5), S('TNSR', 'Tensor', 'Emerging', 5, 0.55),
];

const TIER_PARAMS: Record<LiquidityTier, { volume: [number, number]; vol: [number, number]; spread: [number, number]; mcapToVol: [number, number]; age: [number, number] }> = {
  1: { volume: [1.5e9, 2.5e10], vol: [0.55, 0.85], spread: [0.5, 1.5], mcapToVol: [12, 30], age: [1800, 5000] },
  2: { volume: [1.5e8, 9e8], vol: [0.8, 1.2], spread: [2, 5], mcapToVol: [8, 25], age: [700, 2600] },
  3: { volume: [3e7, 1.5e8], vol: [1.0, 1.6], spread: [5, 12], mcapToVol: [6, 20], age: [300, 1500] },
  4: { volume: [6e6, 3e7], vol: [1.3, 2.0], spread: [12, 30], mcapToVol: [5, 15], age: [120, 800] },
  5: { volume: [8e5, 6e6], vol: [1.7, 2.8], spread: [30, 70], mcapToVol: [4, 12], age: [20, 400] },
};

/**
 * Stocks, forex and metals for multi-asset practice markets (0.3.6). Like the crypto list, the names are real but every
 * price is SIMULATED. They trade around the clock here (no exchange hours), move far less than crypto, and barely follow
 * the crypto market. Synthetic sessions only: historical replays are Binance crypto data.
 */
const C = (symbol: string, name: string, sector: Sector, assetClass: 'stock' | 'forex' | 'metal', refPrice: number): AssetSpec => ({ symbol, name, sector, tier: 1, refPrice, assetClass });
export const MULTI_ASSET_SPECS: AssetSpec[] = [
  C('AAPL', 'Apple', 'Stocks', 'stock', 228), C('MSFT', 'Microsoft', 'Stocks', 'stock', 432), C('NVDA', 'NVIDIA', 'Stocks', 'stock', 138),
  C('TSLA', 'Tesla', 'Stocks', 'stock', 245), C('AMZN', 'Amazon', 'Stocks', 'stock', 197), C('GOOGL', 'Alphabet', 'Stocks', 'stock', 172),
  C('META', 'Meta Platforms', 'Stocks', 'stock', 590), C('SPX', 'S&P 500 index', 'Stocks', 'stock', 5900),
  C('EURUSD', 'Euro / US dollar', 'Forex', 'forex', 1.06), C('GBPUSD', 'British pound / US dollar', 'Forex', 'forex', 1.27), C('USDJPY', 'US dollar / Japanese yen', 'Forex', 'forex', 151.2),
  C('AUDUSD', 'Australian dollar / US dollar', 'Forex', 'forex', 0.64), C('USDCAD', 'US dollar / Canadian dollar', 'Forex', 'forex', 1.41),
  C('XAU', 'Gold (troy ounce)', 'Metals', 'metal', 2650), C('XAG', 'Silver (troy ounce)', 'Metals', 'metal', 30.5), C('XPT', 'Platinum (troy ounce)', 'Metals', 'metal', 940),
];
const CLASS_PARAMS: Record<'stock' | 'forex' | 'metal', { volume: [number, number]; vol: [number, number]; spread: [number, number]; beta: [number, number]; loading: [number, number] }> = {
  stock: { volume: [4e9, 2.5e10], vol: [0.22, 0.55], spread: [0.4, 1.2], beta: [0.05, 0.25], loading: [0.6, 0.9] },
  forex: { volume: [5e10, 3e11], vol: [0.06, 0.12], spread: [0.1, 0.4], beta: [-0.05, 0.05], loading: [0.5, 0.8] },
  metal: { volume: [1e10, 6e10], vol: [0.13, 0.3], spread: [0.3, 1.0], beta: [-0.1, 0.1], loading: [0.6, 0.9] },
};

/** Coin sets for custom lobbies (0.3.6). */
export type CoinSet = 'all' | 'majors' | 'large' | 'small';
export function universeFor(o: { multiAsset?: boolean; coinSet?: CoinSet } = {}): Asset[] {
  const set = o.coinSet ?? 'all';
  const crypto = ASSET_SPECS.filter((a) => set === 'all' || (set === 'majors' ? a.sector === 'Major' || a.tier === 1 : set === 'large' ? a.tier <= 2 : a.tier >= 3));
  return buildUniverse(o.multiAsset ? [...crypto, ...MULTI_ASSET_SPECS] : crypto);
}

/** Build the full simulated universe. Deterministic: the same universe for every player. */
export function buildUniverse(specs: AssetSpec[] = ASSET_SPECS): Asset[] {
  return specs.map((spec) => {
    const r = createRng(`asset:${spec.symbol}`);
    if (spec.assetClass) {
      const c = CLASS_PARAMS[spec.assetClass];
      const dailyVolume = r.range(c.volume[0], c.volume[1]);
      return { ...spec, dailyVolume, marketCap: dailyVolume * r.range(20, 60), annualVol: r.range(c.vol[0], c.vol[1]), baseSpreadBps: r.range(c.spread[0], c.spread[1]),
        beta: r.range(c.beta[0], c.beta[1]), sectorLoading: r.range(c.loading[0], c.loading[1]), listingAgeDays: Math.round(r.range(4000, 12000)) };
    }
    const p = TIER_PARAMS[spec.tier];
    const dailyVolume = r.range(p.volume[0], p.volume[1]) * (spec.symbol === 'BTC' ? 1.6 : spec.symbol === 'ETH' ? 1.2 : 1);
    return {
      ...spec,
      dailyVolume,
      marketCap: dailyVolume * r.range(p.mcapToVol[0], p.mcapToVol[1]),
      annualVol: r.range(p.vol[0], p.vol[1]),
      baseSpreadBps: r.range(p.spread[0], p.spread[1]),
      beta: spec.sector === 'Major' ? r.range(0.85, 1.05) : r.range(0.4, 1.4),
      sectorLoading: spec.sector === 'Major' ? r.range(0.2, 0.4) : r.range(0.5, 1.0),
      listingAgeDays: Math.round(r.range(p.age[0], p.age[1])),
    };
  });
}
