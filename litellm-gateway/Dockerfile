# LiteLLM proxy - the Quartet AI app's self-hosted AI gateway.
# Render builds this as a Docker web service; the Next.js app (magicsl)
# calls it instead of calling TokenHarbor directly.
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1

WORKDIR /app

# Install the LiteLLM proxy (pinned floor version).
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Gateway config - secrets (TOKENHARBOR_API_KEY, LITELLM_MASTER_KEY) are
# read from the service's env vars at runtime, never baked into the image.
COPY config.yaml /app/config.yaml

# LiteLLM's default port (Render injects the real port as $PORT).
EXPOSE 4000

# Shell form so Render's $PORT is expanded by sh at container start; falls
# back to 4000 for local runs. The base image defines no ENTRYPOINT, so this
# CMD is the entire process.
CMD ["sh", "-c", "litellm --config /app/config.yaml --host 0.0.0.0 --port ${PORT:-4000}"]
