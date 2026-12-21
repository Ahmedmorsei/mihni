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
    <li
      className="flex items-center gap-3 rounded-[1.25rem] bg-surface p-4 text-true-black shadow-card ring-1 ring-line"
    >
      <Link
        href={`/pro/${encodeURIComponent(person.username)}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {person.avatarUrl ? (
          <Image
            src={person.avatarUrl}
            alt=""
            width={52}
            height={52}
            unoptimized
            className="h-[52px] w-[52px] shrink-0 rounded-full object-cover ring-2 ring-surface"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-brand-soft text-lg font-extrabold text-brand ring-2 ring-surface"
          >
            {avatarInitial(name)}
          </span>
        )}
        <span className="min-w-0">
          <span dir="auto" className="block truncate font-extrabold">{name}</span>
          <span dir="ltr" className="block truncate text-start text-sm font-semibold text-ink-3">
            @{person.username}
          </span>
          {person.headline && (
            <span dir="auto" className="mt-0.5 block truncate text-sm text-ink-2">
              {person.headline}
            </span>
          )}
        </span>
      </Link>
      {showFollow && <FollowButton profileId={person.id} showCounts={false} />}
    </li>
  );
}
