// Phone layout of the app (390 px), after import: every page without horizontal scroll, bottom nav works.
const { open, shot, check, assert, report, BASE } = require('./lib');
(async () => {
  const { browser, page, errors } = await open({ viewport: { width: 390, height: 844 }, mobile: true });
  await page.goto(BASE); await page.waitForTimeout(1800);
  await shot(page, 'm-welcome');
  await check('phone: the page is exactly the screen width (no zoom-out) and the bottom nav is on screen', async () => {
    const m = await page.evaluate(() => ({ w: innerWidth, nav: document.querySelector('.bottom-nav').getBoundingClientRect().bottom, h: innerHeight }));
    assert(m.w === 390, 'layout width ' + m.w); assert(m.nav <= m.h, 'bottom nav at ' + m.nav + ' of ' + m.h);
  });
  if (await page.isVisible('[data-act="import-topics"]')) { await page.click('[data-act="import-topics"]'); await page.waitForTimeout(2500); }
  for (const v of ['dashboard', 'hld', 'lld', 'planner', 'revise', 'activity']) {
    await check('phone: ' + v + ' has no horizontal scroll', async () => {
      const nav = page.locator(`[data-view="${v}"]:visible`).first(); assert(await nav.count(), 'visible nav for ' + v);
      await nav.click(); await page.waitForTimeout(600);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 1, 'overflow ' + over);
      await shot(page, 'm-' + v);
    });
  }
  await check('phone: topic drawer opens full width and closes', async () => {
    await page.locator('[data-view="hld"]:visible').first().click(); await page.waitForTimeout(400);
    await page.click('#view-hld [data-act="open"][data-key="hld:availability"]'); await page.waitForTimeout(600);
    const w = await page.evaluate(() => document.querySelector('#drawer').getBoundingClientRect().width); assert(w >= 360, 'drawer width ' + w);
    await shot(page, 'm-drawer'); await page.keyboard.press('Escape');
  });
  await check('no JavaScript errors', async () => { const e = errors.filter(x => !/favicon|404/.test(x)); assert(!e.length, e.join(' | ')); });
  await browser.close(); process.exit(report() ? 1 : 0);
})();
