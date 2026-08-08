'use strict';

/**
 * In-memory, per-category rate limiter for the public REST API (`/api/*`).
 * Fixed 1-minute window. Keys by IP (public) or by JWT (authenticated).
 *
 * NOTE: in-memory = per Node process. Fine for a single Lightsail/EC2 instance.
 * For multiple instances behind a load balancer, back this with Redis, and/or
 * add AWS WAF rate rules at CloudFront (defence in depth).
 */

const crypto = require('crypto');

const WINDOW_MS = 60 * 1000;

const LIMITS = {
  auth: 5,        // login / register / forgot-password / OTP   — per IP
  payment: 15,    // /payment/* (quote, order, verify)          — per user/IP
  search: 30,     // full-text search (?_q=)                    — per IP
  authed: 300,    // authenticated user APIs                    — per JWT
  publicGet: 100, // public GET                                 — per IP
  write: 30,      // unauthenticated writes                     — per IP
};

const buckets = new Map(); // key -> { count, reset }

function hit(key, limit) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now >= b.reset) { b = { count: 0, reset: now + WINDOW_MS }; buckets.set(key, b); }
  b.count += 1;
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count), reset: b.reset };
}

// periodic cleanup of expired buckets
const timer = setInterval(() => {
  const now = Date.now();
  for (const [k, b] of buckets) if (now >= b.reset) buckets.delete(k);
}, WINDOW_MS);
if (timer.unref) timer.unref();

module.exports = () => async (ctx, next) => {
  const path = ctx.path || '';
  if (!path.startsWith('/api')) return next(); // admin panel + uploads untouched

  const ip = ctx.ip || 'unknown';
  const bearer = ctx.request.header.authorization || '';

  // Hash the WHOLE token. Slicing a fixed prefix off a JWT does not identify the
  // user: the first 36 characters are the base64 of the constant `{"alg":"HS256",
  // "typ":"JWT"}` header, so every logged-in visitor would land in one shared
  // bucket and a single person checking out could 429 everybody else.
  const tokenKey = bearer.startsWith('Bearer ')
    ? crypto.createHash('sha256').update(bearer.slice(7)).digest('hex').slice(0, 32)
    : null;

  let limit, key;
  if (path.startsWith('/api/auth') || path.includes('/otp')) {
    limit = LIMITS.auth; key = `auth:${ip}`;
  } else if (path.startsWith('/api/payment')) {
    limit = LIMITS.payment; key = `pay:${tokenKey || ip}`;
  } else if (tokenKey) {
    limit = LIMITS.authed; key = `authed:${tokenKey}`;
  } else if (ctx.query && ctx.query._q !== undefined) {
    limit = LIMITS.search; key = `search:${ip}`;
  } else if (ctx.method === 'GET') {
    limit = LIMITS.publicGet; key = `get:${ip}`;
  } else {
    limit = LIMITS.write; key = `write:${ip}`;
  }

  const r = hit(key, limit);
  ctx.set('X-RateLimit-Limit', String(limit));
  ctx.set('X-RateLimit-Remaining', String(r.remaining));
  if (!r.ok) {
    ctx.set('Retry-After', String(Math.ceil((r.reset - Date.now()) / 1000)));
    return ctx.throw(429, 'Too many requests — please slow down and try again shortly.');
  }
  return next();
};
