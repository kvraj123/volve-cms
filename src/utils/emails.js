'use strict';

const VENUE = 'Volve Studio, Andheri West, Mumbai 400053';
const money = (n) => 'INR ' + Number(n || 0).toLocaleString('en-IN');

function shell(inner) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;background:#0a0705;padding:24px">
    <div style="max-width:600px;margin:0 auto;background:#fffdf7;border-radius:12px;overflow:hidden">
      <div style="background:#0a0705;padding:22px;text-align:center;color:#c9a24b;font-size:22px;letter-spacing:6px">VOLVE</div>
      <div style="padding:28px;color:#333">${inner}</div>
      <div style="padding:16px 28px;background:#f4ecdd;color:#877a62;font-size:12px;text-align:center">Volve Studio &middot; Andheri West, Mumbai &middot; automated message.</div>
    </div></div>`;
}

function itemRows(items) {
  return (items || []).map((it) => {
    const meta = [it.date, (it.startTime && it.endTime) ? (it.startTime + ' - ' + it.endTime) : '', it.instructor ? ('with ' + it.instructor) : ''].filter(Boolean).join(' &middot; ');
    return `<tr>
      <td style="padding:10px 0;border-bottom:1px solid #eee">
        <strong>${it.title || 'Class'}</strong><br>
        <span style="color:#777;font-size:13px">${meta}</span>
        ${it.priceLabel ? `<br><span style="color:#999;font-size:12px">${it.priceLabel}</span>` : ''}
      </td>
      <td align="right" style="padding:10px 0;border-bottom:1px solid #eee;white-space:nowrap">${money(it.amount)}</td>
    </tr>`;
  }).join('');
}

function paymentSuccessHtml(order) {
  return shell(`
    <h2 style="color:#0a0705;margin:0 0 6px">Payment successful</h2>
    <p style="color:#555">Hi ${order.customerName || 'there'}, thank you for your booking. Here is your receipt.</p>
    <table style="width:100%;border-collapse:collapse;margin:16px 0">${itemRows(order.items)}
      <tr><td style="padding:12px 0"><strong>Total paid</strong></td><td align="right" style="padding:12px 0"><strong>${money(order.total)}</strong></td></tr>
    </table>
    <p style="color:#999;font-size:13px">Reference: ${order.reference}</p>`);
}

function joiningHtml(order) {
  const cards = (order.items || []).map((it) => `
    <div style="border:1px solid #e6dcc4;border-radius:10px;padding:16px;margin:12px 0">
      <div style="color:#9c7530;font-size:12px;letter-spacing:1px;text-transform:uppercase">Your booking</div>
      <div style="font-size:18px;color:#0a0705;margin:4px 0"><strong>${it.title || 'Class'}</strong></div>
      <table style="color:#555;font-size:14px">
        ${it.instructor ? `<tr><td style="padding:2px 12px 2px 0;color:#999">Instructor</td><td>${it.instructor}</td></tr>` : ''}
        ${it.date ? `<tr><td style="padding:2px 12px 2px 0;color:#999">Date</td><td>${it.date}</td></tr>` : ''}
        ${(it.startTime && it.endTime) ? `<tr><td style="padding:2px 12px 2px 0;color:#999">Time</td><td>${it.startTime} - ${it.endTime}</td></tr>` : ''}
        <tr><td style="padding:2px 12px 2px 0;color:#999">Venue</td><td>${VENUE}</td></tr>
      </table>
    </div>`).join('');
  return shell(`
    <h2 style="color:#0a0705;margin:0 0 6px">You are in! See you on the floor</h2>
    <p style="color:#555">Hi ${order.customerName || 'there'}, your spot is confirmed. Class details below:</p>
    ${cards}
    <p style="color:#555">Please arrive 10 minutes early in comfortable clothing. Reply to this email with any questions.</p>`);
}

module.exports = { paymentSuccessHtml, joiningHtml };
