"""Runtime configuration. Values come from environment variables (prefix REVORA_) or an
ignored local .env file. Nothing secret has a default, and the fixture data source is
refused outside development and test."""

from __future__ import annotations

import os
import re
from enum import StrEnum
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from .auth.model import ROLE_NAMES, Role


def _repo_root() -> Path:
    """Where the source-controlled artefacts (ontology/, semantic/, vendor/, tools/ossie_check.py,
    snowflake/captures/) live. In a checkout that is the repository root. A serverless bundle has
    only the backend directory, so its build step (scripts/vercel_bundle.py) copies the artefacts
    into backend/bundle/ with the same layout, and model ids such as
    `git:semantic/service_health_v2.ossie.yaml` stay identical. REVORA_REPO_ROOT overrides both;
    a relative value is resolved against the working directory."""
    marker = Path("ontology") / "revora.ttl"
    here = Path(__file__).resolve()
    override = os.environ.get("REVORA_REPO_ROOT")
    if override:
        return Path(override).resolve()
    for candidate in (here.parents[3], here.parents[2] / "bundle", Path.cwd() / "bundle"):
        if (candidate / marker).is_file():
            return candidate
    return here.parents[3]


REPO_ROOT = _repo_root()
IDENTIFIER = re.compile(r"^[A-Z_][A-Z0-9_$]*$")
FORBIDDEN_ROLES = {"ACCOUNTADMIN", "SECURITYADMIN", "SYSADMIN", "ORGADMIN", "USERADMIN"}


class Environment(StrEnum):
    DEVELOPMENT = "development"
    TEST = "test"
    PRODUCTION = "production"


class DataSource(StrEnum):
    SNOWFLAKE = "snowflake"
    FIXTURE = "fixture"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="REVORA_", env_file=".env", extra="ignore")

    env: Environment = Environment.DEVELOPMENT
    data_source: DataSource = DataSource.SNOWFLAKE
    cors_origins: list[str] = Field(default_factory=lambda: ["http://localhost:3000", "http://127.0.0.1:3000"])
    log_level: str = "INFO"

    # Snowflake (key-pair auth only; the private key file lives outside the repo)
    snowflake_account: str | None = None
    snowflake_user: str | None = None
    snowflake_role: str | None = None
    snowflake_warehouse: str = "REVORA_DEV_WH"
    snowflake_database: str = "REVORA_DB"
    snowflake_private_key_path: Path | None = None
    # Serverless hosts have no secret files: the same encrypted PKCS#8 key can instead be given as
    # the value of REVORA_SNOWFLAKE_PRIVATE_KEY, either the PEM text (literal "\\n" allowed) or
    # that PEM base64-encoded on one line. Exactly one of the path and the value may be set.
    snowflake_private_key: SecretStr | None = None
    snowflake_private_key_passphrase: SecretStr | None = None

    # Authentication. "disabled" (development/test only) acts as one local principal with dev_role;
    # "oidc" verifies bearer JWTs from one OpenID Connect issuer. Production requires "oidc".
    auth_mode: Literal["disabled", "oidc"] = "disabled"
    dev_role: Role = Role.ANALYST
    # Fixed role of the stdio MCP server (M10); never above analyst.
    mcp_role: Role = Role.VIEWER
    oidc_issuer: str | None = None
    oidc_audience: str | None = None
    oidc_jwks_url: str | None = None
    oidc_algorithms: list[str] = Field(default_factory=lambda: ["RS256", "ES256"])
    # A top-level claim, or a dotted path into a server-controlled object (for example
    # "app_metadata.revora_roles"). Paths into user-editable metadata are refused.
    oidc_roles_claim: str = Field(
        default="revora_roles", pattern=r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*){0,3}$"
    )
    oidc_leeway_seconds: int = Field(default=30, ge=0, le=300)
    # Signing keys are cached for at most 10 minutes, so a rotated or revoked key stops being
    # trusted quickly (Supabase recommends caching its JWKS for no longer than 10 minutes).
    oidc_jwks_cache_seconds: int = Field(default=300, ge=30, le=600)
    # Requests without a token: "none" refuses them; "viewer" serves the public read-only demo as
    # an anonymous viewer (never above viewer, so no validation, proposals or admin routes).
    anonymous_access: Literal["none", "viewer"] = "none"
    # Durable proposal storage in Supabase (PostgREST with the caller's own token and row-level
    # security). Unset keeps the in-memory store (development and test).
    supabase_url: str | None = None
    supabase_publishable_key: str | None = None

    # Limits
    query_timeout_seconds: int = Field(default=30, ge=1, le=300)
    login_timeout_seconds: int = Field(default=15, ge=1, le=120)
    max_rows: int = Field(default=500, ge=1, le=5000)
    max_graph_depth: int = Field(default=3, ge=1, le=6)
    max_graph_nodes: int = Field(default=200, ge=1, le=2000)
    transient_retries: int = Field(default=2, ge=0, le=5)
    # Seconds an aggregate Snowflake result (incident summary, native semantic-view metrics) is
    # reused before the warehouse is queried again. 0 disables the cache.
    query_cache_seconds: int = Field(default=60, ge=0, le=3600)
    max_inferred_facts: int = Field(default=50_000, ge=100, le=1_000_000)
    reasoner_deadline_seconds: float = Field(default=2.0, gt=0, le=30)
    ai_provider: Literal["none"] = "none"
    ai_max_tool_output_bytes: int = Field(default=65_536, ge=1024, le=1_000_000)
    quality_max_rows: int = Field(default=5_000, ge=10, le=100_000)
    dry_run_max_rows: int = Field(default=10_000, ge=1, le=100_000)
    rate_limit_enabled: bool = True
    # Client address for rate limiting (see clientip.py). The shared secret authenticates the
    # Next.js proxy, which then names the visitor; hops count trusted load balancers.
    proxy_shared_secret: SecretStr | None = None
    trusted_proxy_hops: int = Field(default=0, ge=0, le=5)
    rate_limit_ip_per_minute: int = Field(default=600, ge=1, le=100_000)
    rate_limit_ip_burst: int = Field(default=120, ge=1, le=10_000)
    rate_limit_expensive_per_minute: int = Field(default=30, ge=1, le=10_000)
    rate_limit_expensive_burst: int = Field(default=10, ge=1, le=1_000)
    max_proposals: int = Field(default=500, ge=1, le=10_000)
    # Optional append-only proposal log (development and test only). Unset keeps proposals in
    # process memory. Keep the file outside the repository or under the ignored backend/.data/.
    proposals_path: Path | None = None
    shacl_max_triples: int = Field(default=200_000, ge=100, le=5_000_000)
    shacl_max_results: int = Field(default=1_000, ge=10, le=50_000)
    shacl_deadline_seconds: float = Field(default=10.0, gt=0, le=120)
    # Two 256 KiB YAML documents (compare) plus JSON escaping overhead.
    max_request_bytes: int = Field(default=1_100_000, ge=1024, le=10_000_000)

    # Paths (source-controlled artefacts)
    repo_root: Path = REPO_ROOT
    ontology_path: Path = REPO_ROOT / "ontology" / "revora.ttl"
    shapes_path: Path = REPO_ROOT / "ontology" / "shapes.ttl"
    mappings_path: Path = REPO_ROOT / "ontology" / "mappings.r2rml.ttl"  # live Snowflake schema
    fixture_mappings_path: Path = REPO_ROOT / "ontology" / "mappings.fixture.r2rml.ttl"  # labelled fixture
    semantic_dir: Path = REPO_ROOT / "semantic"
    captures_dir: Path = REPO_ROOT / "snowflake" / "captures"
    ossie_schema_path: Path = REPO_ROOT / "vendor" / "ossie-0.1.1" / "osi-schema.json"

    @field_validator("snowflake_role", "snowflake_warehouse", "snowflake_database")
    @classmethod
    def _identifier(cls, v: str | None) -> str | None:
        if v is None:
            return v
        v = v.upper()
        if not IDENTIFIER.match(v):
            raise ValueError("must be a plain unquoted Snowflake identifier")
        if v in FORBIDDEN_ROLES:
            raise ValueError(f"{v} is an administrative role; use a least-privilege read role")
        return v

    @field_validator("dev_role", "mcp_role", mode="before")
    @classmethod
    def _role_name(cls, v: object) -> object:
        if isinstance(v, str) and not v.isdigit():
            if v.lower() not in ROLE_NAMES:
                raise ValueError(f"unknown role {v!r}; use one of {sorted({r.label for r in Role})}")
            return ROLE_NAMES[v.lower()]
        return v

    @field_validator("mcp_role")
    @classmethod
    def _mcp_role_cap(cls, v: Role) -> Role:
        if v > Role.ANALYST:
            raise ValueError("mcp_role may not be above analyst; the MCP server is read-only")
        return v

    @field_validator("oidc_roles_claim")
    @classmethod
    def _server_controlled_roles(cls, v: str) -> str:
        if v.split(".", 1)[0].lower() in {"user_metadata", "raw_user_meta_data", "user_meta_data"}:
            raise ValueError("roles must come from a server-controlled claim, never from user-editable metadata")
        return v

    @model_validator(mode="after")
    def _coherent(self) -> Settings:
        if self.data_source is DataSource.FIXTURE and self.env is Environment.PRODUCTION:
            raise ValueError("the fixture data source is only allowed in development and test")
        if self.proposals_path is not None and self.env is Environment.PRODUCTION:
            raise ValueError(
                "REVORA_PROPOSALS_PATH is a local development log; production proposal storage needs a reviewed store"
            )
        if self.env is Environment.PRODUCTION and any("*" in o for o in self.cors_origins):
            raise ValueError("wildcard CORS origins are not allowed in production")
        if self.env is Environment.PRODUCTION:
            if self.auth_mode != "oidc":
                raise ValueError("production requires REVORA_AUTH_MODE=oidc; authentication cannot be disabled")
            for name, url in (("REVORA_OIDC_ISSUER", self.oidc_issuer), ("REVORA_OIDC_JWKS_URL", self.oidc_jwks_url)):
                if not url or not url.startswith("https://"):
                    raise ValueError(f"{name} must be an https:// URL in production")
            if not self.oidc_audience:
                raise ValueError("REVORA_OIDC_AUDIENCE is required in production")
            if any(not o.startswith("https://") for o in self.cors_origins):
                raise ValueError("production CORS origins must be https://")
            if not self.rate_limit_enabled:
                raise ValueError("rate limiting cannot be disabled in production")
            secret = self.proxy_shared_secret
            if secret is not None and len(secret.get_secret_value()) < 32:
                raise ValueError("REVORA_PROXY_SHARED_SECRET must be at least 32 characters in production")
            if self.supabase_url is not None and not self.supabase_url.startswith("https://"):
                raise ValueError("REVORA_SUPABASE_URL must be an https:// URL in production")
        if self.snowflake_private_key is not None and self.snowflake_private_key_path is not None:
            raise ValueError("set REVORA_SNOWFLAKE_PRIVATE_KEY or REVORA_SNOWFLAKE_PRIVATE_KEY_PATH, not both")
        if (self.supabase_url is None) != (self.supabase_publishable_key is None):
            raise ValueError("REVORA_SUPABASE_URL and REVORA_SUPABASE_PUBLISHABLE_KEY are set together")
        if self.supabase_url is not None and self.auth_mode != "oidc":
            raise ValueError(
                "Supabase proposal storage needs REVORA_AUTH_MODE=oidc (row-level security uses the caller's token)"
            )
        return self

    @property
    def active_mappings_path(self) -> Path:
        """The R2RML mapping for the schema this backend actually reads."""
        return self.fixture_mappings_path if self.data_source is DataSource.FIXTURE else self.mappings_path

    def snowflake_missing(self) -> list[str]:
        """Names of the settings still needed to reach Snowflake (empty when complete)."""
        needed = {
            "REVORA_SNOWFLAKE_ACCOUNT": self.snowflake_account,
            "REVORA_SNOWFLAKE_USER": self.snowflake_user,
            "REVORA_SNOWFLAKE_ROLE": self.snowflake_role,
            "REVORA_SNOWFLAKE_PRIVATE_KEY_PATH": self.snowflake_private_key_path or self.snowflake_private_key,
        }
        return [k for k, v in needed.items() if not v]


@lru_cache
def get_settings() -> Settings:
    return Settings()
