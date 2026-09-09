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

const { adminResetHtml, adminResetText } = require('../src/utils/emails');

module.exports = ({ env }) => ({
  auth: {
    secret: env('ADMIN_JWT_SECRET'),
  },

  /**
   * "Forgot your password?" on /admin/auth/login.
   *
   * Strapi builds the link itself as `<admin absolute URL>/auth/reset-password?code=…`,
   * so **PUBLIC_URL must be set in production** (config/server.js) — otherwise the
   * email arrives pointing at http://localhost:1337 and the reset can't be opened.
   * Sending needs SMTP_HOST + SMTP_PASSWORD (config/plugins.js); without them the
   * request fails at the email step, which is the usual reason this "does nothing".
   *
   * `from` matters too: the default is a strapi.io address, and GoDaddy's SMTP
   * refuses to relay a From it doesn't own. Site visitors have their own template
   * — see `configurePasswordReset` in src/index.js.
   */
  forgotPassword: {
    from: env('EMAIL_FROM', 'Karan@myvolve.com'),
    replyTo: env('EMAIL_REPLY_TO', env('EMAIL_FROM', 'Karan@myvolve.com')),
    emailTemplate: {
      subject: 'Reset your VOLVE admin password',
      html: adminResetHtml(),
      text: adminResetText(),
    },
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
