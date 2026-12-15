import { ImageResponse } from "next/og";

import { cssTokens } from "@/lib/brand/tokens";

export const alt = "Revora: enterprise semantic intelligence";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Social preview: the Revora mark, name and a one-line description. Static: no data, no secrets. */
export default function OpengraphImage() {
  const light = cssTokens("light");
  // The mark sits on an ink tile, so it takes the dark scheme's lighter path colour, as in app/icon.svg.
  const PATH = cssTokens("dark").path;
  const INK = light.text;
  const ON_INK = light.bg;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "center", padding: "0 96px", background: light["bg-recessed"], color: INK }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          <svg width="120" height="120" viewBox="0 0 24 24">
            <rect x="0.5" y="0.5" width="23" height="23" rx="6.5" fill={INK} />
            <path d="M9.6 8.4 13.9 10.3" stroke={ON_INK} strokeOpacity="0.55" strokeWidth="1.3" strokeLinecap="round" />
            <path d="M15.4 13 11.3 16.1" stroke={PATH} strokeWidth="1.6" strokeLinecap="round" />
            <path d="M10.3 7.3 8.95 9.64H6.25L4.9 7.3 6.25 4.96H8.95Z" fill="none" stroke={ON_INK} strokeWidth="1.3" strokeLinejoin="round" />
            <path d="M16.6 8.2 19 10.6 16.6 13 14.2 10.6Z" fill={ON_INK} />
            <path d="M9.6 14.6 12.2 19.1H7Z" fill="none" stroke={PATH} strokeWidth="1.4" strokeLinejoin="round" />
          </svg>
          <div style={{ fontSize: 88, fontWeight: 700, letterSpacing: "-0.03em" }}>Revora</div>
        </div>
        <div style={{ marginTop: 40, fontSize: 40, lineHeight: 1.3, color: light["text-body"], maxWidth: 980 }}>
          Enterprise semantic intelligence: an RDF/OWL ontology, Apache Ossie models and governed Snowflake Semantic Views, with evidence for every answer.
        </div>
        <div style={{ marginTop: 36, display: "flex", gap: 16, fontSize: 26, color: light.accent }}>
          <span>Ontology</span><span>·</span><span>Apache Ossie</span><span>·</span><span>Snowflake</span><span>·</span><span>Synthetic data</span>
        </div>
      </div>
    ),
    size,
  );
}
