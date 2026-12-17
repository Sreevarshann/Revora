"use client";

/**
 * Optional, non-blocking guided tour. It never covers the page with a modal: a small coach
 * card sits in a corner while the visitor keeps using the product, and each step navigates to
 * the real page and points at the live element it explains (elements marked `data-tour`).
 * The investigation uses the most severe open incident returned by the API, not a scripted one.
 */
import { ArrowLeft, ArrowRight, Compass, RotateCcw, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

import { useIncidents } from "@/lib/api/hooks";
import type { IncidentList } from "@/lib/api/types";

import { useMotionPresets } from "../ui/canvas";
import { cx } from "../ui/cx";

const DONE_KEY = "revora.tour";
const STEP_KEY = "revora.tour.step";

/* ── Store: active step (session) and whether the visitor has seen the tour (local) ── */

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
function readStep(): number {
  try {
    const v = sessionStorage.getItem(STEP_KEY);
    return v === null ? -1 : Number(v);
  } catch {
    return -1;
  }
}
function readSeen(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) !== null;
  } catch {
    return true;
  }
}
function setStep(n: number) {
  try {
    if (n < 0) sessionStorage.removeItem(STEP_KEY);
    else sessionStorage.setItem(STEP_KEY, String(n));
  } catch {
    /* tour still works for this page */
  }
  emit();
}
function markSeen(how: "done" | "skipped") {
  try {
    localStorage.setItem(DONE_KEY, how);
  } catch {
    /* ignore */
  }
  emit();
}

function skipTour() {
  markSeen("skipped");
  setStep(-1);
}

/** Starts (or restarts) the tour from the welcome step. */
export function startTour() {
  setStep(0);
}

/* ── Steps ─────────────────────────────────────────────────────────────── */

type Incident = IncidentList["incidents"][number];
const RANK: Record<string, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 };

function pickIncident(list: Incident[] | undefined): Incident | null {
  const open = (list ?? []).filter((i) => i.unresolved);
  if (!open.length) return null;
  return [...open].sort(
    (a, b) => (RANK[(a.severity ?? "").toUpperCase()] ?? 9) - (RANK[(b.severity ?? "").toUpperCase()] ?? 9) || String(a.opened_at).localeCompare(String(b.opened_at)),
  )[0];
}

interface Step {
  stage: string;
  title: string;
  body: ReactNode;
  href?: string;
  target?: string;
}

function buildSteps(inc: Incident | null): Step[] {
  const incId = inc ? `Incident:${inc.incident_id}` : null;
  const sev = inc?.severity ? inc.severity.toLowerCase() : "";
  return [
    {
      stage: "Welcome",
      title: "Revora shows how enterprise data gets one shared meaning",
      body: (
        <>
          <p>
            Revora demonstrates three technologies working together: an enterprise <strong>ontology</strong> that models the business, <strong>Apache Ossie</strong>{" "}
            semantic models that define its metrics, and <strong>Snowflake Semantic Views</strong> that answer from those definitions.
          </p>
          <p className="mt-2">The example data is a synthetic IT-operations estate read live from Snowflake. This tour takes about two minutes.</p>
        </>
      ),
    },
    {
      stage: "1 · Discover",
      title: "One live dataset, three technologies",
      body: <p>The overview summarises the live data in plain language and shows how the ontology, the Ossie models and Snowflake fit together.</p>,
      href: "/",
      target: "posture",
    },
    {
      stage: "2 · Model",
      title: "How is the business modelled?",
      body: (
        <p>
          The Ontology Lab teaches the model by letting you use it: classes and inheritance, relationships, RDF triples, OWL reasoning and SHACL rules, each on
          real records with the evidence one click away.
        </p>
      ),
      href: "/ontology",
      target: "lab",
    },
    {
      stage: "3 · Investigate",
      title: inc ? `What does ${inc.incident_id} affect?` : "What does an incident affect?",
      body: inc ? (
        <p>
          {inc.incident_id} is a {sev} incident that is still {String(inc.status ?? "open").toLowerCase()}. Because the data is connected by the ontology,
          Revora can follow it to the affected application, its servers and the department that owns it, with the data row behind every step.
        </p>
      ) : (
        <p>Pick any incident to follow its impact through the business. There are no open incidents right now.</p>
      ),
      href: incId ? `/intelligence?entity=${encodeURIComponent(incId)}` : "/intelligence",
      target: "impact",
    },
    {
      stage: "4 · Define",
      title: "How are the metrics defined?",
      body: (
        <p>
          Numbers such as “critical incidents still open” are defined once, in a semantic model written in the Apache Ossie standard. Ossie Studio validates
          the models, compares versions and checks that a model survives the trip into Snowflake and back.
        </p>
      ),
      href: "/studio",
      target: "models",
    },
    {
      stage: "5 · Govern",
      title: "Does Snowflake agree?",
      body: (
        <p>
          Snowflake answers every governed metric from its native Semantic View, and Revora computes the same metric directly from the source tables. The
          two answers are compared, alongside data-quality and rule checks on the same live data.
        </p>
      ),
      href: "/governance",
      target: "reconciliation",
    },
    {
      stage: "Done",
      title: "You’re ready to explore",
      body: (
        <p>
          Use <strong>Guided</strong> mode for plain-English explanations, or switch to <strong>Expert</strong> for ontology classes, YAML, SQL and query evidence. Press <kbd className="rounded border border-hairline bg-recessed px-1 font-mono text-[11px]">⌘K</kbd> to search anything. Restart this tour from the ? button at any time.
        </p>
      ),
    },
  ];
}

/* ── Highlight ring around the live element a step explains ────────────── */

function useTargetRect(target: string | undefined, pathname: string) {
  const [rect, setRect] = useState<DOMRect | null>(null);
  useEffect(() => {
    let raf = 0;
    if (!target) {
      raf = requestAnimationFrame(() => setRect(null));
      return () => cancelAnimationFrame(raf);
    }
    let tries = 0;
    let scrolled = false;
    const tick = () => {
      const el = document.querySelector<HTMLElement>(`[data-tour="${target}"]`);
      if (el) {
        if (!scrolled) {
          el.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
          scrolled = true;
        }
        setRect(el.getBoundingClientRect());
      } else if (tries++ > 600) {
        setRect(null);
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, pathname]);
  return rect;
}

/* ── Component ─────────────────────────────────────────────────────────── */

export function Tour() {
  const step = useSyncExternalStore(subscribe, readStep, () => -1);
  const seen = useSyncExternalStore(subscribe, readSeen, () => true);
  const [dismissedInvite, setDismissedInvite] = useState(false);
  const router = useRouter();
  const pathname = usePathname() ?? "/";
  // Fetch only while the tour runs: a shell-level query resolving early would make pages that
  // hydrate later (inside Suspense) see data the server render did not have.
  const incidents = useIncidents(step >= 0);
  const steps = useMemo(() => buildSteps(pickIncident(incidents.data?.incidents)), [incidents.data]);
  const active = step >= 0 && step < steps.length;
  const current = active ? steps[step] : undefined;
  const rect = useTargetRect(active ? current?.target : undefined, pathname);
  const { spring, fade, reduce } = useMotionPresets();

  const go = useCallback(
    (n: number) => {
      if (n >= steps.length) {
        markSeen("done");
        setStep(-1);
        return;
      }
      setStep(n);
      const href = steps[n]?.href;
      if (href && href !== `${location.pathname}${location.search}`) router.push(href);
    },
    [steps, router],
  );

  const skip = skipTour;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") skipTour();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [active]);


  // Never over the sign-in page: the visitor is there to do one thing.
  if (pathname === "/signin" || pathname.startsWith("/signin/")) return null;

  // First visit: a small, dismissible invitation instead of an interrupting tutorial.
  if (!active) {
    if (seen || dismissedInvite) return null;
    return (
      <motion.aside
        aria-label="Guided tour invitation"
        initial={reduce ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...spring, delay: reduce ? 0 : 0.6 }}
        className="fixed bottom-[max(16px,var(--safe-bottom))] right-4 z-40 flex max-w-[calc(100vw-32px)] items-center gap-3 rounded-full border border-hairline bg-panel py-1.5 pl-2 pr-1.5 shadow-[var(--shadow-3)]"
      >
        <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-recessed text-ink">
          <Compass size={16} />
        </span>
        <span className="min-w-0 text-[13px] text-body">
          <span className="font-medium text-ink">New to Revora?</span> <span className="hidden sm:inline">Take a two-minute guided tour.</span>
        </span>
        <button type="button" onClick={() => go(0)} className="h-8 shrink-0 rounded-full bg-cta px-3.5 text-[12.5px] font-medium text-on-cta hover:bg-cta-hover">
          Start tour
        </button>
        <button
          type="button"
          aria-label="Dismiss tour invitation"
          onClick={() => {
            setDismissedInvite(true);
            markSeen("skipped");
          }}
          className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-recessed hover:text-ink"
        >
          <X size={15} aria-hidden />
        </button>
      </motion.aside>
    );
  }

  const pad = 8;
  return (
    <>
      <AnimatePresence>
        {rect && (
          <motion.div
            key="ring"
            aria-hidden
            initial={{ opacity: 0 }}
            animate={{ opacity: 1, left: rect.left - pad, top: rect.top - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }}
            exit={{ opacity: 0 }}
            transition={reduce ? { duration: 0 } : { type: "spring", stiffness: 300, damping: 32 }}
            className="pointer-events-none fixed z-[35] rounded-[24px] ring-2 ring-[color:var(--accent-fill)] ring-offset-4 ring-offset-[color:var(--bg)]"
            style={{ boxShadow: "0 0 0 9999px color-mix(in oklab, var(--bg) 35%, transparent)" }}
          />
        )}
      </AnimatePresence>
      <motion.aside
        role="dialog"
        aria-modal="false"
        aria-labelledby="rv-tour-title"
        initial={reduce ? false : { opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={spring}
        className="fixed inset-x-3 bottom-[max(12px,var(--safe-bottom))] z-50 rounded-[14px] border border-hairline bg-panel p-5 shadow-[var(--shadow-3)] sm:inset-x-auto sm:right-5 sm:w-[400px]"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
            Guided tour · {current!.stage}
          </p>
          <button type="button" onClick={skip} className="rounded-full px-2 py-1 text-[12px] font-medium text-muted hover:bg-recessed hover:text-ink">
            Skip tour
          </button>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={reduce ? false : { opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={reduce ? { opacity: 0 } : { opacity: 0, x: -12 }} transition={fade}>
            <h2 id="rv-tour-title" className="mt-2 font-display text-[18px] font-semibold leading-snug tracking-[-0.02em] text-ink">
              {current!.title}
            </h2>
            <div className="mt-2 text-[13.5px] leading-relaxed text-body">{current!.body}</div>
          </motion.div>
        </AnimatePresence>
        <div className="mt-4 flex items-center gap-3">
          <ol aria-label={`Step ${step + 1} of ${steps.length}`} className="flex flex-1 items-center gap-1">
            {steps.map((s, i) => (
              <li key={s.stage} aria-current={i === step ? "step" : undefined} className="flex-1">
                <span className={cx("block h-1 rounded-full transition-colors", i <= step ? "bg-accent-fill" : "bg-hairline")} />
              </li>
            ))}
          </ol>
          <span className="tnum text-[12px] text-muted">
            {step + 1}/{steps.length}
          </span>
        </div>
        <div className="mt-4 flex items-center gap-2">
          {step > 0 ? (
            <button type="button" onClick={() => go(step - 1)} className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline px-3.5 text-[13px] font-medium text-ink hover:bg-recessed">
              <ArrowLeft size={14} aria-hidden /> Previous
            </button>
          ) : (
            <span />
          )}
          {step === steps.length - 1 && (
            <button type="button" onClick={() => go(0)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium text-muted hover:bg-recessed hover:text-ink">
              <RotateCcw size={14} aria-hidden /> Restart
            </button>
          )}
          <button type="button" onClick={() => go(step + 1)} className="ml-auto inline-flex h-9 items-center gap-1.5 rounded-full bg-cta px-4 text-[13px] font-medium text-on-cta hover:bg-cta-hover">
            {step === 0 ? "Start" : step === steps.length - 1 ? "Finish" : "Next"} <ArrowRight size={14} aria-hidden />
          </button>
        </div>
      </motion.aside>
    </>
  );
}
