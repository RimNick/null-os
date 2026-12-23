/**
 * 0.3.14: plain privacy policy and terms pages, served at /privacy and /terms. Google (and other sign-in providers)
 * need these addresses before an app can be published. Text describes what this server actually stores.
 */
const shell = (title: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} · NULL</title>
<style>body{margin:0;background:#090E0B;color:#DDE7DF;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}main{max-width:760px;margin:0 auto;padding:48px 22px 80px}
h1{font-size:34px;letter-spacing:.04em;margin:0 0 6px}h2{font-size:19px;margin:32px 0 8px;color:#BAFF86}a{color:#BAFF86}.dim{color:#8FA394}ul{padding-left:20px}</style></head>
<body><main><p><a href="/">← NULL</a></p>${body}</main></body></html>`;

export const PRIVACY_PAGE = shell('Privacy policy', `<h1>Privacy policy</h1><p class="dim">Last updated 24 December 2026</p>
<p>NULL is a trading game played with virtual money. This page explains what the NULL server stores about you and why.</p>
<h2>What we store</h2><ul>
<li><b>Account:</b> your email address, callsign and a salted hash of your password (never the password itself).</li>
<li><b>Sign in with Google, Discord or Microsoft:</b> the provider's account id for you, and the name and email address the provider shares. We ask only for your basic profile and email. We never see or store your password for those services.</li>
<li><b>Game records:</b> matches, results, rank, Seasonal Bank (virtual money), clan membership, friends, cup entries, trophies and messages from the NULL team.</li>
<li><b>Supporter subscription:</b> if you subscribe, payments are handled by Stripe. We store only the Stripe customer and subscription ids and your Supporter end date. Card details never reach NULL.</li>
<li><b>Monthly Clan Championship:</b> if you enter, your confirmation that you are 18 or older and accepted its terms, and the payout status if your clan wins.</li>
<li><b>Technical:</b> sign-in session tokens, and short-lived server logs used to keep the service running and stop abuse.</li></ul>
<h2>How it is used</h2><p>Only to run the game: signing you in, matchmaking, rankings, clans, cups and support. We do not sell your data, show ads, or share it with anyone except the services needed to run NULL (our hosting provider, and Stripe for subscriptions).</p>
<h2>Who can see what</h2><p>Other players see your callsign, rank, clan and match results. Your email address is never shown to other players.</p>
<h2>Deleting your data</h2><p>You can delete your account at any time from the Account page on this website. That removes your account and sign-in links. Match results that other players' records depend on may remain without your name.</p>
<h2>Children</h2><p>NULL is not meant for children under 13. The Monthly Clan Championship is for players 18 and over only.</p>
<h2>Contact</h2><p>Questions about your data: email playnull@gmail.com.</p>
<h2>Changes</h2><p>If this policy changes, the date at the top changes too.</p>`);

export const TERMS_PAGE = shell('Terms of use', `<h1>Terms of use</h1><p class="dim">Last updated 24 December 2026</p>
<h2>The game</h2><p>NULL is a game. All trading in it uses virtual money with no cash value. Nothing in NULL is financial advice, and NULL is not an exchange, broker, casino or investment service. Virtual money, ranks and items cannot be bought, sold or exchanged for real money.</p>
<h2>Your account</h2><p>Keep your sign-in details private. One person per account. We may suspend or remove accounts that cheat, abuse other players, or attack the service.</p>
<h2>Supporter subscription</h2><p>Supporter is an optional monthly subscription that unlocks hosting and entering Clan Cups. It gives no gameplay advantage. You can cancel at any time from Manage subscription; it stays active until the end of the paid period.</p>
<h2>Monthly Clan Championship</h2><p>The Championship's cash prize is funded by the NULL team or a sponsor, never from entry money. There is always a free way to enter. Entrants must be 18 or older and accept the Championship terms shown when entering.</p>
<h2>The service</h2><p>NULL is provided as is, and may change or be unavailable at times. Results and records may be corrected if a bug or cheating affected them.</p>
<h2>Contact</h2><p>Questions about these terms or your data: email playnull@gmail.com.</p>`);
