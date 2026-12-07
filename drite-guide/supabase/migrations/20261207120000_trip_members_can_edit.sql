-- Accepted trip members can edit the trip together with the owner: title,
-- description, dates, shared note and places. Only the owner can delete the
-- trip, change who owns it, or invite and remove people.

drop policy if exists "Trip owners can update trips" on public.trips;
drop policy if exists "Trip members can update trips" on public.trips;
create policy "Trip members can update trips"
  on public.trips
  for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    or members @> jsonb_build_array(
      jsonb_build_object('user_id', (select auth.uid())::text, 'status', 'accepted')
    )
  )
  with check (
    owner_id = (select auth.uid())
    or members @> jsonb_build_array(
      jsonb_build_object('user_id', (select auth.uid())::text, 'status', 'accepted')
    )
  );

-- What a member who is not the owner may change. The accept/decline RPCs
-- change only the caller's own entry, so they still pass.
create or replace function public.guard_trip_member_edits()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting_user uuid := auth.uid();
  old_others jsonb;
  new_others jsonb;
  old_self jsonb;
  new_self jsonb;
begin
  if acting_user is null or acting_user = old.owner_id then
    return new;
  end if;

  if new.owner_id is distinct from old.owner_id
    or new.id is distinct from old.id
    or new.created_at is distinct from old.created_at then
    raise exception 'Only the trip owner can change this.';
  end if;

  if new.members is distinct from old.members then
    select coalesce(jsonb_agg(value order by ordinality), '[]'::jsonb) into old_others
    from jsonb_array_elements(coalesce(old.members, '[]'::jsonb)) with ordinality
    where value->>'user_id' is distinct from acting_user::text;

    select coalesce(jsonb_agg(value order by ordinality), '[]'::jsonb) into new_others
    from jsonb_array_elements(coalesce(new.members, '[]'::jsonb)) with ordinality
    where value->>'user_id' is distinct from acting_user::text;

    if old_others is distinct from new_others then
      raise exception 'Only the trip owner can invite or remove people.';
    end if;

    select value into old_self
    from jsonb_array_elements(coalesce(old.members, '[]'::jsonb))
    where value->>'user_id' = acting_user::text
    limit 1;

    select value into new_self
    from jsonb_array_elements(coalesce(new.members, '[]'::jsonb))
    where value->>'user_id' = acting_user::text
    limit 1;

    -- Leaving (entry removed) is fine; otherwise only status and updated_at
    -- may change, and guard_trip_members checks the status move.
    if new_self is not null
      and (new_self - 'status' - 'updated_at') is distinct from (old_self - 'status' - 'updated_at') then
      raise exception 'Only the trip owner can change trip members.';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_trip_member_edits() from public, anon, authenticated;

drop trigger if exists trips_guard_member_edits on public.trips;
create trigger trips_guard_member_edits
  before update on public.trips
  for each row execute function public.guard_trip_member_edits();

notify pgrst, 'reload schema';
