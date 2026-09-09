'use strict';

/**
 * Transactional email templates (VOLVE brand: dark + gold, serif headings).
 *
 * Email HTML is not web HTML — everything here is deliberately old-fashioned:
 *   - nested <table role="presentation"> layout, never flex/grid (Outlook uses Word to render)
 *   - every style inlined; the one <style> block is progressive enhancement only
 *   - solid background colours, no background-image (Outlook drops them)
 *   - buttons are a <td bgcolor> wrapping the <a>, not a padded <a> (Outlook ignores that padding)
 *   - web-safe fonts only — Georgia stands in for Cinzel/Cormorant, Arial for Jost
 *   - the logo is an absolute public URL (S3), because email clients can't read local files
 *
 * IMPORTANT: order `items` arrive from the browser (`POST /api/orders/checkout` body),
 * so every interpolated value goes through esc(). Never drop a raw value into these
 * templates — that would be an HTML-injection hole in an email we send on the user's behalf.
 *
 * Two templates:
 *   welcomeHtml(user)  — sent once, on account creation (local register AND Google SSO)
 *   bookingHtml(order) — sent on checkout; doubles as the entry pass shown at the studio
 */

/**
 * The studio address, and whether to print it.
 *
 * SHOW_VENUE is false while the location isn't fixed: an email is archived in
 * someone's inbox forever, and a booking confirmation that doubles as an entry
 * pass must not name a door that may move. Every use below is guarded, so
 * flipping this back to true restores the address in the footer, the welcome
 * and enquiry sign-offs, and each booked line's Venue row — nothing else to
 * change. The web site's copy is hidden in the same spirit: see the commented
 * blocks in `web/src/app/pages/contact.component.ts` and `shared/footer.component.ts`.
 */
const SHOW_VENUE = false;
const VENUE =
  'Bungalow No.128, Aram Nagar Part-1, Seven Bungalows, Andheri (W), Mumbai-400006.';
const SITE = (process.env.SITE_URL || 'https://myvolve.com').replace(/\/$/, '');
const LOGO =
  process.env.EMAIL_LOGO_URL ||
  `https://${process.env.AWS_BUCKET || 'myvolve-634848780496-ap-south-1-an'}.s3.${
    process.env.AWS_REGION || 'ap-south-1'
  }.amazonaws.com/media/volve-logo-email.png`;

// --- brand palette (mirrors web/src/styles.scss) ---
const C = {
  ink: '#0b0907',
  inkSoft: '#171310',
  goldLight: '#f9d77e',
  gold: '#e2a534',
  goldDeep: '#c8801a',
  cream: '#fffdf7',
  creamAlt: '#f7f0e2',
  border: '#e9dcc1',
  text: '#3a332b',
  muted: '#8b8073',
};

const SERIF = "Georgia,'Times New Roman',Times,serif";
const SANS = "Arial,Helvetica,'Segoe UI',sans-serif";
const MONO = "'Courier New',Courier,monospace";

/** Escape anything user-supplied before it goes into the HTML. */
function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const money = (n) => 'INR ' + Number(n || 0).toLocaleString('en-IN');

/** '2026-08-08' → 'Sat, 8 Aug 2026'. Leaves free-text dates untouched. */
function fmtDate(value) {
  if (!value) return '';
  const d = new Date(value);
  if (isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

const firstName = (name) => String(name || '').trim().split(/[\s@.]+/)[0] || 'there';
const titleCase = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * Table-based CTA button (Outlook-safe).
 * Both variants sit on the CREAM card, so the outline variant uses the DEEP gold for
 * its label — the light gold from the dark theme is unreadable on cream.
 */
function button(label, href, { solid = true } = {}) {
  const bg = solid ? C.gold : C.cream;
  const fg = solid ? C.ink : C.goldDeep;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 6px 10px 0;display:inline-block">
    <tr><td align="center" bgcolor="${bg}" style="border:1px solid ${C.gold};border-radius:6px">
      <a href="${esc(href)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:13px;font-weight:bold;letter-spacing:1.4px;text-transform:uppercase;color:${fg};text-decoration:none">${esc(
    label
  )}</a>
    </td></tr></table>`;
}

// Why-you-got-this line in the footer. Must match reality per template: the studio
// enquiry copy is internal, and a contact-form sender may have no account at all.
const FOOTER_ACCOUNT =
  "You're receiving this because you have a Volve account. This is an automated message — just reply if you need us.";
const FOOTER_ENQUIRER =
  "You're receiving this because you sent us a message through myvolve.com. This is an automated confirmation — a real person reads your replies.";
const FOOTER_INTERNAL = 'Internal notification from the myvolve.com contact form.';

/** Outer chrome: preheader, dark logo header, cream card, footer. */
function shell({ preheader = '', body = '', footerNote = FOOTER_ACCOUNT }) {
  return `<!doctype html>
<html lang="en" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="only">
<meta name="supported-color-schemes" content="only">
<title>VOLVE</title>
<!--[if mso]><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml><![endif]-->
<style>
  @media only screen and (max-width:620px){
    .vw{width:100%!important}
    .vpad{padding-left:22px!important;padding-right:22px!important}
    .vh1{font-size:25px!important}
    .vref{font-size:22px!important;letter-spacing:4px!important}
    .vstack{display:block!important;width:100%!important;text-align:left!important}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${C.ink};-webkit-text-size-adjust:100%">
  <div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all">${esc(
    preheader
  )}</div>

  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.ink}">
    <tr><td align="center" style="padding:28px 12px">

      <table role="presentation" class="vw" cellpadding="0" cellspacing="0" border="0" width="600" style="width:600px;max-width:600px">

        <!-- logo header -->
        <tr><td align="center" bgcolor="${C.ink}" style="padding:8px 20px 26px">
          <a href="${SITE}" style="text-decoration:none">
            <img src="${LOGO}" width="210" alt="VOLVE" style="display:block;width:210px;max-width:70%;height:auto;border:0;outline:none;text-decoration:none">
          </a>
        </td></tr>

        <!-- card -->
        <tr><td bgcolor="${C.cream}" style="border-radius:14px 14px 0 0;border-top:3px solid ${C.gold}">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">
            <tr><td class="vpad" style="padding:36px 40px 34px">${body}</td></tr>
          </table>
        </td></tr>

        <!-- footer -->
        <tr><td bgcolor="${C.creamAlt}" class="vpad" style="border-radius:0 0 14px 14px;padding:22px 40px 26px;text-align:center;font-family:${SANS};font-size:12px;line-height:20px;color:${C.muted}">
          <div style="font-family:${SERIF};font-size:13px;letter-spacing:3px;color:${C.goldDeep};text-transform:uppercase">Arts &middot; Movement &middot; Community &middot; Transformation</div>
          <div style="height:14px;line-height:14px">&nbsp;</div>
          ${SHOW_VENUE ? `<div>${esc(VENUE)}</div>` : ''}
          <div style="padding-top:4px">
            <a href="${SITE}" style="color:${C.goldDeep};text-decoration:none">myvolve.com</a>
            &nbsp;&middot;&nbsp;
            <a href="${SITE}/classes" style="color:${C.goldDeep};text-decoration:none">Classes</a>
            &nbsp;&middot;&nbsp;
            <a href="${SITE}/events" style="color:${C.goldDeep};text-decoration:none">Events</a>
            &nbsp;&middot;&nbsp;
            <a href="${SITE}/contact" style="color:${C.goldDeep};text-decoration:none">Contact</a>
          </div>
          <div style="padding-top:10px;color:#a89c8a">${esc(footerNote)}</div>
        </td></tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

const h1 = (text) =>
  `<h1 class="vh1" style="margin:0;font-family:${SERIF};font-size:29px;line-height:36px;font-weight:normal;color:${C.ink}">${text}</h1>`;

const eyebrow = (text) =>
  `<div style="font-family:${SANS};font-size:11px;font-weight:bold;letter-spacing:2.6px;text-transform:uppercase;color:${C.goldDeep};padding-bottom:10px">${esc(
    text
  )}</div>`;

const para = (text, extra = '') =>
  `<p style="margin:14px 0 0;font-family:${SANS};font-size:15px;line-height:25px;color:${C.text};${extra}">${text}</p>`;

const rule = `<div style="border-top:1px solid ${C.border};height:1px;line-height:1px;margin:26px 0">&nbsp;</div>`;

/* ------------------------------------------------------------------ *
 *  1. Welcome — sent once when an account is created
 * ------------------------------------------------------------------ */

const PERKS = [
  ['Book in seconds', 'Pick any class on the calendar and pay online — your spot is held instantly.'],
  ['Every style, every level', 'Contemporary, hip-hop, ballet, Bollywood, heels, yoga and more. Beginners always welcome.'],
  ['Your bookings, in one place', 'Every class and pass you book lives under “My Events”, with its entry reference.'],
];

function welcomeHtml(user = {}) {
  const name = titleCase(firstName(user.username || user.email));
  const perks = PERKS.map(
    ([t, d]) => `
    <tr>
      <td width="26" valign="top" style="padding:9px 0;font-family:${SERIF};font-size:16px;color:${C.gold};line-height:24px">&#10022;</td>
      <td valign="top" style="padding:9px 0;font-family:${SANS};font-size:14px;line-height:22px;color:${C.text}">
        <strong style="color:${C.ink}">${esc(t)}</strong><br><span style="color:${C.muted}">${esc(d)}</span>
      </td>
    </tr>`
  ).join('');

  return shell({
    preheader: `Welcome to Volve, ${name} — your account is ready. Here's how to book your first class.`,
    body: `
      ${eyebrow('Welcome to the studio')}
      ${h1(`Hello ${esc(name)}, welcome to <span style="color:${C.goldDeep}">VOLVE</span>`)}
      ${para(
        `We're so glad you're here. Your account is ready, which means the whole studio — every class, workshop, event and pass — is now a couple of taps away.`
      )}
      ${para(
        `Volve isn't just a place to take class. It's a community built on artistry, movement and transformation, and from today you're part of it.`
      )}

      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:24px 0 6px;background:${C.creamAlt};border:1px solid ${C.border};border-radius:10px">
        <tr><td style="padding:16px 20px">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%">${perks}</table>
        </td></tr>
      </table>

      <div style="padding-top:20px">
        ${button('Browse classes', `${SITE}/classes`)}
        ${button('See what’s on', `${SITE}/events`, { solid: false })}
      </div>

      ${rule}
      ${para(
        `Your sign-in email is <strong style="color:${C.ink}">${esc(
          user.email || ''
        )}</strong>. Keep this message — it's a handy reminder of which address your bookings live under.`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}
      ${para(
        `Questions before your first class? Just reply to this email — a real person reads it.`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}
      ${para(
        `See you on the floor,<br><strong style="color:${C.ink}">Team Volve</strong>`,
        `font-family:${SERIF};font-size:15px`
      )}`,
  });
}

function welcomeText(user = {}) {
  const name = titleCase(firstName(user.username || user.email));
  return [
    `VOLVE — Arts · Movement · Community · Transformation`,
    ``,
    `Hello ${name}, welcome to VOLVE.`,
    ``,
    `Your account is ready, so every class, workshop, event and pass is now a couple of taps away.`,
    ``,
    ...PERKS.map(([t, d]) => `* ${t} — ${d}`),
    ``,
    `Browse classes: ${SITE}/classes`,
    `What's on:     ${SITE}/events`,
    ``,
    `Your sign-in email is ${user.email || ''}.`,
    `Questions? Just reply to this email.`,
    ``,
    `See you on the floor,`,
    `Team Volve`,
    SHOW_VENUE ? VENUE : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/* ------------------------------------------------------------------ *
 *  2. Booking confirmation — receipt + the entry pass shown at the door
 * ------------------------------------------------------------------ */

/** One booked line: a dated session (instructor/date/time) or a pass (free-text `meta`). */
function itemCard(it) {
  const rows = [];
  if (it.instructor) rows.push(['Instructor', esc(it.instructor)]);
  if (it.date) rows.push(['Date', esc(fmtDate(it.date))]);
  if (it.startTime && it.endTime) rows.push(['Time', `${esc(it.startTime)} &ndash; ${esc(it.endTime)}`]);
  if (it.meta) rows.push(['Includes', esc(it.meta)]);
  if (it.priceLabel) rows.push(['Booked as', esc(it.priceLabel)]);
  if (SHOW_VENUE) rows.push(['Venue', esc(VENUE)]);

  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 12px;background:${
    C.cream
  };border:1px solid ${C.border};border-left:3px solid ${C.gold};border-radius:8px">
    <tr><td style="padding:16px 18px">
      <div style="font-family:${SERIF};font-size:18px;line-height:24px;color:${C.ink};padding-bottom:8px">${esc(
    it.title || 'Class'
  )}</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        ${rows
          .map(
            ([k, v]) =>
              `<tr><td valign="top" style="padding:3px 14px 3px 0;font-family:${SANS};font-size:12px;letter-spacing:.6px;text-transform:uppercase;color:${C.muted};white-space:nowrap">${k}</td>
               <td valign="top" style="padding:3px 0;font-family:${SANS};font-size:14px;line-height:21px;color:${C.text}">${v}</td></tr>`
          )
          .join('')}
      </table>
    </td></tr></table>`;
}

function receiptRows(items) {
  return (items || [])
    .map((it) => {
      const sub = [
        it.date ? fmtDate(it.date) : '',
        it.startTime && it.endTime ? `${it.startTime} – ${it.endTime}` : '',
        it.priceLabel || it.meta || '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `<tr>
        <td style="padding:9px 0;border-bottom:1px solid ${C.border};font-family:${SANS};font-size:14px;color:${C.text}">
          ${esc(it.title || 'Class')}
          ${sub ? `<br><span style="font-size:12px;color:${C.muted}">${esc(sub)}</span>` : ''}
        </td>
        <td align="right" valign="top" style="padding:9px 0;border-bottom:1px solid ${C.border};font-family:${SANS};font-size:14px;color:${C.text};white-space:nowrap">${money(
        it.amount
      )}</td>
      </tr>`;
    })
    .join('');
}

function bookingHtml(order = {}) {
  const name = titleCase(firstName(order.customerName || order.email));
  const ref = esc(order.reference || '');
  const items = order.items || [];
  const paidOn = order.createdAt ? fmtDate(order.createdAt) : '';

  return shell({
    preheader: `Booking confirmed · ${order.reference || ''} — show this email at the studio.`,
    body: `
      ${eyebrow('Booking confirmed')}
      ${h1(`You're in, ${esc(name)}. See you on the floor.`)}
      ${para(
        `Your payment went through and your ${
          items.length > 1 ? 'spots are' : 'spot is'
        } confirmed. This email is your entry pass — keep it handy.`
      )}

      <!-- entry pass -->
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:26px 0 8px;background:${
        C.ink
      };border-radius:12px">
        <tr><td align="center" style="padding:24px 22px 10px">
          <div style="font-family:${SANS};font-size:10px;font-weight:bold;letter-spacing:2.6px;text-transform:uppercase;color:${
            C.gold
          }">Entry reference</div>
          <div class="vref" style="font-family:${MONO};font-size:29px;line-height:40px;font-weight:bold;letter-spacing:6px;color:${
            C.goldLight
          };padding:8px 0 2px;word-break:break-all">${ref}</div>
        </td></tr>
        <tr><td align="center" style="padding:0 22px 22px">
          <div style="border-top:1px dashed rgba(249,215,126,.34);height:1px;line-height:1px;margin:6px 0 14px">&nbsp;</div>
          <div style="font-family:${SANS};font-size:13px;line-height:21px;color:#d9cfbe">
            Show this email (or read out the reference) at the studio front desk to check in.
          </div>
        </td></tr>
      </table>

      ${rule}

      <div style="font-family:${SERIF};font-size:19px;color:${C.ink};padding-bottom:14px">What you booked</div>
      ${items.map(itemCard).join('')}

      <!-- receipt -->
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:22px 0 0">
        <tr><td colspan="2" style="font-family:${SANS};font-size:11px;font-weight:bold;letter-spacing:2.2px;text-transform:uppercase;color:${
          C.muted
        };padding-bottom:6px">Payment receipt</td></tr>
        ${receiptRows(items)}
        <tr>
          <td style="padding:14px 0 0;font-family:${SERIF};font-size:17px;color:${C.ink}">Total paid</td>
          <td align="right" style="padding:14px 0 0;font-family:${SERIF};font-size:19px;color:${
            C.goldDeep
          };white-space:nowrap"><strong>${money(order.total)}</strong></td>
        </tr>
        <tr><td colspan="2" style="padding-top:10px;font-family:${SANS};font-size:12px;line-height:20px;color:${C.muted}">
          Reference ${ref}${paidOn ? ` &middot; paid ${esc(paidOn)}` : ''}${
      order.status ? ` &middot; status ${esc(order.status)}` : ''
    }<br>Billed to ${esc(order.email || '')}
        </td></tr>
      </table>

      ${rule}

      <div style="font-family:${SERIF};font-size:19px;color:${C.ink};padding-bottom:4px">Before you come in</div>
      ${para(
        `Arrive <strong style="color:${C.ink}">10 minutes early</strong> so you can change and settle in. Wear something you can move freely in, and bring a water bottle — mats and props are provided.`
      )}
      ${para(
        `Need to reschedule? Reply to this email at least 12 hours before your class and we'll sort it out.`
      )}

      <div style="padding-top:22px">
        ${button('View my bookings', `${SITE}/my-events`)}
        ${button('Book another class', `${SITE}/classes`, { solid: false })}
      </div>

      ${para(
        `Thank you for dancing with us,<br><strong style="color:${C.ink}">Team Volve</strong>`,
        `font-family:${SERIF};font-size:15px;padding-top:6px`
      )}`,
  });
}

function bookingText(order = {}) {
  const name = titleCase(firstName(order.customerName || order.email));
  const lines = [
    `VOLVE — BOOKING CONFIRMED`,
    ``,
    `You're in, ${name}. Your payment went through and your spot is confirmed.`,
    ``,
    `ENTRY REFERENCE: ${order.reference || ''}`,
    `Show this email (or read out the reference) at the studio front desk to check in.`,
    ``,
    `WHAT YOU BOOKED`,
  ];
  for (const it of order.items || []) {
    lines.push(`- ${it.title || 'Class'}`);
    if (it.instructor) lines.push(`    Instructor: ${it.instructor}`);
    if (it.date) lines.push(`    Date: ${fmtDate(it.date)}`);
    if (it.startTime && it.endTime) lines.push(`    Time: ${it.startTime} - ${it.endTime}`);
    if (it.meta) lines.push(`    Includes: ${it.meta}`);
    if (it.priceLabel) lines.push(`    Booked as: ${it.priceLabel}`);
    if (SHOW_VENUE) lines.push(`    Venue: ${VENUE}`);
    lines.push(`    ${money(it.amount)}`);
  }
  lines.push(
    ``,
    `TOTAL PAID: ${money(order.total)}`,
    `Reference ${order.reference || ''} · billed to ${order.email || ''}`,
    ``,
    `BEFORE YOU COME IN`,
    `Arrive 10 minutes early, wear something you can move in, bring water.`,
    `Need to reschedule? Reply at least 12 hours before your class.`,
    ``,
    `My bookings: ${SITE}/my-events`,
    ``,
    `Thank you for dancing with us,`,
    `Team Volve`
  );
  if (SHOW_VENUE) lines.push(VENUE);
  return lines.join('\n');
}

/* ------------------------------------------------------------------ *
 *  3. Contact-form enquiry — one copy to the studio, one to the sender
 * ------------------------------------------------------------------ */

/** Label/value rows for the enquiry details. */
function detailRows(pairs) {
  return pairs
    .filter(([, v]) => v)
    .map(
      ([k, v]) =>
        `<tr>
          <td valign="top" style="padding:6px 16px 6px 0;font-family:${SANS};font-size:11px;font-weight:bold;letter-spacing:1.2px;text-transform:uppercase;color:${C.muted};white-space:nowrap">${esc(
          k
        )}</td>
          <td valign="top" style="padding:6px 0;font-family:${SANS};font-size:14px;line-height:22px;color:${C.text}">${v}</td>
        </tr>`
    )
    .join('');
}

/** Internal copy — what the studio inbox receives. Reply-to is set to the enquirer. */
function enquiryStudioHtml(e = {}) {
  const rows = detailRows([
    ['Name', esc(e.name)],
    ['Email', `<a href="mailto:${esc(e.email)}" style="color:${C.goldDeep};text-decoration:none">${esc(e.email)}</a>`],
    ['Phone', e.phone ? `<a href="tel:${esc(e.phone)}" style="color:${C.goldDeep};text-decoration:none">${esc(e.phone)}</a>` : ''],
    ['Interested in', esc(e.interest)],
    ['Received', esc(fmtDate(e.createdAt || new Date().toISOString()))],
  ]);

  return shell({
    preheader: `${e.interest || 'Enquiry'} — ${e.name || ''} <${e.email || ''}>`,
    footerNote: FOOTER_INTERNAL,
    body: `
      ${eyebrow('New website enquiry')}
      ${h1(`${esc(e.interest || 'General enquiry')}`)}
      ${para(
        `Someone just sent a message through the contact form. Hit <strong style="color:${C.ink}">Reply</strong> and it goes straight to them.`,
        `font-size:14px`
      )}

      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:22px 0 0;background:${C.creamAlt};border:1px solid ${C.border};border-radius:10px">
        <tr><td style="padding:18px 20px"><table role="presentation" cellpadding="0" cellspacing="0" border="0">${rows}</table></td></tr>
      </table>

      <div style="font-family:${SANS};font-size:11px;font-weight:bold;letter-spacing:2.2px;text-transform:uppercase;color:${C.muted};padding:26px 0 8px">Message</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:${C.cream};border:1px solid ${C.border};border-left:3px solid ${C.gold};border-radius:8px">
        <tr><td style="padding:16px 18px;font-family:${SANS};font-size:15px;line-height:25px;color:${C.text};white-space:pre-wrap">${esc(
      e.message
    )}</td></tr>
      </table>

      ${rule}
      ${para(
        `Saved in the admin panel under <strong style="color:${C.ink}">Content Manager &rarr; Enquiry</strong>${
          e.id ? ` (#${esc(e.id)})` : ''
        }, where you can mark it handled.`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}`,
  });
}

function enquiryStudioText(e = {}) {
  return [
    `NEW WEBSITE ENQUIRY — ${e.interest || 'General enquiry'}`,
    ``,
    `Name:          ${e.name || ''}`,
    `Email:         ${e.email || ''}`,
    e.phone ? `Phone:         ${e.phone}` : null,
    `Interested in: ${e.interest || ''}`,
    `Received:      ${fmtDate(e.createdAt || new Date().toISOString())}`,
    ``,
    `MESSAGE`,
    e.message || '',
    ``,
    `Reply to this email to answer them directly.`,
    `Saved in the admin panel under Content Manager -> Enquiry${e.id ? ` (#${e.id})` : ''}.`,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/** Acknowledgement — what the person who filled the form receives. */
function enquiryAckHtml(e = {}) {
  const name = titleCase(firstName(e.name || e.email));
  return shell({
    preheader: `Thanks ${name} — we've got your message and we'll be in touch shortly.`,
    footerNote: FOOTER_ENQUIRER,
    body: `
      ${eyebrow('Message received')}
      ${h1(`Thanks ${esc(name)}, we've got it.`)}
      ${para(
        `Your message has landed with the Volve team. A real person will read it and get back to you shortly — usually within one working day.`
      )}
      ${para(`Here's what you sent us, for your records:`, `font-size:14px;color:${C.muted}`)}

      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:18px 0 0;background:${C.creamAlt};border:1px solid ${C.border};border-radius:10px">
        <tr><td style="padding:18px 20px">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0">${detailRows([
            ['Interested in', esc(e.interest)],
            ['Your email', esc(e.email)],
            ['Your phone', esc(e.phone)],
          ])}</table>
          <div style="border-top:1px solid ${C.border};height:1px;line-height:1px;margin:14px 0">&nbsp;</div>
          <div style="font-family:${SANS};font-size:14px;line-height:24px;color:${C.text};white-space:pre-wrap">${esc(
      e.message
    )}</div>
        </td></tr>
      </table>

      ${para(`While you wait, have a look around — you can book a class online any time.`)}
      <div style="padding-top:16px">
        ${button('Browse classes', `${SITE}/classes`)}
        ${button('See what’s on', `${SITE}/events`, { solid: false })}
      </div>

      ${rule}
      ${para(
        `Didn't send this? Someone may have typed your address by mistake — you can safely ignore this email.`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}
      ${para(`See you on the floor,<br><strong style="color:${C.ink}">Team Volve</strong>`, `font-family:${SERIF};font-size:15px`)}`,
  });
}

function enquiryAckText(e = {}) {
  const name = titleCase(firstName(e.name || e.email));
  return [
    `VOLVE — MESSAGE RECEIVED`,
    ``,
    `Thanks ${name}, we've got it.`,
    ``,
    `Your message has landed with the Volve team. A real person will read it and`,
    `get back to you shortly — usually within one working day.`,
    ``,
    `WHAT YOU SENT`,
    `Interested in: ${e.interest || ''}`,
    `Your email:    ${e.email || ''}`,
    e.phone ? `Your phone:    ${e.phone}` : null,
    ``,
    e.message || '',
    ``,
    `Browse classes: ${SITE}/classes`,
    `What's on:      ${SITE}/events`,
    ``,
    `Didn't send this? You can safely ignore this email.`,
    ``,
    `See you on the floor,`,
    `Team Volve`,
    SHOW_VENUE ? VENUE : null,
  ]
    .filter((l) => l !== null)
    .join('\n');
}

/* ------------------------------------------------------------------ *
 *  4. Password reset — the emailed link, for the site AND the admin panel
 * ------------------------------------------------------------------ */

/**
 * These two are not sent by `sendMail` — they are TEMPLATES that Strapi renders
 * itself, so they contain lodash placeholders rather than finished values:
 *
 *   site   `<%= URL %>?code=<%= TOKEN %>`   (users-permissions; URL comes from the
 *                                            `email_reset_password` advanced setting)
 *   admin  `<%= url %>`                     (the admin panel builds the whole link)
 *
 * The link is built through a sentinel because `button()` escapes its href — run
 * `<%=` through esc() and it becomes `&lt;%=`, which renders as literal text in
 * the email and leaves the button pointing nowhere. Nothing else in the HTML may
 * contain `<%`, or Strapi's renderer will try to evaluate it.
 *
 * Deliberately no user data in the body: the value would be interpolated raw by
 * the renderer (not through esc()), and the reader already knows whose inbox
 * this is. See `configurePasswordReset` in `cms/src/index.js`.
 */
const LINK = '__VOLVE_RESET_LINK__';

function resetBody({ heading, intro, expiry }) {
  return shell({
    preheader: 'Reset your Volve password — this link is single-use and expires shortly.',
    body: `
      ${eyebrow('Password reset')}
      ${h1(heading)}
      ${para(intro)}

      <div style="padding-top:22px">
        ${button('Choose a new password', LINK)}
      </div>

      ${para(
        `Or paste this into your browser:<br><span style="font-family:${MONO};font-size:12px;color:${C.goldDeep};word-break:break-all">${LINK}</span>`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}

      ${rule}
      ${para(
        `${esc(expiry)} <strong style="color:${C.ink}">If you didn't ask for this, ignore this email</strong> — your password stays exactly as it is, and the link above does nothing until it's used.`,
        `font-size:13px;line-height:22px;color:${C.muted}`
      )}
      ${para(
        `Team Volve`,
        `font-family:${SERIF};font-size:15px`
      )}`,
  });
}

/** Site visitors (`/api/auth/forgot-password`). */
function resetPasswordHtml() {
  return resetBody({
    heading: `Reset your <span style="color:${C.goldDeep}">VOLVE</span> password`,
    intro: `Someone — hopefully you — asked to reset the password on this Volve account. Use the button below to choose a new one.`,
    expiry: 'This link can only be used once and expires shortly.',
  }).replace(new RegExp(LINK, 'g'), '<%= URL %>?code=<%= TOKEN %>');
}

// No plain-text alternate for the site one: the users-permissions controller
// sends `text: emailBody, html: emailBody` — one rendered template for both — so
// a separate text version would be silently discarded. The admin panel below
// does take one.

/** Admin panel (Settings → forgot password). Its variables are lowercase. */
function adminResetHtml() {
  return resetBody({
    heading: `Reset your <span style="color:${C.goldDeep}">VOLVE</span> admin password`,
    intro: `A password reset was requested for your Volve admin account. Use the button below to set a new one — it opens the admin panel.`,
    expiry: 'This link can only be used once.',
  }).replace(new RegExp(LINK, 'g'), '<%= url %>');
}

function adminResetText() {
  return [
    `VOLVE — RESET YOUR ADMIN PASSWORD`,
    ``,
    `A password reset was requested for your Volve admin account.`,
    `Open the link below to set a new one:`,
    ``,
    `<%= url %>`,
    ``,
    `This link can only be used once.`,
    `If you didn't ask for this, ignore this email - your password stays as it is.`,
    ``,
    `Team Volve`,
  ].join('\n');
}

module.exports = {
  welcomeHtml,
  welcomeText,
  resetPasswordHtml,
  adminResetHtml,
  adminResetText,
  bookingHtml,
  bookingText,
  enquiryStudioHtml,
  enquiryStudioText,
  enquiryAckHtml,
  enquiryAckText,
  esc,
  fmtDate,
  money,
};
