#!/usr/bin/env python3
"""Read-only inspection of the live Render deployment (magicsl).

Shows service state, the latest deploy, and the CURRENT env vars (values
redacted for secrets) so we can decide what to change when routing the app
through the new LiteLLM gateway. Also prints git branch sync state.

    python3 scripts/render-check-env.py
"""
import json
import os
import re
import subprocess
import urllib.error
import urllib.request

ROOT = '/home/z/my-project'
SERVICE_ID = 'srv-dc8qstjrjlhs73fa3n80'  # magicsl


def render_key() -> str:
    if os.environ.get('RENDER_KEY'):
        return os.environ['RENDER_KEY']
    try:
        return open(f'{ROOT}/.render-key').read().strip()
    except FileNotFoundError:
        pass
    src = open(f'{ROOT}/scripts/render-create-service.py').read()
    m = re.search(r"RENDER_KEY = '([^']+)'", src)
    if not m:
        raise SystemExit('RENDER_KEY not found (env, .render-key, or render-create-service.py)')
    return m.group(1)


def render(method: str, path: str) -> tuple[int, str]:
    req = urllib.request.Request(
        f'https://api.render.com{path}',
        headers={'Authorization': f'Bearer {render_key()}'},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def redact(v: str) -> str:
    v = re.sub(r'(thk_live_|napi_|rnd_|ghp_|sk-quartet-)[A-Za-z0-9_-]+', r'\1***', v)
    return re.sub(r'(://[^:/@\s]+:)[^@\s]+@', r'\1***@', v)


# Env vars whose values are safe to show in full (no secrets).
SHOW_PLAIN = {'AI_BASE_URL', 'AI_MODEL', 'HOSTNAME', 'NODE_ENV', 'PORT'}


def main() -> None:
    status, body = render('GET', f'/v1/services/{SERVICE_ID}')
    print('== service ==')
    if status != 200:
        print('GET service failed:', status, redact(body)[:500])
        return
    svc = json.loads(body)
    details = svc.get('serviceDetails', {}) or {}
    print('name:', svc.get('name'), '| id:', svc.get('id'))
    print('state:', (details.get('currentDeploy') or {}).get('status') or svc.get('status'))
    print('environment:', svc.get('environment'), '| plan:', details.get('plan'))
    print('url:', details.get('url') or f"https://{svc.get('name')}.onrender.com")

    print('\n== env vars (live) ==')
    status, body = render('GET', f'/v1/services/{SERVICE_ID}/env-vars')
    if status != 200:
        print('GET env-vars failed:', status, redact(body)[:500])
        return
    live = {}
    for entry in json.loads(body):
        live[entry.get('key', '?')] = entry.get('value', '')

    # compare against local .env — print equality booleans only, never values
    local = {}
    try:
        for line in open(f'{ROOT}/.env'):
            line = line.strip()
            if line and not line.startswith('#') and '=' in line:
                k, v = line.split('=', 1)
                local[k] = v
    except FileNotFoundError:
        pass

    for k in sorted(live):
        v = live[k]
        if k in SHOW_PLAIN:
            print(f'  {k} = {v}')
        else:
            fingerprint = v[:10] + '...' if v else '(empty)'
            notes = []
            if k in local:
                notes.append('matches local .env' if local[k] == v else 'DIFFERS from local .env')
            note = f' ({len(v)} chars; ' + '; '.join(notes) + ')' if notes else f' ({len(v)} chars)'
            print(f'  {k} = {redact(fingerprint)}{note}')

    print('\n== latest deploy ==')
    status, body = render('GET', f'/v1/services/{SERVICE_ID}/deploys?limit=1')
    if status == 200:
        deploys = json.loads(body)
        if deploys:
            d = deploys[0]
            cd = d.get('commit') or {}
            print('  status:', d.get('status'), '| commit:', str(cd.get('id', '?'))[:8],
                  redact(str(cd.get('message', ''))[:60]))
            print('  created:', d.get('createdAt'), '| finished:', d.get('finishedAt'))

    print('\n== git ==')
    for cmd in (['git', '-C', ROOT, 'status', '-sb'], ['git', '-C', ROOT, 'log', '--oneline', '-1']):
        out = subprocess.run(cmd, capture_output=True, text=True).stdout.strip()
        print(' ', redact(out))


if __name__ == '__main__':
    main()
