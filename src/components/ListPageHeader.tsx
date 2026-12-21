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
      <p className="mihni-chip mihni-chip-jade">{eyebrow}</p>
      <h1 className="mt-3 text-[28px] font-extrabold leading-[1.35] text-ink">
        {title}
      </h1>
      <p className="mt-1.5 max-w-2xl text-sm leading-7 text-ink-3">
        {subtitle}
      </p>
    </div>
  );
}
