import type { Account } from './accounts';
import type { ServerConfig } from './config';
import type { LiveSettings } from './live';
import type { AccountStore } from './accounts';
import type { PlayerStore } from './store';
import { isDeveloper } from '../src/node/devtrade/grant';

/**
 * CLOSED BETA. On when BETA_TESTERS is above 0 (the official server's Dockerfile sets it), off for servers players host.
 * The first accounts to register get the spots; when they are gone, nobody else can register. Online matches stay closed
 * for everyone until the owner opens them in the admin panel. Bots, bosses and the rest of the game never wait for that.
 */
export const BETA_CLOSED = 'Live matches are not open yet. They open for every beta tester at the same moment. Until then, play against bots as much as you like.';
export const BETA_OPEN_MESSAGE = 'Live matches are open! Press Find Match to play against the other beta testers.';

export class Beta {
  constructor(private cfg: ServerConfig, private live: LiveSettings, private accounts: AccountStore, private store: PlayerStore) {}

  get on() { return this.cfg.betaTesters > 0; }
  get spots() { return this.live.data.beta.spots ?? this.cfg.betaTesters; }
  /** When live matches were opened; null while they are closed. */
  get openedAt() { return this.live.data.beta.openedAt; }
  get waiting() { return this.on && !this.openedAt; }

  /** The owner's own accounts take no spot: the ones in DEVELOPER_ACCOUNTS, and any marked as team in the panel. */
  takesSpot(a: Account) { return !isDeveloper(this.cfg.developer.accounts, a) && !this.store.get(a.playerId)?.flags?.team; }
  /** In the order they registered. */
  testers(): Account[] { return this.accounts.all().filter((a) => this.takesSpot(a)).sort((x, y) => x.createdAt.localeCompare(y.createdAt)); }
  get taken() { return this.accounts.all().filter((a) => this.takesSpot(a)).length; }

  /** Why nobody can register now, or null. */
  signupsClosed(): string | null {
    if (this.live.isOff('signups')) return 'New accounts are closed right now. Please try again later.';
    if (this.on && this.taken >= this.spots) return `The beta is full: all ${this.spots} spots are taken. Follow @PLAYNULLOS on X to hear when more open.`;
    return null;
  }

  /** What everyone may know: numbers only, never who. */
  view() {
    const taken = Math.min(this.taken, this.spots);
    return { spots: this.spots, taken, left: this.spots - taken, signups: !this.signupsClosed(), live: !this.waiting };
  }
}
