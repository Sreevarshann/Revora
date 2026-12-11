/**
 * Revora mark: three ontology nodes (Department hexagon, Application diamond, Incident
 * triangle) on an ink tile, joined by relationships; the last edge is drawn in the path
 * accent, the product's core gesture of following a relationship.
 */
export function RevoraMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden className={className}>
      <rect x="0.5" y="0.5" width="23" height="23" rx="6.5" fill="var(--text)" />
      <path d="M9.6 8.4 13.9 10.3" stroke="var(--bg)" strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M15.4 13 11.3 16.1" stroke="var(--path)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.3 7.3 8.95 9.64H6.25L4.9 7.3 6.25 4.96H8.95Z" fill="none" stroke="var(--bg)" strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M16.6 8.2 19 10.6 16.6 13 14.2 10.6Z" fill="var(--bg)" />
      <path d="M9.6 14.6 12.2 19.1H7Z" fill="none" stroke="var(--path)" strokeWidth="1.4" strokeLinejoin="round" />
    </svg>
  );
}

export function RevoraWordmark({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      <RevoraMark size={compact ? 22 : 24} />
      <span className="font-display text-[16px] font-semibold tracking-[-0.015em] text-ink">Revora</span>
    </span>
  );
}
