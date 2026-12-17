import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { normaliseServerUrl } from '../src/client/net/connection';

const require = createRequire(import.meta.url);
const relay = require('../desktop/relay.cjs');

describe('Internet hosting relay (0.3.6)', () => {
  it.skipIf(process.platform === 'win32')('starts the tunnel process and reads its public address', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'null-relay-'));
    const fake = join(dir, 'cloudflared');
    writeFileSync(fake, '#!/bin/sh\necho "INF Requesting new quick Tunnel" 1>&2\necho "INF |  https://brave-lucky-otter-test.trycloudflare.com  |" 1>&2\nsleep 5\n');
    chmodSync(fake, 0o755);
    const t = await relay.startTunnel(fake, 8787);
    expect(t.url).toBe('https://brave-lucky-otter-test.trycloudflare.com');
    t.stop();
  });
  it('friends can paste the relay address as their server', () => {
    expect(normaliseServerUrl('brave-lucky-otter-test.trycloudflare.com')).toBe('wss://brave-lucky-otter-test.trycloudflare.com/ws');
    expect(normaliseServerUrl('https://brave-lucky-otter-test.trycloudflare.com')).toBe('wss://brave-lucky-otter-test.trycloudflare.com/ws');
  });
});
