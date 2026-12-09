// Serves the project folder like GitHub Pages and checks the setup page.
const http = require('http'), fs = require('fs'), path = require('path');
const { open, shot, check, assert, report } = require('./lib');
const ROOT = path.join(__dirname, '..', '..');
const types = { '.html': 'text/html; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.gs': 'application/octet-stream' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('content-type', types[path.extname(f)] || 'text/plain'); fs.createReadStream(f).pipe(res);
}).listen(8801);
(async () => {
  const URL = 'http://localhost:8801/';
  let { browser, context, page, errors } = await open();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(URL); await page.waitForTimeout(1200);
  await check('title, favicon and branding', async () => {
    assert(/System Design Study Desk/.test(await page.title()));
    const ok = await page.evaluate(async () => { const i = new Image(); i.src = document.querySelector('link[rel=icon]').href; await i.decode(); return i.naturalWidth > 0; }); assert(ok, 'icon decodes');
  });
  await check('both files load with matching versions', async () => {
    const gs = await page.textContent('#m-gs'), ht = await page.textContent('#m-html'); const v = s => (s.match(/version (\S+)/) || [])[1];
    assert(v(gs) && v(gs) === v(ht), gs + ' / ' + ht);
  });
  await check('generated properties: OWNER_EMAIL lowercased, SETTINGS, TOPICS_CSV_URL on the same site', async () => {
    await page.fill('#email', 'Priya.Dev@Gmail.com'); await page.selectOption('#goal', '3'); await page.selectOption('#weekdays', 'weekdays'); await page.fill('#appname', 'Priya Desk'); await page.waitForTimeout(200);
    const t = await page.textContent('#props');
    assert(/priya\.dev@gmail\.com/.test(t), 'email'); assert(/"dailyGoal":3/.test(t) && /"skipWeekends":true/.test(t), 'settings ' + t.slice(0, 300));
    assert(t.includes('http://localhost:8801/sd-topics.csv') === false, 'http address must not be offered'); assert(/APP_NAME/.test(t));
    assert(/Available once this page is on GitHub Pages/.test(t), 'non-https hint');
    const pace = await page.textContent('#pace'); assert(/15 topics a week/.test(pace) && /\b222\b/.test(pace), pace);
  });
  await check('the CSV the import uses is reachable from the page', async () => {
    const r = await page.evaluate(() => fetch('sd-topics.csv').then(r => r.text())); assert(/^Track,Type,Title,Link/.test(r));
  });
  await check('copy buttons put the full Code.gs on the clipboard', async () => {
    await page.click('[data-copy="src/Code.gs"]'); await page.waitForTimeout(400);
    const clip = await page.evaluate(() => navigator.clipboard.readText()); assert(clip.length > 50000 && /function importTopics/.test(clip), 'clipboard ' + clip.length);
  });
  await check('sharing switches the deployment advice', async () => {
    await page.click('summary:has-text("Share with friends")'); await page.fill('#viewers', 'mentor@gmail.com'); await page.waitForTimeout(200);
    assert(/User accessing/.test(await page.textContent('#exec-as'))); assert(/ALLOWED_EMAILS/.test(await page.textContent('#props')));
    await page.fill('#viewers', '');
  });
  await check('form and checklist survive a reload', async () => {
    await page.check('#s1 label.done input'); await page.reload(); await page.waitForTimeout(800);
    assert(await page.inputValue('#email') === 'Priya.Dev@Gmail.com'); assert(/1 of 7 done/.test(await page.textContent('#prog-t')));
    await shot(page, 'setup-desktop');
  });
  await check('dark theme and 390 px phone layout without horizontal scroll', async () => {
    const m = await open({ viewport: { width: 390, height: 844 }, dark: true, mobile: true }); await m.page.goto(URL); await m.page.waitForTimeout(800);
    const over = await m.page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 1, 'overflow ' + over);
    await shot(m.page, 'setup-mobile'); await m.browser.close();
  });
  await check('no JavaScript errors', async () => assert(!errors.length, errors.join(' | ')));
  await browser.close(); srv.close();
  process.exit(report() ? 1 : 0);
})();
