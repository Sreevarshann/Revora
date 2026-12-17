"""Serverless entry point (Vercel Services, service `backend`; see the root vercel.json).

Vercel imports the module-level `app`. Local development keeps using
`uvicorn --factory revora_api.main:app_factory` (make dev / make demo) and never imports this file.
The application is built exactly as it is locally: production settings come from REVORA_*
environment variables, and the settings validator refuses an insecure configuration at import,
so a misconfigured deployment fails loudly instead of serving."""

from __future__ import annotations

import os
import sys
from pathlib import Path

# Fail closed on Vercel: without REVORA_ENV=production the settings would default to development
# (authentication disabled, API docs published). A deployment whose variables are not set yet
# must refuse to start rather than serve that publicly. VERCEL=1 is set by the platform.
if os.environ.get("VERCEL") == "1" and os.environ.get("REVORA_ENV") != "production":
    raise RuntimeError("Vercel deployments require REVORA_ENV=production (see docs/VERCEL_DEPLOYMENT.md)")

_SRC = Path(__file__).resolve().parent / "src"
if _SRC.is_dir() and str(_SRC) not in sys.path:
    sys.path.insert(0, str(_SRC))

from revora_api.main import create_app  # noqa: E402

app = create_app()
