// Content in the UI: every topic of sd-topics.csv is shown with its exact link, second resources, sections in order,
// and the track pages work at phone, large-phone and tablet widths. Run against a fresh `node tests/server.js`.
const fs = require('fs'), path = require('path');
const { open, shot, check, assert, report, BASE } = require('./lib');
const { parseCsv } = require('../harness.js');
const rows = parseCsv(fs.readFileSync(path.join(__dirname, '..', '..', 'sd-topics.csv'), 'utf8')).filter(r => r.length > 1).slice(1);
const topics = t => rows.filter(r => r[0] === t && r[1] === 'topic');
const ICON = /^[^A-Za-z0-9(\["'`]+\s*/;
(async () => {
  const { browser, page, errors } = await open();
  await page.goto(BASE); await page.waitForTimeout(1800);
  if (await page.isVisible('[data-act="import-topics"]')) { await page.click('[data-act="import-topics"]'); await page.waitForTimeout(2500); }
  const view = async v => { await page.click(`.sidebar [data-view="${v}"]`); await page.waitForTimeout(600); };
  const domRows = id => page.$$eval(`#view-${id} .row[data-key]`, els => els.map(e => { const a = e.querySelector('a.r-title'); return { key: e.dataset.key, title: (a || e.querySelector('.r-title')).textContent.trim(), href: a ? a.getAttribute('href') : '' }; }));

  for (const id of ['hld', 'lld']) {
    await check(`${id.toUpperCase()}: every topic in the list is shown once, with its exact link`, async () => {
      await view(id);
      const shown = await domRows(id), want = topics(id);
      assert(shown.length === want.length, `shown ${shown.length}, expected ${want.length}`);
      const byTitle = Object.fromEntries(shown.map(s => [s.title, s]));
      const missing = [], wrong = [];
      want.forEach(r => { const t = r[2].replace(ICON, ''); const s = byTitle[t]; if (!s) missing.push(t); else if (s.href !== r[3]) wrong.push(t + ' → ' + s.href); });
      assert(!missing.length, 'missing: ' + missing.slice(0, 5).join(' | ')); assert(!wrong.length, 'wrong link: ' + wrong.slice(0, 3).join(' | '));
      assert(new Set(shown.map(s => s.key)).size === shown.length, 'duplicate keys');
    });
    await check(`${id.toUpperCase()}: sections appear in the same order as the list`, async () => {
      const ui = await page.$$eval(`#view-${id} .section-card .sec-title`, els => els.map(e => e.textContent.trim()));
      const want = []; rows.filter(r => r[0] === id && (r[1] === 'section' || (r[1] === 'topic' && ICON.test(r[2])))).forEach(r => want.push(r[2].replace(ICON, '')));
      assert(JSON.stringify(ui) === JSON.stringify(want), 'ui: ' + ui.join(' | ') + '\n    want: ' + want.join(' | '));
    });
  }
  await check('LLD: new sections are there (OOP, Class Relationships, Design Principles, Concurrency)', async () => {
    await view('lld'); const t = await page.textContent('#view-lld');
    ['OOP Fundamentals', 'Class Relationships', 'Design Principles', 'Concurrency and Multi-threading Concepts', 'Concurrency and Multi-threading Problems', 'Synchronization Primitives'].forEach(s => assert(t.includes(s), 'missing ' + s));
    ['DRY Principle', 'KISS Principle', 'SOLID Principles with Code', 'Memento', 'Deadlock', 'Print FooBar Alternately'].forEach(s => assert(t.includes(s), 'missing topic ' + s));
  });
  await check('LLD: every topic with a second (Scaler) resource shows it on the row and in the drawer with the exact link', async () => {
    await view('lld');
    const alts = topics('lld').filter(r => r[4]); assert(alts.length === 22, 'alts ' + alts.length + ' (22 GoF patterns have a Scaler page)');
    for (const r of alts) {
      const key = await page.$eval(`#view-lld .row[data-key] a.r-title[href="${r[3]}"]`, a => a.closest('.row').dataset.key);
      const chip = await page.$eval(`#view-lld .row[data-key="${key}"] .r-sub`, e => e.textContent); assert(chip.includes(r[4]), 'row chip for ' + r[2]);
      await page.click(`#view-lld .row[data-key="${key}"] .r-sub`); await page.waitForTimeout(350);
      const hrefs = await page.$$eval('#drawer .res-card, #drawer .res-card a', els => els.map(e => e.getAttribute('href')).filter(Boolean));
      assert(hrefs.includes(r[3]) && hrefs.includes(r[5]), r[2] + ': drawer links ' + hrefs.join(', '));
      await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    }
  });
  await check('HLD and LLD header resource links are the list’s resources', async () => {
    for (const id of ['hld', 'lld']) {
      await view(id); const hrefs = await page.$$eval(`#view-${id} a[href^="http"]:not(.r-title)`, as => as.map(a => a.getAttribute('href')));
      rows.filter(r => r[0] === id && r[1] === 'resource').forEach(r => assert(hrefs.includes(r[3]), id + ' resource ' + r[2]));
    }
  });
  await check('row titles open in a new tab (target=_blank, rel=noopener)', async () => {
    const bad = await page.$$eval('a.r-title', as => as.filter(a => a.target !== '_blank' || !/noopener/.test(a.rel)).length); assert(!bad, bad + ' links');
  });
  await browser.close();

  for (const vp of [{ w: 360, h: 760, n: 'phone-360' }, { w: 390, h: 844, n: 'phone-390' }, { w: 430, h: 932, n: 'phone-430' }, { w: 768, h: 1024, n: 'tablet-768' }, { w: 1024, h: 768, n: 'tablet-1024' }]) {
    await check(`${vp.n}: track pages fit the screen, rows are readable, navigation is reachable`, async () => {
      const m = await open({ viewport: { width: vp.w, height: vp.h }, mobile: vp.w < 1000 });
      try {
        await m.page.goto(BASE); await m.page.waitForTimeout(1800);
        for (const id of ['hld', 'lld', 'dashboard']) {
          const nav = m.page.locator(`[data-view="${id}"]:visible`).first(); await nav.click(); await m.page.waitForTimeout(500);
          const r = await m.page.evaluate(() => {
            const navEl = [...document.querySelectorAll('.bottom-nav, .sidebar')].find(e => getComputedStyle(e).display !== 'none');
            const nb = navEl.getBoundingClientRect();
            const clipped = [...document.querySelectorAll('.view.active .r-title')].filter(t => t.scrollWidth > t.clientWidth + 2).length;
            const offRight = [...document.querySelectorAll('.view.active .row, .view.active .card')].filter(e => e.getBoundingClientRect().right > innerWidth + 1).length;
            return { w: innerWidth, over: document.documentElement.scrollWidth - innerWidth, navOk: nb.bottom <= innerHeight + 1 && nb.right <= innerWidth + 1, clipped, offRight };
          });
          assert(r.w === vp.w, `${id}: layout width ${r.w}`); assert(r.over <= 1, `${id}: horizontal scroll ${r.over}px`);
          assert(r.navOk, `${id}: navigation off-screen`); assert(!r.offRight, `${id}: ${r.offRight} cards/rows cut off on the right`);
          assert(!r.clipped, `${id}: ${r.clipped} titles clipped`);
          if (id !== 'dashboard') await shot(m.page, `content-${vp.n}-${id}`);
        }
        const errs = m.errors.filter(e => !/favicon|404/.test(e)); assert(!errs.length, errs.join(' | '));
      } finally { await m.browser.close(); }
    });
  }
  await check('no JavaScript errors', async () => { const e = errors.filter(x => !/favicon|404/.test(x)); assert(!e.length, e.join(' | ')); });
  process.exit(report() ? 1 : 0);
})();
