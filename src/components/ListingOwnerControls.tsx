"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";

// Owner-only close/reopen/delete for services and requests; RLS enforces
// the same ownership rule server-side.
export default function ListingOwnerControls({
  table,
  listingId,
  ownerId,
  status,
  listHref,
  closeLabel,
}: {
  table: "services" | "requests";
  listingId: string;
  ownerId: string;
  status: "open" | "closed";
  listHref: string;
  closeLabel: string;
}) {
  const router = useRouter();
  const [isOwner, setIsOwner] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active) setIsOwner(data.user?.id === ownerId);
    });
    return () => { active = false; };
  }, [ownerId]);

  if (!isOwner) return null;

  async function toggleStatus() {
    setBusy(true);
    const { error } = await supabase.from(table).update({ status: status === "open" ? "closed" : "open" }).eq("id", listingId);
    setBusy(false);
    if (!error) router.refresh();
  }

  async function remove() {
    setBusy(true);
    const { error } = await supabase.from(table).delete().eq("id", listingId);
    setBusy(false);
    if (!error) router.push(listHref);
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-gray-200 pt-5 dark:border-gray-800">
      <button type="button" onClick={toggleStatus} disabled={busy} className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold hover:border-primary hover:text-primary disabled:opacity-60 dark:border-gray-700">
        {status === "open" ? closeLabel : "إعادة الفتح"}
      </button>
      {confirmingDelete ? (
        <>
          <button type="button" onClick={remove} disabled={busy} className="text-sm font-semibold text-coral hover:underline disabled:opacity-60">تأكيد الحذف</button>
          <button type="button" onClick={() => setConfirmingDelete(false)} className="text-sm text-gray-500 hover:underline">إلغاء</button>
        </>
      ) : (
        <button type="button" onClick={() => setConfirmingDelete(true)} className="text-sm text-gray-500 hover:text-coral hover:underline">حذف</button>
      )}
    </div>
  );
}
