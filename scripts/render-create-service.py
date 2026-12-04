#!/usr/bin/env python3
"""Create the magicsl Render web service (run after billing is set up).

The only blocker when this was authored: the Render workspace had no payment
method (HTTP 402 — Render requires a card even for the free plan). Add one at
https://dashboard.render.com/billing, then run:

    python3 scripts/render-create-service.py

No secrets live in this file — everything is resolved at runtime:
  - RENDER_KEY:  $RENDER_KEY env var, else /home/z/my-project/.render-key
                 (gitignored; single line holding the Render API key)
  - other values: os.environ first, then KEY=VALUE lines parsed from
                 /home/z/my-project/.env (see .env.example for the template)

Configures:
  - repo:   github.com/bent70144-cpug/magicsl (branch main, autoDeploy on)
  - build:  bun (lockfile-faithful install) + prisma generate + next build
  - start:  node .next/standalone/server.js (Next standalone output)
  - env:    QUARTET_DB_URL, AI_BASE_URL, AI_API_KEY, AI_MODEL, HOSTNAME
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

ENV_FILE = '/home/z/my-project/.env'
RENDER_KEY_FILE = '/home/z/my-project/.render-key'

OWNER_ID = 'tea-dc8qe49ksfps73bup2lg'  # Render workspace id — identifier, not a secret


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

BUILD_CMD = (
    'curl -fsSL -o /usr/local/bin/bun https://github.com/oven-sh/bun/releases/latest/download/bun-linux-x64'
    ' && chmod +x /usr/local/bin/bun && bun --version'
    ' && bun install --frozen-lockfile'
    ' && bunx prisma generate'
    ' && bun run build'
)

SERVICE_NAME = 'magicsl'


def neon_url() -> str:
    return env_or_dotenv('QUARTET_DB_URL')


def render(method: str, path: str, payload: dict | None = None) -> tuple[int, str]:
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


def redact(text: str) -> str:
    text = re.sub(r'(thk_live_|napi_|rnd_|ghp_)[A-Za-z0-9_]+', r'\1[REDACTED]', text)
    return re.sub(r'//([^:/@]+):([^@]+)@', r'//\1:[REDACTED]@', text)


def existing_service() -> dict | None:
    status, body = render('GET', '/v1/services?limit=100')
    if status != 200:
        return None
    for entry in json.loads(body):
        svc = entry.get('service', entry)
        if svc.get('name') == SERVICE_NAME:
            return svc
    return None


def main() -> None:
    if (svc := existing_service()):
        print(f'service already exists: {svc.get("id")} — nothing to do')
        return

    payload = {
        'autoDeploy': 'yes',
        'type': 'web_service',
        'name': SERVICE_NAME,
        'ownerId': OWNER_ID,
        'repo': 'https://github.com/bent70144-cpug/magicsl',
        'branch': 'main',
        'serviceDetails': {
            'runtime': 'node',
            'region': 'virginia',
            'envSpecificDetails': {
                'buildCommand': BUILD_CMD,
                'startCommand': 'node .next/standalone/server.js',
                'healthCheckPath': '/',
                'plan': 'free',
            },
        },
        'envVars': [
            {'key': 'QUARTET_DB_URL', 'value': neon_url()},
            {'key': 'AI_BASE_URL', 'value': AI_BASE_URL},
            {'key': 'AI_API_KEY', 'value': AI_API_KEY},
            {'key': 'AI_MODEL', 'value': AI_MODEL},
            {'key': 'HOSTNAME', 'value': '0.0.0.0'},
            {'key': 'NODE_ENV', 'value': 'production'},
        ],
    }
    status, body = render('POST', '/v1/services', payload)
    print('HTTP', status)
    print(redact(body)[:1500])
    if status in (200, 201):
        d = json.loads(body)
        open('/home/z/my-project/tool-results/render-service.json', 'w').write(json.dumps(d))
        print('\nService created. First deploy is running — poll with:')
        print(f'  curl -s -H "Authorization: Bearer $RENDER_KEY" '
              f'"https://api.render.com/v1/services/{d["id"]}/deploys?limit=1"')


if __name__ == '__main__':
    main()
