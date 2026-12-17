"""FastAPI application factory."""

from __future__ import annotations

import logging
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import __version__
from .api import ai, data, graph, incidents, intelligence, me, ontology, semantic, system
from .auth.authenticators import Authenticator, OidcAuthenticator, build_authenticator
from .clientip import client_ip
from .data.base import Repository
from .data.fixture import FixtureRepository
from .data.snowflake import SnowflakeRepository
from .deps import AppContext
from .domain.ontology import load_ontology
from .errors import ApiError
from .limits import BodyLimitMiddleware
from .logging_setup import configure_logging, log
from .ossie.library import ModelLibrary
from .ossie.proposals import ProposalRepository, ProposalStore
from .ossie.proposals_supabase import SupabaseProposalStore
from .ratelimit import Limiter, Metrics, retry_after
from .services.bridge import MappingService
from .services.graph_service import GraphService
from .services.preferences import MemoryPreferenceStore, SupabasePreferenceStore
from .services.reasoner_service import ReasonerService
from .services.shacl_service import ShaclService
from .settings import DataSource, Settings, get_settings

logger = logging.getLogger("revora.api")
# Caller-supplied correlation IDs are echoed into headers and logs, so only plain ASCII is kept.
REQUEST_ID = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,63}")


def _error(
    status: int, code: str, message: str, request: Request, details: dict[str, object] | None = None
) -> JSONResponse:
    rid = getattr(request.state, "request_id", None)
    return JSONResponse(
        status_code=status,
        content={"error": {"code": code, "message": message, "request_id": rid, "details": details or {}}},
        headers={"X-Request-ID": rid} if rid else None,
    )


def build_repository(settings: Settings) -> Repository:
    if settings.data_source is DataSource.FIXTURE:
        return FixtureRepository()
    return SnowflakeRepository(settings)


def _proposal_store(settings: Settings) -> ProposalRepository:
    if settings.supabase_url and settings.supabase_publishable_key:
        return SupabaseProposalStore(
            settings.supabase_url, settings.supabase_publishable_key, max_items=settings.max_proposals
        )
    return ProposalStore(max_items=settings.max_proposals, log_path=settings.proposals_path)


def create_app(
    settings: Settings | None = None,
    repo: Repository | None = None,
    graph_ttl_seconds: float = 30.0,
    authenticator: Authenticator | None = None,
) -> FastAPI:
    """`authenticator` exists for tests. Production accepts only the OIDC authenticator, so a
    test identity can never be wired into a production app."""
    settings = settings or get_settings()
    if (
        authenticator is not None
        and settings.env.value == "production"
        and not isinstance(authenticator, OidcAuthenticator)
    ):
        raise RuntimeError("production only accepts the OIDC authenticator")
    configure_logging(settings.log_level)
    repo = repo or build_repository(settings)
    onto = load_ontology(settings.ontology_path)
    app = FastAPI(
        title="Revora API",
        version=__version__,
        description=(
            "Read-only API over Revora's Snowflake data, ontology graph and Apache Ossie models. "
            "Every data response carries provenance; fixture data is always labelled."
        ),
        docs_url="/docs" if settings.env.value != "production" else None,
        redoc_url=None,
        # The schema stays exportable offline (export_openapi.py calls app.openapi()), but a
        # production deployment does not publish its own route map.
        openapi_url="/openapi.json" if settings.env.value != "production" else None,
    )
    app.state.ctx = AppContext(
        settings=settings,
        repo=repo,
        ontology=onto,
        graphs=GraphService(repo, onto, settings, ttl_seconds=graph_ttl_seconds),
        library=ModelLibrary(settings, repo),
        shacl=ShaclService(
            settings.shapes_path,
            onto,
            max_triples=settings.shacl_max_triples,
            max_results=settings.shacl_max_results,
            deadline_seconds=settings.shacl_deadline_seconds,
        ),
        mapping=MappingService(settings.active_mappings_path, onto),
        reasoner=ReasonerService(
            onto, max_facts=settings.max_inferred_facts, deadline_seconds=settings.reasoner_deadline_seconds
        ),
        proposals=_proposal_store(settings),
        preferences=(
            SupabasePreferenceStore(settings.supabase_url, settings.supabase_publishable_key)
            if settings.supabase_url and settings.supabase_publishable_key
            else MemoryPreferenceStore()
        ),
    )
    app.state.authenticator = authenticator or build_authenticator(settings)
    app.state.metrics = Metrics()
    app.state.ip_limiter = (
        Limiter(settings.rate_limit_ip_per_minute, settings.rate_limit_ip_burst)
        if settings.rate_limit_enabled
        else None
    )
    app.state.expensive_limiter = (
        Limiter(settings.rate_limit_expensive_per_minute, settings.rate_limit_expensive_burst)
        if settings.rate_limit_enabled
        else None
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
        allow_credentials=False,
        expose_headers=["X-Request-ID"],
    )

    # Added last so it runs first: oversized bodies are refused before anything reads them.
    app.add_middleware(BodyLimitMiddleware, max_bytes=settings.max_request_bytes)

    @app.middleware("http")
    async def request_context(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        incoming = request.headers.get("x-request-id", "")
        rid = incoming if REQUEST_ID.fullmatch(incoming) else uuid.uuid4().hex
        request.state.request_id = rid
        started = time.perf_counter()
        ip_limiter: Limiter | None = request.app.state.ip_limiter
        client = client_ip(request, settings)
        wait = 0.0 if ip_limiter is None or request.url.path.startswith("/health") else ip_limiter.take(client)
        response: Response
        if wait > 0:
            secs = retry_after(wait)
            response = _error(
                429,
                "RATE_LIMITED",
                "Too many requests. Retry later.",
                request,
                {"retry_after_seconds": secs, "scope": "client"},
            )
            response.headers["Retry-After"] = str(secs)
        else:
            response = await call_next(request)
        response.headers["X-Request-ID"] = rid
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cache-Control"] = "no-store"
        if not request.url.path.startswith("/docs"):
            # JSON and Turtle responses are data, never documents: nothing may run or frame them.
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
            response.headers["X-Frame-Options"] = "DENY"
        ms = (time.perf_counter() - started) * 1000
        matched = request.scope.get("route")
        route = getattr(matched, "path", None) or "unmatched"
        request.app.state.metrics.record(request.method, route, response.status_code, ms)
        log(
            logger,
            logging.INFO,
            "request",
            method=request.method,
            route=route,
            path=request.url.path,
            status=response.status_code,
            ms=round(ms),
            request_id=rid,
        )
        return response

    @app.exception_handler(ApiError)
    async def api_error(request: Request, exc: ApiError) -> JSONResponse:
        resp = _error(exc.status_code, exc.code, exc.message, request, exc.details)
        if exc.status_code == 401:
            resp.headers["WWW-Authenticate"] = 'Bearer realm="revora"'
        if exc.status_code == 429:
            resp.headers["Retry-After"] = str(exc.details.get("retry_after_seconds", 60))
        return resp

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        # Routing errors (unknown path, wrong method) use the same envelope as every other error,
        # with a fixed message so nothing from the request is echoed back.
        codes = {404: ("NOT_FOUND", "No such endpoint."), 405: ("METHOD_NOT_ALLOWED", "Method not allowed.")}
        code, message = codes.get(exc.status_code, ("HTTP_ERROR", "The request could not be served."))
        resp = _error(exc.status_code, code, message, request)
        for name, value in (exc.headers or {}).items():
            if name.lower() == "allow":
                resp.headers["Allow"] = value
        return resp

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        errs = [{"loc": list(e.get("loc", [])), "msg": e.get("msg")} for e in exc.errors()]
        return _error(422, "VALIDATION_ERROR", "The request is invalid.", request, {"errors": errs})

    @app.exception_handler(Exception)
    async def unhandled(request: Request, exc: Exception) -> JSONResponse:
        log(
            logger,
            logging.ERROR,
            "unhandled",
            error=type(exc).__name__,
            request_id=getattr(request.state, "request_id", None),
        )
        return _error(500, "INTERNAL_ERROR", "An unexpected error occurred.", request)

    routers = (system, ontology, graph, incidents, semantic, intelligence, data, ai, me)
    for r in (m.router for m in routers):
        app.include_router(r)
    return app


def app_factory() -> FastAPI:
    """Entry point for `uvicorn --factory revora_api.main:app_factory`."""
    return create_app()
