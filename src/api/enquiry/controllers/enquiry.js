'use strict';

const { createCoreController } = require('@strapi/strapi').factories;
const { enquiryStudioHtml, enquiryStudioText, enquiryAckHtml, enquiryAckText } = require('../../../utils/emails');
const { sendMail } = require('../../../utils/mailer');

// This route is PUBLIC (`config.auth:false`), so treat every field as hostile:
// validate, cap lengths, and rate-limit. Caps also stop someone using the studio
// mailbox as a relay for a wall of text.
const LIMITS = { name: 120, email: 180, phone: 40, interest: 80, message: 4000 };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Best-effort in-memory throttle: 5 submissions per IP per 10 minutes. Resets on
// restart and is per-process — good enough to blunt a form-spam script, not a real
// WAF. Move to Redis (or put Cloudflare in front) if it ever matters.
const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear(); // crude guard against unbounded growth
  return recent.length > MAX_PER_WINDOW;
}

const clean = (v, max) => String(v ?? '').trim().slice(0, max);

module.exports = createCoreController('api::enquiry.enquiry', ({ strapi }) => ({
  // POST /api/enquiries/submit — contact form. Stores the enquiry, emails the studio
  // (reply-to the enquirer) and acknowledges the enquirer.
  async submit(ctx) {
    const body = ctx.request.body || {};

    // Honeypot: a hidden field real users never see, so anything filling it is a bot.
    // Answer 200 so the bot can't tell it was rejected.
    if (String(body.company || '').trim()) {
      strapi.log.info('[enquiry] honeypot triggered — dropped silently');
      return (ctx.body = { data: { ok: true } });
    }

    const ip = ctx.request.ip || 'unknown';
    if (rateLimited(ip)) {
      strapi.log.warn(`[enquiry] rate limited ${ip}`);
      return ctx.tooManyRequests('Too many messages. Please try again in a few minutes.');
    }

    const data = {
      name: clean(body.name, LIMITS.name),
      email: clean(body.email, LIMITS.email),
      phone: clean(body.phone, LIMITS.phone),
      interest: clean(body.interest, LIMITS.interest) || 'General enquiry',
      message: clean(body.message, LIMITS.message),
      status: 'new',
      handled: false,
    };

    if (!data.name) return ctx.badRequest('Please tell us your name.');
    if (!EMAIL_RE.test(data.email)) return ctx.badRequest('Please enter a valid email address.');
    if (!data.message) return ctx.badRequest('Please write a message.');

    const enquiry = await strapi.documents('api::enquiry.enquiry').create({ data });

    const studioInbox = process.env.ENQUIRY_INBOX || process.env.EMAIL_FROM;

    // To the studio — reply-to is the enquirer, so staff can just hit Reply.
    await sendMail(strapi, {
      to: studioInbox,
      replyTo: `${data.name} <${data.email}>`,
      subject: `New enquiry · ${data.interest} · ${data.name}`,
      html: enquiryStudioHtml(enquiry),
      text: enquiryStudioText(enquiry),
    });

    // To the enquirer — confirmation that a human will follow up.
    await sendMail(strapi, {
      to: data.email,
      subject: 'We got your message — VOLVE',
      html: enquiryAckHtml(enquiry),
      text: enquiryAckText(enquiry),
    });

    ctx.body = { data: { ok: true, id: enquiry.id } };
  },
}));
