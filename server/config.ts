/** Server settings, all from environment variables (see server/README.md). */
const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : d);

export type ServerConfig = ReturnType<typeof loadConfig>;

export function loadConfig(env: Record<string, string | undefined> = process.env) {
  // 0.3.14: on Render the public address is known (RENDER_EXTERNAL_URL); when this server also serves the website
  // (SITE_FILE), the website's address is the server's own.
  const serverUrl = env.SERVER_URL || env.RENDER_EXTERNAL_URL || '';
  const publicUrl = env.PUBLIC_URL || (env.SITE_FILE ? serverUrl : '');
  return {
    port: num(env.PORT, 8787),
    host: env.HOST ?? '0.0.0.0',
    name: env.SERVER_NAME ?? 'NULL test server',
    /** Player records + Seasonal Bank (JSON). Must be on a persistent disk in production. */
    dataDir: env.DATA_DIR ?? './server-data',
    /** 0.3.14: optional path to the website's HTML, served at / for browsers. */
    siteFile: env.SITE_FILE ?? '',
    /** Historical packs (the market-data cache used by `npm run data -- prepare --cache <dir>`). Empty = synthetic only. */
    packsDir: env.PACKS_DIR ?? '',
    /** 0.3.23: with PACKS_DIR set, download real-history packs in the background until this many are ready (0 = off). */
    autoPacks: num(env.AUTO_PACKS, 0),
    /** Coins per auto-downloaded pack (fewer = less memory while downloading; about 300 MB peak at 40). */
    autoPackAssets: num(env.AUTO_PACK_ASSETS, 40),
    /** Online historical matches keep at most this many assets (chosen by PRE-SESSION volume only). */
    maxOnlineAssets: num(env.MAX_ONLINE_ASSETS, 80),
    /** Seconds the queue waits for more humans before bots fill the empty seats. */
    queueWaitSeconds: num(env.QUEUE_WAIT_SECONDS, 20),
    acceptSeconds: num(env.ACCEPT_SECONDS, 10),
    seasonId: env.SEASON_ID ?? 's0',
    /** Match length presets clients may queue for. The dev presets help testing; remove them for a public server. */
    // 0.3.16: Blitz is a core lobby mode, so a server offering Standard always offers Blitz too (older PRESETS values left it out).
    presets: withBlitz((env.PRESETS ?? 'standard,blitz,short,quick').split(',').map((s) => s.trim()).filter(Boolean)),
    maxClients: num(env.MAX_CLIENTS, 500),
    /** Closed beta: how many players may register, with online matches shut until the owner opens them. 0 = no beta. See beta.ts. */
    betaTesters: Math.max(0, Math.floor(num(env.BETA_TESTERS, 0))),
    /** Behind a host's proxy (Render sets RENDER): the visitor's own address is in X-Forwarded-For. */
    behindProxy: !!env.RENDER || env.TRUST_PROXY === '1',
    /** How long a finished match's result waits for a disconnected player to come back. */
    resultHoldMinutes: num(env.RESULT_HOLD_MINUTES, 60),
    tickMs: num(env.LOOP_MS, 50),
    /** Player accounts (0.3.9): 'required' = sign in to play online (default); 'optional' = guests may play too. */
    accounts: (env.ACCOUNTS === 'optional' ? 'optional' : 'required') as 'required' | 'optional',
    /** Allowed origins for the account API (the website). '*' allows any (no cookies are used; tokens go in a header). */
    corsOrigin: env.CORS_ORIGIN ?? '*',
    /**
     * 0.3.13: market for ranked queues. 'historical' (default) = every ranked match replays a random window of real
     * history when the server has packs, whatever the client asked for (synthetic only when it has none);
     * 'player' = the client chooses, as before 0.3.13.
     */
    rankedMarket: (env.RANKED_MARKET === 'player' ? 'player' : 'historical') as 'historical' | 'player',
    /** 0.3.14 Supporter billing (Stripe). All four set = on. PUBLIC_URL is the website that Checkout returns to. */
    billing: {
      secretKey: env.STRIPE_SECRET_KEY ?? '',
      webhookSecret: env.STRIPE_WEBHOOK_SECRET ?? '',
      priceId: env.STRIPE_PRICE_ID ?? '',
      publicUrl,
      apiBase: env.STRIPE_API_BASE ?? 'https://api.stripe.com',
    },
    /** 0.3.14 "Continue with…": SERVER_URL is this server's public https address (providers redirect back to it). */
    oauth: {
      serverUrl,
      publicUrl,
      clients: {
        google: { id: env.GOOGLE_CLIENT_ID ?? '', secret: env.GOOGLE_CLIENT_SECRET ?? '' },
        discord: { id: env.DISCORD_CLIENT_ID ?? '', secret: env.DISCORD_CLIENT_SECRET ?? '' },
        microsoft: { id: env.MICROSOFT_CLIENT_ID ?? '', secret: env.MICROSOFT_CLIENT_SECRET ?? '' },
      },
    },
    /** 0.3.12: secret for POST /api/admin/supporter (grant a Supporter subscription by hand). Empty = admin API off. */
    adminToken: env.ADMIN_TOKEN ?? '',
    /**
     * 0.3.22 Developer tab: accounts (account ids or emails, comma separated) that may unlock the Developer real-trading
     * tab in the desktop program, and the Ed25519 private key (PKCS#8 DER, base64) that signs their grants. Either empty = off.
     */
    developer: {
      accounts: (env.DEVELOPER_ACCOUNTS ?? '').split(',').map((s) => s.trim()).filter(Boolean),
      grantKey: env.DEV_GRANT_KEY ?? '',
    },
    /** TESTING ONLY: run match clocks faster than real time. Never set on a public server. */
    timeScale: num(env.TIME_SCALE, 1),
  };
}

function withBlitz(p: string[]): string[] { return p.includes('standard') && !p.includes('blitz') ? [...p, 'blitz'] : p; }
