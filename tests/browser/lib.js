// Shared helpers for the browser checks (playwright-core + the local Chrome for Testing).
// Needs: npm i playwright-core (dev only) and Chrome — set CHROME_PATH, or it uses Playwright's cached Chrome for Testing.
const { chromium } = require('playwright-core');
const path = require('path'), fs = require('fs');
function findChrome() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const base = path.join(process.env.HOME || '', 'Library/Caches/ms-playwright');
  const dirs = fs.existsSync(base) ? fs.readdirSync(base).filter(d => /^chromium-\d+$/.test(d)).sort().reverse() : [];
  for (const d of dirs) { const p = path.join(base, d, 'chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'); if (fs.existsSync(p)) return p; }
  return '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
}
const EXE = findChrome();
const SHOTS = process.env.SHOTS || path.join(require('os').tmpdir(), 'sdsd-shots'); fs.mkdirSync(SHOTS, { recursive: true });
const BASE = 'http://localhost:' + (process.env.PORT || 8767) + '/';
async function open(opts = {}) {
  const browser = await chromium.launch({ executablePath: EXE, headless: true });
  const context = await browser.newContext({ viewport: opts.viewport || { width: 1440, height: 900 }, colorScheme: opts.dark ? 'dark' : 'light', deviceScaleFactor: 1, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('dialog', d => { (page.__dialogs = page.__dialogs || []).push(d.message()); d.accept(); });
  return { browser, context, page, errors };
}
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, name + '.png') });
const results = [];
async function check(name, fn) { try { await fn(); results.push('✓ ' + name); } catch (e) { results.push('✗ ' + name + '\n    ' + String(e.message).split('\n').slice(0, process.env.FULL_ERR ? 6 : 1).join('\n    ')); } }
const assert = (v, msg) => { if (!v) throw new Error(msg || 'assertion failed'); };
const report = () => { console.log(results.join('\n')); const f = results.filter(r => r.startsWith('✗')).length; console.log(`\n${results.length - f} passed, ${f} failed`); return f; };
module.exports = { open, shot, check, assert, report, BASE, SHOTS };
