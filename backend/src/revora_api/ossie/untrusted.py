"""Pre-checks for YAML that arrives in a request body.

`yaml.safe_load` never constructs arbitrary objects, but it does honour anchors and aliases,
which let a small document stand for an exponentially large tree ("billion laughs"), and it
recurses on nesting. Ossie models need neither, so request YAML containing them is rejected
before parsing. Duplicate mapping keys are rejected too: `safe_load` keeps the last value silently,
so a reviewer reading the text could see one definition while every parser uses another.
Repo-tracked models are not subject to this check."""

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
    try:
        root = yaml.compose(text, Loader=yaml.SafeLoader)
    except yaml.YAMLError:
        return
    if root is not None:
        _reject_duplicate_keys(root, field)


def _reject_duplicate_keys(node: yaml.Node, field: str, path: str = "") -> None:
    """Depth is already bounded by MAX_DEPTH, and aliases are refused, so this walk is bounded."""
    if isinstance(node, yaml.MappingNode):
        seen: set[str] = set()
        for key, value in node.value:
            name = key.value if isinstance(key, yaml.ScalarNode) else str(key.tag)
            here = f"{path}/{name}" if path else name
            if name in seen:
                raise BadRequest(
                    "Duplicate YAML key: only one definition would be used, so the submission is ambiguous.",
                    details={"field": field, "key": here[:200], "line": key.start_mark.line + 1},
                )
            seen.add(name)
            _reject_duplicate_keys(value, field, here)
    elif isinstance(node, yaml.SequenceNode):
        for i, item in enumerate(node.value):
            _reject_duplicate_keys(item, field, f"{path}/{i}")
