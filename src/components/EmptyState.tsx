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
    <div role={tone === "error" ? "alert" : undefined} className={tone === "error" ? "mt-8 rounded-[1.25rem] bg-coral-soft p-8 text-center text-coral-text" : "mt-8 rounded-[1.25rem] border border-line bg-surface p-8 text-center shadow-card"}>
      <p className="text-lg font-semibold">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-ink-2">{description}</p>
      )}
      {ctaHref && ctaLabel && (
        <Link
          href={ctaHref}
          className={
            ctaVariant === "primary"
              ? "mt-5 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              : "mt-5 inline-flex min-h-11 items-center rounded-full border border-gray-300 bg-surface px-6 text-sm font-extrabold text-true-black hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:border-gray-700 dark:bg-night dark:text-ink"
          }
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
