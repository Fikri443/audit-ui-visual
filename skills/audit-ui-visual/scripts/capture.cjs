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
//
// Scrolling: every page is scrolled through once, one viewport at a time, before its shots, so content that
// appears on scroll has a chance to be in them. For a one-page site or a long page, add "scroll" to a page
// entry (pages, dark or mobile) to also get one viewport shot per position, saved as <page name>-<item name>.png:
//   { "name": "01-id", "path": "/id", "scroll": [
//     { "name": "tentang", "to": "#about" },                          // top of the element at the top of the viewport
//     { "name": "produksi-2", "to": "#production", "offset": 1.2 },   // 1.2 viewport heights further (sticky scenes)
//     { "name": "tengah", "offset": 3 }                               // no "to": counted from the top of the page
//   ] }
// With "clickFirst" the viewport shot is taken before scrolling, so a popup the click opened is in it. A popup that
// closes on scroll is still missing from the -full shot and the scroll items.
// If the clickFirst target is below the first screen, the click itself scrolls the window: the viewport shot is then
// not from the top of the page, and a popup that closes on scroll can be missing from it too.
// Limits: only the window is scrolled, not scrolling elements inside the page. At most 60 viewports are
// scrolled through and the network wait gives up after 5 s, so very long or slow pages can stay incomplete.
// An item says 'fail' and writes nothing when its selector matches nothing, when the target is not in the
// viewport after scrolling to it, or when it has an offset above 0 and the window cannot scroll. In an app
// that scrolls inside an element, an item without offset whose target is already visible still says 'ok',
// although it is not at the top of the viewport. A file name already written in this run (compared without
// case) also says 'fail'; the first file is kept.
// Each page takes up to about 15 s longer (9 s scrolling, 5 s network, 0.5 s pause) and each item adds
// settleMs; raise "timeoutMs" (default 300000) for large runs.
// Credentials come only from env, never from config or the command line history.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const cfg = JSON.parse(fs.readFileSync(process.argv[2] || '/w/config.json', 'utf8'));
const out = cfg.out || '/w/raw';
fs.mkdirSync(out, { recursive: true });
const settle = cfg.settleMs ?? 2500;

(async () => {
  const timeoutMs = cfg.timeoutMs ?? 300000;
  setTimeout(() => { console.log(`hard timeout after ${timeoutMs} ms (raise "timeoutMs" in config.json)`); process.exit(2); }, timeoutMs);
  const browser = await chromium.launch();
  const ctxOpts = (extra) => ({ viewport: cfg.viewport || { width: 1600, height: 900 }, locale: cfg.locale, timezoneId: cfg.timezone, ...extra });

  // Every PNG goes through here, so one run never writes the same file twice.
  const written = new Set();
  async function save(p, name, opts) {
    const file = `${out}/${name}.png`;
    const key = path.resolve(file).normalize().toLowerCase(); // macOS volumes ignore case
    if (written.has(key)) { console.log('fail', name, 'name already used'); return false; }
    await p.screenshot({ path: file, ...opts });
    written.add(key);
    return true;
  }

  async function open(extra, shotLogin) {
    const ctx = await browser.newContext(ctxOpts(extra));
    const p = await ctx.newPage();
    p.pending = new Set(); // requests in flight
    p.on('request', (r) => p.pending.add(r));
    for (const done of ['requestfinished', 'requestfailed']) p.on(done, (r) => p.pending.delete(r));
    if (cfg.login) {
      const l = cfg.login;
      await p.goto(cfg.base + l.path);
      if (shotLogin) await save(p, shotLogin);
      await p.getByLabel(new RegExp(l.email, 'i')).fill(process.env.AUDIT_EMAIL || '');
      await p.getByLabel(new RegExp(l.password, 'i')).first().fill(process.env.AUDIT_PASSWORD || '');
      await p.getByRole('button', { name: new RegExp(l.submit, 'i') }).click();
      if (l.waitUrl) await p.waitForURL(new RegExp(l.waitUrl));
    }
    return p;
  }

  async function goto(p, pg) {
    p.pending.clear();
    await p.goto(cfg.base + pg.path, { waitUntil: 'networkidle' });
  }

  // Scroll through the page once, then return to the top. A full-page shot does not scroll, so without
  // this, scroll-triggered reveals and lazy content stay hidden in it.
  async function reveal(p) {
    // shortcut: at most 60 viewports so an endless feed cannot hang the run; raise it for longer pages.
    await p.evaluate(async () => {
      for (let i = 0, y = 0; i < 60 && y < document.documentElement.scrollHeight; i++, y += innerHeight) {
        scrollTo({ top: y, behavior: 'instant' });
        await new Promise((r) => setTimeout(r, 150));
      }
    });
    // Quiet = nothing in flight for 500 ms. waitForLoadState('networkidle') returns at once after goto.
    // shortcut: gives up after 5 s; what is still loading then can be missing from the shots.
    for (let start = Date.now(), busy = start; Date.now() - start < 5000 && Date.now() - busy < 500;) {
      await p.waitForTimeout(100);
      if (p.pending.size) busy = Date.now();
    }
    await p.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await p.waitForTimeout(500);
  }

  // Extra viewport shots for pg.scroll items.
  async function scrollShots(p, pg) {
    for (const s of pg.scroll || []) {
      const name = `${pg.name}-${s.name}`;
      try {
        const problem = await p.evaluate(({ to, offset = 0 }) => {
          const el = to ? document.querySelector(to) : document.documentElement;
          if (!el) return `selector not found: ${to}`;
          // 'instant' so a page with CSS smooth scrolling is not caught mid-animation.
          scrollTo({ top: el.getBoundingClientRect().top + scrollY, behavior: 'instant' });
          if (to) {
            const r = el.getBoundingClientRect(); // bottom > -1: scroll positions are rounded
            if (!el.getClientRects().length || !(r.bottom > -1 && r.top < innerHeight && r.right >= 0 && r.left < innerWidth)) return `not in the viewport: ${to}`;
          }
          if (offset > 0 && document.documentElement.scrollHeight <= innerHeight) return 'window cannot scroll';
          scrollBy({ top: offset * innerHeight, behavior: 'instant' });
          return null;
        }, s);
        if (problem) { console.log('fail', name, problem); continue; }
        await p.waitForTimeout(settle);
        if (await save(p, name)) console.log('ok', name);
      } catch (e) { console.log('fail', name, String(e).split('\n')[0]); }
    }
  }

  async function shoot(p, pg, full) {
    try {
      await goto(p, pg);
      if (pg.clickFirst) { await p.locator(pg.clickFirst).first().click(); await p.waitForLoadState('networkidle'); }
      await p.waitForTimeout(settle);
      // A popup opened by clickFirst can close on scroll, so that viewport shot comes before the scroll pass.
      let saved = pg.clickFirst && await save(p, pg.name);
      await reveal(p);
      if (!pg.clickFirst) saved = await save(p, pg.name);
      if (full) saved = await save(p, `${pg.name}-full`, { fullPage: true }) && saved;
      const h = await p.evaluate(() => [document.documentElement.scrollHeight, document.documentElement.scrollWidth - innerWidth]);
      if (saved) console.log('ok', pg.name, 'height', h[0], h[1] > 0 ? `HORIZONTAL OVERFLOW ${h[1]}px` : '');
    } catch (e) { console.log('fail', pg.name, String(e).split('\n')[0]); return; }
    await scrollShots(p, pg);
  }

  const main = await open({}, cfg.login ? '00-login-desktop' : null);
  for (const pg of cfg.pages || []) await shoot(main, pg, true);

  if ((cfg.dark || []).length) { const d = await open({ colorScheme: 'dark' }); for (const pg of cfg.dark) await shoot(d, pg, false); }
  if ((cfg.mobile || []).length) {
    const m = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }, cfg.login ? '00-login-mobile' : null);
    for (const pg of cfg.mobile) {
      try {
        await goto(m, pg);
        await m.waitForTimeout(settle);
        await reveal(m);
        const saved = await save(m, pg.name, { fullPage: true });
        const ow = await m.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (saved) console.log('ok', pg.name, ow > 0 ? `HORIZONTAL OVERFLOW ${ow}px` : '');
      } catch (e) { console.log('fail', pg.name, String(e).split('\n')[0]); continue; }
      await scrollShots(m, pg);
    }
  }
  await browser.close();
  process.exit(0);
})();
