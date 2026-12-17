// ➕ Add students — upload Excel / CSV / PDF with a preview, or add one student. Used by the admin and by counsellors.
// Nothing is saved until "Import" is pressed; repeat entries (same mobile, alternate mobile or email) are never created.
(() => {
  const B = () => window.__b || '';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = (m) => { const t = $('#toast'); if (!t) return alert(m); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3800); };
  const api = (url, opts = {}) => fetch(B() + url, { ...opts, headers: { 'X-Requested-With': 'fetch', ...(opts.json !== false ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) } })
    .then(async (r) => { if (r.status === 401) { location.href = B() + '/admin/login'; throw new Error('auth'); } const j = await r.json().catch(() => ({})); return { status: r.status, ok: r.ok, ...j }; });
  let CFG = null, OPTS = {}, ROWS = [], FILE = null;
  async function config() {
    if (CFG) return CFG;
    const c = await fetch(B() + '/api/config').then((r) => r.json());
    CFG = { levels: c.levels || {}, cities: c.cities || [] };
    return CFG;
  }
  const progsOf = (lv) => (CFG.levels[lv] || []);
  function fillCourse(form) {
    const lv = form.level.value, ps = progsOf(lv);
    const keep = form.programme.value;
    form.programme.innerHTML = `<option value="">${lv ? 'Choose…' : '—'}</option>` + ps.map((p) => `<option ${p.name === keep ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
    fillBranch(form);
  }
  function fillBranch(form) {
    const p = progsOf(form.level.value).find((x) => x.name === form.programme.value), br = (p && p.branches) || [];
    form.branch.innerHTML = br.length === 1 ? `<option selected>${esc(br[0])}</option>` : br.length ? '<option value="">Choose branch…</option>' + br.map((b) => `<option>${esc(b)}</option>`).join('') : '<option value="">— not needed —</option>';
    form.branch.disabled = !br.length;
  }
  const counsellorSelect = () => OPTS.counsellors && OPTS.counsellors.length
    ? `<label>Assign to counsellor <small class="muted">(optional)</small><select name="counsellor_id"><option value="">— Not assigned —</option>${OPTS.counsellors.map((u) => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></label>` : '';

  function shell() {
    if ($('#ldModal')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="ldModal" hidden><div class="modal-box wide ld-box" role="dialog" aria-modal="true" aria-labelledby="ldTitle">
      <header class="modal-h"><b id="ldTitle">➕ Add students</b><button class="icon" data-close type="button" aria-label="Close">✕</button></header>
      <div class="modal-b">
        <div class="ld-tabs" role="tablist"><button type="button" class="on" data-ldtab="file" role="tab">📤 Upload a file</button><button type="button" data-ldtab="one" role="tab">➕ Add one student</button></div>
        <div id="ldFile"></div><div id="ldOne" hidden></div>
      </div></div></div>`);
    const m = $('#ldModal');
    m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) close(); const t = e.target.closest('[data-ldtab]'); if (t) tab(t.dataset.ldtab); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !m.hidden) close(); });
  }
  function close() { $('#ldModal').hidden = true; document.body.style.overflow = ''; if (OPTS.onDone && OPTS.changed) OPTS.onDone(); OPTS.changed = false; }
  function tab(t) {
    document.querySelectorAll('[data-ldtab]').forEach((b) => { b.classList.toggle('on', b.dataset.ldtab === t); b.setAttribute('aria-selected', b.dataset.ldtab === t); });
    $('#ldFile').hidden = t !== 'file'; $('#ldOne').hidden = t !== 'one';
  }

  // ---------- upload: choose → check → import ----------
  function renderUpload(root) {
    root.innerHTML = `<div class="ld-up">
      <div class="ld-steps"><span class="on">① Choose file</span><span>② Check</span><span>③ Import</span></div>
      <label class="drop" data-drop><input type="file" accept=".xlsx,.csv,.pdf" hidden data-file>
        <span class="drop-ic">📄</span><b>Drop the Excel, CSV or PDF here</b><small>or tap to choose · up to 1000 students · max 5 MB</small><span class="drop-name" data-name></span></label>
      <p class="small muted ld-tip">Any Excel / CSV list works: the file only needs a <b>Name</b> and a <b>Mobile</b> column (column names and order don't matter). If the list has no programme or city, choose them below for the whole list. Optional columns: Email, Alternate Mobile, City, Programme, Branch, Parent, Address, PIN, School, Marks. Need a starting point? <a data-tpl href="${B()}/api/leads/template.xlsx">⬇ Excel template</a>. A PDF works when it lists one student per line with a 10-digit mobile number; scanned (photo) PDFs cannot be read. Programme can also be changed later from each student's ✏️ Edit details.</p>
      <form class="ld-def tform" data-def>
        <div class="tf-row"><label>🏷 Source of this data <small class="muted">(optional)</small><input name="source" maxlength="80" placeholder="e.g. School fair – Modern College"></label>
          <label>📍 Location <small class="muted">(used as city if missing)</small><input name="location" maxlength="80" placeholder="e.g. Shivajinagar, Pune"></label></div>
        <div class="tf-row three"><label>Default level<select name="level"><option value="">—</option><option>UG</option><option>PG</option></select></label>
          <label>Programme for this list <small class="muted">(used where the file has none)</small><select name="programme"><option value="">—</option></select></label>
          <label>Default branch<select name="branch"><option value="">—</option></select></label></div>
        ${counsellorSelect() ? `<div class="tf-row">${counsellorSelect()}<span></span></div>` : ''}
        <label class="chk" ${window.__noStudentMsgs ? 'hidden' : ''}><input type="checkbox" name="sms"> Send confirmation message (SMS / WhatsApp + email) to every new student <small class="muted">— leave off for big lists: emails count against the daily limit that admin login codes also use</small></label>
      </form>
      <button class="btn primary wide" type="button" data-check disabled>Check the file</button>
      <div data-out></div></div>`;
    const drop = $('[data-drop]', root), inp = $('[data-file]', root), def = $('[data-def]', root);
    def.level.addEventListener('change', () => { fillCourse(def); });
    def.programme.addEventListener('change', () => fillBranch(def));
    fillCourse(def); def.programme.insertAdjacentHTML('afterbegin', '');
    const pick = (f) => {
      if (!f) return; if (!/\.(xlsx|csv|pdf)$/i.test(f.name)) { toast('Please choose an Excel (.xlsx), CSV or PDF file.'); return; }
      if (f.size > 5 * 1048576) { toast('That file is larger than 5 MB. Please split it.'); return; }
      FILE = f; $('[data-name]', root).textContent = `✓ ${f.name} (${Math.ceil(f.size / 1024)} KB)`; drop.classList.add('has'); $('[data-check]', root).disabled = false; $('[data-out]', root).innerHTML = '';
      step(root, 1);
    };
    inp.addEventListener('change', () => pick(inp.files[0]));
    ['dragover', 'dragenter'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => pick(e.dataTransfer.files[0]));
    $('[data-check]', root).addEventListener('click', () => check(root));
  }
  const step = (root, n) => root.querySelectorAll('.ld-steps span').forEach((s, i) => { s.classList.toggle('on', i === n - 1); s.classList.toggle('done', i < n - 1); });
  async function check(root) {
    const btn = $('[data-check]', root), def = $('[data-def]', root);
    btn.disabled = true; btn.textContent = '⏳ Reading the file…';
    const q = new URLSearchParams({ name: FILE.name, source: def.source.value, location: def.location.value, level: def.level.value, programme: def.programme.value, branch: def.branch.value });
    const j = await api(`/api/leads/preview?${q}`, { method: 'POST', body: FILE, json: false, headers: { 'Content-Type': 'application/octet-stream' } }).catch(() => ({ error: 'Network problem — please try again.' }));
    btn.disabled = false; btn.textContent = '🔁 Check again';
    if (!j.rows) { $('[data-out]', root).innerHTML = `<p class="ld-err">⚠ ${esc(j.error || 'Could not read the file.')}</p>`; return; }
    ROWS = j.rows; step(root, 2); preview(root, j.counts);
  }
  function preview(root, c, filter = 'all') {
    const shown = ROWS.filter((r) => filter === 'all' || r.state === filter);
    const icon = { ready: '✅', duplicate: '👯', error: '⚠️' };
    $('[data-out]', root).innerHTML = `<div class="ld-sum">
        <button type="button" data-f="all" class="${filter === 'all' ? 'on' : ''}">All <b>${c.total}</b></button>
        <button type="button" data-f="ready" class="ok ${filter === 'ready' ? 'on' : ''}">✅ Ready <b>${c.ready}</b></button>
        <button type="button" data-f="duplicate" class="dup ${filter === 'duplicate' ? 'on' : ''}">👯 Already exist <b>${c.duplicate}</b></button>
        <button type="button" data-f="error" class="bad ${filter === 'error' ? 'on' : ''}">⚠️ Need fixing <b>${c.error}</b></button></div>
      <div class="ld-table"><table><thead><tr><th>Line</th><th>Student</th><th>Mobile</th><th>Programme</th><th>City</th><th>Result</th></tr></thead><tbody>
        ${shown.map((r) => `<tr class="st-${r.state}"><td>${r.line}</td><td><b>${esc(r.student_name || '—')}</b>${r.email ? `<small>${esc(r.email)}</small>` : ''}</td><td>${esc(r.mobile || '—')}${r.alt_mobile ? `<small>Alt: ${esc(r.alt_mobile)}</small>` : ''}</td>
          <td>${esc(r.programme || '—')}${r.branch ? `<small>${esc(r.branch)}</small>` : ''}</td><td>${esc(r.city || r.data_location || '—')}</td>
          <td>${icon[r.state]} ${r.state === 'ready' ? 'Ready' : esc(r.dup || (r.problems || []).join(' · '))}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Nothing here.</td></tr>'}
      </tbody></table></div>
      <div class="ld-go"><p class="small muted">${c.ready ? `Only the <b>${c.ready}</b> ready ${c.ready === 1 ? 'student is' : 'students are'} imported.` : 'No new students to import.'} ${c.duplicate ? 'Students who already exist are skipped — no double entries.' : ''} ${c.error ? fixHint() : ''}</p>
        <button class="btn primary" type="button" data-import ${c.ready ? '' : 'disabled'}>⬆ Import ${c.ready} ${c.ready === 1 ? 'student' : 'students'}</button></div>`;
    $('.ld-sum', root).addEventListener('click', (e) => { const b = e.target.closest('[data-f]'); if (b) preview(root, c, b.dataset.f); });
    $('[data-import]', root).addEventListener('click', () => doImport(root));
  }
  // tell people exactly what to do: most problems are fixed above without touching the file
  function fixHint() {
    const p = ROWS.filter((r) => r.state === 'error').flatMap((r) => r.problems || []).join(' ').toLowerCase();
    const tips = [];
    if (/programme|branch/.test(p)) tips.push('choose the <b>Programme for this list</b> (and branch) above');
    if (/city/.test(p)) tips.push('type a <b>Location</b> above (it is used as the city)');
    return tips.length ? `To add the ⚠️ rows: ${tips.join(' and ')}, then press <b>🔁 Check again</b>. Other problems (e.g. a wrong mobile number) need fixing in the file.` : 'Fix the ⚠️ rows in your file and upload it again to add them.';
  }
  async function doImport(root) {
    const btn = $('[data-import]', root), def = $('[data-def]', root);
    const rows = ROWS.filter((r) => r.state === 'ready');
    btn.disabled = true; btn.textContent = `⏳ Importing ${rows.length}…`;
    const j = await api('/api/leads/import', { method: 'POST', body: JSON.stringify({ rows, file: FILE.name, sms: def.sms.checked, counsellor_id: def.counsellor_id ? def.counsellor_id.value : '' }) }).catch(() => ({ error: 'Network problem — check the Enquiries list before uploading again.' }));
    if (!j.ok) { btn.disabled = false; btn.textContent = 'Try again'; toast(j.error || 'Import failed'); return; }
    OPTS.changed = true; step(root, 3); if (OPTS.mountDone) OPTS.mountDone();
    const list = (arr, f) => arr.map((x) => `<li>Line ${x.line} · <b>${esc(x.name || '')}</b> ${f(x)}</li>`).join('');
    $('[data-out]', root).innerHTML = `<div class="ld-done"><div class="ld-big">🎉</div><b>${j.added.length} ${j.added.length === 1 ? 'student' : 'students'} added</b>
      <p class="small muted">${j.duplicates.length ? `${j.duplicates.length} skipped as already registered. ` : ''}${j.errors.length ? `${j.errors.length} could not be added.` : ''}</p>
      ${j.added.length ? `<details open><summary>✅ Added (${j.added.length})</summary><ul>${list(j.added, (x) => `<code>${esc(x.ref)}</code>`)}</ul></details>` : ''}
      ${j.duplicates.length ? `<details><summary>👯 Skipped (${j.duplicates.length})</summary><ul>${list(j.duplicates, (x) => `— ${esc(x.owner)}`)}</ul></details>` : ''}
      ${j.errors.length ? `<details><summary>⚠️ Not added (${j.errors.length})</summary><ul>${list(j.errors, (x) => `— ${esc(x.problems.join(' · '))}`)}</ul></details>` : ''}
      <div class="ld-btns"><button class="btn ghost" type="button" data-again>📤 Upload another file</button><button class="btn primary" type="button" data-close>Done</button></div></div>`;
    $('[data-again]', root).addEventListener('click', () => { FILE = null; ROWS = []; renderUpload(root); });
    toast(`✅ ${j.added.length} added${j.duplicates.length ? ` · ${j.duplicates.length} already existed` : ''}`);
  }

  // ---------- add one student (admin) ----------
  function renderOne(root) {
    root.innerHTML = `<form class="tform ld-one" novalidate autocomplete="off">
      <div class="tf-row"><label>Student name *<input name="student_name" maxlength="80" placeholder="e.g. Aarya Sharma"></label>
        <label>Mobile *<input name="mobile" inputmode="numeric" maxlength="13" placeholder="10-digit mobile"></label></div>
      <div class="tf-row"><label>Alternate mobile<input name="alt_mobile" inputmode="numeric" maxlength="13" placeholder="optional"></label>
        <label>Email<input name="email" type="email" maxlength="120" placeholder="optional"></label></div>
      <div class="tf-row"><label>City / District *<input name="city" list="ldCities" maxlength="60" placeholder="e.g. Pune"></label>
        <label>Status<select name="status">${['New', 'Contacted', 'Interested', 'Counselling Done'].map((s) => `<option>${s}</option>`).join('')}</select></label></div>
      <datalist id="ldCities">${CFG.cities.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
      <div class="tf-row three"><label>Level *<select name="level"><option>UG</option><option>PG</option></select></label>
        <label>Programme *<select name="programme"></select></label><label>Branch<select name="branch"></select></label></div>
      <details class="ld-more"><summary>More details <small class="muted">(optional — parent, address, school, marks)</small></summary>
        <div class="tf-row"><label>Parent / guardian name<input name="guardian_name" maxlength="80"></label><label>Parent mobile<input name="guardian_mobile" inputmode="numeric" maxlength="13"></label></div>
        <label>Address<textarea name="address" rows="2" maxlength="300"></textarea></label>
        <div class="tf-row three"><label>PIN code<input name="pincode" inputmode="numeric" maxlength="6"></label><label>School / college<input name="school" maxlength="120"></label><label>Marks<input name="marks" maxlength="20" placeholder="e.g. 78% or 8.2 CGPA"></label></div>
      </details>
      <div class="tf-row"><label>Source <small class="muted">(optional)</small><input name="data_source" maxlength="80" placeholder="e.g. Walk-in"></label><label>Notes<input name="notes" maxlength="500"></label></div>
      ${counsellorSelect() ? `<div class="tf-row">${counsellorSelect()}<span></span></div>` : ''}
      <label class="chk"><input type="checkbox" name="sendSms"> Send confirmation message to the student</label>
      <button class="btn primary wide" type="submit">Add student</button><p class="ld-err" data-msg role="alert" hidden></p></form>`;
    const f = $('form', root);
    f.level.addEventListener('change', () => fillCourse(f)); f.programme.addEventListener('change', () => fillBranch(f)); fillCourse(f);
    f.querySelectorAll('[inputmode=numeric]').forEach((i) => i.addEventListener('input', () => { i.value = i.value.replace(/[^\d+]/g, ''); }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      f.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
      const body = Object.fromEntries(new FormData(f)); body.sendSms = f.sendSms.checked;
      const msg = $('[data-msg]', root), btn = f.querySelector('[type=submit]'); msg.hidden = true; btn.disabled = true;
      const j = await api('/api/leads/one', { method: 'POST', body: JSON.stringify(body) }).catch(() => ({ error: 'Network problem — please try again.' }));
      btn.disabled = false;
      if (j.ok) { OPTS.changed = true; toast(`✅ Added ${j.row.student_name} · ${j.row.ref_no}`); f.reset(); fillCourse(f); f.student_name.focus(); return; }
      msg.hidden = false; msg.innerHTML = `⚠ ${esc(j.error || 'Could not add')}${j.id && window.StudentPanel ? ` <button class="btn xs ghost" type="button" data-open="${j.id}">Open ${esc(j.ref)}</button>` : ''}`;
      const o = msg.querySelector('[data-open]'); if (o) o.addEventListener('click', () => { close(); window.StudentPanel.open(+o.dataset.open, { onChange: OPTS.onDone }); });
      for (const [k, v] of Object.entries(j.fields || {})) { const el = f.elements[k === 'course' ? 'programme' : k]; if (el) { el.classList.add('bad'); el.title = v; } if (k === 'course' || /guardian|address|pincode|school|marks/.test(k)) $('.ld-more', root).open = /guardian|address|pincode|school|marks/.test(k) || $('.ld-more', root).open; }
      if (j.fields) msg.innerHTML += `<ul>${Object.values(j.fields).map((v) => `<li>${esc(v)}</li>`).join('')}</ul>`;
    });
  }

  async function open(opts = {}) {
    OPTS = { ...opts, changed: false };
    await config(); shell();
    renderUpload($('#ldFile')); if (opts.oneTab !== false) renderOne($('#ldOne'));
    document.querySelector('[data-ldtab=one]').hidden = opts.oneTab === false;
    tab(opts.tab || 'file'); $('#ldModal').hidden = false; document.body.style.overflow = 'hidden';
  }
  // counsellors: the upload area lives right on their workspace page
  async function mount(root, opts = {}) {
    OPTS = { counsellors: opts.counsellors, mountDone: opts.onDone, changed: false }; await config(); renderUpload(root);
    root.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) { FILE = null; ROWS = []; renderUpload(root); } });
  }
  window.LeadImport = { open, mount };
})();
