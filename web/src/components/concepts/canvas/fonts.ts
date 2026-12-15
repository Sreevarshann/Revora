import { Geist, Geist_Mono, Sora } from "next/font/google";

/* Canvas concept type system: Geist for UI, Sora for display numbers, Geist Mono for identifiers. */
export const uiFont = Geist({ subsets: ["latin"], variable: "--cv-font-ui", display: "swap" });
export const displayFont = Sora({ subsets: ["latin"], variable: "--cv-font-display", weight: ["500", "600", "700"], display: "swap" });
export const monoFont = Geist_Mono({ subsets: ["latin"], variable: "--cv-font-mono", display: "swap" });

export const fontVars = `${uiFont.variable} ${displayFont.variable} ${monoFont.variable}`;
