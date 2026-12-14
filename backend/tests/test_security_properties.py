"""Mission 7 property tests: deterministic (derandomized), bounded, CI-friendly.

Properties:
- the semantic diff ignores list order and is empty for identical models;
- every change carries a known compatibility;
- the untrusted-YAML pre-check either accepts or raises BadRequest, never anything else;
- the Snowflake read-only guard never lets through a statement that doesn't start with a read
  keyword, and never accepts a second statement."""

from __future__ import annotations

import contextlib
import copy
from pathlib import Path

import pytest
import yaml
from hypothesis import HealthCheck, given, settings
from hypothesis import strategies as st

from revora_api.data.snowflake import READ_KEYWORDS, assert_read_only
from revora_api.errors import ApiError, BadRequest
from revora_api.ossie.diff import diff_models
from revora_api.ossie.untrusted import check_untrusted_yaml

MODEL = yaml.safe_load((Path(__file__).resolve().parents[2] / "semantic/service_health_v2.ossie.yaml").read_text())[
    "semantic_model"
][0]
SETTINGS = settings(max_examples=60, derandomize=True, deadline=None, suppress_health_check=[HealthCheck.too_slow])


@SETTINGS
@given(st.randoms(use_true_random=False))
def test_diff_ignores_list_order(rnd):
    shuffled = copy.deepcopy(MODEL)
    rnd.shuffle(shuffled["metrics"])
    for ds in shuffled["datasets"]:
        rnd.shuffle(ds["fields"])
    for m in shuffled["metrics"]:
        rnd.shuffle(m["expression"]["dialects"])
    assert diff_models(MODEL, shuffled) == []
    assert diff_models(MODEL, copy.deepcopy(MODEL)) == []


@SETTINGS
@given(st.randoms(use_true_random=False), st.text(min_size=1, max_size=30))
def test_every_change_has_a_known_compatibility(rnd, text):
    other = copy.deepcopy(MODEL)
    victim = rnd.choice(other["metrics"])
    action = rnd.choice(["drop", "describe", "rename", "expr"])
    if action == "drop":
        other["metrics"].remove(victim)
    elif action == "describe":
        victim["description"] = text
    elif action == "rename":
        victim["name"] = "m_" + "".join(ch for ch in text if ch.isalnum())[:10] + "_x"
    else:
        victim["expression"]["dialects"][0]["expression"] = f"COUNT({text!r})"
    for c in diff_models(MODEL, other):
        assert c["compatibility"] in {"breaking", "additive", "compatible", "review"}
        assert isinstance(c["affects_metrics"], list)


@SETTINGS
@given(st.text(max_size=400))
def test_untrusted_yaml_check_accepts_or_refuses_cleanly(text):
    with contextlib.suppress(BadRequest):
        check_untrusted_yaml(text)


@SETTINGS
@given(st.from_regex(r"[a-z{}\[\]:,&*!'\" \n-]{0,80}", fullmatch=True))
def test_yaml_like_noise_never_escapes_as_another_error(text):
    with contextlib.suppress(BadRequest):
        check_untrusted_yaml(text)


WRITES = ["INSERT", "UPDATE", "DELETE", "MERGE", "DROP", "CREATE", "ALTER", "GRANT", "CALL", "PUT", "COPY", "USE"]


@SETTINGS
@given(st.sampled_from(WRITES), st.text(max_size=60), st.sampled_from(["", "-- c\n", "/* c */ ", "  "]))
def test_read_only_guard_refuses_every_non_read_statement(keyword, rest, prefix):
    with pytest.raises(ApiError):
        assert_read_only(f"{prefix}{keyword} {rest}")


@SETTINGS
@given(
    st.sampled_from(sorted(READ_KEYWORDS)), st.text(alphabet=st.characters(blacklist_characters="'\";"), max_size=60)
)
def test_read_only_guard_refuses_a_second_statement(keyword, rest):
    with pytest.raises(ApiError):
        assert_read_only(f"{keyword} 1 {rest}; DROP TABLE T")
