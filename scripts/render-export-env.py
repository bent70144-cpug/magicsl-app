#!/usr/bin/env python3
"""Export the live Render env vars (app + LiteLLM gateway) into local .env.

Reconstructs the complete local environment file with REAL values pulled
from the Render API, so the repository can carry a complete .env — the repo
is being made private and the user explicitly wants every env var and API
key committed to main.

Outputs:
  - overwrites /home/z/my-project/.env with all values (app vars, gateway
    vars, plus a local-dev DATABASE_URL pointing at the SQLite file)
  - prints a SAFE summary: key names, fingerprints (first 14 chars) and
    match verdicts for cross-service consistency checks

Usage: python3 scripts/render-export-env.py
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = '/home/z/my-project'
APP_ID = 'srv-dc8qstjrjlhs73fa3n80'  # magicsl
GATEWAY_NAMES = ('magicsl-ai', 'magicsl-gateway', 'magicsl-litellm')
ENV_FILE = os.path.join(ROOT, '.env')


def render_key() -> str:
    env = os.environ.get('RENDER_KEY', '').strip()
    if env:
        return env
    p = os.path.join(ROOT, '.render-key')
    if os.path.exists(p):
        v = open(p).read().strip()
        if v:
            return v
    src = open(os.path.join(ROOT, 'scripts', 'render-create-service.py')).read()
    m = re.search(r"RENDER_KEY = '([^']+)'", src)
    if m:
        return m.group(1)
    sys.exit('RENDER_KEY not found (.render-key / env / legacy script)')


def render(method: str, path: str, payload=None):
    req = urllib.request.Request(
        f'https://api.render.com{path}',
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={'Authorization': f'Bearer {render_key()}',
                 'Content-Type': 'application/json'},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def unwrap(entry):
    return entry.get('service', entry) if isinstance(entry, dict) else entry


def env_of(service_id: str) -> dict:
    code, body = render('GET', f'/v1/services/{service_id}/env-vars')
    if code != 200:
        sys.exit(f'GET env-vars for {service_id} failed: HTTP {code}')
    out = {}
    for entry in json.loads(body):
        ev = entry.get('envVar') or entry
        if ev.get('key'):
            out[ev['key']] = ev.get('value', '')
    return out


def fp(v: str) -> str:
    """Fingerprint: first 14 chars visible, the rest masked."""
    v = v or ''
    if len(v) <= 14:
        return f'(len {len(v)})'
    return v[:14] + '*' * min(len(v) - 14, 20) + f' (len {len(v)})'


def main() -> None:
    code, body = render('GET', '/v1/services?limit=100')
    if code != 200:
        sys.exit(f'list services failed: HTTP {code}')
    gateway_id = gateway_name = None
    for entry in json.loads(body):
        svc = unwrap(entry)
        if svc.get('name') in GATEWAY_NAMES and svc.get('type') == 'web_service':
            gateway_id, gateway_name = svc['id'], svc['name']
            break

    app_env = env_of(APP_ID)
    gw_env = env_of(gateway_id) if gateway_id else {}

    lines = [
        '# Quartet AI — full environment with REAL values.',
        '# App service "magicsl" + LiteLLM gateway "magicsl-ai" (Render).',
        '# Committed to the private repository per explicit user request.',
        '',
        '# ---- local dev (SQLite; production uses QUARTET_DB_URL below) ----',
        'DATABASE_URL=file:/home/z/my-project/db/custom.db',
        '',
        '# ---- App web service (magicsl) ----',
    ]
    for k in sorted(app_env):
        lines.append(f'{k}={app_env[k]}')
    lines += ['', '# ---- LiteLLM gateway service (magicsl-ai) ----']
    for k in sorted(gw_env):
        lines.append(f'{k}={gw_env[k]}')
    with open(ENV_FILE, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(lines) + '\n')
    print(f'wrote {ENV_FILE} ({len(app_env)} app vars, {len(gw_env)} gateway vars)')

    print('\n== app env ==')
    for k in sorted(app_env):
        print(f'  {k} = {fp(app_env[k])}')
    print('\n== gateway env ==')
    for k in sorted(gw_env):
        print(f'  {k} = {fp(gw_env[k])}')

    print('\n== consistency checks ==')
    print('  AI_BASE_URL   =', app_env.get('AI_BASE_URL', '(missing)'))
    print('  AI_MODEL      =', app_env.get('AI_MODEL', '(missing)'))
    a, m = app_env.get('AI_API_KEY', ''), gw_env.get('LITELLM_MASTER_KEY', '')
    print('  app AI_API_KEY == gateway LITELLM_MASTER_KEY:',
          'MATCH' if a and a == m else 'DIFFER')
    if gateway_id:
        print(f'  gateway service: {gateway_name} ({gateway_id})')


if __name__ == '__main__':
    main()
