"use client";

import Image from "next/image";
import Link from "next/link";
import { avatarInitial } from "@/lib/avatarInitial";
import FollowButton from "@/components/FollowButton";

// One published person: avatar, name, @username, headline, and a real
// follow toggle. Used by Explore, follower/following lists, and
// suggestions so a person looks the same everywhere.

export type PersonSummary = {
  id: string;
  fullName: string | null;
  username: string;
  avatarUrl: string | null;
  headline: string | null;
};

export default function PersonCard({
  person,
  showFollow = true,
}: {
  person: PersonSummary;
  showFollow?: boolean;
}) {
  const name = person.fullName || person.username;
  return (
    <li className="mihni-card relative flex h-full flex-col rounded-[18px] bg-surface p-5 text-ink shadow-card transition hover:-translate-y-0.5">
      <Link
        href={`/pro/${encodeURIComponent(person.username)}`}
        className="flex min-w-0 items-center gap-3 rounded-[12px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {person.avatarUrl ? (
          <Image
            src={person.avatarUrl}
            alt=""
            width={44}
            height={44}
            unoptimized
            className="h-11 w-11 shrink-0 rounded-full object-cover ring-2 ring-brand-soft"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-base font-extrabold text-brand ring-2 ring-canvas"
          >
            {avatarInitial(name)}
          </span>
        )}
        <span className="min-w-0">
          <span
            dir="auto"
            className="block truncate text-[15px] font-extrabold text-ink"
          >
            {name}
          </span>
          <span
            dir="ltr"
            className="block truncate text-start text-xs font-semibold text-ink-3"
          >
            @{person.username}
          </span>
        </span>
      </Link>
      {person.headline && (
        <Link
          href={`/pro/${encodeURIComponent(person.username)}`}
          dir="auto"
          className="mt-3 line-clamp-2 rounded-[8px] text-[13px] leading-6 text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {person.headline}
        </Link>
      )}
      {showFollow && (
        <span className="mt-auto block pt-4">
          <FollowButton profileId={person.id} showCounts={false} />
        </span>
      )}
    </li>
  );
}
