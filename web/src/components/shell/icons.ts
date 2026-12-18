import {
  ArrowLeftRight,
  Boxes,
  Cable,
  Database,
  FlaskConical,
  GitCompareArrows,
  House,
  Network,
  Radar,
  Repeat2,
  Route,
  Server,
  ShieldCheck,
  Sigma,
  Waypoints,
  type LucideIcon,
} from "lucide-react";

import type { AreaId } from "@/lib/nav";

export const AREA_ICONS: Record<AreaId, LucideIcon> = {
  overview: House,
  ontology: Network,
  studio: Boxes,
  snowflake: Database,
  governance: ShieldCheck,
};

/** One icon per page, from the single lucide family; shared by the sidebar and the command palette. */
export const PAGE_ICONS: Record<string, LucideIcon> = {
  "/": House,
  "/ontology": FlaskConical,
  "/explorer": Waypoints,
  "/intelligence": Radar,
  "/studio": Boxes,
  "/studio/compare": GitCompareArrows,
  "/studio/roundtrip": Repeat2,
  "/studio/interop": ArrowLeftRight,
  "/snowflake": Route,
  "/semantic-views": Sigma,
  "/bridge": Cable,
  "/governance": ShieldCheck,
  "/system": Server,
};
