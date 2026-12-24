// One-time render check of the audit artifact before publishing. Runs inside a Playwright container.
//   docker run --rm --network none -v "$PWD":/w -e NODE_PATH=<node_modules with playwright> <image> \
//     node /w/check-artifact.cjs /w/site/<file>.html '#ringkasan' '#halaman-<id>' '#mockup-<id>'
// Writes /w/chk/*.png (desktop 1400 + phone 390) and prints page errors / horizontal overflow.
// Note: the publish skeleton adds `[hidden]{display:none!important}`; the page must define it itself
// too, otherwise every view shows at once in this local check.
const fs = require('fs');
const { chromium } = require('playwright');
const [file, ...hashes] = process.argv.slice(2);
fs.mkdirSync('/w/chk', { recursive: true });
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const views = hashes.length ? hashes : ['#ringkasan'];
  for (const [w, h, tag] of [[1400, 900, 'desk'], [390, 844, 'hp']]) {
    for (const hash of views) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      p.on('pageerror', (e) => errs.push(`${hash} @${w}: ${e.message}`));
      await p.goto('file://' + file + hash);
      await p.waitForTimeout(400);
      const ow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (ow > 0) errs.push(`${hash} @${w}: horizontal overflow ${ow}px`);
      await p.screenshot({ path: `/w/chk/${tag}-${hash.replace(/\W/g, '') || 'root'}.png` });
      await p.close();
    }
  }
  console.log(errs.length ? errs.join('\n') : 'no errors');
  await b.close();
})();
