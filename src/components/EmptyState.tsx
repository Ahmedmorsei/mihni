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
  tone = "empty",
}: {
  title: string;
  description?: string;
  ctaHref?: string;
  ctaLabel?: string;
  ctaVariant?: "primary" | "secondary";
  tone?: "empty" | "error";
}) {
  return (
    <div role={tone === "error" ? "alert" : undefined} className={tone === "error" ? "mt-8 rounded-2xl bg-pastel-pink p-8 text-center text-true-black dark:bg-coral/20 dark:text-soft-white" : "mt-8 rounded-2xl border border-gray-200 bg-white p-8 text-center dark:border-gray-800 dark:bg-night-raised"}>
      <p className="text-lg font-semibold">{title}</p>
      {description && (
        <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-gray-600 dark:text-gray-300">{description}</p>
      )}
      {ctaHref && ctaLabel && (
        <Link
          href={ctaHref}
          className={
            ctaVariant === "primary"
              ? "mt-5 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              : "mt-5 inline-flex min-h-11 items-center rounded-full border border-gray-300 bg-white px-6 text-sm font-extrabold text-true-black hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700 dark:bg-night dark:text-soft-white"
          }
        >
          {ctaLabel}
        </Link>
      )}
    </div>
  );
}
