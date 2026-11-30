#!/usr/bin/env python3
"""Build step for the static site, run by deploy/site-deploy.sh on its export of the ref (never on the repo).

  python3 tools/stamp-assets.py <export dir> <commit>

1. index.html: its local stylesheets become ONE file, css/app.bundle.css (same order, so the same cascade).
   External stylesheets (fonts, Leaflet) move in front of it, so local overrides still win.
   17 render-blocking requests become 1.
2. Every root *.html and components/*.html: each local css/*.css and js/*.js link gets ?v=<content hash>.
   That is what makes the one-year cache in /.htaccess safe: a changed file is a new URL.
3. sw.js: VERSION = uc-<commit> (every deploy empties the visitors' old caches), bundle added to the shell.

Prints one line per generated file ("generated: <path>") so the deploy uploads and verifies it, and exits 1
on anything unexpected (a missing stylesheet, no VERSION line), so a deploy never ships a half-built site.
"""
import hashlib, os, re, sys

if len(sys.argv) != 3:
    sys.exit(__doc__)
root, commit = sys.argv[1], re.sub(r'[^0-9a-zA-Z]', '', sys.argv[2])[:12] or 'dev'
P = lambda *a: os.path.join(root, *a)


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def write(p, s):
    with open(p, 'w', encoding='utf-8', newline='\n') as f:
        f.write(s)


def h8(path):
    with open(path, 'rb') as f:
        return hashlib.md5(f.read()).hexdigest()[:8]


def local(u):
    return not re.match(r'^(https?:)?//|^data:|^#', u)


def clean(u):
    return re.sub(r'^(\./|/)+', '', u.split('?')[0].split('#')[0])


# ---- 1. bundle index.html's local stylesheets ----
idx = read(P('index.html'))
LINK = re.compile(r'[ \t]*<link\b[^>]*\brel=["\']stylesheet["\'][^>]*>[ \t]*\n?', re.I)
HREF = re.compile(r'\bhref=["\']([^"\']+)["\']', re.I)
links = [(m, HREF.search(m.group(0)).group(1)) for m in LINK.finditer(idx) if HREF.search(m.group(0))]
locals_ = [(m, u) for m, u in links if local(u)]
externals = [(m, u) for m, u in links if not local(u) and 'fonts.googleapis.com' not in u]
if not locals_:
    sys.exit('stamp-assets: index.html has no local stylesheets; nothing to bundle (unexpected)')
parts = []
for _, u in locals_:
    p = P(clean(u))
    if not os.path.isfile(p):
        sys.exit(f'stamp-assets: index.html links {u}, which is not in the export')
    parts.append(f'/* ---- {clean(u)} ---- */\n' + read(p).rstrip() + '\n')
write(P('css', 'app.bundle.css'), '/* Generated at deploy by tools/stamp-assets.py from index.html, in link order. Do not edit. */\n' + '\n'.join(parts))
print('generated: css/app.bundle.css')

first = locals_[0][0].start()
indent = re.match(r'[ \t]*', idx[first:]).group(0)
moved = ''.join(f'{indent}<link rel="stylesheet" href="{u}">\n' for _, u in externals)
bundle = f'{indent}<link rel="stylesheet" href="css/app.bundle.css">\n'
drop = {m.start(): m.end() for m, _ in locals_ + externals}
out, i = [], 0
for s in sorted(drop):
    out.append(idx[i:s])
    if s == first:
        out.append(moved + bundle)
    i = drop[s]
out.append(idx[i:])
write(P('index.html'), ''.join(out))

# ---- 2. content-hash every local css/js link in the pages ----
pages = [f for f in os.listdir(root) if f.endswith('.html')]
if os.path.isdir(P('components')):
    pages += ['components/' + f for f in os.listdir(P('components')) if f.endswith('.html')]
ATTR = re.compile(r'\b(href|src)=(["\'])([^"\']+\.(?:css|js))(\?[^"\']*)?\2', re.I)
stamped = 0
for pg in pages:
    s = read(P(pg))

    def sub(m):
        global stamped
        u = m.group(3)
        if not local(u) or clean(u) == 'sw.js':
            return m.group(0)
        f = P(clean(u))
        if not os.path.isfile(f):
            return m.group(0)        # ci-static reports missing files; do not guess here
        stamped += 1
        return f'{m.group(1)}={m.group(2)}{u}?v={h8(f)}{m.group(2)}'

    new = ATTR.sub(sub, s)
    if new != s:
        write(P(pg), new)
print(f'stamp-assets: {stamped} css/js links stamped with a content hash in {len(pages)} pages', file=sys.stderr)

# ---- 3. service worker: per-deploy cache name, bundle in the offline set ----
sw = read(P('sw.js'))
sw2, n = re.subn(r"const VERSION = '[^']*';", f"const VERSION = 'uc-{commit}';", sw)
if n != 1:
    sys.exit('stamp-assets: sw.js has no single VERSION line')
sw2 = sw2.replace("const SHELL = [", "const SHELL = [\n  '/css/app.bundle.css',", 1)
write(P('sw.js'), sw2)
print(f'stamp-assets: sw.js VERSION = uc-{commit}', file=sys.stderr)
