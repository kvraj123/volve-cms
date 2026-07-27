module.exports = [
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
    config: {
      origin: ['http://localhost:4200', 'http://127.0.0.1:4200'],
    },
  },
  'strapi::poweredBy',
  'strapi::query',
  'strapi::body',
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
];
