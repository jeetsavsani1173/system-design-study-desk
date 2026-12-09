// Static checks on the client page and the repository.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'src', 'Index.html'), 'utf8');
const gs = fs.readFileSync(path.join(ROOT, 'src', 'Code.gs'), 'utf8');
const js = html.slice(html.indexOf('<script>\n(function') + 8, html.lastIndexOf('</script>'));

test('client script has no "//" outside comments (the Apps Script HTML pipeline can strip it)', () => {
  const bad = js.split('\n').map((l, i) => [i, l.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/\s.*$/, '')]).filter(x => x[1].includes('//'));
  eq(bad.map(x => x[0] + ': ' + x[1].trim().slice(0, 90)), []);
});
test('client script compiles', () => { new (require('vm').Script)(js); });
test('server script compiles', () => { new (require('vm').Script)(gs); });
test('no <form> or password inputs (blocked in the Apps Script sandbox)', () => { ok(!/<form/i.test(html)); ok(!/type="password"/i.test(html)); });
test('src contains only Code.gs and Index.html', () => eq(fs.readdirSync(path.join(ROOT, 'src')).filter(f => !f.startsWith('.')).sort(), ['Code.gs', 'Index.html']));
test('Index.html and Code.gs carry the same version', () => {
  const a = gs.match(/APP_VERSION = '([^']+)'/), b = html.match(/CLIENT_VERSION = '([^']+)'/);
  ok(a && b, 'version constants missing'); eq(b[1], a[1]);
});
test('the old “HLD Blogs / LLD Blogs” names are gone', () => { ok(!/HLD Blogs|LLD Blogs|\$\{esc\(t\.name\)\} Blogs/.test(html + gs)); });
test('every data-act used in the page has a handler', () => {
  const used = new Set([...html.matchAll(/data-act="([a-z0-9-]+)"/g)].map(m => m[1]).concat([...html.matchAll(/data-act="\$\{[^}]*'([a-z0-9-]+)'\s*:\s*'([a-z0-9-]+)'\}"/g)].flatMap(m => [m[1], m[2]])));
  const handled = new Set([...js.matchAll(/case '([a-z0-9-]+)':/g)].map(m => m[1]));
  ['close-modal'].forEach(x => handled.add(x));
  const missing = [...used].filter(a => !handled.has(a) && !new RegExp("dataset\\.act === '" + a + "'|data-act=\"" + a + "\"[^>]*>[^<]*<\\/[a-z]+>[\\s\\S]{0,0}").test(js) && !js.includes("'" + a + "'"));
  eq(missing, []);
});
test('import buttons exist and are wired', () => {
  ok(/case 'import-topics': return runImport\('create'/.test(js)); ok(/case 'update-topics': return runImport\('replace'/.test(js));
  ok(/callT\(120000, 'importTopics'/.test(js), 'import uses a timeout');
  ok(/callT\(60000, 'getAppData'\)/.test(js), 'initial load uses a timeout');
});
test('no personal data in any file that will be published', () => {
  const files = ['src/Code.gs', 'src/Index.html', 'sd-topics.csv', 'README.md', 'index.html'].filter(f => fs.existsSync(path.join(ROOT, f)));
  files.forEach(f => {
    const t = fs.readFileSync(path.join(ROOT, f), 'utf8');
    ok(!/(spreadsheets\/d\/|SPREADSHEET_ID\s*=\s*['\"])[A-Za-z0-9_-]{25,}/.test(t), 'a real Google Sheet ID in ' + f);
    const emails = (t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z.]{2,}/g) || []).filter(e => !/^(owner|editor|viewer|stranger|you|mentor|study-buddy)@gmail\.com$/i.test(e) && !/^noreply@/i.test(e));
    eq(emails, [], 'real email addresses in ' + f + ' (only the placeholder test accounts are allowed)');
    ok(!/sk-[A-Za-z0-9_-]{20,}/.test(t.replace(/'sk-' \+ '[a-z]'\.repeat\(\d+\)/g, '')), 'API key-like string in ' + f);
  });
});
test('a .gitignore keeps secrets out of version control', () => {
  const gi = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
  ['.env', '.DS_Store'].forEach(x => ok(gi.includes(x), '.gitignore misses ' + x));
});
const setup = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
test('setup page: topic count matches sd-topics.csv', () => {
  const n = fs.readFileSync(path.join(ROOT, 'sd-topics.csv'), 'utf8').split('\n').filter(l => /^(hld|lld),topic,/.test(l)).length;
  eq(Number((setup.match(/const TOPICS = (\d+);/) || [])[1]), n);
});
test('setup page: every Script Property it generates is read by Code.gs', () => {
  const names = [...setup.matchAll(/\['([A-Z_]{4,})', /g)].map(m => m[1]);
  ['OWNER_EMAIL', 'SETTINGS', 'TOPICS_CSV_URL', 'APP_NAME', 'SPREADSHEET_ID', 'ALLOWED_EMAILS', 'EDITOR_EMAILS'].forEach(k => { ok(names.includes(k), 'setup misses ' + k); ok(new RegExp("getProperty\\('" + k + "'\\)").test(gs), 'Code.gs never reads ' + k); });
});
test('setup page: its SETTINGS JSON is accepted unchanged by the app', () => {
  const h = require('./harness.js')({ props: { SETTINGS: JSON.stringify({ dailyGoal: 3, reviewsPerDay: 8, targetDate: '2027-03-01', skipWeekends: true }) } });
  eq(h.api('getAppData').settings, { dailyGoal: 3, reviewsPerDay: 8, targetDate: '2027-03-01', skipWeekends: true });
  ok(/dailyGoal: Number\(state\.goal\)/.test(setup) && /skipWeekends: state\.weekdays === 'weekdays'/.test(setup), 'setup builds the same keys');
});
test('setup page has a text-free SVG favicon (text in a data-URI SVG breaks it)', () => {
  const icon = (setup.match(/<link rel="icon"[^>]*href="([^"]+)"/) || [])[1] || '';
  ok(icon.startsWith('data:image/svg+xml'), 'icon'); ok(!/%3Ctext/i.test(icon), 'no <text> in the icon');
});
