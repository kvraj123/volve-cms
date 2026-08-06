'use strict';

/**
 * One place to send transactional mail.
 *
 * Sending is best-effort by design: a booking must never fail, and a signup must
 * never be rolled back, just because SMTP is down or not configured yet. Callers
 * get `true`/`false` back and can ignore it.
 *
 * `cms/config/plugins.js` only wires the nodemailer provider when SMTP_HOST +
 * SMTP_PASSWORD are set. Without them Strapi falls back to its `sendmail`
 * provider, which throws on Windows — so we check the env first and skip
 * cleanly instead of logging a stack trace on every signup.
 */

function isConfigured() {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_PASSWORD);
}

async function sendMail(strapi, { to, subject, html, text, replyTo }) {
  if (!to) return false;

  if (!isConfigured()) {
    strapi.log.warn(
      `[email] skipped "${subject}" → ${to} (SMTP_PASSWORD is empty in cms/.env — fill it to start sending)`
    );
    return false;
  }

  try {
    await strapi.plugin('email').service('email').send({
      to,
      subject,
      html,
      text,
      ...(replyTo ? { replyTo } : {}),
    });
    strapi.log.info(`[email] sent "${subject}" → ${to}`);
    return true;
  } catch (e) {
    strapi.log.error(`[email] FAILED "${subject}" → ${to}: ${e.message}`);
    return false;
  }
}

module.exports = { sendMail, isConfigured };
