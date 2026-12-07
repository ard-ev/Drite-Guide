-- In-app notifications: trip invitations and what happened to them, and new
-- followers. Rows are written only by triggers in the database; users can
-- read, mark as read and delete their own.

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  type text not null check (type in (
    'trip_invite',
    'trip_invite_accepted',
    'trip_invite_declined',
    'trip_invite_cancelled',
    'trip_member_left',
    'trip_member_removed',
    'new_follower'
  )),
  trip_id uuid references public.trips (id) on delete cascade,
  trip_title text,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);
create index if not exists notifications_trip_idx
  on public.notifications (trip_id);
create index if not exists notifications_actor_idx
  on public.notifications (actor_id);

alter table public.notifications enable row level security;

revoke all on public.notifications from anon;
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

drop policy if exists "Users read their notifications" on public.notifications;
create policy "Users read their notifications"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Users mark their notifications read" on public.notifications;
create policy "Users mark their notifications read"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "Users delete their notifications" on public.notifications;
create policy "Users delete their notifications"
  on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- Trip member changes -> notifications.
create or replace function public.notify_trip_member_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  acting_user uuid := auth.uid();
  new_member jsonb;
  old_member jsonb;
  member_user uuid;
  old_status text;
begin
  -- New people on the trip: they get an invitation.
  for new_member in
    select value from jsonb_array_elements(coalesce(new.members, '[]'::jsonb))
  loop
    if coalesce(new_member->>'role', 'member') = 'owner' then
      continue;
    end if;

    member_user := nullif(new_member->>'user_id', '')::uuid;
    old_member := null;

    if tg_op = 'UPDATE' then
      select value into old_member
      from jsonb_array_elements(coalesce(old.members, '[]'::jsonb))
      where value->>'user_id' = member_user::text
      limit 1;
    end if;

    if old_member is null then
      insert into public.notifications (user_id, actor_id, type, trip_id, trip_title)
      values (member_user, new.owner_id, 'trip_invite', new.id, new.title);
    elsif coalesce(old_member->>'status', 'invited') = 'invited'
      and new_member->>'status' = 'accepted' then
      insert into public.notifications (user_id, actor_id, type, trip_id, trip_title)
      values (new.owner_id, member_user, 'trip_invite_accepted', new.id, new.title);

      update public.notifications
      set read_at = coalesce(read_at, now())
      where user_id = member_user and trip_id = new.id and type = 'trip_invite';
    end if;
  end loop;

  if tg_op <> 'UPDATE' then
    return new;
  end if;

  -- People no longer on the trip.
  for old_member in
    select value from jsonb_array_elements(coalesce(old.members, '[]'::jsonb))
  loop
    if coalesce(old_member->>'role', 'member') = 'owner' then
      continue;
    end if;

    member_user := nullif(old_member->>'user_id', '')::uuid;

    if member_user is null or exists (
      select 1 from jsonb_array_elements(coalesce(new.members, '[]'::jsonb))
      where value->>'user_id' = member_user::text
    ) then
      continue;
    end if;

    old_status := coalesce(old_member->>'status', 'invited');

    if acting_user = member_user then
      insert into public.notifications (user_id, actor_id, type, trip_id, trip_title)
      values (
        new.owner_id,
        member_user,
        case when old_status = 'accepted' then 'trip_member_left' else 'trip_invite_declined' end,
        new.id,
        new.title
      );
    else
      insert into public.notifications (user_id, actor_id, type, trip_id, trip_title)
      values (
        member_user,
        new.owner_id,
        case when old_status = 'accepted' then 'trip_member_removed' else 'trip_invite_cancelled' end,
        new.id,
        new.title
      );
    end if;

    update public.notifications
    set read_at = coalesce(read_at, now())
    where user_id = member_user and trip_id = new.id and type = 'trip_invite';
  end loop;

  return new;
end;
$$;

revoke all on function public.notify_trip_member_changes() from public, anon, authenticated;

drop trigger if exists trips_notify_member_changes on public.trips;
create trigger trips_notify_member_changes
  after insert or update of members on public.trips
  for each row execute function public.notify_trip_member_changes();

-- New follower -> notification (once per follower until it is read).
create or replace function public.notify_new_follower()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.follower_id = new.following_id then
    return new;
  end if;

  if not exists (
    select 1 from public.notifications
    where user_id = new.following_id
      and actor_id = new.follower_id
      and type = 'new_follower'
      and read_at is null
  ) then
    insert into public.notifications (user_id, actor_id, type)
    values (new.following_id, new.follower_id, 'new_follower');
  end if;

  return new;
end;
$$;

revoke all on function public.notify_new_follower() from public, anon, authenticated;

drop trigger if exists user_followers_notify on public.user_followers;
create trigger user_followers_notify
  after insert on public.user_followers
  for each row execute function public.notify_new_follower();

-- New notifications arrive live in the app.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- Invitations that are still open get a notification, so they show up in the
-- list right away.
insert into public.notifications (user_id, actor_id, type, trip_id, trip_title, created_at)
select
  (member_item.value->>'user_id')::uuid,
  t.owner_id,
  'trip_invite',
  t.id,
  t.title,
  coalesce((member_item.value->>'created_at')::timestamptz, t.updated_at, now())
from public.trips t
cross join lateral jsonb_array_elements(coalesce(t.members, '[]'::jsonb)) as member_item(value)
where coalesce(member_item.value->>'role', 'member') <> 'owner'
  and coalesce(member_item.value->>'status', 'invited') = 'invited'
  and nullif(member_item.value->>'user_id', '') is not null
  and exists (select 1 from auth.users u where u.id = (member_item.value->>'user_id')::uuid)
  and not exists (
    select 1 from public.notifications n
    where n.user_id = (member_item.value->>'user_id')::uuid
      and n.trip_id = t.id
      and n.type = 'trip_invite'
  );

notify pgrst, 'reload schema';
