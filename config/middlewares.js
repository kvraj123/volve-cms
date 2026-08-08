/**
 * CORS origins come from `CORS_ORIGINS` (comma-separated) so the same build runs
 * locally and in production without an edit. Defaults to the dev frontend.
 *
 *   local  CORS_ORIGINS=http://localhost:4200,http://127.0.0.1:4200
 *   prod   CORS_ORIGINS=https://myvolve.com,https://www.myvolve.com
 *
 * Include BOTH the apex and www if both resolve — a browser sends the exact
 * Origin it loaded, and a missing `www.` variant is a classic prod-only CORS
 * failure. Never use `*`: the auth and payment endpoints are credentialed.
 */
const DEFAULT_ORIGINS = ['http://localhost:4200', 'http://127.0.0.1:4200'];

module.exports = ({ env }) => {
  const origin = env('CORS_ORIGINS')
    ? env('CORS_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_ORIGINS;

  return [
    'strapi::logger',
    'strapi::errors',
    'global::rate-limit',
    {
      name: 'strapi::security',
      config: {
        contentSecurityPolicy: {
          useDefaults: true,
          directives: {
            'connect-src': ["'self'", 'https:'],
            // allow media library previews/downloads from S3 (and CloudFront if used)
            'img-src': ["'self'", 'data:', 'blob:', 'market-assets.strapi.io', '*.amazonaws.com'],
            'media-src': ["'self'", 'data:', 'blob:', '*.amazonaws.com'],
            upgradeInsecureRequests: null,
          },
        },
      },
    },
    {
      name: 'strapi::cors',
      config: { origin },
    },
    'strapi::poweredBy',
    'strapi::query',
    'strapi::body',
    'strapi::session',
    'strapi::favicon',
    'strapi::public',
  ];
};
