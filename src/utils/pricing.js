'use strict';

/**
 * Server-side cart pricing — the single place a rupee amount is decided.
 *
 * The browser sends only *references* to what it wants to buy:
 *   session line -> { kind: 'session', sessionId, priceLabel }
 *   pass line    -> { kind: 'pass',    serviceKey, planName  }
 *
 * Every price is then looked up in the database here. A client-supplied
 * `amount` / `total` is never read, anywhere, so a crafted request can't pay ₹1
 * for a ₹6,500 pass — or ₹0 for anything. This replaces the old flow where
 * `/payment/order` and `/orders/checkout` both trusted the request body.
 *
 * Returned lines are shaped exactly like the frontend `CartItem` (title,
 * instructor, date, startTime, endTime, priceLabel, amount, meta) because they
 * are stored as the order's `items` and rendered by the booking email templates.
 */

/** Hard cap on lines per booking — bounds the DB lookups a single request can trigger. */
const MAX_LINES = 20;
/** Sanity ceiling per line and per order (₹). Nothing we sell is near this. */
const MAX_AMOUNT = 500000;

/** A problem with what the client asked to buy — surfaces to the user as a 400. */
class PricingError extends Error {}

/** `12` / `'12'` → look up by numeric id; anything else → Strapi v5 `documentId`. */
function whereForId(raw) {
  const s = String(raw ?? '').trim();
  if (!s) throw new PricingError('A class in your cart is missing its details. Please re-add it.');
  return /^\d+$/.test(s) ? { id: Number(s) } : { documentId: s };
}

/** Prices are whole rupees. Reject anything non-integer, zero, negative or absurd. */
function assertAmount(amount, what) {
  const n = Number(amount);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_AMOUNT) {
    throw new PricingError(`“${what}” is not available at a valid price right now. Please contact us.`);
  }
  return n;
}

/** Local YYYY-MM-DD for today — matches how `session.date` is stored. */
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function priceSession(strapi, raw) {
  const row = await strapi.db.query('api::session.session').findOne({ where: whereForId(raw.sessionId) });
  if (!row) throw new PricingError('A class in your cart is no longer available. Please remove it and pick another.');

  // The calendar disables past days in the UI; enforce it here too, so a stale
  // cart (or a hand-rolled request) can't book a class that already happened.
  if (row.date && row.date < today()) {
    throw new PricingError(`“${row.title}” has already taken place. Please pick an upcoming date.`);
  }

  const label = String(raw.priceLabel ?? '').trim();
  const options = Array.isArray(row.prices) ? row.prices : [];
  const price = options.find((p) => p && String(p.label) === label);
  if (!price) {
    throw new PricingError(`“${row.title}” no longer offers the option you picked. Please re-add it to your cart.`);
  }

  return {
    kind: 'session',
    key: `${row.id}__${price.label}`,
    sessionId: row.id,
    title: row.title,
    instructor: row.instructor || '',
    date: row.date || '',
    startTime: row.startTime || '',
    endTime: row.endTime || '',
    priceLabel: String(price.label),
    amount: assertAmount(price.amount, row.title),
  };
}

async function pricePass(strapi, raw) {
  const key = String(raw.serviceKey ?? '').trim();
  const planName = String(raw.planName ?? '').trim();
  if (!key || !planName) throw new PricingError('A pass in your cart is incomplete. Please re-add it.');

  const row = await strapi.db
    .query('api::service.service')
    .findOne({ where: { key }, populate: { plans: true } });
  if (!row) throw new PricingError('A pass in your cart is no longer available. Please remove it.');

  const plan = (row.plans || []).find((p) => p && String(p.name) === planName);
  if (!plan) {
    throw new PricingError(`“${row.title}” no longer offers the “${planName}” plan. Please re-add it to your cart.`);
  }

  return {
    kind: 'pass',
    // Same key the frontend builds in CartService.addPlan, so lines line up.
    key: `pass-${row.key}__${plan.name}`,
    sessionId: `pass-${row.key}__${plan.name}`,
    serviceKey: row.key,
    planName: String(plan.name),
    title: `${row.title} — ${plan.name}`,
    instructor: '',
    date: '',
    startTime: '',
    endTime: '',
    priceLabel: String(plan.name),
    amount: assertAmount(plan.price, `${row.title} — ${plan.name}`),
    meta: [row.title, plan.period].filter(Boolean).join(' · '),
  };
}

/**
 * Rebuild and price a cart from the database.
 * @returns {Promise<{ lines: object[], total: number }>} total in whole rupees
 * @throws {PricingError} with a message safe to show the user
 */
async function priceCart(strapi, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new PricingError('Your cart is empty.');
  }
  if (rawItems.length > MAX_LINES) {
    throw new PricingError(`A single booking can hold at most ${MAX_LINES} items.`);
  }

  const lines = [];
  const seen = new Set();
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') throw new PricingError('Your cart contains an invalid item.');
    const line = raw.kind === 'pass' ? await pricePass(strapi, raw) : await priceSession(strapi, raw);
    if (seen.has(line.key)) throw new PricingError(`“${line.title}” is in your cart twice.`);
    seen.add(line.key);
    lines.push(line);
  }

  const total = lines.reduce((s, l) => s + l.amount, 0);
  if (total <= 0 || total > MAX_AMOUNT) {
    throw new PricingError('That booking total is out of range. Please contact us to book this.');
  }

  return { lines, total };
}

module.exports = { priceCart, PricingError, MAX_LINES };
