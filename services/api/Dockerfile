# SlotSync API image (Task 035b). Build from services/api:
#   docker build -t slotsync-api .
# Runtime configuration comes only from the environment (see README); no .env
# file or secret is copied into the image (.dockerignore).

FROM python:3.13-slim AS build
RUN pip install --no-cache-dir uv==0.11.21
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
WORKDIR /app
# Dependencies first, so code changes reuse this layer.
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project
COPY alembic.ini ./
COPY app ./app
COPY migrations ./migrations
COPY scripts ./scripts

FROM python:3.13-slim
# An unprivileged user owns nothing in /app, so the code cannot be rewritten.
RUN useradd --system --uid 10001 --no-create-home slotsync
WORKDIR /app
COPY --from=build /app /app
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1 PORT=8000
USER slotsync
EXPOSE 8000
# Hosts set PORT. --proxy-headers trusts the host's load balancer for the
# scheme, so redirects and logs show https. One worker: rate limits and the
# extraction pool live in the process (decisions 080 and 094).
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*' --workers 1"]
