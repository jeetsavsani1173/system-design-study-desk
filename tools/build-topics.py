"""Builds sd-topics.csv (the public starter list) from the learning-plan workbook.
Only titles, links, sections, groups, priority and notes are exported — never Status/progress.
Usage:  python3 tools/build-topics.py "Java + LLD + HLD Learning Plan.xlsx" sd-topics.csv   (needs: pip install openpyxl)
Then:   python3 tools/check-links.py sd-topics.csv /tmp/links.json   and   node tests/run.js"""
import csv, re, sys, openpyxl

SRC, OUT = sys.argv[1], sys.argv[2]
FIX_LINKS = {  # wrong / private links in the workbook → public pages (verified HTTP 200)
    'Data Replication': 'https://algomaster.io/learn/system-design/database-replication',
    'Design Autocomplete for Search Engines': 'https://algomaster.io/learn/system-design-interviews/design-search-autocomplete-system',
    'Database Architectures': 'https://www.mongodb.com/resources/basics/databases/database-architecture',  # old MongoDB article returns 404
}
RESOURCE_LABELS = {
    'Medium Blog': 'System Design for Beginners (Medium)',
    'Github Blogs': 'awesome-system-design-resources (GitHub)',
    'HLD content': 'System Design School — primer',
    'Scaler Content': 'Scaler — Design Patterns guide',
    'Github(awesome-low-level-design)': 'awesome-low-level-design (GitHub)',
}
ICON = re.compile(r'^[^A-Za-z0-9(\["\'`]')

def hyperlink(v):
    m = re.match(r'=HYPERLINK\("([^"]*)",\s*"([^"]*)"\)', str(v or ''))
    return (m.group(1), m.group(2).strip()) if m else ('', str(v or '').strip())

def clean_url(u):
    u = str(u or '').strip()
    return u if re.match(r'^https?://', u) and 'docs.google.com/spreadsheets' not in u else ''

def prio(p):
    p = str(p or '').lower()
    return 'High' if 'high' in p else 'Medium' if 'med' in p else 'Low' if 'low' in p else ''

wb = openpyxl.load_workbook(SRC)
rows = [['Track', 'Type', 'Title', 'Link', 'Alt Title', 'Alt Link', 'Priority', 'Note']]

def emit(track, ws, title_col, status_cols, link_col, alt_title_col=None, alt_link_col=None, prio_col=None, note_col=None):
    header = None
    for r in ws.iter_rows(min_row=1, max_row=ws.max_row):
        v = [c.value for c in r]
        g = lambda i: v[i] if i is not None and i < len(v) else None
        first = str(g(0) or '').strip()
        if header is None:
            if first.lower().startswith('topic name'): header = r[0].row; continue
            url = clean_url(g(1))
            if first and url: rows.append([track, 'resource', RESOURCE_LABELS.get(first, first), url, '', '', '', ''])
            continue
        url0, title = hyperlink(g(title_col))
        if title.startswith('=') or str(g(3) or '').startswith('=IFERROR'):  # junk formula rows (e.g. leftover AI() cells)
            if not title or title.startswith('='): continue
        alt_title = str(g(alt_title_col) or '').strip() if alt_title_col is not None else ''
        if not title and not alt_title: continue
        has_status = any(str(g(c) or '').strip() for c in status_cols)
        # A row with a link is a topic even if its Status cell was left blank (e.g. LLD "Design Principles").
        has_link = bool(clean_url(g(link_col)) or clean_url(url0) or (alt_link_col is not None and clean_url(g(alt_link_col))))
        if not has_status and not has_link:
            rows.append([track, 'section' if ICON.match(title) else 'group', title, '', '', '', '', ''])
            continue
        link = FIX_LINKS.get(title) or clean_url(g(link_col)) or clean_url(url0)
        alt_link = clean_url(g(alt_link_col)) if alt_link_col is not None else ''
        if not title:  # only the second resource is filled in (LLD "Module 1" rows) → it is the main resource
            title, link, alt_title, alt_link = alt_title, alt_link, '', ''
        rows.append([track, 'topic', title, link, alt_title, alt_link, prio(g(prio_col)) if prio_col is not None else '',
                     str(g(note_col) or '').strip() if note_col is not None else ''])

emit('hld', wb['HLD Blogs'], title_col=0, status_cols=[1], link_col=2, prio_col=3)
emit('lld', wb['LLD Blogs'], title_col=0, status_cols=[1, 3], link_col=6, alt_title_col=2, alt_link_col=7, prio_col=4, note_col=5)

with open(OUT, 'w', newline='', encoding='utf-8') as f:
    csv.writer(f, lineterminator='\n').writerows(rows)
topics = [r for r in rows[1:] if r[1] == 'topic']
print('rows', len(rows) - 1, 'topics', len(topics), 'hld', sum(r[0] == 'hld' for r in topics), 'lld', sum(r[0] == 'lld' for r in topics))
print('topics without any link:', [r[2] for r in topics if not r[3] and not r[5]])
print('private links left:', sum('docs.google.com' in ','.join(r) for r in rows))
