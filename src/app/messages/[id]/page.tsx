"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { formatTime } from "@/lib/format";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import {
  MAX_MESSAGE_LENGTH,
  otherParticipant,
  validateMessageBody,
  type ConversationRow,
  type MessageRow,
} from "@/lib/messages";

export default function ConversationPage({ params: paramsPromise }: { params: Promise<{ id: string }> }) {
  const params = use(paramsPromise);
  const router = useRouter();
  const [me, setMe] = useState<string | null>(null);
  const [conversation, setConversation] = useState<ConversationRow | null>(null);
  const [otherName, setOtherName] = useState("");
  const [otherUsername, setOtherUsername] = useState("");
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadMessages = useCallback(async (conversationId: string) => {
    // Latest 50 only: order newest-first before limiting (ascending +
    // limit would pin the thread to its oldest messages forever),
    // then reverse for chronological display. id breaks created_at
    // ties deterministically.
    const { data } = await supabase
      .from("messages")
      .select("id,conversation_id,sender_id,body,created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(50);
    setMessages(((data ?? []) as MessageRow[]).reverse());
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login?redirectTo=%2Fmessages");
        return;
      }
      const { data } = await supabase
        .from("conversations")
        .select("id,user_a,user_b,created_at,last_message_at,a_last_read_at,b_last_read_at")
        .eq("id", params.id)
        .maybeSingle();
      if (!active) return;
      if (!data) {
        router.replace("/messages");
        return;
      }
      const row = data as ConversationRow;
      setMe(user.id);
      setConversation(row);
      const otherId = otherParticipant(row, user.id);
      const { data: other } = await supabase
        .from("profiles")
        .select("full_name,username")
        .eq("id", otherId)
        .maybeSingle();
      if (!active) return;
      setOtherName(other?.full_name || other?.username || "");
      setOtherUsername(other?.username ?? "");
      await loadMessages(row.id);
      // Mark read through the RPC (server time, caller's column only;
      // direct conversations updates are revoked). Await it so the
      // unread dot is already cleared if the user goes straight back
      // to the conversation list.
      await supabase.rpc("mark_conversation_read", { p_conversation_id: row.id });
      if (!active) return;
      setLoading(false);
    }
    void load();
    return () => { active = false; };
  }, [params.id, router, loadMessages]);

  useEffect(() => {
    if (!conversation) return;
    const channel = supabase
      .channel(`messages-${conversation.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversation.id}` },
        () => void loadMessages(conversation.id)
      )
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [conversation, loadMessages]);

  useEffect(() => {
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    bottomRef.current?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  }, [messages.length]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!conversation || !me) return;
    const validation = validateMessageBody(body);
    if (!validation.ok) {
      setError(validation.error === "empty" ? "اكتب رسالة أولاً." : `الرسالة أطول من ${MAX_MESSAGE_LENGTH} حرف.`);
      return;
    }
    setSending(true);
    setError(null);
    const { error: insertError } = await supabase
      .from("messages")
      .insert({ conversation_id: conversation.id, sender_id: me, body: validation.value });
    setSending(false);
    if (insertError) {
      setError("تعذر إرسال الرسالة. حاول مرة أخرى.");
      return;
    }
    setBody("");
    await loadMessages(conversation.id);
    // Sending advances last_message_at via trigger; mark own read state
    // too so the sender's conversation does not show as unread to them.
    await supabase.rpc("mark_conversation_read", { p_conversation_id: conversation.id });
  }

  if (loading) return <div className="flex min-h-80 items-center justify-center"><Spinner className="h-6 w-6 text-brand" /></div>;

  return (
    <div dir="rtl" className="mx-auto flex max-w-3xl flex-col px-4 py-8 sm:px-6">
      <Link href="/messages" className="inline-flex min-h-11 items-center text-sm font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">عودة إلى الرسائل</Link>
      <h1 className="mt-3 text-2xl font-bold">
        {otherUsername ? (
          <Link href={`/pro/${otherUsername}`} className="inline-flex min-h-11 items-center hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{otherName}</Link>
        ) : otherName}
      </h1>

      <ul aria-live="polite" className="mt-6 space-y-3">
        {messages.map((message) => {
          const mine = message.sender_id === me;
          return (
            <li key={message.id} className={`flex ${mine ? "justify-start" : "justify-end"}`}>
              <div className={`max-w-[80%] rounded-[18px] px-4 py-3 ${mine ? "bg-ink text-on-ink" : "bg-canvas text-ink ring-1 ring-line"}`}>
                <p dir="auto" className="whitespace-pre-wrap leading-7">{message.body}</p>
                <time dateTime={message.created_at} className={`mt-1 block text-xs ${mine ? "text-white/85" : "text-ink-2"}`}>
                  {formatTime("ar", message.created_at)}
                </time>
              </div>
            </li>
          );
        })}
      </ul>
      {!messages.length && <p className="mt-6 text-ink-2">لا رسائل بعد. ابدأ المحادثة.</p>}
      <div ref={bottomRef} />

      <form onSubmit={send} className="mt-6">
        <label htmlFor="message-body" className="sr-only">نص الرسالة</label>
        <div className="flex items-end gap-2">
          <textarea
            id="message-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={2}
            placeholder="اكتب رسالتك…"
            className="flex-1 rounded-[18px] border border-line bg-surface p-3 leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          />
          <button type="submit" disabled={sending} className="min-h-11 self-end rounded-full bg-ink px-6 py-3 text-sm font-extrabold text-on-ink hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">
            {sending ? "جارٍ الإرسال…" : "إرسال"}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-sm font-medium text-coral-text">{error}</p>}
      </form>
    </div>
  );
}
