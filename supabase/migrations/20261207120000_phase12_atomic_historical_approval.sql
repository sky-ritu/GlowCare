-- Phase 12: atomic historical-event approval.
--
-- The approve action used to read an event's payload and then write it back. Two
-- admins approving the same event at the same moment both read "no approval" and
-- the second write replaced the first approver, timestamp and reason. Approval is
-- permanent, so the check and the write now happen in one UPDATE inside the
-- database: a row is approved only while it still has no `_dispatch_approval`
-- (absent, or JSON null) at the moment the row is locked for the update. Under
-- READ COMMITTED the second transaction waits, then re-evaluates the predicate
-- against the committed row, finds the record, and updates nothing -- so exactly
-- one of two simultaneous approvals succeeds and the winner's record stands.
--
-- The function returns only the ids it actually approved, so the caller's audit
-- entry can never claim an approval the database refused.

create or replace function public.approve_historical_outbox_events(
  p_order_id uuid,
  p_event_ids uuid[],
  p_approved_by text,
  p_reason text,
  p_approved_at timestamptz default now()
)
returns table (id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_approver text := btrim(coalesce(p_approved_by, ''));
  v_reason   text := btrim(coalesce(p_reason, ''));
  v_at       timestamptz := coalesce(p_approved_at, now());
begin
  if p_order_id is null then
    raise exception 'An order id is required to approve a historical event.'
      using errcode = '22023';
  end if;

  if v_approver = '' then
    raise exception 'An identified staff member is required to approve a historical event.'
      using errcode = '22023';
  end if;

  -- Mirrors APPROVAL_REASON_MIN_LENGTH in lib/mail/origin.ts.
  if char_length(v_reason) < 5 then
    raise exception 'A reason of at least 5 characters is required to approve a historical event.'
      using errcode = '22023';
  end if;

  if p_event_ids is null or array_length(p_event_ids, 1) is null then
    -- Empty selection: nothing to approve, and nothing to report as approved.
    return;
  end if;

  -- One statement, so the guard and the write cannot be separated. Every
  -- condition the approve action checks in JavaScript is re-checked here, in the
  -- transaction that writes: the caller's read is only ever a preview.
  return query
  update public.outbox_events e
     set payload = jsonb_set(
           case
             when jsonb_typeof(e.payload) = 'object' then e.payload
             else '{}'::jsonb
           end,
           array['_dispatch_approval'],
           jsonb_build_object(
             'by', v_approver,
             'at', to_char(v_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
             'reason', v_reason
           ),
           true
         )
   where e.aggregate_type = 'order'
     and e.aggregate_id = p_order_id
     and e.id = any (p_event_ids)
     and e.status in ('pending', 'failed')
     and e.locked_at is null
     -- Absent key or JSON null both mean "not approved yet". A key holding
     -- anything else -- including a record this application cannot validate --
     -- is a recorded approval and is never overwritten, by this function or by
     -- any future one that reuses this guard.
     and coalesce(coalesce(e.payload, '{}'::jsonb) -> '_dispatch_approval', 'null'::jsonb) = 'null'::jsonb
     -- Live events are already eligible; approving one is meaningless and would
     -- only add a second source of truth.
     and (coalesce(e.payload, '{}'::jsonb) ->> '_dispatch_origin') is distinct from 'live'
     -- Undelivered: a successful email for this event means nothing is owed.
     and not exists (
       select 1
         from public.notifications n
        where n.channel = 'email'
          and n.status = 'sent'
          and n.payload ->> 'outbox_event_id' = e.id::text
     )
   returning e.id;
end;
$$;

comment on function public.approve_historical_outbox_events(uuid, uuid[], text, text, timestamptz) is
  'Atomically records one admin dispatch approval per historical outbox event. Returns the ids actually approved. Never overwrites an existing _dispatch_approval.';

-- Service-role only, exactly like the other RPCs: PostgREST would otherwise
-- expose this to anon/authenticated, and it writes an approval that releases a
-- queued customer email. Staff permission (orders.write), MFA (AAL2) and the
-- confirmation/reason checks stay in the Server Action; this function only ever
-- runs after those, on the service client, which is never sent to the browser.
revoke all on function public.approve_historical_outbox_events(uuid, uuid[], text, text, timestamptz)
  from public, anon, authenticated;
grant execute on function public.approve_historical_outbox_events(uuid, uuid[], text, text, timestamptz)
  to service_role;

-- No policy is added, altered or dropped: the table's RLS stays as it is, and
-- the function is SECURITY DEFINER with a pinned search_path.
