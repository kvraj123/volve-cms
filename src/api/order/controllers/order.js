'use strict';
const { createCoreController } = require('@strapi/strapi').factories;
const { paymentSuccessHtml, joiningHtml } = require('../../../utils/emails');

module.exports = createCoreController('api::order.order', ({ strapi }) => ({
  // POST /api/orders/checkout — record a paid booking for the logged-in user + email them.
  async checkout(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized('You must be logged in to book.');

    const { items, total } = ctx.request.body || {};
    if (!Array.isArray(items) || items.length === 0) return ctx.badRequest('No items to book.');

    const reference = 'VOLVE-' + Date.now().toString(36).toUpperCase();
    const order = await strapi.documents('api::order.order').create({
      data: {
        reference,
        items,
        total: Math.round(Number(total) || 0),
        currency: 'INR',
        status: 'paid',
        email: user.email,
        customerName: user.username,
        user: user.id,
      },
    });

    // Send confirmation emails (best-effort — booking still succeeds if SMTP isn't configured).
    try {
      const email = strapi.plugin('email').service('email');
      await email.send({ to: user.email, subject: 'Your Volve payment is confirmed', html: paymentSuccessHtml(order) });
      await email.send({ to: user.email, subject: 'Your Volve class details', html: joiningHtml(order) });
      strapi.log.info(`[order] confirmation emails sent to ${user.email}`);
    } catch (e) {
      strapi.log.warn(`[order] email not sent (SMTP not configured?): ${e.message}`);
    }

    ctx.body = { data: order };
  },

  // GET /api/orders/mine — the logged-in user's bookings (their events log).
  async mine(ctx) {
    const user = ctx.state.user;
    if (!user) return ctx.unauthorized();
    const orders = await strapi.documents('api::order.order').findMany({
      filters: { user: { id: user.id } },
      sort: 'createdAt:desc',
    });
    ctx.body = { data: orders };
  },
}));
