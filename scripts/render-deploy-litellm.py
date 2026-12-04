#!/usr/bin/env python3
"""Deploy the LiteLLM AI gateway as a second Render web service (idempotent).

The gateway is the Docker service built from litellm-gateway/ (Dockerfile +
config.yaml): Next.js app (magicsl) -> LiteLLM proxy (this gateway) ->
TokenHarbor upstream. Push litellm-gateway/ to the repo first, then run:

    python3 scripts/render-deploy-litellm.py

What it does (safe to re-run):
  1. Resolves every secret at runtime - nothing is hardcoded in this file:
       RENDER_KEY           $RENDER_KEY -> .render-key file (stripped) ->
                            legacy fallback regex RENDER_KEY = '...' over
                            scripts/render-create-service.py
       RENDER_OWNER_ID      $RENDER_OWNER_ID -> OWNER_ID = '...' regex over
                            scripts/render-create-service.py
       TOKENHARBOR_API_KEY  $TOKENHARBOR_API_KEY -> KEY=VALUE line in .env
       LITELLM_MASTER_KEY   $LITELLM_MASTER_KEY  -> KEY=VALUE line in .env
  2. Idempotency: GET /v1/services?limit=100 (each entry may be wrapped as
     {'service': {...}} or bare); if a service is already named magicsl-ai /
     magicsl-gateway / magicsl-litellm, reuse it and skip creation.
  3. Creation: POST /v1/services. Tries the candidate names in order
     (magicsl-ai, magicsl-gateway, magicsl-litellm) and, per name, THREE
     payload shapes in order - stops at the first HTTP 2xx and remembers
     which shape worked.
  4. SAFETY CHECK after create: GET /v1/services/{id}; if a plan is reported
     and it is not 'free', the service is DELETEd immediately and the script
     aborts - a paid service is never left running.
  5. PUT /v1/services/{id}/env-vars with the full two-var list (replace-all
     semantics: the gateway needs only TOKENHARBOR_API_KEY and
     LITELLM_MASTER_KEY).
  6. Prints service id, name, expected URL and the winning create shape;
     saves the service JSON (secrets redacted) to
     tool-results/litellm-service.json.

Stdlib only. Every printed/saved byte goes through redact().
"""
import json
import os
import re
import sys
import urllib.error
import urllib.request

PROJECT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_FILE = os.path.join(PROJECT_DIR, '.env')
RENDER_KEY_FILE = os.path.join(PROJECT_DIR, '.render-key')
LEGACY_SCRIPT = os.path.join(PROJECT_DIR, 'scripts', 'render-create-service.py')
RESULTS_DIR = os.path.join(PROJECT_DIR, 'tool-results')
SERVICE_JSON_PATH = os.path.join(RESULTS_DIR, 'litellm-service.json')

RENDER_API = 'https://api.render.com/v1'
REPO = 'https://github.com/bent70144-cpug/magicsl'
BRANCH = 'main'
REGION = 'virginia'
PLAN = 'free'
DOCKERFILE_PATH = './litellm-gateway/Dockerfile'
DOCKER_CONTEXT = './litellm-gateway'
HEALTH_CHECK_PATH = '/health/liveliness'

SERVICE_NAME_CANDIDATES = ['magicsl-ai', 'magicsl-gateway', 'magicsl-litellm']
GATEWAY_ENV_VARS = ('TOKENHARBOR_API_KEY', 'LITELLM_MASTER_KEY')

RENDER_KEY = ''  # resolved in main() through the lookup chain


# ---------------------------------------------------------------------------
# Redaction - same regex style as scripts/render-create-service.py
# ---------------------------------------------------------------------------
def redact(text: str) -> str:
    text = re.sub(r'(thk_live_|napi_|rnd_|ghp_|sk-quartet-)[A-Za-z0-9_-]+', r'\1***', text)
    return re.sub(r'//([^:/@]+):([^@]+)@', r'//\1:***@', text)


# ---------------------------------------------------------------------------
# Credential lookup chain
# ---------------------------------------------------------------------------
def read_text(path: str) -> str:
    with open(path, encoding='utf-8', errors='replace') as fh:
        return fh.read()


def resolve_render_key() -> str:
    """$RENDER_KEY -> .render-key file (stripped) -> legacy script regex."""
    key = os.environ.get('RENDER_KEY', '').strip()
    if key:
        print('[auth] RENDER_KEY: os.environ')
        return key
    if os.path.exists(RENDER_KEY_FILE):
        key = read_text(RENDER_KEY_FILE).strip()
        if key:
            print(f'[auth] RENDER_KEY: {RENDER_KEY_FILE}')
            return key
    if os.path.exists(LEGACY_SCRIPT):
        match = re.search(r"RENDER_KEY = '([^']+)'", read_text(LEGACY_SCRIPT))
        if match:
            print(f'[auth] RENDER_KEY: legacy regex over {LEGACY_SCRIPT}')
            return match.group(1)
    sys.exit(
        '[FATAL] RENDER_KEY not found. Export RENDER_KEY, create '
        f'{RENDER_KEY_FILE} (one line, gitignored), or add a '
        "RENDER_KEY = '...' line to scripts/render-create-service.py."
    )


def resolve_owner_id() -> str:
    """$RENDER_OWNER_ID -> OWNER_ID = '...' regex in the legacy script."""
    owner = os.environ.get('RENDER_OWNER_ID', '').strip()
    if owner:
        print('[auth] RENDER_OWNER_ID: os.environ')
        return owner
    if os.path.exists(LEGACY_SCRIPT):
        match = re.search(r"OWNER_ID = '([^']+)'", read_text(LEGACY_SCRIPT))
        if match:
            print(f'[auth] RENDER_OWNER_ID: legacy regex over {LEGACY_SCRIPT}')
            return match.group(1)
    sys.exit(
        '[FATAL] RENDER_OWNER_ID not found. Export RENDER_OWNER_ID or keep '
        "an OWNER_ID = '...' line in scripts/render-create-service.py."
    )


def env_or_dotenv(key: str) -> str:
    """KEY from os.environ first, then KEY=VALUE lines in .env.

    Comment lines (#) and blank lines are skipped; matching single/double
    quotes around the value are stripped. Exits loudly when missing.
    """
    val = os.environ.get(key, '').strip()
    if val:
        print(f'[auth] {key}: os.environ')
        return val
    if os.path.exists(ENV_FILE):
        for line in read_text(ENV_FILE).splitlines():
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            k, v = line.split('=', 1)
            if k.strip() == key:
                v = v.strip()
                if len(v) >= 2 and v[0] == v[-1] and v[0] in ('"', "'"):
                    v = v[1:-1]
                if v:
                    print(f'[auth] {key}: {ENV_FILE}')
                    return v
    sys.exit(f'[FATAL] {key} not found - set it in the environment or add a KEY=VALUE line to {ENV_FILE}')


# ---------------------------------------------------------------------------
# Render API plumbing
# ---------------------------------------------------------------------------
def render(method: str, path: str, payload=None):
    """Call the Render API. Returns (status, parsed_json_or_None, raw_body)."""
    req = urllib.request.Request(
        f'{RENDER_API}{path}',
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={
            'Authorization': f'Bearer {RENDER_KEY}',
            'Content-Type': 'application/json',
            'Accept': 'application/json',
        },
        method=method,
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as res:
            status = res.status
            raw = res.read().decode('utf-8', errors='replace')
    except urllib.error.HTTPError as exc:
        status = exc.code
        raw = exc.read().decode('utf-8', errors='replace')
    parsed = None
    if raw.strip():
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            parsed = None
    return status, parsed, raw


def unwrap_service(entry):
    """Service payloads may be bare dicts or wrapped as {'service': {...}}."""
    if isinstance(entry, dict):
        inner = entry.get('service', entry)
        if isinstance(inner, dict):
            return inner
    return entry


def find_existing_service():
    """Return the first service matching a candidate name, else None."""
    status, parsed, raw = render('GET', '/services?limit=100')
    if status != 200 or not isinstance(parsed, list):
        sys.exit(f'[FATAL] GET /services failed (HTTP {status}): {redact(raw)[:1000]}')
    by_name = {}
    for entry in parsed:
        svc = unwrap_service(entry)
        if isinstance(svc, dict) and svc.get('name') and svc.get('id'):
            by_name[svc['name']] = svc
    for name in SERVICE_NAME_CANDIDATES:
        if name in by_name:
            return by_name[name]
    return None


# ---------------------------------------------------------------------------
# Creation - three payload shapes, stop at the first HTTP 2xx
# ---------------------------------------------------------------------------
def create_payloads(name: str, owner_id: str, env_values: dict):
    """The three create payloads, in the order they must be tried."""
    env_vars = [{'key': key, 'value': env_values[key]} for key in GATEWAY_ENV_VARS]
    return [
        (
            'shape 1 (legacy serviceDetails - mirrors the node create that worked)',
            {
                'autoDeploy': 'yes',
                'type': 'web_service',
                'name': name,
                'ownerId': owner_id,
                'repo': REPO,
                'branch': BRANCH,
                'serviceDetails': {
                    'runtime': 'docker',
                    'region': REGION,
                    # Docker services keep their docker fields inside
                    # envSpecificDetails. (Verified the hard way: at the
                    # serviceDetails level Render silently ignores them and
                    # defaults to ./Dockerfile at the repo root, which does
                    # not exist - the first deploy then fails to build.)
                    'envSpecificDetails': {
                        'dockerfilePath': DOCKERFILE_PATH,
                        'dockerContext': DOCKER_CONTEXT,
                        'dockerCommand': '',
                    },
                    'healthCheckPath': HEALTH_CHECK_PATH,
                    'plan': PLAN,
                },
                'envVars': env_vars,
            },
        ),
        (
            'shape 2 (modern top-level fields)',
            {
                'autoDeploy': 'yes',
                'type': 'web_service',
                'name': name,
                'ownerId': owner_id,
                'repo': REPO,
                'branch': BRANCH,
                'environment': 'docker',
                'dockerfilePath': DOCKERFILE_PATH,
                'dockerContext': DOCKER_CONTEXT,
                'healthCheckPath': HEALTH_CHECK_PATH,
                'envVars': env_vars,
            },
        ),
        (
            'shape 3 (top-level docker fields + envSpecificDetails)',
            {
                'autoDeploy': 'yes',
                'type': 'web_service',
                'name': name,
                'ownerId': owner_id,
                'repo': REPO,
                'branch': BRANCH,
                'dockerfilePath': DOCKERFILE_PATH,
                'dockerContext': DOCKER_CONTEXT,
                'healthCheckPath': HEALTH_CHECK_PATH,
                'envSpecificDetails': {
                    'plan': PLAN,
                    'region': REGION,
                },
                'envVars': env_vars,
            },
        ),
    ]


def create_service(owner_id: str, env_values: dict):
    """POST /v1/services, trying candidate names and payload shapes in order.

    Stops at the first HTTP 2xx. Returns (service_dict, shape_label).
    Exits non-zero with a full summary when every attempt fails.
    """
    failures = []
    for name in SERVICE_NAME_CANDIDATES:
        for shape_label, payload in create_payloads(name, owner_id, env_values):
            status, parsed, raw = render('POST', '/services', payload)
            if 200 <= status < 300:
                service = unwrap_service(parsed)
                if isinstance(service, dict) and service.get('id'):
                    service.setdefault('name', name)
                    print(f'[create] "{name}" created (HTTP {status}) via {shape_label}')
                    return service, shape_label
                failures.append(f'{name} / {shape_label}: HTTP {status} but unusable response body')
                print(redact(f'[create] {name} / {shape_label}: HTTP {status}, unusable body: {raw[:600]}'))
                continue
            failures.append(f'{name} / {shape_label}: HTTP {status}')
            print(redact(f'[create] {name} / {shape_label} -> HTTP {status}: {raw[:800]}'))
    print('\n[create] ALL create attempts failed. Summary:', file=sys.stderr)
    for failure in failures:
        print(redact(f'  - {failure}'), file=sys.stderr)
    sys.exit('[FATAL] gateway service creation failed - see the redacted errors above')


# ---------------------------------------------------------------------------
# Post-create safety check: never leave a paid service running
# ---------------------------------------------------------------------------
def service_plan(service) -> str:
    """Extract the plan from serviceDetails.plan or a top-level 'plan'."""
    if not isinstance(service, dict):
        return ''
    details = service.get('serviceDetails')
    if isinstance(details, dict) and details.get('plan'):
        return str(details['plan']).strip().lower()
    if service.get('plan'):
        return str(service['plan']).strip().lower()
    return ''


def _delete_or_die(service_id: str, reason: str):
    """Best-effort DELETE of a misconfigured service, then hard abort."""
    print(f'[safety] deleting service {service_id}: {reason}', file=sys.stderr)
    del_status, _, del_raw = render('DELETE', f'/services/{service_id}')
    if 200 <= del_status < 300:
        print(f'[safety] service {service_id} deleted (HTTP {del_status})', file=sys.stderr)
    else:
        print(redact(f'[safety] DELETE FAILED (HTTP {del_status}): {del_raw}'), file=sys.stderr)
        print('[safety] delete the service in the Render dashboard NOW to avoid charges', file=sys.stderr)
    sys.exit(f'[FATAL] created service had {reason} - aborted after delete attempt')


def ensure_free_plan(service_id: str):
    """GET the fresh service and verify (a) the docker build config actually
    landed, (b) the free plan. Delete + abort on either mismatch.

    Render silently defaults dockerfilePath/dockerContext to './Dockerfile' /
    '.' when the create payload shape is wrong - the deploy then fails on a
    missing root Dockerfile. That must never pass unnoticed again.
    """
    status, parsed, raw = render('GET', f'/services/{service_id}')
    if status != 200 or not isinstance(parsed, dict):
        sys.exit(f'[FATAL] safety check GET /services/{service_id} failed (HTTP {status}): {redact(raw)[:800]}')
    service = unwrap_service(parsed)

    esd = (service.get('serviceDetails') or {}).get('envSpecificDetails') or {}
    effective_dockerfile = str(esd.get('dockerfilePath') or '')
    effective_context = str(esd.get('dockerContext') or '')
    if effective_dockerfile != DOCKERFILE_PATH or effective_context != DOCKER_CONTEXT:
        print(f'[safety] docker config did NOT land: dockerfilePath={effective_dockerfile!r}, '
              f'dockerContext={effective_context!r} '
              f'(expected {DOCKERFILE_PATH!r}/{DOCKER_CONTEXT!r})', file=sys.stderr)
        _delete_or_die(service_id, 'a misconfigured docker build (Render applied defaults)')
    print(f'[safety] docker config ok: {effective_dockerfile} | context {effective_context}')

    plan = service_plan(service)
    if not plan:
        print('[safety] plan not reported by the API - assuming free, as requested')
        return service
    print(f'[safety] plan = {plan}')
    if plan != PLAN:
        _delete_or_die(service_id, f'plan "{plan}" != "free"')
    return service


def push_env_vars(service_id: str, env_values: dict):
    """PUT the full env-var list (replace-all semantics)."""
    body = [{'key': key, 'value': env_values[key]} for key in GATEWAY_ENV_VARS]
    status, parsed, raw = render('PUT', f'/services/{service_id}/env-vars', body)
    if not 200 <= status < 300:
        sys.exit(f'[FATAL] PUT env-vars failed (HTTP {status}): {redact(raw)[:800]}')
    print(f'[env-vars] set {", ".join(GATEWAY_ENV_VARS)} (replace-all, HTTP {status})')


def save_service_json(service) -> None:
    os.makedirs(RESULTS_DIR, exist_ok=True)
    with open(SERVICE_JSON_PATH, 'w', encoding='utf-8') as fh:
        fh.write(redact(json.dumps(service, indent=2)) + '\n')
    print(f'[save] service JSON (secrets redacted) -> {SERVICE_JSON_PATH}')


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main() -> int:
    global RENDER_KEY
    print('=' * 72)
    print('LiteLLM gateway deploy (Render) - idempotent')
    print('=' * 72)
    RENDER_KEY = resolve_render_key()
    owner_id = resolve_owner_id()
    env_values = {key: env_or_dotenv(key) for key in GATEWAY_ENV_VARS}

    print(f'\n[idempotency] looking for an existing service among {SERVICE_NAME_CANDIDATES} ...')
    existing = find_existing_service()
    if existing:
        service_id = existing['id']
        service_name = existing['name']
        shape_label = 'n/a - reused existing service (creation skipped)'
        print(f'[reuse] found "{service_name}" ({service_id}) - skipping create')
        status, parsed, _ = render('GET', f'/services/{service_id}')
        service = unwrap_service(parsed) if status == 200 and parsed else existing
        plan = service_plan(service)
        if plan:
            note = '' if plan == PLAN else '  (WARNING: not the free plan - leaving the existing service untouched)'
            print(f'[reuse] existing service plan = {plan}{note}')
    else:
        print('[create] no existing gateway service found - creating one')
        service, shape_label = create_service(owner_id, env_values)
        service_id = service['id']
        service_name = service['name']
        service = ensure_free_plan(service_id)  # deletes + aborts if the plan is not free

    push_env_vars(service_id, env_values)

    expected_url = f'https://{service_name}.onrender.com'
    print('\n' + '=' * 72)
    print('LiteLLM gateway deployed (first build may still be running)')
    print('=' * 72)
    print(f'  service id   : {service_id}')
    print(f'  service name : {service_name}')
    print(f'  expected URL : {expected_url}')
    print(f'  create shape : {shape_label}')
    print(f'  health check : {HEALTH_CHECK_PATH}')
    print(f'  env vars set : {", ".join(GATEWAY_ENV_VARS)}')
    print('\nPoint the Next.js app (magicsl) at this gateway, then redeploy the app:')
    print(f'  AI_BASE_URL = {expected_url}/v1')
    print('  AI_API_KEY  = <same value as LITELLM_MASTER_KEY>')
    print('  AI_MODEL    = deepseek-v4.1-flash:free   (alias: quartet-fast)')
    print('\nPoll the first deploy with:')
    print(f'  curl -s -H "Authorization: Bearer $RENDER_KEY" "{RENDER_API}/services/{service_id}/deploys?limit=1"')

    save_service_json(service if isinstance(service, dict) else existing)
    return 0


if __name__ == '__main__':
    sys.exit(main())
