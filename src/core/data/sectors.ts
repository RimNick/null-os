import { ASSET_SPECS, type Sector } from '../market/assets';
import type { AssetMetadata } from './types';

/**
 * Curated, offline fallback for names and sectors (metadata only, never prices).
 * Used when CoinGecko is unavailable or does not classify an asset. Sector labels
 * are editorial game categories, not financial classifications.
 */
const EXTRA: Array<[string, string, Sector]> = [
  ['EOS', 'EOS', 'Layer 1'], ['XTZ', 'Tezos', 'Layer 1'], ['NEO', 'Neo', 'Layer 1'], ['IOTA', 'IOTA', 'Layer 1'], ['XMR', 'Monero', 'Major'],
  ['ZEC', 'Zcash', 'Layer 1'], ['DASH', 'Dash', 'Layer 1'], ['VET', 'VeChain', 'Layer 1'], ['THETA', 'Theta Network', 'Infrastructure'], ['ONE', 'Harmony', 'Layer 1'],
  ['ZIL', 'Zilliqa', 'Layer 1'], ['QTUM', 'Qtum', 'Layer 1'], ['WAVES', 'Waves', 'Layer 1'], ['KAVA', 'Kava', 'Layer 1'], ['ROSE', 'Oasis', 'Layer 1'],
  ['CELO', 'Celo', 'Layer 1'], ['FLOW', 'Flow', 'Layer 1'], ['MINA', 'Mina', 'Layer 1'], ['CFX', 'Conflux', 'Layer 1'], ['IOTX', 'IoTeX', 'Infrastructure'],
  ['KSM', 'Kusama', 'Layer 1'], ['ASTR', 'Astar', 'Layer 1'], ['GLMR', 'Moonbeam', 'Layer 1'], ['S', 'Sonic', 'Layer 1'], ['BERA', 'Berachain', 'Layer 1'],
  ['HYPE', 'Hyperliquid', 'DeFi'], ['POL', 'Polygon', 'Layer 2'], ['LRC', 'Loopring', 'Layer 2'], ['SKL', 'SKALE', 'Layer 2'], ['CELR', 'Celer Network', 'Layer 2'],
  ['MANTA', 'Manta Network', 'Layer 2'], ['SCR', 'Scroll', 'Layer 2'], ['CAKE', 'PancakeSwap', 'DeFi'], ['YFI', 'yearn.finance', 'DeFi'], ['BAL', 'Balancer', 'DeFi'],
  ['LQTY', 'Liquity', 'DeFi'], ['FXS', 'Frax Share', 'DeFi'], ['CVX', 'Convex Finance', 'DeFi'], ['RUNE', 'THORChain', 'DeFi'], ['OSMO', 'Osmosis', 'DeFi'],
  ['JTO', 'Jito', 'DeFi'], ['ETHFI', 'ether.fi', 'DeFi'], ['EIGEN', 'EigenLayer', 'Infrastructure'], ['REZ', 'Renzo', 'DeFi'], ['ORCA', 'Orca', 'DeFi'],
  ['JOE', 'JOE', 'DeFi'], ['UMA', 'UMA', 'DeFi'], ['BAKE', 'BakeryToken', 'DeFi'], ['ALPHA', 'Alpha Venture DAO', 'DeFi'], ['PERP', 'Perpetual Protocol', 'DeFi'],
  ['KNC', 'Kyber Network', 'DeFi'], ['ZRX', '0x Protocol', 'DeFi'], ['BNT', 'Bancor', 'DeFi'], ['REN', 'Ren', 'DeFi'], ['SSV', 'SSV Network', 'Infrastructure'],
  ['MORPHO', 'Morpho', 'DeFi'], ['USUAL', 'Usual', 'DeFi'], ['EUL', 'Euler', 'DeFi'], ['PUMP', 'Pump.fun', 'Meme'], ['TRUMP', 'Official Trump', 'Meme'],
  ['1000SATS', 'SATS', 'Meme'], ['ORDI', 'ORDI', 'Meme'], ['PEOPLE', 'ConstitutionDAO', 'Meme'], ['MEME', 'Memecoin', 'Meme'], ['NEIRO', 'Neiro', 'Meme'],
  ['PNUT', 'Peanut the Squirrel', 'Meme'], ['ACT', 'Act I: The AI Prophecy', 'Meme'], ['BANANA', 'Banana Gun', 'Meme'], ['DOGS', 'DOGS', 'Meme'], ['NOT', 'Notcoin', 'Meme'],
  ['1000CAT', 'Simon\'s Cat', 'Meme'], ['BABYDOGE', 'Baby Doge Coin', 'Meme'], ['1MBABYDOGE', 'Baby Doge Coin', 'Meme'], ['1000CHEEMS', 'Cheems', 'Meme'], ['PENGU', 'Pudgy Penguins', 'Meme'],
  ['BROCCOLI714', 'Broccoli', 'Meme'], ['TST', 'Test', 'Meme'], ['MUBARAK', 'Mubarak', 'Meme'], ['LUNC', 'Terra Classic', 'Meme'], ['LUNA', 'Terra', 'Layer 1'],
  ['VIRTUAL', 'Virtuals Protocol', 'AI & Compute'], ['AI16Z', 'ai16z', 'AI & Compute'], ['AIXBT', 'aixbt', 'AI & Compute'], ['PHB', 'Phoenix', 'AI & Compute'], ['CTXC', 'Cortex', 'AI & Compute'],
  ['NMR', 'Numeraire', 'AI & Compute'], ['RENDER', 'Render', 'AI & Compute'], ['GLM', 'Golem', 'AI & Compute'], ['IQ', 'IQ', 'AI & Compute'], ['COOKIE', 'Cookie DAO', 'AI & Compute'],
  ['ENJ', 'Enjin Coin', 'Gaming'], ['CHZ', 'Chiliz', 'Gaming'], ['ALICE', 'My Neighbor Alice', 'Gaming'], ['GMT', 'STEPN', 'Gaming'], ['MAGIC', 'Treasure', 'Gaming'],
  ['APE', 'ApeCoin', 'Gaming'], ['RONIN', 'Ronin', 'Gaming'], ['PORTAL', 'Portal', 'Gaming'], ['VOXEL', 'Voxies', 'Gaming'], ['HIGH', 'Highstreet', 'Gaming'],
  ['TLM', 'Alien Worlds', 'Gaming'], ['SLP', 'Smooth Love Potion', 'Gaming'], ['WAXP', 'WAX', 'Gaming'], ['SUPER', 'SuperVerse', 'Gaming'], ['ACE', 'Fusionist', 'Gaming'],
  ['XAI', 'Xai', 'Gaming'], ['NFP', 'NFPrompt', 'Gaming'], ['HMSTR', 'Hamster Kombat', 'Gaming'], ['CATI', 'Catizen', 'Gaming'], ['BIGTIME', 'Big Time', 'Gaming'],
  ['STORJ', 'Storj', 'Infrastructure'], ['ANKR', 'Ankr', 'Infrastructure'], ['HNT', 'Helium', 'Infrastructure'], ['ENS', 'Ethereum Name Service', 'Infrastructure'], ['ICX', 'ICON', 'Layer 1'],
  ['RLC', 'iExec RLC', 'AI & Compute'], ['TRB', 'Tellor', 'Infrastructure'], ['DIA', 'DIA', 'Infrastructure'], ['ARPA', 'ARPA', 'Infrastructure'], ['SXP', 'Solar', 'Infrastructure'],
  ['AXL', 'Axelar', 'Infrastructure'], ['SAFE', 'Safe', 'Infrastructure'], ['ID', 'SPACE ID', 'Infrastructure'], ['CYBER', 'Cyber', 'Infrastructure'], ['LPT', 'Livepeer', 'Infrastructure'],
  ['MASK', 'Mask Network', 'Infrastructure'], ['CKB', 'Nervos Network', 'Layer 1'], ['RVN', 'Ravencoin', 'Layer 1'], ['ONT', 'Ontology', 'Layer 1'], ['NULS', 'NULS', 'Layer 1'],
  ['BAT', 'Basic Attention Token', 'Infrastructure'], ['HOT', 'Holo', 'Infrastructure'], ['SC', 'Siacoin', 'Infrastructure'], ['DENT', 'Dent', 'Emerging'], ['WIN', 'WINkLink', 'Emerging'],
  ['JST', 'JUST', 'DeFi'], ['SUN', 'Sun Token', 'DeFi'], ['BTT', 'BitTorrent', 'Infrastructure'], ['NEXO', 'Nexo', 'DeFi'], ['PAXG', 'PAX Gold', 'RWA'],
  ['USTC', 'TerraClassicUSD', 'Emerging'], ['RSR', 'Reserve Rights', 'RWA'], ['LISTA', 'Lista DAO', 'DeFi'], ['BB', 'BounceBit', 'DeFi'], ['IO', 'io.net', 'AI & Compute'],
  ['ZRO', 'LayerZero', 'Infrastructure'], ['ENA', 'Ethena', 'DeFi'], ['ALT', 'AltLayer', 'Infrastructure'], ['OMNI', 'Omni Network', 'Infrastructure'], ['G', 'Gravity', 'Layer 1'],
  ['MOVE', 'Movement', 'Layer 2'], ['ME', 'Magic Eden', 'Emerging'], ['VANA', 'Vana', 'AI & Compute'], ['KAIA', 'Kaia', 'Layer 1'], ['TON', 'Toncoin', 'Layer 1'],
];

const MAJORS = new Set(['BTC', 'ETH', 'BNB', 'XRP', 'LTC', 'BCH', 'XLM', 'XMR']);

export const CURATED_METADATA: Map<string, AssetMetadata> = (() => {
  const m = new Map<string, AssetMetadata>();
  for (const s of ASSET_SPECS) m.set(s.symbol, { symbol: s.symbol, name: s.name, sector: s.sector, source: 'curated' });
  for (const [symbol, name, sector] of EXTRA) if (!m.has(symbol)) m.set(symbol, { symbol, name, sector, source: 'curated' });
  return m;
})();

/**
 * Combine metadata sources. Majors keep the curated 'Major' label; otherwise the
 * supplementary provider's sector wins, then curated, then Unclassified.
 */
export function mergeMetadata(symbols: string[], supplementary: Map<string, AssetMetadata> | null): Map<string, AssetMetadata> {
  const out = new Map<string, AssetMetadata>();
  for (const sym of symbols) {
    const cur = CURATED_METADATA.get(sym);
    const sup = supplementary?.get(sym);
    const sector = MAJORS.has(sym) ? 'Major' : sup?.sector ?? cur?.sector ?? 'Unclassified';
    out.set(sym, {
      symbol: sym,
      name: sup?.name ?? cur?.name ?? sym,
      sector,
      circulatingSupply: sup?.circulatingSupply,
      source: [sup ? sup.source : null, cur ? 'curated' : null].filter(Boolean).join('+') || 'none',
    });
  }
  return out;
}
