'use strict';
// Public submit only — the contact form posts here with no auth. Reading/managing
// enquiries happens in the admin panel, so no find/findOne routes are exposed.
module.exports = {
  routes: [
    { method: 'POST', path: '/enquiries/submit', handler: 'enquiry.submit', config: { auth: false } },
  ],
};
