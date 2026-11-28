// Multi-college support. Every request runs inside a "tenant" context (AsyncLocalStorage):
//  • no context  → the main Yash InfoTech portal (default database, same links as before)
//  • /c/<slug>/… → that college's portal, with its OWN PostgreSQL database, settings, users, branding and programmes
const { AsyncLocalStorage } = require('async_hooks');
const als = new AsyncLocalStorage();

const DEFAULT = {
  slug: '', isDefault: true, name: 'Yash InfoTech', short: 'Yash InfoTech', code: 'YIT', city: 'Pune',
  address: 'Pune, Maharashtra', email: 'yashinfotech13@gmail.com', website: '', phone: '9022358855',
  contacts: require('./contacts'),
};
const cur = () => als.getStore() || DEFAULT;
const isDefault = () => !als.getStore();
const base = () => (als.getStore() ? `/c/${als.getStore().slug}` : '');
const cookieName = () => (als.getStore() ? `adm_${als.getStore().slug.replace(/-/g, '_')}` : 'adm');

// Replace the main portal's name (Yash InfoTech) in any text with the current college's
function brand(text) {
  const t = cur();
  if (t.isDefault || text == null) return text;
  return String(text)
    .replace(/Ask Yash InfoTech/g, t.chatName || `Ask ${t.short || t.name}`)
    .replace(/Yash InfoTech, Pune/g, `${t.name}${t.city ? ', ' + t.city : ''}`)
    .replace(/Pune, Maharashtra/g, t.address || t.city || '')
    .replace(/yashinfotech13@gmail\.com/g, t.email || '')
    .replace(/Yash InfoTech/g, t.short || t.name);
}
// short code used inside reference / application / receipt numbers (letters and digits only)
const code = () => { const t = cur(); return t.code || String(t.short || 'CRM').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 12) || 'CRM'; };

module.exports = { als, cur, isDefault, base, cookieName, brand, code, DEFAULT };
