# LiteLLM Gateway - the Quartet AI app's AI gateway

Self-hosted [LiteLLM](https://docs.litellm.ai/docs/proxy/server) proxy that sits between
the Quartet AI app (`magicsl`, Next.js on Render) and the TokenHarbor LLM
upstream. The app keeps speaking the OpenAI-compatible API it already uses -
only `AI_BASE_URL` changes: it now points at this gateway instead of
TokenHarbor directly.

Why a gateway: one place to rotate the upstream key, alias model names, apply
retries/timeouts, and later swap or add providers - without app code changes
or app redeploys.

## Architecture

```
+-------------------------------+
| Next.js app (magicsl)         |
| Render web service, Node      |
| AI_BASE_URL: gateway /v1      |
| AI_API_KEY : master key       |
+---------------+---------------+
                |
                | OpenAI-compatible HTTP,
                | Bearer <LITELLM_MASTER_KEY>
                v
+-------------------------------+
| LiteLLM proxy - this gateway  |
| Render web service, Docker    |
| models:                       |
|   deepseek-v4.1-flash:free    |
|   quartet-fast (alias)        |
+---------------+---------------+
                |
                | OpenAI-compatible HTTP,
                | Bearer <TOKENHARBOR_API_KEY>
                v
+-------------------------------+
| TokenHarbor upstream          |
| https://tokenharbor.ai/v1     |
+-------------------------------+
```

Files in this directory:

- `config.yaml` - proxy config; references secrets via `os.environ/...` only
  (no secret values are ever committed).
- `Dockerfile` - image for Render's Docker runtime.
- `requirements.txt` - the `litellm[proxy]` dependency.

## Environment variables

| Variable              | Set on                                      | Purpose                                                                                                     |
| --------------------- | ------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `TOKENHARBOR_API_KEY` | gateway service only                        | Upstream TokenHarbor API key. LiteLLM uses it to authenticate against `https://tokenharbor.ai/v1`.           |
| `LITELLM_MASTER_KEY`  | gateway service **and** app (`AI_API_KEY`)  | Master key. The Next.js app must send it as its API key to authenticate against the gateway.                |

Both values live only in the Render dashboard / local environment - never in
this repo.

## Run locally

```bash
# 1) Export the two secrets first (values from .env / your secret store).
export TOKENHARBOR_API_KEY='<upstream tokenharbor key>'
export LITELLM_MASTER_KEY='<master key the app will authenticate with>'

# 2) Install the proxy.
pip install 'litellm[proxy]'

# 3) Start the gateway (config path is relative to the repo root).
litellm --config litellm-gateway/config.yaml --port 4000
```

NOTE (repo-specific gotcha): LiteLLM hard-exits at startup when it sees a
`DATABASE_URL` with a non-PostgreSQL scheme (this repo's Prisma SQLite uses
`file:...`). The sandbox exports `DATABASE_URL=file:...`, so run the gateway
with it unset:

```bash
env -u DATABASE_URL litellm --config litellm-gateway/config.yaml --port 4000
```

The Render gateway service is unaffected (it has no `DATABASE_URL`).

Smoke test:

```bash
curl -s http://localhost:4000/health/liveliness

curl -s http://localhost:4000/v1/chat/completions \
  -H "Authorization: Bearer $LITELLM_MASTER_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "quartet-fast", "messages": [{"role": "user", "content": "ping"}]}'
```

## Deploy on Render

- Second **web service** in the same workspace, built from the same repo
  (`github.com/bent70144-cpug/magicsl`, branch `main`).
- **Docker runtime**: docker context `./litellm-gateway`, Dockerfile
  `./litellm-gateway/Dockerfile` (the build context contains only this
  directory - no Node dependencies needed, fast builds).
- Health check path: `/health/liveliness`.
- Plan: **free**.
- Service name (first candidate that works): `magicsl-ai` -> `magicsl-gateway`
  -> `magicsl-litellm`; the app will call `https://<name>.onrender.com/v1`.
- Env vars on the gateway service: `TOKENHARBOR_API_KEY`,
  `LITELLM_MASTER_KEY`.
- The container binds to Render's injected `$PORT` (the Dockerfile CMD falls
  back to 4000 locally).
- Provisioning is scripted and idempotent:

  ```bash
  python3 scripts/render-deploy-litellm.py
  ```

  It reuses an existing service (or creates one, trying three payload shapes
  in order), verifies the service stayed on the free plan (deleting it
  immediately if not), then sets the two env vars via the replace-all
  endpoint.

Once the gateway is live, point the app at it and redeploy the app:

```
AI_BASE_URL = https://<gateway-name>.onrender.com/v1
AI_API_KEY  = <same value as LITELLM_MASTER_KEY>
AI_MODEL    = deepseek-v4.1-flash:free    # or the alias: quartet-fast
```

## Key-rotation runbook (upstream TokenHarbor key)

1. Generate the new key at TokenHarbor.
2. Render dashboard -> the gateway service -> **Environment** -> update the
   `TOKENHARBOR_API_KEY` value -> **Save** (Render redeploys the gateway
   only).
3. Done. **Zero code changes, zero app redeploys** - the app keeps using the
   unchanged `LITELLM_MASTER_KEY` and never sees the upstream key.

(Rotating `LITELLM_MASTER_KEY`, by contrast, touches both the gateway and the
app's `AI_API_KEY` and redeploys both - so only do that if the master key
itself is compromised.)
