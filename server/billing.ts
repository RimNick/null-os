import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Account, AccountStore } from './accounts';
import { AccountError } from './accounts';

/**
 * SUPPORTER BILLING THROUGH STRIPE (0.3.14). Off until the operator sets STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET,
 * STRIPE_PRICE_ID and PUBLIC_URL. Card details never reach NULL: players pay on Stripe's hosted Checkout page and
 * manage or cancel on Stripe's Customer Portal. The server keeps only Stripe's customer and subscription ids.
 * Supporter status follows the subscription: active or trialing = Supporter until the period end plus a short grace.
 * No dependency on the Stripe SDK: two REST calls and HMAC signature checks.
 */
export const BILLING_RULES = { graceDays: 2, signatureToleranceSec: 300, rememberEvents: 1000 };

export type BillingConfig = { secretKey: string; webhookSecret: string; priceId: string; publicUrl: string; apiBase: string };
export const billingEnabled = (c: BillingConfig) => !!(c.secretKey && c.webhookSecret && c.priceId && c.publicUrl);

async function stripe(c: BillingConfig, path: string, form: Record<string, string>) {
  const r = await fetch(`${c.apiBase}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${c.secretKey}`, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(form).toString(),
  });
  const j = (await r.json().catch(() => ({}))) as { url?: string; error?: { message?: string } };
  if (!r.ok || !j.url) throw new AccountError(j.error?.message ? `Payments: ${j.error.message}` : 'The payment service is unavailable. Try again later.', 502);
  return j.url;
}

/** Hosted Checkout for the Supporter subscription. */
export function checkoutUrl(c: BillingConfig, a: Account): Promise<string> {
  const base = c.publicUrl.replace(/\/$/, '');
  return stripe(c, '/v1/checkout/sessions', {
    mode: 'subscription',
    'line_items[0][price]': c.priceId,
    'line_items[0][quantity]': '1',
    client_reference_id: a.id,
    ...(a.stripe?.customerId ? { customer: a.stripe.customerId } : { customer_email: a.email }),
    'subscription_data[metadata][account]': a.id,
    success_url: `${base}/#account?supporter=thanks`,
    cancel_url: `${base}/#account?supporter=cancelled`,
    allow_promotion_codes: 'true',
  });
}

/** Stripe's Customer Portal: change card, see invoices, cancel. */
export function portalUrl(c: BillingConfig, a: Account): Promise<string> {
  if (!a.stripe?.customerId) throw new AccountError('No subscription on this account yet.', 404);
  return stripe(c, '/v1/billing_portal/sessions', { customer: a.stripe.customerId, return_url: `${c.publicUrl.replace(/\/$/, '')}/#account` });
}

/** Verify a `Stripe-Signature` header (t=…,v1=…) over the raw body. */
export function verifySignature(raw: string, header: string | undefined, secret: string, nowSec = Math.floor(Date.now() / 1000)): boolean {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(header.split(',').map((p) => p.split('=') as [string, string]).filter((p) => p.length === 2 && p[0] !== 'v1'));
  const sigs = header.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || Math.abs(nowSec - t) > BILLING_RULES.signatureToleranceSec || sigs.length === 0) return false;
  const want = Buffer.from(createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex'));
  return sigs.some((s) => { const got = Buffer.from(s); return got.length === want.length && timingSafeEqual(got, want); });
}

type Sub = { id: string; customer: string; status: string; current_period_end?: number; metadata?: { account?: string }; items?: { data?: Array<{ current_period_end?: number }> } };
const seen: string[] = [];

/**
 * Apply one verified webhook event. Returns a short note for the log. Unknown events are ignored.
 * Handled: checkout.session.completed, customer.subscription.created/updated/deleted.
 */
export function applyEvent(accounts: AccountStore, ev: { id: string; type: string; data: { object: Record<string, unknown> } }, now = Date.now()): string {
  if (seen.includes(ev.id)) return 'duplicate';
  seen.push(ev.id); if (seen.length > BILLING_RULES.rememberEvents) seen.shift();
  const o = ev.data.object;
  if (ev.type === 'checkout.session.completed') {
    const a = typeof o.client_reference_id === 'string' ? accounts.get(o.client_reference_id) : undefined;
    if (!a) return 'checkout: unknown account';
    accounts.linkStripe(a, String(o.customer ?? ''), typeof o.subscription === 'string' ? o.subscription : undefined);
    return `checkout linked ${a.callsign}`;
  }
  if (ev.type.startsWith('customer.subscription.')) {
    const s = o as unknown as Sub;
    const a = accounts.byStripeCustomer(s.customer) ?? (s.metadata?.account ? accounts.get(s.metadata.account) : undefined);
    if (!a) return 'subscription: unknown customer';
    accounts.linkStripe(a, s.customer, s.id);
    const end = (s.current_period_end ?? s.items?.data?.[0]?.current_period_end ?? 0) * 1000;
    const live = ev.type !== 'customer.subscription.deleted' && (s.status === 'active' || s.status === 'trialing');
    const until = live ? Math.max(end, now) + BILLING_RULES.graceDays * 86_400_000 : now - 1;
    accounts.setSupporterUntil(a, new Date(until).toISOString(), 'stripe');
    return `subscription ${s.status} ${a.callsign}${live ? ` until ${new Date(until).toISOString().slice(0, 10)}` : ' ended'}`;
  }
  return 'ignored';
}
