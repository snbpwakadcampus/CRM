// 🧩 Form & emails tab: getting-started checklist · registration form builder (upload PDF / Word) · automatic emails · own Gmail sender
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const root = $('#fbRoot'); if (!root) return;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const H = { 'X-Requested-With': 'fetch' };
  const api = async (u, o = {}) => { const r = await fetch(u, { ...o, headers: { ...H, ...(typeof o.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(o.headers || {}) } }); const j = await r.json().catch(() => ({})); return { ok: r.ok, ...j }; };
  const toast = (m) => { const t = $('#toast'); if (!t) return alert(m); t.textContent = m; t.classList.add('show'); clearTimeout(t._d); t._d = setTimeout(() => t.classList.remove('show'), 3800); };
  const when = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  const TYPE_LABEL = { std: '🔗 Standard field', text: 'Short text', long: 'Long text', select: 'Dropdown', radio: 'Choose one', date: 'Date', email: 'Email', tel: 'Mobile number', number: 'Number / marks', pin: 'PIN code', aadhaar: 'Aadhaar', marks: 'Marks / %', check: 'Tick box' };
  const KIND = { student_enquiry: '🙏 Enquiry thank-you', student_application: '📝 Form received', student_admitted: '🎉 Admission confirmed', student_refund: '💸 Refund link', test: '🧪 Test', login_invite: '🔑 New account', login_resend: '🔑 Login resent', login_reset: '🔑 Password reset', college_admin_invite: '🏫 College admin', college_admin_resend: '🏫 College admin', college_admin_reset: '🏫 Admin reset' };
  let S = null, B = null; // setup data, builder draft

  async function load() { const j = await api('/api/admin/setup'); if (!j.ok) return; S = j; render(); paintRing(); }
  function render() {
    const c = S.checklist, done = c.filter((x) => x.done).length, pct = Math.round((done / c.length) * 100), f = S.form, e = S.emails;
    root.innerHTML = `
    <article class="card fb-start"><header class="ch"><div><b>🚀 Getting started — ${esc(S.college.name)}</b><small>${pct === 100 ? 'All set! Your admission portal is fully ready.' : 'Finish these steps to make your admission portal fully yours.'}</small></div></header>
      <div class="fb-startg"><div class="fb-ring" data-p="${pct}"><b>${pct}%</b><small>${done}/${c.length} done</small></div>
      <ol class="fb-check">${c.map((x) => `<li class="${x.done ? 'ok' : ''}"><i>${x.done ? '✓' : ''}</i><span>${esc(x.label)}</span>${x.done ? '' : goBtn(x.where)}</li>`).join('')}</ol></div></article>

    <article class="card" id="fbForm"><header class="ch"><div><b>📝 Registration form</b><small>The online admission form your students fill after the counsellor sends them the link. Use the standard form, or upload your own college form (PDF or Word) — we turn it into an online form automatically.</small></div></header>
      <div class="fb-now ${f.custom && f.custom.active ? 'own' : ''}">${f.custom && f.custom.active
        ? `<b>✅ Students now fill <u>your own form</u></b><span>${f.custom.fields} fields in ${f.custom.sections} sections · from “${esc(f.custom.source)}” · saved ${when(f.custom.saved_at)} by ${esc(f.custom.saved_by || '')}</span>`
        : `<b>📋 Students now fill the <u>standard form</u></b><span>${f.standard.map(esc).join(' → ')}</span>`}</div>
      <div class="fb-acts">
        <label class="btn primary fb-up">⬆ Upload my form (PDF / Word)<input type="file" id="fbFile" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden></label>
        ${f.custom ? '<button class="btn ghost" type="button" data-a="edit">✏️ Edit my form</button>' : '<button class="btn ghost" type="button" data-a="scratch">🧱 Build one by hand</button>'}
        ${f.custom ? `<button class="btn ghost" type="button" data-a="${f.custom.active ? 'std' : 'own'}">${f.custom.active ? '↩ Use the standard form' : '✅ Use my form'}</button>` : ''}
        <button class="btn ghost" type="button" data-a="preview">👁 Preview what students see</button></div>
      <p class="cx-note">🎓 The programme &amp; fee step, photo &amp; signature upload and the declaration are always added, so fees, receipts and the admission PDF keep working. Fields like name, date of birth, parents, address and marks are matched to the system automatically.</p></article>

    <article class="card" id="fbEmails"><header class="ch"><div><b>✉️ Automatic emails</b><small>Sent in your college's name — replies come to ${esc(S.college.email || S.college.adminEmail || 'your admission email')}.</small></div>
      <div class="ch-actions"><button class="btn ghost" type="button" data-a="test">🧪 Send me a test email</button></div></header>
      <p class="fb-status ${e.ready ? 'on' : 'off'}">${e.ready ? `🟢 Email is on${e.sender && e.sender.connected ? ' — sending from <b>your own Gmail</b>' : ''}` : '🔴 Email is not switched on yet — ask Yash InfoTech to connect the mailer.'}</p>
      <div class="fb-toggles">${[['enquiry', '🙏 Thank-you after an enquiry', 'Reference number, programme and what happens next'], ['application', '📝 Form received', 'Application number, fee due and the payment link'],
        ['admitted', '🎉 Admission confirmed', 'Receipt number and a link to download the receipt'], ['refund', '💸 Cancellation approved', 'Refund amount and the secure bank-details link']]
        .map(([k, t, d]) => `<label class="fb-tog"><input type="checkbox" data-auto="${k}" ${e.auto[k] ? 'checked' : ''}><span class="sw"></span><span><b>${t}</b><small>${d}</small></span></label>`).join('')}
        <div class="fb-tog fixed"><span class="sw on"></span><span><b>🔑 Login details for new team members</b><small>Always on: username + one-time password; they set their own password at first sign-in</small></span></div></div>
      <details class="fb-log" ${e.log.length ? '' : 'hidden'}><summary>📬 Recently sent (${e.log.length})</summary><table class="mini"><thead><tr><th>When</th><th>Email</th><th>To</th><th>Status</th></tr></thead><tbody>
        ${e.log.map((l) => `<tr><td>${when(l.at)}</td><td>${esc(KIND[l.kind] || l.kind)}</td><td>${esc(l.to_hint)}</td><td>${l.status === 'sent' ? '✅ sent' : `⚠ ${esc((l.error || 'failed').slice(0, 60))}`}</td></tr>`).join('')}</tbody></table></details></article>

    <article class="card" id="fbSender"><header class="ch"><div><b>📮 Send from your own Gmail <span class="pill">optional</span></b><small>By default emails go out through the portal's mailer with your college name. Connect your own Gmail and they come from your admission email address.</small></div></header>
      ${e.sender && e.sender.connected ? `<p class="fb-status on">🟢 Connected ${when(e.sender.at)} — emails go out from your Gmail. <button class="btn ghost xs" type="button" data-a="disconnect">Disconnect</button></p>` : `
      <ol class="fb-steps"><li><a class="btn ghost xs" href="/api/admin/mail-sender/script">⬇ Download your mailer script</a> (already filled with your email &amp; portal link)</li>
        <li>Sign in to the Gmail you want to send from → open <b>script.google.com</b> → <b>New project</b> → paste the script → <b>Save</b>.</li>
        <li><b>Deploy → New deployment → Web app</b>: Execute as <b>Me</b>, Who has access <b>Anyone</b> → Deploy → allow access.</li>
        <li>Paste the <b>Web app URL</b> here:<div class="fb-url"><input id="fbUrl" placeholder="https://script.google.com/macros/s/…/exec"><button class="btn primary xs" type="button" data-a="connect">Check &amp; connect</button></div></li></ol>
      <p class="muted small">Free Gmail can send about 100 emails a day; Google Workspace about 1,500.</p>`}</article>`;
  }
  const paintRing = () => { const r = $('.fb-ring', root); if (r) r.style.setProperty('--p', r.dataset.p); }; // CSSOM works under the strict CSP
  const goBtn = (w) => ({ profile: '<a class="btn ghost xs" href="/admin/profile">Open profile →</a>', team: '<button class="btn ghost xs" type="button" data-go="team">Add team →</button>', form: '<button class="btn ghost xs" type="button" data-go="#fbForm">Choose form →</button>',
    emails: '<button class="btn ghost xs" type="button" data-a="test">Send test →</button>', share: '<a class="btn ghost xs" href="/qr-poster.pdf" target="_blank" rel="noopener">QR poster →</a>' }[w] || '');

  // ---------- modal ----------
  function modal(title, body) {
    let m = $('#fbModal');
    if (!m) { m = document.createElement('div'); m.id = 'fbModal'; m.className = 'modal'; document.body.appendChild(m); m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-x]')) m.hidden = true; }); }
    m.innerHTML = `<div class="modal-box wide" role="dialog" aria-modal="true"><header class="modal-h"><b>${title}</b><button class="icon" data-x type="button" aria-label="Close">✕</button></header><div class="modal-b">${body}</div></div>`;
    m.hidden = false; return m;
  }

  // ---------- builder ----------
  function openBuilder(draft, info) {
    B = draft;
    const m = modal('🧩 Your registration form', `<div id="fbB"></div>`);
    const paint = () => {
      const nf = B.sections.reduce((a, s) => a + s.fields.length, 0);
      $('#fbB', m).innerHTML = `
        ${info ? `<p class="fb-found">✨ We read <b>${esc(B.source)}</b> and found <b>${info.fields} fields</b> in <b>${info.sections} sections</b>${info.matched ? ` — <b>${info.matched}</b> matched to standard fields` : ''}${info.docs ? ` and <b>${info.docs}</b> documents` : ''}. Check them, fix anything, then save.</p>` : ''}
        <div class="fb-locked"><span>🎓 Programme &amp; fee <small>always first</small></span>${B.sections.map((s, i) => `<span class="own">${i + 1}. ${esc(s.title)}</span>`).join('')}<span>📎 Documents</span><span>✍️ Declaration</span></div>
        ${B.sections.map((s, si) => `<section class="fb-sec" data-si="${si}"><div class="fb-sech"><input class="fb-st" value="${esc(s.title)}" maxlength="60" aria-label="Section title"><span class="muted small">${s.fields.length} fields</span>
            <button class="btn ghost xs" type="button" data-b="sup" ${si ? '' : 'disabled'}>↑</button><button class="btn ghost xs" type="button" data-b="sdown" ${si < B.sections.length - 1 ? '' : 'disabled'}>↓</button><button class="btn ghost xs danger" type="button" data-b="sdel">Delete section</button></div>
          <div class="fb-rows">${s.fields.map((f, fi) => `<div class="fb-row" data-fi="${fi}"><span class="fb-mv"><button type="button" data-b="up" ${fi ? '' : 'disabled'} aria-label="Move up">▲</button><button type="button" data-b="down" ${fi < s.fields.length - 1 ? '' : 'disabled'} aria-label="Move down">▼</button></span>
              <input class="fb-l" value="${esc(f.label)}" maxlength="120" aria-label="Field label">
              <select class="fb-t" aria-label="Field type">${(f.std ? ['std'] : []).concat(['text', 'long', 'select', 'date', 'email', 'tel', 'number', 'pin', 'aadhaar', 'check']).map((t) => `<option value="${t}" ${f.type === t ? 'selected' : ''}>${TYPE_LABEL[t]}</option>`).join('')}</select>
              <input class="fb-o" value="${esc((f.options || []).join(', '))}" placeholder="Options, comma separated" ${f.type === 'select' ? '' : 'hidden'} aria-label="Options">
              <label class="fb-r"><input type="checkbox" class="fb-req" ${f.req ? 'checked' : ''}> Required</label><button type="button" class="fb-del" data-b="del" aria-label="Remove field">✕</button></div>`).join('')}</div>
          <button class="btn ghost xs" type="button" data-b="add">＋ Add field</button></section>`).join('')}
        <button class="btn ghost" type="button" data-b="addsec">＋ Add section</button>
        <section class="fb-sec"><div class="fb-sech"><b>📎 Documents students upload</b><span class="muted small">Photo &amp; signature are always asked</span></div>
          <div class="fb-rows">${B.docs.map((d, di) => `<div class="fb-row" data-di="${di}"><input class="fb-dl" value="${esc(d.label)}" maxlength="80" aria-label="Document"><label class="fb-r"><input type="checkbox" class="fb-dr" ${d.req ? 'checked' : ''}> Required</label><button type="button" class="fb-del" data-b="ddel" aria-label="Remove document">✕</button></div>`).join('')}</div>
          <button class="btn ghost xs" type="button" data-b="dadd">＋ Add document</button></section>
        <div class="fb-save"><span class="muted small">${nf} fields · ${B.sections.length} sections</span><button class="btn ghost" type="button" data-b="draft">💾 Save without using yet</button><button class="btn primary" type="button" data-b="save">✅ Save &amp; use this form</button></div>`;
    };
    const sync = () => {
      $$('.fb-sec[data-si]', m).forEach((sec) => { const s = B.sections[+sec.dataset.si]; s.title = $('.fb-st', sec).value;
        $$('.fb-row', sec).forEach((r) => { const f = s.fields[+r.dataset.fi]; f.label = $('.fb-l', r).value; f.type = $('.fb-t', r).value; f.options = $('.fb-o', r).value.split(',').map((x) => x.trim()).filter(Boolean); f.req = $('.fb-req', r).checked; }); });
      $$('[data-di]', m).forEach((r) => { const d = B.docs[+r.dataset.di]; d.label = $('.fb-dl', r).value; d.req = $('.fb-dr', r).checked; });
    };
    paint();
    m.onchange = (e) => { if (e.target.classList.contains('fb-t')) { sync(); paint(); } };
    m.onclick = async (e) => {
      const b = e.target.closest('[data-b]'); if (!b) return; sync();
      const sec = b.closest('[data-si]'), si = sec ? +sec.dataset.si : -1, row = b.closest('[data-fi]'), fi = row ? +row.dataset.fi : -1, S2 = B.sections[si];
      const swap = (a, i, j) => { [a[i], a[j]] = [a[j], a[i]]; };
      switch (b.dataset.b) {
        case 'up': swap(S2.fields, fi, fi - 1); break; case 'down': swap(S2.fields, fi, fi + 1); break;
        case 'del': S2.fields.splice(fi, 1); break; case 'add': S2.fields.push({ k: '', label: 'New field', type: 'text', req: false }); break;
        case 'sup': swap(B.sections, si, si - 1); break; case 'sdown': swap(B.sections, si, si + 1); break;
        case 'sdel': if (!confirm(`Delete the section “${S2.title}” and its ${S2.fields.length} fields?`)) return; B.sections.splice(si, 1); break;
        case 'addsec': B.sections.push({ title: 'New section', fields: [{ k: '', label: 'New field', type: 'text', req: false }] }); break;
        case 'ddel': B.docs.splice(+b.closest('[data-di]').dataset.di, 1); break; case 'dadd': B.docs.push({ label: 'New document', req: false }); break;
        case 'save': case 'draft': {
          const j = await api('/api/admin/form', { method: 'PUT', body: JSON.stringify({ ...B, active: b.dataset.b === 'save' }) });
          if (j.error) return toast(j.error); m.hidden = true; toast(b.dataset.b === 'save' ? '✅ Saved — students now fill your form' : '💾 Saved (standard form still in use)'); load(); return;
        }
        default: return;
      }
      paint();
    };
  }
  async function preview() {
    const j = await api('/api/admin/form/preview'); if (!j.ok) return;
    const ctl = (f) => (f.type === 'check' ? `<label class="pv-chk"><input type="checkbox" disabled> ${esc(f.label)}</label>` : `<label class="pv-f ${f.long ? 'full' : ''}">${esc(f.label)}${f.req ? ' <i>*</i>' : ''}${f.long ? '<textarea disabled rows="2"></textarea>' : ['select', 'programme', 'branch'].includes(f.type) ? `<select disabled><option>${esc((f.options || ['Choose…'])[0])}${f.options && f.options.length > 1 ? ' …' : ''}</option></select>` : `<input disabled placeholder="${esc(TYPE_LABEL[f.type] || '')}">`}</label>`);
    modal(`👁 Preview — ${j.custom ? 'your own form' : 'standard form'}`, `<div class="pv">${j.sections.map((s, i) => `<section><h4><span>${i + 1}</span> ${esc(s.icon || '')} ${esc(s.title)}</h4>${s.docs ? `<div class="pv-docs">${j.docs.map((d) => `<span>📎 ${esc(d.label)}${d.req ? ' *' : ''}</span>`).join('')}</div>` : `<div class="pv-g">${s.fields.map((f) => (f.type === 'h' ? `<h5>${esc(f.label)}</h5>` : ctl(f))).join('')}</div>`}</section>`).join('')}</div>`);
  }

  // ---------- events ----------
  root.addEventListener('change', async (e) => {
    if (e.target.id === 'fbFile') {
      const file = e.target.files[0]; if (!file) return; if (file.size > 6 * 1024 * 1024) return toast('The file is larger than 6 MB.');
      toast('📖 Reading your form…');
      const j = await api('/api/admin/form/parse?name=' + encodeURIComponent(file.name), { method: 'POST', body: file, headers: { 'Content-Type': file.type || 'application/octet-stream' } });
      e.target.value = ''; if (j.error) return toast(j.error);
      openBuilder({ source: j.source, sections: j.sections, docs: j.docs }, j.stats);
    }
    const t = e.target.closest('[data-auto]');
    if (t) { const v = Object.fromEntries($$('[data-auto]', root).map((x) => [x.dataset.auto, x.checked])); const j = await api('/api/admin/email-auto', { method: 'PUT', body: JSON.stringify(v) }); toast(j.ok ? '💾 Saved' : j.error); }
  });
  root.addEventListener('click', async (e) => {
    const g = e.target.closest('[data-go]'); if (g) { const to = g.dataset.go; if (to.startsWith('#')) $(to).scrollIntoView({ behavior: 'smooth' }); else { const tb = document.querySelector(`.tab[data-tab=${to}]`); if (tb) tb.click(); } return; }
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'edit') { const j = await api('/api/admin/form'); if (j.custom) openBuilder({ source: j.custom.source, sections: j.custom.sections.map((s) => ({ ...s, fields: s.fields.map((f) => ({ ...f, std: f.type === 'std' })) })), docs: j.custom.docs.filter((d) => !['photo', 'signature'].includes(d.k)) }); return; }
    if (act === 'scratch') return openBuilder({ source: 'Built by hand', sections: [{ title: 'Student details', fields: [{ k: 'full_name', label: 'Full name of the student', type: 'text', req: true }, { k: 'dob', label: 'Date of birth', type: 'std', std: true, req: true }, { k: 'email', label: 'Email', type: 'std', std: true, req: true }] }], docs: [] });
    if (act === 'std' || act === 'own') { if (act === 'std' && !confirm('Switch back to the standard form? Your own form stays saved — you can switch back anytime.')) return; const j = await api('/api/admin/form/use', { method: 'POST', body: JSON.stringify({ mode: act === 'own' ? 'custom' : 'standard' }) }); toast(j.ok ? (act === 'own' ? '✅ Students now fill your form' : '↩ Standard form in use') : j.error); load(); return; }
    if (act === 'preview') return preview();
    if (act === 'test') { a.disabled = true; const j = await api('/api/admin/email-test', { method: 'POST' }); a.disabled = false; toast(j.ok ? `🧪 Test email sent to ${j.to} — check your inbox` : `⚠ ${j.error}`); load(); return; }
    if (act === 'connect') { const j = await api('/api/admin/mail-sender', { method: 'PUT', body: JSON.stringify({ url: $('#fbUrl').value.trim() }) }); toast(j.ok ? '🟢 Connected — emails now go from your Gmail' : j.error); if (j.ok) load(); return; }
    if (act === 'disconnect') { if (!confirm('Stop sending from your own Gmail?')) return; await api('/api/admin/mail-sender', { method: 'DELETE' }); toast('Disconnected'); load(); }
  });
  const tab = document.querySelector('.tab[data-tab=setup]'); if (tab) tab.addEventListener('click', load);
  if (tab && /setup/.test(location.hash)) tab.click();
})();
