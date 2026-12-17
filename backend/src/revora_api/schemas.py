"""Typed response contracts (these drive the OpenAPI document and the frontend types)."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class ErrorBody(BaseModel):
    code: str
    message: str
    request_id: str | None = None
    details: dict[str, Any] = Field(default_factory=dict)


class ErrorResponse(BaseModel):
    error: ErrorBody


class Provenance(BaseModel):
    source: Literal["snowflake", "fixture"]
    generated_at: str
    objects: list[str]
    truncated: bool = False
    notes: list[str] = Field(default_factory=list)
    # Snowflake query ids of the statements behind this response (empty for the fixture).
    query_ids: list[str] = Field(default_factory=list)


class Finding(BaseModel):
    code: str
    severity: str
    message: str
    subject: str | None = None


# ------------------------------------------------------------------ system
class Liveness(BaseModel):
    status: Literal["ok"]
    service: str
    version: str


class Readiness(BaseModel):
    status: Literal["ok", "unavailable", "not_configured"]
    data_source: str
    detail: str | None = None
    missing_settings: list[str] = Field(default_factory=list)
    snowflake: dict[str, Any] | None = None


class SystemInfo(BaseModel):
    service: str
    version: str
    env: str
    data_source: str
    snowflake_configured: bool
    missing_settings: list[str]
    limits: dict[str, int]
    capabilities: dict[str, str]


class WhoAmI(BaseModel):
    subject: str
    display_name: str | None
    method: Literal["oidc", "development", "anonymous"]
    roles: list[str]
    highest_role: str | None
    auth_mode: Literal["disabled", "oidc"]
    expires_at: int | None


class ContractColumn(BaseModel):
    column: str
    status: Literal["verified", "present", "missing", "resolved"]


class ContractTable(BaseModel):
    table: str
    present: bool
    columns: list[str]
    verified_columns: list[str]
    missing_verified: list[str]
    resolved: dict[str, str]
    errors: list[str]


class ContractReport(BaseModel):
    data_source: str
    tables: list[ContractTable]
    note: str


# ------------------------------------------------------------------ ontology
class OntologyClassOut(BaseModel):
    name: str
    iri: str
    label: str
    comment: str | None
    parents: list[str]
    children: list[str]
    ancestors: list[str]
    descendants: list[str]
    source_table: str | None
    direct_instances: int | None
    total_instances: int | None


class OntologyPropertyOut(BaseModel):
    name: str
    iri: str
    label: str
    domain: str | None
    range: str | None
    inverse_of: str | None
    transitive: bool
    relationship_codes: list[str]


class OntologyDatatypePropertyOut(BaseModel):
    name: str
    iri: str
    label: str
    comment: str | None
    domain: str | None
    range: str | None


class OntologyOut(BaseModel):
    classes: list[OntologyClassOut]
    properties: list[OntologyPropertyOut]
    datatype_properties: list[OntologyDatatypePropertyOut] = []
    roots: list[str]
    triple_count: int
    findings: list[Finding]
    reasoning: str
    instance_counts_provenance: Provenance | None


class RelationshipTypeOut(BaseModel):
    relationship: str
    property: str | None
    label: str
    count: int
    conforming: int
    nonconforming: int
    evidence_kinds: list[str]
    endpoint_classes: list[str]


class RelationshipTypesOut(BaseModel):
    relationship_types: list[RelationshipTypeOut]
    provenance: Provenance


# ------------------------------------------------------------------ graph
class EvidenceOut(BaseModel):
    kind: str
    source: str
    detail: str | None = None


class NodeOut(BaseModel):
    id: str
    class_name: str
    entity_id: str
    label: str
    ancestors: list[str]
    attributes: dict[str, Any]
    source_table: str
    degree: int
    hops: int | None = None
    via: list[str] | None = None


class EdgeOut(BaseModel):
    id: str
    source: str
    target: str
    relationship: str
    property: str | None
    label: str
    evidence: list[EvidenceOut]
    conforms: bool | None


class GraphOut(BaseModel):
    nodes: list[NodeOut]
    edges: list[EdgeOut]
    findings: list[Finding]
    provenance: Provenance
    truncated: bool = False
    root: str | None = None


class EntityDetailOut(BaseModel):
    node: NodeOut
    edges: list[EdgeOut]
    neighbours: list[NodeOut]
    provenance: Provenance


class PathStep(BaseModel):
    edge_id: str
    from_: str = Field(alias="from")
    to: str
    forward: bool
    statement: str
    evidence: list[EvidenceOut]

    model_config = {"populate_by_name": True}


class PathOut(BaseModel):
    found: bool
    source: str
    target: str
    max_depth: int
    directed: bool
    steps: list[PathStep]
    nodes: list[NodeOut]
    edges: list[EdgeOut]
    provenance: Provenance


# ------------------------------------------------------------------ incidents
class IncidentOut(BaseModel):
    incident_id: str
    application_id: str | None
    severity: str | None
    status: str | None
    opened_at: str | None
    unresolved: bool


class IncidentListOut(BaseModel):
    incidents: list[IncidentOut]
    truncated: bool
    provenance: Provenance


class IncidentSummaryOut(BaseModel):
    metrics: dict[str, int]
    definitions: dict[str, str]
    semantic_model: str
    computed_by: str
    # "core_sql": the V2 metric expressions run directly on CORE.INCIDENTS (or the fixture).
    computation: Literal["core_sql", "fixture"] = "core_sql"
    provenance: Provenance


class MetricReconciliation(BaseModel):
    core_metrics: dict[str, int]
    core_query_id: str | None
    equal: bool
    differences: dict[str, list[int]]


class NativeMetricsOut(BaseModel):
    """SERVICE_HEALTH_V2 evaluated by Snowflake through the promoted semantic view."""

    metrics: dict[str, int]
    computation: Literal["snowflake_semantic_view"] = "snowflake_semantic_view"
    semantic_view: str
    statement: str
    query_id: str | None
    reconciliation: MetricReconciliation
    provenance: Provenance


# ------------------------------------------------------------------ semantic
class ValidationSummary(BaseModel):
    status: str
    error_count: int
    warning_count: int


class ModelSummaryItem(BaseModel):
    name: str | None
    description: str | None
    datasets: int
    fields: int
    relationships: int
    metrics: int
    dialects: list[str]
    has_custom_extensions: bool


class ModelEntryOut(BaseModel):
    id: str
    origin: str
    location: str
    revision: str | None
    sha256: str
    ossie_version: str | None
    models: list[ModelSummaryItem]
    validation: ValidationSummary | None = None


class ModelLibraryOut(BaseModel):
    models: list[ModelEntryOut]
    registry_status: str
    notes: list[str]


class ValidationOut(BaseModel):
    status: str
    error_count: int
    warning_count: int
    findings: list[dict[str, Any]]
    details: dict[str, Any]
    tool_version: str
    ossie_version: str


class ModelDetailOut(ModelEntryOut):
    yaml: str
    document: dict[str, Any]
    validation_report: ValidationOut


class ValidateRequest(BaseModel):
    yaml: str = Field(max_length=262_144)


class CompareRequest(BaseModel):
    a_id: str | None = None
    b_id: str | None = None
    a_yaml: str | None = Field(default=None, max_length=262_144)
    b_yaml: str | None = Field(default=None, max_length=262_144)
    mode: Literal["version", "export"] = "version"


class ChangeOut(BaseModel):
    kind: str
    object_type: str
    path: str
    message: str
    a: Any = None
    b: Any = None
    compatibility: Literal["breaking", "additive", "compatible", "review"] = Field(
        description="Effect on consumers: breaking (gone or changed meaning), additive, compatible "
        "(formatting/documentation), or review (uninterpreted keys or extensions)"
    )
    affects_metrics: list[str] = Field(
        default_factory=list,
        description="Base-model metrics whose definition reads the changed object (lineage as written; not executed)",
    )


class ModelPairDiff(BaseModel):
    a_model: str | None
    b_model: str | None
    changes: list[ChangeOut]
    counts: dict[str, int]
    compatibility: dict[str, int] = Field(default_factory=dict, description="Changes per compatibility level")


class ProposalRequest(BaseModel):
    base_id: str = Field(max_length=300, description="A library model id, or a proposal id (prop_…) to build on")
    yaml: str = Field(max_length=262_144)
    message: str = Field(default="", max_length=500, pattern=r"^[^\x00-\x08\x0b-\x1f\x7f]*$")
    base_sha256: str | None = Field(
        default=None,
        pattern=r"^[0-9a-f]{64}$",
        description="SHA-256 of the base text the edit started from. If the base has changed since, "
        "the proposal is refused with 409 BASE_CHANGED instead of recording a parent the editor never saw.",
    )


class ProposalOut(BaseModel):
    id: str
    root_model_id: str
    parent_id: str
    parent_sha256: str
    sha256: str
    generation: int
    author: str
    message: str
    created_at: datetime
    validation: ValidationSummary
    created: bool = Field(description="False when an identical proposal on the same parent already existed")
    storage: str = Field(description="Where proposals live: process memory (lost on restart) or a local log")


class ReviewRequest(BaseModel):
    decision: Literal["approved", "changes_requested", "rejected"]
    comment: str = Field(default="", max_length=1000, pattern=r"^[^\x00-\x08\x0b-\x1f\x7f]*$")


class ReviewOut(BaseModel):
    proposal_id: str
    decision: str
    comment: str
    reviewer: str
    created_at: datetime


class ReviewHistoryOut(BaseModel):
    proposal_id: str
    reviews: list[ReviewOut]
    # The latest decision, or "pending" when nobody has reviewed the proposal yet.
    state: str


class ProposalDetailOut(ProposalOut):
    yaml: str
    validation_report: ValidationOut


class ProposalHistoryOut(BaseModel):
    root_model_id: str | None
    proposals: list[ProposalOut]
    capacity: int
    used: int
    storage: str


class ProposalDiffOut(BaseModel):
    proposal_id: str
    parent_id: str
    identical_text: bool
    pairs: list[ModelPairDiff]
    unpaired_parent: list[str]
    unpaired_proposal: list[str]
    totals: dict[str, int]


class CompareOut(BaseModel):
    a: str
    b: str
    mode: str
    identical_text: bool
    pairs: list[ModelPairDiff]
    unpaired_a: list[str]
    unpaired_b: list[str]
    validator: ValidationOut
    equivalent: bool | None


class SemanticViewOut(BaseModel):
    database: str | None
    schema_name: str | None
    name: str
    created_on: str | None
    comment: str | None
    protected: bool


class SemanticViewsOut(BaseModel):
    views: list[SemanticViewOut]
    provenance: Provenance


class SemanticViewDetailOut(BaseModel):
    view: SemanticViewOut
    objects: list[dict[str, Any]]
    metrics: list[dict[str, Any]]
    provenance: Provenance


class RoundTripTest(BaseModel):
    test_id: str
    stage: str
    name: str
    status: str
    detail: str | None


class RoundTripOut(BaseModel):
    batch_version: str
    evidence_origin: str | None
    note: str | None
    tests: list[RoundTripTest]
    passed: int
    total: int
    verdict: str
    scope: str
    known_incompatibilities: list[str]
    source_model_id: str | None


# ------------------------------------------------------------------ intelligence
class EntityRef(BaseModel):
    id: str
    class_name: str
    label: str
    depth: int | None = None


class InsightPath(BaseModel):
    purpose: str
    steps: list[PathStep]


class InsightBase(BaseModel):
    subject: EntityRef
    paths: list[InsightPath]
    calculation: list[str]
    semantic_metric: str
    data_gaps: list[str] = Field(
        default_factory=list, description="Missing inputs and how they were treated; never silently scored"
    )
    provenance: Provenance


class IncidentImpactOut(InsightBase):
    facts: dict[str, Any]
    affected_applications: list[EntityRef]
    related_resources: list[EntityRef]
    owning_departments: list[EntityRef]
    dependent_applications: list[EntityRef]


class AppIncident(EntityRef):
    severity: str | None
    status: str | None
    unresolved: bool


class AppResource(EntityRef):
    attributes: dict[str, Any]


class ApplicationHealthOut(InsightBase):
    metrics: dict[str, int]
    incidents: list[AppIncident]
    resources: list[AppResource]
    owning_departments: list[EntityRef]
    depends_on: list[EntityRef]
    dependents: list[EntityRef]


class DeptApplication(EntityRef):
    incidents: int
    unresolved: int
    unresolved_critical: int


class CriticalResource(EntityRef):
    reason: str


class DepartmentExposureOut(InsightBase):
    metrics: dict[str, int]
    applications: list[DeptApplication]
    resources: list[EntityRef]
    critical_resources: list[CriticalResource]


class ShaclResultOut(BaseModel):
    node_id: str | None = Field(description="Entity graph node id, when the focus node is an entity")
    focus_node: str
    path: str | None = Field(description="SHACL property path, e.g. `rev:ownedBy | ^rev:owns`")
    message: str
    severity: str = Field(description="violation | warning | info")
    shape: str | None
    constraint: str | None
    value: str | None


class ShaclReportOut(BaseModel):
    conforms: bool = Field(description="True when there are no violations (warnings are allowed)")
    violations: int
    warnings: int
    results: list[ShaclResultOut]
    total_results: int = Field(description="Results before the response cap; counts above always cover all of them")
    truncated: bool
    focus_nodes: int
    data_triples: int
    node_shapes: int
    shapes_source: str
    engine: str
    method: str
    provenance: Provenance


class TripleOut(BaseModel):
    subject: str = Field(description="Prefixed name, e.g. `data:Application/APP001`")
    predicate: str
    object: str = Field(description="Prefixed name for an IRI, a quoted literal otherwise")
    object_kind: str = Field(description="iri | literal")


class EntityTriplesOut(BaseModel):
    entity: str
    iri: str
    label: str
    class_name: str
    triples: list[TripleOut] = Field(description="Triples whose subject or object is this entity")
    turtle: str = Field(description="The same triples as Turtle")
    graph_triples: int = Field(description="Triples in the whole RDF view of the entity graph")
    method: str
    provenance: Provenance


class ShaclScenarioOut(BaseModel):
    id: str
    title: str
    description: str
    target_class: str
    expected_shape: str


class ShaclExperimentRequest(BaseModel):
    scenario: str = Field(max_length=64, description="A scenario id from GET /api/v1/ontology/shacl/scenarios")


class ShaclExperimentOut(BaseModel):
    scenario: ShaclScenarioOut
    target: str = Field(description="Entity graph node id the change was applied to")
    target_label: str
    removed: list[TripleOut]
    added: list[TripleOut]
    report: ShaclReportOut = Field(description="pySHACL's report on the changed copy")
    note: str


class BridgeColumnOut(BaseModel):
    predicate: str
    column: str
    datatype: str | None
    status: str = Field(description="verified | candidate | unknown, against the data contract")


class BridgeRelationOut(BaseModel):
    property: str
    target_class: str | None
    triples_map: str
    source: str = Field(description="foreign_key | relationship_table")
    columns: list[str]
    column_status: list[str]
    codes: list[str] = Field(description="Relationship codes the SQL filter accepts (relationship_table only)")


class BridgeFieldOut(BaseModel):
    name: str
    expression: str
    is_time: bool
    column: str | None = Field(description="Source column, when the expression is a bare column")
    predicate: str | None = Field(description="Ontology predicate mapped from that column by R2RML")


class BridgeOssieOut(BaseModel):
    model_id: str
    location: str
    model: str
    dataset: str
    source: str
    fields: list[BridgeFieldOut]
    metrics: list[str]


class BridgeClassOut(BaseModel):
    class_name: str
    label: str
    ancestors: list[str]
    triples_map: str
    table: str | None
    subject_template: str
    attributes: list[BridgeColumnOut]
    relationships: list[BridgeRelationOut]
    ossie: list[BridgeOssieOut]
    findings: list[Finding]


class BridgeOut(BaseModel):
    conforms: bool = Field(description="True when the mapping has no errors (warnings allowed)")
    mapping_source: str
    triples_maps: int
    columns: dict[str, int] = Field(description="Distinct mapped columns by contract status")
    classes: list[BridgeClassOut]
    findings: list[Finding]
    method: str


class InferenceOut(BaseModel):
    subject: str
    predicate: str
    object: str
    rule: str
    rule_description: str
    premises: list[list[str]]
    asserted_basis: list[list[str]] = Field(description="The asserted data facts this inference ultimately rests on")
    explanation: dict[str, Any] = Field(description="Proof tree from this fact down to asserted facts")


class InconsistencyOut(BaseModel):
    rule: str
    subject: str
    classes: list[str]
    message: str
    explanation: list[dict[str, Any]]


class InferencesOut(BaseModel):
    profile: str
    rules: dict[str, str]
    asserted_facts: int
    inferred_facts: int
    schema_axioms_used: int
    by_rule: dict[str, int]
    inconsistencies: list[InconsistencyOut]
    complete: bool
    stopped_by: str | None
    rounds: int
    duration_ms: float
    limits: dict[str, float]
    entity: str | None
    total_matching: int
    items: list[InferenceOut]
    truncated: bool
    provenance: Provenance


class QualityCheckOut(BaseModel):
    code: str
    table: str
    severity: str
    description: str
    passed: bool
    checked: int
    failed: int
    samples: list[str] = Field(description="Up to 5 failing ids or row numbers")


class QualityOut(BaseModel):
    passed: bool = Field(description="True when no error-severity check failed")
    errors: int
    warnings: int
    rows: dict[str, int]
    checks: list[QualityCheckOut]
    catalogue: dict[str, str]
    provenance: Provenance


DryRunTable = Literal["DEPARTMENTS", "APPLICATIONS", "CLOUD_RESOURCES", "INCIDENTS", "ENTITY_RELATIONSHIPS"]


class DryRunRequest(BaseModel):
    table: DryRunTable
    format: Literal["csv", "json"]
    content: str = Field(max_length=1_000_000)


class DryRunOut(BaseModel):
    table: str
    format: str
    rows_received: int
    would_insert: int
    would_update: int
    rejected: int
    rejected_rows: list[int] = Field(description="1-based row numbers with an error, first 100")
    errors: int
    warnings: int
    checks: list[QualityCheckOut]
    reference_source: str | None = Field(description="Where existence checks got their ids; null if unavailable")
    written: Literal[False] = Field(description="Always false: a dry run never writes")
    notes: list[str]


class AiStatusOut(BaseModel):
    provider: str
    available: bool
    reason: str
    tools: int
    policy: list[str]


class AiToolOut(BaseModel):
    name: str
    description: str
    min_role: str
    read_only: bool
    arguments: dict[str, Any] = Field(description="JSON Schema of the tool arguments")


class AiToolCallRequest(BaseModel):
    arguments: dict[str, Any] = Field(default_factory=dict, max_length=20)


class AiToolResultOut(BaseModel):
    tool: str
    notice: str
    untrusted_data: Any = Field(description="Tool output, treated as data; null when it exceeded the size cap")
    truncated: bool
    bytes: int
    signals: dict[str, list[str]] = Field(description="Instruction-like text found, by kind, with JSON paths")
