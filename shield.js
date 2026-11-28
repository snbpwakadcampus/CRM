// Code shield: every browser script is served minified + mangled (comments, readable names and layout removed),
// source maps and project files are never served, and extra security headers are added.
// The real protection is server-side (logins, OTP, roles, encryption); this makes copying the front-end code impractical.
const fs = require('fs');
const path = require('path');
const { minify } = require('terser');

const BANNER = '/*! (c) Yash InfoTech Pvt. Ltd., Pune. Proprietary software - unauthorised copying, reuse or redistribution is prohibited. */';
const MIN = new Map();
const files = ['public', 'views'].flatMap((d) => fs.readdirSync(path.join(__dirname, d)).filter((f) => f.endsWith('.js')).map((f) => path.join(__dirname, d, f)));

const ready = Promise.all(files.map(async (f) => {
  const src = fs.readFileSync(f, 'utf8');
  try {
    const out = await minify(src, { compress: { passes: 2, drop_debugger: true }, mangle: true, format: { comments: false, preamble: BANNER } });
    MIN.set(f, out.code);
  } catch (e) { console.error('shield: could not minify', path.basename(f), e.message); MIN.set(f, src); }
}));

function install(app, express) {
  // res.sendFile(<some .js>) → minified copy (covers the login-protected dashboard scripts)
  const orig = express.response.sendFile;
  express.response.sendFile = function (p, ...rest) {
    if (typeof p === 'string' && MIN.has(p)) { this.type('application/javascript; charset=utf-8'); this.set('Cache-Control', 'no-cache'); return this.send(MIN.get(p)); }
    return orig.call(this, p, ...rest);
  };

  app.use(async (req, res, next) => {
    // never serve maps, dotfiles or project files
    if (/\.(map|env|md|yaml|yml|lock|gs|sql|log)$|\/\.|\/(package(-lock)?\.json|node_modules|server\.js)$/i.test(req.path)) return res.status(404).end();
    res.set('Permissions-Policy', 'camera=(), geolocation=(), usb=(), microphone=(self), payment=(self "https://checkout.razorpay.com" "https://api.razorpay.com")');
    if (/^\/(admin|team|platform|api|apply)\b|^\/c\/[^/]+\/(admin|team|api|apply)\b/.test(req.path)) res.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if ((req.method === 'GET' || req.method === 'HEAD') && req.path.endsWith('.js')) {
      const f = path.join(__dirname, 'public', path.normalize(req.path).replace(/^(\.\.[/\\])+/, ''));
      if (f.startsWith(path.join(__dirname, 'public')) && MIN.has(f)) {
        await ready;
        res.type('application/javascript; charset=utf-8'); res.set('Cache-Control', 'public, max-age=86400'); res.set('X-Content-Type-Options', 'nosniff');
        return res.send(MIN.get(f));
      }
    }
    next();
  });

  // Cross-site request guard: a state-changing browser request must come from this site
  // (partner portals use /api/v1 with an API key and are not browsers, so they are exempt).
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/api/v1/') || /^\/c\/[^/]+\/api\/v1\//.test(req.path)) return next();
    const o = req.get('origin');
    if (o && o !== 'null') {
      let host = ''; try { host = new URL(o).host; } catch { /* bad origin */ }
      if (host !== req.get('host')) return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  });
}

module.exports = { install, ready };
