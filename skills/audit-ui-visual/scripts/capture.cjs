// Screenshot every page of a web app for a visual UI audit. Runs INSIDE a Playwright container, never on the host.
//
// Usage (from the audit work folder, which holds config.json):
//   docker run --rm --network <app-network> -v "$PWD":/w \
//     -e NODE_PATH=<node_modules with playwright, e.g. /app/node_modules> \
//     -e AUDIT_EMAIL=... -e AUDIT_PASSWORD=... \
//     <playwright image> node /w/capture.cjs /w/config.json
//
// config.json (example):
// {
//   "base": "http://172.18.0.5:5173",            // use the container IP when the dev server blocks unknown hostnames (Vite)
//   "out": "/w/raw",
//   "viewport": { "width": 1600, "height": 900 },
//   "locale": "id-ID", "timezone": "Asia/Jakarta",
//   "login": { "path": "/masuk", "email": "email", "password": "kata sandi", "submit": "masuk", "waitUrl": "dashboard" },
//   "pages": [
//     { "name": "01-dasbor", "path": "/dashboard" },
//     { "name": "03-konten-detail", "path": "/konten", "clickFirst": "main a[href*=\"/konten/\"]" }
//   ],
//   "dark":   [ { "name": "17-dark-akun", "path": "/akun" } ],
//   "mobile": [ { "name": "18-mobile-dasbor", "path": "/dashboard" } ]
// }
// login is optional (omit it for public pages). The labels are matched case-insensitively as regexes.
// Credentials come only from env, never from config or the command line history.
const fs = require('fs');
const { chromium } = require('playwright');

const cfg = JSON.parse(fs.readFileSync(process.argv[2] || '/w/config.json', 'utf8'));
const out = cfg.out || '/w/raw';
fs.mkdirSync(out, { recursive: true });
const settle = cfg.settleMs ?? 2500;

(async () => {
  setTimeout(() => { console.log('hard timeout'); process.exit(2); }, cfg.timeoutMs ?? 300000);
  const browser = await chromium.launch();
  const ctxOpts = (extra) => ({ viewport: cfg.viewport || { width: 1600, height: 900 }, locale: cfg.locale, timezoneId: cfg.timezone, ...extra });

  async function open(extra, shotLogin) {
    const ctx = await browser.newContext(ctxOpts(extra));
    const p = await ctx.newPage();
    if (cfg.login) {
      const l = cfg.login;
      await p.goto(cfg.base + l.path);
      if (shotLogin) await p.screenshot({ path: `${out}/${shotLogin}.png` });
      await p.getByLabel(new RegExp(l.email, 'i')).fill(process.env.AUDIT_EMAIL || '');
      await p.getByLabel(new RegExp(l.password, 'i')).first().fill(process.env.AUDIT_PASSWORD || '');
      await p.getByRole('button', { name: new RegExp(l.submit, 'i') }).click();
      if (l.waitUrl) await p.waitForURL(new RegExp(l.waitUrl));
    }
    return p;
  }

  async function shoot(p, pg, full) {
    try {
      await p.goto(cfg.base + pg.path, { waitUntil: 'networkidle' });
      if (pg.clickFirst) { await p.locator(pg.clickFirst).first().click(); await p.waitForLoadState('networkidle'); }
      await p.waitForTimeout(settle);
      await p.screenshot({ path: `${out}/${pg.name}.png` });
      if (full) await p.screenshot({ path: `${out}/${pg.name}-full.png`, fullPage: true });
      const h = await p.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth - innerWidth]);
      console.log('ok', pg.name, 'height', h[0], h[1] > 0 ? `HORIZONTAL OVERFLOW ${h[1]}px` : '');
    } catch (e) { console.log('fail', pg.name, String(e).split('\n')[0]); }
  }

  const main = await open({}, cfg.login ? '00-login-desktop' : null);
  for (const pg of cfg.pages || []) await shoot(main, pg, true);

  if ((cfg.dark || []).length) { const d = await open({ colorScheme: 'dark' }); for (const pg of cfg.dark) await shoot(d, pg, false); }
  if ((cfg.mobile || []).length) {
    const m = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, cfg.login ? '00-login-mobile' : null);
    for (const pg of cfg.mobile) {
      try {
        await m.goto(cfg.base + pg.path, { waitUntil: 'networkidle' });
        await m.waitForTimeout(settle);
        await m.screenshot({ path: `${out}/${pg.name}.png`, fullPage: true });
        const ow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        console.log('ok', pg.name, ow > 0 ? `HORIZONTAL OVERFLOW ${ow}px` : '');
      } catch (e) { console.log('fail', pg.name, String(e).split('\n')[0]); }
    }
  }
  await browser.close();
  process.exit(0);
})();
