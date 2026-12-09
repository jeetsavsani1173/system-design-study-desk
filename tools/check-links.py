"""Validates every link in a topic CSV (HTTP status, soft 404s, home-page redirects, GitHub raw files, YouTube availability).
Usage: python3 tools/check-links.py sd-topics.csv /tmp/links.json  — prints BROKEN / BLOCKED links; exit code 1 if any is broken."""
import csv, json, re, sys, ssl, urllib.request, urllib.parse, concurrent.futures as cf, html, time

UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36'
SOFT404 = re.compile(r'\b(404|page not found|not found|page (does not|doesn.t) exist|no longer available|this page could not be found)\b', re.I)
ctx = ssl.create_default_context()

def get(url, timeout=30):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9'})
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=ctx) as r:
            body = r.read(400000).decode(r.headers.get_content_charset() or 'utf-8', 'replace')
            return r.status, r.geturl(), r.headers.get('Content-Type', ''), body
    except urllib.error.HTTPError as e:
        try: body = e.read(100000).decode('utf-8', 'replace')
        except Exception: body = ''
        return e.code, url, e.headers.get('Content-Type', '') if e.headers else '', body
    except Exception as e:
        return 0, url, '', 'ERROR: ' + str(e)[:150]

def title_of(body):
    m = re.search(r'<title[^>]*>(.*?)</title>', body, re.S | re.I)
    return html.unescape(re.sub(r'\s+', ' ', m.group(1))).strip()[:120] if m else ''

def check(url):
    host = urllib.parse.urlparse(url).netloc.lower()
    out = {'url': url, 'host': host}
    if 'youtube.com' in host or 'youtu.be' in host:
        code, _, _, body = get('https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote(url, safe=''))
        out.update(kind='video', status=code)
        if code == 200:
            try: out['title'] = json.loads(body).get('title', '')
            except Exception: pass
            out['ok'] = True
        else: out['ok'] = False; out['problem'] = 'video unavailable (oEmbed HTTP %s)' % code
        return out
    code, final, ctype, body = 0, url, '', ''
    for attempt in range(3):
        code, final, ctype, body = get(url)
        if code not in (0, 429, 500, 502, 503, 504): break
        time.sleep(2 + attempt * 3)
    t = title_of(body) if 'html' in ctype or '<title' in body[:5000].lower() else ''
    out.update(status=code, final=final, title=t)
    fpath = urllib.parse.urlparse(final).path.rstrip('/')
    opath = urllib.parse.urlparse(url).path.rstrip('/')
    if code == 0: out.update(ok=False, problem=body[:150])
    elif code in (401, 403, 429, 503) and re.search(r'cloudflare|just a moment|captcha|access denied|attention required', body, re.I) or code in (403, 429):
        out.update(ok=None, problem='blocked automatic access (HTTP %s) — needs a browser check' % code)
    elif code >= 400: out.update(ok=False, problem='HTTP %s' % code)
    elif SOFT404.search(t) and not SOFT404.search(url): out.update(ok=False, problem='page says: ' + t)
    elif opath and not fpath and urllib.parse.urlparse(final).netloc: out.update(ok=False, problem='redirected to the site home page: ' + final)
    else: out['ok'] = True
    gh = re.match(r'^https?://github\.com/([^/]+)/([^/]+)/blob/(.+)$', url)
    if gh and out.get('ok'):
        raw = 'https://raw.githubusercontent.com/%s/%s/%s' % (gh.group(1), gh.group(2), re.sub(r'[?#].*$', '', gh.group(3)))
        rc, _, _, rb = get(raw)
        out['raw_status'] = rc; out['raw_words'] = len(re.findall(r'\w+', rb))
        if rc != 200: out.update(ok=False, problem='GitHub page exists but its raw file (used for AI notes) returns HTTP %s' % rc)
    return out

rows = list(csv.reader(open(sys.argv[1], encoding='utf-8')))[1:]
links = {}
for r in rows:
    if r[1] == 'resource' and r[3]: links.setdefault(r[3], []).append(r[0] + ' resource: ' + r[2])
    if r[1] == 'topic':
        if r[3]: links.setdefault(r[3], []).append(r[0] + ': ' + r[2])
        if r[5]: links.setdefault(r[5], []).append(r[0] + ' (2nd): ' + r[2])
with cf.ThreadPoolExecutor(12) as ex:
    res = list(ex.map(check, links))
for x in res: x['used_by'] = links[x['url']]
json.dump(res, open(sys.argv[2], 'w'), indent=1, ensure_ascii=False)
bad = [x for x in res if x['ok'] is False]; blocked = [x for x in res if x['ok'] is None]
print('links', len(res), 'ok', sum(1 for x in res if x['ok']), 'broken', len(bad), 'blocked', len(blocked))
for x in bad: print('BROKEN ', x['url'], '|', x.get('problem'), '|', '; '.join(x['used_by']))
for x in blocked: print('BLOCKED', x['url'], '|', x.get('problem'))
sys.exit(1 if bad else 0)
