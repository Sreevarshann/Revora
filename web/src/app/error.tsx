"use client";

export default function ErrorBoundary({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="mx-auto max-w-lg px-6 py-20 text-center">
      <h1 className="font-display text-[24px] font-semibold text-ink">Something went wrong on this page</h1>
      <p className="mt-2 text-[13px] text-muted">The error was contained to this view. {error.digest ? <span className="font-mono">({error.digest})</span> : null}</p>
      <button type="button" onClick={reset} className="mt-4 rounded-[6px] bg-accent px-3 py-1.5 text-[13px] font-medium text-on-accent">Try again</button>
    </div>
  );
}
