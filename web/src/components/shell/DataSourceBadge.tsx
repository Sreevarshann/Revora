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
    dot = "bg-accent-fill"; // live data: the one accent, like the "Live · Snowflake" chip
    label = "Live";
    detail = ["Snowflake", data.snowflake?.role, data.snowflake?.warehouse].filter(Boolean).join(" · ");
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
    <div className="flex h-8 items-center gap-2 rounded-[8px] px-2 text-[14px]" title={detail ? `${label} · ${detail}` : label} role="status">
      <span aria-hidden className="relative flex size-2">
        {dot === "bg-verified-fill" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-verified-fill opacity-50 motion-reduce:hidden" />}
        <span className={`relative inline-flex size-2 rounded-full ${dot}`} />
      </span>
      <span className="sr-only whitespace-nowrap sm:not-sr-only sm:font-medium sm:text-body">
        {label}
        {label === "Live" && <span className="sr-only"> · Snowflake</span>}
      </span>
    </div>
  );
}
