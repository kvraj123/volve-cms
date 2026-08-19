module.exports = ({ env }) => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),

  /**
   * The public URL Strapi believes it is served at.
   *
   * Behind nginx this MUST be set (`PUBLIC_URL=https://api.myvolve.com`). Strapi
   * uses it to build absolute URLs — including the Google SSO `redirect_uri`. Left
   * blank, Strapi derives it from the proxied request and produces
   * `http://localhost:1337/...`, which Google rejects as a redirect_uri mismatch
   * and which makes admin-panel asset URLs wrong.
   */
  url: env('PUBLIC_URL', undefined),

  /**
   * Trust `X-Forwarded-*` from nginx, so `ctx.ip` is the real client IP (the
   * rate-limit middleware keys on it — without this every request looks like it
   * comes from 127.0.0.1 and one visitor can exhaust everyone's quota) and Koa
   * knows the request arrived over HTTPS.
   *
   * MUST be the nested `{ koa }` shape. Strapi v5 reads `server.proxy.koa`
   * (`@strapi/core/dist/services/server/index.js`: `proxy: config.get('server.proxy.koa')`)
   * — the bare `proxy: true` that was correct in v4 resolves to `undefined` here and is
   * silently ignored. That left `app.proxy` false in production, so Koa saw nginx's
   * forwarded HTTPS request as plain HTTP and refused to set the Secure `koa.sess`
   * cookie: `GET /api/connect/google` died with "Cannot send secure cookie over
   * unencrypted connection" (a 500 with no other symptom, since it's the only route
   * that signs a cookie). It also meant every visitor shared one rate-limit bucket.
   *
   * Sibling keys `proxy.global/http/https` are a different feature (outgoing HTTP
   * proxy for Strapi's own requests) — don't confuse them with this one.
   */
  proxy: { koa: env.bool('IS_PROXIED', false) },

  app: {
    keys: env.array('APP_KEYS'),
  },
  webhooks: {
    populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
  },
});
