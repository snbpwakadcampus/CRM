// Student panel — one place to see everything about a student and act on it (admin, counsellors and callers):
// timeline, WhatsApp / email templates, admission form link + payments, duplicates.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const api = (url, opts = {}) => fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch', ...(opts.headers || {}) } })
    .then(async (r) => { if (r.status === 401) { location.href = (window.__b || '') + '/admin/login'; throw new Error('auth'); } const j = await r.json().catch(() => ({})); return { ok: r.ok, ...j }; });
  const fmt = (iso) => new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const toast = (m) => { const t = $('#toast'); if (!t) return alert(m); t.textContent = m; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 3200); };

  // 🔥 hot / 🌤 warm / ❄ cold — from status, calls and admission progress
  function leadScore(r) {
    if (!r) return null;
    let s = { New: 25, Contacted: 35, Interested: 65, 'Counselling Done': 75, 'Form Sent': 80, Applied: 90, Admitted: 100, 'Not Interested': 0 }[r.status] ?? 20;
    if (r.last_call_outcome === 'Connected') s += 5;
    if (['Not picked', 'Switched off', 'Not reachable', 'Busy'].includes(r.last_call_outcome)) s -= Math.min(15, 5 * (r.call_count || 1));
    if (r.last_call_outcome === 'Wrong number') s = 0;
    if (r.app_status === 'Form opened') s += 5; if (r.app_status === 'Payment submitted') s += 5;
    if (r.created_at && Date.now() - new Date(r.created_at) < 3 * 864e5 && r.status === 'New') s += 15; // fresh enquiry: call it while it is warm
    s = Math.max(0, Math.min(100, s));
    return { n: s, label: r.status === 'Admitted' ? '🎉 Admitted' : s >= 65 ? '🔥 Hot' : s >= 35 ? '🌤 Warm' : '❄ Cold', cls: r.status === 'Admitted' ? 'adm' : s >= 65 ? 'hot' : s >= 35 ? 'warm' : 'cold' };
  }
  window.leadScore = leadScore;
  window.leadChip = (r) => { const l = leadScore(r); return l ? `<span class="lead ${l.cls}" title="Lead score ${l.n}/100">${l.label}</span>` : ''; };

  const TPL = [
    ['intro', '👋 Introduction', 'Admissions at Yash InfoTech', 'Hello {first}, I am {me} from the Admission Office, Yash InfoTech (Yash InfoTech), Pune. Thank you for your enquiry for {programme} (Ref: {ref}). I will guide you through programmes, fees, hostel and admission. Please reply here with any question.'],
    ['missed', '📞 Missed call', 'We tried to reach you', 'Hello {first}, I tried calling you about your admission enquiry for {programme} at Yash InfoTech, Pune. Please tell me a convenient time to call, or reply here with your questions. – {me}, Yash InfoTech Admissions'],
    ['details', '📚 Programme & fees', 'Programme and fee details – {programme}', 'Hello {first}, here are the details for {programme} at Yash InfoTech, Pune:\n• Annual tuition fee ({feeYear}): {fee}\n• Hostel, scholarships and education loans: our team will guide you\n• Programmes:  I book a free counselling session or campus visit for you? – {me}'],
    ['visit', '🏫 Campus visit', 'Visit the Yash InfoTech campus', 'Hello {first}, you are welcome to visit our campus at Pune, Charholi Bk., Lohegaon, Pune (Mon–Sat, 10 am – 5 pm). Tell me a day and I will arrange a campus tour and counselling for {programme}. – {me}'],
    ['form', '🎓 Admission form', 'Your Yash InfoTech admission form – {programme}', 'Hello {first}, congratulations on taking the next step! Please fill your admission form for {programme} here:\n{link}\nIt takes about 10 minutes — keep your marksheets and a photo ready. You can pay the admission fee online / UPI / bank transfer after submitting. – {me}, Yash InfoTech Admissions'],
    ['fee', '💳 Fee reminder', 'Admission fee reminder', 'Hello {first}, this is a gentle reminder to complete your admission fee payment for {programme}, to confirm your seat. Pay here (UPI / bank / online): {link}\nNeed help? Reply here. – {me}'],
    ['docs', '📄 Documents', 'Documents for your admission', 'Hello {first}, please keep these ready for admission: Class X & XII marksheets, leaving certificate, Aadhaar card, passport-size photos, entrance scorecard (if any) and caste / income certificate (if applicable). You can also upload them in your admission form: {link} – {me}'],
    ['welcome', '🎉 Welcome', 'Welcome to Yash InfoTech!', 'Dear {first}, congratulations and welcome to the Yash InfoTech family! Your admission for {programme} is confirmed. Our team will share the orientation and next steps soon. – {me}, Admission Office'],
  ];

  const STC = { New: 's-new', Contacted: 's-contacted', Interested: 's-interested', 'Counselling Done': 's-counsel', 'Form Sent': 's-form', Applied: 's-applied', Admitted: 's-admitted', 'Not Interested': 's-no' };
  let S = null, OPTS = {}, mode = null;
  function shell() {
    if ($('#spModal')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="spModal" hidden><div class="modal-box wide sp-box">
      <header class="modal-h"><div class="sp-head" id="spHead"></div><button class="icon" data-close type="button" aria-label="Close">✕</button></header>
      <div class="modal-b sp-body"><div id="spDup"></div>
        <div class="sp-next" id="spNext" hidden></div>
        <div class="sp-actions">
          <button class="btn call" data-act="dial-phone" type="button" title="Phone call from your mobile">📞 Call</button>
          <button class="btn wa" data-act="dial-wa" type="button" title="Opens WhatsApp — tap the call icon there">📲 WhatsApp call</button>
          <button class="btn ghost" data-act="whatsapp" type="button">💬 WhatsApp message</button><button class="btn ghost" data-act="email" type="button">✉️ Email</button>
          <button class="btn primary" data-act="form" type="button">🎓 Admission form</button><button class="btn ghost" data-act="log" type="button">✍️ Log call</button><button class="btn ghost" data-act="note" type="button">📝 Note</button>
          <button class="btn ghost" data-act="edit" type="button">✏️ Edit details</button><button class="btn ghost" data-act="rec" type="button">🎙 Call recording</button></div>
        <div class="sp-alt" id="spAlt" hidden></div>
        <div class="sp-pane" id="spEdit" hidden></div>
        <div class="sp-pane" id="spRec" hidden></div>
        <div class="sp-pane" id="spCall" hidden>
          <b>✍️ How did the call go?</b> <span class="small muted" id="spCallVia"></span>
          <div class="chips-o" id="spOut"></div>
          <div class="two"><label class="lab">Status after the call<select id="spSt"></select></label>
            <label class="lab">Next follow-up<input type="date" id="spNextDate"><span class="qd"><button type="button" data-d="1">Tomorrow</button><button type="button" data-d="3">3 days</button><button type="button" data-d="7">1 week</button><button type="button" data-d="">None</button></span></label></div>
          <label class="lab">What did the student say? <textarea id="spFb" rows="2" maxlength="600" placeholder="e.g. Interested in AI & DS, will visit on Saturday with father"></textarea></label>
          <div class="sp-row"><span></span><button class="btn primary" id="spCallSave" type="button">Save call result</button></div>
        </div>
        <div class="sp-pane" id="spCompose" hidden>
          <div class="tpl" id="spTpl"></div>
          <label class="lab" id="spSubjWrap">Subject<input id="spSubj" maxlength="140"></label>
          <label class="lab"><span id="spMsgLabel">Message</span><textarea id="spMsg" rows="6" maxlength="1500"></textarea></label>
          <div class="sp-row"><small class="muted" id="spHint"></small><button class="btn primary" id="spSend" type="button">Send</button></div>
        </div>
        <div class="sp-pane" id="spForm" hidden></div>
        <div class="sp-pane" id="spNote" hidden><label class="lab">Add a note to the timeline<textarea id="spNoteTxt" rows="2" maxlength="400" placeholder="e.g. Father will visit on Saturday with documents"></textarea></label><div class="sp-row"><span></span><button class="btn primary" id="spNoteSave" type="button">Save note</button></div></div>
        <div class="sp-apps" id="spApps"></div>
        <div class="sp-recs" id="spRecs" hidden></div>
        <div><b class="small">🕑 Timeline</b><ol class="tl" id="spTl"></ol></div>
      </div></div></div>`);
    const m = $('#spModal');
    m.addEventListener('click', onClick);
    $('#spTpl').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) useTpl(b.dataset.t); });
    $('#spSend').addEventListener('click', send);
    $('#spOut').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('#spOut').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); CALL.outcome = b.dataset.o;
      if (['Not picked', 'Busy', 'Switched off', 'Not reachable', 'Call back later'].includes(b.dataset.o) && !$('#spNextDate').value) $('#spNextDate').value = plusDays(1); });
    $('#spCall').addEventListener('click', (e) => { const b = e.target.closest('.qd button'); if (b) $('#spNextDate').value = b.dataset.d ? plusDays(+b.dataset.d) : ''; });
    $('#spCallSave').addEventListener('click', async () => {
      if (!CALL.outcome) return toast('Choose how the call went');
      const j = await api(`/api/student/${S.row.id}/call`, { method: 'POST', body: JSON.stringify({ outcome: CALL.outcome, channel: CALL.channel, status: $('#spSt').value, next_action_date: $('#spNextDate').value, feedback: $('#spFb').value }) });
      if (!j.ok) return toast(j.error || 'Could not save'); toast('✅ Call result saved'); showPane(null); await reload();
      if (CALL.outcome === 'Connected' && confirm('Call saved. Do you want to attach the call recording now?')) { renderRecPane(); showPane('spRec'); }
    });
    $('#spNoteSave').addEventListener('click', async () => {
      const j = await api(`/api/student/${S.row.id}/note`, { method: 'POST', body: JSON.stringify({ text: $('#spNoteTxt').value }) });
      if (!j.ok) return toast(j.error || 'Could not save'); $('#spNoteTxt').value = ''; toast('Note saved'); reload();
    });
  }
  const vars = () => {
    const r = S.row, open = S.apps.find((a) => !['Cancelled'].includes(a.status));
    return { first: String(r.student_name).split(' ')[0], programme: r.course, ref: r.ref_no, me: S.me.name, fee: S.fee ? inr(S.fee) : 'as per the fee structure', feeYear: S.feeYear,
      link: open && open.link ? open.link : '[admission form link — create it with 🎓 Admission form]' };
  };
  const fill = (t) => t.replace(/\{(\w+)\}/g, (_, k) => vars()[k] ?? '');
  function useTpl(key) {
    const t = TPL.find((x) => x[0] === key); if (!t) return;
    $('#spTpl').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === key));
    $('#spSubj').value = fill(t[2]); $('#spMsg').value = fill(t[3]); $('#spMsg').dataset.tpl = key;
  }
  const CALL = { outcome: null, channel: 'call' };
  const plusDays = (n) => new Date(Date.now() + 5.5 * 3600e3 + n * 864e5).toISOString().slice(0, 10);
  function openCallLog(channel) {
    CALL.outcome = null; CALL.channel = channel;
    $('#spCallVia').textContent = channel === 'whatsapp' ? 'via WhatsApp call' : 'via phone';
    $('#spOut').innerHTML = (S.outcomes || []).map((o) => `<button type="button" data-o="${esc(o)}">${{ Connected: '✅', 'Not picked': '📵', Busy: '⏳', 'Switched off': '📴', 'Not reachable': '🚫', 'Wrong number': '❌', 'Call back later': '🔁' }[o] || '•'} ${esc(o)}</button>`).join('');
    $('#spSt').innerHTML = (S.statuses || []).map((x) => `<option ${x === S.row.status ? 'selected' : ''}>${esc(x)}</option>`).join('');
    $('#spNextDate').value = ''; $('#spFb').value = '';
    showPane('spCall');
  }
  // 👉 the one most useful next action for this student
  function nextStep() {
    const r = S.row, open = S.apps.find((a) => !['Cancelled'].includes(a.status)), t = plusDays(0);
    const due = r.next_action_date && r.next_action_date <= t && !['Admitted', 'Not Interested'].includes(r.status) ? (r.next_action_date < t ? '⏰ Follow-up overdue · ' : '⏰ Follow-up due today · ') : '';
    if (r.status === 'Not Interested') return null;
    if (r.status === 'Admitted') return ['🎉', 'Admission confirmed — send a welcome message', 'wa:welcome'];
    if (open && open.payments.some((p) => p.status === 'Pending verification')) return ['💳', S.me.role === 'admin' ? 'Payment submitted — verify it in the Admissions tab' : 'Payment submitted — the admin will verify it', null];
    if (open && open.submitted_at && open.paid < open.fee) return ['💳', due + 'Form submitted — remind about the admission fee', 'wa:fee'];
    if (open && !open.submitted_at) return ['⏰', due + `Form ${open.status === 'Opened' ? 'opened but not submitted' : 'sent'} — remind the student to fill it`, 'wa:form'];
    if (['Interested', 'Counselling Done', 'Form Sent'].includes(r.status)) return ['🎓', due + 'Student is interested — send the admission form', 'form'];
    if (['Not picked', 'Switched off', 'Not reachable', 'Busy'].includes(r.last_call_outcome)) return ['📵', due + `Last call: ${r.last_call_outcome} — try again or send a WhatsApp`, 'wa:missed'];
    if (!r.call_count) return ['📞', due + 'Not called yet — call the student now', 'dial-phone'];
    return ['📚', due + 'Share programme & fee details', 'wa:details'];
  }
  function renderNext() {
    const n = nextStep(), el = $('#spNext');
    if (!n) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = `<span class="sp-next-i">${n[0]}</span><div><small>Suggested next step</small><b>${esc(n[1])}</b></div>${n[2] ? `<button class="btn primary xs" data-act="next" data-go="${esc(n[2])}" type="button">Do it →</button>` : ''}`;
  }
  // 📱 Phones block new tabs opened after a server reply, so there WhatsApp opens through the app itself
  // (whatsapp://), falling back to the wa.me page if the app is not installed. Laptops keep the new tab.
  const IS_PHONE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (window.matchMedia && matchMedia('(pointer:coarse)').matches && innerWidth < 900);
  function openWhatsApp(waUrl, preOpened) {
    if (IS_PHONE) {
      if (preOpened) try { preOpened.close(); } catch { /* already gone */ }
      const m = String(waUrl).match(/wa\.me\/(\d*)\/?(?:\?text=(.*))?$/);
      const app = m ? `whatsapp://send?${m[1] ? 'phone=' + m[1] : ''}${m[2] ? (m[1] ? '&' : '') + 'text=' + m[2] : ''}` : waUrl;
      location.href = app;
      setTimeout(() => { if (!document.hidden) location.href = waUrl; }, 1600); // app missing → WhatsApp web page
      return;
    }
    if (preOpened) preOpened.location = waUrl; else window.open(waUrl, '_blank', 'noopener');
  }
  async function dial(channel, which) {
    const w = channel === 'whatsapp' && !IS_PHONE ? window.open('about:blank', '_blank') : null;
    const j = await api(`/api/student/${S.row.id}/dial`, { method: 'POST', body: JSON.stringify({ channel, which }) });
    if (!j.tel) { if (w) w.close(); return toast(j.error || 'Not allowed'); }
    if (channel === 'whatsapp') { openWhatsApp(j.wa, w); toast('📲 WhatsApp opened — tap the 📞 call icon there. Log the result here after the call.'); }
    else { location.href = j.tel; toast('📞 Calling… log the result here after the call'); }
    openCallLog(channel === 'whatsapp' ? 'whatsapp' : 'call');
  }
  function showPane(p) { ['spCompose', 'spForm', 'spNote', 'spCall', 'spEdit', 'spRec'].forEach((id) => { $('#' + id).hidden = id !== p; }); if (p !== 'spRec') stopRec(true); }

  // ---------- ✏️ edit details ----------
  const B = () => window.__b || '';
  function renderEdit() {
    const r = S.row, adm = S.me.role === 'admin', m = (v) => esc(v || '');
    const masked = (v) => (!adm && v ? `placeholder="${m(v)} (saved — type to change)"` : `value="${m(v)}"`);
    $('#spEdit').innerHTML = `<b>✏️ Edit student details</b> <span class="small muted">Changes are checked so that no two students share a mobile number or email, and are logged on the timeline.</span>
      <form class="tform sp-edit" novalidate autocomplete="off">
        <div class="tf-row"><label>Student name *<input name="student_name" maxlength="80" value="${m(r.student_name)}"></label>
          <label>Main mobile ${adm ? '*' : '<small class="muted">(only the admin can change it)</small>'}<input name="mobile" inputmode="numeric" maxlength="13" ${adm ? `value="${m(r.mobile)}"` : `value="${m(r.mobile)}" disabled`}></label></div>
        <div class="tf-row"><label>Alternate mobile<input name="alt_mobile" inputmode="numeric" maxlength="13" ${masked(r.alt_mobile)}></label>
          <label>Email<input name="email" type="email" maxlength="120" ${masked(r.email)}></label></div>
        <div class="tf-row"><label>Parent / guardian name<input name="guardian_name" maxlength="80" value="${m(r.guardian_name)}"></label>
          <label>Parent mobile<input name="guardian_mobile" inputmode="numeric" maxlength="13" ${masked(r.guardian_mobile)}></label></div>
        <label>Address<textarea name="address" rows="2" maxlength="300">${m(r.address)}</textarea></label>
        <div class="tf-row three"><label>Level<select name="level">${['UG', 'PG'].filter((lv) => (S.levels || {})[lv] && S.levels[lv].length).map((lv) => `<option ${r.level === lv ? 'selected' : ''}>${lv}</option>`).join('')}</select></label>
          <label>Programme<select name="programme"></select></label><label>Branch<select name="branch"></select></label></div>
        <div class="tf-row three"><label>City / District *<input name="city" maxlength="60" value="${m(r.city)}"></label><label>PIN code<input name="pincode" inputmode="numeric" maxlength="6" value="${m(r.pincode)}"></label>
          <label>Marks<input name="marks" maxlength="20" value="${m(r.marks)}" placeholder="e.g. 78% or 8.2 CGPA"></label></div>
        <label>School / college<input name="school" maxlength="120" value="${m(r.school)}"></label>
        ${!adm ? '<p class="small muted">🔒 Saved numbers and email are hidden for privacy. Leave them empty to keep them; type a new value to replace them.</p>' : ''}
        <p class="ld-err" data-msg hidden></p>
        <div class="sp-row">${r.profile_updated_at ? `<small class="muted">Last edited by ${esc(r.profile_updated_by || '—')} · ${fmt(r.profile_updated_at)}</small>` : '<span></span>'}<button class="btn primary" type="submit">💾 Save details</button></div></form>`;
    const f = $('#spEdit form');
    // programme can be corrected here; branch list follows the programme ("All" or a single option is picked automatically)
    const L = S.levels || {}, opt = (v, sel) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(v || '—')}</option>`;
    const fillBranch = (keep) => { const p = (L[f.elements.level.value] || []).find((x) => x.name === f.elements.programme.value); const bs = p ? p.branches : [];
      f.elements.branch.innerHTML = bs.length ? bs.map((b) => opt(b, keep)).join('') : opt('', ''); f.elements.branch.disabled = !bs.length; };
    const fillProg = (keep, keepB) => { const ps = L[f.elements.level.value] || []; f.elements.programme.innerHTML = ps.map((p) => opt(p.name, keep)).join(''); fillBranch(keepB); };
    if (f.elements.level) { fillProg(r.programme, r.branch); f.elements.level.addEventListener('change', () => fillProg('', '')); f.elements.programme.addEventListener('change', () => fillBranch('')); }
    f.querySelectorAll('[inputmode=numeric]').forEach((i) => i.addEventListener('input', () => { i.value = i.value.replace(/[^\d+]/g, ''); }));
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); f.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
      const body = {}; for (const el of f.elements) if (el.name && !el.disabled) { if (!adm && ['alt_mobile', 'email', 'guardian_mobile'].includes(el.name) && !el.value.trim()) continue; body[el.name] = el.value; }
      const msg = $('[data-msg]', f), btn = f.querySelector('[type=submit]'); msg.hidden = true; btn.disabled = true;
      const j = await api(`/api/student/${S.row.id}/profile`, { method: 'PATCH', body: JSON.stringify(body) });
      btn.disabled = false;
      if (!j.ok) { msg.hidden = false; msg.innerHTML = '⚠ ' + esc(j.error || 'Could not save') + (j.fields ? '<ul>' + Object.values(j.fields).map((v) => `<li>${esc(v)}</li>`).join('') + '</ul>' : ''); Object.keys(j.fields || {}).forEach((k) => { if (f.elements[k]) f.elements[k].classList.add('bad'); }); return; }
      toast(j.unchanged ? 'Nothing changed' : '✅ Details saved'); showPane(null); reload();
    });
  }
  function renderAlt() {
    const r = S.row, el = $('#spAlt'), items = [];
    if (r.alt_mobile) items.push(['alt', '📱 Alternate', r.alt_mobile]);
    if (r.guardian_mobile) items.push(['guardian', `👪 ${r.guardian_name ? esc(r.guardian_name) : 'Parent'}`, r.guardian_mobile]);
    const info = [r.address && '🏠 ' + esc(r.address) + (r.pincode ? ' – ' + esc(r.pincode) : ''), r.school && '🏫 ' + esc(r.school), r.marks && '📊 ' + esc(r.marks)].filter(Boolean);
    el.hidden = !items.length && !info.length;
    el.innerHTML = items.map(([w, l, n]) => `<span class="sp-altn"><span>${l}: ${S.me.role === 'admin' ? '+91 ' + esc(n) : '🔒 +91 ' + esc(n)}</span><button class="btn xs call" data-act="dial-x" data-which="${w}" type="button" ${S.canDial ? '' : 'disabled'}>📞 Call</button><button class="btn xs wa" data-act="dial-xwa" data-which="${w}" type="button" ${S.canDial ? '' : 'disabled'}>📲</button></span>`).join('')
      + (info.length ? `<div class="sp-info small">${info.join(' · ')}</div>` : '');
  }

  // ---------- 🎙 call recordings ----------
  const EXT = { mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/opus', webm: 'audio/webm', amr: 'audio/amr', '3gp': 'audio/3gpp', flac: 'audio/flac', mp4: 'audio/mp4' };
  let REC = null;
  function renderRecPane() {
    const can = !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    $('#spRec').innerHTML = `<b>🎙 Save a call recording</b> <span class="small muted">Optional. Upload the recording from your phone's call recorder, or record here from this device's microphone (put the call on speaker).</span>
      <div class="sp-recgrid"><label class="drop sp-recdrop"><input type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.amr,.3gp,.opus" hidden data-recfile><span class="drop-ic">🎧</span><b>Upload a recording</b><small>MP3, M4A, AAC, WAV, OGG, AMR, 3GP · max 15 MB</small><span class="drop-name" data-recname></span></label>
        <div class="sp-recbox"><button class="btn ${can ? 'primary' : 'ghost'}" type="button" data-recbtn ${can ? '' : 'disabled title="This browser cannot record"'}>⏺ Record now</button><span class="sp-rectime" data-rectime>00:00</span><small class="muted">${can ? 'Tap to start, tap again to stop.' : 'Recording is not supported in this browser — upload a file instead.'}</small></div></div>
      <label class="lab">Note <small class="muted">(optional)</small><input data-recnote maxlength="200" placeholder="e.g. Father asked about hostel fees"></label>
      <p class="small muted">⚖️ Tell the student and parent that the call is being recorded. Recordings are stored encrypted and only you and the admin can delete them.</p>
      <div class="sp-row"><span class="small muted" data-recstate></span><button class="btn primary" type="button" data-recsave disabled>⬆ Save recording</button></div>`;
    const p = $('#spRec'), inp = p.querySelector('[data-recfile]');
    let blob = null, name = '', dur = 0;
    const ready = (b, n, d) => { blob = b; name = n; dur = d || 0; p.querySelector('[data-recsave]').disabled = !b; p.querySelector('[data-recstate]').textContent = b ? `Ready: ${n} (${size(b.size)})` : ''; };
    inp.addEventListener('change', () => { const f = inp.files[0]; if (!f) return; if (f.size > 15 * 1048576) { toast('The recording is larger than 15 MB.'); inp.value = ''; return; } p.querySelector('[data-recname]').textContent = '✓ ' + f.name; p.querySelector('.sp-recdrop').classList.add('has'); ready(f, f.name); });
    p.querySelector('[data-recbtn]').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      if (REC) { stopRec(); return; }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';
        const mr = new MediaRecorder(stream, type ? { mimeType: type } : {}), chunks = [], t0 = Date.now();
        REC = { mr, stream, timer: setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); p.querySelector('[data-rectime]').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (s >= 1800) stopRec(); }, 500) };
        mr.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
        mr.onstop = () => { const mt = (mr.mimeType || 'audio/webm').split(';')[0]; const b = new Blob(chunks, { type: mt }); if (REC && REC.discard) return; ready(b, `call-${S.row.ref_no}-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${mt.includes('ogg') ? 'ogg' : mt.includes('mp4') ? 'm4a' : 'webm'}`, Math.round((Date.now() - t0) / 1000)); };
        mr.start(1000); btn.textContent = '⏹ Stop'; btn.classList.add('recording');
      } catch { toast('Microphone permission was denied. Allow the microphone, or upload a file.'); }
    });
    p.querySelector('[data-recsave]').addEventListener('click', async (e) => {
      if (!blob) return; const btn = e.currentTarget; btn.disabled = true; btn.textContent = '⏳ Uploading…';
      const ext = (name.split('.').pop() || '').toLowerCase(), type = (blob.type || EXT[ext] || '').split(';')[0];
      const q = new URLSearchParams({ name, duration: dur || '', note: p.querySelector('[data-recnote]').value });
      const r = await fetch(`${B()}/api/student/${S.row.id}/recordings?${q}`, { method: 'POST', body: blob, headers: { 'Content-Type': type || 'application/octet-stream', 'X-Requested-With': 'fetch' } });
      const j = await r.json().catch(() => ({}));
      btn.textContent = '⬆ Save recording';
      if (!r.ok) { btn.disabled = false; toast(j.error || 'Could not save the recording'); return; }
      toast('✅ Recording saved'); showPane(null); reload();
    });
  }
  function stopRec(discard) {
    if (!REC) return; const r = REC; if (discard) r.discard = true;
    clearInterval(r.timer); try { r.mr.state !== 'inactive' && r.mr.stop(); } catch { /* ignore */ } r.stream.getTracks().forEach((t) => t.stop());
    const b = document.querySelector('[data-recbtn]'); if (b) { b.textContent = '⏺ Record again'; b.classList.remove('recording'); }
    REC = null;
  }
  const size = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
  const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');
  function renderRecs() {
    const list = S.recordings || [], el = $('#spRecs');
    el.hidden = !list.length;
    el.innerHTML = list.length ? `<b class="small">🎙 Call recordings (${list.length})</b>` + list.map((x) => `<div class="sp-recitem"><div class="sp-recmeta"><b>${esc(x.name)}</b><small class="muted">${esc(x.user_name || '')} · ${fmt(x.at)} · ${size(x.size)}${x.duration ? ' · ' + dur(x.duration) : ''}${x.note ? ' · ' + esc(x.note) : ''}</small></div>
      <audio controls preload="none" src="${B()}/api/student/${S.row.id}/recordings/${x.id}"></audio>
      <div class="sp-recbtns"><a class="btn xs ghost" href="${B()}/api/student/${S.row.id}/recordings/${x.id}?dl=1">⬇</a>${x.mine ? `<button class="btn xs ghost danger" data-act="recdel" data-rid="${x.id}" type="button" aria-label="Delete recording">🗑</button>` : ''}</div></div>`).join('') : '';
  }
  async function onClick(e) {
    if (e.target.matches('[data-close]') || e.target === $('#spModal')) { stopRec(true); $('#spModal').hidden = true; if (OPTS.onClose) OPTS.onClose(); return; }
    const act = e.target.closest('[data-act]'); if (act) {
      const a = act.dataset.act;
      if (a === 'whatsapp' || a === 'email') {
        mode = a; showPane('spCompose'); $('#spSubjWrap').hidden = a !== 'email';
        $('#spMsgLabel').textContent = a === 'email' ? 'Email message' : 'WhatsApp message (opens your WhatsApp with this text ready)';
        $('#spTpl').innerHTML = TPL.map((t) => `<button type="button" data-t="${t[0]}">${t[1]}</button>`).join('');
        $('#spSend').textContent = a === 'email' ? '✉️ Send email' : '💬 Open WhatsApp';
        $('#spHint').textContent = a === 'email' ? (!S.hasEmail ? '⚠ No email address for this student.' : !S.emailReady ? '⚠ Student email is not switched on yet (admin: Admissions tab → Email set-up).' : 'Sent from the admission email. Logged on the timeline.')
          : (!S.canDial ? '⚠ You can WhatsApp only students assigned to you for calling.' : 'Sent from your own WhatsApp — the student replies to you. Logged on the timeline.');
        $('#spSend').disabled = a === 'email' ? !(S.hasEmail && S.emailReady) : !S.canDial;
        useTpl(S.apps.some((x) => x.status === 'Submitted' || x.status === 'Payment pending') ? 'fee' : S.row.call_count ? 'details' : 'intro');
        return;
      }
      if (a === 'note') { showPane('spNote'); $('#spNoteTxt').focus(); return; }
      if (a === 'edit') { renderEdit(); showPane('spEdit'); return; }
      if (a === 'rec') { renderRecPane(); showPane('spRec'); return; }
      if (a === 'dial-x' || a === 'dial-xwa') return dial(a === 'dial-xwa' ? 'whatsapp' : 'phone', act.dataset.which);
      if (a === 'recdel') { if (!confirm('Delete this recording? It cannot be undone.')) return; const j = await api(`/api/student/${S.row.id}/recordings/${act.dataset.rid}`, { method: 'DELETE' }); toast(j.ok ? 'Recording deleted' : j.error || 'Could not delete'); if (j.ok) reload(); return; }
      if (a === 'dial-phone') return dial('phone');
      if (a === 'dial-wa') return dial('whatsapp');
      if (a === 'log') return openCallLog('call');
      if (a === 'next') { const g = act.dataset.go;
        if (g.startsWith('wa:')) { $('#spModal').querySelector('[data-act=whatsapp]').click(); useTpl(g.slice(3)); return; }
        return $('#spModal').querySelector(`[data-act=${g}]`).click(); }
      if (a === 'form') { showPane('spForm'); renderForm(); return; }
      if (a === 'mk-form') return makeForm(act);
      if (a === 'copy') { try { await navigator.clipboard.writeText(act.dataset.link); toast('Link copied ✓'); } catch { prompt('Copy this link', act.dataset.link); } return; }
      if (a === 'form-wa') { mode = 'whatsapp'; $('#spModal').querySelector('[data-act=whatsapp]').click(); useTpl('form'); return; }
      if (a === 'form-mail') { $('#spModal').querySelector('[data-act=email]').click(); useTpl('form'); return; }
      if (a === 'merge') { if (!confirm(`Merge ${act.dataset.ref} into ${act.dataset.keepref}? Calls, forms and the timeline move to ${act.dataset.keepref}, and ${act.dataset.ref} is deleted.`)) return;
        const j = await api(`/api/admin/students/${act.dataset.id}/merge`, { method: 'POST', body: JSON.stringify({ into: +act.dataset.keep }) }); if (!j.ok) return toast(j.error || 'Could not merge');
        toast(`✅ Merged into ${j.keep}`); if (+act.dataset.id === S.row.id) return open(+act.dataset.keep, OPTS); return reload(); }
      if (a === 'notdup') { const j = await api(`/api/admin/students/${act.dataset.id}/not-duplicate`, { method: 'POST' }); if (j.ok) { toast('Marked as not a duplicate'); reload(); } return; }
      if (a === 'open') return open(+act.dataset.id, OPTS);
    }
  }
  async function send() {
    const text = $('#spMsg').value.trim(); if (text.length < 5) return toast('Write the message first');
    if (mode === 'whatsapp') {
      const w = IS_PHONE ? null : window.open('about:blank', '_blank');
      const j = await api(`/api/student/${S.row.id}/whatsapp`, { method: 'POST', body: JSON.stringify({ text, template: $('#spMsg').dataset.tpl }) });
      if (!j.url) { if (w) w.close(); return toast(j.error || 'Not allowed'); }
      openWhatsApp(j.url, w);
      toast('💬 WhatsApp opened · logged on the timeline'); setTimeout(reload, 800);
    } else {
      $('#spSend').disabled = true; $('#spSend').textContent = 'Sending…';
      const j = await api(`/api/student/${S.row.id}/email`, { method: 'POST', body: JSON.stringify({ subject: $('#spSubj').value, text }) });
      $('#spSend').disabled = false; $('#spSend').textContent = '✉️ Send email';
      if (!j.ok) return toast(j.error || 'Could not send'); toast('✉️ Email sent'); reload();
    }
  }
  function renderForm() {
    const open = S.apps.find((a) => !['Cancelled', 'Paid'].includes(a.status));
    $('#spForm').innerHTML = `<b>🎓 Send the admission form</b> <span class="small muted">Step 1: create the link · Step 2: send it by WhatsApp / email</span>
      <p class="small muted">Create a personal link for the student. They fill the full application (as on the printed form), upload documents and pay the admission fee online / UPI / bank transfer / at campus.</p>
      <div class="sp-type"><label><input type="radio" name="spType" value="Provisional" ${!open || open.type === 'Provisional' ? 'checked' : ''}><span><b>Provisional admission</b><small>Seat blocked with the provisional fee${S.provisionalFee ? ' (' + inr(S.provisionalFee) + ')' : ''}; documents can follow</small></span></label>
        <label><input type="radio" name="spType" value="Permanent" ${open && open.type === 'Permanent' ? 'checked' : ''}><span><b>Permanent admission</b><small>Full first-year fee${S.fee ? ' (' + inr(S.fee) + ' for ' + esc(S.row.course) + ', ' + esc(S.feeYear) + ')' : ''}</small></span></label></div>
      <div class="sp-row"><label class="mini"><input type="checkbox" id="spMailToo" ${S.hasEmail && S.emailReady ? 'checked' : 'disabled'}> also email the link to the student</label><button class="btn primary" data-act="mk-form" type="button">${open ? '🔁 Update & get link' : '✨ Create form link'}</button></div>`;
  }
  async function makeForm(btn) {
    const type = ($('#spForm [name=spType]:checked') || {}).value || 'Provisional';
    btn.disabled = true;
    const j = await api(`/api/student/${S.row.id}/application`, { method: 'POST', body: JSON.stringify({ type, email: $('#spMailToo') && $('#spMailToo').checked }) });
    btn.disabled = false;
    if (!j.ok) return toast(j.error || 'Could not create the form');
    await reload();
    if (j.emailed) { toast(`✅ Form link created and emailed to the student${S.canDial ? ' — you can also WhatsApp it' : ''}`); showPane(null); return; }
    if (j.emailError) toast(`Link ready · email not sent: ${j.emailError}`);
    // next step: actually send it — WhatsApp (own phone) if allowed, else email
    if (S.canDial) { $('#spModal').querySelector('[data-act=whatsapp]').click(); useTpl('form'); toast('✅ Link ready — press "Open WhatsApp" to send it to the student'); }
    else if (S.hasEmail && S.emailReady) { $('#spModal').querySelector('[data-act=email]').click(); useTpl('form'); toast('✅ Link ready — press "Send email" to send it'); }
    else { showPane(null); toast('✅ Link ready — copy it below and send it to the student'); }
  }
  const APP_CLS = { Sent: 'sent', Opened: 'open', Submitted: 'sub', 'Payment pending': 'pend', 'Part paid': 'pend', Paid: 'paid', Cancelled: 'can' };
  function renderApps() {
    $('#spApps').innerHTML = S.apps.length ? S.apps.map((a) => `<div class="appc ${APP_CLS[a.status] || ''}">
      <div class="appc-h"><b>🎓 ${esc(a.type)} admission</b> <span class="appst ${APP_CLS[a.status] || ''}">${esc(a.status)}</span>${a.app_no ? ` <code>${esc(a.app_no)}</code>` : ''}
        <span class="muted small">· ${esc(a.programme || '')} · by ${esc(a.created_by || '')} · ${fmt(a.created_at)}</span></div>
      <div class="appc-b"><span>Fee <b>${inr(a.fee)}</b></span><span>Paid <b class="${a.paid >= a.fee && a.fee ? 'ok' : ''}">${inr(a.paid)}</b></span>${a.fee > a.paid ? `<span>Due <b class="due">${inr(a.fee - a.paid)}</b></span>` : ''}
        ${a.payments.map((p) => `<span class="payc ${p.status === 'Pending verification' ? 'pend' : p.status === 'Rejected' ? 'bad' : 'ok'}">${inr(p.amount)} · ${esc(p.mode)} · ${esc(p.status)}</span>`).join('')}</div>
      ${a.link && a.status !== 'Cancelled' ? `<div class="appc-l"><input readonly value="${esc(a.link)}"><button class="btn xs ghost" data-act="copy" data-link="${esc(a.link)}" type="button">🔗 Copy</button><button class="btn xs wa" data-act="form-wa" type="button">💬 WhatsApp</button><button class="btn xs ghost" data-act="form-mail" type="button">✉️ Email</button><a class="btn xs ghost" href="${esc(a.link)}" target="_blank" rel="noopener">↗ Open</a></div>` : ''}
    </div>`).join('') : '';
  }
  const ICON = { edit: '✏️', recording: '🎙', created: '🆕', status: '🔄', assign: '👥', call: '📞', whatsapp: '💬', email: '✉️', form: '🎓', payment: '💳', merge: '👯', note: '📝', ai: '🤖' };
  function renderTimeline() {
    const items = [...S.events.map((e) => ({ at: e.at, icon: ICON[e.kind] || '•', who: e.actor, text: e.text, kind: e.kind })),
      ...S.calls.map((c) => ({ at: c.at, icon: c.channel === 'ai' ? '🤖' : c.channel === 'whatsapp' ? '💬' : '📞', who: c.user_name, text: `<b>${esc(c.outcome)}</b>${c.feedback ? ' — ' + esc(c.feedback) : ''}${c.next_action_date ? ` <span class="muted">· next ${esc(c.next_action_date)}</span>` : ''}`, html: true, kind: 'callrec' }))]
      .filter((x) => !(x.kind === 'call')) // the call record already carries the details
      .sort((a, b) => new Date(b.at) - new Date(a.at));
    $('#spTl').innerHTML = items.length ? items.map((x) => `<li><span class="tl-i">${x.icon}</span><div><div>${x.html ? x.text : esc(x.text)}</div><small class="muted">${esc(x.who || '')} · ${fmt(x.at)}</small></div></li>`).join('') : '<li class="muted small">Nothing yet.</li>';
  }
  function renderHead() {
    const r = S.row, l = leadScore(r);
    $('#spHead').innerHTML = `<div><b class="sp-name">${esc(r.student_name)}</b> <code>${esc(r.ref_no)}</code> ${l ? `<span class="lead ${l.cls}">${l.label}</span>` : ''} <span class="stb ${STC[r.status] || ''}">${esc(r.status)}</span>
      <div class="small muted">${esc(r.level)} · ${esc(r.course)} · 📍 ${esc(r.city || '—')}${r.region ? ' (' + esc(r.region) + ')' : ''} · ${S.me.role === 'admin' ? `📞 +91 ${esc(r.mobile)}` : `🔒 +91 ${esc(r.mobile)}`}${r.email ? ' · ✉️ ' + esc(r.email) : ''}
      ${S.fee ? ` · 💰 Tuition ${inr(S.fee)}/yr` : ''}${r.data_source ? ` · 🏷 ${esc(r.data_source)}` : ''}${r.data_location ? ' · ' + esc(r.data_location) : ''}</div>
      <div class="small muted">Counsellor: <b>${esc(r.counsellor_name || '—')}</b> · Caller: <b>${esc(r.caller_name || '—')}</b>${r.created_by_name ? ' · Added by ' + esc(r.created_by_name) : ''}</div></div>`;
    const d = S.dup;
    $('#spDup').innerHTML = d ? `<div class="dupbox"><b>👯 Duplicate entries — same mobile number or email</b>
      <ul>${d.list.map((x) => `<li class="${x.id === r.id ? 'me' : ''}"><code>${esc(x.ref)}</code> ${esc(x.course)} · ${esc(x.status)} · added by ${esc(x.by)} · ${fmt(x.at)} ${x.id === d.first ? '<span class="tag1">first entry</span>' : ''}
        ${x.id !== r.id ? `<button class="btn xs ghost" data-act="open" data-id="${x.id}" type="button">Open</button>` : ''}
        ${S.me.role === 'admin' && x.id !== d.first ? `<button class="btn xs ghost" data-act="merge" data-id="${x.id}" data-ref="${esc(x.ref)}" data-keep="${d.first}" data-keepref="${esc(d.list.find((y) => y.id === d.first).ref)}" type="button">⤵ Merge into first</button><button class="btn xs ghost" data-act="notdup" data-id="${x.id}" type="button">Not a duplicate</button>` : ''}</li>`).join('')}</ul></div>` : '';
  }
  async function reload() {
    const j = await api(`/api/student/${S.row.id}`); if (!j.row) return toast(j.error || 'Not found');
    S = j; renderHead(); renderNext(); renderAlt(); renderApps(); renderRecs(); renderTimeline(); if (OPTS.onChange) OPTS.onChange(j.row);
  }
  async function open(id, opts = {}) {
    shell(); OPTS = opts; showPane(null);
    const j = await api(`/api/student/${id}`); if (!j.row) return toast(j.error || 'Not found');
    S = j; renderHead(); renderNext(); renderAlt(); renderApps(); renderRecs(); renderTimeline(); $('#spModal').hidden = false;
    $('#spModal').querySelectorAll('[data-act=dial-phone],[data-act=dial-wa]').forEach((b) => { b.disabled = !S.canDial; b.title = S.canDial ? b.title : 'Only for students assigned to you for calling'; });
    if (opts.pane === 'form') { showPane('spForm'); renderForm(); }
  }
  window.StudentPanel = { open };
})();
