import type { Metadata } from "next";
import { Inter, Inter_Tight, JetBrains_Mono } from "next/font/google";

import { AppShell } from "@/components/shell/AppShell";
import { Providers } from "@/components/shell/Providers";
import { THEME_SCRIPT } from "@/components/shell/ThemeToggle";

import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const interTight = Inter_Tight({ subsets: ["latin"], variable: "--font-inter-tight", weight: ["600"] });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });

const DESCRIPTION = "Enterprise semantic intelligence: ontology graph, Apache Ossie models and Snowflake semantic views.";

export const metadata: Metadata = {
  // Absolute URLs for the social preview; on Vercel without REVORA_SITE_URL, Next.js falls back to the deployment URL.
  ...(process.env.REVORA_SITE_URL ? { metadataBase: new URL(process.env.REVORA_SITE_URL) } : {}),
  title: { default: "Revora", template: "%s · Revora" },
  description: DESCRIPTION,
  applicationName: "Revora",
  openGraph: { type: "website", siteName: "Revora", title: "Revora — Enterprise Semantic Intelligence", description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: "Revora — Enterprise Semantic Intelligence", description: DESCRIPTION },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${interTight.variable} ${mono.variable}`}>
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
