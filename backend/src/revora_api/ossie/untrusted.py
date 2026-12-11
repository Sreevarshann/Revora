"""Pre-checks for YAML that arrives in a request body.

`yaml.safe_load` never constructs arbitrary objects, but it does honour anchors and aliases,
which let a small document stand for an exponentially large tree ("billion laughs"), and it
recurses on nesting. Ossie models need neither, so request YAML containing them is rejected
before parsing. Repo-tracked models are not subject to this check."""

from __future__ import annotations

import yaml

from ..errors import BadRequest

MAX_DEPTH = 64
_OPEN = (
    yaml.BlockMappingStartToken,
    yaml.BlockSequenceStartToken,
    yaml.FlowMappingStartToken,
    yaml.FlowSequenceStartToken,
)
_CLOSE = (yaml.BlockEndToken, yaml.FlowMappingEndToken, yaml.FlowSequenceEndToken)


def check_untrusted_yaml(text: str, *, field: str = "yaml") -> None:
    depth = 0
    try:
        for tok in yaml.scan(text, Loader=yaml.SafeLoader):
            if isinstance(tok, (yaml.AnchorToken, yaml.AliasToken)):
                raise BadRequest(
                    "YAML anchors and aliases are not accepted in submitted models.", details={"field": field}
                )
            if isinstance(tok, yaml.TagToken):
                raise BadRequest("Explicit YAML tags are not accepted in submitted models.", details={"field": field})
            if isinstance(tok, _OPEN):
                depth += 1
                if depth > MAX_DEPTH:
                    raise BadRequest(
                        f"YAML nesting deeper than {MAX_DEPTH} levels is not accepted.", details={"field": field}
                    )
            elif isinstance(tok, _CLOSE):
                depth -= 1
    except yaml.YAMLError:
        # Syntax errors are reported by the validator itself, with line information.
        return
