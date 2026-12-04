#!/usr/bin/env python3
"""E2E verification: visuals-rich deck generation -> PPTX export with images.

Drives the real HTTP API (outline -> document -> export) with visuals=rich and
reports the visual mix (AI images, charts, diagrams, stats, icon grids) plus
the media files embedded in the exported PPTX.
"""
import json
import os
import subprocess
import sys
import time
from collections import Counter

BASE = 'http://localhost:3000'
OUT = '/home/z/my-project/tool-results/e2e'
os.makedirs(OUT, exist_ok=True)


def post(path, body, out, timeout):
    t0 = time.time()
    # large bodies (embedded images) must go via file — argv has a size limit
    body_file = f'{OUT}/body.json'
    with open(body_file, 'w') as f:
        json.dump(body, f)
    r = subprocess.run(
        ['curl', '-s', '-X', 'POST', f'{BASE}{path}',
         '-H', 'Content-Type: application/json',
         '-d', f'@{body_file}', '-o', out, '-w', '%{http_code}',
         '--max-time', str(timeout)],
        capture_output=True, text=True)
    code = r.stdout.strip()
    print(f'POST {path} -> {code} in {time.time() - t0:.1f}s')
    return code


params = {
    'type': 'slides',
    'prompt': 'Startup pitch: an AI note-taking app called MagicNote',
    'audience': 'Investors',
    'tone': 'Bold',
    'language': 'English',
    'length': 8,
    'visuals': 'rich',
}

# 1) outline
code = post('/api/generate/outline', params, f'{OUT}/outline.json', 170)
if code != '200':
    print('OUTLINE FAILED:', open(f'{OUT}/outline.json').read()[:400])
    sys.exit(1)
outline = json.load(open(f'{OUT}/outline.json'))['outline']
print(f"outline: {outline['title']!r}, {len(outline['slides'])} slides")

# 2) document (content + AI images)
code = post('/api/generate/document', {**params, 'outline': outline}, f'{OUT}/doc.json', 280)
if code != '200':
    print('DOCUMENT FAILED:', open(f'{OUT}/doc.json').read()[:400])
    sys.exit(1)
doc = json.load(open(f'{OUT}/doc.json'))
content = doc['content']
slides = content['slides']

layouts = Counter(s.get('layout', 'bullets') for s in slides)
print(f"doc: {doc['id']} {doc['title']!r}")
print(f'slides: {len(slides)}, layouts: {dict(layouts)}')

imgs = [s for s in slides if (s.get('image') or {}).get('dataUrl')]
print(f'AI images embedded: {len(imgs)}')
for s in imgs:
    d = s['image']['dataUrl']
    print(f"  - {s['title'][:45]!r}: {len(d) // 1024} KB jpeg, prompt: {s['image']['prompt'][:60]!r}")

charts = [s for s in slides if s.get('chart')]
diagrams = [s for s in slides if s.get('diagram')]
stats = [s for s in slides if s.get('stats')]
grids = [s for s in slides if s.get('layout') == 'icon-grid']
print(f'charts: {len(charts)}, diagrams: {len(diagrams)}, stats: {len(stats)}, icon-grids: {len(grids)}')

# 3) export to pptx
code = post('/api/export', {
    'format': 'pptx', 'title': doc['title'], 'content': content, 'docType': 'slides',
}, f'{OUT}/deck.pptx', 120)
size = os.path.getsize(f'{OUT}/deck.pptx')
if code != '200' or size < 10000:
    print('EXPORT FAILED:', code, open(f'{OUT}/deck.pptx', 'rb').read()[:300])
    sys.exit(1)
print(f'PPTX: {size / 1024:.0f} KB')

r = subprocess.run(['unzip', '-l', f'{OUT}/deck.pptx'], capture_output=True, text=True)
media = [l.strip() for l in r.stdout.splitlines() if 'ppt/media/' in l]
print(f'embedded media files: {len(media)}')
for l in media:
    print('  ', l)

ok = len(imgs) >= 1 and len(media) >= len(imgs)
print('VISUALS E2E:', 'PASS' if ok else 'CHECK MANUALLY')
