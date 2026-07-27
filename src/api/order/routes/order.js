'use strict';
// Custom routes only — orders are per-user and created via checkout.
module.exports = {
  routes: [
    { method: 'POST', path: '/orders/checkout', handler: 'order.checkout' },
    { method: 'GET', path: '/orders/mine', handler: 'order.mine' },
  ],
};
