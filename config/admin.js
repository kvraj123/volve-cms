/**
 * Maps a content type to the public page that renders it, so the admin's
 * Preview panel opens the real site instead of showing "Set up preview".
 *
 * Keep in step with `web/src/app/app.routes.ts`. A type that has no page of its
 * own returns null, which is how Strapi is told not to offer a preview at all —
 * better than sending an editor to a 404.
 */
const PREVIEW_ROUTES = {
  'api::home-page.home-page': () => '/',
  'api::about-page.about-page': () => '/about',
  'api::instructor.instructor': () => '/about',
  'api::team-member.team-member': () => '/about',
  'api::gallery-item.gallery-item': () => '/gallery',
  'api::community-event.community-event': () => '/events',
  'api::session.session': () => '/',
  'api::testimonial.testimonial': () => '/',
  'api::dance-class.dance-class': () => '/services',
  'api::blog-post.blog-post': (doc) => (doc && doc.slug ? `/blog/${doc.slug}` : '/blog'),
  'api::service.service': (doc) => (doc && doc.key ? `/services/${doc.key}` : '/services'),
};

module.exports = ({ env }) => ({
  auth: {
    secret: env('ADMIN_JWT_SECRET'),
  },

  /**
   * Live preview. `FRONTEND_URL` must be the public site origin and must also
   * appear in `allowedOrigins`, or the admin refuses to frame it.
   */
  preview: {
    enabled: true,
    config: {
      allowedOrigins: [env('FRONTEND_URL', 'http://localhost:4200')],
      async handler(uid, { documentId, locale, status }) {
        const build = PREVIEW_ROUTES[uid];
        if (!build) return null;

        // Slug-based routes need the entry itself to build the path.
        let doc = null;
        if (build.length > 0) {
          try {
            doc = await strapi.documents(uid).findOne({ documentId, locale, status });
          } catch {
            doc = null;
          }
        }

        const base = env('FRONTEND_URL', 'http://localhost:4200').replace(/\/$/, '');
        return `${base}${build(doc)}`;
      },
    },
  },

  apiToken: {
    salt: env('API_TOKEN_SALT'),
  },
  transfer: {
    token: {
      salt: env('TRANSFER_TOKEN_SALT'),
    },
  },
  secrets: {
    encryptionKey: env('ENCRYPTION_KEY'),
  },
  flags: {
    nps: env.bool('FLAG_NPS', true),
    promoteEE: env.bool('FLAG_PROMOTE_EE', true),
    docLinks: env.bool('FLAG_DOC_LINKS', true),
  },
});
