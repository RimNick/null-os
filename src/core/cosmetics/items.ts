/** Emblems, banners and the achievements that unlock them (moved from the client in 0.3.32 so the server can list them). */
export type EmblemId = 'twin-slash' | 'monolith' | 'candle-crown' | 'orbit' | 'ledger' | 'apex';
export type BannerId = 'obsidian' | 'verdant' | 'ember' | 'aurora' | 'meridian';

export type AchievementDef = { id: string; name: string; description: string; icon: 'trophy' | 'shield' | 'bolt' | 'candle' | 'crown' | 'eye' };
export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_match', name: 'First Session', description: 'Complete your first match.', icon: 'candle' },
  { id: 'first_profit', name: 'In the Green', description: 'Close a profitable trade.', icon: 'bolt' },
  { id: 'victory', name: 'Victor', description: 'Win a match.', icon: 'trophy' },
  { id: 'top_lobby', name: 'Top of the Lobby', description: 'Finish first among all competitors.', icon: 'crown' },
  { id: 'amethyst_trade', name: 'Measured Edge', description: 'Earn an amethyst-tier trade.', icon: 'eye' },
  { id: 'gold_trade', name: 'Golden Execution', description: 'Earn a gold-tier trade.', icon: 'trophy' },
  { id: 'capital_keeper', name: 'Capital Keeper', description: 'Finish with under 2% drawdown while actively invested.', icon: 'shield' },
  { id: 'protected', name: 'Safety Net', description: 'Close five trades with protective orders in one match.', icon: 'shield' },
  // 0.3.6
  { id: 'streak_3', name: 'On a Roll', description: 'Win three matches in a row.', icon: 'bolt' },
  { id: 'blitz_win', name: 'Lightning Round', description: 'Win a Blitz match.', icon: 'bolt' },
  { id: 'duel_win', name: 'Head to Head', description: 'Win a 1v1.', icon: 'crown' },
  { id: 'team_win', name: 'Shared Victory', description: 'Win a team match (2v2, Duo, Trio or 5v5).', icon: 'trophy' },
  { id: 'historical_match', name: 'Time Traveller', description: 'Finish a match on a real historical market.', icon: 'eye' },
  { id: 'comeback', name: 'Comeback', description: 'Win after being down more than 3%.', icon: 'shield' },
  { id: 'bank_5k', name: 'Vault', description: 'Reach a Seasonal Bank of +$5,000.', icon: 'crown' },
  { id: 'hundred_trades', name: 'Centurion', description: 'Close 100 trades.', icon: 'candle' },
];

export const EMBLEMS: Array<{ id: EmblemId; name: string; unlock: string | null }> = [
  { id: 'twin-slash', name: 'Twin Slash', unlock: null },
  { id: 'monolith', name: 'Monolith', unlock: null },
  { id: 'candle-crown', name: 'Candle Crown', unlock: 'first_profit' },
  { id: 'orbit', name: 'Orbit', unlock: 'capital_keeper' },
  { id: 'ledger', name: 'Ledger', unlock: 'protected' },
  { id: 'apex', name: 'Apex', unlock: 'gold_trade' },
];

export const BANNERS: Array<{ id: BannerId; name: string; unlock: string | null }> = [
  { id: 'obsidian', name: 'Obsidian', unlock: null },
  { id: 'verdant', name: 'Verdant', unlock: null },
  { id: 'meridian', name: 'Meridian', unlock: 'first_match' },
  { id: 'ember', name: 'Ember', unlock: 'victory' },
  { id: 'aurora', name: 'Aurora', unlock: 'amethyst_trade' },
];
