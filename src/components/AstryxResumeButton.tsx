"use client";

import dynamic from "next/dynamic";

// Astryx Button is loaded lazily: importing it statically added ~54kB
// to the Learn route's First Load JS. The resume action only renders
// for signed-in learners with progress, so it should not tax guests.
const Button = dynamic(
  () => import("@astryxdesign/core/Button").then((m) => m.Button),
  {
    ssr: false,
    loading: () => (
      <span
        aria-hidden="true"
        className="inline-flex min-h-11 items-center rounded-[11px] bg-ink px-5 text-sm font-extrabold text-on-ink opacity-60"
      >
        …
      </span>
    ),
  },
);

export default function AstryxResumeButton({
  href,
  label,
}: {
  href: string;
  label: string;
}) {
  return (
    <Button
      href={href}
      label={label}
      variant="primary"
      size="lg"
      className="min-h-11 rounded-[11px] px-5 text-sm font-extrabold"
    />
  );
}
