from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parents[2]
V2 = (ROOT / "semantic" / "service_health_v2.ossie.yaml").read_text()


def test_incident_impact_is_explained(client):
    r = client.get("/api/v1/intelligence/incidents/Incident:INC-1002/impact").json()
    assert [a["id"] for a in r["affected_applications"]] == ["Application:A-DELTA"]
    assert {d["id"] for d in r["owning_departments"]} == {"Department:D-PAY"}
    # Atlas depends on Delta, Beacon depends on Atlas → both feel the outage
    assert {(d["id"], d["depth"]) for d in r["dependent_applications"]} == {
        ("Application:A-ATLAS", 1),
        ("Application:A-BEACON", 2),
    }
    assert all(p["steps"] for p in r["paths"]) and r["calculation"] and r["provenance"]["source"] == "fixture"


def test_application_health_counts(client):
    r = client.get("/api/v1/intelligence/applications/Application:A-ATLAS/health").json()
    assert r["metrics"] == {"incident_count": 2, "unresolved_incidents": 1, "unresolved_critical_incidents": 1}
    assert {x["id"] for x in r["resources"]} == {"CloudResource:R-K8S-01", "CloudResource:R-PG-01"}


def test_department_exposure(client):
    r = client.get("/api/v1/intelligence/departments/Department:D-PAY/exposure").json()
    assert r["metrics"]["owned_applications"] == 2 and r["metrics"]["unresolved_critical_incidents"] == 2
    assert {c["id"] for c in r["critical_resources"]} == {"CloudResource:R-K8S-01", "CloudResource:R-PG-01"}


def test_wrong_entity_class_is_a_bad_request(client):
    r = client.get("/api/v1/intelligence/applications/Department:D-PAY/health")
    assert r.status_code == 400


def test_model_library_lists_and_validates_git_models(client):
    lib = client.get("/api/v1/semantic/models").json()
    ids = {m["id"]: m for m in lib["models"]}
    v2 = ids["git:semantic/service_health_v2.ossie.yaml"]
    assert v2["validation"]["status"] == "pass" and v2["models"][0]["metrics"] == 8
    assert lib["registry_status"] == "not_applicable"


def test_model_detail_has_yaml_and_report(client):
    d = client.get("/api/v1/semantic/models/git:semantic/service_health_v2.ossie.yaml").json()
    assert d["yaml"] == V2 and d["validation_report"]["status"] == "pass"
    assert client.get("/api/v1/semantic/models/git:nope.yaml").status_code == 404


def test_validate_rejects_schema_violations(client):
    bad = yaml.safe_load(V2)
    bad["semantic_model"][0]["metrics"][0]["unexpected"] = 1
    r = client.post("/api/v1/semantic/validate", json={"yaml": yaml.safe_dump(bad)}).json()
    assert r["status"] == "fail" and r["error_count"] >= 1
    r2 = client.post("/api/v1/semantic/validate", json={"yaml": "a: [unclosed"}).json()
    assert r2["status"] == "fail"


def _variant(mutate):
    doc = yaml.safe_load(V2)
    mutate(doc["semantic_model"][0])
    return yaml.safe_dump(doc, sort_keys=False)


def compare(client, b, **kw):
    return client.post(
        "/api/v1/semantic/compare", json={"a_id": "git:semantic/service_health_v2.ossie.yaml", "b_yaml": b, **kw}
    ).json()


def test_compare_identical_model(client):
    r = compare(client, V2)
    assert r["identical_text"] and all(v == 0 for v in r["pairs"][0]["counts"].values())


def test_compare_classifies_changes(client):
    def mutate(m):
        met = {x["name"]: x for x in m["metrics"]}
        met["total_incidents"]["expression"]["dialects"][0]["expression"] = "count( incidents.incident_id )"
        met["low_incidents"]["expression"]["dialects"] = met["low_incidents"]["expression"]["dialects"][:1]
        met["high_incidents"]["expression"]["dialects"][0]["expression"] = "COUNT(incidents.severity)"
        m["datasets"][0]["primary_key"] = ["incident_id", "application_id"]
        lost = m["metrics"].pop([x["name"] for x in m["metrics"]].index("medium_incidents"))
        m["datasets"][0]["custom_extensions"] = [
            {"vendor_name": "SNOWFLAKE", "data": {"metrics": [{"name": lost["name"]}]}}
        ]

    r = compare(client, _variant(mutate))
    kinds = {(c["kind"], c["path"]) for c in r["pairs"][0]["changes"]}
    assert ("formatting", "total_incidents") in kinds
    assert ("portability", "low_incidents") in kinds
    assert ("semantic", "high_incidents") in kinds
    assert ("semantic", "incidents") in kinds  # primary key
    assert ("metric_loss", "medium_incidents") in kinds
    assert r["validator"]["status"] == "fail"  # ossie_check also flags the lost metric


def test_compare_requires_exactly_one_input_per_side(client):
    r = client.post("/api/v1/semantic/compare", json={"a_id": "x"})
    assert r.status_code == 400


def test_roundtrip_lab_reports_capture_origin(client):
    r = client.get("/api/v1/semantic/roundtrip").json()
    assert r["passed"] == 11 and r["verdict"] == "ROUND-TRIP VERIFIED"
    assert r["evidence_origin"].startswith("capture:") and "Transcribed" in r["note"]
    assert "fixture only" in r["scope"]


def test_structural_pairing_never_picks_one_of_two_duplicate_models():
    from revora_api.ossie.diff import pair_models

    a = {"semantic_model": [{"name": "SH", "metrics": [{"name": "m1"}]}, {"name": "other"}]}
    b = {
        "semantic_model": [
            {"name": "SH", "metrics": [{"name": "m1"}]},
            {"name": "sh", "metrics": []},
            {"name": "OTHER"},
        ]
    }
    pairs = pair_models(a, b)
    assert [(x["name"], y["name"]) for x, y in pairs] == [("other", "OTHER")]
    # Unique names still pair case-insensitively, and the single-model rename rule is unchanged.
    assert len(pair_models({"semantic_model": [{"name": "X"}]}, {"semantic_model": [{"name": "Y"}]})) == 1


def test_compare_api_leaves_duplicate_models_unpaired(client):
    import yaml

    text = client.get("/api/v1/semantic/models/git:semantic/service_health_v2.ossie.yaml").json()["yaml"]
    doc = yaml.safe_load(text)
    import copy

    twin = copy.deepcopy(doc["semantic_model"][0]) | {"name": doc["semantic_model"][0]["name"].lower(), "metrics": []}
    doc["semantic_model"].append(twin)
    r = client.post("/api/v1/semantic/compare", json={"a_yaml": text, "b_yaml": yaml.safe_dump(doc, sort_keys=False)})
    body = r.json()
    assert r.status_code == 200, body
    assert body["pairs"] == [] and sorted(body["unpaired_b"]) == ["SERVICE_HEALTH_V2", "service_health_v2"]
    assert "C002" in {f["code"] for f in body["validator"]["findings"]}


def test_compare_reports_breaking_changes_and_affected_metrics(client):
    def mutate(m):
        ds = m["datasets"][0]
        ds["fields"] = [f for f in ds["fields"] if f["name"].lower() != "severity"]

    pair = compare(client, _variant(mutate))["pairs"][0]
    [removed] = [c for c in pair["changes"] if c["message"] == "field removed"]
    assert removed["compatibility"] == "breaking"
    assert "critical_incidents" in removed["affects_metrics"] and "total_incidents" not in removed["affects_metrics"]
    assert pair["compatibility"]["breaking"] >= 1


def test_concurrent_validations_leave_stdout_intact():
    # M7-011: overlapping redirect_stdout calls used to leave sys.stdout as a StringIO.
    import sys
    import threading

    from revora_api.ossie.checker import compare_texts, validate_text
    from revora_api.settings import Settings

    schema = Settings(_env_file=None).ossie_schema_path
    original = sys.stdout

    def work(i: int) -> None:
        for _ in range(6):
            validate_text(V2, schema) if i % 2 else compare_texts(V2, V2)

    threads = [threading.Thread(target=work, args=(i,)) for i in range(8)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sys.stdout is original
