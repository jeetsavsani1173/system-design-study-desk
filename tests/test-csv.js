// The public starter list (sd-topics.csv) that every new user imports.
const fs = require('fs');
const { parseCsv, CSV_PATH } = require('./harness.js');
const rows = parseCsv(fs.readFileSync(CSV_PATH, 'utf8')).filter(r => r.length > 1);
const head = rows[0], body = rows.slice(1);
const topics = body.filter(r => r[1] === 'topic');
const ICON = /^[^A-Za-z0-9(\["'`]/;

test('header is exactly the import format', () => eq(head, ['Track', 'Type', 'Title', 'Link', 'Alt Title', 'Alt Link', 'Priority', 'Note']));
test('every row has 8 cells, a known track and a known type', () => {
  body.forEach((r, i) => { eq(r.length, 8, 'row ' + (i + 2)); ok(['hld', 'lld'].includes(r[0]), 'track row ' + (i + 2)); ok(['resource', 'section', 'group', 'topic'].includes(r[1]), 'type row ' + (i + 2)); });
});
test('222 topics: 113 HLD + 109 LLD (update this line when the workbook changes)', () => { eq(topics.length, 222); eq(topics.filter(r => r[0] === 'hld').length, 113); eq(topics.filter(r => r[0] === 'lld').length, 109); });
test('every topic has a title and a valid https/http link', () => topics.forEach(r => { ok(r[2].trim(), 'empty title'); ok(/^https?:\/\/\S+$/.test(r[3]), 'bad link for ' + r[2] + ': ' + r[3]); }));
test('second resources come with a link, and only on LLD', () => topics.filter(r => r[4]).forEach(r => { eq(r[0], 'lld'); ok(/^https?:\/\//.test(r[5]), r[2]); }));
test('no personal / private data (no Google Sheets/Docs links, emails or sheet IDs)', () => {
  const text = fs.readFileSync(CSV_PATH, 'utf8');
  ok(!/docs\.google\.com|drive\.google\.com/.test(text), 'Google Docs/Drive link found');
  ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/i.test(text.replace(/medium\.com\/@[\w.-]+/g, '')), 'email found');
  ok(!/[A-Za-z0-9_-]{40,}/.test(text.replace(/https?:\/\/\S+/g, '')), 'a sheet-ID-like string found');
});
test('no progress columns are published (every user starts fresh)', () => ok(!/\b(done|completed|in[- ]?progress)\b/i.test(topics.map(r => r[6]).join(' ')), 'status leaked into priority'));
test('priorities are High / Medium / Low or empty', () => topics.forEach(r => ok(['High', 'Medium', 'Low', ''].includes(r[6]), r[2] + ': ' + r[6])));
test('sections start with an emoji, groups do not (the sheet parser relies on this)', () => {
  body.filter(r => r[1] === 'section').forEach(r => ok(ICON.test(r[2]), 'section without emoji: ' + r[2]));
  body.filter(r => r[1] === 'group').forEach(r => ok(!ICON.test(r[2]), 'group starting with emoji: ' + r[2]));
});
test('every track has resources, sections and a topic before any group', () => {
  ['hld', 'lld'].forEach(t => {
    const r = body.filter(x => x[0] === t);
    ok(r.some(x => x[1] === 'resource'), t + ' resources'); ok(r.filter(x => x[1] === 'section').length >= 4, t + ' sections');
    eq(r.filter(x => x[1] !== 'resource')[0][1], 'section', t + ' must start with a section');
  });
});
test('topic titles are unique within a track (they become stable keys)', () => {
  ['hld', 'lld'].forEach(t => { const seen = {}; topics.filter(r => r[0] === t).forEach(r => { const k = r[2].toLowerCase(); ok(!seen[k], 'duplicate ' + t + ': ' + r[2]); seen[k] = 1; }); });
});
test('known link fixes are in place', () => {
  const by = Object.fromEntries(topics.map(r => [r[2], r[3]]));
  eq(by['Database Replication'], 'https://algomaster.io/learn/system-design/database-replication', 'public page, never the private sheet');
  eq(by['Database Partitioning'], 'https://algomaster.io/learn/system-design/database-partitioning');
  eq(by['Design Autocomplete for Search Engines'], 'https://algomaster.io/learn/system-design-interviews/design-search-autocomplete-system');
  ok(by['Design Instagram'] !== by['Design Autocomplete for Search Engines']);
  ok(!/active-active-application-architectures/.test(Object.values(by).join(' ')), 'the dead MongoDB link is gone');
});
test('no duplicate links within a track', () => {
  ['hld', 'lld'].forEach(t => { const seen = {}; topics.filter(r => r[0] === t).forEach(r => { ok(!seen[r[3]], 'duplicate link in ' + t + ': ' + r[2] + ' = ' + seen[r[3]]); seen[r[3]] = r[2]; }); });
});
