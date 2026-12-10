// Local preview: runs src/Code.gs against an in-memory Google Sheet and serves src/Index.html with a google.script.run shim.
// Usage: node tests/server.js → http://localhost:8767  (?as=viewer@gmail.com for view-only, ?as=editor@gmail.com for an editor)
// Starts like a brand-new user (empty sheet → welcome + import). Options: TODAY=2026-12-09, MOCK_AI=1 (canned AI + article text),
// SEED=1 (import the topic list on start), PORT=8767, DELAY=120 (ms per call), TEST_HOOKS=1 (/__today?d=… moves the date).
const http = require('http');
const H = require('./harness.js')({ today: process.env.TODAY || null, props: process.env.MOCK_AI ? { OPENAI_API_KEY: 'sk-' + 'm'.repeat(40) } : {} });
const { ctx } = H;
if (process.env.MOCK_AI) {
  ctx.__fetch = (url, o) => {
    if (/api\.openai\.com\/v1\/models\//.test(url)) return H.resp(200, '{}');
    if (/api\.openai\.com\/v1\/responses/.test(url)) {
      const notes = { core_idea: '- What: spreading load across machines\n- Why: one server has limits', when_to_use: '- Use when: traffic grows\n- Avoid when: data fits on one box', trade_offs: '- Gains capacity but costs coordination', numbers_to_remember: '- p99 latency target ~100 ms', real_world_examples: '- Netflix — horizontal scaling of stateless services', interview_follow_ups: '- How do you handle sessions? → keep servers stateless', flashcards: [{ q: 'Vertical vs horizontal?', a: 'Bigger box vs more boxes.' }, { q: 'Why stateless?', a: 'Any server can take any request.' }] };
      return H.resp(200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(notes) }] }], usage: { input_tokens: 1, output_tokens: 1, total_tokens: 2 } });
    }
    if (/youtube\.com\/watch/.test(url)) return H.resp(200, '<html><script>var ytInitialPlayerResponse = {"videoDetails":{"videoId":"8zX0rue2Hic","title":"System Design: Content Delivery Networks","lengthSeconds":"669","author":"Gaurav Sen","shortDescription":"CDNs are servers spread across the globe that serve content near the user.\\n\\n00:00 Use case\\n00:57 Caching\\n03:17 Global cache"}};</script></html>');
    if (/^https?:\/\//.test(url) && !/sd-topics\.csv$/.test(url)) return H.resp(200, '<html><head><title>Demo article</title></head><body><article><h2>Overview</h2>' + '<p>' + 'Scalability means handling more load by adding resources. '.repeat(40) + '</p></article></body></html>', { 'Content-Type': 'text/html; charset=utf-8' });
    return null;
  };
}
if (process.env.SEED) ctx.importTopics('', 'create');
const shim = `<script>window.google={script:{run:(function mk(ok,fail){return new Proxy({},{get(_,fn){if(fn==='withSuccessHandler')return h=>mk(h,fail);if(fn==='withFailureHandler')return h=>mk(ok,h);return(...a)=>fetch('/api/'+fn+location.search,{method:'POST',body:JSON.stringify(a)}).then(r=>r.json()).then(j=>j.error?fail&&fail(new Error(j.error)):ok&&ok(j.result));}})})()}};</script>`;
const PORT = Number(process.env.PORT || 8767);
http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const email = u.searchParams.get('as') || 'owner@gmail.com';
  ctx.__email = email;
  if (u.pathname.startsWith('/api/')) {
    let b = ''; req.on('data', c => (b += c));
    req.on('end', () => setTimeout(() => {
      ctx.__email = email;
      try { res.end(JSON.stringify({ result: JSON.parse(JSON.stringify(ctx[u.pathname.slice(5)](...JSON.parse(b || '[]')) ?? null)) })); }
      catch (e) { res.end(JSON.stringify({ error: e.message })); }
    }, Number(process.env.DELAY || 120)));
    return;
  }
  // Test hook (only with TEST_HOOKS=1): /__today?d=2026-12-13 moves the server's date, e.g. to make revisions due.
  if (process.env.TEST_HOOKS && u.pathname === '/__today') { ctx.__today = u.searchParams.get('d') || null; res.end(String(ctx.__today)); return; }
  if (u.pathname === '/dump') { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(Object.fromEntries(Object.entries(H.sheets).map(([k, v]) => [k, v.disp])))); return; }
  if (u.pathname !== '/') { res.statusCode = 404; res.end('not found'); return; }
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(ctx.doGet().html.replace('<head>', '<head>' + shim));
}).listen(PORT, () => console.log('System Design Study Desk preview on http://localhost:' + PORT));
