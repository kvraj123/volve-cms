'use strict';

module.exports = {
  routes: [
    { method: 'POST', path: '/payment/order',  handler: 'payment.order',  config: { auth: false } },
    { method: 'POST', path: '/payment/verify', handler: 'payment.verify', config: { auth: false } },
  ],
};
