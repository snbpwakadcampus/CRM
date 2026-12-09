// ↩️ Admission cancellations & refunds — shared by the admin dashboard and the team (counsellor / caller) page
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = $('#cxRoot'); if (!root) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = { 'X-Requested-With': 'fetch' };
  const api = async (u, o = {}) => { const r = await fetch(u, { ...o, headers: { ...H, ...(o.body && typeof o.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(o.headers || {}) } }); const j = await r.json().catch(() => ({})); return { ok: r.ok, ...j }; };
  const post = (u, b) => api(u, { method: 'POST', body: JSON.stringify(b || {}) });
  const toast = (m) => { const t = $('#toast'); if (!t) return alert(m); t.textContent = m; t.classList.add('show'); clearTimeout(t._d); t._d = setTimeout(() => t.classList.remove('show'), 3600); };
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const dateOnly = (iso) => (iso ? new Date(iso).toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric' }) : '—');
  const ago = (d) => (d <= 0 ? 'today' : d === 1 ? '1 day' : `${d} days`);
  const STEPS = [['Requested', '📝'], ['Counselling', '🗣️'], ['Dean letter', '✍️'], ['Approval', '✅'], ['Refund', '💸'], ['Closed', '🏁']];
  const STATUS_CLS = { Open: 'open', Retained: 'saved', Rejected: 'rej', Withdrawn: 'saved', Refunded: 'done', 'Cancelled – no refund': 'done' };
  const ACT_ICON = { request: '📝', counselling: '🗣️', retained: '💚', letter: '✍️', forward: '📤', approve: '👍', approved: '✅', sendback: '↩️', rejected: '⛔', withdrawn: '💚', bank: '🏦', refunded: '💸' };
  let D = null, filt = 'open';
  const isAdminPage = !!$('#tab-insights');

  // ---------- load ----------
  async function load() {
    const j = await api('/api/cancel/cases'); if (!j.ok) return;
    D = j; render(); health(); badge();
  }
  function badge() {
    const b = $('#cxCount'); if (!b || !D) return;
    const n = D.stats.myPending + (D.me.admin ? D.cases.filter((c) => c.stage === 'Refund' && c.status === 'Open' && c.refund.bank).length : 0);
    b.textContent = n; b.hidden = !n;
  }
  const stepper = (c, mini) => {
    const i = c.stageIndex, closed = c.stage === 'Closed';
    return `<ol class="cx-steps ${mini ? 'mini' : ''}">${STEPS.map(([s, ic], k) => {
      const skipped = closed && ['Retained', 'Withdrawn', 'Rejected'].includes(c.status) && k > 1 && k < 5;
      const cls = skipped ? 'skip' : k < i || (closed && k === 5) ? 'done' : k === i ? 'cur' : '';
      return `<li class="${cls}" title="${esc(s)}"><i>${k < i || (closed && k === 5) ? '✓' : ic}</i>${mini ? '' : `<span>${esc(s)}</span>`}</li>`; }).join('')}</ol>`;
  };
  const statusPill = (c) => `<span class="cx-pill ${STATUS_CLS[c.status] || 'open'} ${c.overdue ? 'late' : ''}">${c.status === 'Open' ? (c.stage === 'Refund' ? '💸 Refund in process' : '⏳ In process') : c.status === 'Retained' ? '💚 Saved — student continues' : esc(c.status)}</span>`;

  // ---------- main view ----------
  function render() {
    const s = D.stats, admin = D.me.admin;
    const list = D.cases.filter((c) => filt === 'all' ? true : filt === 'mine' ? c.mine.canDecide || (c.stage === 'Refund' && admin && c.status === 'Open') : filt === 'closed' ? c.status !== 'Open' : c.status === 'Open');
    root.innerHTML = `
      <article class="card cx-card">
        <header class="ch"><div><b>↩️ Admission cancellations &amp; refunds</b><small>Every cancellation goes through: counselling call with student &amp; parent → Dean-signed application → approvals up to the admin → refund as per college policy. Everyone involved sees where each case is.</small></div>
          <div class="ch-actions"><button class="btn primary" id="cxNew" type="button">＋ New cancellation request</button></div></header>
        <div class="cx-kpis">
          ${[['🎓', s.admitted, 'Admissions confirmed (fee verified)', ''], ['⏳', s.open, 'In process', s.overdue ? `${s.overdue} overdue` : ''], ['💚', s.retained, 'Saved by counselling', s.retainedAmount ? inr(s.retainedAmount) + ' kept' : ''],
            ['↩️', s.cancelled, 'Cancelled', s.cancelRate ? s.cancelRate + '% of admissions' : ''], ['💸', inr(s.refundPending), 'Refund pending', s.refundPendingN ? s.refundPendingN + ' student(s)' : ''], ['✅', inr(s.refunded), 'Refunded', ''],
            ['🛟', s.retentionRate == null ? '—' : s.retentionRate + '%', 'Retention rate', ''], ['⏱', s.avgDays == null ? '—' : s.avgDays + ' d', 'Avg. days to close', '']]
            .map(([i, v, l, sub]) => `<div><span>${i}</span><b>${v}</b><small>${l}</small>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`).join('')}
        </div>
        <div class="cx-board">${['Counselling', 'Dean letter', 'Approval', 'Refund'].map((st) => {
          const cs = D.cases.filter((c) => c.status === 'Open' && c.stage === st);
          return `<section><h4>${STEPS.find((x) => x[0] === st)[1]} ${esc(st)} <b>${cs.length}</b></h4>${cs.map((c) => `<button class="cx-mini ${c.overdue ? 'late' : ''}" data-open="${c.id}" type="button">
            <b>${esc(c.student ? c.student.name : '—')}</b><small>${esc(c.case_no)} · ${esc((c.app && c.app.programme) || '')}</small>
            <span>${c.stage === 'Approval' ? '👤 ' + esc(c.pending_name || '') : c.stage === 'Refund' ? (c.refund.bank ? '🏦 Bank details in · ' + inr(c.refund.amount) : '⌛ Waiting for bank details') : '👤 ' + esc(c.requested_by)} · ${ago(c.days_in_stage)}${c.overdue ? ' ⚠' : ''}</span></button>`).join('') || '<p class="muted small">Nothing here</p>'}</section>`; }).join('')}</div>
        <div class="cx-bar"><div class="seg-mini" id="cxSeg">${[['open', 'In process'], ['mine', admin ? '⚡ Needs my action' : '⚡ Waiting for me'], ['closed', 'Closed'], ['all', 'All']].map(([k, l]) => `<button data-f="${k}" class="${filt === k ? 'on' : ''}" type="button">${l}</button>`).join('')}</div><span class="muted small">${list.length} case(s)</span></div>
        <div class="table-wrap"><table class="cx-table"><thead><tr><th>Case</th><th>Student</th><th>Admission</th><th>Reason</th><th>Progress</th><th>With</th><th>Status</th><th></th></tr></thead><tbody>
          ${list.map((c) => `<tr class="${c.overdue ? 'late' : ''}"><td><b>${esc(c.case_no)}</b><small>${dateOnly(c.created_at)} · by ${esc(c.requested_by)}</small></td>
            <td><b>${esc(c.student ? c.student.name : '—')}</b><small>${esc(c.student ? c.student.ref : '')}</small></td>
            <td>${esc(c.app ? c.app.programme : '')}<small>${esc(c.app ? c.app.type : '')} · paid ${inr(c.paid)}</small></td>
            <td>${esc(c.reason_cat)}<small>via ${esc(c.requested_via || '')}</small></td>
            <td>${stepper(c, true)}<small>${esc(c.stage)} · ${ago(c.days_in_stage)}</small></td>
            <td>${c.status !== 'Open' ? '—' : c.stage === 'Approval' ? '👤 ' + esc(c.pending_name || '') : c.stage === 'Refund' ? '🏦 Accounts' : '👥 ' + esc(c.requested_by)}</td>
            <td>${statusPill(c)}</td><td><button class="btn xs ${c.mine.canDecide ? 'primary' : 'ghost'}" data-open="${c.id}" type="button">${c.mine.canDecide ? 'Review' : 'Open'}</button></td></tr>`).join('') || '<tr><td colspan="8" class="muted">No cases here.</td></tr>'}
        </tbody></table></div>
      </article>
      ${admin ? policyCard() : ''}`;
  }
  function policyCard() {
    const p = D.policy;
    return `<article class="card cx-card"><header class="ch"><div><b>📜 Refund policy</b><small>Set this to your college's refund policy. It is applied automatically when the admin approves a cancellation (the admin can still change the amount, with a remark).</small></div></header>
      <form id="cxPol" class="tform cx-pol" autocomplete="off">
        <div class="cx-slabs">${p.slabs.map((s) => `<div class="cx-slab">Within <input name="days" inputmode="numeric" value="${s.days}"> days of admission → refund <input name="pct" inputmode="numeric" value="${s.pct}"> %</div>`).join('')}
          <div class="cx-slab"><button class="btn ghost xs" type="button" id="cxAddSlab">＋ Add slab</button></div></div>
        <div class="two"><label>After the last slab — refund %<input name="afterPct" inputmode="numeric" value="${p.afterPct}"></label><label>Processing fee deducted (₹)<input name="deduction" inputmode="numeric" value="${p.deduction}"></label></div>
        <div class="two"><label>Flag a case as overdue after (days in one step)<input name="slaDays" inputmode="numeric" value="${p.slaDays}"></label><label>Policy note (shown on the order)<input name="note" value="${esc(p.note)}"></label></div>
        <button class="btn primary" type="submit">Save refund policy</button></form></article>`;
  }

  // ---------- admin dashboard: admission health ----------
  function health() {
    const box = $('#cxHealth'); if (!box || !D || !D.me.admin) return;
    const s = D.stats, total = s.admitted + s.cancelled, pc = (n) => (total ? Math.max(n ? 3 : 0, Math.round((n / total) * 100)) : 0);
    const reasons = Object.entries(s.reasons).sort((a, b) => b[1] - a[1]).slice(0, 4), rmax = Math.max(1, ...reasons.map((r) => r[1]));
    const attention = [...D.cases.filter((c) => c.status === 'Open' && c.stage === 'Approval').map((c) => ['✅', `${c.case_no} · ${c.student ? c.student.name : ''} waiting for ${c.pending_name}`, c.id]),
      ...D.cases.filter((c) => c.status === 'Open' && c.stage === 'Refund' && c.refund.bank).map((c) => ['💸', `${c.case_no} · pay refund ${inr(c.refund.amount)} (bank details in)`, c.id]),
      ...D.cases.filter((c) => c.overdue && c.stage !== 'Approval').map((c) => ['⚠️', `${c.case_no} · stuck at ${c.stage} for ${ago(c.days_in_stage)}`, c.id])].slice(0, 5);
    box.innerHTML = `<article class="card cx-health"><header class="ch"><div><b>🩺 Admission health</b><small>Confirmed admissions vs cancellations, saved admissions and refunds — live</small></div><button class="btn ghost xs" id="cxGo" type="button">Open cancellations →</button></header>
      <div class="cx-hgrid">
        <div class="cx-hnums">
          <div><b>${s.admitted}</b><small>🎓 Confirmed admissions (fee verified)</small></div><div><b>${s.cancelled}</b><small>↩️ Cancelled</small></div>
          <div><b>${s.retained}</b><small>💚 Saved by counselling</small></div><div><b>${s.open}</b><small>⏳ In process${s.overdue ? ` · <i>${s.overdue} overdue</i>` : ''}</small></div>
          <div><b>${inr(s.refundPending)}</b><small>💸 Refund pending</small></div><div><b>${inr(s.refunded)}</b><small>✅ Refunded</small></div>
        </div>
        <div><div class="cx-stack" title="Confirmed vs cancelled"><span class="a" data-w="${pc(s.admitted)}"></span><span class="c" data-w="${pc(s.cancelled)}"></span></div>
          <p class="cx-leg"><i class="a"></i> Confirmed ${s.admitted} <i class="c"></i> Cancelled ${s.cancelled} · cancellation rate <b>${s.cancelRate}%</b> · retention <b>${s.retentionRate == null ? '—' : s.retentionRate + '%'}</b></p>
          <div class="cx-reasons">${reasons.map(([r, n]) => `<div><span>${esc(r)}</span><i data-w="${Math.round((n / rmax) * 100)}"></i><b>${n}</b></div>`).join('') || '<p class="muted small">No cancellation requests yet 🎉</p>'}</div></div>
        <div class="cx-attn"><b class="small">⚡ Needs attention</b>${attention.map(([i, t, id]) => `<button type="button" data-open="${id}">${i} ${esc(t)}</button>`).join('') || '<p class="muted small">All clear — nothing waiting.</p>'}</div>
      </div></article>`;
    box.querySelectorAll('[data-w]').forEach((e) => e.style.setProperty('width', e.dataset.w + '%')); // CSSOM is allowed by the strict CSP
  }

  // ---------- modal helpers ----------
  function modal(title, body, wide) {
    let m = $('#cxModal');
    if (!m) { m = document.createElement('div'); m.id = 'cxModal'; m.className = 'modal'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) m.hidden = true; }); }
    m.innerHTML = `<div class="modal-box ${wide ? 'wide' : ''}" role="dialog" aria-modal="true"><header class="modal-h"><b>${title}</b><button class="icon" data-x type="button" aria-label="Close">✕</button></header><div class="modal-b">${body}</div></div>`;
    m.hidden = false; return m;
  }

  // ---------- new request ----------
  async function newRequest() {
    const m = modal('↩️ New cancellation request', `
      <p class="muted small">Only admitted students (fee verified) can be cancelled. Search the student, then write what they told you.</p>
      <input id="cxQ" type="search" placeholder="🔍 Search admitted student — name, ref, application no.">
      <div id="cxPick" class="cx-pick"><p class="muted small">Loading…</p></div>
      <form id="cxNewF" class="tform" autocomplete="off">
        <div class="two"><label>Who asked to cancel?<select name="via"><option>Student</option><option>Parent</option><option>Student &amp; parent</option></select></label>
          <label>Reason<select name="reason_cat">${D.reasons.map((r) => `<option>${esc(r)}</option>`).join('')}</select></label></div>
        <label>In their words *<textarea name="reason" rows="3" maxlength="600" placeholder="e.g. Got a seat in another college in CAP round 2"></textarea></label>
        <p class="cx-note">Next step: a counselling call with the student <b>and</b> a parent — many cancellations can be saved here.</p>
        <button class="btn primary" type="submit">Start cancellation case</button></form>`);
    let pick = null;
    const search = async () => {
      const j = await api('/api/cancel/eligible?q=' + encodeURIComponent($('#cxQ', m).value));
      $('#cxPick', m).innerHTML = (j.apps || []).map((a) => `<label class="cx-opt"><input type="radio" name="cxa" value="${a.id}"><span><b>${esc(a.name)}</b> · ${esc(a.app_no)}<small>${esc(a.programme)} · ${esc(a.type)} · paid ${inr(a.paid)}</small></span></label>`).join('') || '<p class="muted small">No admitted students found.</p>';
    };
    let tm; $('#cxQ', m).addEventListener('input', () => { clearTimeout(tm); tm = setTimeout(search, 250); }); search();
    m.addEventListener('change', (e) => { if (e.target.name === 'cxa') pick = +e.target.value; });
    $('#cxNewF', m).addEventListener('submit', async (e) => {
      e.preventDefault(); if (!pick) return toast('Choose the student first.');
      const f = Object.fromEntries(new FormData(e.target)); const j = await post('/api/cancel/cases', { ...f, application_id: pick });
      if (j.error) return toast(j.error); toast(`✅ Case ${j.case_no} started — next: counselling call`); m.hidden = true; await load(); openCase(j.id);
    });
  }

  // ---------- one case ----------
  async function openCase(id) {
    const j = await api('/api/cancel/cases/' + id); if (!j.ok) return toast(j.error || 'Could not open the case.');
    const c = j.case, r = c.refund, cr = c.counselling;
    const action = nextAction(c);
    const m = modal(`↩️ ${esc(c.case_no)} · ${esc(c.student ? c.student.name : '')} ${statusPill(c)}`, `
      ${stepper(c)}
      <div class="cx-cols">
        <div class="cx-info">
          <dl>
            <dt>Student</dt><dd><b>${esc(c.student ? c.student.name : '—')}</b> · ${esc(c.student ? c.student.ref : '')} · ${esc(c.student ? c.student.mobile : '')}</dd>
            <dt>Admission</dt><dd>${esc(c.app ? c.app.no : '')} · ${esc(c.app ? c.app.programme : '')} · ${esc(c.app ? c.app.type : '')}</dd>
            <dt>Fee paid</dt><dd><b>${inr(c.paid)}</b> · admitted ${dateOnly(c.admitted_at)}</dd>
            <dt>Reason</dt><dd><b>${esc(c.reason_cat)}</b> — “${esc(c.reason)}” <small>(${esc(c.requested_via)})</small></dd>
            <dt>Raised by</dt><dd>${esc(c.requested_by)} (${esc(c.requested_kind)}) · ${when(c.created_at)}</dd>
            ${cr ? `<dt>Counselling</dt><dd>${esc(cr.date)} · ${esc(cr.mode)} · with student &amp; ${esc(cr.relation || 'parent')}${cr.parent_name ? ' (' + esc(cr.parent_name) + ')' : ''} · by ${esc(cr.by)}<br><i>“${esc(cr.notes)}”</i>${cr.offered ? `<br>Offered: ${esc(cr.offered)}` : ''}</dd>` : ''}
            ${c.has_letter ? `<dt>Application</dt><dd>✍️ Signed by <b>${esc(c.dean_name)}</b> · <a href="/api/cancel/cases/${c.id}/letter" target="_blank" rel="noopener">View letter</a></dd>` : ''}
            ${c.approvals.length ? `<dt>Approvals</dt><dd><ol class="cx-chain">${c.approvals.map((a) => `<li class="${/back|Rej/.test(a.act) ? 'bad' : 'ok'}"><b>${esc(a.act)}</b> — ${esc(a.by)} (${esc(a.role)}) · ${when(a.at)}${a.remark ? `<br><i>${esc(a.remark)}</i>` : ''}</li>`).join('')}${c.status === 'Open' && c.stage === 'Approval' ? `<li class="wait"><b>Waiting</b> — ${esc(c.pending_name)} · ${ago(c.days_in_stage)}</li>` : ''}</ol></dd>` : ''}
            ${['Refund', 'Closed'].includes(c.stage) && c.decided_at && c.status !== 'Rejected' ? `<dt>Refund</dt><dd><b>${inr(r.amount)}</b> = ${r.pct}% of ${inr(c.paid)}${r.deduction ? ` − ${inr(r.deduction)} processing` : ''} <small>(${esc(r.calc.days)} days after admission · ${esc(r.calc.rule)})</small>${r.note ? `<br><i>${esc(r.note)}</i>` : ''}<br>Status: <b>${esc(r.status)}</b>${r.bank ? ` · 🏦 ${esc(r.bank.holder)}, ${esc(r.bank.bank)} ${esc(r.bank.acc)}, ${esc(r.bank.ifsc)}` : ''}${r.ref ? ` · paid ${esc(r.paid_at)} by ${esc(r.mode)}, ref ${esc(r.ref)}` : ''}</dd>` : ''}
          </dl>
        </div>
        <div class="cx-act">${action}</div>
      </div>
      <details class="cx-log" open><summary>🕒 Activity (${c.log.length})</summary><ul>${[...c.log].reverse().map((l) => `<li><i>${ACT_ICON[l.act] || '•'}</i><div><b>${esc(l.text)}</b><small>${esc(l.by)} · ${esc(l.role)} · ${when(l.at)}</small></div></li>`).join('')}</ul></details>`, true);
    wire(m, c);
  }
  function nextAction(c) {
    const me = D.me, can = c.mine.canWork;
    if (c.status !== 'Open') return `<div class="cx-done"><p>${c.status === 'Retained' ? '💚 <b>Admission saved.</b> The student continues after counselling.' : c.status === 'Refunded' ? '✅ <b>Closed.</b> Admission cancelled and refund paid.' : c.status === 'Rejected' ? '⛔ <b>Rejected by admin.</b> The admission continues.' : c.status === 'Withdrawn' ? '💚 <b>Withdrawn.</b> The student continues.' : '🏁 <b>Closed.</b> Admission cancelled (no refund due).'}</p>
      ${me.admin && c.decided_at && c.status !== 'Rejected' ? `<a class="btn ghost" href="/api/cancel/cases/${c.id}/order.pdf" target="_blank" rel="noopener">📄 Cancellation &amp; refund order (PDF)</a>` : ''}</div>`;
    if (c.stage === 'Counselling') return can ? `<form class="tform cx-f" data-a="counselling" autocomplete="off"><b>🗣️ Step 2 · Counselling call</b><p class="cx-note">Talk to the student <b>and</b> a parent. Try to understand and solve the reason — fee instalments, scholarship, branch change, hostel, transport…</p>
        <div class="two"><label>Date<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}"></label><label>How<select name="mode"><option>Phone call</option><option>Video call</option><option>In person at campus</option></select></label></div>
        <div class="cx-checks"><label><input type="checkbox" name="student"> Spoke to the student</label><label><input type="checkbox" name="parent"> Spoke to a parent</label></div>
        <div class="two"><label>Parent name<input name="parent_name" maxlength="60"></label><label>Relation<select name="relation"><option>Father</option><option>Mother</option><option>Guardian</option></select></label></div>
        <label>What was discussed *<textarea name="notes" rows="3" maxlength="800"></textarea></label>
        <label>What did we offer? (optional)<input name="offered" maxlength="200" placeholder="e.g. EMI plan, scholarship guidance, branch change"></label>
        <div class="cx-out"><label><input type="radio" name="outcome" value="retain"> 💚 Student will continue (save admission)</label><label><input type="radio" name="outcome" value="proceed" checked> ↩️ Still wants to cancel — continue</label></div>
        <button class="btn primary" type="submit">Save counselling</button>${withdrawBtn(c)}</form>` : waiting(`Counselling call by ${c.requested_by}'s team`, c);
    if (c.stage === 'Dean letter') return can ? `<div class="cx-f"><b>✍️ Step 3 · Written application signed by the Dean</b><p class="cx-note">Get the student's written cancellation application signed by the respective Dean, scan it and upload (PDF / JPG / PNG, up to 3 MB).</p>
        <form class="tform" data-a="letter" autocomplete="off"><label>Dean who signed *<input name="dean" maxlength="80" value="${esc(c.dean_name)}" placeholder="e.g. Dr. A. Deshmukh, Dean – Engineering"></label>
        <label>Signed application *<input type="file" name="file" accept="application/pdf,image/jpeg,image/png"></label><button class="btn ghost" type="submit">${c.has_letter ? 'Replace letter' : '⬆ Upload letter'}</button></form>
        ${c.has_letter ? `<p class="cx-ok">✅ Letter uploaded (signed by ${esc(c.dean_name)}) · <a href="/api/cancel/cases/${c.id}/letter" target="_blank" rel="noopener">view</a></p>` : ''}
        <form class="tform" data-a="forward"><label>Note for the approver (optional)<input name="remark" maxlength="300"></label><button class="btn primary" type="submit" ${c.has_letter ? '' : 'disabled'}>📤 Send for approval</button></form>${withdrawBtn(c)}</div>` : waiting('Dean-signed application being uploaded', c);
    if (c.stage === 'Approval') {
      if (!c.mine.canDecide) return waiting(`Waiting for approval from ${c.pending_name}`, c);
      const r = c.refund.calc;
      return `<form class="tform cx-f" data-a="decide" autocomplete="off"><b>✅ Step 4 · ${me.admin ? 'Final approval (admin)' : 'Your approval'}</b>
        ${me.admin ? `<div class="cx-calc"><b>Refund as per policy</b><span>${r.days} days after admission → ${r.pct}% of ${inr(c.paid)} = ${inr(r.gross)}</span>${r.deduction ? `<span>− processing ${inr(r.deduction)}</span>` : ''}<strong>${inr(r.amount)}</strong></div>
        <label>Change refund amount (optional, ₹)<input name="override" inputmode="numeric" placeholder="leave empty to use ${inr(r.amount)}"></label>` : `<p class="cx-note">Approving sends it up to the next person; the admin gives the final approval.</p>`}
        <label>Remark ${me.admin ? '*' : '(required to send back)'}<input name="remark" maxlength="400"></label>
        <div class="cx-btns"><button class="btn primary" name="action" value="approve" type="submit">👍 Approve${me.admin ? ' & cancel admission' : ' & forward'}</button><button class="btn ghost" name="action" value="sendback" type="submit">↩️ Send back</button>${me.admin ? '<button class="btn ghost danger" name="action" value="reject" type="submit">⛔ Reject</button>' : ''}</div></form>`;
    }
    if (c.stage === 'Refund') {
      const r = c.refund, link = r.link || '';
      const wa = link ? `https://wa.me/?text=${encodeURIComponent(`Dear student, your admission cancellation (${c.case_no}) is approved. Refund of ${inr(r.amount)} will be paid to your bank account. Please enter your bank details securely here: ${link}`)}` : '';
      return `<div class="cx-f"><b>💸 Step 5 · Refund (Accounts)</b>
        <div class="cx-calc"><b>Refund payable</b><span>${r.pct}% of ${inr(c.paid)}${r.deduction ? ` − ${inr(r.deduction)}` : ''}</span><strong>${inr(r.amount)}</strong></div>
        ${link ? `<p class="cx-note">The student enters bank details on a secure link (we never collect account numbers on WhatsApp):</p><div class="cx-link"><input readonly value="${esc(link)}"><button class="btn ghost xs" type="button" data-copy="${esc(link)}">Copy</button><a class="btn ghost xs" href="${wa}" target="_blank" rel="noopener">WhatsApp</a></div>` : ''}
        <p>${r.bank ? `🏦 <b>Bank details received</b> ${when(r.bank.at)}<br>${esc(r.bank.holder)} · ${esc(r.bank.bank)} · ${esc(r.bank.acc)} · ${esc(r.bank.ifsc)}` : '⌛ Waiting for the student to enter bank details.'}</p>
        ${me.admin ? `<div class="cx-btns">${r.bank ? '<button class="btn ghost xs" type="button" data-bank>👁 Show full account no.</button>' : ''}<a class="btn ghost xs" href="/api/cancel/cases/${c.id}/order.pdf" target="_blank" rel="noopener">📄 Order for Accounts (PDF)</a></div><div id="cxBank"></div>
        <form class="tform" data-a="paid" autocomplete="off"><b class="small">Mark refund as paid</b><div class="two"><label>Amount (₹)<input name="amount" inputmode="numeric" value="${r.amount}"></label><label>Mode<select name="mode"><option>NEFT</option><option>IMPS</option><option>RTGS</option><option>UPI</option><option>Cheque</option></select></label></div>
        <div class="two"><label>UTR / reference *<input name="reference" maxlength="40"></label><label>Paid on<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}"></label></div>
        <button class="btn primary" type="submit" ${r.bank ? '' : 'disabled'}>✅ Refund paid — close case</button></form>` : '<p class="cx-note">The Accounts department pays the refund and the admin closes the case.</p>'}</div>`;
    }
    return '';
  }
  const waiting = (t, c) => `<div class="cx-wait"><span class="cx-spin"></span><b>${esc(t)}</b><small>at this step for ${ago(c.days_in_stage)}${c.overdue ? ' · <i>overdue</i>' : ''}</small></div>`;
  const withdrawBtn = (c) => `<button class="btn ghost xs cx-wd" type="button" data-withdraw>💚 Student changed mind — withdraw request</button>`;

  function wire(m, c) {
    const done = async (j, msg) => { if (j.error) return toast(j.error); toast(msg); await load(); openCase(c.id); };
    $$('form[data-a]', m).forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault(); const a = f.dataset.a, fd = new FormData(f), o = Object.fromEntries(fd);
      if (a === 'counselling') return done(await post(`/api/cancel/cases/${c.id}/counselling`, { ...o, student: fd.has('student'), parent: fd.has('parent') }), o.outcome === 'retain' ? '💚 Admission saved!' : '✅ Counselling saved — next: Dean-signed application');
      if (a === 'letter') {
        const file = fd.get('file'); if (!file || !file.size) return toast('Choose the scanned, signed application.');
        if (file.size > 3 * 1024 * 1024) return toast('File is larger than 3 MB.');
        const j = await api(`/api/cancel/cases/${c.id}/letter?dean=${encodeURIComponent(o.dean || '')}`, { method: 'POST', body: file, headers: { 'Content-Type': file.type } });
        return done(j, '✅ Letter uploaded');
      }
      if (a === 'forward') return done(await post(`/api/cancel/cases/${c.id}/forward`, o), '📤 Sent for approval');
      if (a === 'decide') {
        const action = e.submitter && e.submitter.value;
        if (action === 'approve' && D.me.admin && !confirm('Approve and CANCEL this admission? The application is marked cancelled and the refund starts.')) return;
        if (action === 'reject' && !confirm('Reject the cancellation? The admission continues.')) return;
        const j = await post(`/api/cancel/cases/${c.id}/decide`, { ...o, action });
        return done(j, action === 'approve' ? (D.me.admin ? `✅ Admission cancelled · refund ${j.refund != null ? inr(j.refund) : ''}` : `👍 Approved → ${j.to || ''}`) : action === 'sendback' ? '↩️ Sent back' : '⛔ Rejected — admission continues');
      }
      if (a === 'paid') { if (!confirm(`Confirm the refund of ${inr(o.amount)} has been paid?`)) return; return done(await post(`/api/cancel/cases/${c.id}/refund-paid`, o), '✅ Refund paid · case closed'); }
    }));
    const wd = $('[data-withdraw]', m); if (wd) wd.addEventListener('click', async () => { const r = prompt('Note (why the student is continuing):', ''); if (r === null) return; done(await post(`/api/cancel/cases/${c.id}/withdraw`, { remark: r }), '💚 Request withdrawn — student continues'); });
    const cp = $('[data-copy]', m); if (cp) cp.addEventListener('click', () => { navigator.clipboard.writeText(cp.dataset.copy).then(() => toast('Link copied'), () => toast('Copy the link from the box')); });
    const bk = $('[data-bank]', m); if (bk) bk.addEventListener('click', async () => { const j = await api(`/api/cancel/cases/${c.id}/bank`); if (j.error) return toast(j.error); $('#cxBank', m).innerHTML = `<p class="cx-bank">🏦 ${esc(j.bank.holder)} · ${esc(j.bank.bank)}<br><b>A/c ${esc(j.bank.account)}</b> · IFSC ${esc(j.bank.ifsc)}${j.bank.upi ? ' · UPI ' + esc(j.bank.upi) : ''}<small>Viewing is recorded in the security log.</small></p>`; });
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]'); if (o && (root.contains(o) || o.closest('#cxHealth'))) return openCase(+o.dataset.open);
    if (e.target.closest('#cxNew')) return newRequest();
    if (e.target.closest('#cxGo')) { const t = document.querySelector('.tab[data-tab=cancel]'); if (t) t.click(); return; }
    const sg = e.target.closest('#cxSeg button'); if (sg) { filt = sg.dataset.f; render(); return; }
    if (e.target.closest('#cxAddSlab')) { e.target.closest('.cx-slab').insertAdjacentHTML('beforebegin', '<div class="cx-slab">Within <input name="days" inputmode="numeric"> days of admission → refund <input name="pct" inputmode="numeric"> %</div>'); }
  });
  document.addEventListener('submit', async (e) => {
    if (e.target.id !== 'cxPol') return; e.preventDefault(); const f = e.target;
    const slabs = $$('.cx-slab', f).filter((x) => $('[name=days]', x)).map((x) => ({ days: $('[name=days]', x).value, pct: $('[name=pct]', x).value })).filter((s) => s.days);
    const j = await api('/api/cancel/policy', { method: 'PUT', body: JSON.stringify({ slabs, afterPct: f.afterPct.value, deduction: f.deduction.value, slaDays: f.slaDays.value, note: f.note.value }) });
    if (j.error) return toast(j.error); toast('✅ Refund policy saved'); load();
  });
  const tab = document.querySelector('.tab[data-tab=cancel]'); if (tab) tab.addEventListener('click', load);
  const ins = document.querySelector('.tab[data-tab=insights]'); if (ins) ins.addEventListener('click', load);
  load(); setInterval(load, 120000);
})();
