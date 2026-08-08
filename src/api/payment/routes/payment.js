'use strict';

/**
 * `config` is public — it only reports the mode and the public key id.
 *
 * `quote`, `order` and `verify` move money and create bookings, so they require a
 * JWT (no `auth:false`). The AUTHENTICATED role is granted these three actions in
 * cms/src/index.js. They used to be public, which is how the client could name its
 * own price — see the controller header.
 */
module.exports = {
  routes: [
    { method: 'GET', path: '/payment/config', handler: 'payment.config', config: { auth: false } },
    { method: 'POST', path: '/payment/quote', handler: 'payment.quote' },
    { method: 'POST', path: '/payment/order', handler: 'payment.order' },
    { method: 'POST', path: '/payment/verify', handler: 'payment.verify' },
  ],
};
