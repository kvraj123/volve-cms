'use strict';

const crypto = require('crypto');

/**
 * Razorpay integration (test mode).
 *
 * Reads RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET from cms/.env.
 *   - keys present  -> creates a real Razorpay order via their REST API and
 *                      returns { demo:false, keyId, orderId, amount, currency }.
 *   - keys missing  -> returns { demo:true }, and the frontend simulates a
 *                      successful payment so the demo flow still completes.
 *
 * No 'razorpay' npm package needed — we call the REST API with global fetch.
 */
module.exports = {
  // GET /api/payment/config — lets the frontend know which mode it's in *without*
  // creating a throwaway Razorpay order. keyId is public (it ships in the checkout
  // widget); the secret never leaves the server.
  async config(ctx) {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    return {
      demo: !keyId || !keySecret,
      testMode: Boolean(keyId && keyId.startsWith('rzp_test')),
      keyId: keyId || null,
    };
  },

  async order(ctx) {
    // NOTE: `amount` is client-supplied. That is a known gap — the server should derive
    // it from the cart items instead, otherwise a caller can pay ₹1 for a ₹6,500 pass.
    // Deliberately left as-is for now (gateway-wiring pass only); fix before going live.
    const { amount, currency = 'INR' } = ctx.request.body || {};
    if (!amount || amount <= 0) return ctx.badRequest('amount required');

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;

    if (!keyId || !keySecret) {
      // demo mode — no real gateway configured yet
      return { demo: true, amount, currency };
    }

    try {
      const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const res = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Basic ${auth}` },
        body: JSON.stringify({
          amount: Math.round(amount * 100), // paise
          currency,
          receipt: `volve_${Date.now()}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        strapi.log.error(`[payment] Razorpay order failed: ${JSON.stringify(data)}`);
        return ctx.internalServerError('Could not create order');
      }
      return { demo: false, keyId, orderId: data.id, amount: data.amount, currency: data.currency };
    } catch (e) {
      strapi.log.error(`[payment] ${e.message}`);
      return ctx.internalServerError('Payment provider error');
    }
  },

  async verify(ctx) {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = ctx.request.body || {};
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keySecret) return { valid: true, demo: true };

    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    return { valid: expected === razorpay_signature };
  },
};
