// 🧩 "Form & emails" set-up for every college:
//  • Registration form — upload the college's own PDF / Word form → the fields are read automatically → edit → students fill it online
//  • Automatic emails — switch each student email on / off, send a test, see what was sent
//  • Send from the college's own Gmail (optional)
//  • Getting-started checklist
const tenant = require('./tenant');
const FORM = require('./appform');

module.exports = function formbuilder(app, C) {
  const { db, mail } = C;
  const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001F<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
  const LOCKED = new Set(['level', 'programme', 'branch', 'declare', 'applicant_name', 'parent_name', 'place']);
  const STD = new Set(FORM.STANDARD.SECTIONS.flatMap((s) => s.fields.map((f) => f.k)).filter(Boolean));

  // ---------- read text out of the uploaded form ----------
  const decode = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
  async function textOf(buf, name, mime) {
    const ext = String(name || '').toLowerCase().split('.').pop();
    if (ext === 'pdf' || mime === 'application/pdf' || buf.subarray(0, 4).toString() === '%PDF') {
      const work = require('pdf-parse/lib/pdf-parse.js')(buf, { max: 30 }); // first 30 pages are plenty for a form
      return (await Promise.race([work, new Promise((_, no) => setTimeout(() => no(new Error('This PDF took too long to read. Please upload the Word version.')), 20000))])).text;
    }
    if (ext === 'docx' || buf.subarray(0, 2).toString() === 'PK') {
      const zip = await require('jszip').loadAsync(buf);
      const f = zip.file('word/document.xml'); if (!f) throw new Error('This Word file has no text.');
      if ((f._data && f._data.uncompressedSize) > 20 * 1024 * 1024 || Object.keys(zip.files).length > 2000) throw new Error('This Word file is too large or damaged.'); // zip-bomb guard
      const xml = await f.async('string');
      return decode(xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n').replace(/<\/w:tc>/g, ' | ').replace(/<\/w:p>/g, '\n').replace(/<w:sym [^>]*w:char="F0A8"[^>]*\/>/g, '☐').replace(/<[^>]+>/g, ''));
    }
    if (ext === 'doc') throw new Error('Old .doc files cannot be read. Open it in Word and “Save as” .docx or PDF, then upload again.');
    return buf.toString('utf8');
  }

  // ---------- turn the text into sections & fields ----------
  const MAP = [
    [/^(first|given) name/, 'first_name'], [/^(last|sur) ?name|^surname|^family name/, 'last_name'], [/^middle name/, 'x_middle_name'],
    [/^(full )?name( in full)?( of the)?( student| candidate| applicant)?( in (capital|block) letters)?$|^name of (the )?(student|candidate|applicant)|^student'?s? (full )?name|^candidate'?s? (full )?name|^applicant'?s? (full )?name/, 'full_name'],
    [/date of birth|^d\.?o\.?b|birth ?date/, 'dob'], [/^(student'?s? |candidate'?s? )?e-?mail/, 'email'], [/^gender|^sex$/, 'gender'], [/blood group/, 'blood'], [/marital/, 'marital'],
    [/father'?s? (mobile|contact|phone|cell)|^mobile.*father/, 'father_mobile'], [/mother'?s? (mobile|contact|phone|cell)/, 'mother_mobile'], [/father'?s? e-?mail/, 'father_email'], [/mother'?s? e-?mail/, 'mother_email'],
    [/father'?s? occupation|occupation of (the )?father/, 'father_occ'], [/mother'?s? occupation|occupation of (the )?mother/, 'mother_occ'],
    [/father'?s? (full )?name|name of (the )?father/, 'father_name'], [/mother'?s? (full )?name|name of (the )?mother/, 'mother_name'], [/guardian'?s? name|name of (the )?guardian/, 'guardian_name'],
    [/(annual|family|parent'?s?) income/, 'income'], [/aadha?a?r/, 'aadhaar'], [/^category|caste category|reservation category/, 'category'], [/^religion/, 'religion'], [/nationality/, 'nationality'],
    [/passport (no|number)/, 'passport_no'], [/(alternate|alternative|other) (mobile|phone|contact)/, 'alt_mobile'], [/^(student'?s? |candidate'?s? )?(mobile|whatsapp|phone|contact)( no\.?| number)?$/, 'x_mobile'],
    [/^(pin|pin ?code|postal code|zip)/, 'c_pin'], [/^(city|town|village)/, 'c_city'], [/^district/, 'c_district'], [/^state$/, 'c_state'],
    [/(correspondence|present|current|residential|postal|local)? ?address/, 'x_address'], [/permanent address/, 'x_perm_address'],
    [/(ssc|10th|x|class 10|s\.s\.c).*(percent|marks|%|cgpa)/, 'ssc_marks'], [/(hsc|12th|xii|class 12|h\.s\.c).*(percent|marks|%|cgpa)/, 'hsc_marks'],
    [/(ssc|10th|class 10|x\b).*board/, 'ssc_board'], [/(hsc|12th|class 12|xii).*board/, 'hsc_board'], [/(ssc|10th|class 10).*(school|institute)/, 'ssc_school'], [/(hsc|12th|class 12).*(college|school|institute)/, 'hsc_school'], [/hostel/, 'hostel'],
  ];
  const SKIP = /signature|photo(graph)?\b|office use|for office|official use|receipt no|form no|serial no|^s\.? ?no|^sr\.? ?no|^date$|^place$|verified by|checked by|principal|director|registrar|seal|stamp|^declaration|^undertaking|^instructions?|^note\b|^page \d/i;
  const DOC_HINT = /attach|upload|enclose|copy of|xerox|photocopy|certificate|mark ?sheet|marksheet|transcript|leaving|migration|caste|income cert|domicile|gap cert|aadhaar card|scorecard|score card/i;
  const HEAD_WORDS = /details|information|particulars|qualification|address|declaration|documents?|education|academic|personal|parent|guardian|family|contact|payment|fee|course|programme|program|other|hostel|transport|admission|identity|bank|entrance|marks/i;
  const typeFor = (l) => (/e-?mail/.test(l) ? 'email' : /mobile|phone|contact no|whatsapp|cell/.test(l) ? 'tel' : /\bdate\b|\bd\.?o\.?b/.test(l) ? 'date' : /pin ?code|postal code|^pin\b/.test(l) ? 'pin'
    : /aadha?a?r/.test(l) ? 'aadhaar' : /percent|%|marks|cgpa|sgpa|grade point|score|percentile/.test(l) ? 'number' : /address|remarks?|reason|describe|details of|achievement|extra.?curricular|hobbies/.test(l) ? 'long' : 'text');
  const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 32);
  const isHeading = (l) => {
    if (l.length < 3 || l.length > 70 || /_{3,}|\.{4,}|☐|□|\[ \]/.test(l)) return false;
    const core = l.replace(/^(section|part)?\s*([0-9]+|[ivx]+|[a-h])[.):-]\s*/i, '').replace(/:$/, '');
    if (core.split(/\s+/).length > 7 || /:\s*\S/.test(core)) return false;
    const letters = core.replace(/[^A-Za-z]/g, ''); const caps = letters && letters.replace(/[^A-Z]/g, '').length / letters.length;
    return (caps > 0.75 && letters.length >= 4) || (/^(section|part)\b/i.test(l)) || (HEAD_WORDS.test(core) && core.split(/\s+/).length <= 5 && !/\?$/.test(core));
  };
  const tidy = (l) => l.replace(/^\(?([0-9]{1,2}|[ivx]{1,4}|[a-z])[.)]\s+/i, '').replace(/[*:]+\s*$/, '').replace(/\s+/g, ' ').trim();
  function fieldsFromLine(line) {
    const out = [];
    const parts = line.split(/\s*\|\s*|\t+|\s{3,}/).map((p) => p.trim()).filter(Boolean);
    for (let p of parts) {
      const req = /\*/.test(p); p = p.replace(/\*/g, '');
      // options written as boxes or slashes: "Gender: ☐ Male ☐ Female" / "Gender : Male / Female / Other"
      let m = p.match(/^(.{2,70}?)\s*[:\-–]\s*((?:[☐□○◯▢]|\[ ?\]|\( ?\))\s*[^☐□○◯▢\[(]+(?:\s*(?:[☐□○◯▢]|\[ ?\]|\( ?\))\s*[^☐□○◯▢\[(]+)+)$/);
      if (m) { out.push({ label: tidy(m[1]), options: m[2].split(/[☐□○◯▢]|\[ ?\]|\( ?\)/).map((x) => x.replace(/[_.]{2,}/g, '').trim()).filter(Boolean), req }); continue; }
      m = p.match(/^(.{2,70}?)\s*[:\-–]\s*([A-Za-z][\w +.-]{0,20}(?:\s*\/\s*[A-Za-z][\w +.-]{0,20}){1,6})\s*$/);
      if (m && !/_{2,}/.test(m[2])) { out.push({ label: tidy(m[1]), options: m[2].split('/').map((x) => x.trim()), req }); continue; }
      m = p.match(/^(.{2,80}?)\s*(?::|_{3,}|\.{4,}|:-)\s*[_.\s]*$/) || p.match(/^(.{2,80}?)\s*:\s*[_.]*\s*$/);
      if (m) { out.push({ label: tidy(m[1]), req }); continue; }
      if (/\?\s*(yes\s*\/\s*no)?\s*[_.]*$/i.test(p) && p.length < 120) { out.push({ label: tidy(p.replace(/(yes\s*\/\s*no)?\s*[_.]*$/i, '')), options: ['Yes', 'No'], req }); continue; }
      m = p.match(/^(.{2,60}?)\s*[:]\s*(.{0,40})$/); // "Label: something" (one filled example) — treat as a field
      if (m && parts.length > 1) out.push({ label: tidy(m[1]), req });
    }
    return out.filter((f) => f.label && f.label.length >= 2 && f.label.length <= 90 && /[a-z]/i.test(f.label) && !SKIP.test(f.label));
  }
  function parse(text) {
    const lines = String(text).replace(/\r/g, '').split('\n').map((l) => l.replace(/ /g, ' ').trim()).filter(Boolean);
    const sections = []; let cur = null, inDocs = false, skipping = false; const docs = []; const used = new Set();
    const newSec = (title) => { cur = { title: title.slice(0, 60), fields: [] }; sections.push(cur); };
    for (const raw of lines) {
      const l = raw.replace(/^\|\s*/, '').replace(/\s+\|\s*$/, '').trim(); if (!l) continue;
      if (/office use|for office/i.test(l)) { skipping = true; continue; }
      if (isHeading(l)) {
        let t0 = tidy(l.replace(/^(section|part)\s*/i, '')); if (t0 === t0.toUpperCase()) t0 = t0.toLowerCase();
        const t = t0.replace(/\b\w/g, (c) => c.toUpperCase()).replace(/\b(Of|And|The|For|In|To)\b/g, (w) => w.toLowerCase());
        skipping = false; inDocs = /document|attach|enclos|checklist/i.test(l);
        if (!/declaration|undertaking|instruction/i.test(l) && !inDocs) newSec(t);
        continue;
      }
      if (skipping) continue;
      if ((inDocs || DOC_HINT.test(l)) && !/:\s*_{2,}/.test(l) && l.length < 120 && /certificate|mark ?sheet|marksheet|card|scorecard|score card|transcript|leaving|migration|photo|proof|copy/i.test(l)) {
        const label = tidy(l.replace(/^[☐□○◯▢✓✔-]\s*/, '').replace(/^(attested |self[- ]attested )?(copy|copies|xerox|photocopy) of /i, '')).slice(0, 70);
        if (label && !/signature|photograph|passport size/i.test(label) && !docs.some((d) => d.label.toLowerCase() === label.toLowerCase())) docs.push({ label: label[0].toUpperCase() + label.slice(1), req: false });
        continue;
      }
      if (l.length > 160) continue; // a paragraph of instructions, not a field
      for (const f of fieldsFromLine(l)) {
        const low = f.label.toLowerCase();
        const hit = MAP.find(([re]) => re.test(low));
        let k = hit ? hit[1] : 'x_' + slug(f.label);
        const std = STD.has(k) && !LOCKED.has(k);
        if (LOCKED.has(k)) continue;
        if (used.has(k)) { if (std) continue; let n = 2; while (used.has(`${k}_${n}`)) n++; k = `${k}_${n}`; }
        used.add(k);
        if (!cur) newSec('Student details');
        const type = std ? undefined : f.options && f.options.length >= 2 ? 'select' : typeFor(low);
        cur.fields.push({ k, label: f.label[0].toUpperCase() + f.label.slice(1), type: type || 'std', options: f.options, req: f.req || ['full_name', 'first_name', 'last_name', 'dob', 'email', 'gender', 'x_mobile'].includes(k), std });
      }
    }
    const secs = sections.filter((s) => s.fields.length).slice(0, 15).map((s) => ({ ...s, fields: s.fields.slice(0, 60) }));
    return { sections: secs, docs: docs.slice(0, 20), stats: { sections: secs.length, fields: secs.reduce((a, s) => a + s.fields.length, 0), matched: secs.reduce((a, s) => a + s.fields.filter((f) => f.std).length, 0), docs: docs.length } };
  }
  C.parseForm = parse;

  // ---------- clean what the admin saves ----------
  function sanitize(b) {
    const used = new Set(); let total = 0;
    const sections = (Array.isArray(b.sections) ? b.sections : []).slice(0, 15).map((s) => ({
      title: clean(s.title, 60) || 'Details', icon: clean(s.icon, 4) || '📝',
      fields: (Array.isArray(s.fields) ? s.fields : []).slice(0, 60).map((f) => {
        const label = clean(f.label, 120); if (!label) return null;
        let k = String(f.k || '').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40);
        if (!/^[a-z][a-z0-9_]{1,40}$/.test(k) || LOCKED.has(k)) k = 'x_' + slug(label);
        if (!/^[a-z]/.test(k)) k = 'x_' + k;
        let n = 2; const base = k; while (used.has(k)) k = `${base}_${n++}`; used.add(k);
        if (++total > 200) return null;
        const isStd = STD.has(k) && f.type === 'std';
        const type = isStd ? 'std' : FORM.TYPES.includes(f.type) ? f.type : 'text';
        const options = ['select', 'radio'].includes(type) ? (Array.isArray(f.options) ? f.options : String(f.options || '').split(',')).map((o) => clean(o, 60)).filter(Boolean).slice(0, 40) : undefined;
        if (['select', 'radio'].includes(type) && (!options || options.length < 2)) return { k, label, type: 'text', req: !!f.req, custom: true };
        return { k, label, type, options, req: !!f.req, custom: !isStd };
      }).filter(Boolean),
    })).filter((s) => s.fields.length);
    const docs = [{ k: 'photo', label: 'Passport-size photo', req: true }, { k: 'signature', label: 'Signature', req: true },
      ...(Array.isArray(b.docs) ? b.docs : []).slice(0, 20).map((d, i) => ({ k: 'd' + (i + 1), label: clean(d.label, 80), req: !!d.req })).filter((d) => d.label && !/^(passport-size photo|signature)$/i.test(d.label))];
    return { sections, docs };
  }

  // ---------- API ----------
  app.post('/api/admin/form/parse', C.requireAdmin, C.requireXhr, C.express.raw({ type: () => true, limit: '6mb' }), async (req, res) => {
    const name = clean(req.query.name, 120);
    if (!Buffer.isBuffer(req.body) || req.body.length < 50) return res.status(400).json({ error: 'Choose your registration form file (PDF or Word .docx).' });
    let text; try { text = await textOf(req.body, name, String(req.get('content-type') || '')); } catch (e) { return res.status(400).json({ error: e.message.slice(0, 160) }); }
    if (!text || text.replace(/\s/g, '').length < 30) return res.status(400).json({ error: 'No text could be read from this file. If it is a scanned image, please upload the Word (.docx) version or a text PDF.' });
    const out = parse(text);
    if (!out.stats.fields) return res.status(400).json({ error: 'No form fields were found. Make sure the file has labels like “Name : ______”. You can also build the form by hand.' });
    C.audit(req, 'registration_form_read', `${name} · ${out.stats.fields} fields in ${out.stats.sections} sections`, 'info');
    res.json({ ok: true, source: name, ...out });
  });
  app.get('/api/admin/form', C.requireAdmin, async (_req, res) => {
    const cf = await db.getSetting('custom_form', null);
    res.json({ custom: cf, standard: FORM.STANDARD.SECTIONS.map((s) => ({ title: s.title, icon: s.icon, n: s.fields.filter((f) => f.k).length })), types: FORM.TYPES, stdKeys: [...STD].filter((k) => !LOCKED.has(k)) });
  });
  app.put('/api/admin/form', C.requireAdmin, C.requireXhr, C.express.json({ limit: '300kb' }), async (req, res) => {
    const { sections, docs } = sanitize(req.body || {});
    if (!sections.length) return res.status(400).json({ error: 'Add at least one section with fields.' });
    const cf = { active: req.body.active !== false, source: clean(req.body.source, 120) || 'Built by hand', sections, docs, saved_at: new Date().toISOString(), saved_by: C.whoName(req) };
    try { FORM.assemble(cf); } catch (e) { return res.status(400).json({ error: 'This form could not be built: ' + e.message.slice(0, 100) }); }
    await db.setSetting('custom_form', cf); FORM.clearCache();
    C.audit(req, 'registration_form_saved', `${cf.source} · ${sections.reduce((a, s) => a + s.fields.length, 0)} fields · ${cf.active ? 'IN USE' : 'saved, not in use'}`, 'medium');
    res.json({ ok: true, form: cf });
  });
  app.post('/api/admin/form/use', C.requireAdmin, C.requireXhr, async (req, res) => {
    const cf = await db.getSetting('custom_form', null);
    const own = req.body.mode === 'custom';
    if (own && !cf) return res.status(400).json({ error: 'Upload or build your own form first.' });
    if (cf) { cf.active = own; await db.setSetting('custom_form', cf); }
    FORM.clearCache(); C.audit(req, 'registration_form_switched', own ? 'college form' : 'standard form', 'medium');
    res.json({ ok: true });
  });
  // what the student would see
  app.get('/api/admin/form/preview', C.requireAdmin, async (_req, res) => { const F = await FORM.current(); res.json({ custom: !!F.custom, sections: F.SECTIONS, docs: F.DOCS }); });

  // ---------- automatic emails ----------
  app.put('/api/admin/email-auto', C.requireAdmin, C.requireXhr, async (req, res) => {
    const v = Object.fromEntries(['enquiry', 'application', 'admitted', 'refund'].map((k) => [k, req.body[k] !== false]));
    await db.setSetting('email_auto', v); C.audit(req, 'student_emails_changed', JSON.stringify(v), 'info'); res.json({ ok: true, auto: v });
  });
  const adminEmail = () => (tenant.cur().isDefault ? C.ALERT_EMAIL_TO() : tenant.cur().admin.email);
  app.post('/api/admin/email-test', C.requireAdmin, C.requireXhr, async (req, res) => {
    const r = await mail.send({ to: adminEmail(), kind: 'test', subject: `Test email from ${tenant.cur().name} admission portal`, title: 'Your emails are working ✅',
      intro: 'This is how students and your team will see emails from the admission portal: your college name as the sender, and replies come to your admission email.',
      rows: [['Sent from', (await mail.route()).own ? 'Your own Gmail' : 'Admission portal mailer'], ['Replies go to', tenant.cur().email || adminEmail() || '—']] });
    res.status(r.ok ? 200 : 400).json(r.ok ? { ok: true, to: C.sec.maskEmail(adminEmail()) } : { error: r.error });
  });

  // ---------- the college's own Gmail sender (optional) ----------
  app.get('/api/admin/mail-sender/script', C.requireAdmin, (req, res) => {
    const to = adminEmail() || 'your-admission-email@gmail.com', crm = C.trustedOrigin(req);
    const code = require('fs').readFileSync(require('path').join(__dirname, 'google-apps-script', 'alert-mailer.gs'), 'utf8')
      .replace(/const ALERT_TO = '[^']*';/, `const ALERT_TO = '${to.replace(/'/g, '')}';`).replace(/const CRM = '[^']*';/, `const CRM = '${crm}';`)
      .replace(/yashinfotech-mailer v2/g, `${(tenant.cur().short || 'college').toLowerCase().replace(/[^a-z0-9]/g, '')}-mailer v2`);
    res.set('Content-Type', 'text/plain; charset=utf-8').set('Content-Disposition', 'attachment; filename="college-mailer.gs"').send(code);
  });
  app.put('/api/admin/mail-sender', C.requireAdmin, C.requireXhr, async (req, res) => {
    const url = String(req.body.url || '').trim();
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(url)) return res.status(400).json({ error: 'Paste the Web app URL from Apps Script (it starts with https://script.google.com/macros/s/ and ends with /exec).' });
    const ok = await mail.relayOk(url);
    if (!ok) return res.status(400).json({ error: 'That link did not answer like the mailer script. Check: Deploy → Web app, “Who has access: Anyone”, and that you pasted the /exec link.' });
    await db.setSetting('mail_sender', { url, ok: true, at: new Date().toISOString() });
    C.audit(req, 'own_mail_sender_connected', url.slice(0, 60) + '…', 'high');
    res.json({ ok: true });
  });
  app.delete('/api/admin/mail-sender', C.requireAdmin, C.requireXhr, async (req, res) => { await db.setSetting('mail_sender', null); C.audit(req, 'own_mail_sender_removed', '', 'medium'); res.json({ ok: true }); });

  // ---------- one call for the whole "Form & emails" tab (+ getting-started checklist) ----------
  app.get('/api/admin/setup', C.requireAdmin, async (_req, res) => {
    const t = tenant.cur();
    const cf = await db.getSetting('custom_form', null), auto = { enquiry: true, application: true, admitted: true, refund: true, ...((await db.getSetting('email_auto', null)) || {}) };
    const sender = (await db.getSetting('mail_sender', null)) || null;
    const log = await db.all('SELECT kind, to_hint, subject, status, error, at FROM email_log ORDER BY id DESC LIMIT 25');
    const n = async (q) => Number((await db.get(q)).n);
    const team = await db.listUsers();
    const lastTest = log.find((l) => l.kind === 'test');
    const progs = (t.catalogue ? t.catalogue.FEE_TABLE : require('./courses').FEE_TABLE).length;
    const checklist = [
      ...(t.isDefault ? [] : [{ k: 'logo', done: !!t.hasLogo, label: 'Add your college logo', where: 'profile' }, { k: 'contact', done: !!(t.email && (t.contacts || []).length), label: 'Add admission email & contact persons', where: 'profile' }]),
      { k: 'programmes', done: progs > 0, label: `Programmes & fees (${progs})`, where: t.isDefault ? '' : 'profile' },
      { k: 'form', done: !!cf, label: cf ? `Registration form: ${cf.active ? 'your own form' : 'standard form'}` : 'Choose your registration form (standard, or upload your own)', where: 'form' },
      { k: 'team', done: team.some((u) => u.active && u.email), label: `Add counsellors / callers with email (${team.filter((u) => u.active).length})`, where: 'team' },
      { k: 'email', done: !!(lastTest && lastTest.status === 'sent'), label: 'Send yourself a test email', where: 'emails' },
      { k: 'enquiry', done: (await n('SELECT COUNT(*) AS n FROM enquiries')) > 0, label: 'Receive your first student enquiry (share the link / QR)', where: 'share' },
    ];
    res.json({ college: { name: t.name, isDefault: !!t.isDefault, email: t.email || '', adminEmail: C.sec.maskEmail(adminEmail() || '') },
      form: { custom: cf ? { active: !!cf.active, source: cf.source, saved_at: cf.saved_at, saved_by: cf.saved_by, sections: cf.sections.length, fields: cf.sections.reduce((a, s) => a + s.fields.length, 0) } : null,
        standard: FORM.STANDARD.SECTIONS.map((s) => s.title) },
      emails: { ready: await mail.ready(), auto, log, sender: sender ? { connected: !!sender.ok, at: sender.at } : null }, checklist });
  });
};
