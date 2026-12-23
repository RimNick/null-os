/** One cosmetic. `key` is "kind:id", for example "emblem:orbit" or "avatar.hat:crown". */
export type CosmeticItem = {
  key: string;
  kind: string;
  name: string;
  /** How a player gets it, in plain words. */
  how: string;
  /** Everyone has it from the start. */
  free?: boolean;
  /** What a player falls back to when something is taken away: it can never be blocked. */
  fallback?: boolean;
};

/**
 * What the server keeps per player. `earned` is written when a task is completed; `granted`, `blocked` and `all` only
 * by the admin panel. `granted` may hold a whole kind as "kind:*". `all` includes items added in later versions.
 */
export type CosmeticsRecord = { earned: string[]; granted: string[]; blocked: string[]; all?: boolean };
