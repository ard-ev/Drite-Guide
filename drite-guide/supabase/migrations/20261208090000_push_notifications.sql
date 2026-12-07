-- Push notifications: every device a user signs in on registers its Expo push
-- token, and each new row in public.notifications is also sent to those
-- devices through Expo's push service, in the user's app language.

create table if not exists public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists push_tokens_user_id_idx on public.push_tokens (user_id);

alter table public.push_tokens enable row level security;

-- No direct access: devices go through the two functions below, so a token
-- moves to whoever signs in on that device last.
revoke all on public.push_tokens from anon, authenticated;

create or replace function public.register_push_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in.';
  end if;

  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[.+\]$' then
    raise exception 'Invalid push token.';
  end if;

  if p_platform not in ('ios', 'android') then
    raise exception 'Invalid platform.';
  end if;

  insert into public.push_tokens (token, user_id, platform)
  values (p_token, auth.uid(), p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        updated_at = now();
end;
$$;

-- Sign-out already ended the session when the device removes its token, so
-- the (unguessable) token itself is the proof of ownership here.
create or replace function public.unregister_push_token(p_token text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.push_tokens
  where token = p_token;
end;
$$;

revoke all on function public.register_push_token(text, text) from public, anon;
revoke all on function public.unregister_push_token(text) from public;
grant execute on function public.register_push_token(text, text) to authenticated;
grant execute on function public.unregister_push_token(text) to anon, authenticated;

create or replace function public.send_notification_push()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  templates constant jsonb := '{
    "en": {"trip_invite": "{name} invited you to the trip “{title}”.", "trip_invite_accepted": "{name} accepted your invitation to “{title}”.", "trip_invite_declined": "{name} declined your invitation to “{title}”.", "trip_invite_cancelled": "{name} cancelled your invitation to “{title}”.", "trip_member_left": "{name} left the trip “{title}”.", "trip_member_removed": "{name} removed you from the trip “{title}”.", "new_follower": "{name} started following you.", "someone": "Someone", "a_trip": "a trip"},
    "de": {"trip_invite": "{name} hat dich zum Trip „{title}“ eingeladen.", "trip_invite_accepted": "{name} hat deine Einladung zu „{title}“ angenommen.", "trip_invite_declined": "{name} hat deine Einladung zu „{title}“ abgelehnt.", "trip_invite_cancelled": "{name} hat deine Einladung zu „{title}“ zurückgezogen.", "trip_member_left": "{name} hat den Trip „{title}“ verlassen.", "trip_member_removed": "{name} hat dich aus dem Trip „{title}“ entfernt.", "new_follower": "{name} folgt dir jetzt.", "someone": "Jemand", "a_trip": "einem Trip"},
    "sq": {"trip_invite": "{name} të ftoi në udhëtimin “{title}”.", "trip_invite_accepted": "{name} pranoi ftesën tënde për “{title}”.", "trip_invite_declined": "{name} refuzoi ftesën tënde për “{title}”.", "trip_invite_cancelled": "{name} anuloi ftesën tënde për “{title}”.", "trip_member_left": "{name} u largua nga udhëtimi “{title}”.", "trip_member_removed": "{name} të hoqi nga udhëtimi “{title}”.", "new_follower": "{name} filloi të të ndjekë.", "someone": "Dikush", "a_trip": "një udhëtim"},
    "fr": {"trip_invite": "{name} vous a invité au voyage « {title} ».", "trip_invite_accepted": "{name} a accepté votre invitation à « {title} ».", "trip_invite_declined": "{name} a refusé votre invitation à « {title} ».", "trip_invite_cancelled": "{name} a annulé votre invitation à « {title} ».", "trip_member_left": "{name} a quitté le voyage « {title} ».", "trip_member_removed": "{name} vous a retiré du voyage « {title} ».", "new_follower": "{name} vous suit désormais.", "someone": "Quelqu’un", "a_trip": "un voyage"},
    "it": {"trip_invite": "{name} ti ha invitato al viaggio “{title}”.", "trip_invite_accepted": "{name} ha accettato il tuo invito a “{title}”.", "trip_invite_declined": "{name} ha rifiutato il tuo invito a “{title}”.", "trip_invite_cancelled": "{name} ha annullato il tuo invito a “{title}”.", "trip_member_left": "{name} ha lasciato il viaggio “{title}”.", "trip_member_removed": "{name} ti ha rimosso dal viaggio “{title}”.", "new_follower": "{name} ha iniziato a seguirti.", "someone": "Qualcuno", "a_trip": "un viaggio"},
    "es": {"trip_invite": "{name} te invitó al viaje “{title}”.", "trip_invite_accepted": "{name} aceptó tu invitación a “{title}”.", "trip_invite_declined": "{name} rechazó tu invitación a “{title}”.", "trip_invite_cancelled": "{name} canceló tu invitación a “{title}”.", "trip_member_left": "{name} dejó el viaje “{title}”.", "trip_member_removed": "{name} te quitó del viaje “{title}”.", "new_follower": "{name} empezó a seguirte.", "someone": "Alguien", "a_trip": "un viaje"}
  }'::jsonb;
  lang text;
  texts jsonb;
  actor_name text;
  actor_username text;
  body text;
  unread_count integer;
  messages jsonb;
begin
  if not exists (select 1 from public.push_tokens where user_id = new.user_id) then
    return new;
  end if;

  select coalesce(nullif(preferred_language, ''), 'en')
    into lang
  from public.user_profile
  where id = new.user_id;

  texts := coalesce(templates -> coalesce(lang, 'en'), templates -> 'en');

  if texts ->> new.type is null then
    return new;
  end if;

  select
    nullif(trim(concat_ws(' ', first_name, last_name)), ''),
    username
    into actor_name, actor_username
  from public.user_profile
  where id = new.actor_id;

  actor_name := coalesce(
    actor_name,
    case when actor_username is not null then '@' || actor_username end,
    texts ->> 'someone'
  );

  body := replace(
    replace(texts ->> new.type, '{name}', actor_name),
    '{title}',
    coalesce(nullif(new.trip_title, ''), texts ->> 'a_trip')
  );

  select count(*)
    into unread_count
  from public.notifications
  where user_id = new.user_id
    and read_at is null;

  select jsonb_agg(
    jsonb_build_object(
      'to', token,
      'title', 'Dritë Guide',
      'body', body,
      'sound', 'default',
      'badge', unread_count,
      'channelId', 'default',
      'priority', 'high',
      'data', jsonb_build_object(
        'notificationId', new.id,
        'type', new.type,
        'tripId', new.trip_id,
        'actorUsername', actor_username
      )
    )
  )
    into messages
  from public.push_tokens
  where user_id = new.user_id;

  perform net.http_post(
    url := 'https://exp.host/--/api/v2/push/send',
    body := messages,
    headers := '{"Content-Type": "application/json", "Accept": "application/json"}'::jsonb
  );

  return new;
exception
  when others then
    -- A failed push must never block the notification itself.
    raise warning 'send_notification_push failed: %', sqlerrm;
    return new;
end;
$$;

revoke all on function public.send_notification_push() from public, anon, authenticated;

drop trigger if exists notifications_send_push on public.notifications;
create trigger notifications_send_push
  after insert on public.notifications
  for each row
  execute function public.send_notification_push();
