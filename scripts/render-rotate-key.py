#!/usr/bin/env python3
"""Rotate the upstream TokenHarbor key on the LiteLLM gateway service.

Since the app talks to the self-hosted LiteLLM gateway (magicsl-ai) and the
gateway holds the upstream TokenHarbor key, rotating that key is a
gateway-only operation: update TOKENHARBOR_API_KEY on the gateway service.
The Next.js app (magicsl) is untouched — no code change, no app redeploy.

Usage:
    python3 scripts/render-rotate-key.py             # key from .env TOKENHARBOR_API_KEY
    python3 scripts/render-rotate-key.py thk_live_NEWKEY

The gateway service is found by name (magicsl-ai, magicsl-gateway,
magicsl-litellm). Existing gateway env vars are preserved (merge semantics);
Render restarts the gateway with the new value automatically.
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = '/home/z/my-project'
GATEWAY_NAMES = ('magicsl-ai', 'magicsl-gateway', 'magicsl-litellm')


def render_key() -> str:
    if os.environ.get('RENDER_KEY'):
        return os.environ['RENDER_KEY']
    try:
        return open(f'{ROOT}/.render-key').read().strip()
    except FileNotFoundError:
        sys.exit('RENDER_KEY not found: set the RENDER_KEY env var or create '
                 f'{ROOT}/.render-key (gitignored)')


def env_or_dotenv(key: str) -> str | None:
    if os.environ.get(key):
        return os.environ[key]
    try:
        for line in open(f'{ROOT}/.env'):
            line = line.strip()
            if line and not line.startswith('#') and line.startswith(f'{key}='):
                return line.split('=', 1)[1]
    except FileNotFoundError:
        pass
    return None


def render(method: str, path: str, payload: dict | list | None = None) -> tuple[int, str]:
    req = urllib.request.Request(
        f'https://api.render.com{path}',
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={'Authorization': f'Bearer {render_key()}', 'Content-Type': 'application/json'},
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            return res.status, res.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def find_gateway() -> tuple[str, str] | None:
    code, body = render('GET', '/v1/services?limit=100')
    if code != 200:
        print('list services failed:', code, body[:300])
        return None
    for entry in json.loads(body):
        svc = entry.get('service', entry)
        if svc.get('name') in GATEWAY_NAMES and svc.get('type') == 'web_service':
            return svc.get('id', ''), svc.get('name', '')
    return None


def main() -> None:
    new_key = sys.argv[1] if len(sys.argv) > 1 else env_or_dotenv('TOKENHARBOR_API_KEY')
    if not new_key:
        sys.exit('no new key: pass it as argv[1] or set TOKENHARBOR_API_KEY in .env')

    found = find_gateway()
    if not found:
        sys.exit('gateway service not found (expected one of: ' + ', '.join(GATEWAY_NAMES)
                 + ') — run scripts/render-deploy-litellm.py first')
    service_id, name = found

    # merge semantics: preserve existing gateway env vars (e.g. the master key)
    code, body = render('GET', f'/v1/services/{service_id}/env-vars')
    if code != 200:
        sys.exit(f'GET env-vars failed: {code} {body[:300]}')
    existing: dict[str, str] = {}
    for entry in json.loads(body):
        ev = entry.get('envVar') or {}
        if ev.get('key'):
            existing[ev['key']] = ev.get('value', '')
    existing['TOKENHARBOR_API_KEY'] = new_key

    code, body = render('PUT', f'/v1/services/{service_id}/env-vars',
                        [{'key': k, 'value': v} for k, v in sorted(existing.items())])
    print(f'update {name} env vars: {code}')
    if code >= 400:
        print(body[:500])
        sys.exit(1)
    print(f'TokenHarbor key rotated on gateway {name} ({service_id}); Render restarts it '
          'automatically. The magicsl app needs no redeploy.')


if __name__ == '__main__':
    main()
