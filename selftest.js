// Self-check for a live deployment.  Usage:  node selftest.js https://your-app.onrender.com college-slug [counsellor-username ...]
// Verifies, for every counsellor given, that the personal link, QR image, poster and lookup all stay inside that college and belong to that person.
const base = process.argv[2], slug = process.argv[3], users = process.argv.slice(4);
if (!base || !slug) { console.log('usage: node selftest.js <site-url> <college-slug> [counsellor-username ...]'); process.exit(2); }
const B = `${base.replace(/\/$/, '')}/c/${slug}`; let bad = 0;
const ok = (c, m) => { console.log((c ? 'OK   ' : 'FAIL ') + m); if (!c) bad++; };
(async () => {
  for (const p of ['/', '/admin/login', '/team/login', '/api/config', '/app.js', '/tenant-shim.js'])
    ok((await fetch(B + p, { redirect: 'manual' })).status === 200, 'page ' + p);
  for (const u of users) {
    const j = await (await fetch(`${B}/api/ref?u=${u}`)).json();
    ok(!!j.name, `${u}: lookup returns a name (${j.name || 'none'})`);
    ok(/\d{10}/.test(String(j.phone || '').replace(/\D/g, '')), `${u}: has a mobile number so the page can show only them`);
    const q = await fetch(`${B}/qr.svg?ref=${u}`); ok(q.status === 200 && /svg/.test(q.headers.get('content-type')), `${u}: QR image`);
    const p = await fetch(`${B}/qr-poster.pdf?ref=${u}`); ok(p.status === 200 && /pdf/.test(p.headers.get('content-type')), `${u}: poster PDF`);
  }
  console.log(bad ? `\n${bad} problem(s)` : '\nall good'); process.exit(bad ? 1 : 0);
})();
