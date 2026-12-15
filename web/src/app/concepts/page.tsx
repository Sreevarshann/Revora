import Link from "next/link";

export const metadata = { title: "Design concepts" };

const CONCEPTS = [
  { href: "/concepts/observatory", name: "A · Observatory", line: "Cinematic and dark. The ontology is a living constellation you fly through; glass panels tell the story around it." },
  { href: "/concepts/briefing", name: "B · Briefing", line: "Editorial and calm. An executive intelligence briefing with serif storytelling, where every number has a sentence and a source." },
  { href: "/concepts/canvas", name: "C · Canvas", line: "Bright and spatial. A command-first canvas of live tiles that expand into focus, with an ontology lens you can pivot." },
];

/** Index of the three redesign prototypes. Each runs on the same live API as the product. */
export default function ConceptsIndex() {
  return (
    <main className="mx-auto max-w-[760px] px-6 py-16">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Revora redesign · prototypes</p>
      <h1 className="mt-2 font-display text-[34px] font-semibold text-ink">Three directions</h1>
      <p className="mt-2 text-body">Same live data, same API, same security. Only the experience differs.</p>
      <ul className="mt-8 space-y-3">
        {CONCEPTS.map((c) => (
          <li key={c.href}>
            <Link href={c.href} className="block rounded-[12px] border border-hairline bg-panel p-5 hover:bg-recessed">
              <span className="text-[17px] font-semibold text-ink">{c.name}</span>
              <span className="mt-1 block text-[14px] text-body">{c.line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
