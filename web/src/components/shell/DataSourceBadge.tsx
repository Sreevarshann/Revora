"use client";

import { useReadiness } from "@/lib/api/hooks";
import { ApiError } from "@/lib/api/client";

/** Always-visible statement of where the data comes from right now. */
export function DataSourceBadge() {
  const { data, error, isLoading } = useReadiness();
  let dot = "bg-faint";
  let label = "Checking data source…";
  let detail = "";
  if (data?.status === "ok" && data.data_source === "fixture") {
    dot = "bg-warning-fill";
    label = "Fixture data";
    detail = "Synthetic local fixture: not Snowflake";
  } else if (data?.status === "ok") {
    dot = "bg-verified-fill";
    label = "Snowflake · live";
    detail = `${data.snowflake?.role ?? ""} · ${data.snowflake?.warehouse ?? ""}`;
  } else if (error instanceof ApiError) {
    const body = error.status === 503 ? "Snowflake not configured or unavailable" : error.message;
    dot = "bg-danger-fill";
    label = error.code === "BACKEND_UNREACHABLE" ? "Backend offline" : "Data source unavailable";
    detail = body;
  } else if (!isLoading && error) {
    dot = "bg-danger-fill";
    label = "Data source unavailable";
  }
  return (
    <div className="flex items-center gap-2 rounded-full border border-hairline bg-panel px-2.5 py-1 text-[12px]" title={detail} role="status">
      <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
      <span className="font-medium text-ink">{label}</span>
      {detail && <span className="hidden text-muted xl:inline">· {detail}</span>}
    </div>
  );
}
