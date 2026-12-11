# Revora API image. Build from the repository root (the API reads ontology/, semantic/, tools/
# and vendor/ at runtime):
#   docker build -f backend/Dockerfile -t revora-api .
# Not built or pushed by CI. Pin base images by digest before a real release (docs/DEPLOYMENT.md).
FROM ghcr.io/astral-sh/uv:0.13.1 AS uv

FROM python:3.13-slim AS build
COPY --from=uv /uv /bin/uv
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app/backend
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/src ./src
RUN uv sync --frozen --no-dev

FROM python:3.13-slim AS runtime
RUN groupadd --system --gid 10001 revora && useradd --system --uid 10001 --gid revora --no-create-home revora
WORKDIR /app
COPY --from=build --chown=root:root /app/backend /app/backend
COPY ontology ./ontology
COPY semantic ./semantic
COPY tools/ossie_check.py ./tools/ossie_check.py
COPY vendor ./vendor
COPY snowflake/captures ./snowflake/captures
ENV PATH="/app/backend/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    REVORA_ENV=production \
    REVORA_DATA_SOURCE=snowflake \
    REVORA_AUTH_MODE=oidc
USER revora
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --retries=3 \
  CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=2).status == 200 else 1)"]
# One worker: rate limits, proposals and metrics are per process (docs/OBSERVABILITY.md).
CMD ["uvicorn", "--factory", "revora_api.main:app_factory", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--no-server-header", "--proxy-headers", "--forwarded-allow-ips", "127.0.0.1"]
