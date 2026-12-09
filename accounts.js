// 🔑 Account emails: every new account (college admin, counsellor, caller) gets its login details by email
// with a one-time "Set my password" link. Admins can resend them anytime; anyone can use "Forgot password?".
// Passwords are never sent by email — only a link that works once and expires.
const crypto = require('crypto');
const tenant = require('./tenant');

module.exports = function accounts(app, C) {
  const { db, sec, audit, mail } = C;
  const bcrypt = require('bcryptjs');
  const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  const now = () => new Date().toISOString();
  const H = { invite: 72, resend: 72, reset: 2, first: 0.25 }; // a first-login change link lives 15 minutes
  const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || ''));
  const strong = (p) => typeof p === 'string' && p.length >= 8 && p.length <= 72 && /[A-Za-z]/.test(p) && /\d/.test(p);
  const isCollege = () => !tenant.cur().isDefault;
  const COLLEGE_ADMIN = 0; // uid 0 = this college's main admin
  const TEMP_HOURS = 72;
  // one-time password: 10 easy-to-read characters, always letters + digits (no 0/O, 1/l/I)
  function tempPassword() {
    const L = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz', D = '23456789', all = L + D;
    let p; do { p = Array.from(crypto.randomBytes(10), (b) => all[b % all.length]).join(''); } while (!/[A-Za-z]/.test(p) || !/\d/.test(p));
    return p;
  }
  const until = () => new Date(Date.now() + TEMP_HOURS * 3600e3);
  const fmtUntil = (d) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) + ' IST';

  async function issue(uid, purpose) {
    await db.run('UPDATE account_tokens SET used_at = $1 WHERE uid = $2 AND used_at IS NULL', [now(), uid]); // older links stop working
    const token = crypto.randomBytes(24).toString('base64url');
    await db.insertRow('account_tokens', { uid, purpose, token_hash: sha(token), expires_at: new Date(Date.now() + H[purpose] * 3600e3).toISOString(), created_at: now() });
    return token;
  }
  async function byToken(token) {
    if (!token || String(token).length < 20) return null;
    const t = await db.get('SELECT * FROM account_tokens WHERE token_hash = $1', [sha(token)]);
    if (!t || t.used_at || new Date(t.expires_at) < new Date()) return null;
    return t;
  }
  const roleName = (u) => (u.kind === 'caller' ? 'Caller (calling team)' : 'Counsellor');

  // ---------- emails ----------
  // invite / resend → a ONE-TIME PASSWORD by email (must be changed at first login); reset → a one-time link
  async function sendUserLogin(req, u, purpose = 'invite') {
    const t = tenant.cur(), base = C.siteUrl(req);
    const parent = u.parent_id ? await db.getUser(u.parent_id) : null;
    let temp, exp, token;
    if (purpose === 'reset') token = await issue(u.id, 'reset');
    else { temp = tempPassword(); exp = until(); await db.updateUser(u.id, { pass_hash: await bcrypt.hash(temp, 12), must_change: true, temp_exp: exp.toISOString() }); }
    if (!validEmail(u.email)) return { ok: false, temp, error: 'This account has no email address.' };
    const subj = { invite: `Welcome to ${t.name} — your admission portal login`, resend: `Your new ${t.name} admission portal login`, reset: `Reset your ${t.name} admission portal password` }[purpose];
    const r = await mail.send({ to: u.email, subject: subj, kind: `login_${purpose}`,
      title: purpose === 'reset' ? 'Reset your password 🔑' : purpose === 'invite' ? `Welcome to the team, ${u.name.split(' ')[0]} 👋` : 'Your new login details 🔑',
      intro: purpose === 'reset' ? `Hi ${u.name}, we received a request to reset your password. Click the button to choose a new one. If you did not ask for this, ignore this email — your password stays the same.`
        : `Hi ${u.name}, ${purpose === 'invite' ? `an account has been created for you on the ${t.name} Admission CRM` : 'here are your new login details'}. Sign in with the one-time password below — you will be asked to set your own password straight away.`,
      rows: purpose === 'reset' ? [['Username', u.username]] : [['Your role', roleName(u)], ['Username', u.username], ['One-time password', temp], ...(parent ? [['Reports to', parent.name]] : []), ['Login page', `${base}/admin/login`]],
      button: purpose === 'reset' ? { label: 'Choose a new password', url: `${base}/set-password/${token}` } : { label: 'Sign in now', url: `${base}/admin/login` },
      note: purpose === 'reset' ? `This link works once and expires in ${H.reset} hours.`
        : `The one-time password works only until ${fmtUntil(exp)} and only for your first sign-in.${purpose === 'resend' ? ' Your old password no longer works.' : ''}\nForgot your password later? Click “Forgot password?” on the login page.\nNever share your password or login code with anyone — the college will never ask for it.` });
    audit(req, `login_email_${purpose}`, `${u.name} (@${u.username}) → ${sec.maskEmail(u.email)} · ${r.ok ? 'sent' : 'FAILED: ' + r.error}`, 'info');
    return { ...r, temp };
  }
  async function sendCollegeAdminLogin(req, purpose = 'invite', baseOverride) {
    const t = tenant.cur(); if (t.isDefault) return { ok: false, error: 'The main admin signs in with the password set on the server.' };
    const base = baseOverride || C.siteUrl(req);
    let temp, exp, token;
    if (purpose === 'reset') token = await issue(COLLEGE_ADMIN, 'reset');
    else { temp = tempPassword(); exp = until(); await C.setCollegeAdminHash(t.slug, await bcrypt.hash(temp, 12)); await db.setSetting('admin_must_change', { exp: exp.toISOString() }); }
    if (!validEmail(t.admin.email)) return { ok: false, temp, error: 'This college has no admin email. Add it in the college details first.' };
    const r = await mail.send({ to: t.admin.email, subject: purpose === 'reset' ? `Reset your ${t.name} admin password` : purpose === 'invite' ? `${t.name} admission portal is ready — your admin login` : `Your new ${t.name} admin login`, kind: `college_admin_${purpose}`,
      title: purpose === 'reset' ? 'Reset your admin password 🔑' : purpose === 'invite' ? 'Your admission portal is ready 🎉' : 'Your new admin login 🔑',
      intro: purpose === 'reset' ? `Hi ${t.admin.name}, we received a request to reset the admin password. If you did not ask for this, ignore this email.`
        : `Hi ${t.admin.name}, ${purpose === 'invite' ? `the online admission portal for ${t.name} is ready` : 'here are your new admin login details'}. Sign in with the one-time password below — you will be asked to set your own password straight away.`,
      rows: purpose === 'reset' ? [['Admin username', t.admin.user]] : [['College', t.name], ['Admin username', t.admin.user], ['One-time password', temp], ['Admin login page', `${base}/admin/login`], ['Student enquiry link', `${base}/`], ['QR poster (print & display)', `${base}/qr-poster.pdf`]],
      button: purpose === 'reset' ? { label: 'Choose a new password', url: `${base}/set-password/${token}` } : { label: 'Sign in now', url: `${base}/admin/login` },
      note: purpose === 'reset' ? `This link works once and expires in ${H.reset} hours.`
        : `The one-time password works only until ${fmtUntil(exp)} and only for your first sign-in. A login code is also emailed to you each time you sign in.${purpose === 'invite' ? '\n\nYour first 5 minutes after signing in:\n1. College profile: add your logo, address and contacts\n2. Check programmes & fees\n3. Form & emails: upload your own registration form (PDF / Word) if you have one\n4. Team: add counsellors & callers — each gets their login by email\n5. Share the student link / QR poster' : ''}` });
    audit(req, `college_admin_login_email_${purpose}`, `${t.name} → ${sec.maskEmail(t.admin.email)} · ${r.ok ? 'sent' : 'FAILED: ' + r.error}`, 'medium');
    return { ...r, temp };
  }
  // at sign-in: an account still on its one-time password must set its own before it gets in
  async function firstLogin(req, uid) {
    let exp;
    if (uid === COLLEGE_ADMIN) { if (!isCollege()) return null; const m = await db.getSetting('admin_must_change', null); if (!m) return null; exp = m.exp; }
    else { const u = await db.get('SELECT must_change, temp_exp FROM users WHERE id = $1', [uid]); if (!u || !Number(u.must_change)) return null; exp = u.temp_exp; }
    if (exp && new Date(exp) < new Date()) return { expired: true, error: 'Your one-time password has expired. Ask your admin to resend your login details.' };
    const token = await issue(uid, 'first');
    audit(req, 'first_login_password_change_required', uid === COLLEGE_ADMIN ? 'college admin' : `user #${uid}`, 'info');
    return { redirect: `${tenant.base()}/set-password/${token}` };
  }
  C.firstLogin = firstLogin;
  C.sendUserLogin = sendUserLogin; C.sendCollegeAdminLogin = sendCollegeAdminLogin; C.validEmail = validEmail;

  // admin: resend login details to a team member
  app.post('/api/admin/users/:id/send-login', C.requireAdmin, C.requireXhr, async (req, res) => {
    const u = await db.getUser(parseInt(req.params.id, 10)); if (!u) return res.status(404).json({ error: 'Not found' });
    if (!u.active) return res.status(400).json({ error: 'This account is disabled. Enable it first.' });
    if (!validEmail(u.email)) return res.status(400).json({ error: 'This account has no email address. Add one first.' });
    const r = await sendUserLogin(req, u, 'resend');
    res.status(r.ok ? 200 : 400).json(r.ok ? { ok: true, to: sec.maskEmail(u.email) } : { error: r.error, password: r.temp });
  });

  // ---------- forgot password (login page) ----------
  const forgotLimiter = C.rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again in 15 minutes.' } });
  const tokenLimiter = C.rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please try again in 15 minutes.' } });
  app.post('/api/auth/forgot', forgotLimiter, C.requireXhr, async (req, res) => {
    const who = C.clean(req.body.who, 120).toLowerCase();
    const generic = { ok: true, message: 'If this matches an account with an email address, a password-reset link has been sent to it. Check your inbox (and spam folder).' };
    if (who.length < 3) return res.json(generic);
    const t = tenant.cur();
    if (isCollege() && (who === String(t.admin.user).toLowerCase() || who === String(t.admin.email).toLowerCase())) { await sendCollegeAdminLogin(req, 'reset'); return res.json(generic); }
    let u = await db.getUserAuth(who); u = u && await db.getUser(u.id);
    if (!u && validEmail(who)) u = (await db.listUsers()).find((x) => x.email && x.email.toLowerCase() === who);
    if (u && u.active && u.email) await sendUserLogin(req, u, 'reset');
    else audit(req, 'password_reset_requested_unknown', `"${who.slice(0, 40)}"`, 'info');
    res.json(generic);
  });

  // ---------- set password (link from the email) ----------
  app.get('/set-password/:token', (_req, res) => C.sendView(res, 'set-password.html'));
  app.get('/api/auth/token/:token', tokenLimiter, async (req, res) => {
    const t = await byToken(req.params.token); if (!t) return res.status(404).json({ error: 'This link has expired or was already used. Ask your admin to resend your login details, or use “Forgot password?” on the login page.' });
    let name, username;
    if (t.uid === COLLEGE_ADMIN) { if (!isCollege()) return res.status(404).json({ error: 'Invalid link.' }); name = tenant.cur().admin.name; username = tenant.cur().admin.user; }
    else { const u = await db.getUser(t.uid); if (!u || !u.active) return res.status(404).json({ error: 'This account is not active.' }); name = u.name; username = u.username; }
    res.json({ ok: true, name, username, purpose: t.purpose, college: tenant.cur().name });
  });
  app.post('/api/auth/set-password', tokenLimiter, C.requireXhr, async (req, res) => {
    const t = await byToken(req.body.token); if (!t) return res.status(400).json({ error: 'This link has expired or was already used.' });
    const p = String(req.body.password || '');
    if (!strong(p)) return res.status(400).json({ error: 'Use at least 8 characters with letters and numbers.' });
    if (p !== String(req.body.confirm || '')) return res.status(400).json({ error: 'The two passwords do not match.' });
    const curHash = t.uid === COLLEGE_ADMIN ? tenant.cur().admin && tenant.cur().admin.hash : (await db.get('SELECT pass_hash FROM users WHERE id = $1', [t.uid]) || {}).pass_hash;
    if (curHash && await bcrypt.compare(p, curHash)) return res.status(400).json({ error: 'Choose a new password — not the one-time password from the email.' });
    const hash = await bcrypt.hash(p, 12);
    if (t.uid === COLLEGE_ADMIN) {
      if (!isCollege()) return res.status(400).json({ error: 'Invalid link.' });
      await C.setCollegeAdminHash(tenant.cur().slug, hash); await db.setSetting('admin_must_change', null);
    } else {
      const u = await db.getUser(t.uid); if (!u || !u.active) return res.status(400).json({ error: 'This account is not active.' });
      if ([u.username, u.name].some((x) => x && p.toLowerCase().includes(String(x).toLowerCase().split(' ')[0]) && String(x).length > 3)) return res.status(400).json({ error: 'Please do not use your name or username in the password.' });
      await db.updateUser(u.id, { pass_hash: hash, must_change: false });
    }
    await db.run('UPDATE account_tokens SET used_at = $1 WHERE id = $2', [now(), t.id]);
    audit(req, 'password_set_from_email_link', t.uid === COLLEGE_ADMIN ? 'college admin' : `user #${t.uid}`, 'medium');
    res.json({ ok: true, login: `${tenant.base()}/admin/login` });
  });
};
