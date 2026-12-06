-- Trip invitations between mutual followers.
--
-- Trip members live in trips.members (jsonb). The owner adds people with
-- status 'invited'; the invited person accepts (status 'accepted') or
-- declines (removed from the list). A trigger enforces the rules so they
-- hold no matter how the row is written:
--   * only people who follow the owner and whom the owner follows can be added,
--   * new members always start as 'invited',
--   * only the invited person can move their own status to 'accepted'.

create or replace function public.are_mutual_followers(first_user uuid, second_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.user_followers
    where follower_id = first_user and following_id = second_user
  ) and exists (
    select 1 from public.user_followers
    where follower_id = second_user and following_id = first_user
  );
$$;

create or replace function public.guard_trip_members()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  acting_user uuid := auth.uid();
  new_member jsonb;
  old_member jsonb;
  member_user uuid;
begin
  -- Writes without a signed-in user come from the service role or the
  -- database itself; RLS already keeps anonymous clients out.
  if acting_user is null then
    return new;
  end if;

  for new_member in
    select value from jsonb_array_elements(coalesce(new.members, '[]'::jsonb))
  loop
    if coalesce(new_member->>'role', 'member') = 'owner' then
      continue;
    end if;

    member_user := nullif(new_member->>'user_id', '')::uuid;

    if member_user is null then
      raise exception 'Trip member is missing a user.';
    end if;

    if member_user = new.owner_id then
      raise exception 'The trip owner cannot be invited.';
    end if;

    old_member := null;

    if tg_op = 'UPDATE' then
      select value into old_member
      from jsonb_array_elements(coalesce(old.members, '[]'::jsonb))
      where value->>'user_id' = member_user::text
      limit 1;
    end if;

    if old_member is null then
      if not public.are_mutual_followers(new.owner_id, member_user) then
        raise exception 'You can only invite people who follow you and whom you follow.'
          using errcode = 'P0001', hint = 'not_mutual_followers';
      end if;

      if coalesce(new_member->>'status', 'invited') <> 'invited' then
        raise exception 'New trip members must start as invited.';
      end if;
    elsif coalesce(new_member->>'status', 'invited') is distinct from coalesce(old_member->>'status', 'invited') then
      if not (
        acting_user = member_user
        and coalesce(old_member->>'status', 'invited') = 'invited'
        and new_member->>'status' = 'accepted'
      ) then
        raise exception 'Only the invited person can accept their invite.';
      end if;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists trips_guard_members on public.trips;
create trigger trips_guard_members
  before insert or update of members on public.trips
  for each row execute function public.guard_trip_members();

create or replace function public.accept_trip_invite(trip_uuid uuid)
returns public.trips
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  app_user_id uuid := auth.uid();
  now_text text := now()::text;
  updated_trip public.trips;
begin
  if app_user_id is null then
    raise exception 'Sign in required.';
  end if;

  update public.trips as target
  set
    members = (
      select coalesce(
        jsonb_agg(
          case
            when member_item.value->>'user_id' = app_user_id::text
              and coalesce(member_item.value->>'role', 'member') <> 'owner'
            then member_item.value || jsonb_build_object(
              'status', 'accepted',
              'updated_at', now_text
            )
            else member_item.value
          end
          order by member_item.ordinality
        ),
        '[]'::jsonb
      )
      from jsonb_array_elements(target.members) with ordinality as member_item(value, ordinality)
    ),
    updated_at = now()
  where target.id = trip_uuid
    and exists (
      select 1
      from jsonb_array_elements(target.members) as member_item(value)
      where member_item.value->>'user_id' = app_user_id::text
        and coalesce(member_item.value->>'role', 'member') <> 'owner'
        and coalesce(member_item.value->>'status', 'invited') = 'invited'
    )
  returning * into updated_trip;

  if updated_trip.id is null then
    raise exception 'Trip invite could not be found.';
  end if;

  return updated_trip;
end;
$$;

-- Declining removes the invite. Accepted members can use the same call to
-- leave a trip.
create or replace function public.decline_trip_invite(trip_uuid uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  app_user_id uuid := auth.uid();
  removed_count integer := 0;
begin
  if app_user_id is null then
    raise exception 'Sign in required.';
  end if;

  update public.trips as target
  set
    members = (
      select coalesce(jsonb_agg(member_item.value order by member_item.ordinality), '[]'::jsonb)
      from jsonb_array_elements(target.members) with ordinality as member_item(value, ordinality)
      where not (
        member_item.value->>'user_id' = app_user_id::text
        and coalesce(member_item.value->>'role', 'member') <> 'owner'
      )
    ),
    updated_at = now()
  where target.id = trip_uuid
    and exists (
      select 1
      from jsonb_array_elements(target.members) as member_item(value)
      where member_item.value->>'user_id' = app_user_id::text
        and coalesce(member_item.value->>'role', 'member') <> 'owner'
    );

  get diagnostics removed_count = row_count;

  if removed_count = 0 then
    raise exception 'Trip invite could not be found.';
  end if;
end;
$$;

revoke all on function public.accept_trip_invite(uuid) from public, anon;
revoke all on function public.decline_trip_invite(uuid) from public, anon;
grant execute on function public.accept_trip_invite(uuid) to authenticated;
grant execute on function public.decline_trip_invite(uuid) to authenticated;
revoke all on function public.guard_trip_members() from public, anon, authenticated;

-- Invited people get trip changes live, so a new invite shows up at once.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'trips'
  ) then
    alter publication supabase_realtime add table public.trips;
  end if;
end;
$$;

notify pgrst, 'reload schema';

-- Members can read a trip. The check looks at the row itself instead of
-- querying trips again: the old is_trip_member(id) lookup could not see a
-- row inserted in the same statement, so INSERT ... RETURNING (what the app
-- does when creating a trip) was always rejected and trips were never saved.
drop policy if exists "Trip members can read trips" on public.trips;
create policy "Trip members can read trips"
  on public.trips
  for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    or members @> jsonb_build_array(
      jsonb_build_object('user_id', (select auth.uid())::text)
    )
  );
