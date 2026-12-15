"""Tests for tools/ossie_check.py (stdlib unittest; run: python3 -m unittest -v tests/test_ossie_check.py)."""
from __future__ import annotations

import copy
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
TOOL = ROOT / "tools" / "ossie_check.py"
FIXTURE = ROOT / "semantic" / "fixtures" / "ossie_rt_fixture.ossie.yaml"
BATCH = ROOT / "snowflake" / "batches" / "002_ossie_metric_roundtrip.sql"
EXPECT = "total_incidents=5,unresolved_incidents=4,critical_incidents=2,other_incidents=3"


def run(*args: str) -> tuple[int, dict, str]:
    with tempfile.TemporaryDirectory() as td:
        out = Path(td) / "report.json"
        p = subprocess.run([sys.executable, str(TOOL), *args, "--json-out", str(out)],
                           capture_output=True, text=True, cwd=ROOT)
        report = json.loads(out.read_text()) if out.exists() else {}
    return p.returncode, report, p.stdout + p.stderr


def codes(report: dict) -> set[str]:
    return {f["code"] for f in report.get("findings", []) if f["severity"] == "error"}


class Base(unittest.TestCase):
    def setUp(self) -> None:
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.model = yaml.safe_load(FIXTURE.read_text())

    def tearDown(self) -> None:
        self.tmp.cleanup()

    def write(self, name: str, doc: dict | str) -> str:
        p = self.dir / name
        p.write_text(doc if isinstance(doc, str) else yaml.safe_dump(doc, sort_keys=False))
        return str(p)

    def m(self, doc: dict | None = None) -> dict:
        return (doc or self.model)["semantic_model"][0]


class TestPositive(Base):
    def test_fixture_validates_against_official_schema(self):
        code, rep, _ = run("validate", str(FIXTURE))
        self.assertEqual(code, 0, rep)
        self.assertEqual(rep["status"], "pass")
        self.assertTrue(rep["details"]["schema"].endswith("osi-schema.json"))
        self.assertEqual(rep["details"]["models"][0]["metrics"],
                         ["total_incidents", "unresolved_incidents", "critical_incidents", "other_incidents"])

    def test_batch_embed_safety_and_simulation(self):
        self.assertEqual(run("embed-check", str(FIXTURE), str(BATCH))[0], 0)
        self.assertEqual(run("sql-safety", str(BATCH))[0], 0)
        code, rep, _ = run("simulate", str(FIXTURE), str(BATCH), "--expect", EXPECT)
        self.assertEqual(code, 0, rep)
        self.assertEqual(rep["details"]["simulated"],
                         {"total_incidents": 5, "unresolved_incidents": 4, "critical_incidents": 2, "other_incidents": 3})

    def test_identical_models_are_equivalent(self):
        code, rep, _ = run("compare", str(FIXTURE), str(FIXTURE), "--mode", "version")
        self.assertEqual(code, 0)
        self.assertTrue(rep["details"]["equivalent"])


class TestValidateNegative(Base):
    def assert_fails(self, doc: dict, code: str) -> None:
        rc, rep, out = run("validate", self.write("m.yaml", doc))
        self.assertEqual(rc, 1, out)
        self.assertIn(code, codes(rep), out)

    def test_dataset_level_metrics_rejected_by_schema_and_lint(self):
        d = copy.deepcopy(self.model)
        self.m(d)["datasets"][0]["metrics"] = [{"name": "x", "expression": {"dialects": [{"dialect": "SNOWFLAKE", "expression": "COUNT(*)"}]}}]
        rc, rep, _ = run("validate", self.write("m.yaml", d))
        self.assertEqual(rc, 1)
        self.assertTrue({"S001", "V011"} <= codes(rep))

    def test_wrong_version(self):
        d = copy.deepcopy(self.model); d["version"] = "0.3.0.dev0"
        self.assert_fails(d, "V001")

    def test_metric_without_snowflake_or_ansi_dialect(self):
        d = copy.deepcopy(self.model)
        self.m(d)["metrics"][0]["expression"] = {"dialects": [{"dialect": "TABLEAU", "expression": "COUNT([x])"}]}
        self.assert_fails(d, "V031")

    def test_undeclared_field_reference(self):
        d = copy.deepcopy(self.model)
        for x in self.m(d)["metrics"][1]["expression"]["dialects"]:
            x["expression"] = "SUM(incidents.missing_col)"
        self.assert_fails(d, "V033")

    def test_unquoted_reference_case_is_not_significant(self):
        # Snowflake's export writes unquoted references in lowercase; SQL resolves them without
        # regard to case, so INCIDENTS.INCIDENT_ID and incidents.incident_id are the same column.
        d = copy.deepcopy(self.model)
        for x in self.m(d)["metrics"][0]["expression"]["dialects"]:
            x["expression"] = "COUNT(INCIDENTS.Incident_Id)"
        code, rep, _ = run("validate", self.write("case.yaml", d))
        self.assertNotIn("V033", codes(rep), rep)
        for x in self.m(d)["metrics"][0]["expression"]["dialects"]:
            x["expression"] = "COUNT(INCIDENTS.no_such_col)"
        self.assert_fails(d, "V033")

    def test_snowflake_export_of_the_promoted_view_validates(self):
        export = ROOT / "snowflake" / "captures" / "003" / "service_health_v2_export.yaml"
        code, rep, _ = run("validate", str(export))
        self.assertEqual(code, 0, rep)

    def test_unaggregated_metric(self):
        d = copy.deepcopy(self.model)
        for x in self.m(d)["metrics"][0]["expression"]["dialects"]:
            x["expression"] = "incidents.incident_id"
        self.assert_fails(d, "V034")

    def test_aggregate_of_metric(self):
        d = copy.deepcopy(self.model)
        for x in self.m(d)["metrics"][3]["expression"]["dialects"]:
            x["expression"] = "SUM(total_incidents) - SUM(incidents.incident_id)"
        self.assert_fails(d, "V037")

    def test_relationship_to_non_key(self):
        d = copy.deepcopy(self.model)
        self.m(d)["relationships"][0]["to_columns"] = ["application_name"]
        self.assert_fails(d, "V022")

    def test_duplicate_metric(self):
        d = copy.deepcopy(self.model)
        self.m(d)["metrics"].append(copy.deepcopy(self.m(d)["metrics"][0]))
        self.assert_fails(d, "V030")

    def test_missing_schema_is_tool_error_not_pass(self):
        rc, rep, _ = run("validate", str(FIXTURE), "--schema", str(self.dir / "nope.json"))
        self.assertEqual(rc, 2)
        self.assertEqual(rep["status"], "error")


class TestCompare(Base):
    def exported(self, mutate) -> str:
        d = copy.deepcopy(self.model)
        mutate(self.m(d))
        return self.write("export.yaml", d)

    def test_extension_only_metric_fails_and_is_not_equivalent(self):
        def demote(m):
            met = m["metrics"].pop(1)
            m["datasets"][0]["custom_extensions"] = [{"vendor_name": "SNOWFLAKE", "data": json.dumps({"metrics": [met]})}]
        b = self.exported(demote)
        for mode in ("export", "version"):
            rc, rep, out = run("compare", str(FIXTURE), b, "--mode", mode)
            self.assertEqual(rc, 1, out)
            self.assertIn("C011", codes(rep))
            self.assertFalse(rep["details"]["equivalent"])

    def test_name_mentioned_in_text_is_lost_not_extension(self):
        def mention(m):
            m["metrics"].pop(0)
            m["description"] = "total_incidents was here"
        rc, rep, _ = run("compare", str(FIXTURE), self.exported(mention))
        self.assertIn("C012", codes(rep))

    def test_changed_expression_fails_in_export_mode_warns_in_version_mode(self):
        def change(m):
            for x in m["metrics"][0]["expression"]["dialects"]:
                x["expression"] = "COUNT(DISTINCT incidents.incident_id)"
        b = self.exported(change)
        rc, rep, _ = run("compare", str(FIXTURE), b, "--mode", "export")
        self.assertEqual(rc, 1); self.assertIn("C010", codes(rep))
        rc, rep, _ = run("compare", str(FIXTURE), b, "--mode", "version")
        self.assertEqual(rc, 0); self.assertFalse(rep["details"]["equivalent"])

    def test_dropped_ansi_dialect_is_warning_only(self):
        def drop_ansi(m):
            for met in m["metrics"]:
                met["expression"]["dialects"] = [x for x in met["expression"]["dialects"] if x["dialect"] == "SNOWFLAKE"]
        rc, rep, _ = run("compare", str(FIXTURE), self.exported(drop_ansi))
        self.assertEqual(rc, 0, rep)
        self.assertIn("C013", {f["code"] for f in rep["findings"]})

    def test_dimension_role_and_primary_key_changes_fail_export(self):
        def mutate(m):
            del m["datasets"][0]["fields"][2]["dimension"]       # severity: dimension -> fact
            m["datasets"][0]["primary_key"] = ["incident_id", "application_id"]
        rc, rep, _ = run("compare", str(FIXTURE), self.exported(mutate))
        self.assertEqual(rc, 1)
        self.assertTrue({"C022", "C023"} <= codes(rep))

    def test_case_and_whitespace_differences_are_equal(self):
        def reformat(m):
            for x in m["metrics"][0]["expression"]["dialects"]:
                x["expression"] = "count( INCIDENTS.INCIDENT_ID )"
        rc, rep, _ = run("compare", str(FIXTURE), self.exported(reformat))
        self.assertEqual(rc, 0, rep)


class TestSqlSafety(Base):
    def test_rejections(self):
        sql = BATCH.read_text()
        cases = {
            "Q020": sql.replace("FROM_OSSIE_YAML('REVORA_DB.QUALITY'", "FROM_OSSIE_YAML('REVORA_DB.SEMANTICS'"),
            "Q021": sql.replace("  - name: OSSIE_RT_FIXTURE\n", "  - name: SERVICE_HEALTH\n"),
            "Q010": sql + "\nINSERT INTO REVORA_DB.CORE.INCIDENTS SELECT 1;\n",
            "Q006": sql + "\nGRANT USAGE ON DATABASE REVORA_DB TO ROLE PUBLIC;\n",
            "Q001": sql + "\nDROP TABLE REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS;\n",
        }
        for expected, text in cases.items():
            with self.subTest(expected=expected):
                rc, rep, out = run("sql-safety", self.write("b.sql", text))
                self.assertEqual(rc, 1, out)
                self.assertIn(expected, codes(rep))

    def test_semantics_import_allowed_only_when_explicit(self):
        text = BATCH.read_text().replace("FROM_OSSIE_YAML('REVORA_DB.QUALITY'", "FROM_OSSIE_YAML('REVORA_DB.SEMANTICS'")
        rc, _, _ = run("sql-safety", self.write("b.sql", text),
                       "--allow-import-target", "REVORA_DB.SEMANTICS", "--allow-model", "OSSIE_RT_FIXTURE",
                       "--allow-model", "OSSIE_RT_FIXTURE_GEN2")
        self.assertEqual(rc, 0)


class TestResults(Base):
    def log(self, statuses: dict[str, str]) -> str:
        lines = ["RUN_AT,BATCH_VERSION,TEST_ID,TEST_NAME,STATUS,DETAIL"]
        for i, (t, s) in enumerate(statuses.items()):
            lines.append(f"2026-12-10 10:{i:02d}:00,002-r2,{t},name {t},{s},d")
        return self.write("log.csv", "\n".join(lines) + "\n")

    def test_all_pass_is_verified(self):
        rc, rep, _ = run("results", self.log({f"T{i:02d}": "PASS" for i in range(11)}))
        self.assertEqual(rc, 0)
        self.assertEqual(rep["details"]["verdict"], "ROUND-TRIP VERIFIED")

    def test_gen2_failure_is_not_verified(self):
        st = {f"T{i:02d}": "PASS" for i in range(11)}; st["T09"] = "FAIL"
        rc, rep, _ = run("results", self.log(st))
        self.assertEqual(rc, 1)
        self.assertEqual(rep["details"]["verdict"], "NOT VERIFIED")

    def test_missing_tests_are_not_verified(self):
        rc, rep, _ = run("results", self.log({f"T{i:02d}": "PASS" for i in range(8)}))
        self.assertEqual(rc, 1)
        self.assertEqual(rep["details"]["passed"], 8)

    def test_latest_result_wins(self):
        path = self.log({f"T{i:02d}": "PASS" for i in range(11)})
        Path(path).write_text(Path(path).read_text() + "2026-12-10 11:00:00,002-r2,T05,retry,FAIL,d\n")
        rc, rep, _ = run("results", path)
        self.assertEqual(rc, 1)


class TestToolErrors(Base):
    def test_missing_input_is_exit_2(self):
        rc, rep, _ = run("validate", str(self.dir / "missing.yaml"))
        self.assertEqual(rc, 2)
        self.assertEqual(rep["status"], "error")


if __name__ == "__main__":
    unittest.main()


class TestDuplicateModels(Base):
    def doc_with_case_duplicate(self) -> dict:
        doc = copy.deepcopy(self.model)
        twin = copy.deepcopy(self.m(doc))
        twin["name"] = str(twin["name"]).swapcase()
        twin["metrics"] = twin["metrics"][:1]
        doc["semantic_model"].append(twin)
        return doc

    def test_validate_rejects_model_names_differing_only_in_case(self):
        code, rep, _ = run("validate", self.write("dup.yaml", self.doc_with_case_duplicate()))
        self.assertEqual(code, 1)
        self.assertIn("V003", codes(rep))
        self.assertEqual([f["path"] for f in rep["findings"] if f["code"] == "V003"], ["semantic_model/1"])

    def test_compare_refuses_to_pair_duplicate_models_instead_of_reporting_false_losses(self):
        b = self.write("dup.yaml", self.doc_with_case_duplicate())
        code, rep, _ = run("compare", str(FIXTURE), b)
        self.assertEqual(code, 1)
        self.assertEqual(codes(rep), {"C002"})  # no spurious C012 "metric missing" findings

    def test_distinct_model_names_still_validate(self):
        doc = copy.deepcopy(self.model)
        twin = copy.deepcopy(self.m(doc))
        twin["name"] = str(twin["name"]) + "_copy"
        doc["semantic_model"].append(twin)
        code, rep, _ = run("validate", self.write("two.yaml", doc))
        self.assertNotIn("V003", codes(rep))
