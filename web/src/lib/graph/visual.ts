/**
 * Visual encoding per ontology class. Shape and a text label carry the class
 * (colour is never the only signal), per docs/DESIGN_SYSTEM.md.
 */
export type Shape = "hexagon" | "diamond" | "square" | "triangle" | "circle";

export const CLASS_VISUAL: Record<string, { shape: Shape; glyph: string; label: string; hue: string }> = {
  Department: { shape: "hexagon", glyph: "⬡", label: "Department", hue: "var(--class-department)" },
  Application: { shape: "diamond", glyph: "◆", label: "Application", hue: "var(--class-application)" },
  CloudResource: { shape: "square", glyph: "■", label: "Cloud resource", hue: "var(--class-resource)" },
  Incident: { shape: "triangle", glyph: "▲", label: "Incident", hue: "var(--class-incident)" },
};

export function visualFor(className: string) {
  return CLASS_VISUAL[className] ?? { shape: "circle" as Shape, glyph: "●", label: className, hue: "var(--class-other)" };
}

export function shapePath(shape: Shape, s: number): string {
  const h = s / 2;
  switch (shape) {
    case "hexagon": {
      const pts = Array.from({ length: 6 }, (_, i) => {
        const a = (Math.PI / 3) * i - Math.PI / 6;
        return `${h + h * Math.cos(a)},${h + h * Math.sin(a)}`;
      });
      return `M${pts.join("L")}Z`;
    }
    case "diamond":
      return `M${h},0L${s},${h}L${h},${s}L0,${h}Z`;
    case "square":
      return `M2,2H${s - 2}V${s - 2}H2Z`;
    case "triangle":
      return `M${h},1L${s - 1},${s - 2}H1Z`;
    default:
      return `M${h},0A${h},${h} 0 1,1 ${h - 0.01},0Z`;
  }
}

type Attributed = { label: string; class_name: string; entity_id?: string; attributes: Record<string, unknown> };

const str = (n: Attributed, k: string): string | null => {
  const v = n.attributes[k];
  return v === null || v === undefined || v === "" ? null : String(v);
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();

/** The most readable name for an entity: an incident's title when the label is only its id. */
export function displayName(n: Attributed): string {
  if (n.class_name === "Incident") return str(n, "INCIDENT_TITLE") ?? str(n, "TITLE") ?? n.label;
  return n.label;
}

/** A short second line built from real attributes only; null when there is nothing to add. */
export function subtitle(n: Attributed): string | null {
  switch (n.class_name) {
    case "Application": {
      const c = str(n, "CRITICALITY");
      return c ? `${cap(c)} criticality` : null;
    }
    case "CloudResource": {
      const t = str(n, "RESOURCE_TYPE");
      const s = str(n, "STATUS");
      const parts = [t && cap(t), s && !["ACTIVE", "RUNNING", "HEALTHY"].includes(s.toUpperCase()) ? s.toLowerCase() : null].filter(Boolean);
      return parts.length ? parts.join(" · ") : null;
    }
    case "Incident": {
      const parts = [str(n, "SEVERITY") && cap(str(n, "SEVERITY")!), str(n, "STATUS")?.toLowerCase()].filter(Boolean) as string[];
      if (displayName(n) !== n.label) parts.unshift(n.label);
      return parts.length ? parts.join(" · ") : null;
    }
    case "Department":
      return str(n, "BUSINESS_UNIT");
    default:
      return null;
  }
}
