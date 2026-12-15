import { useId } from "react";

/**
 * Revora mark: three ontology nodes (Department hexagon, Application diamond, Incident
 * triangle) on a tile in the signature gradient, joined by relationships. The bright final
 * edge is the product's core gesture: following a relationship to its consequence.
 */
export function RevoraMark({ size = 24, className }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <defs>
        <linearGradient id={`rv-g-${id}`} x1="0" y1="0" x2="24" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0" style={{ stopColor: "var(--indigo)" }} />
          <stop offset="0.6" style={{ stopColor: "var(--magenta)" }} />
          <stop offset="1" style={{ stopColor: "var(--amber)" }} />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="23" height="23" rx="7" fill={`url(#rv-g-${id})`} />
      <path d="M9.6 8.4 13.9 10.3" stroke="white" strokeOpacity="0.6" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M15.4 13 11.3 16.1" stroke="white" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.3 7.3 8.95 9.64H6.25L4.9 7.3 6.25 4.96H8.95Z" fill="none" stroke="white" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M16.6 8.2 19 10.6 16.6 13 14.2 10.6Z" fill="white" />
      <path d="M9.6 14.6 12.2 19.1H7Z" fill="white" />
    </svg>
  );
}

export function RevoraWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <RevoraMark size={compact ? 22 : 24} />
      <span className="font-display text-[16px] font-semibold tracking-[-0.02em] text-ink">Revora</span>
    </span>
  );
}
