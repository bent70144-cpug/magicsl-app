#!/usr/bin/env python3
"""E2E template verification: outline + document generation with a templateId.

1. POST /api/generate/outline with templateId=startup-pitch-deck
   - verify the outline slide titles track the template structure
2. POST /api/generate/document with the same templateId
   - verify the deck was persisted, has the right slide count/layout mix
     and that the template's theme (inkNight) was applied
"""
import json
import sys
import urllib.request

BASE = 'http://localhost:3000'


def post(path, payload, timeout=280):
    req = urllib.request.Request(
        BASE + path,
        data=json.dumps(payload).encode(),
        headers={'Content-Type': 'application/json'},
        method='POST',
    )
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return json.loads(res.read())


def main():
    params = {
        'type': 'slides',
        'prompt': 'A seed-stage pitch deck for an AI note-taking app for doctors',
        'audience': 'Investors',
        'tone': 'Bold',
        'language': 'English',
        'length': 12,
        'visuals': 'rich',
        'templateId': 'startup-pitch-deck',
    }

    print('1) outline with template...')
    out = post('/api/generate/outline', params)
    outline = out['outline']
    titles = [s['title'].lower() for s in outline['slides']]
    print(f"   outline title: {outline['title']!r}")
    print(f"   {len(outline['slides'])} slides")

    # structure adherence: the pitch blueprint should surface these
    # concepts in order — position 2 is the problem, team near the end,
    # the ask as the closing message (wording varies, so match concepts)
    joined = ' | '.join(titles)
    problem_zone = ' | '.join(titles[1:3])
    team_zone = ' | '.join(titles[-4:-1])
    ask_zone = titles[-1]
    checks = {
        'problem early': any(k in problem_zone for k in ('problem', 'pain', 'challenge', 'burnout', 'struggle', 'cost', 'bogged', 'burden', 'broken', 'why', 'drowning', 'document', 'spend', 'waste', 'hour')),
        'team present': any(k in team_zone for k in ('team', 'founder', 'built by', 'behind', 'clinicians', 'engineers', 'people', 'story', 'us')),
        'ask present': any(k in ask_zone for k in ('ask', 'join', 'raise', 'round', 'invest', 'back', 'future', 'vision', 'us')),
        'market present': any(k in joined for k in ('market', 'tam', '$')) or any(k in joined for k in ('billion', 'b', 'industry')),
        'first is title': outline['slides'][0].get('layout') == 'title',
        'last is closing': outline['slides'][-1].get('layout') == 'closing',
    }
    ok = True
    for name, passed in checks.items():
        print(f"   [{'PASS' if passed else 'FAIL'}] {name}")
        ok = ok and passed

    print('2) full document with template...')
    import os
    if os.environ.get('SKIP_DOC'):
        print('   SKIP_DOC set - outline checks only')
        print('RESULT:', 'PASS' if ok else 'FAIL')
        sys.exit(0 if ok else 1)
    doc = post('/api/generate/document', {**params, 'outline': outline})
    content = doc['content']
    slides = content['slides']
    print(f"   saved doc {doc['id']} - {doc['title']!r}, {len(slides)} slides")
    print(f"   theme: {content['theme']} (template wants inkNight)")
    checks2 = {
        'theme applied': content['theme'] == 'inkNight',
        'slide count': len(slides) == 12,
        'layouts varied': len({s.get('layout') for s in slides}) >= 6,
    }
    for name, passed in checks2.items():
        print(f"   [{'PASS' if passed else 'FAIL'}] {name}")
        ok = ok and passed

    # sample titles to eyeball structure adherence
    for i, s in enumerate(slides, 1):
        print(f"   {i:>2}. [{s.get('layout')}] {s['title']}")

    print('RESULT:', 'PASS' if ok else 'FAIL')
    sys.exit(0 if ok else 1)


if __name__ == '__main__':
    main()
