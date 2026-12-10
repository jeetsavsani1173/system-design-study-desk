// The setup page (index.html) — the first thing a new user sees. Served like GitHub Pages from the project folder.
const http = require('http'), fs = require('fs'), path = require('path');
const { open, shot, check, assert, report } = require('./lib');
const ROOT = path.join(__dirname, '..', '..');
const types = { '.html': 'text/html; charset=utf-8', '.csv': 'text/csv; charset=utf-8', '.gs': 'application/octet-stream' };
const PORT = Number(process.env.SETUP_PORT || 8801);
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('404'); }
  res.setHeader('content-type', types[path.extname(f)] || 'text/plain'); fs.createReadStream(f).pipe(res);
}).listen(PORT);
const TOPICS = fs.readFileSync(path.join(ROOT, 'sd-topics.csv'), 'utf8').split('\n').filter(l => /^(hld|lld),topic,/.test(l)).length;
(async () => {
  const URL = 'http://localhost:' + PORT + '/';
  const { browser, context, page, errors } = await open();
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto(URL); await page.evaluate(() => localStorage.clear()); await page.reload(); await page.waitForTimeout(1000);
  const isOpen = n => page.evaluate(k => !document.querySelector('#s' + k).classList.contains('closed'), n);
  const openStep = async n => { if (!(await isOpen(n))) { await page.click('#s' + n + ' .step-h'); await page.waitForTimeout(100); } };

  await check('title, favicon, hero and topic count', async () => {
    assert(/System Design Study Desk/.test(await page.title()));
    assert(await page.evaluate(async () => { const i = new Image(); i.src = document.querySelector('link[rel=icon]').href; await i.decode(); return i.naturalWidth > 0; }), 'icon decodes');
    assert((await page.textContent('#topic-count')) === String(TOPICS), 'topic count matches the CSV');
    assert(await page.isVisible('.arch'), 'how-it-fits diagram'); assert(await page.isVisible('.need'), 'what you need');
  });
  await check('first visit: only step 1 open (guided), 0% progress, step 1 is current', async () => {
    assert(await isOpen(1), 'step 1 open'); for (let k = 2; k <= 7; k++) assert(!(await isOpen(k)), 'step ' + k + ' collapsed');
    assert((await page.getAttribute('#s2 .step-h', 'aria-expanded')) === 'false');
    assert((await page.textContent('#pct')) === '0%'); assert(/0 of 7 done/.test(await page.textContent('#prog-t')));
    assert(await page.evaluate(() => document.querySelector('#s1').classList.contains('cur')));
    assert(!(await page.isVisible('#finish')), 'no finish card yet');
  });
  await check('both files load with matching versions', async () => {
    await page.waitForFunction(() => !/loading/.test(document.querySelector('#m-gs').textContent + document.querySelector('#m-html').textContent), null, { timeout: 10000 });
    const gs = await page.textContent('#m-gs'), ht = await page.textContent('#m-html'); const v = s => (s.match(/version (\S+)/) || [])[1];
    assert(v(gs) && v(gs) === v(ht), gs + ' / ' + ht); assert(await page.isHidden('#file-warn'));
  });
  await check('email: invalid → inline error and OWNER_EMAIL value disabled; valid → ✓ and lowercased value', async () => {
    await page.fill('#email', 'priya.dev@'); await page.waitForTimeout(150);
    assert(/doesn’t look like an email/.test(await page.textContent('#email-msg'))); assert(await page.evaluate(() => document.querySelector('#email').classList.contains('bad')));
    assert(await page.isDisabled('[data-copy-v="0"]'), 'value button disabled'); assert(/Enter your Google email/.test(await page.textContent('#props')));
    await page.fill('#email', 'Priya.Dev@Gmail.com'); await page.waitForTimeout(150);
    assert(/Looks good/.test(await page.textContent('#email-msg'))); assert(await page.isEnabled('[data-copy-v="0"]'));
    assert(/priya\.dev@gmail\.com/.test(await page.textContent('#props'))); assert(/Priya\.Dev@Gmail\.com/.test(await page.textContent('#email-echo')));
  });
  await check('settings JSON, pace and http-only hint for TOPICS_CSV_URL', async () => {
    await page.selectOption('#goal', '3'); await page.selectOption('#weekdays', 'weekdays'); await page.fill('#appname', 'Priya Desk'); await page.waitForTimeout(150);
    const t = await page.textContent('#props');
    assert(/"dailyGoal":3/.test(t) && /"skipWeekends":true/.test(t), 'settings'); assert(/APP_NAME/.test(t) && /Priya Desk/.test(t), 'app name');
    assert(/Available once this page is on GitHub Pages/.test(t), 'non-https hint'); assert(await page.isDisabled('[data-copy-v="2"]'), 'no http address offered');
    const pace = await page.textContent('#pace'); assert(/15 topics a week/.test(pace) && new RegExp('\\b' + TOPICS + '\\b').test(pace), pace);
  });
  await check('target date: past date warns and is not used for pace; future date adds a per-day pace', async () => {
    await page.fill('#target', '2020-01-01'); await page.waitForTimeout(150);
    assert(/in the past/.test(await page.textContent('#target-msg'))); assert(!/target date you need/.test(await page.textContent('#pace')));
    const future = new Date(Date.now() + 60 * 86400000).toISOString().slice(0, 10);
    await page.fill('#target', future); await page.waitForTimeout(150);
    assert(!(await page.textContent('#target-msg'))); assert(/a day/.test(await page.textContent('#pace')));
    assert(new RegExp('"targetDate":"' + future + '"').test(await page.textContent('#props')));
  });
  await check('standalone sheet link: bad link → error; full URL → SPREADSHEET_ID card', async () => {
    await openStep(2); await page.click('#s2 summary'); await page.fill('#sheeturl', 'https://docs.google.com/spreadsheets/'); await page.waitForTimeout(150);
    assert(/No sheet ID found/.test(await page.textContent('#sheet-msg'))); assert(!/SPREADSHEET_ID/.test(await page.textContent('#props')));
    await page.fill('#sheeturl', 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0'); await page.waitForTimeout(150);
    assert(/Sheet ID found/.test(await page.textContent('#sheet-msg'))); assert(/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/.test(await page.textContent('#props')));
    await page.fill('#sheeturl', ''); await page.waitForTimeout(100);
  });
  await check('sharing switches the deployment advice and lists emails cleanly', async () => {
    await page.click('#s1 summary'); await page.fill('#viewers', ' mentor@gmail.com ;  coach@gmail.com '); await page.waitForTimeout(150);
    assert(/User accessing/.test(await page.textContent('#exec-as'))); assert(/Anyone with a Google account/.test(await page.textContent('#access')));
    assert(/mentor@gmail\.com,coach@gmail\.com/.test(await page.textContent('#props')), 'clean list');
    await page.fill('#viewers', ''); await page.waitForTimeout(100); assert(/Only myself/.test(await page.textContent('#access')));
  });
  await check('copy buttons: full Code.gs on the clipboard and a “✓ Copied” confirmation; property value copies exactly', async () => {
    await openStep(3); await openStep(4); await page.click('[data-copy="src/Code.gs"]'); await page.waitForTimeout(400);
    const clip = await page.evaluate(() => navigator.clipboard.readText()); assert(clip.length > 50000 && /function importTopics/.test(clip), 'clipboard ' + clip.length);
    assert(/Copied/.test(await page.textContent('[data-copy="src/Code.gs"]')), 'button confirms');
    await page.click('[data-copy-v="1"]'); await page.waitForTimeout(200);
    const v = await page.evaluate(() => navigator.clipboard.readText()); assert(JSON.parse(v).dailyGoal === 3, 'SETTINGS value is valid JSON: ' + v);
    await page.click('[data-copy-k="0"]'); await page.waitForTimeout(200); assert((await page.evaluate(() => navigator.clipboard.readText())) === 'OWNER_EMAIL');
  });
  await check('“Continue” collapses the step, opens the next and updates progress', async () => {
    for (let k = 2; k <= 7; k++) if (await isOpen(k)) await page.click('#s' + k + ' .step-h');
    await page.click('[data-next="1"]'); await page.waitForTimeout(500);
    assert(!(await isOpen(1)) && await isOpen(2), 'collapse/open'); assert((await page.textContent('#pct')) === '14%');
    assert(await page.evaluate(() => document.querySelector('#toc li[data-s="1"]').classList.contains('done') && document.querySelector('#toc li[data-s="2"]').classList.contains('cur')), 'rail');
    assert(await page.isVisible('#s1 .state'), 'done badge');
  });
  await check('a finished step reopens by click and by keyboard (Enter), and closes again', async () => {
    await page.click('#s1 .step-h'); await page.waitForTimeout(150); assert(await isOpen(1), 'click opens');
    await page.focus('#s1 .step-h'); await page.keyboard.press('Enter'); await page.waitForTimeout(150); assert(!(await isOpen(1)), 'Enter closes');
    assert((await page.getAttribute('#s1 .step-h', 'aria-expanded')) === 'false');
  });
  await check('progress, answers and collapsed steps survive a reload', async () => {
    await page.reload(); await page.waitForTimeout(900);
    assert((await page.inputValue('#email')) === 'Priya.Dev@Gmail.com'); assert((await page.inputValue('#goal')) === '3');
    assert(!(await isOpen(1)) && await isOpen(2)); assert((await page.textContent('#pct')) === '14%');
    await shot(page, 'setup-desktop');
  });
  await check('finishing every step shows “You’re all set” at 100%', async () => {
    for (let k = 2; k <= 7; k++) { await page.click(`[data-next="${k}"]`); await page.waitForTimeout(250); }
    assert(await page.isVisible('#finish')); assert((await page.textContent('#pct')) === '100%'); assert(/All done/.test(await page.textContent('#mprog-t')));
    await shot(page, 'setup-finished');
  });
  await check('“Start over” asks first, then reopens step 1 only and resets progress (answers kept)', async () => {
    await page.click('#reset'); await page.waitForTimeout(400);
    assert(await isOpen(1), 'step 1 reopened'); for (let k = 2; k <= 7; k++) assert(!(await isOpen(k)), 'step ' + k + ' collapsed');
    assert((await page.textContent('#pct')) === '0%'); assert(!(await page.isVisible('#finish'))); assert((await page.inputValue('#email')) === 'Priya.Dev@Gmail.com');
  });
  await check('rail links jump to a step and open it', async () => {
    await page.click('[data-next="1"]'); await page.waitForTimeout(300); assert(!(await isOpen(1)));
    await page.click('#toc a[href="#s1"]'); await page.waitForTimeout(400); assert(await isOpen(1));
  });
  await check('when the files can’t be loaded (opened outside GitHub Pages), a clear warning appears and copy says so', async () => {
    const v = await open(); await v.page.route('**/src/**', r => r.fulfill({ status: 404, body: 'nope' }));
    await v.page.goto(URL); await v.page.waitForTimeout(800); await v.page.click('#s3 .step-h'); await v.page.waitForTimeout(150);
    assert(await v.page.isVisible('#file-warn'), 'warning'); assert(/open on GitHub/.test(await v.page.textContent('#m-gs')));
    await v.page.click('[data-copy="src/Index.html"]'); await v.page.waitForTimeout(300); assert(/Couldn’t load/.test(await v.page.textContent('#toast')));
    await v.browser.close();
  });
  await check('dark theme toggle persists', async () => {
    await page.click('#theme'); await page.waitForTimeout(150); const t = await page.getAttribute('html', 'data-theme');
    await page.reload(); await page.waitForTimeout(600); assert((await page.getAttribute('html', 'data-theme')) === t, 'kept ' + t);
    await shot(page, 'setup-' + t);
  });
  for (const vp of [{ w: 360, h: 760 }, { w: 390, h: 844 }, { w: 430, h: 932 }, { w: 768, h: 1024 }]) {
    await check(`${vp.w} px: fits the screen, compact progress bar instead of the rail, buttons reachable`, async () => {
      const m = await open({ viewport: { width: vp.w, height: vp.h }, mobile: true }); await m.page.goto(URL); await m.page.waitForTimeout(800);
      await m.page.evaluate(() => document.querySelectorAll('.step.closed .step-h').forEach(h => h.click())); await m.page.waitForTimeout(200); // measure every step's content
      const r = await m.page.evaluate(() => ({ w: innerWidth, over: document.documentElement.scrollWidth - innerWidth, rail: getComputedStyle(document.querySelector('.rail')).display, mprog: getComputedStyle(document.querySelector('.mprog')).display,
        offRight: [...document.querySelectorAll('.step, .prop, .file, .btn')].filter(e => e.offsetParent && e.getBoundingClientRect().right > innerWidth + 1).length }));
      assert(r.w === vp.w, 'width ' + r.w); assert(r.over <= 1, 'horizontal scroll ' + r.over); assert(!r.offRight, r.offRight + ' elements cut off');
      assert(r.rail === 'none' && r.mprog === 'flex', 'progress ' + r.rail + '/' + r.mprog);
      await m.page.fill('#email', 'a@b.co'); await m.page.click('[data-next="1"]'); await m.page.waitForTimeout(500);
      assert(/Step 2 of 7/.test(await m.page.textContent('#mprog-t')), 'mobile progress');
      await shot(m.page, 'setup-' + vp.w); const errs = m.errors; await m.browser.close(); assert(!errs.length, errs.join(' | '));
    });
  }
  await check('no JavaScript errors', async () => assert(!errors.length, errors.join(' | ')));
  await browser.close(); srv.close();
  process.exit(report() ? 1 : 0);
})();
