"""Model provider abstraction. The only implementation is `UnavailableProvider`.

Enabling a real provider (Snowflake Cortex, Anthropic, OpenAI, a local model) is a paid or
external integration and needs explicit approval. Until then every completion request gets a
typed 503 `AI_UNAVAILABLE`, and the UI says the assistant is not configured.
"""

from __future__ import annotations

from typing import Any, Protocol

from ..errors import ApiError
from ..settings import Settings


class AiUnavailable(ApiError):
    status_code = 503
    code = "AI_UNAVAILABLE"


class Provider(Protocol):
    name: str

    @property
    def available(self) -> bool: ...

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]: ...


class UnavailableProvider:
    name = "none"
    reason = "No AI provider is configured. Enabling one is an external, possibly paid integration that needs approval."

    @property
    def available(self) -> bool:
        return False

    def complete(self, messages: list[dict[str, Any]], tools: list[dict[str, Any]]) -> dict[str, Any]:
        raise AiUnavailable(self.reason, details={"provider": self.name})


def build_provider(settings: Settings) -> Provider:
    # settings.ai_provider is Literal["none"]; anything else is rejected at settings load.
    return UnavailableProvider()
