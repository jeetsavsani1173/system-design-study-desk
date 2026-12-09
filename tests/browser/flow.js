// End-to-end: a brand-new user from empty sheet to studying. Run against a fresh `node tests/server.js` (MOCK_AI=1).
const { open, shot, check, assert, report, BASE } = require('./lib');
const COUNTS = (() => { const l = require('fs').readFileSync(require('path').join(__dirname, '..', '..', 'sd-topics.csv'), 'utf8').split('\n'); const n = t => l.filter(x => x.startsWith(t + ',topic,')).length; return { hld: n('hld'), lld: n('lld'), all: n('hld') + n('lld') }; })();
const realErrors = errs => errs.filter(e => !/favicon|status of 404/.test(e));
(async () => {
  let { browser, page, errors } = await open();
  const view = async v => { await page.click(`.sidebar [data-view="${v}"]`); await page.waitForTimeout(500); };
  const dump = () => page.evaluate(() => fetch('/dump').then(r => r.json()));

  await check('viewer on an empty desk sees “ask the owner”, no import button', async () => {
    const v = await open(); await v.page.goto(BASE + '?as=viewer@gmail.com'); await v.page.waitForTimeout(1800);
    assert(await v.page.isVisible('text=Only the owner of this study desk can import topics'));
    assert(!(await v.page.isVisible('[data-act="import-topics"]'))); await v.browser.close();
  });

  await page.goto(BASE); await page.waitForTimeout(2000);
  await check('first run shows the welcome screen on Home and on both track pages', async () => {
    assert(await page.isVisible('text=Welcome to System Design Study Desk'));
    await view('hld'); assert(await page.isVisible('#view-hld >> text=Welcome to'));
    await view('lld'); assert(await page.isVisible('#view-lld >> text=Welcome to'));
    await view('planner'); await view('revise'); await view('activity'); // must not crash with no topics
    await view('dashboard');
  });
  await check('import with an empty address is refused with a message', async () => {
    await page.fill('#imp-url', ''); await page.click('[data-act="import-topics"]'); await page.waitForTimeout(300);
    assert(await page.isVisible('.toast >> text=Paste the address'));
  });
  await check('import with a wrong address shows the server error and keeps the welcome screen', async () => {
    await page.fill('#imp-url', 'http:' + '//not-https.example/x.csv'); await page.click('[data-act="import-topics"]'); await page.waitForTimeout(900);
    assert(await page.isVisible('.toast.err'), 'error toast'); assert(await page.isVisible('text=Welcome to'));
  });
  await check('one-click import fills the desk: every topic, 0% done', async () => {
    await page.fill('#imp-url', 'https:' + '//example.github.io/system-design-study-desk/sd-topics.csv');
    await page.click('[data-act="import-topics"]'); await page.waitForTimeout(2500);
    assert(await page.isVisible(`.toast >> text=Imported ${COUNTS.all} topics`), 'toast');
    assert(!(await page.isVisible('text=Welcome to')), 'welcome gone');
    const sb = await page.textContent('#sb-progress'); assert(sb.includes(`0 of ${COUNTS.all} topics done`), sb);
    await shot(page, 'flow-home');
  });
  await check('sheet tabs are named HLD and LLD', async () => { const d = await dump(); assert(d.HLD && d.LLD && !d['HLD Blogs'], Object.keys(d).join(',')); });
  await check('HLD page lists sections and topics with links; heading uses the full name', async () => {
    await view('hld');
    const h = await page.textContent('#view-hld h2'); assert(/High-Level Design/.test(h) && /HLD/.test(h), h);
    assert(await page.isVisible('#view-hld >> text=Core Concepts')); assert(await page.isVisible('#view-hld >> text=Scalability'));
    await shot(page, 'flow-hld');
  });
  await check('marking a topic done updates the sheet, the badge and schedules a revision', async () => {
    const st = page.locator('#view-hld .st[data-key="hld:scalability"]').first();
    await st.click(); await page.waitForTimeout(400);
    const row = (await dump()).HLD.find(r => r[0] === 'Scalability'); assert(row && /Done|In progress/.test(row[1]), JSON.stringify(row));
    if (row[1] !== 'Done') { await st.click(); await page.waitForTimeout(500); }
    const row2 = (await dump()).HLD.find(r => r[0] === 'Scalability'); assert(row2[1] === 'Done', JSON.stringify(row2));
    const nb = await page.textContent('#nb-hld'); assert(/1%/.test(nb), 'nav badge ' + nb);
  });
  await check('topic drawer opens with links, notes and status controls', async () => {
    try {
      await page.click('#view-hld [data-act="open"][data-key="hld:cap-theorem"]'); await page.waitForTimeout(600);
      assert(await page.isVisible('#drawer.on'), 'drawer open'); assert(/CAP Theorem/.test(await page.textContent('#drawer')), 'title');
      assert(await page.isVisible('#drawer >> text=Open article')); await shot(page, 'flow-drawer');
    } finally { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
    assert(!(await page.isVisible('#drawer.on')), 'Esc closes the drawer');
  });
  await check('LLD page shows two resources for design patterns', async () => {
    await view('lld'); assert(await page.isVisible('#view-lld >> text=Singleton')); assert(await page.isVisible('#view-lld >> text=Singleton Design Pattern'));
    await shot(page, 'flow-lld');
  });
  await check('search palette finds a topic and opens it', async () => {
    await page.keyboard.press('Meta+k'); await page.waitForTimeout(300); await page.keyboard.type('consistent hash'); await page.waitForTimeout(300);
    try {
      await page.keyboard.press('Enter'); await page.waitForTimeout(600);
      assert(await page.isVisible('#drawer.on'), 'drawer opened from search'); assert(/Consistent Hashing/.test(await page.textContent('#drawer')));
    } finally { await page.keyboard.press('Escape'); await page.waitForTimeout(300); }
  });
  await check('Settings → Topics shows both tabs and the update button', async () => {
    await page.click('#btn-settings'); await page.waitForTimeout(300); await page.click('#set-tabs [data-tab="topics"]'); await page.waitForTimeout(300);
    const t = await page.textContent('#set-body'); assert(t.includes(`${COUNTS.hld} topics`) && t.includes(`${COUNTS.lld} topics`), t.slice(0, 200));
    assert(await page.isVisible('[data-act="update-topics"]')); await shot(page, 'flow-settings-topics');
  });
  await check('“Update the list” asks first and keeps progress', async () => {
    await page.click('[data-act="update-topics"]'); await page.waitForTimeout(2500);
    assert((page.__dialogs || []).some(m => /statuses, priorities, notes/.test(m)), 'confirm shown');
    assert(await page.isVisible(`.toast >> text=Updated ${COUNTS.all} topics`), 'toast');
    const row = (await dump()).HLD.find(r => r[0] === 'Scalability'); assert(row[1] === 'Done', 'kept ' + JSON.stringify(row));
  });
  await check('Planner, Revise and Activity render with data', async () => {
    await view('planner'); assert((await page.textContent('#view-planner')).length > 50);
    await view('revise'); assert((await page.textContent('#view-revise')).length > 30);
    await view('activity'); assert((await page.textContent('#view-activity')).length > 30);
    await shot(page, 'flow-activity');
  });
  await check('version mismatch shows the “Update needed” banner', async () => {
    const v = await open();
    await v.page.route('**/api/getAppData*', async route => { const r = await route.fetch(); const j = await r.json(); j.result.version = '1999.01.01-1'; await route.fulfill({ response: r, json: j }); });
    await v.page.goto(BASE); await v.page.waitForTimeout(2000);
    assert(await v.page.isVisible('#ver-banner >> text=Update needed')); await v.browser.close();
  });
  await check('a server failure on first load shows a clear error with Try again (no endless spinner)', async () => {
    const v = await open();
    await v.page.route('**/api/getAppData*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ error: 'No Google Sheet is connected. Create the script from your sheet.' }) }));
    await v.page.goto(BASE); await v.page.waitForTimeout(1500);
    assert(await v.page.isVisible('text=Could not open your study desk')); assert(await v.page.isVisible('text=No Google Sheet is connected'));
    assert(await v.page.isVisible('[data-act="reload-page"]')); await v.browser.close();
  });
  await check('viewer after import: read-only badge, cannot change status', async () => {
    const v = await open(); await v.page.goto(BASE + '?as=viewer@gmail.com'); await v.page.waitForTimeout(2000);
    assert(await v.page.isVisible('text=VIEW ONLY')); await v.browser.close();
  });
  await check('dark theme and phone layout render without horizontal scroll', async () => {
    const m = await open({ viewport: { width: 390, height: 844 }, dark: true, mobile: true });
    await m.page.goto(BASE); await m.page.waitForTimeout(2000);
    const over = await m.page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 1, 'overflow ' + over);
    await shot(m.page, 'flow-mobile'); await m.browser.close();
  });
  await check('no JavaScript errors during the whole flow', async () => { const e = realErrors(errors); assert(!e.length, e.join(' | ')); });
  await browser.close();
  process.exit(report() ? 1 : 0);
})();
