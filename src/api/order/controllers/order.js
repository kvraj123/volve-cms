'use strict';
const { createCoreController } = require('@strapi/strapi').factories;

/**
 * Orders are created by the payment flow, not by the browser.
 *
 * `POST /api/orders/checkout` used to take `items` + `total` straight from the
 * request body and write a `paid` order — so a caller could book anything for ₹0.
 * It's gone. Bookings are now created as `pending` by `POST /api/payment/order`
 * (priced from the database) and confirmed by `POST /api/payment/verify` once the
 * Razorpay signature checks out. See cms/src/api/payment/controllers/payment.js.
 *
 * What's left here is the read side.
 */
module.exports = createCoreController('api::order.order', ({ strapi }) => ({
  // GET /api/orders/mine — the logged-in user's confirmed bookings ("My Events").
  // Filtered to `paid`: abandoned `pending` rows are bookkeeping, not bookings.
  async mine(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const orders = await strapi.documents('api::order.order').findMany({
      filters: { user: { id: user.id }, status: 'paid' },
      sort: 'createdAt:desc',
    });
    ctx.body = { data: orders };
  },
}));
