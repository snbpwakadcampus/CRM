// Set / reset password from the emailed one-time link
(() => {
  const $ = (s) => document.querySelector(s);
  const token = location.pathname.split('/set-password/')[1] || '';
  const base = location.pathname.split('/set-password/')[0];
  const f = $('#spForm'), err = $('#err');
  const H = { 'Content-Type': 'application/json', 'X-Requested-With': 'fetch' };
  fetch(`${base}/api/auth/token/${encodeURIComponent(token)}`).then((r) => r.json().then((j) => ({ ok: r.ok, ...j }))).then((j) => {
    if (!j.ok) { $('#spSub').textContent = ''; err.textContent = j.error || 'This link is not valid.'; $('#spTitle').textContent = 'Link expired'; return; }
    $('#spCollege').textContent = `${j.college} · Admission Desk`;
    $('#spTitle').textContent = j.purpose === 'reset' ? 'Choose a new password' : `Welcome, ${String(j.name).split(' ')[0]} 👋`;
    $('#spSub').textContent = j.purpose === 'reset' ? 'Your old password stops working once you save a new one.' : j.purpose === 'first' ? 'You signed in with a one-time password. Set your own password now (this page is valid for 15 minutes).' : 'Set your own password to activate your account.';
    $('#spUser').value = j.username; $('#spFields').hidden = false; f.password.focus();
  });
  f.password.addEventListener('input', () => {
    const p = f.password.value; let s = 0;
    if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[A-Za-z]/.test(p) && /\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++; if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
    $('#spBar').style.width = `${s * 20}%`; $('#spBar').dataset.s = s;
    $('#spHint').textContent = s <= 2 ? 'Weak — add more characters, numbers and symbols' : s <= 3 ? 'Good' : 'Strong 💪';
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault(); err.textContent = '';
    const r = await fetch(`${base}/api/auth/set-password`, { method: 'POST', headers: H, body: JSON.stringify({ token, password: f.password.value, confirm: f.confirm.value }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { err.textContent = j.error || 'Could not save the password.'; return; }
    $('#spFields').hidden = true; $('#spTitle').textContent = 'Password saved ✅'; $('#spSub').textContent = 'Taking you to the login page…';
    setTimeout(() => { location.href = j.login || `${base}/admin/login`; }, 1500);
  });
})();
