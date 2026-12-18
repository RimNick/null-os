import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startServer } from '../server/index';
import { verifySignature } from '../server/billing';

const WH = 'whsec_test_123';
const sign = (raw: string, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${createHmac('sha256', WH).update(`${t}.${raw}`).digest('hex')}`;

describe('Supporter billing (0.3.14)', () => {
  let srv: Awaited<ReturnType<typeof startServer>>;
  let stripeMock: Server; let stripePort = 0;
  const seen: Array<{ path: string; body: string; auth: string }> = [];
  beforeAll(async () => {
    stripeMock = createServer((req, res) => {
      let b = ''; req.on('data', (c) => { b += c; });
      req.on('end', () => { seen.push({ path: req.url ?? '', body: b, auth: String(req.headers.authorization) }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ url: req.url?.includes('portal') ? 'https://billing.stripe.com/p/session/x' : 'https://checkout.stripe.com/c/pay/x' })); });
    });
    await new Promise<void>((r) => stripeMock.listen(0, '127.0.0.1', r));
    stripePort = (stripeMock.address() as { port: number }).port;
    srv = await startServer({ PORT: '0', HOST: '127.0.0.1', DATA_DIR: mkdtempSync(join(tmpdir(), 'null-bill-')), STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_WEBHOOK_SECRET: WH, STRIPE_PRICE_ID: 'price_123', PUBLIC_URL: 'https://null.example', STRIPE_API_BASE: `http://127.0.0.1:${stripePort}` }, () => {});
  });
  afterAll(async () => { await srv?.close(); await new Promise<void>((r) => stripeMock.close(() => r())); });
  const req = async (path: string, body?: unknown, headers: Record<string, string> = {}, raw?: string) => {
    const r = await fetch(`http://127.0.0.1:${srv.port}${path}`, { method: body !== undefined || raw ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...headers }, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
    return { status: r.status, json: (await r.json()) as any };
  };

  it('signature check: good, tampered, stale', () => {
    const raw = '{"id":"evt_1"}';
    expect(verifySignature(raw, sign(raw), WH)).toBe(true);
    expect(verifySignature(raw + ' ', sign(raw), WH)).toBe(false);
    expect(verifySignature(raw, sign(raw, Math.floor(Date.now() / 1000) - 3600), WH)).toBe(false);
    expect(verifySignature(raw, undefined, WH)).toBe(false);
  });

  it('checkout -> webhook makes a Supporter; cancel ends it; portal opens', async () => {
    const up = await req('/api/auth/signup', { email: 'payer@example.com', callsign: 'Payer', password: 'correct-horse' });
    const tok = up.json.token as string; const acctId = up.json.account.id as string;
    expect((await req('/api/cups')).json.billing).toBe(true);
    const co = await req('/api/billing/checkout', {}, { authorization: `Bearer ${tok}` });
    expect(co.json.url).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const call = seen.find((s) => s.path === '/v1/checkout/sessions')!;
    expect(call.auth).toBe('Bearer sk_test_x');
    const form = new URLSearchParams(call.body);
    expect(form.get('client_reference_id')).toBe(acctId);
    expect(form.get('line_items[0][price]')).toBe('price_123');
    expect(form.get('mode')).toBe('subscription');
    // Unsigned webhook is refused.
    const ev1 = JSON.stringify({ id: 'evt_a', type: 'checkout.session.completed', data: { object: { client_reference_id: acctId, customer: 'cus_1', subscription: 'sub_1' } } });
    expect((await req('/api/billing/webhook', undefined, {}, ev1)).status).toBe(400);
    expect((await req('/api/billing/webhook', undefined, { 'stripe-signature': sign(ev1) }, ev1)).status).toBe(200);
    const end = Math.floor(Date.now() / 1000) + 30 * 86400;
    const ev2 = JSON.stringify({ id: 'evt_b', type: 'customer.subscription.updated', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'active', current_period_end: end } } });
    await req('/api/billing/webhook', undefined, { 'stripe-signature': sign(ev2) }, ev2);
    let me = await req('/api/auth/me', undefined, { authorization: `Bearer ${tok}` });
    expect(me.json.account.supporter).toMatchObject({ active: true, source: 'stripe', manageable: true });
    expect(Date.parse(me.json.account.supporter.until)).toBeGreaterThan(end * 1000);
    expect((await req('/api/billing/portal', {}, { authorization: `Bearer ${tok}` })).json.url).toMatch(/^https:\/\/billing\.stripe\.com\//);
    const ev3 = JSON.stringify({ id: 'evt_c', type: 'customer.subscription.deleted', data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled' } } });
    await req('/api/billing/webhook', undefined, { 'stripe-signature': sign(ev3) }, ev3);
    me = await req('/api/auth/me', undefined, { authorization: `Bearer ${tok}` });
    expect(me.json.account.supporter.active).toBe(false);
    // The stored account never holds card data, only Stripe ids.
    srv.hub.accounts.flush();
    expect(JSON.stringify(srv.hub.accounts.get(acctId))).not.toMatch(/card|cvc|4242/i);
  });
});
