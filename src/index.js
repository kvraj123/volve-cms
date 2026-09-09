'use strict';

/**
 * On boot we do two things so the Angular app can read content with zero
 * manual setup in the admin panel:
 *   1. grant the PUBLIC role find/findOne on our 4 collections
 *   2. seed each collection once (only if empty)
 *
 * The seed intentionally includes a couple of EXTRA entries (e.g. a "Breaking"
 * class and an extra event) that aren't in the Angular hardcoded fallback —
 * so when content is served from Strapi you can literally see more items than
 * when it falls back to local data. Clear proof the switch works.
 */

const { welcomeHtml, welcomeText, resetPasswordHtml } = require('./utils/emails');
const { sendMail } = require('./utils/mailer');

const UIDS = [
  'api::dance-class.dance-class',
  'api::instructor.instructor',
  'api::testimonial.testimonial',
  'api::community-event.community-event',
  'api::session.session',
  'api::service.service',
  'api::gallery-item.gallery-item',
  'api::blog-post.blog-post',
  'api::team-member.team-member',
];

// Single types expose only `find` (there is no findOne route for them).
const SINGLE_UIDS = ['api::about-page.about-page', 'api::home-page.home-page'];

// YYYY-MM-DD for "today + n days" (local) — seeds always land on current/future dates.
function dayOffset(n) {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

async function setPublicPermissions(strapi) {
  const publicRole = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: 'public' } });
  if (!publicRole) return;

  const grant = async (actionId) => {
    const existing = await strapi.db
      .query('plugin::users-permissions.permission')
      .findOne({ where: { action: actionId, role: publicRole.id } });
    if (!existing) {
      await strapi.db.query('plugin::users-permissions.permission').create({
        data: { action: actionId, role: publicRole.id },
      });
      strapi.log.info(`[seed] public permission enabled: ${actionId}`);
    }
  };

  for (const uid of UIDS) {
    for (const action of ['find', 'findOne']) await grant(`${uid}.${action}`);
  }
  for (const uid of SINGLE_UIDS) await grant(`${uid}.find`);
}

// Grant specific action(s) to the AUTHENTICATED (logged-in) role.
async function setAuthenticatedPermissions(strapi, actions) {
  const role = await strapi.db
    .query('plugin::users-permissions.role')
    .findOne({ where: { type: 'authenticated' } });
  if (!role) return;
  for (const action of actions) {
    const existing = await strapi.db
      .query('plugin::users-permissions.permission')
      .findOne({ where: { action, role: role.id } });
    if (!existing) {
      await strapi.db.query('plugin::users-permissions.permission').create({ data: { action, role: role.id } });
      strapi.log.info(`[seed] authenticated permission enabled: ${action}`);
    }
  }
}

/**
 * Send the welcome email whenever an account is created.
 *
 * Subscribed at the DATABASE layer on purpose: every signup path lands here —
 * `POST /api/auth/local/register`, Google SSO (`/api/connect/google`, where
 * users-permissions creates the user itself), and an admin adding a user by hand.
 * Hooking the register controller instead would silently miss SSO signups.
 *
 * Deliberately NOT awaited: a slow or dead SMTP host must not hold up the
 * registration response. sendMail swallows its own errors, so nothing can reject
 * here and no signup can fail because of email.
 */
function enableWelcomeEmail(strapi) {
  strapi.db.lifecycles.subscribe({
    models: ['plugin::users-permissions.user'],

    afterCreate(event) {
      const user = event.result || {};
      if (!user.email) return;
      void sendMail(strapi, {
        to: user.email,
        subject: 'Welcome to VOLVE — your account is ready',
        html: welcomeHtml(user),
        text: welcomeText(user),
      });
    },
  });
  strapi.log.info('[email] welcome-email hook active on user creation');
}

/**
 * Configure Google SSO from the environment instead of by hand in the admin panel.
 *
 * Two different URLs are involved and mixing them up is the usual reason SSO
 * "silently doesn't work":
 *   - Google's *Authorised redirect URI* must be
 *       <PUBLIC_URL>/api/connect/google/callback      (the Strapi side)
 *     PUBLIC_URL comes from config/server.js — without it Strapi builds this from
 *     the request and, behind nginx, gets `http://localhost:1337`, which Google
 *     then rejects as a redirect_uri mismatch.
 *   - `callback` below is where Strapi sends the browser *after* a successful
 *     login, i.e. the Angular route that trades the access token for a JWT
 *       <FRONTEND_URL>/connect/google/redirect       (pages/google-redirect.component.ts)
 *
 * Only runs when both env vars are set; otherwise whatever is configured in the
 * admin panel is left untouched.
 */
async function configureGoogleProvider(strapi) {
  const key = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.GOOGLE_CLIENT_SECRET;
  if (!key || !secret) {
    strapi.log.info('[sso] GOOGLE_CLIENT_ID/SECRET not set — leaving provider config as-is');
    return;
  }

  const frontend = (process.env.FRONTEND_URL || process.env.SITE_URL || 'http://localhost:4200').replace(/\/$/, '');
  const store = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'grant' });
  const grant = (await store.get()) || {};

  grant.google = {
    ...(grant.google || {}),
    enabled: true,
    icon: 'google',
    key,
    secret,
    callback: `${frontend}/connect/google/redirect`,
    scope: ['email', 'profile'],
  };

  await store.set({ value: grant });
  strapi.log.info(`[sso] Google provider enabled → returns to ${frontend}/connect/google/redirect`);
}

/**
 * Configure the "forgot password" email from the environment, the same way the
 * Google provider is — code is the source of truth, nothing to click in the admin.
 *
 * Two settings have to agree or the flow breaks in a way that looks like a bug
 * in the frontend:
 *   - `advanced.email_reset_password` is the URL Strapi puts in the email. It
 *     must be the ANGULAR route (`<FRONTEND_URL>/reset-password`), not a Strapi
 *     one — Strapi has no reset page of its own for site users. The controller
 *     appends `?code=<token>`, which is what `pages/reset-password.component.ts`
 *     reads. Out of the box this is `http://localhost:1337/admin`, so a
 *     production email would send a customer into the admin panel.
 *   - the `email.reset_password` template's `from`, or the mail goes out as
 *     `no-reply@strapi.io` and GoDaddy's SMTP refuses to send it.
 *
 * Sending itself still needs SMTP_HOST + SMTP_PASSWORD (config/plugins.js) —
 * without them the request 500s at the email step, which is the usual reason a
 * reset "silently does nothing" in a fresh clone.
 */
async function configurePasswordReset(strapi) {
  const frontend = (process.env.FRONTEND_URL || process.env.SITE_URL || 'http://localhost:4200').replace(/\/$/, '');
  const from = process.env.EMAIL_FROM || 'Karan@myvolve.com';

  const advancedStore = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' });
  const advanced = (await advancedStore.get()) || {};
  const resetUrl = `${frontend}/reset-password`;
  if (advanced.email_reset_password !== resetUrl) {
    await advancedStore.set({ value: { ...advanced, email_reset_password: resetUrl } });
  }

  const emailStore = strapi.store({ type: 'plugin', name: 'users-permissions', key: 'email' });
  const email = (await emailStore.get()) || {};
  const existing = email.reset_password || {};

  email.reset_password = {
    display: 'Email.template.reset_password',
    icon: 'sync',
    ...existing,
    options: {
      ...(existing.options || {}),
      from: { name: 'VOLVE', email: from },
      response_email: '',
      object: 'Reset your VOLVE password',
      // The controller sends this one rendered string as BOTH text and html —
      // there is no separate plain-text field to fill in here.
      message: resetPasswordHtml(),
    },
  };

  await emailStore.set({ value: email });
  strapi.log.info(`[auth] password-reset email points at ${resetUrl}`);
}

async function seed(strapi, uid, rows) {
  const count = await strapi.db.query(uid).count();
  if (count > 0) return;
  for (const data of rows) {
    await strapi.documents(uid).create({ data });
  }
  strapi.log.info(`[seed] ${uid}: inserted ${rows.length} entries`);
}

const CLASSES = [
  { order: 1, slug: 'contemporary', title: 'Contemporary', style: 'Contemporary', level: 'All levels', duration: '60 min', description: 'Fluid, expressive movement blending technique with raw emotion. Build strength, control, and artistry.', image: 'images/class-contemporary.jpg' },
  { order: 2, slug: 'hip-hop', title: 'Hip-Hop', style: 'Urban', level: 'All levels', duration: '60 min', description: 'High-energy grooves, isolations, and freestyle. Find your rhythm and own the floor.', image: 'images/class-hiphop.jpg' },
  { order: 3, slug: 'ballet', title: 'Ballet', style: 'Classical', level: 'Beginner → Advanced', duration: '75 min', description: 'Timeless classical technique — poise, alignment, and grace that elevate every style you dance.', image: 'images/class-ballet.jpg' },
  { order: 4, slug: 'yoga-flow', title: 'Yoga Flow', style: 'Wellness', level: 'All levels', duration: '60 min', description: 'Breath-led movement to lengthen, strengthen, and restore. The perfect complement to dance.', image: 'images/class-yoga.jpg' },
  { order: 5, slug: 'heels', title: 'Heels', style: 'Commercial', level: 'Intermediate', duration: '60 min', description: 'Confidence in motion. Sharp, sensual choreography that celebrates power and self-expression.', image: 'images/class-heels.jpg' },
  { order: 6, slug: 'lyrical', title: 'Lyrical', style: 'Contemporary', level: 'All levels', duration: '60 min', description: 'Tell a story through movement — where technique meets feeling and music becomes motion.', image: 'images/class-lyrical.jpg' },
  { order: 7, slug: 'breaking', title: 'Breaking', style: 'Street', level: 'All levels', duration: '75 min', description: 'Toprock, footwork, freezes, and power moves. The original street style — added live from Strapi.', image: 'images/class-breaking.jpg' },
];

const INSTRUCTORS = [
  { order: 1, slug: 'maya-rivera', name: 'Maya Rivera', role: 'Contemporary & Lyrical', bio: 'Former company dancer with 12 years on international stages. Maya teaches movement as storytelling.', image: 'images/instructor-maya.jpg', specialties: ['Contemporary', 'Lyrical', 'Improv'] },
  { order: 2, slug: 'jordan-cole', name: 'Jordan Cole', role: 'Hip-Hop & Heels', bio: 'Choreographer for music videos and live tours. Jordan brings stage-ready energy to every class.', image: 'images/instructor-jordan.jpg', specialties: ['Hip-Hop', 'Heels', 'Commercial'] },
  { order: 3, slug: 'priya-shah', name: 'Priya Shah', role: 'Ballet & Technique', bio: 'Royal-trained ballet instructor focused on clean lines, strength, and lifelong fundamentals.', image: 'images/instructor-priya.jpg', specialties: ['Ballet', 'Pointe', 'Conditioning'] },
  { order: 4, slug: 'alex-monroe', name: 'Alex Monroe', role: 'Yoga & Movement', bio: 'Breath-work and mobility specialist helping dancers move freely and recover stronger.', image: 'images/instructor-alex.jpg', specialties: ['Yoga', 'Mobility', 'Breathwork'] },
];

const TESTIMONIALS = [
  { order: 1, quote: 'VOLVE is more than a dance studio — it’s a family. I’ve grown so much as a dancer and as a person.', author: 'Alexa M.' },
  { order: 2, quote: 'The instructors are incredible and the energy in every class is unmatched. I leave feeling stronger every time.', author: 'Jordan T.' },
  { order: 3, quote: 'A space where you can truly be yourself, connect with others, and transform through movement.', author: 'Priya S.' },
];

const YOGA_PRICES = [
  { label: '1 Session (offline)', amount: 1200 },
  { label: '5 Session Pack', amount: 5000 },
  { label: 'Monthly Unlimited', amount: 8000 },
];
const DANCE_PRICES = [
  { label: '1 Session (offline)', amount: 900 },
  { label: '4 Session Pack', amount: 3200 },
  { label: 'Monthly Unlimited', amount: 6500 },
];

function sessions() {
  return [
    { title: 'Offline Hatha Yoga Class', instructor: 'Tanvi Mehra', date: dayOffset(0), startTime: '07:00 AM', endTime: '08:30 AM', level: 'All', mode: 'Offline', description: 'Breath-led Hatha yoga to build flexibility, calm, and core strength. Mats provided.', image: 'images/session-yoga.jpg', prices: YOGA_PRICES },
    { title: 'Bollywood Regular Class', instructor: 'Arunima Dey', date: dayOffset(0), startTime: '12:30 PM', endTime: '01:30 PM', level: 'All', mode: 'Offline', description: 'High-energy Bollywood choreography — expressive, fun, and great cardio.', image: 'images/session-bollywood.jpg', prices: DANCE_PRICES },
    { title: 'Contemporary Flow', instructor: 'Maya Rivera', date: dayOffset(1), startTime: '10:30 AM', endTime: '11:30 AM', level: 'Intermediate', mode: 'Offline', description: 'Fluid contemporary movement blending technique with raw emotion.', image: 'images/session-contemporary.jpg', prices: DANCE_PRICES },
    { title: 'Hip-Hop Basics', instructor: 'Jordan Cole', date: dayOffset(1), startTime: '05:00 PM', endTime: '06:00 PM', level: 'Beginner', mode: 'Offline', description: 'Grooves, isolations, and your first routine. No experience needed.', image: 'images/session-hiphop.jpg', prices: DANCE_PRICES },
    { title: 'Ballet Technique', instructor: 'Priya Shah', date: dayOffset(3), startTime: '06:30 PM', endTime: '07:45 PM', level: 'All', mode: 'Offline', description: 'Classical barre and centre work for poise, alignment, and grace.', image: 'images/session-ballet.jpg', prices: DANCE_PRICES },
    { title: 'Offline Hatha Yoga Class', instructor: 'Tanvi Mehra', date: dayOffset(4), startTime: '07:00 AM', endTime: '08:30 AM', level: 'All', mode: 'Offline', description: 'Breath-led Hatha yoga to build flexibility, calm, and core strength.', image: 'images/session-yoga.jpg', prices: YOGA_PRICES },
    { title: 'Heels Choreography', instructor: 'Jordan Cole', date: dayOffset(4), startTime: '07:00 PM', endTime: '08:00 PM', level: 'Intermediate', mode: 'Offline', description: 'Confident, powerful choreography in heels. Celebrate self-expression.', image: 'images/session-heels.jpg', prices: DANCE_PRICES },
  ];
}

// ---- image helpers (Unsplash demo imagery; admins can upload real media later) ----
// Seed images now live on S3 (migrated). Points at the configured bucket, so a
// fresh DB re-seeds with the S3 URLs. Falls back to the current bucket if env is unset.
const S3_BASE = process.env.AWS_BUCKET
  ? `https://${process.env.AWS_BUCKET}.s3.${process.env.AWS_REGION || 'ap-south-1'}.amazonaws.com`
  : 'https://myvolve-634848780496-ap-south-1-an.s3.ap-south-1.amazonaws.com';
const u = (id) => `${S3_BASE}/media/unsplash-${id}.jpg`;

// Events page. `eventDate` drives the day/month chip + sorting, `serviceSlug` is the
// service page a card opens (where the passes are added to the cart). Dates are
// relative to today so the seeded line-up is always upcoming.
const EVENTS = [
  {
    order: 1, featured: true, kicker: 'Annual Showcase', title: 'Volve Presents: In Motion', kind: 'Showcase',
    eventDate: dayOffset(42), time: '6:30 PM', venue: 'Andheri West, Mumbai', serviceSlug: 'community',
    description: 'Our flagship evening of performance — every style under the Volve roof on one stage, danced by the community that built it. A night of artistry, nerves and standing ovations.',
    image: u('1492684223066-81342ee5ff30'),
  },
  {
    order: 2, title: 'Heels Technique Intensive', kind: 'Workshop',
    eventDate: dayOffset(17), time: '5:00 PM', venue: 'Studio One', serviceSlug: 'studios',
    description: 'A two-hour deep dive into control, confidence and lines. All levels welcome.',
    image: u('1535525153412-5a42439a210d'),
  },
  {
    order: 3, title: 'Open Floor Friday', kind: 'Social',
    eventDate: dayOffset(24), time: '7:30 PM', venue: 'Main Hall', serviceSlug: 'social',
    description: 'No class, no pressure — just music, movement and the community. Bring a friend.',
    image: u('1470229722913-7c0e2dbbafd3'),
  },
  {
    order: 4, title: 'Sanctum Sunday: Breath & Stillness', kind: 'Wellness',
    eventDate: dayOffset(29), time: '8:00 AM', venue: 'The Sanctum', serviceSlug: 'sanctum',
    description: 'A slow morning of guided breathwork and restorative movement to reset the week.',
    image: u('1518310383802-640c2de311b2'),
  },
  {
    order: 5, title: 'Move for a Cause: Charity Class', kind: 'Community',
    eventDate: dayOffset(36), time: '11:00 AM', venue: 'Main Hall', serviceSlug: 'community',
    description: 'A pay-what-you-can mega-class with every rupee going to our community partners.',
    image: u('1508700115892-45ecd05ae2ad'),
  },
];

const SERVICES = [
  {
    order: 1, key: 'studios', slug: 'studios', icon: 'classes', title: 'Volve Studios',
    shortDescription: 'Dance classes across contemporary, hip-hop, ballet, Bollywood, heels and more — for every level.',
    tagline: 'Where movement becomes mastery.',
    heroImageUrl: u('1535525153412-5a42439a210d'),
    whyTitle: 'Why Volve Studios?',
    whyPoints: [
      { title: 'World-class faculty', text: 'Learn from performers who have toured and taught internationally.' },
      { title: 'Every level welcome', text: 'From first-timers to pros — structured progressions for all.' },
      { title: 'A real community', text: 'A family that moves, inspires and evolves together.' },
    ],
    testimonialQuote: 'Volve Studios is more than a dance class — it changed the way I see myself.',
    testimonialAuthor: 'Ananya, Studios member',
    offerings: [
      { title: 'Contemporary & Lyrical', description: 'Fluid, expressive technique that turns emotion into motion.' },
      { title: 'Hip-Hop & Heels', description: 'High-energy grooves and confident, stage-ready choreography.' },
      { title: 'Ballet & Technique', description: 'Classical foundations that elevate every style you dance.' },
    ],
    plans: [
      { name: 'Drop-In', price: 900, period: 'per class', features: 'Any single class\nAll levels\nNo commitment', highlighted: false },
      { name: 'Monthly', price: 6500, period: 'per month', features: 'Unlimited classes\nAll styles\nPriority booking', highlighted: true },
      { name: 'Quarterly', price: 17000, period: '3 months', features: 'Unlimited classes\nGuest workshops\n1 free event pass', highlighted: false },
    ],
  },
  {
    order: 2, key: 'fitness', slug: 'fitness', icon: 'spark', title: 'Volve Fitness',
    shortDescription: 'Dance-driven fitness — cardio, strength and conditioning that never feels like a workout.',
    tagline: 'Move well. Feel strong.',
    heroImageUrl: u('1518611012118-696072aa579a'),
    whyTitle: 'Why Volve Fitness?',
    whyPoints: [
      { title: 'Fun over reps', text: 'Sweat through choreography, not boring sets.' },
      { title: 'Coach-led', text: 'Certified trainers keep you safe and progressing.' },
    ],
    testimonialQuote: 'I actually look forward to my workouts now.',
    testimonialAuthor: 'Rhea, Fitness member',
    offerings: [
      { title: 'Dance Cardio', description: 'Burn calories to choreography that flies by.' },
      { title: 'Strength & Sculpt', description: 'Build lean strength with movement-based conditioning.' },
      { title: 'Mobility', description: 'Move freely and recover stronger.' },
    ],
    plans: [
      { name: 'Drop-In', price: 700, period: 'per class', features: 'Any single class\nAll levels', highlighted: false },
      { name: 'Monthly', price: 5000, period: 'per month', features: 'Unlimited classes\nBody composition check', highlighted: true },
    ],
  },
  {
    order: 3, key: 'sanctum', slug: 'sanctum', icon: 'transformation', title: 'The Sanctum',
    shortDescription: 'Yoga, meditation and mindfulness to restore balance — the still centre of movement.',
    tagline: 'Stillness is also movement.',
    heroImageUrl: u('1518310383802-640c2de311b2'),
    whyTitle: 'Why The Sanctum?',
    whyPoints: [
      { title: 'Breath-led', text: 'Practices designed around your breath and nervous system.' },
      { title: 'All bodies', text: 'Gentle, accessible sessions for every ability.' },
    ],
    testimonialQuote: 'I leave every session calmer and more myself.',
    testimonialAuthor: 'Kabir, Sanctum member',
    offerings: [
      { title: 'Hatha Yoga', description: 'Build flexibility, calm and core strength.' },
      { title: 'Guided Meditation', description: 'Quiet the mind and reset your focus.' },
      { title: 'Breathwork', description: 'Regulate energy and release tension.' },
    ],
    plans: [
      { name: 'Drop-In', price: 800, period: 'per class', features: 'Any single session\nMats provided', highlighted: false },
      { name: 'Monthly Unlimited', price: 5500, period: 'per month', features: 'Unlimited sessions\nMonthly sound bath', highlighted: true },
    ],
  },
  {
    order: 4, key: 'wedding', slug: 'wedding', icon: 'spark', title: 'Wedding Choreography',
    shortDescription: 'Sangeet and wedding choreography that makes your big day unforgettable.',
    tagline: 'Your story, choreographed.',
    heroImageUrl: u('1519741497674-611481863552'),
    whyTitle: 'Why choreograph with us?',
    whyPoints: [
      { title: 'Bespoke routines', text: 'Custom pieces for couples, families and squads.' },
      { title: 'Any skill level', text: 'We make everyone look great — no experience needed.' },
    ],
    testimonialQuote: 'Our sangeet was the talk of the wedding!',
    testimonialAuthor: 'Neha & Arjun',
    offerings: [
      { title: 'Couple Routines', description: 'A show-stopping first dance made just for you.' },
      { title: 'Family & Squad', description: 'Group sets that get everyone on the floor.' },
      { title: 'Full Sangeet', description: 'End-to-end direction for the whole event.' },
    ],
    plans: [
      { name: 'Single Routine', price: 15000, period: 'package', features: '4 sessions\n1 routine\nMusic editing', highlighted: false },
      { name: 'Full Sangeet', price: 45000, period: 'package', features: 'Up to 5 routines\nUnlimited squad\nOn-stage direction', highlighted: true },
    ],
  },
  {
    order: 5, key: 'social', slug: 'social', icon: 'community', title: 'Social Dancing',
    shortDescription: 'Salsa, bachata and partner dancing — connect, lead, follow and have fun.',
    tagline: 'Dance is a conversation.',
    heroImageUrl: u('1470229722913-7c0e2dbbafd3'),
    whyTitle: 'Why social dancing?',
    whyPoints: [
      { title: 'Meet people', text: 'The friendliest way to make new friends in the city.' },
      { title: 'No partner needed', text: 'Come solo — we rotate so everyone dances.' },
    ],
    testimonialQuote: 'I came alone and left with a whole crew.',
    testimonialAuthor: 'Sana, Social member',
    offerings: [
      { title: 'Salsa', description: 'Fast, fiery and endlessly fun.' },
      { title: 'Bachata', description: 'Smooth, sensual and beginner-friendly.' },
      { title: 'Social Nights', description: 'Practice everything on our open floor.' },
    ],
    plans: [
      { name: 'Drop-In', price: 600, period: 'per class', features: 'Any single class\nNo partner needed', highlighted: false },
      { name: 'Monthly', price: 4000, period: 'per month', features: 'Unlimited classes\nFree Friday socials', highlighted: true },
    ],
  },
  {
    order: 6, key: 'online', slug: 'online', icon: 'classes', title: 'Volve Online',
    shortDescription: 'Learn from anywhere with live and on-demand classes and courses.',
    tagline: 'The studio, wherever you are.',
    heroImageUrl: u('1544367567-0f2fcb009e0b'),
    whyTitle: 'Why Volve Online?',
    whyPoints: [
      { title: 'Learn anywhere', text: 'Stream live or catch up on demand.' },
      { title: 'Structured courses', text: 'Progression paths from beginner to advanced.' },
    ],
    testimonialQuote: 'Studio-quality teaching from my living room.',
    testimonialAuthor: 'Dev, Online member',
    offerings: [
      { title: 'Live Classes', description: 'Join real-time sessions with our faculty.' },
      { title: 'On-Demand Library', description: 'Hundreds of classes to learn at your pace.' },
      { title: 'Courses', description: 'Step-by-step programs with feedback.' },
    ],
    plans: [
      { name: 'Monthly', price: 999, period: 'per month', features: 'All live classes\nFull library', highlighted: true },
      { name: 'Annual', price: 9999, period: 'per year', features: 'Everything monthly\n2 months free', highlighted: false },
    ],
  },
  {
    order: 7, key: 'community', slug: 'community', icon: 'community', title: 'Community',
    shortDescription: 'Events, workshops, showcases and socials that bring dancers together.',
    tagline: 'Be part of something greater.',
    heroImageUrl: u('1508700115892-45ecd05ae2ad'),
    whyTitle: 'Why our community?',
    whyPoints: [
      { title: 'Always something on', text: 'Workshops, showcases and socials year-round.' },
      { title: 'Give back', text: 'Outreach and scholarship programs for all.' },
    ],
    testimonialQuote: 'The community is the reason I stayed.',
    testimonialAuthor: 'Meera, member',
    offerings: [
      { title: 'Workshops', description: 'Intensives with guest artists.' },
      { title: 'Showcases', description: 'Perform on a real stage.' },
      { title: 'Socials', description: 'Free-form dancing and good company.' },
    ],
    plans: [
      { name: 'Event Pass', price: 500, period: 'per event', features: 'Single event entry', highlighted: false },
      { name: 'Season Pass', price: 3000, period: 'season', features: 'All community events\nPriority seating', highlighted: true },
    ],
  },
  {
    order: 8, key: 'merchandise', slug: 'merchandise', icon: 'spark', title: 'Merchandise',
    shortDescription: 'Wear the movement — apparel and gear designed for dancers.',
    tagline: 'Carry the culture.',
    heroImageUrl: u('1441984904996-e0b6ba687e04'),
    whyTitle: 'Why our merch?',
    whyPoints: [
      { title: 'Made for movement', text: 'Comfortable, durable, studio-tested.' },
      { title: 'Limited drops', text: 'Fresh designs every season.' },
    ],
    testimonialQuote: 'Softest hoodie I own — and it looks great.',
    testimonialAuthor: 'Ishan, member',
    offerings: [
      { title: 'Apparel', description: 'Tees, hoodies and joggers built to move.' },
      { title: 'Accessories', description: 'Bottles, totes and more.' },
      { title: 'Limited Drops', description: 'Seasonal collaborations.' },
    ],
    plans: [
      { name: 'Member Discount', price: 0, period: 'always', features: '10% off for members', highlighted: false },
    ],
  },
];

const GALLERY = [
  { order: 1, title: 'Contemporary showcase', category: 'Performances', imageUrl: u('1508700115892-45ecd05ae2ad') },
  { order: 2, title: 'Hip-hop cypher', category: 'Classes', imageUrl: u('1535525153412-5a42439a210d') },
  { order: 3, title: 'Studio session', category: 'Studio', imageUrl: u('1544367567-0f2fcb009e0b') },
  { order: 4, title: 'Ballet barre', category: 'Classes', imageUrl: u('1518611012118-696072aa579a') },
  { order: 5, title: 'Wedding sangeet', category: 'Performances', imageUrl: u('1519741497674-611481863552') },
  { order: 6, title: 'Sound bath', category: 'Workshops', imageUrl: u('1518310383802-640c2de311b2') },
  { order: 7, title: 'Social night', category: 'Performances', imageUrl: u('1470229722913-7c0e2dbbafd3') },
  { order: 8, title: 'Summer intensive', category: 'Workshops', imageUrl: u('1509909756405-be0199881695') },
];

const BLOGS = [
  { order: 1, slug: 'why-everyone-should-dance', title: 'Why everyone should dance (yes, everyone)', excerpt: 'Dance isn’t about being good — it’s about being free. Here’s why movement belongs to every body.', author: 'Team Volve', category: 'Movement', date: '2026-06-01', coverUrl: u('1495791185843-c73f2269f669'), featured: true, body: 'Dance is for everyone. This is a demo article body — edit it in the Strapi admin.' },
  { order: 2, slug: 'beginners-guide-to-hip-hop', title: 'A beginner’s guide to hip-hop', excerpt: 'New to hip-hop? Start here with grooves, isolations and your first routine.', author: 'Jordan Cole', category: 'Classes', date: '2026-05-20', coverUrl: u('1535525153412-5a42439a210d'), featured: false, body: 'Demo article body — edit in Strapi.' },
  { order: 3, slug: 'mindfulness-for-movers', title: 'Mindfulness for movers', excerpt: 'How breathwork and meditation make you a better, calmer dancer.', author: 'Tanvi Mehra', category: 'Wellness', date: '2026-05-05', coverUrl: u('1518310383802-640c2de311b2'), featured: false, body: 'Demo article body — edit in Strapi.' },
  { order: 4, slug: 'planning-your-sangeet', title: 'Planning your sangeet: a checklist', excerpt: 'Everything you need to choreograph an unforgettable wedding performance.', author: 'Team Volve', category: 'Weddings', date: '2026-04-18', coverUrl: u('1519741497674-611481863552'), featured: false, body: 'Demo article body — edit in Strapi.' },
];

// The About page "Meet the Team" cards — the leadership/faculty list. Editable in
// the admin panel (Content Manager → Team Member): add, edit, reorder or delete a
// card, and upload a new photo (which lands on S3 via the upload provider; the
// lifecycle hook then copies the S3 URL into `image` for the frontend).
const TEAM = [
  {
    order: 1, slug: 'karan-maru', name: 'Karan Maru',
    role: 'Founder · Head of Dance & Operations',
    bio: 'Karan founded Volve to give Mumbai a stage of its own. He shapes the artistic heartbeat of the studio — from curriculum to choreography — and keeps it running like a well-rehearsed routine.',
    image: u('1618641986557-1ecd230959aa'),
  },
  {
    order: 2, slug: 'abhishek-chowdhury', name: 'Abhishek Chowdhury',
    role: 'Co-Founder',
    bio: "Abhishek drives Volve's vision, strategy and digital experience — building a studio that's as welcoming as it is world-class, on the floor and online.",
    image: u('1622253692010-333f2da6031d'),
  },
  {
    order: 3, slug: 'volve-faculty', name: 'The Volve Faculty',
    role: 'Instructors & Mentors',
    bio: 'A hand-picked team of dancers, trainers and wellness guides — champions of the community and social-impact mission that make Volve more than a place to take class.',
    image: u('1529156069898-49953e39b3ac'),
  },
];

// About page copy (single type). Paragraphs are one per line in `storyBody`.
// Home page copy. Mirrors the Angular HARDCODED.homePage fallback exactly, so
// switching to CMS changes nothing visually until someone edits it. The service
// cards and the testimonial on that page are NOT here — they already come from
// the Service and Testimonial collections.
const HOME_PAGE = {
  heroEyebrow: 'Welcome to Volve',
  heroLede: 'Discover experiences that move, inspire & transform.',
  heroPrimaryLabel: 'Explore Our World',
  heroSecondaryLabel: 'Book a Trial',
  heroLogoUrl:
    'https://myvolve-634848780496-ap-south-1-an.s3.ap-south-1.amazonaws.com/frontend/hero-logo.png',
  pillars: [
    { icon: 'arts', title: 'Arts', text: 'Creative expression for every soul.' },
    { icon: 'movement', title: 'Movement', text: 'Strength, grace and flow in motion.' },
    { icon: 'community', title: 'Community', text: 'A family that grows and uplifts.' },
    { icon: 'transformation', title: 'Transformation', text: 'Real change that lasts a lifetime.' },
  ],
  exploreHeading: 'Explore Our World',
  exploreSub: 'Many paths, one journey. Discover the experiences that move you.',
  values: [
    { icon: 'instructors', title: 'Expert Instructors', text: 'Passionate professionals guiding your growth.' },
    { icon: 'holistic', title: 'Holistic Approach', text: 'Mind, body & soul in perfect balance.' },
    { icon: 'inclusive', title: 'Inclusive Space', text: 'Everyone is welcome. Everyone belongs.' },
    { icon: 'transformation', title: 'Transformative Impact', text: 'Real change that lasts a lifetime.' },
  ],
  stats: [
    { value: '10K+', label: 'Lives Moved' },
    { value: '8', label: 'Experiences' },
    { value: '50+', label: 'Weekly Classes' },
    { value: '100%', label: 'Positive Vibes' },
  ],
  ctaHeading: 'Ready to begin your journey?',
  ctaText: 'Join Volve and evolve with every step. Book a trial or explore everything we offer.',
  ctaPrimaryLabel: 'Book Your Trial',
  ctaSecondaryLabel: 'View Our Services',
};

const ABOUT_PAGE = {
  storyEyebrow: 'How It Began',
  storyHeading: 'Rooted in Andheri, reaching further',
  storyBody: [
    "We opened our doors in the heart of Andheri West with a handful of mirrors, a sprung floor and an idea bigger than the room. What started as evening dance classes grew into something we hadn't quite planned for — a community. People came for the choreography and stayed for the belonging.",
    "Today Volve spans dance, fitness, mindful practice, weddings, online learning and social impact — but the centre of gravity has never moved. It's still about what happens when people gather to move, create and grow together.",
  ].join('\n'),
  storyImageUrl: u('1583318432730-a19c89692612'),
  teamEyebrow: 'The People',
  teamHeading: 'Meet the Team',
};

// Single types hold exactly one entry — create it only if it doesn't exist yet.
async function seedSingle(strapi, uid, data) {
  const count = await strapi.db.query(uid).count();
  if (count > 0) return;
  await strapi.documents(uid).create({ data });
  strapi.log.info(`[seed] ${uid}: created the single entry`);
}

// The Events page moved to the cgi-bin layout (date chip, venue, click-through to the
// service passes), which needs eventDate/time/venue/serviceSlug. DBs seeded before that
// hold the previous demo events, which have none of those fields. Runs once: drops the
// UNTOUCHED original seed rows (matched by their exact seed titles — anything staff
// created or renamed is left alone) and inserts/updates the current line-up.
const LEGACY_EVENT_TITLES = [
  'Open Floor Social', 'Contemporary Intensive', 'Summer Showcase', 'Beginner Welcome Day',
];

async function upgradeEvents(strapi) {
  const uid = 'api::community-event.community-event';
  const already = await strapi.db.query(uid).count({ where: { serviceSlug: { $notNull: true } } });
  if (already > 0) return;

  for (const title of LEGACY_EVENT_TITLES) {
    const rows = await strapi.db.query(uid).findMany({ where: { title } });
    for (const row of rows) {
      await strapi.db.query(uid).delete({ where: { id: row.id } });
      strapi.log.info(`[seed] removed legacy demo event "${title}"`);
    }
  }

  for (const data of EVENTS) {
    const existing = await strapi.db.query(uid).findOne({ where: { title: data.title } });
    if (existing) {
      await strapi.db.query(uid).update({ where: { id: existing.id }, data });
      strapi.log.info(`[seed] upgraded event "${data.title}"`);
    } else {
      await strapi.documents(uid).create({ data });
      strapi.log.info(`[seed] added event "${data.title}"`);
    }
  }
}

// Ensure at least one event is marked featured (for older DBs seeded before the flag existed).
async function ensureFeaturedEvent(strapi) {
  const uid = 'api::community-event.community-event';
  const featured = await strapi.db.query(uid).count({ where: { featured: true } });
  if (featured > 0) return;
  const first = await strapi.db.query(uid).findOne({ orderBy: { order: 'desc' } });
  if (first) {
    await strapi.db.query(uid).update({ where: { id: first.id }, data: { featured: true } });
    strapi.log.info(`[seed] marked event "${first.title}" as featured`);
  }
}

module.exports = {
  register({ strapi }) {
    // The plain-string URL field that pairs with each media field (e.g. `image`
    // next to `photo`). Registering it as a custom field swaps the bare text
    // input in the admin for a thumbnail preview + "Remove image" button —
    // see `src/admin/components/ImageUrlInput.jsx`.
    //
    // No `plugin` key, so the UID is `global::image-url`. The stored type stays
    // `string`, so the DB column, the seeds below and the REST payload the
    // Angular app reads are all unchanged.
    strapi.customFields.register({ name: 'image-url', type: 'string' });
  },

  async bootstrap({ strapi }) {
    enableWelcomeEmail(strapi);
    await setPublicPermissions(strapi);
    // The money path is JWT-only: quote/order/verify used to be public, which is how
    // a client could name its own price. `order.checkout` is gone entirely.
    await setAuthenticatedPermissions(strapi, [
      'api::order.order.mine',
      'api::payment.payment.quote',
      'api::payment.payment.order',
      'api::payment.payment.verify',
    ]);
    await configureGoogleProvider(strapi);
    await configurePasswordReset(strapi);
    await seed(strapi, 'api::dance-class.dance-class', CLASSES);
    await seed(strapi, 'api::instructor.instructor', INSTRUCTORS);
    await seed(strapi, 'api::testimonial.testimonial', TESTIMONIALS);
    await seed(strapi, 'api::community-event.community-event', EVENTS);
    await seed(strapi, 'api::session.session', sessions());
    await seed(strapi, 'api::service.service', SERVICES);
    await seed(strapi, 'api::gallery-item.gallery-item', GALLERY);
    await seed(strapi, 'api::blog-post.blog-post', BLOGS);
    await seed(strapi, 'api::team-member.team-member', TEAM);
    await seedSingle(strapi, 'api::about-page.about-page', ABOUT_PAGE);
    await seedSingle(strapi, 'api::home-page.home-page', HOME_PAGE);
    await upgradeEvents(strapi);
    await ensureFeaturedEvent(strapi);
  },
};
