'use strict';

const crypto = require('crypto');
const { priceCart, PricingError } = require('../../../utils/pricing');
const { bookingHtml, bookingText } = require('../../../utils/emails');
const { sendMail } = require('../../../utils/mailer');

/**
 * Razorpay integration.
 *
 * The money path is: quote → order → (Razorpay Checkout) → verify.
 *
 *   POST /payment/quote   prices the cart server-side, creates nothing.
 *   POST /payment/order   prices the cart server-side, records a **pending**
 *                         order, and creates the Razorpay order for exactly
 *                         that amount.
 *   POST /payment/verify  checks the HMAC signature against the key secret and
 *                         only then flips the order to **paid** and emails the
 *                         confirmation / entry pass.
 *
 * Two rules hold this together, and both matter:
 *   1. Amounts come from `priceCart` (the database) — never from the request
 *      body. See cms/src/utils/pricing.js.
 *   2. An order is only ever `paid` via a signature-verified `verify` call, so
 *      an unpaid caller can't manufacture a confirmed booking + email.
 *
 * All three require a logged-in user, and every lookup is scoped to that user,
 * so one account can't quote, pay for, or confirm another's booking.
 *
 * With no keys configured (`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` blank) the
 * endpoints report `demo:true` and the frontend simulates the charge — a fresh
 * clone still completes a booking. The order/verify bookkeeping is identical
 * minus the real payment, so the demo exercises the same code path.
 *
 * No `razorpay` npm package needed — we call the REST API with global fetch.
 */

const RZP_ORDERS_URL = 'https://api.razorpay.com/v1/orders';

const keys = () => ({
  keyId: process.env.RAZORPAY_KEY_ID,
  keySecret: process.env.RAZORPAY_KEY_SECRET,
});

const newReference = () =>
  'VOLVE-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(2).toString('hex').toUpperCase();

/** Constant-time compare of two hex digests of equal length. */
function hexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

/** PricingError messages are written for users; anything else stays generic. */
function priceFailure(ctx, e) {
  if (e instanceof PricingError) return ctx.badRequest(e.message);
  strapi.log.error(`[payment] pricing failed: ${e.message}`);
  return ctx.internalServerError('We could not price your cart. Please try again.');
}

const findOrder = (userId, filters) =>
  strapi.documents('api::order.order').findMany({
    filters: { user: { id: userId }, ...filters },
    sort: 'createdAt:desc',
  });

module.exports = {
  // GET /api/payment/config — which mode the gateway is in, *without* creating a
  // throwaway Razorpay order. keyId is public (it ships in the checkout widget);
  // the secret never leaves the server.
  async config() {
    const { keyId, keySecret } = keys();
    return {
      demo: !keyId || !keySecret,
      testMode: Boolean(keyId && keyId.startsWith('rzp_test')),
      keyId: keyId || null,
    };
  },

  // POST /api/payment/quote — what the server says this cart costs. The pay page
  // shows this rather than its own arithmetic, so a stale cart is caught before
  // the gateway opens instead of surprising the user with a different amount.
  async quote(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('You must be logged in to book.');

    try {
      const { lines, total } = await priceCart(strapi, ctx.request.body?.items);
      return { items: lines, total, currency: 'INR' };
    } catch (e) {
      return priceFailure(ctx, e);
    }
  },

  // POST /api/payment/order — record the pending booking + open a gateway order.
  async order(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('You must be logged in to book.');

    let priced;
    try {
      priced = await priceCart(strapi, ctx.request.body?.items);
    } catch (e) {
      return priceFailure(ctx, e);
    }

    const reference = newReference();
    const { keyId, keySecret } = keys();

    const record = (razorpayOrderId) =>
      strapi.documents('api::order.order').create({
        data: {
          reference,
          items: priced.lines,
          total: priced.total,
          currency: 'INR',
          status: 'pending',
          razorpayOrderId,
          email: user.email,
          customerName: user.username,
          user: user.id,
        },
      });

    // Demo mode — no gateway keys. Still record the pending order so `verify`
    // has something to confirm and the flow matches production exactly.
    if (!keyId || !keySecret) {
      await record(null);
      return { demo: true, reference, total: priced.total, amount: priced.total * 100, currency: 'INR' };
    }

    try {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch(RZP_ORDERS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
        body: JSON.stringify({
          amount: priced.total * 100, // paise, from the DB-derived total
          currency: 'INR',
          receipt: reference,
          notes: { reference, userId: String(user.id) },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        strapi.log.error(`[payment] Razorpay order failed: ${JSON.stringify(data)}`);
        return ctx.internalServerError('Could not open the payment gateway. Please try again.');
      }

      await record(data.id);
      return {
        demo: false,
        keyId,
        orderId: data.id,
        amount: data.amount,
        total: priced.total,
        currency: data.currency,
        reference,
      };
    } catch (e) {
      strapi.log.error(`[payment] ${e.message}`);
      return ctx.internalServerError('Payment provider error. Please try again.');
    }
  },

  // POST /api/payment/verify — the only route that can mark an order paid.
  async verify(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('You must be logged in to book.');

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature, reference } = ctx.request.body || {};
    const { keySecret } = keys();

    // Identify the booking being confirmed. Scoped to this user, so a caller can
    // only ever confirm their own.
    const match = razorpay_order_id
      ? { razorpayOrderId: String(razorpay_order_id) }
      : reference
        ? { reference: String(reference) }
        : null;
    if (!match) return ctx.badRequest('Nothing to verify.');

    const [pending] = await findOrder(user.id, { ...match, status: 'pending' });

    if (!pending) {
      // Already confirmed — a repeated callback must be harmless, not an error,
      // and must not send the confirmation email twice.
      const [paid] = await findOrder(user.id, { ...match, status: 'paid' });
      if (paid) return { valid: true, reference: paid.reference, order: paid };
      return ctx.badRequest(
        'We could not find that booking. Please contact us at karan@myvolve.com before paying again.'
      );
    }

    // Real gateway: Razorpay's own callback claims success, but only the signature
    // proves it. Without this check the browser could just assert it paid.
    if (keySecret) {
      if (!razorpay_payment_id || !razorpay_signature) {
        return ctx.badRequest('That payment is missing its confirmation details.');
      }
      const expected = crypto
        .createHmac('sha256', keySecret)
        .update(`${razorpay_order_id}|${razorpay_payment_id}`)
        .digest('hex');

      if (!hexEqual(expected, String(razorpay_signature))) {
        strapi.log.warn(`[payment] signature mismatch on ${pending.reference} (user ${user.id})`);
        await strapi.documents('api::order.order').update({
          documentId: pending.documentId,
          data: { status: 'failed' },
        });
        return { valid: false };
      }
    }

    const order = await strapi.documents('api::order.order').update({
      documentId: pending.documentId,
      data: { status: 'paid', razorpayPaymentId: razorpay_payment_id ? String(razorpay_payment_id) : null },
    });

    // One email that is both the receipt and the entry pass. Best-effort —
    // sendMail never throws, so a dead SMTP host can't un-confirm a paid booking.
    await sendMail(strapi, {
      to: order.email,
      subject: `Booking confirmed · ${order.reference} — see you on the floor`,
      html: bookingHtml(order),
      text: bookingText(order),
    });

    return { valid: true, reference: order.reference, order };
  },
};
