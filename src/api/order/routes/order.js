'use strict';
// Read-only. Orders are created by the payment flow (POST /api/payment/order →
// /payment/verify), never by a client-supplied cart — see the controller header.
module.exports = {
  routes: [{ method: 'GET', path: '/orders/mine', handler: 'order.mine' }],
};
