import Link from "next/link";

// Shared empty state for list pages: title, explanation, and an optional
// real CTA link. Used instead of bare grey sentences so empty pages stay
// consistent and actionable.
export default function EmptyState({
  title,
  description,
  ctaHref,
  ctaLabel,
  ctaVariant = "primary",
}: {
  title: string;
  description?: string;
  ctaHref?: string;
  ctaLabel?: string;
  ctaVariant?: "primary" | "secondary";
}) {
  return (
    <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-night-raised">
      <p className="text-lg font-semibold">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-gray-600 dark:text-gray-300">{description}</p>
      )}
      {ctaHref && ctaLabel && (
        <Link
          href={ctaHref}
          className={
            ctaVariant === "primary"
              ? "mt-5 inline-block rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              : "mt-5 inline-block rounded-lg border border-gray-300 px-5 py-2.5 text-sm font-semibold hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700"
          }
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
