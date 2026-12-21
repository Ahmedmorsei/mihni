"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/format";
import { avatarInitial } from "@/lib/avatarInitial";
import EmptyState from "@/components/EmptyState";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { isUnread, otherParticipant, type ConversationRow } from "@/lib/messages";

type ConversationListItem = {
  conversation: ConversationRow;
  otherName: string;
  otherUsername: string;
  otherAvatar: string | null;
  preview: string | null;
  unread: boolean;
};

export default function MessagesPage() {
  const router = useRouter();
  const [items, setItems] = useState<ConversationListItem[] | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login?redirectTo=%2Fmessages");
        return;
      }
      const { data, error } = await supabase
        .from("conversations")
        .select("id,user_a,user_b,created_at,last_message_at,a_last_read_at,b_last_read_at")
        .order("last_message_at", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });
      if (!active) return;
      if (error) {
        setUnavailable(true);
        setItems([]);
        return;
      }
      const conversations = (data ?? []) as ConversationRow[];
      if (!conversations.length) {
        setItems([]);
        return;
      }
      const otherIds = Array.from(new Set(conversations.map((c) => otherParticipant(c, user.id))));
      const [{ data: profiles }, { data: previews }] = await Promise.all([
        supabase.from("profiles").select("id,full_name,username,avatar_url").in("id", otherIds),
        supabase
          .from("messages")
          .select("conversation_id,body,created_at")
          .in("conversation_id", conversations.map((c) => c.id))
          .order("created_at", { ascending: false }),
      ]);
      if (!active) return;
      const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));
      const previewByConversation = new Map<string, string>();
      for (const message of previews ?? []) {
        if (!previewByConversation.has(message.conversation_id)) {
          previewByConversation.set(message.conversation_id, message.body);
        }
      }
      setItems(
        conversations.flatMap((conversation) => {
          const other = profileById.get(otherParticipant(conversation, user.id));
          if (!other?.username) return [];
          return [{
            conversation,
            otherName: other.full_name || other.username,
            otherUsername: other.username,
            otherAvatar: other.avatar_url,
            preview: previewByConversation.get(conversation.id) ?? null,
            unread: isUnread(conversation, user.id),
          }];
        })
      );
    }
    void load();
    return () => { active = false; };
  }, [router]);

  if (items === null) return <div role="status" className="flex min-h-80 flex-col items-center justify-center gap-3 text-sm font-semibold text-ink-2"><Spinner className="h-6 w-6 text-brand" />جارٍ تحميل محادثاتك…</div>;

  return (
    <div dir="rtl" className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-sm font-semibold text-brand">الرسائل</p>
      <h1 className="mt-2 text-3xl font-bold">محادثاتك</h1>
      {unavailable ? (
        <EmptyState title="تعذر تحميل المحادثات" description="المراسلة غير متاحة حالياً. تحقق من اتصالك ثم حاول مرة أخرى." ctaHref="/messages" ctaLabel="إعادة المحاولة" />
      ) : items.length ? (
        <ul className="mt-8 space-y-3">
          {items.map((item) => (
            <li key={item.conversation.id}>
              <Link href={`/messages/${item.conversation.id}`} className="flex items-center gap-3 rounded-[1.25rem] border border-line bg-surface p-4 shadow-card transition hover:border-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {item.otherAvatar ? (
                  <Image src={item.otherAvatar} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
                ) : (
                  <span aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-soft font-extrabold text-true-black">{avatarInitial(item.otherName)}</span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span dir="auto" className="truncate font-bold">{item.otherName}</span>
                    {item.unread && <span className="shrink-0 rounded-full bg-coral-soft px-2 py-0.5 text-xs font-extrabold text-coral-text">جديد<span className="sr-only"> — رسائل غير مقروءة</span></span>}
                  </span>
                  <span dir="auto" className="block truncate text-sm text-ink-2">{item.preview ?? "ابدأ المحادثة"}</span>
                </span>
                {item.conversation.last_message_at && (
                  <time dateTime={item.conversation.last_message_at} className="shrink-0 text-xs font-semibold text-ink-2">
                    {formatDate("ar", item.conversation.last_message_at)}
                  </time>
                )}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="لا توجد محادثات بعد" description="ابدأ محادثة من ملف مهني في اكتشف، وستظهر محادثاتك هنا." ctaHref="/discover" ctaLabel="اكتشف المحترفين" />
      )}
    </div>
  );
}
