// Minimal in-memory mock of the Apps Script services used by src/Code.gs, so the server can be tested with Node.
// A fresh harness = a brand-new user: an empty Google Sheet (no HLD / LLD tabs) until importTopics() runs.
const fs = require('fs'), vm = require('vm'), path = require('path');
const SRC = path.join(__dirname, '..', 'src');
const CSV_PATH = path.join(__dirname, '..', 'sd-topics.csv');
const CSV_URL = 'https:' + '//example.github.io/system-design-study-desk/sd-topics.csv';

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

function mkSheet(name, disp, forms) {
  disp = disp || []; forms = forms || {};
  const validations = {};
  const sh = {
    name, hidden: false, disp, forms, validations, frozen: 0,
    getName: () => name,
    getLastRow() { let n = disp.length; while (n && (disp[n - 1] || []).every(v => v === '' || v == null)) n--; return n; },
    getLastColumn() { return disp.reduce((m, r) => Math.max(m, (r || []).length), 0); },
    getMaxRows: () => 1000, setFrozenRows(n) { sh.frozen = n; }, hideSheet() { sh.hidden = true; },
    setColumnWidth() { return sh; },
    clearContents() { disp.length = 0; Object.keys(forms).forEach(k => delete forms[k]); return sh; },
    getRange(r, c, nr, nc) {
      if (!(r >= 1 && c >= 1)) throw new Error('Range out of bounds: ' + r + ',' + c);
      nr = nr || 1; nc = nc || 1;
      const cell = (i, j) => String(((disp[r - 1 + i] || [])[c - 1 + j]) ?? '');
      const grid = f => { const o = []; for (let i = 0; i < nr; i++) { const row = []; for (let j = 0; j < nc; j++) row.push(f(i, j)); o.push(row); } return o; };
      const write = (i, j, x) => { while (disp.length < r + i) disp.push([]); const row = disp[r - 1 + i]; while (row.length < c - 1 + j) row.push(''); row[c - 1 + j] = typeof x === 'boolean' ? (x ? 'TRUE' : 'FALSE') : String(x); };
      const rng = {
        getDisplayValues: () => grid(cell), getValues: () => grid(cell),
        getDisplayValue: () => cell(0, 0), getValue: () => cell(0, 0),
        getFormulas: () => grid((i, j) => forms[(r + i) + ':' + (c + j)] || ''),
        setValues(v) {
          if (v.length !== nr || v.some(x => x.length !== nc)) throw new Error('setValues dimension mismatch');
          for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) write(i, j, v[i][j]);
          return rng;
        },
        setValue(x) { write(0, 0, x); delete forms[r + ':' + c]; return rng; },
        clearContent() { for (let i = 0; i < nr; i++) for (let j = 0; j < nc; j++) if (disp[r - 1 + i]) disp[r - 1 + i][c - 1 + j] = ''; return rng; },
        setDataValidations(v) { if (v.length !== nr) throw new Error('setDataValidations dimension mismatch'); v.forEach((row, i) => { if (row[0]) validations[(r + i) + ':' + c] = row[0]; }); return rng; },
        setDataValidation(rule) { validations[r + ':' + c] = rule; return rng; },
        setNumberFormat: () => rng, setFontWeight: () => rng, setFontSize: () => rng, setFontStyle: () => rng, setFontColor: () => rng, setBackground: () => rng
      };
      return rng;
    }
  };
  return sh;
}

module.exports = function create(opts) {
  opts = opts || {};
  const order = [], sheets = {};
  const add = (n, d, f) => { sheets[n] = mkSheet(n, d, f); order.push(n); return sheets[n]; };
  if (opts.seed) opts.seed(add, mkSheet);
  const ss = {
    getSheetByName: n => sheets[n] || null, getSheets: () => order.map(n => sheets[n]),
    insertSheet(n) { if (sheets[n]) throw new Error('A sheet with the name "' + n + '" already exists.'); return add(n, []); },
    getOwner: () => ({ getEmail: () => 'owner@gmail.com' }), getUrl: () => 'https:' + '//docs.google.com/spreadsheets/d/test'
  };
  const props = Object.assign({ OWNER_EMAIL: 'owner@gmail.com', ALLOWED_EMAILS: 'viewer@gmail.com', EDITOR_EMAILS: 'editor@gmail.com', SPREADSHEET_ID: 'test-sheet-id-0123456789abc', TOPICS_CSV_URL: CSV_URL }, opts.props || {});
  Object.keys(props).forEach(k => { if (props[k] === null) delete props[k]; });
  const fetches = [];
  const resp = (code, body, headers) => ({ getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body), getHeaders: () => headers || {}, getContent: () => Buffer.from(String(body)) });
  const ctx = {
    console,
    __email: 'owner@gmail.com', __today: opts.today || null, __fetch: null, __csv: null,
    SpreadsheetApp: {
      getActive: () => (opts.bound ? ss : null),
      openById: id => { if (opts.badId && id === opts.badId) throw new Error('not found'); ctx.__openedId = id; return ss; },
      newDataValidation() { const b = { requireValueInList: v => { b.list = v; return b; }, setAllowInvalid: () => b, build: () => ({ list: b.list }) }; return b; }
    },
    Session: { getActiveUser: () => ({ getEmail: () => ctx.__email }), getScriptTimeZone: () => 'Asia/Kolkata' },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = String(v); }, deleteProperty: k => { delete props[k]; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    UrlFetchApp: {
      fetch(url, o) {
        o = o || {}; fetches.push({ url, o });
        if (ctx.__fetch) { const r = ctx.__fetch(url, o); if (r) return r; }
        if (url === CSV_URL) return resp(200, ctx.__csv != null ? ctx.__csv : fs.readFileSync(CSV_PATH, 'utf8'));
        throw new Error('no network in tests: ' + url);
      }
    },
    Utilities: {
      sleep() {},
      parseCsv: t => parseCsv(t).filter(r => r.length > 1 || r[0] !== ''),
      formatDate(d, tz, f) {
        const p = n => String(n).padStart(2, '0');
        const day = ctx.__today || `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
        return f.includes('HH') ? `${day}T${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` : day;
      }
    },
    HtmlService: {
      createTemplateFromFile(name) {
        const t = { evaluate() { const h = fs.readFileSync(path.join(SRC, name + '.html'), 'utf8').replace('<?!= bootUser ?>', t.bootUser); const o = { setTitle: x => { o.title = x; return o; }, addMetaTag: () => o, setFaviconUrl: () => o, html: h }; return o; } };
        return t;
      },
      createHtmlOutput(h) { const o = { setTitle: x => { o.title = x; return o; }, addMetaTag: () => o, html: h }; return o; }
    }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(SRC, 'Code.gs'), 'utf8'), ctx, { filename: 'Code.gs' });
  const as = (email, fn) => { const prev = ctx.__email; ctx.__email = email; try { return fn(); } finally { ctx.__email = prev; } };
  const json = v => JSON.parse(JSON.stringify(v)); // cross the vm boundary like google.script.run does
  const api = (fn, ...a) => json(ctx[fn](...a));
  return { ctx, ss, sheets, props, fetches, resp, as, api, CSV_URL, parseCsv };
};
module.exports.parseCsv = parseCsv;
module.exports.CSV_PATH = CSV_PATH;
