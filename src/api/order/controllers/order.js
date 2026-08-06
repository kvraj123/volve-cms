'use strict';
const { createCoreController } = require('@strapi/strapi').factories;
const { bookingHtml, bookingText } = require('../../../utils/emails');
const { sendMail } = require('../../../utils/mailer');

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

    // One confirmation email that doubles as the entry pass: receipt + class details +
    // the reference the front desk checks in against. Best-effort — sendMail never throws,
    // so the booking still succeeds if SMTP is unconfigured or down.
    await sendMail(strapi, {
      to: user.email,
      subject: `Booking confirmed · ${reference} — see you on the floor`,
      html: bookingHtml(order),
      text: bookingText(order),
    });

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
