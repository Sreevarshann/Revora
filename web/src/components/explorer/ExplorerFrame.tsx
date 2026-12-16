"use client";

import { useExperience } from "@/lib/experience";

import { Skeleton } from "../ui/primitives";
import { cx } from "../ui/cx";

/** The workspace card the map lives in; shared by the loading skeleton so nothing shifts. */
export const FRAME = "relative overflow-hidden rounded-[20px] border border-hairline bg-panel shadow-[var(--shadow-2)]";
export const FRAME_H = "h-[max(540px,calc(100dvh-150px))] lg:h-[clamp(620px,calc(100dvh-180px),980px)]";

/** Placeholder for the Guided note and the workspace while the graph loads. */
export function ExplorerSkeleton({ label = "Loading the relationship map" }: { label?: string }) {
  const { guided } = useExperience();
  return (
    <div className="space-y-4" role="status" aria-label={label}>
      {guided && (
        <div className="h-[104px] rounded-[14px] bg-accent-soft px-3.5 py-3">
          <Skeleton className="h-3.5 w-40" />
          <Skeleton className="mt-2 h-3 w-full max-w-[720px]" />
          <Skeleton className="mt-1.5 h-3 w-2/3 max-w-[520px]" />
        </div>
      )}
      <div className={cx(FRAME, FRAME_H, "flex flex-col")}>
        <div className="flex items-center gap-2 border-b border-hairline px-3 py-2.5">
          <Skeleton className="h-9 w-52 rounded-full" />
          <Skeleton className="h-9 w-56 rounded-full" />
          <Skeleton className="ml-auto h-9 w-28 rounded-full" />
        </div>
        <div className="rv-canvas grid flex-1 grid-cols-3 gap-16 p-10">
          {[5, 6, 6].map((n, c) => (
            <div key={c} className="space-y-4">
              <Skeleton className="h-3 w-24" />
              {Array.from({ length: n }, (_, i) => <Skeleton key={i} className="h-[52px] w-full max-w-[224px] rounded-[14px]" />)}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
