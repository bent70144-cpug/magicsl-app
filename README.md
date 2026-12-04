# Quartet AI (magicsl)

Next.js 16 app deployed on Render as the web service **magicsl**
(`srv-dc8qstjrjlhs73fa3n80`), backed by a Neon Postgres database and a
dedicated LiteLLM AI gateway service (**magicsl-ai**).

> **Production builds from the public mirror `bent70144-cpug/magicsl-app`.**
> This private repo is the source of truth, but Render cannot pull private
> repos (no GitHub App installed), so the sanitized public mirror
> (no `.env` / `.render-key` — runtime secrets live in the Render service
> env vars) is what Render actually builds. Deploy flow:
> 1. commit + push to `main` here (source of truth),
> 2. `python3 scripts/deploy-public-mirror.py` — rebuilds the mirror from
>    HEAD, pushes it, points the service at it and triggers + polls the
>    deploy (autoDeploy on the mirror also fires on push).

Deployment helper scripts live in `scripts/` and read their secrets from the
environment — no live secrets are committed to git:

- `RENDER_KEY` comes from the `RENDER_KEY` env var or the gitignored
  `/home/z/my-project/.render-key` file.
- `QUARTET_DB_URL`, `AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL` come from
  `os.environ` or `/home/z/my-project/.env` (see `.env.example`).

Useful scripts:

- `scripts/render-create-service.py` — create the magicsl web service
- `scripts/render-configure-service.py` — apply build/start commands and env
  vars to the existing service (`--deploy` also triggers a deploy)
- `scripts/render-check-env.py` — read-only inspection of the live service
  (values redacted)

## AI Gateway (LiteLLM)

All LLM traffic from the app goes through a LiteLLM proxy deployed as its own
Render service (**magicsl-ai**, base URL `https://magicsl-ai.onrender.com/v1`).
The app speaks the OpenAI-compatible API to the gateway; the gateway holds the
upstream provider key and resolves the app's model alias. The upstream key
therefore never touches the app's environment or the git repo.

```text
+-------------------+          +---------------------------+          +--------------------+
|   Next.js app     |  HTTP    |   LiteLLM proxy           |  HTTP    |  TokenHarbor       |
|   (magicsl)       | -------> |   (magicsl-ai)            | -------> |  (upstream)        |
|                   |          |                           |          |                    |
|  AI_BASE_URL      |  Bearer  |  LITELLM_MASTER_KEY       |  Bearer  |  provider models   |
|  AI_API_KEY       |  AI_API_ |  TOKENHARBOR_API_KEY      |  TOKEN-  |                    |
|  AI_MODEL         |  KEY     |  (from litellm-gateway/   |  HARBOR_ |                    |
|                   |          |   config.yaml aliases)    |  API_KEY |                    |
+-------------------+          +---------------------------+          +--------------------+
```

### Environment variables

| Variable             | Lives on          | Purpose                                                                       |
| -------------------- | ----------------- | ----------------------------------------------------------------------------- |
| `AI_BASE_URL`        | app (magicsl)     | Gateway base URL, e.g. `https://magicsl-ai.onrender.com/v1`                    |
| `AI_API_KEY`         | app (magicsl)     | Key the app uses to authenticate to the gateway (the LiteLLM master key, `sk-...`) |
| `AI_MODEL`           | app (magicsl)     | Model alias registered in `litellm-gateway/config.yaml` (e.g. `deepseek-v4.1-flash:free`) |
| `TOKENHARBOR_API_KEY`| gateway (magicsl-ai) | Upstream provider key — lives ONLY on the gateway service, never in the app    |
| `LITELLM_MASTER_KEY` | gateway (magicsl-ai) | The gateway's master key; same value as the app's `AI_API_KEY`                 |

`AI_API_KEY` and `LITELLM_MASTER_KEY` must be kept equal: the app presents
`AI_API_KEY`, and the gateway validates it against `LITELLM_MASTER_KEY`.

### Local development with the gateway

Run the gateway locally against the same config the Render service uses:

```bash
# from the repo root (Python 3.10+; litellm can be installed in a venv)
litellm --config litellm-gateway/config.yaml --port 4000
```

Then point the app's `.env` at the local gateway:

```dotenv
AI_BASE_URL=http://localhost:4000/v1
AI_API_KEY=<LITELLM_MASTER_KEY>
AI_MODEL=deepseek-v4.1-flash:free
```

The gateway needs `TOKENHARBOR_API_KEY` (and `LITELLM_MASTER_KEY`) in its own
environment — set those in the shell that runs `litellm`, or in
`litellm-gateway/.env`, not in the app's `.env`.

### Key rotation runbook

- **Upstream (TokenHarbor) key rotation** — update the `TOKENHARBOR_API_KEY`
  env var on the gateway service (**magicsl-ai**) in the Render dashboard and
  save. The gateway picks up the new key on its next request/restart; there is
  **no code change and no app redeploy** — the app keeps calling the gateway
  with the same `AI_BASE_URL`/`AI_API_KEY`.
- **Gateway master key rotation** (rare) — update `LITELLM_MASTER_KEY` on the
  gateway service and `AI_API_KEY` on the app service, then redeploy/restart
  both so running instances pick up the new value.

## Templates

52 curated document templates — 22 slides, 13 docs, 9 sheets, 8 PDFs —
defined in `src/lib/templates.ts` as plain static data (`TEMPLATES`).
Each template carries:

- a starter `prompt`, suggested `tone`, `audience` and `length`
- a `structure` blueprint (slide-by-slide / section-by-section / column spec)
  injected into both the outline and content prompts via
  `templatePromptFragment()` so generation follows the canonical order of
  that document class
- for decks: a starting `visuals` level and design-system `theme`
  (applied in `src/lib/ai/workflows.ts` after normalization)

The flow: the composer's template row / gallery dialog (or the landing
gallery) selects a template → pre-fills the form → `templateId` rides along
in `GenParams` through `/api/generate/outline` and `/api/generate/document`
→ the blueprint is injected into the LLM prompts. `GET /api/templates`
(type / category / q / id filters) serves the registry for programmatic
access. Tests: `bun test tests/templates.test.ts`.

## Vellum design system

The app implements the **Vellum** design system ("Studio Pop, Editorial
Calm") — see `docs/DESIGN.md` for the token map and hard rules, and
`docs/COLOR_REPORT.md` for the WCAG contrast evidence (26 pairs, 0 fails,
regenerated by `node scripts/contrast.mjs`).

- Product UI tokens: `src/app/globals.css` (light + `data-theme="dark"`)
- Branded primitives: `src/components/vellum/ui.tsx` (`VButton`, `Chip`,
  `Sparkle`, `CoralDot`, `SectionHead`, `Reveal`)
- Slide output: six solid-hex design systems in `src/lib/types.ts`
  (`SLIDE_THEMES`) with luminance-ordered chart palettes in
  `src/lib/palette.ts`
