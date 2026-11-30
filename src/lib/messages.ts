export const MAX_MESSAGE_LENGTH = 2000;

export type ConversationRow = {
  id: string;
  user_a: string;
  user_b: string;
  created_at: string;
  last_message_at: string | null;
  a_last_read_at: string | null;
  b_last_read_at: string | null;
};

export type MessageRow = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
};

// Conversations store the pair in sorted order (enforced by a DB check),
// so the same two people always map to one conversation row.
export function orderPair(a: string, b: string): { user_a: string; user_b: string } {
  return a < b ? { user_a: a, user_b: b } : { user_a: b, user_b: a };
}

export function otherParticipant(conversation: ConversationRow, me: string): string {
  return conversation.user_a === me ? conversation.user_b : conversation.user_a;
}

export function myLastReadAt(conversation: ConversationRow, me: string): string | null {
  return conversation.user_a === me ? conversation.a_last_read_at : conversation.b_last_read_at;
}

export function isUnread(conversation: ConversationRow, me: string): boolean {
  if (!conversation.last_message_at) return false;
  const readAt = myLastReadAt(conversation, me);
  return !readAt || conversation.last_message_at > readAt;
}

export type MessageValidation =
  | { ok: true; value: string }
  | { ok: false; error: "empty" | "too_long" };

// Mirrors the database check constraint: trimmed length 1..2000.
export function validateMessageBody(input: string): MessageValidation {
  const value = input.trim();
  if (value.length === 0) return { ok: false, error: "empty" };
  if (value.length > MAX_MESSAGE_LENGTH) return { ok: false, error: "too_long" };
  return { ok: true, value };
}
