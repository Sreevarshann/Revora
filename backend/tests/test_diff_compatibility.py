"""Breaking-change classification and metric lineage in the Ossie diff (Mission 6, E)."""

from __future__ import annotations

import copy
from pathlib import Path

import pytest
import yaml

from revora_api.ossie.diff import assess, diff_models, metric_lineage

ROOT = Path(__file__).resolve().parents[2]
DOC = yaml.safe_load((ROOT / "semantic/service_health_v2.ossie.yaml").read_text(encoding="utf-8"))
BASE = DOC["semantic_model"][0]
STATUS_METRICS = ["resolved_incidents", "unresolved_critical_incidents", "unresolved_incidents"]


def edited(fn) -> dict:
    m = copy.deepcopy(BASE)
    fn(m)
    return m


def by(changes, message):
    return [c for c in changes if message in c["message"]]


def _drop_field(m, name):
    ds = m["datasets"][0]
    ds["fields"] = [f for f in ds["fields"] if f["name"].lower() != name]


def test_lineage_reads_the_fields_named_in_each_metric():
    lin = metric_lineage(BASE)
    assert ("incidents", "status") in lin["unresolved_incidents"]
    assert ("incidents", "severity") in lin["critical_incidents"]
    assert all(("incidents", "status") not in lin[m] for m in ("high_incidents", "low_incidents"))


def test_removing_a_field_is_breaking_and_names_every_metric_that_reads_it():
    ch = diff_models(BASE, edited(lambda m: _drop_field(m, "status")))
    [c] = by(ch, "field removed")
    assert c["compatibility"] == "breaking" and c["path"] == "incidents.status"
    assert c["affects_metrics"] == STATUS_METRICS


def test_additions_are_additive_and_affect_nothing():
    def add(m):
        m["metrics"].append(
            {"name": "brand_new", "expression": {"dialects": [{"dialect": "SNOWFLAKE", "expression": "COUNT(*)"}]}}
        )

    [c] = by(diff_models(BASE, edited(add)), "metric added")
    assert c["compatibility"] == "additive" and c["affects_metrics"] == []


def test_documentation_only_changes_are_compatible():
    def doc(m):
        m["metrics"][0]["description"] = "Reworded."

    ch = diff_models(BASE, edited(doc))
    assert ch and all(c["compatibility"] == "compatible" and c["affects_metrics"] == [] for c in ch)


def test_a_metric_expression_change_is_breaking_for_that_metric():
    def change(m):
        for d in m["metrics"][1]["expression"]["dialects"]:
            d["expression"] = "COUNT(incidents.incident_id)"

    sem = [c for c in diff_models(BASE, edited(change)) if c["kind"] == "semantic"]
    assert sem and all(c["compatibility"] == "breaking" for c in sem)
    assert all(c["affects_metrics"] == [BASE["metrics"][1]["name"]] for c in sem)


def test_dropping_a_dialect_is_breaking_and_adding_one_is_additive():
    def drop(m):
        m["metrics"][0]["expression"]["dialects"] = m["metrics"][0]["expression"]["dialects"][:1]

    [c] = by(diff_models(BASE, edited(drop)), "dropped")
    assert c["kind"] == "portability" and c["compatibility"] == "breaking"
    [back] = by(diff_models(edited(drop), BASE), "added")
    assert back["compatibility"] == "additive"


def test_removing_a_metric_is_breaking_and_flows_to_metrics_built_on_it():
    model = {
        "name": "m",
        "datasets": [{"name": "t", "source": "DB.S.T", "fields": [{"name": "a"}]}],
        "metrics": [
            {"name": "base_count", "expression": {"dialects": [{"dialect": "ANSI_SQL", "expression": "COUNT(t.a)"}]}},
            {"name": "doubled", "expression": {"dialects": [{"dialect": "ANSI_SQL", "expression": "base_count * 2"}]}},
            {"name": "quad", "expression": {"dialects": [{"dialect": "ANSI_SQL", "expression": "doubled * 2"}]}},
        ],
    }
    assert ("t", "a") in metric_lineage(model)["quad"]  # through two metric references
    after = copy.deepcopy(model)
    after["metrics"] = after["metrics"][1:]
    [c] = by(diff_models(model, after), "metric removed")
    assert c["compatibility"] == "breaking" and c["affects_metrics"] == ["base_count", "doubled", "quad"]


def test_cyclic_metric_references_terminate():
    model = {
        "name": "m",
        "datasets": [{"name": "t", "source": "DB.S.T", "fields": [{"name": "a"}]}],
        "metrics": [
            {"name": "x", "expression": {"dialects": [{"dialect": "ANSI_SQL", "expression": "y + COUNT(t.a)"}]}},
            {"name": "y", "expression": {"dialects": [{"dialect": "ANSI_SQL", "expression": "x"}]}},
        ],
    }
    lin = metric_lineage(model)
    assert lin["y"] == {("t", "a")} and lin["x"] == {("t", "a")}


def test_unknown_keys_need_review():
    ch = diff_models(BASE, edited(lambda m: m.update({"x_vendor_key": 1})))
    assert ch and all(c["compatibility"] == "review" for c in by(ch, "outside the interpreted"))


@pytest.mark.parametrize("kind", ["formatting", "documentation", "semantic", "portability", "metric_loss", "unknown"])
def test_every_change_gets_a_compatibility(kind):
    out = assess(BASE, [{"kind": kind, "object_type": "metric", "path": "x", "message": "changed"}])
    assert out[0]["compatibility"] in {"breaking", "additive", "compatible", "review"}
