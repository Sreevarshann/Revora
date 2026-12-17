/**
 * Revora mark: three ontology nodes (Department hexagon, Application diamond, Incident
 * triangle) on a solid ink tile (inverted in dark mode), joined by relationships. The bright final
 * edge is the product's core gesture: following a relationship to its consequence.
 */
export function RevoraMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <rect x="0.5" y="0.5" width="23" height="23" rx="7" style={{ fill: "var(--cta)" }} />
      <path d="M9.6 8.4 13.9 10.3" style={{ stroke: "var(--on-cta)" }} strokeOpacity="0.6" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M15.4 13 11.3 16.1" style={{ stroke: "var(--on-cta)" }} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.3 7.3 8.95 9.64H6.25L4.9 7.3 6.25 4.96H8.95Z" fill="none" style={{ stroke: "var(--on-cta)" }} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M16.6 8.2 19 10.6 16.6 13 14.2 10.6Z" style={{ fill: "var(--on-cta)" }} />
      <path d="M9.6 14.6 12.2 19.1H7Z" style={{ fill: "var(--on-cta)" }} />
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
