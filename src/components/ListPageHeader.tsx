import type { ReactNode } from "react";

// Shared list-page heading: eyebrow, title, and a short subtitle so the
// discovery surfaces (Discover, Opportunities, Services, Requests) open
// with the same hierarchy.
export default function ListPageHeader({
  eyebrow,
  title,
  subtitle,
}: {
  eyebrow: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
}) {
  return (
    <div>
      <p className="text-sm font-semibold text-brand">{eyebrow}</p>
      <h1 className="mt-2 text-3xl font-bold">{title}</h1>
      <p className="mt-2 max-w-2xl text-ink-2">{subtitle}</p>
    </div>
  );
}
