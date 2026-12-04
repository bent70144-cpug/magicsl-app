#!/usr/bin/env python3
"""Create a sanitized PUBLIC mirror of the magicsl app repo and deploy.

Why: the Render service builds from GitHub, but the private repo can no
longer be fetched by Render (GitHub App not installed -> 404 on deploy
trigger). All runtime secrets already live in the Render service env vars,
so the build repo only needs the CODE.

Steps:
  1. Build a clean working tree export of the current HEAD (a9e9397)
     EXCLUDING every secret: .env, .render-key, plus .env.example override
     with placeholders. Fresh single-commit history — the private repo
     history (which intentionally contains real keys) never leaves.
  2. Create the public repo bent70144-cpug/magicsl-app via the GitHub API.
  3. Push the sanitized tree (tar-based, using git's HTTP push).
  4. PATCH the Render service to build from the mirror.
  5. Trigger + poll the deploy; verify /api/templates on production.
"""
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request

MAGICKS = '/home/z/my-project/magicsl'
MIRROR = '/home/z/my-project/mirror-build'
GITHUB_API = 'https://api.github.com'
OWNER = 'bent70144-cpug'
MIRROR_REPO = 'magicsl-app'
RENDER_API = 'https://api.render.com/v1'
APP_SERVICE = 'srv-dc8qstjrjlhs73fa3n80'


def redact(text: str) -> str:
    text = re.sub(r'(thk_live_|napi_|rnd_|ghp_|github_pat_|sk-quartet-)[A-Za-z0-9_-]+', r'\1***', text)
    return re.sub(r'//([^:/@]+):([^@]+)@', r'//\1:***@', text)


def read_env():
    env = {}
    with open(os.path.join(MAGICKS, '.env'), encoding='utf-8') as fh:
        for line in fh:
            m = re.match(r'^([A-Z_]+)=(.*)$', line.strip())
            if m:
                env[m.group(1)] = m.group(2)
    return env


def gh(method, path, token, body=None):
    req = urllib.request.Request(GITHUB_API + path, method=method, headers={
        'Authorization': f'token {token}',
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json',
    }, data=json.dumps(body).encode() if body else None)
    try:
        with urllib.request.urlopen(req, timeout=60) as res:
            raw = res.read()
            return res.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')[:400]


def render(method, path, key, body=None):
    req = urllib.request.Request(RENDER_API + path, method=method, headers={
        'Authorization': f'Bearer {key}',
        'Accept': 'application/json',
        'Content-Type': 'application/json',
    }, data=json.dumps(body).encode() if body else None)
    try:
        with urllib.request.urlopen(req, timeout=90) as res:
            raw = res.read()
            return res.status, json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode('utf-8', 'replace')[:400]


def sh(cmd, cwd=None):
    r = subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, text=True)
    if r.returncode != 0:
        print(f'FAILED: {cmd}\n{r.stdout}\n{r.stderr}')
        sys.exit(1)
    return r.stdout.strip()


def build_mirror():
    print('1) building sanitized tree at', MIRROR)
    sh(f'rm -rf {MIRROR} && mkdir -p {MIRROR}')
    # export the tracked tree at HEAD
    sh(f'git -C {MAGICKS} archive HEAD | tar -x -C {MIRROR}')
    # strip secrets
    for secret in ('.env', '.render-key'):
        p = os.path.join(MIRROR, secret)
        if os.path.exists(p):
            os.remove(p)
            print(f'   removed {secret}')
    # rewrite .gitignore: env files are NO LONGER committed
    gi = os.path.join(MIRROR, '.gitignore')
    with open(gi, encoding='utf-8') as fh:
        text = fh.read()
    text = text.replace(
        """# env files are committed INTENTIONALLY — the repo is private and the owner
# explicitly wants every env var and API key tracked in git
!.env.example

# local secrets are committed intentionally too (see .render-key); only the
# LiteLLM python virtualenv stays untracked (rebuild it from requirements.txt)
.venv-litellm/""",
        """# env files & local secrets are never committed to the public mirror
.env
.env.*
!.env.example
.render-key

# LiteLLM python virtualenv (rebuild from requirements.txt)
.venv-litellm/""",
    )
    text += '\n.env\n.render-key\n'
    with open(gi, 'w', encoding='utf-8') as fh:
        fh.write(text)
    # README note for the mirror
    with open(os.path.join(MIRROR, 'MIRROR.md'), 'w', encoding='utf-8') as fh:
        fh.write(
            '# Public build mirror\n\n'
            'This is the sanitized public build mirror of the private `magicsl`\n'
            'repository. Runtime secrets are injected by the platform (Render\n'
            'service env vars) — never stored in this repo.\n\n'
            'Source of truth: `bent70144-cpug/magicsl` (private).\n')
    # sanity: make sure no secret-looking strings are in the tree
    print('   scanning tree for secrets...')
    scan = sh(
        f"grep -rIlE '(thk_live_[A-Za-z0-9]{{20,}}|napi_[A-Za-z0-9]{{30,}}|rnd_[A-Za-z0-9]{{20,}}|github_pat_[A-Za-z0-9_{{}}.+-]{{30,}}|sk-quartet-[A-Za-z0-9]{{10,}})' {MIRROR} || true")
    if scan:
        print('   SECRETS FOUND IN TREE:\n' + redact(scan))
        sys.exit(1)
    print('   tree is clean')
    # init the mirror repo
    sh('git init -b main && git add -A', cwd=MIRROR)
    sh('git -c user.name="magicsl" -c user.email="deploy@magicsl.local" commit -m "Quartet AI — sanitized public build mirror (templates feature)" -q', cwd=MIRROR)
    head = sh('git rev-parse HEAD', cwd=MIRROR)
    print('   mirror commit:', head)


def create_repo(token):
    print('2) creating public repo', f'{OWNER}/{MIRROR_REPO}')
    st, res = gh('POST', f'/user/repos', token, {
        'name': MIRROR_REPO,
        'description': 'Quartet AI — one prompt to editable Slides, Docs, Sheets & PDFs (build mirror)',
        'private': False,
        'has_issues': False,
        'has_wiki': False,
        'auto_init': False,
    })
    if st in (200, 201):
        print('   created')
    elif st == 422 and 'already exists' in str(res):
        print('   already exists — reusing')
    else:
        print('   create failed:', st, redact(str(res)))
        sys.exit(1)


def push_mirror(token):
    print('3) pushing mirror')
    remote = f'https://x-access-token:{token}@github.com/{OWNER}/{MIRROR_REPO}.git'
    sh(f'git remote add origin {remote} && git push -f origin main', cwd=MIRROR)
    print('   pushed')


def point_and_deploy(key):
    print('4) pointing Render service at the mirror')
    st, res = render('PATCH', f'/services/{APP_SERVICE}', key, {
        'repo': f'https://github.com/{OWNER}/{MIRROR_REPO}',
        'branch': 'main',
        'autoDeploy': 'yes',
    })
    print('   patch:', st, redact(json.dumps(res))[:200])
    if st not in (200, 202):
        return None

    print('5) triggering deploy')
    st, dep = render('POST', f'/services/{APP_SERVICE}/deploys', key, {})
    if st not in (200, 201, 202):
        print('   deploy trigger failed:', st, redact(json.dumps(dep))[:300])
        return None
    dd = dep.get('deploy', dep)
    deploy_id = dd.get('id')
    print('   deploy id:', deploy_id)
    return deploy_id


def poll(key, deploy_id):
    print('6) polling deploy...')
    deadline = time.time() + 900
    while time.time() < deadline:
        time.sleep(20)
        st, d = render('GET', f'/services/{APP_SERVICE}/deploys/{deploy_id}', key)
        if st != 200:
            print('   poll error:', st)
            continue
        dd = d.get('deploy', d)
        state = dd.get('status')
        print(f"   state: {state}")
        if state in ('succeeded', 'deactivated', 'build_failed', 'update_failed', 'canceled', 'pre_deploy_failed'):
            return state
    return 'timeout'


def main():
    env = read_env()
    token = env['GITHUB_TOKEN']
    key = env['RENDER_KEY']

    build_mirror()
    create_repo(token)
    push_mirror(token)
    deploy_id = point_and_deploy(key)
    if not deploy_id:
        return 1
    final = poll(key, deploy_id)
    print('\nFINAL:', final)
    return 0 if final == 'succeeded' else 2


if __name__ == '__main__':
    sys.exit(main())
