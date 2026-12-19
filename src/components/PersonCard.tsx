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

const pastelTones = [
  "bg-pastel-sky",
  "bg-pastel-yellow",
  "bg-pastel-mint",
  "bg-pastel-lavender",
  "bg-pastel-pink",
] as const;

export function pastelToneFor(id: string): string {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return pastelTones[hash % pastelTones.length];
}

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
      className={`flex items-center gap-3 rounded-[1.5rem] ${pastelToneFor(person.id)} p-4 text-true-black ring-1 ring-border-light dark:text-soft-white dark:ring-white/10 dark:[background:rgba(255,255,255,0.06)]`}
    >
      <Link
        href={`/pro/${encodeURIComponent(person.username)}`}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        {person.avatarUrl ? (
          <Image
            src={person.avatarUrl}
            alt=""
            width={52}
            height={52}
            unoptimized
            className="h-[52px] w-[52px] shrink-0 rounded-full object-cover ring-2 ring-white"
          />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-white/80 text-lg font-extrabold text-true-black ring-2 ring-white"
          >
            {avatarInitial(name)}
          </span>
        )}
        <span className="min-w-0">
          <span className="block truncate font-extrabold">{name}</span>
          <span dir="ltr" className="block truncate text-start text-sm font-semibold opacity-70">
            @{person.username}
          </span>
          {person.headline && (
            <span className="mt-0.5 block truncate text-sm opacity-80">
              {person.headline}
            </span>
          )}
        </span>
      </Link>
      {showFollow && <FollowButton profileId={person.id} showCounts={false} />}
    </li>
  );
}
