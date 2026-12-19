"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { removePostMediaObjects } from "@/lib/postMedia";

// Renders only for the post's author; RLS enforces the same rule server-side.
export default function DeletePostButton({ postId, authorId }: { postId: string; authorId: string }) {
  const router = useRouter();
  const [isAuthor, setIsAuthor] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setIsAuthor(data.user?.id === authorId);
    });
    return () => { active = false; };
  }, [authorId]);

  if (!isAuthor) return null;

  async function remove() {
    setDeleting(true);
    // Storage objects first: deleting the post cascades post_media rows
    // but cannot delete files from the private post-media bucket.
    await removePostMediaObjects(supabase, postId);
    const { error } = await supabase.from("posts").delete().eq("id", postId);
    setDeleting(false);
    if (!error) router.refresh();
    else setConfirming(false);
  }

  return confirming ? (
    <span className="inline-flex items-center gap-2 text-sm">
      <button type="button" onClick={remove} disabled={deleting} className="font-semibold text-coral hover:underline disabled:opacity-60">
        {deleting ? "جارٍ الحذف…" : "تأكيد الحذف"}
      </button>
      <button type="button" onClick={() => setConfirming(false)} className="text-gray-600 hover:underline">إلغاء</button>
    </span>
  ) : (
    <button type="button" onClick={() => setConfirming(true)} className="text-sm text-gray-600 hover:text-coral hover:underline">حذف</button>
  );
}
