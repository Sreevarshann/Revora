import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg px-6 py-20 text-center">
      <p className="text-[12px] uppercase tracking-[0.08em] text-muted">404</p>
      <h1 className="mt-1 font-display text-[28px] font-semibold text-ink">This page doesn&apos;t exist</h1>
      <Link href="/" className="mt-4 inline-block text-[13px] font-medium text-accent hover:underline">Back to the overview</Link>
    </div>
  );
}
