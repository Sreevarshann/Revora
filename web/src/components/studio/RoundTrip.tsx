"use client";

import { CheckCircle2, Circle, XCircle } from "lucide-react";
import Link from "next/link";

import { useRoundTrip } from "@/lib/api/hooks";

import { Chip, LoadingBlock, PageHeader, Panel } from "../ui/primitives";
import { ErrorState } from "../ui/states";

const STAGES: { key: string; title: string; body: string }[] = [
  { key: "source", title: "Source model", body: "Fixture registered with its SHA-256; synthetic tables seeded." },
  { key: "import_gen1", title: "Gen-1 import", body: "SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML into QUALITY." },
  { key: "export", title: "Export", body: "SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW back to Ossie 0.1.1." },
  { key: "import_gen2", title: "Gen-2 import", body: "The export re-imported as a second view." },
  { key: "baseline", title: "Protection", body: "The reference view SERVICE_HEALTH is untouched." },
];

function Icon({ status }: { status: string }) {
  if (status === "PASS") return <CheckCircle2 size={16} className="text-verified" aria-label="pass" />;
  if (status === "MISSING") return <Circle size={16} className="text-faint" aria-label="missing" />;
  return <XCircle size={16} className="text-danger" aria-label={status.toLowerCase()} />;
}

export function RoundTripLab() {
  const q = useRoundTrip();
  return (
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-8">
      <PageHeader eyebrow="Ossie Studio" title="Round-trip laboratory"
        description="The Apache Ossie metric round trip run in Snowflake (batch 002). The evidence comes from the test log or its capture, never from a local simulation." />
      {q.isLoading && <LoadingBlock rows={6} />}
      {q.error && <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
      {q.data && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Chip tone={q.data.verdict === "ROUND-TRIP VERIFIED" ? "verified" : "warning"} className="text-[13px]">{q.data.verdict}</Chip>
            <span className="tnum text-[14px] text-ink">{q.data.passed}/{q.data.total} tests passed · batch {q.data.batch_version}</span>
          </div>
          <div className="rounded-[10px] border border-hairline bg-recessed p-3 text-[12.5px]">
            <p className="text-body"><span className="font-medium text-ink">Evidence origin:</span> <span className="font-mono">{q.data.evidence_origin ?? "none"}</span></p>
            {q.data.note && <p className="mt-1 text-muted">{q.data.note}</p>}
            <p className="mt-1 text-muted">{q.data.scope}</p>
          </div>
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:grid-cols-5" aria-label="Round-trip stages">
            {STAGES.map((s, i) => {
              const tests = q.data!.tests.filter((t) => t.stage === s.key);
              const ok = tests.length > 0 && tests.every((t) => t.status === "PASS");
              return (
                <li key={s.key} className={`rounded-[10px] border p-3 ${ok ? "border-verified/40 bg-verified-soft/40" : "border-hairline bg-panel"}`}>
                  <p className="tnum text-[11px] text-muted">Stage {i + 1}</p>
                  <p className="text-[13px] font-semibold text-ink">{s.title}</p>
                  <p className="mt-1 text-[11.5px] text-muted">{s.body}</p>
                  <ul className="mt-2 space-y-1">
                    {tests.map((t) => (
                      <li key={t.test_id} className="flex items-center gap-1.5 text-[12px]"><Icon status={t.status} /><span className="font-mono text-muted">{t.test_id}</span><span className="truncate text-ink" title={t.name}>{t.name}</span></li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
          <Panel title="Test log">
            <table className="w-full text-[12.5px]">
              <thead className="text-left text-[11px] uppercase tracking-[0.06em] text-muted"><tr><th className="pb-1 pr-3">Test</th><th className="pr-3">Name</th><th className="pr-3">Status</th><th>Detail</th></tr></thead>
              <tbody>
                {q.data.tests.map((t) => (
                  <tr key={t.test_id} className="border-t border-hairline align-top">
                    <td className="py-1.5 pr-3 font-mono">{t.test_id}</td>
                    <td className="py-1.5 pr-3 text-ink">{t.name}</td>
                    <td className="py-1.5 pr-3"><Chip tone={t.status === "PASS" ? "verified" : t.status === "MISSING" ? "neutral" : "danger"}>{t.status}</Chip></td>
                    <td className="py-1.5 text-body">{t.detail ?? <span className="text-faint">–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <Panel title="Known incompatibilities and limits">
            <ul className="list-disc space-y-1 pl-5 text-[12.5px] text-body">
              {q.data.known_incompatibilities.map((k) => <li key={k}>{k}</li>)}
            </ul>
          </Panel>
          {q.data.source_model_id && (
            <Link href={`/studio?model=${encodeURIComponent(q.data.source_model_id)}`} className="inline-block text-[13px] font-medium text-accent hover:underline">
              Inspect the source model →
            </Link>
          )}
        </>
      )}
    </div>
  );
}
