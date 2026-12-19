-- Gate 0.2 Migration A: narrow conversation updates. Clients can no longer
-- update public.conversations directly, so a participant cannot forge the
-- other participant's read state or last_message_at through the API.
-- last_message_at is maintained only by the messages_touch_conversation
-- trigger; read state is set only for the caller, with server time,
-- through mark_conversation_read().
-- Apply to Mihni Test first, together with the UI change that calls the
-- RPC; Production only after Gate 0.2 closure and separate owner approval.

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_read_at timestamptz;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  update public.conversations c
  set a_last_read_at = case
        when c.user_a = v_uid
          then greatest(now(), coalesce(c.a_last_read_at, now()))
        else c.a_last_read_at
      end,
      b_last_read_at = case
        when c.user_b = v_uid
          then greatest(now(), coalesce(c.b_last_read_at, now()))
        else c.b_last_read_at
      end
  where c.id = p_conversation_id
    and v_uid in (c.user_a, c.user_b)
  returning case when c.user_a = v_uid then c.a_last_read_at
                 else c.b_last_read_at end
  into v_read_at;

  -- Null for unknown conversation or non-participant alike:
  -- do not confirm that a conversation id exists.
  return v_read_at;
end;
$$;

revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

revoke update (last_message_at, a_last_read_at, b_last_read_at)
  on public.conversations from authenticated;

drop policy if exists "participants can update read state" on public.conversations;
