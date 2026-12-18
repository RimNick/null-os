# Put NULL online for free on Oracle Cloud

You end up with one always-on address like https://152-67-10-20.sslip.io that serves the website, the game server,
sign-in (Google, Discord, Microsoft) and the developer panel (/admin). Everything below happens in a web browser,
and it's easiest on a PC. Takes about 20 minutes.

## 1. Make the Oracle account
- Go to oracle.com/cloud/free and press "Start for free".
- Home region: pick **Australia Southeast (Melbourne)** or **Australia East (Sydney)**. You can't change this later.
- Oracle asks for a card to check you're a real person. Always Free resources aren't charged unless you
  upgrade the account to Pay As You Go yourself.

## 2. Make a key in Cloud Shell
- In the Oracle console, press the **>_** (Cloud Shell) icon at the top right. A terminal opens at the bottom.
- Paste this and press Enter:
  `ssh-keygen -t ed25519 -N '' -f ~/.ssh/id_ed25519 && cat ~/.ssh/id_ed25519.pub`
- Copy the line it prints (starts with ssh-ed25519). Leave Cloud Shell open.

## 3. Create the server (VM)
- Menu (≡) > Compute > Instances > **Create instance**. Name: null-server.
- Image: **Change image** > Ubuntu > **Canonical Ubuntu 24.04**.
- Shape: **Change shape** > Ampere > **VM.Standard.A1.Flex**, 1 OCPU, 6 GB memory (marked Always Free).
  If it says out of capacity, use Specialty and previous generation > **VM.Standard.E2.1.Micro** instead.
- Networking: keep "Create new virtual cloud network" and the public subnet; make sure
  **Automatically assign public IPv4 address** is on.
- SSH keys: **Paste public keys** and paste the line from step 2.
- Press Create. When it says Running, copy the **Public IP address**.

## 4. Open the web ports
- On the instance page, under Primary VNIC, click the **Subnet** link > Security (or Security Lists) >
  **Default Security List** > **Add Ingress Rules**.
- Source CIDR `0.0.0.0/0`, IP protocol TCP, Destination port range `80,443` > Add.

## 5. Install NULL
- In Cloud Shell, open the menu (gear or ⋮) > **Upload** and choose `null-server-oracle.zip`.
- Paste (with your IP):
  `unzip -o null-server-oracle.zip && bash null-oracle/deploy.sh YOUR.PUBLIC.IP`
- Type `yes` if it asks about the host key. After 2 to 4 minutes it prints:
  Website, Game server address, Developer panel, **Admin key** and the Google redirect URI. Save the admin key.

## 6. Google sign-in keys
- console.cloud.google.com > create a project called NULL.
- **Google Auth Platform** (or APIs & Services > OAuth consent screen) > Get started: app name NULL, your email,
  Audience **External**, contact email > Create.
- **Clients > Create client > Web application**. Authorised redirect URI: the Google redirect URI from step 5
  (`https://<your-address>/api/oauth/google/callback`). Create, then copy the Client ID and Client secret.
- **Audience > Publish app**, so anyone can sign in (NULL only asks for name and email, which needs no review).
- In Cloud Shell:
  `ssh ubuntu@YOUR.PUBLIC.IP sudo null-set GOOGLE_CLIENT_ID paste-client-id`
  `ssh ubuntu@YOUR.PUBLIC.IP sudo null-set GOOGLE_CLIENT_SECRET paste-client-secret`
- Open the website address, go to Sign in: the Google button is now live. In the game: Settings > Online >
  server address = the Game server address.

If Google refuses the sslip.io address: make a free name at duckdns.org (sign in, add a subdomain, set it to
your IP), then run `bash null-oracle/deploy.sh YOUR.PUBLIC.IP yourname.duckdns.org` and use the new address.

## Later
- Show addresses and key again: `ssh ubuntu@YOUR.PUBLIC.IP null-info`
- Update NULL: upload the new zip and run step 5 again. Accounts, keys and data are kept.
- Discord / Microsoft keys: same as Google, with null-set DISCORD_CLIENT_ID etc. and redirect URIs ending
  /api/oauth/discord/callback and /api/oauth/microsoft/callback.
