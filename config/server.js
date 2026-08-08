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
   */
  proxy: env.bool('IS_PROXIED', false),

  app: {
    keys: env.array('APP_KEYS'),
  },
  webhooks: {
    populateRelations: env.bool('WEBHOOKS_POPULATE_RELATIONS', false),
  },
});
