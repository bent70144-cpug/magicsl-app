#!/usr/bin/env python3
"""Configure the existing magicsl Render web service and trigger a deploy.

The service srv-dc8qstjrjlhs73fa3n80 exists but was created bare from the
dashboard (no buildCommand/startCommand/envVars), so deploys ran with Render
defaults — bun install && next build — which skipped `prisma generate` and had
no database or AI-gateway configuration. This script applies the intended
configuration (same values render-create-service.py would have set):

  - build:  bun install --frozen-lockfile && bun run build
            (package.json build now runs prisma generate first and copies the
            prisma client + xberg native libs into the standalone output)
  - start:  bun .next/standalone/server.js
  - env:    QUARTET_DB_URL (Neon, from local .env), AI_BASE_URL, AI_API_KEY,
            AI_MODEL, HOSTNAME=0.0.0.0 — merged OVER the service's existing
            env vars (the Render PUT replaces all env vars, so the script
            GETs the current list first and never drops existing keys)

No secrets live in this file — values are resolved exactly like
render-create-service.py: $RENDER_KEY env var or /home/z/my-project/.render-key
(gitignored), and everything else from os.environ or KEY=VALUE lines in
/home/z/my-project/.env (see .env.example).

Usage: python3 scripts/render-configure-service.py [--deploy]
"""

import json
import os
import re
import sys
import urllib.error
import urllib.request

ENV_FILE = '/home/z/my-project/.env'
RENDER_KEY_FILE = '/home/z/my-project/.render-key'

SERVICE_ID = 'srv-dc8qstjrjlhs73fa3n80'


def render_key() -> str:
    """Render API key: $RENDER_KEY env var -> .render-key file (gitignored)."""
    key = os.environ.get('RENDER_KEY', '').strip()
    if key:
        return key
    if os.path.exists(RENDER_KEY_FILE):
        key = open(RENDER_KEY_FILE).read().strip()
        if key:
            return key
    sys.exit(
        'RENDER_KEY not found. Export RENDER_KEY or create '
        f'{RENDER_KEY_FILE} (one line with the Render API key; the file is '
        'gitignored).'
    )


def env_or_dotenv(key: str) -> str:
    """Read KEY from os.environ first, then KEY=VALUE lines in .env.

    Comment lines (#) and blank lines are skipped; surrounding single/double
    quotes on the value are stripped.
    """
    val = os.environ.get(key, '').strip()
    if val:
        return val
    try:
        with open(ENV_FILE) as f:
            for line in f:
                line = line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                k, v = line.split('=', 1)
                if k.strip() == key:
                    v = v.strip()
                    if len(v) >= 2 and v[0] == v[-1] and v[0] in ('"', "'"):
                        v = v[1:-1]
                    if v:
                        return v
    except FileNotFoundError:
        pass
    sys.exit(f'{key} not found — set it in the environment or add it to {ENV_FILE}')


RENDER_KEY = render_key()
AI_BASE_URL = env_or_dotenv('AI_BASE_URL')
AI_API_KEY = env_or_dotenv('AI_API_KEY')
AI_MODEL = env_or_dotenv('AI_MODEL')

BUILD_CMD = 'bun install --frozen-lockfile && bun run build'
START_CMD = 'bun .next/standalone/server.js'


def neon_url() -> str:
    return env_or_dotenv('QUARTET_DB_URL')


def redact(text: str) -> str:
    text = re.sub(r'(thk_live_|napi_|rnd_|ghp_|sk-quartet-)[A-Za-z0-9_-]+', r'\1[REDACTED]', text)
    return re.sub(r'//([^:/@]+):([^@]+)@', r'//\1:[REDACTED]@', text)


def render(method: str, path: str, payload: dict | list | None = None) -> tuple[int, str]:
    req = urllib.request.Request(
        f'https://api.render.com{path}',
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={'Authorization': f'Bearer {RENDER_KEY}', 'Content-Type': 'application/json'},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def main() -> None:
    # 1. build + start commands
    code, body = render('PATCH', f'/v1/services/{SERVICE_ID}', {
        'buildCommand': BUILD_CMD,
        'startCommand': START_CMD,
    })
    print(f'patch service: {code}')
    if code >= 400:
        print(redact(body)[:500])
        sys.exit(1)

    # 2. env vars. Render's PUT replaces the ENTIRE env-var set, so first GET
    #    the current list (list of {envVar: {key, value}, cursor}), merge our
    #    overrides over it, then PUT the merged full list — never dropping
    #    existing keys.
    code, body = render('GET', f'/v1/services/{SERVICE_ID}/env-vars')
    print(f'get env vars: {code}')
    if code >= 400:
        print(redact(body)[:500])
        sys.exit(1)
    existing: dict[str, str] = {}
    for entry in json.loads(body):
        ev = entry.get('envVar') or {}
        if ev.get('key'):
            existing[ev['key']] = ev.get('value', '')
    overrides = {
        'QUARTET_DB_URL': neon_url(),
        'AI_BASE_URL': AI_BASE_URL,
        'AI_API_KEY': AI_API_KEY,
        'AI_MODEL': AI_MODEL,
        'HOSTNAME': '0.0.0.0',
    }
    merged = {**existing, **overrides}
    env = [{'key': k, 'value': v} for k, v in sorted(merged.items())]
    print(f'env vars: merging {len(overrides)} overrides over {len(existing)} existing keys')
    code, body = render('PUT', f'/v1/services/{SERVICE_ID}/env-vars', env)
    print(f'set env vars: {code}')
    if code >= 400:
        print(redact(body)[:500])
        sys.exit(1)

    # 3. verify (fields live under serviceDetails; env vars via their endpoint)
    code, body = render('GET', f'/v1/services/{SERVICE_ID}')
    if code < 400:
        s = json.loads(body)
        sd = s.get('serviceDetails') or {}
        esd = sd.get('envSpecificDetails') or {}
        print('url:', sd.get('url'))
        print('buildCommand:', esd.get('buildCommand'))
        print('startCommand:', esd.get('startCommand'))
        code2, body2 = render('GET', f'/v1/services/{SERVICE_ID}/env-vars')
        if code2 < 400:
            keys = sorted((e.get('envVar') or {}).get('key', '?') for e in json.loads(body2))
            print('env:', keys)

    # 4. deploy (optional)
    if '--deploy' in sys.argv:
        code, body = render('POST', f'/v1/services/{SERVICE_ID}/deploys', {})
        print(f'trigger deploy: {code}')
        if code < 400:
            print('deploy id:', json.loads(body).get('id'))


if __name__ == '__main__':
    main()
