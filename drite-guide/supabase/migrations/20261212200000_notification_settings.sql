-- The notification switches in the app were only kept on the phone, so the
-- server sent every push anyway (only "Push notifications" worked, by
-- removing the device token). The app now also stores them here, and the
-- push trigger checks them before it sends.

alter table public.user_profile
  add column if not exists notification_settings jsonb not null default '{}'::jsonb;

-- Users may write their own switches (the update policy limits rows to their
-- own profile). No select grant: other people must not read them.
grant update (notification_settings) on public.user_profile to authenticated;

-- Whether a notification of this type should also go out as a push.
-- Switches that are missing count as on, like in the app.
create or replace function public.notification_push_wanted(p_user_id uuid, p_type text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select
        (s.settings ->> 'pushNotifications') is distinct from 'false'
        and (
          p_type not like 'trip\_%'
          or (s.settings ->> 'tripUpdates') is distinct from 'false'
        )
      from (
        select notification_settings as settings
        from public.user_profile
        where id = p_user_id
      ) as s
    ),
    true
  );
$$;

revoke all on function public.notification_push_wanted(uuid, text) from public, anon;

-- Same trigger as before, now only for notifications the user wants as push.
-- The notification itself is still written and shown in the app.
drop trigger if exists notifications_send_push on public.notifications;
create trigger notifications_send_push
  after insert on public.notifications
  for each row
  when (public.notification_push_wanted(new.user_id, new.type))
  execute function public.send_notification_push();
