// Checks that capture.cjs scrolls: reveals and lazy images are in the full-page shots, `scroll` items land
// where asked or say 'fail', and no file is written twice. Runs INSIDE a Playwright container:
//   docker run --rm --network none -v "$PWD":/w -e NODE_PATH=/app/node_modules <playwright image> \
//     node /w/tests/capture-scroll.test.cjs
// BASE_CAPTURE=<older capture.cjs> additionally compares the file names both scripts write.
// CAPTURE=<capture.cjs> tests that script instead of the one in this repo.
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const script = process.env.CAPTURE || path.resolve(__dirname, '../skills/audit-ui-visual/scripts/capture.cjs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'capture-scroll-'));

const server = http.createServer((req, res) => {
  if (req.url === '/hang') return; // never answered
  if (req.url === '/slow.svg') {
    return setTimeout(() => {
      res.writeHead(200, { 'content-type': 'image/svg+xml', 'cache-control': 'no-store' });
      res.end('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="#f0f"/></svg>');
    }, 1500);
  }
  const file = path.join(__dirname, 'fixture', path.basename(req.url));
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(fs.readFileSync(file));
});

// Async spawn: spawnSync would block the server above.
function capture(label, cfg, file = script) {
  const out = path.join(tmp, label);
  const cfgPath = path.join(tmp, `${label}.json`);
  fs.writeFileSync(cfgPath, JSON.stringify({ base: `http://127.0.0.1:${server.address().port}`, out, settleMs: 0, viewport: { width: 1600, height: 900 }, ...cfg }));
  return new Promise((resolve) => {
    const child = spawn('node', [file, cfgPath], { env: { ...process.env, NODE_PATH: process.env.NODE_PATH || '' } });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    child.on('close', (status) => {
      console.log(`--- run ${label}: exit ${status}\n${log}`);
      resolve({ out, log, status, files: fs.existsSync(out) ? fs.readdirSync(out).sort() : [] });
    });
  });
}

const RED = '255,0,0', GREEN = '0,255,0', BLUE = '0,0,255', WHITE = '255,255,255', PINK = '255,0,255';
const failures = [];
function check(ok, what) { if (!ok) { failures.push(what); console.log('not ok:', what); } }

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Checks one pixel of a PNG through a canvas (a data: image does not taint it). Negative y counts from the bottom.
  async function pixel(run, name, x, y, want, what) {
    const file = path.join(run.out, name);
    if (!fs.existsSync(file)) return check(false, `${what}: ${name} was not written`);
    await page.setContent(`<img src="data:image/png;base64,${fs.readFileSync(file).toString('base64')}">`);
    const got = await page.evaluate(async ([px, py]) => {
      const img = document.images[0];
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      return [...g.getImageData(px, py < 0 ? c.height + py : py, 1, 1).data].slice(0, 3).join();
    }, [x, y]);
    check(got === want, `${what}: ${name} at ${x},${y} is ${got}, want ${want}`);
  }
  const lines = (run, re) => run.log.split('\n').filter((l) => re.test(l)).length;
  function refused(run, name, what) {
    check(lines(run, new RegExp(`^fail ${name} `)) === 1, `${what}: one 'fail ${name}' line`);
    check(lines(run, new RegExp(`^ok ${name}( |$)`)) === 0, `${what}: no 'ok ${name}' line`);
    check(!run.files.includes(`${name}.png`), `${what}: ${name}.png must not be written`);
  }

  // Reveal, lazy images, positions and unreachable positions.
  const s = await capture('scroll', {
    pages: [
      { name: 'p', path: '/page.html', scroll: [
        { name: 'b', to: '#b' },
        { name: 'b-half', to: '#b', offset: 0.5 },
        { name: 'two', offset: 2 },
        { name: 'one', offset: 1 },
        { name: 'past', to: '#a', offset: 1.5 },
        { name: 'end', to: '#c', offset: 1 },
        { name: 'missing', to: '#nope' },
        { name: 'after', to: '#b' },
      ] },
      { name: 'lazy', path: '/lazy.html', scroll: [{ name: 'img', to: 'img' }] },
      { name: 'in', path: '/inner.html', scroll: [
        { name: 'deep', to: '#deep' },
        { name: 'offset', offset: 1 },
        { name: 'to-offset', to: '#first', offset: 0.5 },
        { name: 'first', to: '#first' },
      ] },
      { name: 'pop', path: '/popup.html', clickFirst: 'button' },
      { name: 'short', path: '/blue.html', scroll: [{ name: 'down', to: '#only', offset: 1 }, { name: 'only', to: '#only' }] },
    ],
    dark: [{ name: 'd', path: '/page.html', scroll: [{ name: 'b', to: '#b' }] }],
    mobile: [
      { name: 'm', path: '/page.html', scroll: [{ name: 'c', to: '#c' }, { name: 'b-half', to: '#b', offset: 0.5 }] },
      { name: 'mlazy', path: '/lazy.html' },
    ],
  });
  check(s.status === 0, `A4: exit code ${s.status}, want 0`);
  // A1: the box in section c is white only if the IntersectionObserver fired before the full-page shot.
  await pixel(s, 'p-full.png', 50, 2 * 900 + 50, WHITE, 'A1 desktop reveal');
  await pixel(s, 'm.png', 50, 2 * 844 + 50, WHITE, 'A1 mobile reveal');
  await pixel(s, 'lazy-full.png', 50, 5 * 900 + 50, WHITE, 'A1 desktop reveals once scrolling rests');
  await pixel(s, 'mlazy.png', 50, 5 * 844 + 50, WHITE, 'A1 mobile reveals once scrolling rests');
  // A2
  await pixel(s, 'p.png', 300, 10, RED, 'A2 viewport shot from the top');
  await pixel(s, 'd.png', 300, 10, RED, 'A2 dark viewport shot from the top');
  await pixel(s, 'lazy.png', 300, 10, RED, 'A2 long smooth-scrolling page is back at the top');
  // clickFirst: the viewport shot is taken before the scroll pass, which still runs for the full-page shot.
  await pixel(s, 'pop.png', 400, 300, PINK, 'popup that closes on scroll is in the viewport shot');
  await pixel(s, 'pop-full.png', 50, 1850, WHITE, 'clickFirst page is still scrolled before its full-page shot');
  // A3
  await pixel(s, 'p-b.png', 300, 10, GREEN, 'A3 to (top edge)');
  await pixel(s, 'p-b.png', 300, -10, GREEN, 'A3 to (bottom edge)');
  await pixel(s, 'p-b-half.png', 300, 10, GREEN, 'A3 offset (top edge)');
  await pixel(s, 'p-b-half.png', 300, -10, BLUE, 'A3 offset (bottom edge)');
  await pixel(s, 'p-two.png', 300, 10, BLUE, 'A3 offset without to');
  await pixel(s, 'p-one.png', 300, 10, GREEN, 'A3 offset without to counts from the top, not from the previous item');
  await pixel(s, 'p-past.png', 300, 10, GREEN, 'A4 target may leave the viewport through its offset (top edge)');
  await pixel(s, 'p-past.png', 300, -10, BLUE, 'A4 target may leave the viewport through its offset (bottom edge)');
  await pixel(s, 'lazy-img.png', 50, -100, PINK, 'A4 target at the very end of the document is fine');
  await pixel(s, 'd-b.png', 300, 10, GREEN, 'A3 dark');
  await pixel(s, 'm-c.png', 300, 200, BLUE, 'A3 mobile to');
  await pixel(s, 'm-b-half.png', 300, 10, GREEN, 'A3 mobile offset (top edge)');
  await pixel(s, 'm-b-half.png', 300, -10, BLUE, 'A3 mobile offset (bottom edge)');
  // A4
  await pixel(s, 'p-end.png', 300, 10, BLUE, 'A4 offset cut off at the end of the document is fine');
  refused(s, 'p-missing', 'A4a missing selector');
  await pixel(s, 'p-after.png', 300, 10, GREEN, 'A4 items after a failed one still run');
  refused(s, 'in-deep', 'A4b target only reachable by an inner scroller');
  refused(s, 'in-offset', 'A4c offset on a window that cannot scroll');
  refused(s, 'in-to-offset', 'A4c to + offset on a window that cannot scroll');
  refused(s, 'short-down', 'A4c offset on a short page');
  await pixel(s, 'in-first.png', 300, 10, RED, 'A4 visible target without offset is fine');
  check(s.files.includes('short-only.png'), 'A4 short page item without offset is written');
  // A6: the image is served 1.5 s late and only requested near the bottom.
  await pixel(s, 'lazy-full.png', 50, -100, PINK, 'A6 lazy image desktop');
  await pixel(s, 'mlazy.png', 50, -100, PINK, 'A6 lazy image mobile');

  // A5: nothing is written twice, whatever the order.
  const login = { path: '/login.html', email: 'email', password: 'kata sandi', submit: 'masuk' };
  const n = await capture('names', {
    login,
    pages: [
      { name: 'p', path: '/page.html', scroll: [
        { name: 'x', to: '#b' },
        { name: 'x', to: '#c' },
        { name: 'full', to: '#b' },
        { name: 'Full', to: '#b' },
      ] },
      { name: 'p-x', path: '/blue.html' },
      { name: 'q-y', path: '/blue.html' },
      { name: 'q', path: '/page.html', scroll: [{ name: 'y', to: '#b' }] },
      { name: 'dup', path: '/page.html' },
      { name: 'dup', path: '/blue.html' },
      { name: '00-login-desktop', path: '/blue.html' },
    ],
    dark: [{ name: 'q', path: '/blue.html' }],
    mobile: [{ name: 'q-full', path: '/blue.html' }],
  });
  check(n.status === 0, `A5: exit code ${n.status}, want 0`);
  const failed = (name, count = 1) => check(lines(n, new RegExp(`^fail ${name} name already used`)) === count, `A5: ${count} 'fail ${name}' line(s)`);
  failed('p-x', 2); // item vs item, then page vs item
  await pixel(n, 'p-x.png', 300, 10, GREEN, 'A5 first p-x is kept');
  failed('p-full');
  await pixel(n, 'p-full.png', 300, 10, RED, "A5 item named 'full' leaves the full-page shot");
  failed('p-Full');
  check(!n.files.includes('p-Full.png'), 'A5 names that differ only in case');
  failed('q-y');
  await pixel(n, 'q-y.png', 300, 10, BLUE, 'A5 item vs another page');
  failed('q');
  await pixel(n, 'q.png', 300, 10, RED, 'A5 dark page vs desktop page');
  failed('q-full');
  await pixel(n, 'q-full.png', 300, 10, RED, 'A5 mobile page vs desktop page');
  failed('dup');
  failed('dup-full');
  await pixel(n, 'dup.png', 300, 10, RED, 'A5 two pages with one name');
  await pixel(n, 'dup-full.png', 300, 10, RED, 'A5 two pages with one name (full)');
  check(lines(n, /^ok dup /) === 1, "A5: only the first 'dup' is ok");
  failed('00-login-desktop');
  await pixel(n, '00-login-desktop.png', 300, 10, WHITE, 'A5 login shot is kept');

  // A6: a request that never ends does not hang the run.
  const h = await capture('hang', { timeoutMs: 45000, pages: [{ name: 'h', path: '/hang.html' }] });
  check(h.status === 0 && lines(h, /^ok h height/) === 1, `A6 never-quiet network: exit ${h.status}`);

  // A7: same file names and log lines as before for a config without the new items.
  const old = {
    login,
    pages: [{ name: '01', path: '/page.html' }, { name: '02', path: '/blue.html' }],
    dark: [{ name: '03-dark', path: '/page.html' }],
    mobile: [{ name: '04-mobile', path: '/page.html' }],
  };
  const want = ['00-login-desktop.png', '00-login-mobile.png', '01-full.png', '01.png', '02-full.png', '02.png', '03-dark.png', '04-mobile.png'];
  const c = await capture('compat', old);
  check(c.status === 0 && c.files.join() === want.join(), `A7 file names: ${c.files.join()}`);
  for (const name of ['01', '02', '03-dark']) check(lines(c, new RegExp(`^ok ${name} height \\d+`)) === 1, `A7 'ok ${name} height' line`);
  check(lines(c, /^ok 04-mobile/) === 1, "A7 'ok 04-mobile' line");
  if (process.env.BASE_CAPTURE) {
    const b = await capture('base', old, process.env.BASE_CAPTURE);
    check(b.status === 0 && b.files.join() === c.files.join(), `A7 base script writes: ${b.files.join()}`);
  }

  // A8
  const t = await capture('timeout', { timeoutMs: 1, pages: [] });
  check(t.status === 2 && /hard timeout.*timeoutMs/.test(t.log), 'A8 hard timeout names timeoutMs');

  await browser.close();
  server.closeAllConnections();
  server.close();
  console.log(failures.length ? `FAIL capture-scroll: ${failures.length} check(s)\n- ${failures.join('\n- ')}` : 'PASS capture-scroll');
  process.exitCode = failures.length ? 1 : 0;
})().catch((e) => { console.log('FAIL capture-scroll:', e); process.exit(1); });
