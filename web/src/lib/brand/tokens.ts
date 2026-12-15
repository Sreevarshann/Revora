import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Reads colour tokens from app/globals.css, so build-time images (which cannot use CSS
 *  variables) stay on the same palette as the UI. Server and build use only. */
export function cssTokens(scheme: "light" | "dark"): Record<string, string> {
  const css = readFileSync(join(process.cwd(), "src", "app", "globals.css"), "utf8");
  const selector = scheme === "light" ? ":root" : ':root[data-theme="dark"]';
  const block = [...css.matchAll(/(:root(?:\[data-theme="dark"\])?)\s*\{([^}]*)\}/g)].find((b) => b[1] === selector);
  if (!block) throw new Error(`globals.css has no ${scheme} token block`);
  return Object.fromEntries([...block[2].matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}
