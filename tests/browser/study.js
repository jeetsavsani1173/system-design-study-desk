// Study features after import: AI notes (demo AI), manual notes, flashcards + drill, revision, auto-plan, filters, priority.
const { open, shot, check, assert, report, BASE } = require('./lib');
const realErrors = errs => errs.filter(e => !/favicon|status of 404/.test(e));
(async () => {
  const { browser, page, errors } = await open();
  const view = async v => { await page.click(`.sidebar [data-view="${v}"]`); await page.waitForTimeout(500); };
  const openTopic = async key => { await view(key.split(':')[0]); await page.click(`#view-${key.split(':')[0]} [data-act="open"][data-key="${key}"]`); await page.waitForTimeout(600); assert(await page.isVisible('#drawer.on'), 'drawer'); };
  const closeAll = async () => { for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await page.waitForTimeout(200); } };
  const item = key => page.evaluate(k => fetch('/api/getAppData', { method: 'POST', body: '[]' }).then(r => r.json()).then(j => j.result.tracks.flatMap(t => t.items).find(i => i.key === k)), key);
  await page.goto(BASE); await page.waitForTimeout(2000);
  if (await page.isVisible('[data-act="import-topics"]')) { await page.click('[data-act="import-topics"]'); await page.waitForTimeout(2500); }
  // Own setup so this suite runs on any fresh desk: one finished topic (revision due in 3 days).
  await page.evaluate(() => fetch('/api/updateItem', { method: 'POST', body: JSON.stringify(['hld:scalability', { status: 'done' }]) }));
  await page.reload(); await page.waitForTimeout(1800);

  await check('AI notes: fetch the article, generate notes + flashcards, save', async () => {
    try {
      await openTopic('hld:availability');
      await page.click('#drawer [data-act="ai-notes"]'); await page.waitForTimeout(1500);
      const art = await page.inputValue('#ai-article'); assert(art.length > 200, 'article fetched: ' + art.length);
      await page.click('#ai-gen'); await page.waitForTimeout(2500);
      await shot(page, 'study-ai-generated');
      if (await page.isVisible('#ai-save') && await page.isEnabled('#ai-save')) { await page.click('#ai-save'); await page.waitForTimeout(1200); }
      const it = await item('hld:availability');
      assert(Object.keys(it.study).length === 6, 'notes saved: ' + JSON.stringify(Object.keys(it.study))); assert(it.cards.length === 2, 'cards saved: ' + it.cards.length);
    } finally { await closeAll(); }
  });
  await check('copy-paste AI (no key path): prompt is built and contains the topic', async () => {
    try {
      await openTopic('hld:cap-theorem');
      await page.click('#drawer [data-act="ai-notes"]'); await page.waitForTimeout(1500);
      const modes = await page.$('#ai-modes'); if (modes) { const b = await modes.$('button:not(.on)'); if (b) { await b.click(); await page.waitForTimeout(500); } }
      await page.waitForSelector('#ai-prompt', { state: 'attached', timeout: 5000 });
      const pr = await page.inputValue('#ai-prompt'); assert(/CAP Theorem/.test(pr) && /flashcards/.test(pr), 'prompt');
      await page.fill('#ai-response', '{"core_idea":"- C, A, P","when_to_use":"- x","trade_offs":"- y","numbers_to_remember":"- 3","real_world_examples":"- Cassandra","interview_follow_ups":"- Q? → A","flashcards":[{"q":"What is P?","a":"Partition tolerance."}]}');
      await page.waitForTimeout(600); await shot(page, 'study-ai-paste');
      assert(await page.isEnabled('#ai-save'), 'save enabled after a valid paste'); await page.click('#ai-save'); await page.waitForTimeout(1200);
      const it = await item('hld:cap-theorem'); assert(it.study.core && it.cards.length >= 1, JSON.stringify(it.study));
    } finally { await closeAll(); }
  });
  await check('manual study notes editor saves', async () => {
    try {
      await openTopic('hld:reliability');
      await page.click('#drawer [data-act="edit-study"]'); await page.waitForTimeout(600);
      const ta = page.locator('.modal textarea').first(); await ta.fill('- Reliability = correct operation over time');
      await page.click('#se-save'); await page.waitForTimeout(1000);
      const it = await item('hld:reliability'); assert(Object.values(it.study).some(v => /correct operation/.test(v)), JSON.stringify(it.study));
    } finally { await closeAll(); }
  });
  await check('flashcard editor adds a card', async () => {
    try {
      await openTopic('hld:reliability');
      await page.click('#drawer [data-act="edit-cards"]'); await page.waitForTimeout(500);
      await page.click('#ce-add'); await page.waitForTimeout(200);
      const tas = page.locator('#ce-list textarea, #ce-list input'); const n = await tas.count(); assert(n >= 2, 'inputs ' + n);
      await tas.nth(n - 2).fill('What is MTBF?'); await tas.nth(n - 1).fill('Mean time between failures.');
      await page.click('#ce-save'); await page.waitForTimeout(1000);
      const it = await item('hld:reliability'); assert(it.cards.some(c => /MTBF/.test(c.q)), JSON.stringify(it.cards));
    } finally { await closeAll(); }
  });
  await check('flashcard drill runs and records results', async () => {
    try {
      await view('revise'); await page.waitForTimeout(300);
      const btn = page.locator('[data-act="drill"]').first(); assert(await btn.count(), 'drill button'); await btn.click(); await page.waitForTimeout(700);
      await shot(page, 'study-drill');
      for (let i = 0; i < 6; i++) {
        const flip = page.locator('.modal [data-act="flip"], .modal .flip, .modal button:has-text("Show answer")').first();
        if (await flip.count()) { await flip.click().catch(() => {}); await page.waitForTimeout(200); }
        const good = page.locator('.modal button:has-text("Got it"), .modal button:has-text("Knew it"), .modal button:has-text("Correct"), .modal [data-v="ok"], .modal button:has-text("✓")').first();
        if (!(await good.count())) break; await good.click().catch(() => {}); await page.waitForTimeout(250);
      }
      await page.waitForTimeout(800); await shot(page, 'study-drill-done');
      const it = await item('hld:availability'); assert(it.cards.some(c => c.seen > 0), 'drill recorded: ' + JSON.stringify(it.cards.map(c => c.seen)));
    } finally { await closeAll(); }
  });
  await check('revision session: a topic comes back after 3 days and can be rated', async () => {
    const r = await open();
    try {
      await r.page.clock.setSystemTime(new Date('2026-12-13T10:00:00'));
      await r.page.goto(BASE + '__today?d=2026-12-13'); await r.page.goto(BASE); await r.page.waitForTimeout(2000);
      await r.page.click('.sidebar [data-view="revise"]'); await r.page.waitForTimeout(500); await shot(r.page, 'study-revise-due');
      const start = r.page.locator('#view-revise [data-act="revise-start"]').first();
      assert(await start.count(), 'start button when due'); await start.click(); await r.page.waitForTimeout(800); await shot(r.page, 'study-session');
      await r.page.keyboard.press('Space'); await r.page.waitForTimeout(500);
      const btns = await r.page.$$eval('.modal button', bs => bs.map(b => b.textContent.trim()).filter(Boolean));
      const good = r.page.locator('.modal button', { hasText: /good|got it|remembered/i }).first();
      assert(await good.count(), 'rating buttons: ' + btns.join(' | '));
      await good.click(); await r.page.waitForTimeout(1000); await shot(r.page, 'study-session-done');
      const it = await r.page.evaluate(() => fetch('/api/getAppData', { method: 'POST', body: '[]' }).then(x => x.json()).then(j => j.result.tracks.flatMap(t => t.items).find(i => i.key === 'hld:scalability')));
      assert(it.review.count >= 1 && it.review.due > '2026-12-13', 'review: ' + JSON.stringify(it.review));
    } finally { await r.page.goto(BASE + '__today?d=2026-12-09'); await r.browser.close(); }
  });
  await check('auto-plan schedules topics into the planner', async () => {
    try {
      await view('planner'); await page.click('#view-planner [data-act="autoplan"]'); await page.waitForTimeout(600);
      await shot(page, 'study-autoplan'); await page.click('#ap-apply'); await page.waitForTimeout(1500);
      const planned = await page.evaluate(() => fetch('/api/getAppData', { method: 'POST', body: '[]' }).then(r => r.json()).then(j => j.result.tracks.flatMap(t => t.items).filter(i => i.plannedDate).length));
      assert(planned > 10, 'planned ' + planned); await shot(page, 'study-planner');
    } finally { await closeAll(); }
  });
  await check('filters: “Done” shows only finished topics; search narrows the list', async () => {
    await view('hld');
    await page.click('#view-hld [data-filter="status"][data-val="done"]'); await page.waitForTimeout(400);
    const titles = await page.$$eval('#view-hld [data-act="open"]', els => [...new Set(els.map(e => e.dataset.key))]);
    assert(titles.length >= 1 && titles.length <= 4, 'done filter: ' + titles.join(','));
    await page.click('#view-hld [data-filter="status"][data-val="all"]'); await page.waitForTimeout(300);
    const q = page.locator('#view-hld input').first(); await q.fill('cach'); await page.waitForTimeout(500);
    const after = await page.$$eval('#view-hld [data-act="open"]', els => [...new Set(els.map(e => e.dataset.key))]);
    assert(after.length >= 3 && after.every(k => /cach|cdn|read-through/.test(k)), 'search: ' + after.join(',')); await q.fill(''); await page.waitForTimeout(300);
  });
  await check('priority chip cycles and saves', async () => {
    await view('lld'); const chip = page.locator('#view-lld [data-act="prio"][data-key="lld:dry-principle"]').first();
    assert(await chip.count(), 'prio chip'); await chip.click(); await page.waitForTimeout(800);
    const it = await item('lld:dry-principle'); assert(it.priority !== 'none', 'priority ' + it.priority);
  });
  await check('editor account can edit; changes appear for the owner', async () => {
    const e = await open(); await e.page.goto(BASE + '?as=editor@gmail.com'); await e.page.waitForTimeout(1800);
    await e.page.click('.sidebar [data-view="lld"]'); await e.page.waitForTimeout(400);
    await e.page.click('#view-lld .st[data-key="lld:kiss-principle"]'); await e.page.waitForTimeout(800); await e.browser.close();
    const it = await item('lld:kiss-principle'); assert(it.status !== 'pending', it.status);
  });
  await check('no JavaScript errors', async () => { const e = realErrors(errors); assert(!e.length, e.join(' | ')); });
  await browser.close();
  process.exit(report() ? 1 : 0);
})();
