#!/usr/bin/env python3
"""Debug helper: dump raw (redacted) Render API responses for magicsl."""
import json
import re
import urllib.error
import urllib.request

ROOT = '/home/z/my-project'
SERVICE_ID = 'srv-dc8qstjrjlhs73fa3n80'


def render_key() -> str:
    src = open(f'{ROOT}/scripts/render-create-service.py').read()
    return re.search(r"RENDER_KEY = '([^']+)'", src).group(1)


def redact(v: str) -> str:
    v = re.sub(r'(thk_live_|napi_|rnd_|ghp_|sk-quartet-)[A-Za-z0-9_-]+', r'\1***', v)
    return re.sub(r'(://[^:/@\s]+:)[^@\s]+@', r'\1***@', v)


def get(path: str) -> tuple[int, str]:
    req = urllib.request.Request(
        f'https://api.render.com{path}',
        headers={'Authorization': f'Bearer {render_key()}'},
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


for path in (
    f'/v1/services/{SERVICE_ID}',
    f'/v1/services/{SERVICE_ID}/env-vars',
    f'/v1/services/{SERVICE_ID}/deploys?limit=1',
):
    status, body = get(path)
    print(f'\n===== {path} -> HTTP {status} =====')
    try:
        parsed = json.loads(body)
        print('type:', type(parsed).__name__)
        if isinstance(parsed, dict):
            print('keys:', sorted(parsed.keys()))
        elif isinstance(parsed, list):
            print('len:', len(parsed), '| first item type:', type(parsed[0]).__name__ if parsed else None)
            if parsed and isinstance(parsed[0], dict):
                print('first item keys:', sorted(parsed[0].keys()))
        print(redact(json.dumps(parsed, indent=1))[:1500])
    except Exception as e:  # noqa: BLE001
        print('non-JSON:', redact(body)[:500], '| parse error:', e)
