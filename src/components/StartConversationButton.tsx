"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { orderPair } from "@/lib/messages";

// Starts (or reuses) the 1:1 conversation with a published profile.
// Hidden on your own profile; signed-out visitors get a login link.
export default function StartConversationButton({ otherUserId }: { otherUserId: string }) {
  const router = useRouter();
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setMe(data.user?.id ?? null);
    });
    return () => { active = false; };
  }, []);

  if (me === undefined || me === otherUserId) return null;
  if (me === null) {
    return (
      <Link href="/login" className="inline-block rounded-[10px] bg-brand-solid px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90">
        سجّل الدخول للمراسلة
      </Link>
    );
  }

  async function start() {
    if (!me) return;
    setBusy(true);
    setError(null);
    const pair = orderPair(me, otherUserId);
    const { data: existing } = await supabase
      .from("conversations")
      .select("id")
      .eq("user_a", pair.user_a)
      .eq("user_b", pair.user_b)
      .maybeSingle();
    if (existing) {
      router.push(`/messages/${existing.id}`);
      return;
    }
    const { data, error: insertError } = await supabase
      .from("conversations")
      .insert(pair)
      .select("id")
      .single();
    setBusy(false);
    if (insertError || !data) {
      setError("المراسلة غير متاحة حالياً. تأكد أن ملفك منشور باسم مستخدم.");
      return;
    }
    router.push(`/messages/${data.id}`);
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <button type="button" onClick={start} disabled={busy} className="rounded-[10px] bg-brand-solid px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-solid/90 disabled:opacity-60">
        {busy ? "جارٍ الفتح…" : "مراسلة"}
      </button>
      {error && <span role="alert" className="text-sm text-coral-text">{error}</span>}
    </span>
  );
}
