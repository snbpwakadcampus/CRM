// ↩️ Admission cancellation & refund workflow
// Requested (counsellor / caller / admin) → Counselling call with student + parent (may save the admission)
// → Dean-signed written application uploaded → approval up the chain (caller → counsellor → admin)
// → admin decision → refund as per college policy (student gives bank details on a secure link) → Accounts pays → Closed.
// Every step is logged on the case, on the student's timeline and in the security log.
const crypto = require('crypto');
const tenant = require('./tenant');

module.exports = function cancel(app, C) {
  const { db, sec, audit } = C;
  const now = () => new Date().toISOString();
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const rs = (n) => 'Rs. ' + Number(n || 0).toLocaleString('en-IN');
  const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
  const parseId = (v) => parseInt(v, 10) || 0;
  const clean = C.clean;
  const day = 864e5;
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
  const fmtD = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const J = (s, d) => { try { return JSON.parse(s) ?? d; } catch { return d; } };

  const STAGES = ['Requested', 'Counselling', 'Dean letter', 'Approval', 'Refund', 'Closed'];
  const REASONS = ['Got admission elsewhere', 'Financial reasons', 'Change of course / career plan', 'Relocation / distance', 'Family / personal reasons', 'Health reasons',
    'Not satisfied with college / facilities', 'Result / eligibility issue', 'Other'];
  const MIME = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' };
  const DEFAULT_POLICY = { slabs: [{ days: 7, pct: 100 }, { days: 15, pct: 90 }, { days: 30, pct: 80 }, { days: 60, pct: 50 }], afterPct: 0, deduction: 1000, slaDays: 2,
    note: 'Refund as per the college refund policy. Days are counted from the date the admission was confirmed (fee verified) to the date the cancellation was requested.' };
  async function policy() { const p = await db.getSetting('cancel_policy', null); return { ...DEFAULT_POLICY, ...(p || {}) }; }

  // ---------- who may do what ----------
  function anyUser(req, res, next) {
    const t = C.readToken(req);
    if (t && (t.role || 'admin') === 'admin') return C.requireAdmin(req, res, next);
    return C.requireSub(req, res, next);
  }
  const isAdmin = (u) => u.role === 'admin';
  const meName = (u) => (isAdmin(u) ? C.ADMIN_NAME() : u.name);
  const meRole = (u) => (isAdmin(u) ? 'Admin' : u.kind === 'caller' ? 'Caller' : 'Counsellor');
  async function canSeeCase(u, c, row) {
    if (isAdmin(u)) return true;
    if (c.requested_by_id === u.id || c.pending_with === u.id) return true;
    if (J(c.approvals, []).some((a) => a.uid === u.id)) return true;
    return !!row && C.teamRow(row, u);
  }
  const canWork = async (u, c, row) => isAdmin(u) || c.requested_by_id === u.id || (!!row && C.teamRow(row, u));

  // next person above `uid` in the hierarchy (caller → their counsellor → … → admin = 0)
  async function above(uid) {
    if (!uid) return { id: 0, name: C.ADMIN_NAME(), role: 'Admin' };
    const u = await db.getUser(uid);
    if (u && u.parent_id) { const p = await db.getUser(u.parent_id); if (p && p.active) return { id: p.id, name: p.name, role: p.kind === 'caller' ? 'Caller' : 'Counsellor' }; }
    return { id: 0, name: C.ADMIN_NAME(), role: 'Admin' };
  }

  // ---------- helpers ----------
  async function addLog(c, u, act, text) {
    const log = J(c.log, []); log.push({ at: now(), by: u ? meName(u) : 'Student', role: u ? meRole(u) : 'Student', act, text: String(text || '').slice(0, 600) });
    c.log = JSON.stringify(log); return c.log;
  }
  async function admittedAt(appId) {
    const p = await db.get("SELECT MIN(verified_at) AS t FROM payments WHERE application_id = $1 AND status = 'Verified'", [appId]);
    return p && p.t ? new Date(p.t).toISOString() : null;
  }
  function refundCalc(pol, paid, admitted, requested) {
    const days = admitted ? Math.max(0, Math.floor((new Date(requested) - new Date(admitted)) / day)) : 0;
    const slab = [...pol.slabs].sort((a, b) => a.days - b.days).find((s) => days <= s.days);
    const pct = slab ? slab.pct : pol.afterPct;
    const gross = Math.round((paid * pct) / 100), deduction = pct > 0 ? Math.min(gross, pol.deduction || 0) : 0;
    return { days, pct, gross, deduction, amount: Math.max(0, gross - deduction), rule: slab ? `within ${slab.days} days → ${slab.pct}%` : `after ${Math.max(0, ...pol.slabs.map((s) => s.days))} days → ${pol.afterPct}%` };
  }
  const maskAcc = (a) => (a ? '•••• ' + String(a).slice(-4) : '');
  async function shape(c, u, full, req) {
    const row = await db.getEnquiry(c.enquiry_id);
    const a = await db.get('SELECT id, app_no, admission_type, programme, fee_amount, paid_amount, status FROM applications WHERE id = $1', [c.application_id]);
    const pol = await policy();
    const calc = refundCalc(pol, c.paid_amount || 0, c.admitted_at, c.created_at);
    const bank = J(sec.decrypt(c.bank) || 'null', null);
    const inStage = Math.floor((Date.now() - new Date(c.stage_at || c.created_at)) / day);
    const out = {
      id: c.id, case_no: c.case_no, stage: c.stage, status: c.status, stageIndex: STAGES.indexOf(c.stage), reason_cat: c.reason_cat, requested_via: c.requested_via,
      requested_by: c.requested_by, requested_kind: c.requested_kind, pending_with: c.pending_with, pending_name: c.pending_name, created_at: c.created_at, stage_at: c.stage_at,
      days_in_stage: inStage, overdue: c.status === 'Open' && inStage >= (pol.slaDays || 2), closed_at: c.closed_at, decided_by: c.decided_by, decided_at: c.decided_at,
      student: row ? { id: row.id, name: row.student_name, ref: row.ref_no, mobile: isAdmin(u) ? row.mobile : C.masked(row).mobile, counsellor: row.counsellor_name } : null,
      app: a ? { id: a.id, no: a.app_no, type: a.admission_type, programme: a.programme, fee: a.fee_amount, status: a.status } : null,
      paid: c.paid_amount || 0, admitted_at: c.admitted_at,
      refund: { amount: c.refund_amount ?? calc.amount, pct: c.refund_pct ?? calc.pct, deduction: c.refund_deduction ?? calc.deduction, calc, note: c.refund_note || '', status: c.refund_status || '',
        mode: c.refund_mode || '', ref: c.refund_ref || '', paid_at: c.refund_paid_at || '', paid_by: c.refund_paid_by || '', bank: bank ? { holder: bank.holder, bank: bank.bank, ifsc: bank.ifsc, acc: maskAcc(bank.account), at: c.bank_at } : null },
      has_letter: !!c.letter_file_id, dean_name: c.dean_name || '', approvals: J(c.approvals, []),
      mine: { canWork: await canWork(u, c, row), canDecide: c.stage === 'Approval' && (isAdmin(u) || c.pending_with === u.id), admin: isAdmin(u) },
    };
    if (full) {
      out.reason = sec.decrypt(c.reason) || ''; out.counselling = J(sec.decrypt(c.counselling) || 'null', null); out.log = J(c.log, []);
      if (c.refund_token_enc && (isAdmin(u) || out.mine.canWork)) out.refund.link = `${C.siteUrl(req)}/refund/${sec.decrypt(c.refund_token_enc)}`;
    }
    return out;
  }
  async function load(req, res) {
    const c = await db.get('SELECT * FROM cancellations WHERE id = $1', [parseId(req.params.id)]);
    const row = c && await db.getEnquiry(c.enquiry_id);
    if (!c || !(await canSeeCase(req.user, c, row))) { res.status(404).json({ error: 'Not found' }); return null; }
    return { c, row };
  }
  async function save(c, fields) { Object.assign(c, fields, { updated_at: now() }); const { id, ...rest } = c; await db.updateRow('cancellations', id, rest); }
  async function moveTo(c, stage, extra = {}) { await save(c, { stage, stage_at: now(), ...extra }); }

  // ---------- statistics (dashboard + tab header) ----------
  async function stats(u) {
    const all = await db.all('SELECT * FROM cancellations ORDER BY id DESC');
    const list = [];
    for (const c of all) { const row = await db.getEnquiry(c.enquiry_id); if (await canSeeCase(u, c, row)) list.push(c); }
    const pol = await policy();
    let active = 0, activeAmt = 0;
    for (const a of await db.all("SELECT enquiry_id, paid_amount FROM applications WHERE status IN ('Paid', 'Part paid')")) {
      if (!isAdmin(u)) { const row = await db.getEnquiry(a.enquiry_id); if (!row || !C.teamRow(row, u)) continue; }
      active++; activeAmt += Number(a.paid_amount) || 0;
    }
    const cnt = (f) => list.filter(f).length, sum = (f, k) => list.filter(f).reduce((x, c) => x + (Number(c[k]) || 0), 0);
    const cancelled = (c) => ['Cancelled', 'Refunded', 'Cancelled – no refund'].includes(c.status) || (c.status === 'Open' && c.stage === 'Refund');
    const retained = cnt((c) => c.status === 'Retained'), canc = cnt(cancelled);
    const closedTimes = list.filter((c) => c.closed_at).map((c) => (new Date(c.closed_at) - new Date(c.created_at)) / day);
    const byStage = Object.fromEntries(STAGES.slice(1, 5).map((s) => [s, cnt((c) => c.status === 'Open' && c.stage === s)]));
    const reasons = {}; list.forEach((c) => { reasons[c.reason_cat || 'Other'] = (reasons[c.reason_cat || 'Other'] || 0) + 1; });
    const byType = { Provisional: cnt((c) => cancelled(c) && /prov/i.test(c.admission_type || '')), Permanent: cnt((c) => cancelled(c) && !/prov/i.test(c.admission_type || '')) };
    const months = {}; list.forEach((c) => { const m = c.created_at.slice(0, 7); months[m] = months[m] || { req: 0, canc: 0, saved: 0 }; months[m].req++; if (cancelled(c)) months[m].canc++; if (c.status === 'Retained') months[m].saved++; });
    return {
      admitted: active, admittedAmount: activeAmt, requests: list.length, open: cnt((c) => c.status === 'Open' && c.stage !== 'Refund'), retained, cancelled: canc, rejected: cnt((c) => c.status === 'Rejected'),
      withdrawn: cnt((c) => c.status === 'Withdrawn'), overdue: list.filter((c) => c.status === 'Open' && (Date.now() - new Date(c.stage_at || c.created_at)) / day >= (pol.slaDays || 2)).length,
      refundPending: sum((c) => c.stage === 'Refund' && c.status === 'Open', 'refund_amount'), refundPendingN: cnt((c) => c.stage === 'Refund' && c.status === 'Open'),
      refunded: sum((c) => c.status === 'Refunded', 'refund_amount'), retainedAmount: sum((c) => c.status === 'Retained', 'paid_amount'),
      retentionRate: retained + canc ? Math.round((retained / (retained + canc)) * 100) : null, cancelRate: active + canc ? Math.round((canc / (active + canc)) * 1000) / 10 : 0,
      avgDays: closedTimes.length ? Math.round((closedTimes.reduce((a, b) => a + b, 0) / closedTimes.length) * 10) / 10 : null,
      byStage, reasons, byType, months: Object.entries(months).sort().slice(-6).map(([m, v]) => ({ m, ...v })), myPending: isAdmin(u) ? cnt((c) => c.status === 'Open' && c.stage === 'Approval') : cnt((c) => c.status === 'Open' && c.pending_with === u.id), list,
    };
  }

  // ---------- API ----------
  app.get('/api/cancel/cases', anyUser, async (req, res) => {
    const s = await stats(req.user); const out = [];
    for (const c of s.list) out.push(await shape(c, req.user, false, req));
    delete s.list;
    res.json({ stats: s, cases: out, stages: STAGES, reasons: REASONS, policy: await policy(), me: { admin: isAdmin(req.user), name: meName(req.user), role: meRole(req.user), id: req.user.id || 0 } });
  });
  app.get('/api/cancel/stats', C.requireAdmin, async (req, res) => { const s = await stats(req.user); delete s.list; res.json(s); });

  // admitted students this user may raise a cancellation for
  app.get('/api/cancel/eligible', anyUser, async (req, res) => {
    const q = clean(req.query.q, 60).toLowerCase();
    const apps = await db.all("SELECT * FROM applications WHERE status IN ('Paid', 'Part paid') ORDER BY id DESC LIMIT 1000");
    const open = new Set((await db.all("SELECT application_id FROM cancellations WHERE status = 'Open'")).map((x) => x.application_id));
    const out = [];
    for (const a of apps) {
      if (open.has(a.id)) continue;
      const row = await db.getEnquiry(a.enquiry_id); if (!row || !(isAdmin(req.user) || C.teamRow(row, req.user))) continue;
      const hay = `${row.student_name} ${row.ref_no} ${a.app_no} ${a.programme}`.toLowerCase(); if (q && !hay.includes(q)) continue;
      out.push({ id: a.id, app_no: a.app_no, name: row.student_name, ref: row.ref_no, programme: a.programme, type: a.admission_type, paid: a.paid_amount || 0, status: a.status });
      if (out.length >= 40) break;
    }
    res.json({ apps: out });
  });

  app.post('/api/cancel/cases', anyUser, C.requireXhr, async (req, res) => {
    const a = await db.get('SELECT * FROM applications WHERE id = $1', [parseId(req.body.application_id)]);
    if (!a || !['Paid', 'Part paid'].includes(a.status)) return res.status(400).json({ error: 'Choose an admitted student (fee verified).' });
    const row = await db.getEnquiry(a.enquiry_id); if (!row || !(isAdmin(req.user) || C.teamRow(row, req.user))) return res.status(404).json({ error: 'Not found' });
    if (await db.get("SELECT id FROM cancellations WHERE application_id = $1 AND status = 'Open'", [a.id])) return res.status(400).json({ error: 'A cancellation for this admission is already in process.' });
    const reason_cat = REASONS.includes(req.body.reason_cat) ? req.body.reason_cat : 'Other';
    const reason = clean(req.body.reason, 600); if (reason.length < 5) return res.status(400).json({ error: 'Write the reason the student gave (a few words).' });
    const via = ['Student', 'Parent', 'Student & parent'].includes(req.body.via) ? req.body.via : 'Student';
    const t = now(), u = req.user;
    const c = { application_id: a.id, enquiry_id: row.id, stage: 'Counselling', status: 'Open', reason_cat, reason: sec.encrypt(reason), requested_via: via, requested_by_id: u.id || 0,
      requested_by: meName(u), requested_kind: meRole(u), pending_with: null, pending_name: null, approvals: '[]', log: '[]', paid_amount: a.paid_amount || 0, admitted_at: await admittedAt(a.id),
      admission_type: a.admission_type, created_at: t, stage_at: t, updated_at: t };
    await addLog(c, u, 'request', `Cancellation requested by ${via.toLowerCase()} · ${reason_cat}`);
    const id = await db.insertRow('cancellations', c);
    const case_no = `${tenant.code()}-CAN-${new Date().getFullYear()}-${String(id).padStart(4, '0')}`;
    await db.updateRow('cancellations', id, { case_no });
    await db.addEvent(row.id, meName(u), 'cancel', `Admission cancellation requested (${case_no}) · ${reason_cat} — counselling call next`);
    audit(req, 'cancellation_requested', `${case_no} · ${a.app_no} · ${reason_cat}`, 'medium');
    C.notifyAdmin(`Cancellation requested · ${a.app_no} · ${reason_cat} · by ${meName(u)}`, `can:${id}`);
    res.json({ ok: true, id, case_no });
  });

  app.get('/api/cancel/cases/:id', anyUser, async (req, res) => { const x = await load(req, res); if (!x) return; res.json({ case: await shape(x.c, req.user, true, req), stages: STAGES, policy: await policy() }); });

  // step 2 — counselling call with the student and a parent
  app.post('/api/cancel/cases/:id/counselling', anyUser, C.requireXhr, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (c.stage !== 'Counselling' || c.status !== 'Open') return res.status(400).json({ error: 'Counselling is not the current step.' });
    if (!(await canWork(req.user, c, row))) return res.status(403).json({ error: 'Only the team handling this student can log the counselling.' });
    const b = req.body;
    if (!b.student || !b.parent) return res.status(400).json({ error: 'Talk to both the student and a parent before continuing (tick both).' });
    const notes = clean(b.notes, 800); if (notes.length < 10) return res.status(400).json({ error: 'Write what was discussed (at least a sentence).' });
    const outcome = b.outcome === 'retain' ? 'retain' : 'proceed';
    const rec = { at: now(), by: meName(req.user), date: clean(b.date, 10) || now().slice(0, 10), mode: clean(b.mode, 30) || 'Phone call', parent_name: clean(b.parent_name, 60), relation: clean(b.relation, 20),
      notes, outcome, offered: clean(b.offered, 200) };
    if (outcome === 'retain') {
      await addLog(c, req.user, 'retained', `Counselling done with student & ${rec.relation || 'parent'} — student will CONTINUE. ${rec.offered ? 'Offered: ' + rec.offered : ''}`);
      await moveTo(c, 'Closed', { status: 'Retained', counselling: sec.encrypt(JSON.stringify(rec)), closed_at: now() });
      await db.addEvent(row.id, meName(req.user), 'cancel', `${c.case_no}: counselling done — admission retained 🎉`);
      audit(req, 'cancellation_retained', c.case_no, 'info');
    } else {
      await addLog(c, req.user, 'counselling', `Counselling done with student & ${rec.relation || 'parent'} (${rec.mode}) — they still want to cancel`);
      await moveTo(c, 'Dean letter', { counselling: sec.encrypt(JSON.stringify(rec)) });
      await db.addEvent(row.id, meName(req.user), 'cancel', `${c.case_no}: counselling done — proceeding; Dean-signed application needed`);
    }
    res.json({ ok: true });
  });

  // step 3 — written application signed by the respective Dean
  app.post('/api/cancel/cases/:id/letter', anyUser, C.requireXhr, C.express.raw({ type: () => true, limit: '3mb' }), async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (c.stage !== 'Dean letter' || c.status !== 'Open') return res.status(400).json({ error: 'The letter is uploaded after counselling.' });
    if (!(await canWork(req.user, c, row))) return res.status(403).json({ error: 'Not allowed.' });
    const mime = String(req.get('content-type') || '').split(';')[0], buf = req.body;
    if (!MIME[mime] || !Buffer.isBuffer(buf) || buf.length < 200) return res.status(400).json({ error: 'Upload the signed application as a PDF, JPG or PNG.' });
    const sig = buf.subarray(0, 4).toString('hex');
    if ((mime === 'application/pdf' && !buf.subarray(0, 4).equals(Buffer.from('%PDF'))) || (mime === 'image/png' && sig !== '89504e47') || (mime === 'image/jpeg' && !sig.startsWith('ffd8'))) return res.status(400).json({ error: 'That file is not a real PDF / JPG / PNG.' });
    const dean = clean(req.query.dean, 80); if (dean.length < 3) return res.status(400).json({ error: "Enter the Dean's name who signed the application." });
    if (c.letter_file_id) await db.run('DELETE FROM app_files WHERE id = $1', [c.letter_file_id]);
    const fid = await db.insertRow('app_files', { application_id: c.application_id, kind: 'cancel_letter', name: `Cancellation_${c.case_no}.${MIME[mime]}`, mime, size: buf.length, data: sec.encrypt(buf.toString('base64')), at: now() });
    await addLog(c, req.user, 'letter', `Written cancellation application uploaded — signed by ${dean}`);
    await save(c, { letter_file_id: fid, dean_name: dean });
    audit(req, 'cancellation_letter_uploaded', `${c.case_no} · Dean ${dean}`, 'info');
    res.json({ ok: true });
  });
  app.get('/api/cancel/cases/:id/letter', anyUser, async (req, res) => {
    const x = await load(req, res); if (!x) return;
    const f = x.c.letter_file_id && await db.get('SELECT * FROM app_files WHERE id = $1', [x.c.letter_file_id]); if (!f) return res.status(404).end();
    audit(req, 'cancellation_letter_viewed', x.c.case_no, 'info');
    res.set('Content-Type', f.mime).set('Cache-Control', 'no-store, private').set('Content-Disposition', `inline; filename="${f.name}"`).send(Buffer.from(sec.decrypt(f.data), 'base64'));
  });

  // step 4 — send for approval (to the next person up: caller → counsellor → admin)
  app.post('/api/cancel/cases/:id/forward', anyUser, C.requireXhr, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (c.stage !== 'Dean letter' || c.status !== 'Open') return res.status(400).json({ error: 'Not at this step.' });
    if (!(await canWork(req.user, c, row))) return res.status(403).json({ error: 'Not allowed.' });
    if (!c.letter_file_id) return res.status(400).json({ error: 'Upload the Dean-signed application first.' });
    const nxt = isAdmin(req.user) ? { id: 0, name: C.ADMIN_NAME(), role: 'Admin' } : await above(req.user.id);
    const appr = J(c.approvals, []); appr.push({ uid: req.user.id || 0, by: meName(req.user), role: meRole(req.user), act: 'Submitted', remark: clean(req.body.remark, 300), at: now() });
    await addLog(c, req.user, 'forward', `Sent for approval → ${nxt.name} (${nxt.role})`);
    await moveTo(c, 'Approval', { pending_with: nxt.id, pending_name: nxt.name, approvals: JSON.stringify(appr) });
    await db.addEvent(row.id, meName(req.user), 'cancel', `${c.case_no}: sent for approval to ${nxt.name}`);
    if (nxt.id === 0) C.notifyAdmin(`Cancellation ${c.case_no} is waiting for your approval`, `canap:${c.id}`);
    res.json({ ok: true, to: nxt.name });
  });

  // step 5 — approve (forward up / final), send back or reject
  app.post('/api/cancel/cases/:id/decide', anyUser, C.requireXhr, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x; const u = req.user;
    if (c.stage !== 'Approval' || c.status !== 'Open') return res.status(400).json({ error: 'Nothing to approve.' });
    if (!(isAdmin(u) || c.pending_with === u.id)) return res.status(403).json({ error: 'This is waiting for someone else.' });
    const act = ['approve', 'sendback', 'reject'].includes(req.body.action) ? req.body.action : '';
    const remark = clean(req.body.remark, 400);
    if (!act) return res.status(400).json({ error: 'Choose approve, send back or reject.' });
    if ((act !== 'approve' || isAdmin(u)) && remark.length < 3) return res.status(400).json({ error: 'Add a short remark for the record.' });
    const appr = J(c.approvals, []);
    if (act === 'sendback') {
      appr.push({ uid: u.id || 0, by: meName(u), role: meRole(u), act: 'Sent back', remark, at: now() });
      await addLog(c, u, 'sendback', `Sent back for correction: ${remark}`);
      await moveTo(c, 'Dean letter', { pending_with: null, pending_name: null, approvals: JSON.stringify(appr) });
      return res.json({ ok: true });
    }
    if (act === 'reject') {
      if (!isAdmin(u)) return res.status(403).json({ error: 'Only the admin can reject. Use “send back” instead.' });
      appr.push({ uid: 0, by: meName(u), role: 'Admin', act: 'Rejected', remark, at: now() });
      await addLog(c, u, 'rejected', `Cancellation rejected — admission continues. ${remark}`);
      await moveTo(c, 'Closed', { status: 'Rejected', pending_with: null, pending_name: null, approvals: JSON.stringify(appr), decided_by: meName(u), decided_at: now(), closed_at: now() });
      await db.addEvent(row.id, meName(u), 'cancel', `${c.case_no}: cancellation rejected by admin — admission continues`);
      audit(req, 'cancellation_rejected', c.case_no, 'medium');
      return res.json({ ok: true });
    }
    if (!isAdmin(u)) { // a counsellor approves and passes it up
      const nxt = await above(u.id);
      appr.push({ uid: u.id, by: meName(u), role: meRole(u), act: 'Approved', remark, at: now() });
      await addLog(c, u, 'approve', `Approved and forwarded → ${nxt.name} (${nxt.role})${remark ? ': ' + remark : ''}`);
      await save(c, { pending_with: nxt.id, pending_name: nxt.name, approvals: JSON.stringify(appr), stage_at: now() });
      if (nxt.id === 0) C.notifyAdmin(`Cancellation ${c.case_no} is waiting for your approval`, `canap:${c.id}`);
      return res.json({ ok: true, to: nxt.name });
    }
    // admin: final approval → admission cancelled, refund as per policy
    const pol = await policy(), calc = refundCalc(pol, c.paid_amount || 0, c.admitted_at, c.created_at);
    let amount = calc.amount, note = '';
    if (req.body.override !== undefined && req.body.override !== '' && req.body.override !== null) {
      amount = Math.max(0, Math.min(c.paid_amount || 0, parseInt(req.body.override, 10) || 0)); note = `Refund set by admin to ${inr(amount)} (policy amount ${inr(calc.amount)})`;
    }
    const token = crypto.randomBytes(18).toString('base64url');
    appr.push({ uid: 0, by: meName(u), role: 'Admin', act: 'Approved (final)', remark, at: now() });
    const noRefund = amount <= 0;
    await addLog(c, u, 'approved', `Cancellation APPROVED by admin. Refund ${inr(amount)} (${calc.pct}% of ${inr(c.paid_amount)}${calc.deduction ? ' − ' + inr(calc.deduction) + ' processing' : ''})${note ? ' · ' + note : ''}`);
    await moveTo(c, noRefund ? 'Closed' : 'Refund', { status: noRefund ? 'Cancelled – no refund' : 'Open', pending_with: null, pending_name: noRefund ? null : 'Accounts department', approvals: JSON.stringify(appr),
      decided_by: meName(u), decided_at: now(), refund_pct: calc.pct, refund_deduction: calc.deduction, refund_amount: amount, refund_note: note || null,
      refund_status: noRefund ? 'No refund' : 'Awaiting bank details', refund_token_hash: noRefund ? null : sha(token), refund_token_enc: noRefund ? null : sec.encrypt(token), closed_at: noRefund ? now() : null });
    await db.updateRow('applications', c.application_id, { status: 'Cancelled', updated_at: now() });
    await db.updateEnquiry(c.enquiry_id, { status: 'Admission Cancelled', app_status: 'Admission cancelled' });
    await db.addEvent(row.id, meName(u), 'cancel', `${c.case_no}: admission CANCELLED (approved by admin) · refund ${inr(amount)}`);
    audit(req, 'cancellation_approved', `${c.case_no} · refund ${inr(amount)}`, 'medium');
    if (!noRefund && C.smail) C.smail.refund(row, { case_no: c.case_no, refund_amount: amount }, `${C.siteUrl(req)}/refund/${token}`);
    res.json({ ok: true, refund: amount, link: noRefund ? null : `${C.siteUrl(req)}/refund/${token}` });
  });

  // withdraw (student changed their mind before approval)
  app.post('/api/cancel/cases/:id/withdraw', anyUser, C.requireXhr, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (c.status !== 'Open' || ['Refund', 'Closed'].includes(c.stage)) return res.status(400).json({ error: 'It can no longer be withdrawn.' });
    if (!(await canWork(req.user, c, row))) return res.status(403).json({ error: 'Not allowed.' });
    await addLog(c, req.user, 'withdrawn', `Request withdrawn — student continues. ${clean(req.body.remark, 300)}`);
    await moveTo(c, 'Closed', { status: 'Withdrawn', pending_with: null, pending_name: null, closed_at: now() });
    await db.addEvent(row.id, meName(req.user), 'cancel', `${c.case_no}: cancellation request withdrawn — student continues`);
    res.json({ ok: true });
  });

  // step 6 — Accounts: see bank details (admin only, logged), mark refund paid
  app.get('/api/cancel/cases/:id/bank', C.requireAdmin, async (req, res) => {
    const x = await load(req, res); if (!x) return;
    const bank = J(sec.decrypt(x.c.bank) || 'null', null); if (!bank) return res.status(404).json({ error: 'The student has not given bank details yet.' });
    audit(req, 'refund_bank_details_viewed', x.c.case_no, 'high');
    res.json({ bank });
  });
  app.post('/api/cancel/cases/:id/refund-paid', C.requireAdmin, C.requireXhr, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (c.stage !== 'Refund' || c.status !== 'Open') return res.status(400).json({ error: 'No refund is pending.' });
    const ref = clean(req.body.reference, 40); if (ref.length < 4) return res.status(400).json({ error: 'Enter the UTR / transaction reference of the refund.' });
    const mode = clean(req.body.mode, 30) || 'NEFT', date = clean(req.body.date, 10) || now().slice(0, 10);
    const amount = parseInt(req.body.amount, 10) || c.refund_amount;
    await addLog(c, req.user, 'refunded', `Refund ${inr(amount)} paid by ${mode} · ref ${ref} · ${date}`);
    await moveTo(c, 'Closed', { status: 'Refunded', refund_status: 'Paid', refund_amount: amount, refund_mode: mode, refund_ref: ref, refund_paid_at: date, refund_paid_by: meName(req.user), pending_with: null, pending_name: null, closed_at: now() });
    await db.addEvent(row.id, meName(req.user), 'cancel', `${c.case_no}: refund ${inr(amount)} paid (${mode}, ${ref})`);
    audit(req, 'refund_paid', `${c.case_no} · ${inr(amount)} · ${mode} ${ref}`, 'medium');
    res.json({ ok: true });
  });

  // official cancellation & refund order (PDF) for the Accounts department
  app.get('/api/cancel/cases/:id/order.pdf', C.requireAdmin, async (req, res) => {
    const x = await load(req, res); if (!x) return; const { c, row } = x;
    if (!['Refund', 'Closed'].includes(c.stage) || !c.decided_at) return res.status(400).send('The order is available after the admin approves the cancellation.');
    const a = await db.get('SELECT * FROM applications WHERE id = $1', [c.application_id]);
    const bank = J(sec.decrypt(c.bank) || 'null', null), cr = J(sec.decrypt(c.counselling) || 'null', {}) || {};
    audit(req, 'cancellation_order_pdf', `${c.case_no} downloaded from IP ${req.ip}`, 'high');
    const doc = new C.PDFDocument({ size: 'A4', margin: 40, info: { Title: `Cancellation order ${c.case_no}`, Author: 'Admission Office' } });
    res.setHeader('Content-Type', 'application/pdf'); res.setHeader('Content-Disposition', `inline; filename="Cancellation_${c.case_no}.pdf"`); doc.pipe(res);
    const W = doc.page.width, L = 40, R = W - 40;
    doc.rect(0, 0, W, 70).fill('#0B1F4B'); doc.rect(0, 70, W, 4).fill('#F08A24');
    doc.fillColor('#fff').font('Helvetica-Bold').fontSize(16).text(tenant.cur().name, L, 18, { width: R - L - 160 });
    doc.fillColor('#FFD8A8').font('Helvetica').fontSize(10).text(`Admission cancellation & refund order · ${C.ACADEMIC_YEAR()}`, L, 42);
    doc.fillColor('#fff').fontSize(9).text(`Case: ${c.case_no}\nDate: ${fmtD(c.decided_at)}`, R - 160, 22, { width: 160, align: 'right' });
    let y = 92;
    const sec2 = (t) => { doc.rect(L, y, R - L, 18).fill('#FFF4E6'); doc.fillColor('#9A3412').font('Helvetica-Bold').fontSize(10).text(t.toUpperCase(), L + 6, y + 5); y += 24; };
    const kv = (k, v) => { doc.fillColor('#64748B').font('Helvetica').fontSize(9).text(k, L + 6, y, { width: 150 }); const h = doc.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9.5).heightOfString(String(v), { width: R - L - 170 }); doc.text(String(v), L + 160, y, { width: R - L - 170 }); y += Math.max(14, h + 4); };
    doc.fillColor('#0F172A').font('Helvetica').fontSize(10).text('To: The Accounts Department', L, y); y += 16;
    doc.text(`The admission of the student below is CANCELLED with the approval of the competent authority. Please process the refund as per the college refund policy.`, L, y, { width: R - L }); y += 34;
    sec2('Student & admission');
    kv('Student', row ? row.student_name : '—'); kv('Enquiry ref. / Application', `${row ? row.ref_no : '—'} · ${a ? a.app_no : '—'}`); kv('Programme', a ? a.programme : '—'); kv('Admission type', a ? a.admission_type : '—');
    kv('Admission confirmed on', fmtD(c.admitted_at)); kv('Fee paid', rs(c.paid_amount));
    sec2('Cancellation');
    kv('Requested on / by', `${fmtD(c.created_at)} · ${c.requested_via} (raised by ${c.requested_by}, ${c.requested_kind})`); kv('Reason', `${c.reason_cat} — ${sec.decrypt(c.reason) || ''}`);
    kv('Counselling', `${cr.date || '—'} · ${cr.mode || ''} with student & ${cr.relation || 'parent'}${cr.parent_name ? ' (' + cr.parent_name + ')' : ''} by ${cr.by || '—'}`);
    kv('Written application', c.letter_file_id ? `Signed by ${c.dean_name || 'Dean'} — on file` : '—');
    kv('Approvals', J(c.approvals, []).map((p) => `${p.act} — ${p.by} (${p.role}), ${fmtD(p.at)}`).join('\n') || '—');
    sec2('Refund as per policy');
    const calc = refundCalc(await policy(), c.paid_amount || 0, c.admitted_at, c.created_at);
    kv('Days since admission', `${calc.days} (${calc.rule})`); kv('Refund %', `${c.refund_pct ?? calc.pct}%`); kv('Processing deduction', rs(c.refund_deduction ?? calc.deduction));
    kv('REFUND PAYABLE', rs(c.refund_amount)); if (c.refund_note) kv('Note', c.refund_note);
    sec2('Pay to (student bank account)');
    if (bank) { kv('Account holder', bank.holder); kv('Bank', bank.bank); kv('Account number', bank.account); kv('IFSC', bank.ifsc); if (bank.upi) kv('UPI (optional)', bank.upi); kv('Given by student on', fmt(c.bank_at)); }
    else kv('Bank details', 'Not yet received — the student fills them on the secure refund link.');
    if (c.status === 'Refunded') { sec2('Refund paid'); kv('Amount / mode', `${rs(c.refund_amount)} · ${c.refund_mode}`); kv('UTR / reference', c.refund_ref); kv('Paid on / by', `${c.refund_paid_at} · ${c.refund_paid_by}`); }
    y += 26; if (y > doc.page.height - 110) { doc.addPage(); y = 60; }
    doc.moveTo(L, y + 30).lineTo(L + 160, y + 30).strokeColor('#94A3B8').stroke(); doc.moveTo(R - 160, y + 30).lineTo(R, y + 30).stroke();
    doc.fillColor('#475569').font('Helvetica').fontSize(9).text(`Approved by: ${c.decided_by}`, L, y + 36); doc.text('Accounts Department', R - 160, y + 36, { width: 160, align: 'right' });
    doc.fontSize(7.5).fillColor('#94A3B8').text(`Generated ${fmt(now())} · confidential — contains bank details`, L, doc.page.height - 50, { width: R - L, align: 'center' });
    doc.end();
  });

  // ---------- refund policy (admin) ----------
  app.get('/api/cancel/policy', C.requireAdmin, async (_req, res) => res.json(await policy()));
  app.put('/api/cancel/policy', C.requireAdmin, C.requireXhr, async (req, res) => {
    const b = req.body || {};
    const slabs = (Array.isArray(b.slabs) ? b.slabs : []).map((s) => ({ days: Math.max(0, Math.min(3650, parseInt(s.days, 10) || 0)), pct: Math.max(0, Math.min(100, parseInt(s.pct, 10) || 0)) }))
      .filter((s) => s.days > 0).sort((x, y) => x.days - y.days).slice(0, 8);
    if (!slabs.length) return res.status(400).json({ error: 'Add at least one refund slab.' });
    const p = { slabs, afterPct: Math.max(0, Math.min(100, parseInt(b.afterPct, 10) || 0)), deduction: Math.max(0, parseInt(b.deduction, 10) || 0), slaDays: Math.max(1, Math.min(30, parseInt(b.slaDays, 10) || 2)), note: clean(b.note, 400) || DEFAULT_POLICY.note };
    await db.setSetting('cancel_policy', p); audit(req, 'refund_policy_updated', JSON.stringify(p.slabs), 'medium'); res.json({ ok: true, policy: p });
  });

  // ---------- student's secure refund page ----------
  const refLimiter = C.rateLimit({ windowMs: 10 * 60 * 1000, limit: 60, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Please wait a few minutes.' } });
  const byToken = async (t) => (t && t.length > 10 ? db.get('SELECT * FROM cancellations WHERE refund_token_hash = $1', [sha(t)]) : null);
  app.get('/refund/:token', (_req, res) => C.sendView(res, 'refund.html'));
  app.get('/api/refund/:token', refLimiter, async (req, res) => {
    const c = await byToken(req.params.token); if (!c) return res.status(404).json({ error: 'This refund link is not valid.' });
    const row = await db.getEnquiry(c.enquiry_id), a = await db.get('SELECT app_no, programme FROM applications WHERE id = $1', [c.application_id]);
    const bank = J(sec.decrypt(c.bank) || 'null', null);
    res.json({ case_no: c.case_no, name: row ? row.student_name.split(' ')[0] : '', app_no: a && a.app_no, programme: a && a.programme, college: tenant.cur().name, paid: c.paid_amount, refund: c.refund_amount,
      pct: c.refund_pct, deduction: c.refund_deduction, status: c.status, refund_status: c.refund_status, stage: c.stage, approved_at: c.decided_at, paid_at: c.refund_paid_at, mode: c.refund_mode, ref: c.refund_ref,
      bank: bank ? { holder: bank.holder, bank: bank.bank, acc: maskAcc(bank.account), ifsc: bank.ifsc, at: c.bank_at } : null, canEdit: c.status === 'Open' && c.stage === 'Refund' });
  });
  app.post('/api/refund/:token/bank', refLimiter, async (req, res) => {
    const c = await byToken(req.params.token); if (!c || c.status !== 'Open' || c.stage !== 'Refund') return res.status(400).json({ error: 'Bank details can no longer be changed for this refund.' });
    const b = req.body || {};
    const holder = clean(b.holder, 80), bank = clean(b.bank, 80), account = String(b.account || '').replace(/\s/g, ''), confirm = String(b.confirm || '').replace(/\s/g, ''), ifsc = String(b.ifsc || '').toUpperCase().trim(), upi = clean(b.upi, 60);
    const err = {};
    if (holder.length < 3) err.holder = 'Enter the account holder name.'; if (bank.length < 2) err.bank = 'Enter the bank name.';
    if (!/^\d{9,18}$/.test(account)) err.account = 'Account number should be 9–18 digits.'; else if (account !== confirm) err.confirm = 'Account numbers do not match.';
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) err.ifsc = 'IFSC looks wrong (e.g. SBIN0001234).';
    if (upi && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(upi)) err.upi = 'UPI ID looks wrong.';
    if (!b.agree) err.agree = 'Please confirm the details are correct.';
    if (Object.keys(err).length) return res.status(400).json({ error: 'Please check the highlighted fields.', fields: err });
    c.log = c.log || '[]';
    await addLog(c, null, 'bank', `Student gave refund bank details (${bank}, ${maskAcc(account)}, ${ifsc})`);
    await save(c, { bank: sec.encrypt(JSON.stringify({ holder, bank, account, ifsc, upi })), bank_at: now(), refund_status: 'Bank details received', stage_at: now() });
    await db.addEvent(c.enquiry_id, 'Student', 'cancel', `${c.case_no}: student submitted refund bank details`);
    C.notifyAdmin(`Refund bank details received · ${c.case_no} · ready for Accounts`, `canbank:${c.id}`);
    res.json({ ok: true });
  });
};
