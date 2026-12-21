import Link from "next/link";
import type { ReactNode } from "react";

// Shared empty state for list pages: title, explanation, and an optional
// real CTA link. Used instead of bare grey sentences so empty pages stay
// consistent and actionable.
export default function EmptyState({
  title,
  description,
  ctaHref,
  ctaLabel,
  ctaVariant = "primary",
  tone = "empty",
}: {
  title: ReactNode;
  description?: ReactNode;
  ctaHref?: string;
  ctaLabel?: ReactNode;
  ctaVariant?: "primary" | "secondary";
  tone?: "empty" | "error";
}) {
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={
        tone === "error"
          ? "mt-7 rounded-[18px] bg-coral-soft p-8 text-center text-coral-text"
          : "mt-7 rounded-[18px] border border-line bg-surface p-8 text-center shadow-card"
      }
    >
      <p className="text-[17px] font-extrabold text-ink">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-ink-2">
          {description}
        </p>
      )}
      {ctaHref && ctaLabel && (
        <Link
          href={ctaHref}
          className={
            ctaVariant === "primary"
              ? "mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-ink px-6 text-sm font-extrabold text-on-ink shadow-sm transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              : "mt-5 inline-flex min-h-11 items-center rounded-[10px] bg-canvas px-6 text-sm font-extrabold text-ink ring-1 ring-line transition hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          }
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
