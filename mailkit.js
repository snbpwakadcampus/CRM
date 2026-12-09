// ✉️ Mail kit — every email the portal sends looks like it comes from the college itself:
// the college's name in the sender, replies go to the college's admission email, the college's colour in the header.
// A college can also connect its OWN Gmail (Apps Script sender) so emails go out from its own address.
const tenant = require('./tenant');

module.exports = function mailkit(C) {
  const { db } = C;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NBSP_BRAND = 'Yash&nbsp;InfoTech'; // &nbsp; keeps the credit line from being renamed to the college
  const relayState = new Map(); // url → { at, ok }

  async function relayOk(url) {
    if (!url) return true; // SMTP
    const s = relayState.get(url);
    if (s && Date.now() - s.at < 10 * 60 * 1000) return s.ok;
    let ok = false;
    try { const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(8000) }); ok = /-mailer v[2-9]/.test(await r.text()); } catch { ok = false; }
    relayState.set(url, { at: Date.now(), ok }); return ok;
  }
  async function senderSettings() { return (await db.getSetting('mail_sender', null)) || {}; }
  // the college's own Gmail sender (if connected and working), else the platform sender
  async function route() {
    const own = await senderSettings();
    if (own.url && own.ok) return { url: own.url, own: true };
    return { url: process.env.MAIL_WEBHOOK_URL || '', own: false };
  }
  async function ready() {
    if (!C.getMailer()) return false;
    const r = await route();
    return relayOk(r.url);
  }
  const fromName = () => `${tenant.cur().short || tenant.cur().name} Admissions`;
  async function replyTo() {
    const s = await db.getSetting('admission_settings', {});
    return s.replyTo || tenant.cur().email || C.ALERT_EMAIL_TO() || undefined;
  }

  // ---------- the email layout ----------
  function layout({ title, intro, rows = [], button, note, footer }) {
    const t = tenant.cur(), color = /^#[0-9a-f]{6}$/i.test(t.color || '') ? t.color : '#0B1F4B';
    const tbl = rows.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:14px 0;font-size:14px">${rows.map(([k, v]) => `<tr><td style="padding:8px 10px;color:#64748b;border-bottom:1px solid #eef2f7;width:38%">${esc(k)}</td><td style="padding:8px 10px;color:#0f172a;font-weight:600;border-bottom:1px solid #eef2f7">${esc(v)}</td></tr>`).join('')}</table>` : '';
    const btn = button ? `<p style="margin:20px 0"><a href="${esc(button.url)}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:700">${esc(button.label)}</a></p><p style="font-size:12px;color:#64748b;word-break:break-all">If the button does not work, copy this link: ${esc(button.url)}</p>` : '';
    const contact = [t.address || t.city, t.email, t.phone && ('+91 ' + t.phone)].filter(Boolean).map(esc).join(' · ');
    return `<div style="background:#f4f6fb;padding:22px 10px;font-family:Arial,Helvetica,sans-serif"><div style="max-width:600px;margin:0 auto;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #e2e8f0">
      <div style="background:${color};color:#fff;padding:18px 22px"><div style="font-size:18px;font-weight:700">${esc(t.name)}</div><div style="font-size:12px;color:#FFD8A8;margin-top:2px">Admissions ${esc(C.ACADEMIC_YEAR())}</div></div>
      <div style="padding:22px;color:#0f172a;font-size:14.5px;line-height:1.6"><h2 style="margin:0 0 10px;font-size:19px;color:${color}">${esc(title)}</h2>${intro ? `<p style="margin:0 0 8px">${esc(intro).replace(/\n/g, '<br>')}</p>` : ''}${tbl}${btn}${note ? `<p style="font-size:13px;color:#475569;background:#f8fafc;border-radius:10px;padding:10px 12px">${esc(note).replace(/\n/g, '<br>')}</p>` : ''}${footer ? `<p>${esc(footer)}</p>` : ''}</div>
      <div style="padding:14px 22px;background:#f8fafc;font-size:12px;color:#64748b">${contact}<br>This is an automatic email from the ${esc(t.name)} admission office. Admission CRM by ${NBSP_BRAND}.</div></div></div>`;
  }
  const textOf = ({ title, intro, rows = [], button, note, footer }) => [title, intro, rows.map(([k, v]) => `${k}: ${v}`).join('\n'), button && `${button.label}: ${button.url}`, note, footer, `— ${tenant.cur().name} admission office`].filter(Boolean).join('\n\n');

  async function log(kind, to, subject, status, error) {
    const hint = String(to || '').replace(/^(.).*?(.)@/, '$1•••$2@');
    try { await db.insertRow('email_log', { kind, to_hint: hint, subject: String(subject).slice(0, 150), status, error: error ? String(error).slice(0, 200) : null, at: new Date().toISOString() }); } catch { /* table not ready */ }
  }
  // send one email; never throws unless `strict`
  async function send({ to, subject, kind = 'other', strict = false, ...content }) {
    try {
      if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to)) throw new Error('no valid email address');
      if (!(await ready())) throw new Error('email is not switched on (Google mailer script v2 needed)');
      const r = await route();
      await C.getMailer().sendMail({ to, subject, text: textOf(content), html: layout(content), name: fromName(), replyTo: await replyTo(), via: r.url || undefined });
      await log(kind, to, subject, 'sent');
      return { ok: true };
    } catch (e) {
      await log(kind, to, subject, 'failed', e.message);
      if (strict) throw e;
      return { ok: false, error: e.message };
    }
  }
  return { send, ready, layout, route, relayOk, senderSettings, esc };
};
