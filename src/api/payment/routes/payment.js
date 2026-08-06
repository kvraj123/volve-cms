'use strict';

module.exports = {
  routes: [
    { method: 'GET',  path: '/payment/config', handler: 'payment.config', config: { auth: false } },
    { method: 'POST', path: '/payment/order',  handler: 'payment.order',  config: { auth: false } },
    { method: 'POST', path: '/payment/verify', handler: 'payment.verify', config: { auth: false } },
  ],
};
