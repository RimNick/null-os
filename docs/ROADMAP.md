# Roadmap

Last updated 18 December 2026 (program 0.3.15, NULL Mobile 0.4.2, website V46).

## Done
- **Desktop app (Windows):** lobby, trading screen (Simple / Standard / Advanced), settings, League-style sign-in page, Windows installer and portable exe. **Auto-updates** from the official server (0.3.15).
- **Trading engine:** accounting, execution, fees and slippage, positions; validated on 11,213 simulated trades with 0 violations.
- **Ranked play:** LP, ranks, Seasonal Bank, Standard and Blitz, Solo / 1v1 / 2v2 / Duo / Trio / 5v5 formats, results, Coach.
- **Real historical charts:** ranked matches replay random windows of genuine Binance spot history by default, date hidden until results (0.3.13). Practice modes stay on the labelled synthetic market.
- **Online multiplayer:** authoritative server, accounts, friends, parties, spectating, custom lobbies, Host on this PC with internet sharing.
- **Official server** on Render (always on): website, game server, Google sign-in (Discord and Microsoft ready once keys are added), developer panel at /admin, privacy and terms pages.
- **Developer panel:** players, money adjustments, messages, Supporter, bans, cups and championship, audit log.
- **Clans:** online clans of real players (find, join, leave, invite code, roles, top clans), clans on the device for guests with a Clan War against a simulated rival, Clan Cups for Supporters, Monthly Clan Championship (admin-run, cash prize, free entry route).
- **Supporter subscription:** Stripe checkout and portal built; switches on when Stripe keys are added.
- **Learning:** Academy, chart drills, Coach; Workshop; Season Track; profiles, titles and banners; Personal Trading.
- **Android app:** landscape phone UI with the NULL loader (0.4.2).

## In progress
- **Boss Battles:** all eight bosses playable on the desktop app with objectives and trophies (practice market, no LP). Built on its own branch, not yet merged. Phone app and online boss fights come later.
- **Autopilot:** trading models (Conservative / Balanced / Aggressive / Speculative) that trade automatically in casual modes, with a live "thinking" feed. Built on its own branch (PR #1), not yet merged; ships in the next auto-update once merged.

## Not started
- Clan War played online between two real clans (online clans race each other on the weekly list; the only war today is against a simulated rival).
- Stripe keys and Discord / Microsoft sign-in keys on the official server (code is ready).
- Code signing for the Windows installer, and a full test of the installer and auto-update on real Windows machines.
- Phone app: online play and the new sign-in page.
- A licensed data source for news alongside historical matches (historical matches show no news today, on purpose).
