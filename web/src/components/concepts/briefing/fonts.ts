import { Fraunces, IBM_Plex_Mono, Inter } from "next/font/google";

/** Briefing typography: an optical-size editorial serif, a humanist sans for UI, mono only for identifiers. */
export const serif = Fraunces({ subsets: ["latin"], variable: "--b-font-serif", axes: ["opsz", "SOFT"], display: "swap" });
export const sans = Inter({ subsets: ["latin"], variable: "--b-font-sans", display: "swap" });
export const mono = IBM_Plex_Mono({ subsets: ["latin"], variable: "--b-font-mono", weight: ["400", "500"], display: "swap" });

export const briefingFontVars = `${serif.variable} ${sans.variable} ${mono.variable}`;
