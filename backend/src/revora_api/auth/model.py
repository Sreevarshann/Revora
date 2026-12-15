from __future__ import annotations

from dataclasses import dataclass, field
from enum import IntEnum
from typing import Literal


class Role(IntEnum):
    """Application roles, ordered: each role includes the permissions of those below it.
    These are Revora roles, not Snowflake roles."""

    VIEWER = 10  # read entities, graph, models, evidence
    ANALYST = 20  # + run validations and comparisons (compute on submitted documents)
    EDITOR = 30  # + propose semantic-model versions (M6)
    ADMIN = 40  # + administrative operations

    @property
    def label(self) -> str:
        return {"VIEWER": "viewer", "ANALYST": "analyst", "EDITOR": "semantic_model_editor", "ADMIN": "administrator"}[
            self.name
        ]


ROLE_NAMES: dict[str, Role] = {r.label: r for r in Role} | {r.name.lower(): r for r in Role}


@dataclass(frozen=True)
class Principal:
    subject: str
    roles: frozenset[Role]
    method: Literal["oidc", "development", "anonymous"]
    issuer: str | None = None
    expires_at: int | None = None
    display_name: str | None = None
    unknown_roles: tuple[str, ...] = field(default_factory=tuple)

    @property
    def highest(self) -> Role | None:
        return max(self.roles) if self.roles else None

    def has(self, role: Role) -> bool:
        return self.highest is not None and self.highest >= role


def claim_at(claims: dict[str, object], path: str) -> object:
    """The value at a dotted claim path, or None. Only nested JSON objects are followed."""
    value: object = claims
    for part in path.split("."):
        if not isinstance(value, dict):
            return None
        value = value.get(part)
    return value


def roles_from_claim(value: object) -> tuple[frozenset[Role], tuple[str, ...]]:
    """Accepts a list of strings or a space/comma separated string. Unknown names are reported,
    never mapped to a role."""
    if isinstance(value, str):
        items = [x for x in value.replace(",", " ").split() if x]
    elif isinstance(value, list):
        items = [x for x in value if isinstance(x, str)]
    else:
        items = []
    known = frozenset(ROLE_NAMES[i.lower()] for i in items if i.lower() in ROLE_NAMES)
    unknown = tuple(sorted(i for i in items if i.lower() not in ROLE_NAMES))[:10]
    return known, unknown
