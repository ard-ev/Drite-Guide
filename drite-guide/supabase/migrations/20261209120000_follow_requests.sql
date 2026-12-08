-- Following someone is now a request: the row starts as 'pending' and only
-- counts (followers, mutual followers, saved places) once the followed user
-- accepts it. Declining or removing a follower deletes the row.

alter table public.user_followers
  add column if not exists status text not null default 'pending',
  add column if not exists accepted_at timestamptz;

-- Everyone who already followed someone keeps that follow.
update public.user_followers
set status = 'accepted', accepted_at = coalesce(accepted_at, created_at)
where status = 'pending';

alter table public.user_followers
  drop constraint if exists user_followers_status_check;
alter table public.user_followers
  add constraint user_followers_status_check check (status in ('pending', 'accepted'));

create index if not exists user_followers_following_status_idx
  on public.user_followers (following_id, status);

-- New rows are always requests; only the followed user may accept, and an
-- accepted follow cannot go back to pending or change who it links.
create or replace function public.guard_user_followers()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.accepted_at := null;
    return new;
  end if;

  if new.follower_id is distinct from old.follower_id
    or new.following_id is distinct from old.following_id
    or new.created_at is distinct from old.created_at then
    raise exception 'A follow cannot be changed.';
  end if;

  if old.status = 'accepted' and new.status <> 'accepted' then
    raise exception 'An accepted follow cannot go back to pending.';
  end if;

  if new.status = 'accepted' and old.status = 'pending' then
    new.accepted_at := now();
  else
    new.accepted_at := old.accepted_at;
  end if;

  return new;
end;
$$;

revoke all on function public.guard_user_followers() from public, anon, authenticated;

drop trigger if exists user_followers_guard on public.user_followers;
create trigger user_followers_guard
  before insert or update on public.user_followers
  for each row execute function public.guard_user_followers();

-- Accepted follows are public; a pending request is visible only to the two
-- people it concerns.
drop policy if exists "Users can view followers" on public.user_followers;
create policy "Users can view followers"
  on public.user_followers
  for select
  to authenticated
  using (
    status = 'accepted'
    or follower_id = (select auth.uid())
    or following_id = (select auth.uid())
  );

drop policy if exists "Users can accept follow requests" on public.user_followers;
create policy "Users can accept follow requests"
  on public.user_followers
  for update
  to authenticated
  using (following_id = (select auth.uid()))
  with check (following_id = (select auth.uid()));

-- The follower can unfollow or cancel the request; the followed user can
-- decline the request or remove a follower.
drop policy if exists "Users can unfollow as themselves" on public.user_followers;
create policy "Users can unfollow as themselves"
  on public.user_followers
  for delete
  to authenticated
  using (
    follower_id = (select auth.uid())
    or following_id = (select auth.uid())
  );

create or replace function public.are_mutual_followers(first_user uuid, second_user uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.user_followers
    where follower_id = first_user and following_id = second_user and status = 'accepted'
  ) and exists (
    select 1 from public.user_followers
    where follower_id = second_user and following_id = first_user and status = 'accepted'
  );
$$;

drop policy if exists "Followers can read saved places" on public.saved_places;
create policy "Followers can read saved places"
  on public.saved_places
  for select
  to authenticated
  using (
    exists (
      select 1 from public.user_followers f
      where f.follower_id = (select auth.uid())
        and f.following_id = saved_places.user_id
        and f.status = 'accepted'
    )
  );

-- Notifications: a request notifies the followed user, accepting notifies
-- the follower, and a declined or cancelled request removes the notification.
alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (type in (
    'trip_invite', 'trip_invite_accepted', 'trip_invite_declined',
    'trip_invite_cancelled', 'trip_member_left', 'trip_member_removed',
    'new_follower', 'follow_request', 'follow_request_accepted'
  ));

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

  delete from public.notifications
  where user_id = new.following_id
    and actor_id = new.follower_id
    and type in ('follow_request', 'new_follower');

  insert into public.notifications (user_id, actor_id, type)
  values (new.following_id, new.follower_id, 'follow_request');

  return new;
end;
$$;

create or replace function public.notify_follow_request_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    if old.status = 'pending' and new.status = 'accepted' then
      -- The request is answered: it now reads as "X follows you".
      update public.notifications
      set type = 'new_follower', read_at = coalesce(read_at, now())
      where user_id = new.following_id
        and actor_id = new.follower_id
        and type = 'follow_request';

      insert into public.notifications (user_id, actor_id, type)
      values (new.follower_id, new.following_id, 'follow_request_accepted');
    end if;
    return new;
  end if;

  if old.status = 'pending' then
    delete from public.notifications
    where user_id = old.following_id
      and actor_id = old.follower_id
      and type = 'follow_request';
  end if;
  return old;
end;
$$;

revoke all on function public.notify_follow_request_change() from public, anon, authenticated;

drop trigger if exists user_followers_notify_change on public.user_followers;
create trigger user_followers_notify_change
  after update or delete on public.user_followers
  for each row execute function public.notify_follow_request_change();

-- Push texts for the two new notification types, added to the existing
-- per-language templates of send_notification_push.
do $$
declare
  def text := pg_get_functiondef('public.send_notification_push()'::regprocedure);
begin
  if position('follow_request' in def) = 0 then
    def := replace(def, '"new_follower": "{name} started following you."',
      '"new_follower": "{name} started following you.", "follow_request": "{name} wants to follow you.", "follow_request_accepted": "{name} accepted your follow request."');
    def := replace(def, '"new_follower": "{name} folgt dir jetzt."',
      '"new_follower": "{name} folgt dir jetzt.", "follow_request": "{name} möchte dir folgen.", "follow_request_accepted": "{name} hat deine Follow-Anfrage angenommen."');
    def := replace(def, '"new_follower": "{name} filloi të të ndjekë."',
      '"new_follower": "{name} filloi të të ndjekë.", "follow_request": "{name} dëshiron të të ndjekë.", "follow_request_accepted": "{name} pranoi kërkesën tënde për ndjekje."');
    def := replace(def, '"new_follower": "{name} vous suit désormais."',
      '"new_follower": "{name} vous suit désormais.", "follow_request": "{name} souhaite vous suivre.", "follow_request_accepted": "{name} a accepté votre demande d’abonnement."');
    def := replace(def, '"new_follower": "{name} ha iniziato a seguirti."',
      '"new_follower": "{name} ha iniziato a seguirti.", "follow_request": "{name} vuole seguirti.", "follow_request_accepted": "{name} ha accettato la tua richiesta di seguirlo."');
    def := replace(def, '"new_follower": "{name} empezó a seguirte."',
      '"new_follower": "{name} empezó a seguirte.", "follow_request": "{name} quiere seguirte.", "follow_request_accepted": "{name} aceptó tu solicitud de seguimiento."');
    execute def;
  end if;
end;
$$;

notify pgrst, 'reload schema';
