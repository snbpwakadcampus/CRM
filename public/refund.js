// Student's secure refund page: see where the cancellation / refund stands and give bank details once
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const tok = location.pathname.split('/refund/')[1] || '';
  const base = location.pathname.split('/refund/')[0];
  const box = $('#rf');
  const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3500); };
  async function load() {
    const r = await fetch(`${base}/api/refund/${encodeURIComponent(tok)}`); const j = await r.json().catch(() => ({}));
    if (!r.ok) { box.innerHTML = `<div class="rf-card"><h1>Link not valid</h1><p class="muted">${esc(j.error || 'Please contact the admission office.')}</p></div>`; return; }
    const paid = j.status === 'Refunded', bank = !!j.bank;
    const steps = [['📝', 'Cancellation requested', ''], ['🗣️', 'Counselling done', ''], ['✅', 'Approved by the college', j.approved_at ? new Date(j.approved_at).toLocaleDateString('en-IN') : ''],
      ['🏦', 'Your bank details', bank ? `Received · ${esc(j.bank.bank)} ${esc(j.bank.acc)}` : 'Please fill below'], ['💸', 'Refund paid', paid ? `${esc(j.mode)} · ref ${esc(j.ref)} · ${esc(j.paid_at)}` : 'by the Accounts department']];
    const cur = paid ? 5 : bank ? 4 : 3;
    box.innerHTML = `
      <div class="rf-card"><small class="muted">Case ${esc(j.case_no)} · ${esc(j.app_no)}</small><h1>Hello ${esc(j.name)} 👋</h1>
        <p class="muted">Your admission cancellation for <b>${esc(j.programme)}</b> at ${esc(j.college)} is approved. ${paid ? 'Your refund has been paid.' : 'Here is your refund.'}</p>
        <div class="rf-amt"><small>Refund ${paid ? 'paid' : 'payable'}</small><b>${inr(j.refund)}</b><small>${j.pct}% of ${inr(j.paid)} paid${j.deduction ? ` − ${inr(j.deduction)} processing fee` : ''} · as per the college refund policy</small></div></div>
      <div class="rf-card"><ol class="rf-track">${steps.map(([i, t, s], k) => `<li class="${k < cur ? 'done' : k === cur ? 'cur' : ''}"><i>${k < cur ? '✓' : i}</i><div>${t}<small>${s}</small></div></li>`).join('')}</ol></div>
      ${j.canEdit && !paid ? `<div class="rf-card"><b>🏦 Bank account for the refund</b><p class="muted small">The refund is paid only to this account. Enter the details of the student's or parent's account.</p>
        <form id="bankF" autocomplete="off" novalidate>
          <label>Account holder name<input name="holder" maxlength="80"></label>
          <label>Bank name<input name="bank" maxlength="80" placeholder="e.g. State Bank of India"></label>
          <label>Account number<input name="account" inputmode="numeric" maxlength="20"></label>
          <label>Confirm account number<input name="confirm" inputmode="numeric" maxlength="20"></label>
          <label>IFSC code<input name="ifsc" maxlength="11" placeholder="e.g. SBIN0001234"></label>
          <label>UPI ID (optional)<input name="upi" maxlength="60"></label>
          <label class="chk"><input type="checkbox" name="agree"> I confirm these bank details are correct. The college is not responsible for a refund sent to wrong details given here.</label>
          <p class="lock">🔒 Your bank details are encrypted and only the admission office and Accounts can see them.</p>
          <button class="btn" type="submit">${bank ? 'Update bank details' : 'Submit bank details'}</button></form></div>` : ''}`;
    const f = $('#bankF'); if (!f) return;
    f.addEventListener('submit', async (e) => {
      e.preventDefault(); f.querySelectorAll('.err').forEach((x) => x.remove()); f.querySelectorAll('.bad').forEach((x) => x.classList.remove('bad'));
      const b = Object.fromEntries(new FormData(f)); b.agree = f.agree.checked;
      const r2 = await fetch(`${base}/api/refund/${encodeURIComponent(tok)}/bank`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j2 = await r2.json().catch(() => ({}));
      if (!r2.ok) { Object.entries(j2.fields || {}).forEach(([k, m]) => { const el = f[k]; if (el) { el.classList.add('bad'); el.closest('label').insertAdjacentHTML('beforeend', `<span class="err">${esc(m)}</span>`); } }); return toast(j2.error || 'Please check the details.'); }
      toast('✅ Bank details received — the Accounts department will pay the refund'); load();
    });
  }
  load();
})();
