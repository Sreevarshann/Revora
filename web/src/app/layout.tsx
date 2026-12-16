import type { Metadata } from "next";
import { Geist, Geist_Mono, Sora } from "next/font/google";

import { AppShell } from "@/components/shell/AppShell";
import { Providers } from "@/components/shell/Providers";
import { THEME_SCRIPT } from "@/components/shell/ThemeToggle";

import "./globals.css";

// Canvas type system: Geist for UI text, Sora for display headings and figures, Geist Mono for identifiers.
const ui = Geist({ subsets: ["latin"], variable: "--font-ui", display: "swap" });
const display = Sora({ subsets: ["latin"], variable: "--font-display-face", weight: ["500", "600", "700"], display: "swap" });
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-code", display: "swap" });

const DESCRIPTION = "Enterprise ontology and semantic intelligence: RDF/OWL/SHACL knowledge graph, Apache Ossie models and governed Snowflake Semantic Views.";

export const metadata: Metadata = {
  // Absolute URLs for the social preview; on Vercel without REVORA_SITE_URL, Next.js falls back to the deployment URL.
  ...(process.env.REVORA_SITE_URL ? { metadataBase: new URL(process.env.REVORA_SITE_URL) } : {}),
  title: { default: "Revora — Enterprise Ontology & Semantic Intelligence", template: "%s · Revora" },
  description: DESCRIPTION,
  applicationName: "Revora",
  openGraph: { type: "website", siteName: "Revora", title: "Revora — Enterprise Ontology & Semantic Intelligence", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Revora — Enterprise Ontology & Semantic Intelligence", description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${ui.variable} ${display.variable} ${mono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  );
}
