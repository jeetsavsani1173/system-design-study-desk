// Server API (src/Code.gs) against an in-memory Google Sheet. Each harness() is a brand-new user.
const fs = require('fs'), path = require('path');
const harness = require('./harness.js');
const OWNER = 'owner@gmail.com', EDITOR = 'editor@gmail.com', VIEWER = 'viewer@gmail.com', STRANGER = 'stranger@gmail.com';
const COUNTS = (() => { const l = require('fs').readFileSync(require('path').join(__dirname, '..', 'sd-topics.csv'), 'utf8').split('\n'); const n = t => l.filter(x => x.startsWith(t + ',topic,')).length; return { hld: n('hld'), lld: n('lld'), all: n('hld') + n('lld') }; })();
const fresh = opts => harness(Object.assign({ today: '2026-12-09' }, opts || {}));
const imported = opts => { const h = fresh(opts); h.api('importTopics', '', 'create'); return h; };
const items = (h, track) => h.api('getAppData').tracks.filter(t => !track || t.id === track).flatMap(t => t.items);
const item = (h, title) => items(h).find(i => i.title === title);

/* ── first run ── */
test('a new sheet has no topics yet and asks for the import', () => {
  const h = fresh(); const d = h.api('getAppData');
  eq(d.needsImport, true); eq(d.tracks.map(t => [t.id, t.sheet, t.missing]), [['hld', 'HLD', true], ['lld', 'LLD', true]]);
  eq(d.version, fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8').match(/APP_VERSION = '([^']+)'/)[1]); eq(d.appName, 'System Design Study Desk'); ok(/sd-topics\.csv$/.test(d.csvUrl));
});
test('import creates the HLD and LLD tabs with every topic, all pending', () => {
  const h = fresh(); const r = h.api('importTopics', '', 'create');
  eq(r.created, ['HLD', 'LLD']); eq(r.topics, COUNTS.all);
  const d = h.api('getAppData'); eq(d.needsImport, false);
  eq(d.tracks.map(t => t.items.length), [COUNTS.hld, COUNTS.lld]);
  ok(d.tracks.flatMap(t => t.items).every(i => i.status === 'pending'), 'everything starts pending');
});
test('imported tabs keep the structure: resources, sections, groups, priorities, second resources, notes', () => {
  const h = imported(); const d = h.api('getAppData'); const hld = d.tracks[0], lld = d.tracks[1];
  eq(hld.resources.length, 3); eq(lld.resources.length, 2);
  eq(hld.sections.map(s => s.name).slice(0, 3), ['Core Concepts', 'Networking Fundamentals', 'API Fundamentals']);
  eq(hld.sections.find(s => s.name === 'System Design Interview Problems').groups, ['Easy', 'Medium', 'Hard']);
  eq(item(h, 'Scalability').priority, 'high'); eq(item(h, 'OSI Model').priority, 'low');
  const single = item(h, 'Singleton'); eq(single.alt.title, 'Singleton Design Pattern'); ok(/scaler\.com/.test(single.alt.url)); ok(/Very commonly discussed/.test(single.note)); eq(single.priority, 'high');
  ok(item(h, 'What are Design Patterns?').url.includes('scaler.com'), 'scaler-only rows become the main resource');
  eq(item(h, 'Design Parking Lot').group, 'Easy Problems');
  ok(item(h, 'How to Answer a System Design Interview Problem'), 'emoji topics keep their title without the emoji');
});
test('topic keys are unique and stable across fresh installs', () => {
  const a = items(imported()).map(i => i.key), b = items(imported()).map(i => i.key);
  eq(new Set(a).size, a.length); eq(a, b); ok(a.includes('hld:scalability') && a.includes('lld:singleton'));
});
test('the HLD / LLD tabs get readable formatting and status dropdowns', () => {
  const h = imported(); const sh = h.sheets.HLD;
  ok(/High-Level Design/.test(sh.disp[0][0])); ok(/Add your own topics/.test(sh.disp[1][0]));
  ok(sh.frozen > 0, 'header row frozen'); ok(Object.keys(sh.validations).length >= COUNTS.hld, 'status dropdowns'); eq(Object.values(sh.validations)[0].list, ['Pending', 'In progress', 'Done']);
  ok(Object.keys(h.sheets.LLD.validations).length > COUNTS.lld, 'LLD has dropdowns for both resources');
});

/* ── import: errors & permissions ── */
test('only the owner can import', () => {
  [EDITOR, VIEWER, STRANGER].forEach(u => { const x = fresh(); throws(() => x.as(u, () => x.ctx.importTopics('', 'create')), /owner/); eq(Object.keys(x.sheets), []); });
  const h = fresh(); throws(() => h.as(EDITOR, () => h.ctx.importTopics('', 'create')), /Only the owner/);
});
test('import rejects bad addresses, HTTP errors, wrong files and empty lists — and changes nothing', () => {
  const h = fresh({ props: { TOPICS_CSV_URL: null } });
  throws(() => h.ctx.importTopics('', 'create'), /https:\/\//);
  throws(() => h.ctx.importTopics('http:' + '//x.io/a.csv', 'create'), /https:\/\//);
  h.ctx.__fetch = () => h.resp(404, 'nope'); throws(() => h.ctx.importTopics('https:' + '//x.io/a.csv'), /HTTP 404/);
  h.ctx.__fetch = () => { throw new Error('DNS error'); }; throws(() => h.ctx.importTopics('https:' + '//x.io/a.csv'), /Could not download/);
  h.ctx.__fetch = () => h.resp(200, 'Problem Name,LeetCode URL\nTwo Sum,x\n'); throws(() => h.ctx.importTopics('https:' + '//x.io/a.csv'), /not a System Design Study Desk topic list/);
  h.ctx.__fetch = () => h.resp(200, 'Track,Type,Title,Link,Alt Title,Alt Link,Priority,Note\nhld,section,⚙️ Core,,,,,\n'); throws(() => h.ctx.importTopics('https:' + '//x.io/a.csv'), /no topics/);
  eq(Object.keys(h.sheets), [], 'no tabs created on failure');
});
test('a UTF-8 BOM, Windows line endings and unknown rows are tolerated', () => {
  const h = fresh(); const csv = fs.readFileSync(harness.CSV_PATH, 'utf8');
  h.ctx.__csv = '﻿' + csv.replace(/\n/g, '\r\n') + 'xyz,topic,Ignored,https:' + '//a.b,,,,\nhld,weird,Ignored too,,,,,\n';
  eq(h.api('importTopics', '', 'create').topics, COUNTS.all);
});
test('importing again without “update” changes nothing and says so', () => {
  const h = imported(); h.api('updateItem', 'hld:scalability', { status: 'done' });
  const r = h.api('importTopics', '', 'create');
  eq(r.created, []); eq(r.skipped, ['HLD', 'LLD']); ok(/already exist/.test(r.message)); eq(item(h, 'Scalability').status, 'done');
});
test('“update the list” (replace) keeps statuses, priorities, notes, revisions and flashcards', () => {
  const h = imported();
  h.api('updateItem', 'hld:scalability', { status: 'done', priority: 'low', notes: 'my note', cards: [{ q: 'What is it?', a: 'Growth.' }] });
  h.api('updateItem', 'lld:singleton', { status: 'progress', altStatus: 'done' });
  const before = item(h, 'Scalability');
  const r = h.api('importTopics', '', 'replace'); eq(r.replaced, ['HLD', 'LLD']);
  const s = item(h, 'Scalability'); eq(s.status, 'done'); eq(s.priority, 'low'); eq(s.notes, 'my note'); eq(s.cards.length, 1); eq(s.review.due, before.review.due);
  const g = item(h, 'Singleton'); eq(g.status, 'progress'); eq(g.alt.status, 'done');
  eq(items(h).filter(i => i.status !== 'pending').length, 2, 'others untouched');
});
test('replace with a newer list: added topics start pending, removed topics disappear, renamed rows get a new key', () => {
  const h = imported(); h.api('updateItem', 'hld:availability', { status: 'done' });
  const csv = fs.readFileSync(harness.CSV_PATH, 'utf8').replace('hld,topic,Reliability,', 'hld,topic,Reliability Engineering,').replace(/\nhld,topic,Checksums,[^\n]*/, '') + 'hld,topic,Brand New Topic,https:' + '//example.com/new,,,High,\n';
  h.ctx.__csv = csv; h.api('importTopics', '', 'replace');
  ok(!item(h, 'Checksums')); ok(!item(h, 'Reliability')); eq(item(h, 'Reliability Engineering').status, 'pending');
  eq(item(h, 'Brand New Topic').status, 'pending'); eq(item(h, 'Availability').status, 'done');
});

/* ── topic updates ── */
test('status changes are written to the sheet and drive the revision schedule', () => {
  const h = imported(); const sh = h.sheets.HLD;
  let r = h.api('updateItem', 'hld:scalability', { status: 'progress' }); eq(r.item.status, 'progress'); eq(r.item.startedOn, '2026-12-09'); eq(r.item.review, null);
  r = h.api('updateItem', 'hld:scalability', { status: 'done' }); eq(r.item.completedOn, '2026-12-09'); eq(r.item.review.due, '2026-12-12'); eq(r.item.review.step, 0);
  ok(sh.disp.some(row => row[0] === 'Scalability' && row[1] === 'Done'), 'sheet cell updated');
  r = h.api('updateItem', 'hld:scalability', { status: 'pending' }); eq(r.item.completedOn, ''); eq(r.item.startedOn, ''); eq(r.item.review, null);
  ok(sh.disp.some(row => row[0] === 'Scalability' && row[1] === 'Pending'));
});
test('priority is written in each tab’s format (HLD plain, LLD emoji); invalid values are ignored', () => {
  const h = imported();
  h.api('updateItem', 'hld:scalability', { priority: 'medium' }); ok(h.sheets.HLD.disp.some(r => r[0] === 'Scalability' && r[3] === 'Medium'));
  h.api('updateItem', 'lld:singleton', { priority: 'low' }); ok(h.sheets.LLD.disp.some(r => r[0] === 'Singleton' && r[4] === '🟢 LOW'));
  h.api('updateItem', 'lld:singleton', { priority: 'urgent', status: 'bogus' }); eq(item(h, 'Singleton').priority, 'low'); eq(item(h, 'Singleton').status, 'pending');
});
test('notes, planned date and study notes are validated and saved', () => {
  const h = imported();
  const r = h.api('updateItem', 'hld:cap-theorem', { notes: 'x'.repeat(6000), plannedDate: '2026-12-20', study: { core: ' idea ', bogus: 'x', when: '' } });
  eq(r.item.notes.length, 5000); eq(r.item.plannedDate, '2026-12-20'); eq(r.item.study, { core: 'idea' });
  eq(h.api('updateItem', 'hld:cap-theorem', { plannedDate: 'next week' }).item.plannedDate, '');
  eq(h.api('updateItem', 'hld:cap-theorem', { plannedDate: '2027-02-30' }).item.plannedDate, '', 'impossible dates are rejected');
  eq(h.api('updateItem', 'hld:cap-theorem', { plannedDate: '2028-02-29' }).item.plannedDate, '2028-02-29', 'leap day ok');
});
test('unknown topics and tracks give clear errors', () => {
  const h = imported();
  throws(() => h.ctx.updateItem('hld:does-not-exist', { status: 'done' }), /no longer exists/);
  throws(() => h.ctx.updateItem('xyz:abc', {}), /Unknown track/);
});

/* ── revision, plan, flashcards ── */
test('spaced revision: only done topics; again / good / easy move the schedule', () => {
  const h = imported();
  throws(() => h.ctx.reviewTopic('hld:scalability', 'good'), /Only completed topics/);
  h.api('updateItem', 'hld:scalability', { status: 'done' });
  throws(() => h.ctx.reviewTopic('hld:scalability', 'great'), /Unknown rating/);
  let r = h.api('reviewTopic', 'hld:scalability', 'good'); eq([r.item.review.step, r.item.review.due], [1, '2026-12-16']);
  r = h.api('reviewTopic', 'hld:scalability', 'easy'); eq([r.item.review.step, r.item.review.due], [3, '2027-01-23']);
  r = h.api('reviewTopic', 'hld:scalability', 'again'); eq([r.item.review.step, r.item.review.due], [0, '2026-12-10']); eq(r.item.review.count, 3);
});
test('the planner saves, moves and clears planned dates; unknown keys are ignored', () => {
  const h = imported();
  eq(h.api('savePlan', [{ key: 'hld:scalability', plannedDate: '2026-12-10' }, { key: 'lld:singleton', plannedDate: '2026-12-11' }, { key: 'nope:x', plannedDate: '2026-12-11' }]).updated, 2);
  eq(item(h, 'Scalability').plannedDate, '2026-12-10');
  eq(h.api('savePlan', [{ key: 'hld:scalability', plannedDate: '' }]).updated, 1); eq(item(h, 'Scalability').plannedDate, '');
});
test('flashcards: edits keep stats, drills move boxes, limits are enforced', () => {
  const h = imported();
  let c = h.api('updateItem', 'hld:cap-theorem', { cards: [{ q: 'C?', a: 'Consistency' }, { q: 'A?', a: 'Availability' }, { q: '', a: 'x' }] }).item.cards;
  eq(c.length, 2);
  h.api('saveCardResults', [{ key: 'hld:cap-theorem', id: c[0].id, ok: true }, { key: 'hld:cap-theorem', id: c[1].id, ok: false }]);
  c = item(h, 'CAP Theorem').cards; eq([c[0].box, c[0].due, c[1].box, c[1].miss], [1, '2026-12-10', 0, 1]);
  c = h.api('updateItem', 'hld:cap-theorem', { cards: [{ id: c[0].id, q: 'C? (edited)', a: 'Consistency' }] }).item.cards; eq([c.length, c[0].box], [1, 1]);
  eq(h.api('updateItem', 'hld:cap-theorem', { cards: Array.from({ length: 80 }, (_, i) => ({ q: 'q' + i, a: 'a' })) }).item.cards.length, 60);
});

/* ── configurable: your own rows ── */
test('rows you add to the tab yourself appear in the app (sections, groups, topics)', () => {
  const h = imported(); const sh = h.sheets.HLD;
  sh.disp.push([], ['🧪 My Extra Section'], ['Reading list'], ['My Custom Topic', 'Pending', 'https:' + '//example.com/custom', 'High']);
  const d = h.api('getAppData').tracks[0];
  const it = d.items.find(i => i.title === 'My Custom Topic'); ok(it); eq(it.group, 'Reading list'); eq(it.priority, 'high');
  eq(d.sections.find(s => s.id === it.sectionId).name, 'My Extra Section');
  eq(h.api('updateItem', it.key, { status: 'done' }).item.status, 'done');
});

/* ── access control ── */
test('owner and editors can edit; viewers can only read; strangers are denied', () => {
  const h = imported();
  eq(h.as(EDITOR, () => h.api('updateItem', 'hld:scalability', { status: 'done' })).item.status, 'done');
  const v = h.as(VIEWER, () => h.api('getAppData')); eq([v.user.canView, v.user.canEdit, v.sheetUrl], [true, false, '']);
  throws(() => h.as(VIEWER, () => h.ctx.updateItem('hld:scalability', { status: 'pending' })), /view-only/);
  throws(() => h.as(VIEWER, () => h.ctx.savePlan([])), /view-only/);
  throws(() => h.as(STRANGER, () => h.ctx.getAppData()), /do not have access/);
  ok(/not on the access list/.test(h.as(STRANGER, () => h.ctx.doGet()).html));
  ok(/<script>window\.BOOT_USER = \{/.test(h.ctx.doGet().html), 'owner gets the app');
});
test('AI settings are owner-only and the key never reaches the page', () => {
  const h = imported();
  throws(() => h.as(EDITOR, () => h.ctx.saveAiSettings({ apiKey: 'sk-' + 'a'.repeat(30) })), /Only the owner/);
  throws(() => h.ctx.saveAiSettings({ apiKey: 'not-a-key' }), /doesn’t look like/);
  h.api('saveAiSettings', { apiKey: 'sk-' + 'a'.repeat(30) });
  const d = h.api('getAppData'); eq(d.ai.configured, true); eq(d.ai.keyHint, '…aaaa'); ok(!JSON.stringify(d).includes('a'.repeat(30)));
  eq(h.as(EDITOR, () => h.api('getAppData')).ai.keyHint, '');
});
test('settings are clamped and validated', () => {
  const h = imported();
  eq(h.api('saveSettings', { dailyGoal: 99, reviewsPerDay: -3, targetDate: 'soon', skipWeekends: true }), { dailyGoal: 20, reviewsPerDay: 1, targetDate: '', skipWeekends: true });
  eq(h.api('getAppData').settings.dailyGoal, 20);
});
test('a hand-typed SETTINGS script property is validated the same way (typos never break the app)', () => {
  eq(fresh({ props: { SETTINGS: '{"dailyGoal":"two","reviewsPerDay":500,"targetDate":"2027-02-30x","skipWeekends":"yes"}' } }).api('getAppData').settings, { dailyGoal: 2, reviewsPerDay: 50, targetDate: '', skipWeekends: false });
  eq(fresh({ props: { SETTINGS: 'not json' } }).api('getAppData').settings, { dailyGoal: 2, reviewsPerDay: 5, targetDate: '', skipWeekends: false });
  eq(fresh({ props: { SETTINGS: '{"dailyGoal":3,"reviewsPerDay":8,"targetDate":"2027-03-01","skipWeekends":true}' } }).api('getAppData').settings, { dailyGoal: 3, reviewsPerDay: 8, targetDate: '2027-03-01', skipWeekends: true });
});

/* ── distribution: sheet connection, branding, privacy ── */
test('no sheet connected → a clear message (API and page), not “access restricted”', () => {
  const h = fresh({ props: { SPREADSHEET_ID: null } });
  throws(() => h.ctx.getAppData(), /No Google Sheet is connected/);
  const page = h.ctx.doGet().html; ok(/No Google Sheet is connected/.test(page)); ok(/connect your Google Sheet/.test(page)); ok(!/Access restricted|not on the access list/.test(page));
});
test('a bound script (Extensions → Apps Script) needs no sheet ID; SPREADSHEET_ID accepts an ID or a full URL', () => {
  eq(fresh({ bound: true, props: { SPREADSHEET_ID: null } }).api('getAppData').needsImport, true);
  const h = fresh({ props: { SPREADSHEET_ID: 'https:' + '//docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0' } });
  h.api('getAppData'); eq(h.ctx.__openedId, '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789');
  const bad = fresh({ badId: 'broken-id-0000000000000', props: { SPREADSHEET_ID: 'broken-id-0000000000000' } });
  throws(() => bad.ctx.getAppData(), /Could not open the Google Sheet/);
});
test('APP_NAME personalises the page title and the data', () => {
  const h = fresh({ props: { APP_NAME: 'Priya’s Design Desk' } });
  eq(h.ctx.doGet().title, 'Priya’s Design Desk'); eq(h.api('getAppData').appName, 'Priya’s Design Desk');
  eq(fresh().ctx.doGet().title, 'System Design Study Desk');
});
test('the code ships with no personal sheet ID', () => {
  const gs = fs.readFileSync(path.join(__dirname, '..', 'src', 'Code.gs'), 'utf8');
  ok(/const DEFAULT_SPREADSHEET_ID = '';/.test(gs)); ok(!/(spreadsheets\/d\/|SPREADSHEET_ID\s*=\s*['\"])[A-Za-z0-9_-]{25,}/.test(gs), 'no hard-coded sheet ID');
});
test('only links that are in the sheet can be fetched for AI notes', () => {
  const h = imported(); h.ctx.__fetch = url => { h.lastFetched = url; return h.resp(200, '<html><body><article>' + 'word '.repeat(300) + '</article></body></html>', { 'Content-Type': 'text/html' }); };
  const r = h.api('fetchArticle', 'hld:scalability'); eq(r.status, 'ok'); eq(h.lastFetched, 'https://algomaster.io/learn/system-design/scalability');
  eq(h.api('fetchArticle', 'hld:design-twitter').reason, 'video');
  throws(() => h.as(VIEWER, () => h.ctx.fetchArticle('hld:scalability')), /view-only/);
});

/* ── videos: outline instead of a transcript ── */
const WATCH = (title, desc, secs) => '<html><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"8zX0rue2Hic","title":' + JSON.stringify(title) + ',"lengthSeconds":"' + secs + '","author":"Gaurav Sen","shortDescription":' + JSON.stringify(desc) + '}};</script></html>';
const DESC = 'CDNs serve static content from servers near the user.\n\nCourse: https://example.com/course\n#systemdesign\n\n00:00 Use case\n00:57 Caching\n1:03:17 Global Cache';
test('a YouTube topic fetches the video outline (title, channel, length, description, chapters) — no links or hashtags', () => {
  const h = imported(); const key = item(h, 'Design Content Delivery Network (CDN)').key; const seen = [];
  h.ctx.__fetch = url => { seen.push(url); return /youtube\.com\/watch/.test(url) ? h.resp(200, WATCH('System Design: CDNs', DESC, 669)) : null; };
  const r = h.api('fetchArticle', key);
  eq(r.status, 'partial'); eq(r.kind, 'outline'); eq(r.reason, 'video'); eq(r.title, 'System Design: CDNs'); eq(r.channel, 'Gaurav Sen'); eq(r.chapters, 3);
  ok(/Title: System Design: CDNs/.test(r.text) && /Length: 11 min/.test(r.text) && /serve static content/.test(r.text), r.text);
  ok(/Chapters:\n00:00 Use case\n00:57 Caching\n1:03:17 Global Cache/.test(r.text), 'chapters');
  ok(!/https?:|#systemdesign/.test(r.text.replace(/^VIDEO OUTLINE.*$/m, '')), 'no links or hashtags'); ok(/transcripts/.test(r.message));
  ok(/watch\?v=8zX0rue2Hic/.test(seen[0]), 'only the video ID from the sheet is fetched');
});
test('video outline falls back to oEmbed; a private video and an unreachable YouTube give clear messages', () => {
  const h = imported(); const key = item(h, 'Design Content Delivery Network (CDN)').key;
  h.ctx.__fetch = url => /oembed/.test(url) ? h.resp(200, { title: 'CDN video', author_name: 'Gaurav Sen' }) : h.resp(200, '<html>consent page</html>');
  let r = h.api('fetchArticle', key); eq(r.status, 'partial'); eq(r.title, 'CDN video'); ok(/Title: CDN video\nChannel: Gaurav Sen/.test(r.text));
  h.ctx.__fetch = url => /oembed/.test(url) ? h.resp(401, 'Unauthorized') : h.resp(500, 'err');
  r = h.api('fetchArticle', key); eq(r.status, 'failed'); ok(/private, removed/.test(r.message));
  h.ctx.__fetch = () => { throw new Error('timeout'); };
  r = h.api('fetchArticle', key); eq(r.status, 'failed'); eq(r.reason, 'video'); ok(/couldn’t be reached/.test(r.message));
});
test('YouTube video IDs are read from every link format', () => {
  const id = u => harness().ctx.youtubeId_(u);
  eq(id('https://www.youtube.com/watch?v=8zX0rue2Hic'), '8zX0rue2Hic'); eq(id('https://youtu.be/8zX0rue2Hic?t=30'), '8zX0rue2Hic');
  eq(id('https://www.youtube.com/watch?list=PL1&v=8zX0rue2Hic'), '8zX0rue2Hic'); eq(id('https://youtube.com/shorts/8zX0rue2Hic'), '8zX0rue2Hic');
  eq(id('https://www.youtube.com/embed/8zX0rue2Hic'), '8zX0rue2Hic'); eq(id('https://www.youtube.com/@gkcs'), '');
});
test('the AI prompt says what the source is: outline, transcript or topic only', () => {
  const h = imported({ props: { OPENAI_API_KEY: 'sk-' + 'x'.repeat(40) } }); const key = item(h, 'Design Content Delivery Network (CDN)').key; let prompt = '';
  h.ctx.__fetch = (url, o) => { if (/responses/.test(url)) { prompt = JSON.parse(o.payload).input[1].content; return h.resp(200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{}' }] }] }); } return null; };
  h.api('generateStudyNotes', key, { article: 'VIDEO OUTLINE …', kind: 'outline', auto: true });
  ok(/NOT a transcript/.test(prompt) && /Follow the video's outline/.test(prompt) && !/Base the notes on the article/.test(prompt), 'outline prompt');
  h.api('generateStudyNotes', key, { article: 'so today we talk about CDNs', kind: 'transcript' }); ok(/This is a video transcript/.test(prompt), 'transcript prompt');
  h.api('generateStudyNotes', key, { article: '', allowGeneral: true }); ok(/No article text is available/.test(prompt), 'topic only');
  h.api('generateStudyNotes', key, { article: 'text', kind: 'evil' }); ok(/Base the notes on the article/.test(prompt) && !/NOT a transcript/.test(prompt), 'unknown kind ignored');
});
test('saved notes remember their source; manual edits keep it, a new import replaces it, bad values are dropped', () => {
  const h = imported(); const key = item(h, 'Scalability').key; const study = { core: '- a' };
  let it = h.api('updateItem', key, { study: study, studySource: { kind: 'outline', host: 'youtube.com' } }).item;
  eq(it.studySource, { kind: 'outline', host: 'youtube.com', on: '2026-12-09' }); eq(Object.keys(it.study), ['core'], 'source is not a section');
  it = h.api('updateItem', key, { study: { core: '- b' } }).item; eq(it.studySource.kind, 'outline', 'kept on edit');
  it = h.api('updateItem', key, { study: study, studySource: { kind: 'general', host: 'x.com' } }).item; eq(it.studySource, { kind: 'general', host: '', on: '2026-12-09' });
  it = h.api('updateItem', key, { study: study, studySource: { kind: 'hack', host: '<b>' } }).item; eq(it.studySource, null);
  eq(item(h, 'Scalability').studySource, null); it = h.api('updateItem', key, { study: {} }).item; eq(it.studySource, null);
});
