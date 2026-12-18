#!/usr/bin/env bash
# NULL server setup for an Oracle Cloud (or any Ubuntu 22.04/24.04) VM. Run as: sudo bash setup.sh [domain]
# Installs Node 22 and Caddy (automatic HTTPS), runs NULL as a service, and prints your addresses and admin key.
# Safe to run again (keeps your data, admin key and sign-in keys); that's also how you update the server.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run with sudo: sudo bash setup.sh"; exit 1; }
HERE="$(cd "$(dirname "$0")" && pwd)"
ENVF=/etc/null/null.env
IP="$(curl -4 -fsS --max-time 10 https://ifconfig.me || curl -4 -fsS --max-time 10 https://api.ipify.org)"
DOMAIN="${1:-}"
if [ -z "$DOMAIN" ] && [ -f "$ENVF" ]; then DOMAIN="$(sed -n 's#^SERVER_URL=https://##p' "$ENVF")"; fi
[ -n "$DOMAIN" ] || DOMAIN="${IP//./-}.sslip.io"
echo "==> Setting up NULL at https://$DOMAIN (public IP $IP)"

export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -y -q curl ca-certificates gnupg caddy iptables-persistent >/dev/null
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -q nodejs >/dev/null
fi
echo "==> Node $(node -v), Caddy $(caddy version | cut -d' ' -f1)"

id null >/dev/null 2>&1 || useradd --system --home /var/lib/null --shell /usr/sbin/nologin null
install -d -o null -g null -m 750 /var/lib/null
install -d -m 755 /opt/null
install -m 644 "$HERE/null-server.mjs" /opt/null/null-server.mjs
install -m 644 "$HERE/site.html" /opt/null/site.html
install -d -m 750 /etc/null

# Settings file. Existing values (admin key, Google/Discord/Microsoft keys) are kept.
touch "$ENVF"; chmod 600 "$ENVF"
setv() { if grep -q "^$1=" "$ENVF"; then sed -i "s#^$1=.*#$1=$2#" "$ENVF"; else echo "$1=$2" >> "$ENVF"; fi; }
grep -q '^ADMIN_TOKEN=' "$ENVF" || setv ADMIN_TOKEN "$(openssl rand -hex 32)"
setv PORT 8787; setv HOST 127.0.0.1; setv DATA_DIR /var/lib/null; setv SITE_FILE /opt/null/site.html
setv SERVER_URL "https://$DOMAIN"
grep -q '^SERVER_NAME=' "$ENVF" || setv SERVER_NAME "NULL Season 0"
grep -q '^PRESETS=' "$ENVF" || setv PRESETS "standard,blitz,short,quick"
for k in GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET DISCORD_CLIENT_ID DISCORD_CLIENT_SECRET MICROSOFT_CLIENT_ID MICROSOFT_CLIENT_SECRET; do grep -q "^$k=" "$ENVF" || echo "$k=" >> "$ENVF"; done

cat > /etc/systemd/system/null.service <<UNIT
[Unit]
Description=NULL online server
After=network-online.target
Wants=network-online.target
[Service]
User=null
EnvironmentFile=$ENVF
WorkingDirectory=/var/lib/null
ExecStart=/usr/bin/node /opt/null/null-server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/null
PrivateTmp=true
[Install]
WantedBy=multi-user.target
UNIT

cat > /etc/caddy/Caddyfile <<CADDY
$DOMAIN {
	encode gzip
	reverse_proxy 127.0.0.1:8787
}
CADDY

# Oracle's Ubuntu images block everything but SSH in the VM's own firewall: allow web traffic.
for p in 80 443; do iptables -C INPUT -p tcp --dport $p -m state --state NEW -j ACCEPT 2>/dev/null || iptables -I INPUT 1 -p tcp --dport $p -m state --state NEW -j ACCEPT; done
netfilter-persistent save >/dev/null 2>&1 || true

# Helpers
cat > /usr/local/bin/null-set <<'H'
#!/usr/bin/env bash
# Usage: sudo null-set GOOGLE_CLIENT_ID 1234.apps.googleusercontent.com   (then the server restarts)
set -e; [ $# -eq 2 ] || { echo "Usage: sudo null-set NAME VALUE"; exit 1; }
F=/etc/null/null.env; v="${2//#/\\#}"
if grep -q "^$1=" $F; then sed -i "s#^$1=.*#$1=$v#" $F; else echo "$1=$2" >> $F; fi
systemctl restart null && echo "Saved $1 and restarted NULL."
H
cat > /usr/local/bin/null-info <<'H'
#!/usr/bin/env bash
F=/etc/null/null.env; U=$(sudo sed -n 's/^SERVER_URL=//p' $F)
echo "Website:            $U"
echo "Game server address: ${U#https://}"
echo "Developer panel:    $U/admin"
echo "Admin key:          $(sudo sed -n 's/^ADMIN_TOKEN=//p' $F)"
echo "Google redirect URI: $U/api/oauth/google/callback"
echo "Sign-in providers:  $(curl -fsS $U/api/oauth/providers 2>/dev/null || echo 'server not reachable yet')"
H
chmod 755 /usr/local/bin/null-set /usr/local/bin/null-info

systemctl daemon-reload
systemctl enable --now null >/dev/null 2>&1
systemctl restart null
systemctl enable caddy >/dev/null 2>&1; systemctl restart caddy
sleep 3
curl -fsS http://127.0.0.1:8787/health >/dev/null && echo "==> NULL is running." || { echo "NULL did not start. Log:"; journalctl -u null -n 30 --no-pager; exit 1; }
echo "==> Getting the HTTPS certificate (can take up to a minute)..."
for i in $(seq 1 30); do curl -fsS --max-time 5 "https://$DOMAIN/health" >/dev/null 2>&1 && { ok=1; break; }; sleep 3; done
echo
[ "${ok:-}" = 1 ] && echo "All set. HTTPS works." || echo "HTTPS isn't answering yet. Check ports 80 and 443 are open in the Oracle security list (step 3), then run: sudo systemctl restart caddy"
null-info
