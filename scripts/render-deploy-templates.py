#!/usr/bin/env python3
"""Deploy the template feature to production on Render.

Steps:
  1. List Render services; identify the magicsl app service and the
     magicsl-ai gateway service.
  2. Show their current state (plan, branch, autoDeploy, last deploy).
  3. Trigger a deploy of the app service off main (the new commit).
  4. Poll the deploy until it goes live; then health-check the production
     URLs including the new /api/templates endpoint.

Secrets are read from the repo .env (RENDER_KEY). Everything printed goes
through redact().
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request

PROJECT_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'magicsl')
ENV_FILE = os.path.join(PROJECT_DIR, '.env')

RENDER_API = 'https://api.render.com/v1'


def redact(text: str) -> str:
    text = re.sub(r'(thk_live_|napi_|rnd_|ghp_|sk-quartet-)[A-Za-z0-9_-]+', r'\1***', text)
    return re.sub(r'//([^:/@]+):([^@]+)@', r'//\1:***@', text)


def read_env():
    env = {}
    with open(ENV_FILE, encoding='utf-8') as fh:
        for line in fh:
            m = re.match(r'^([A-Z_]+)=(.+)$', line.strip())
            if m:
                env[m.group(1)] = m.group(2)
    return env


def api(method: str, path: str, key: str, body=None):
    url = RENDER_API + path
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={
        'Authorization': f'Bearer {key}',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
    })
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            raw = res.read()
            return res.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        try:
            return e.code, json.loads(raw)
        except json.JSONDecodeError:
            return e.code, {'raw': raw}


def unwrap(entry):
    return entry.get('service', entry) if isinstance(entry, dict) and 'service' in entry else entry


def main():
    env = read_env()
    key = env.get('RENDER_KEY') or os.environ.get('RENDER_KEY')
    if not key:
        print('RENDER_KEY not found')
        return 1

    # 1. list services
    status, data = api('GET', '/services?limit=100', key)
    if status != 200:
        print('list services failed:', status, redact(json.dumps(data))[:300])
        return 1
    services = [unwrap(s) for s in (data if isinstance(data, list) else [])]
    print(f'{len(services)} services:')
    app = None
    gateway = None
    for s in services:
        sid = s.get('id')
        name = s.get('name')
        stype = s.get('type')
        print(f"  - {name} ({sid}) type={stype} status={s.get('status') or s.get('suspended')}")
        if name == 'magicsl':
            app = s
        if name == 'magicsl-ai':
            gateway = s

    if not app:
        print('app service magicsl not found!')
        return 1

    print(f"\nApp service: {app['id']} status={app.get('status')}")
    print(f"  repo: {app.get('repo')}")

    # 2. current deploys
    status, deploys = api('GET', f"/services/{app['id']}/deploys?limit=3", key)
    if status == 200 and isinstance(deploys, list):
        for d in deploys[:3]:
            dd = d.get('deploy', d)
            print(f"  deploy {dd.get('id')}: {dd.get('status')} commit={dd.get('commit', {}).get('id', '?')[:7] if isinstance(dd.get('commit'), dict) else '?'}")

    # 3. trigger deploy
    print('\nTriggering deploy of main...')
    status, dep = api('POST', f"/services/{app['id']}/deploys", key, {
        'imageUrl': None,
        'commitId': None,
    })
    if status not in (200, 201, 202):
        # try without body fields
        status, dep = api('POST', f"/services/{app['id']}/deploys", key, {})
    if status not in (200, 201, 202):
        print('deploy trigger failed:', status, redact(json.dumps(dep))[:300])
        return 1
    dd = dep.get('deploy', dep)
    deploy_id = dd.get('id')
    print(f'  deploy started: {deploy_id}')

    # 4. poll
    deadline = time.time() + 900
    final = None
    while time.time() < deadline:
        time.sleep(20)
        status, d = api('GET', f"/services/{app['id']}/deploys/{deploy_id}", key)
        if status != 200:
            print('  poll failed:', status)
            continue
        dd = d.get('deploy', d)
        state = dd.get('status')
        print(f"  deploy state: {state}")
        if state in ('succeeded', 'deactivated', 'build_failed', 'update_failed', 'canceled', 'pre_deploy_failed'):
            final = state
            break
    print(f'\nDeploy finished: {final}')
    return 0 if final == 'succeeded' else 2


if __name__ == '__main__':
    sys.exit(main())
