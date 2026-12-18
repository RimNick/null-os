# Put NULL online (always-on server + website + Google sign-in)

One service runs the game server, the account API, the developer panel (/admin) and the website (/).

## 1. Host it on Render (all in the browser)
1. Put this repository in a private GitHub repo (Claude can do this once GitHub is connected).
2. render.com -> sign in with GitHub -> New -> Blueprint -> pick the repo. render.yaml sets everything up:
   Starter plan (always on), Singapore region, a 1 GB disk at /data, a generated ADMIN_TOKEN.
3. Leave the provider keys empty for now and press Apply. When it's live you get an address like
   https://null-server-xxxx.onrender.com. Open it: that's the website. /admin is the developer panel
   (key: Render -> null-server -> Environment -> ADMIN_TOKEN).
4. In the game: Settings -> Online -> server address = that address (without https://).

## 2. Google sign-in keys
1. console.cloud.google.com -> create a project called NULL.
2. Google Auth Platform (APIs & Services -> OAuth consent screen) -> Get started: app name NULL, your support email,
   Audience External, your contact email -> Create.
3. Clients -> Create client -> Web application. Authorised redirect URI:
   https://<your-render-address>/api/oauth/google/callback  -> Create. Copy the Client ID and Client secret.
4. Audience -> Publish app (otherwise only listed test users can sign in). NULL only asks for name and email,
   which doesn't need Google's review.
5. Render -> Environment -> set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET -> Save (it redeploys).

Discord (discord.com/developers -> New Application -> OAuth2 -> redirect .../api/oauth/discord/callback) and
Microsoft (portal.azure.com -> App registrations, "any org + personal accounts", Web redirect
.../api/oauth/microsoft/callback, then Certificates & secrets) work the same way.

## Cost
Render Starter is about US$7/month plus about US$0.25/month for the 1 GB disk. The free plan sleeps after 15 minutes and
has no disk, so accounts would be wiped on every restart: not usable for real players.
Free alternative: an Oracle Cloud Always Free VM (needs a card for verification and a terminal to set up; run the Dockerfile there).
