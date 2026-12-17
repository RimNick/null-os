/**
 * Internet hosting through a free relay (0.3.6), no router setup.
 *
 * When you host on this PC and press "Share over the internet", NULL starts a Cloudflare Quick Tunnel
 * (`cloudflared tunnel --url http://127.0.0.1:<port>`). Cloudflare gives a random https://<words>.trycloudflare.com
 * address that forwards to your local NULL server, so friends anywhere can join by typing that address. No account,
 * no port forwarding, free. Quick Tunnels are meant for testing: no uptime guarantee, and the address changes each time.
 *
 * cloudflared is Cloudflare's official open-source client. It is not bundled (about 60 MB); the first time you share,
 * NULL downloads it once from Cloudflare's official GitHub releases over HTTPS into the app's data folder.
 */
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const https = require('node:https');

const ASSET = { win32: 'cloudflared-windows-amd64.exe', linux: 'cloudflared-linux-amd64' };
const URL_RE = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/i;

function binPath(dir) { return path.join(dir, process.platform === 'win32' ? 'cloudflared.exe' : 'cloudflared'); }

function download(url, dest, onProgress, redirects = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'NULL-desktop' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects < 6) {
        res.resume();
        return resolve(download(new URL(res.headers.location, url).toString(), dest, onProgress, redirects + 1));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`Download failed (HTTP ${res.statusCode}).`)); }
      const total = Number(res.headers['content-length']) || 0;
      let got = 0;
      const tmp = `${dest}.part`;
      const out = fs.createWriteStream(tmp);
      res.on('data', (c) => { got += c.length; if (onProgress && total) onProgress(got / total); });
      res.pipe(out);
      out.on('finish', () => out.close(() => { try { fs.renameSync(tmp, dest); if (process.platform !== 'win32') fs.chmodSync(dest, 0o755); resolve(dest); } catch (e) { reject(e); } }));
      out.on('error', reject);
    }).on('error', reject);
  });
}

async function ensureCloudflared(dir, onProgress) {
  const asset = ASSET[process.platform];
  if (!asset) throw new Error('Internet sharing is available on Windows and Linux in this build.');
  fs.mkdirSync(dir, { recursive: true });
  const p = binPath(dir);
  if (fs.existsSync(p) && fs.statSync(p).size > 1_000_000) return p;
  await download(`https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`, p, onProgress);
  if (fs.statSync(p).size < 1_000_000) { fs.rmSync(p, { force: true }); throw new Error('The relay download was incomplete. Try again.'); }
  return p;
}

/** Start a Quick Tunnel to the local server. Resolves with the public https URL. */
function startTunnel(bin, port, log) {
  return new Promise((resolve, reject) => {
    const child = spawn(bin, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { windowsHide: true });
    let done = false;
    const timer = setTimeout(() => { if (!done) { done = true; child.kill(); reject(new Error('The relay did not answer in time. Check your internet connection and try again.')); } }, 45_000);
    const scan = (buf) => {
      const text = buf.toString();
      if (log) log(text.trim());
      const m = text.match(URL_RE);
      if (m && !done) { done = true; clearTimeout(timer); resolve({ url: m[0], stop: () => child.kill() , child }); }
    };
    child.stdout.on('data', scan);
    child.stderr.on('data', scan);
    child.on('error', (e) => { if (!done) { done = true; clearTimeout(timer); reject(e); } });
    child.on('exit', (code) => { if (!done) { done = true; clearTimeout(timer); reject(new Error(`The relay stopped (code ${code}).`)); } });
  });
}

module.exports = { ensureCloudflared, startTunnel, URL_RE };
