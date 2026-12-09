-- Trip reminders, sent as notifications (and so as pushes) once a day:
--   trip_starts_soon – two days before a trip starts, to everyone on it.
--   trip_incomplete  – a trip starting in 3 to 10 days that has no places
--                      yet, or places without a visit day (at most every
--                      6 days per person and trip).
-- Each trip keeps one of several texts (variant), so every trip reads a
-- little differently; the app and the push use the same texts.

alter table public.notifications add column if not exists variant smallint;
-- Facts the app shows on a reminder card: days left, places planned.
alter table public.notifications add column if not exists meta jsonb;

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications
  add constraint notifications_type_check check (type in (
    'trip_invite', 'trip_invite_accepted', 'trip_invite_declined',
    'trip_invite_cancelled', 'trip_member_left', 'trip_member_removed',
    'new_follower', 'follow_request', 'follow_request_accepted',
    'trip_starts_soon', 'trip_incomplete'
  ));

create index if not exists notifications_user_trip_type_idx
  on public.notifications (user_id, trip_id, type, created_at desc);

-- The push now also carries the reminder texts, with their own push title.
create or replace function public.send_notification_push()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  templates constant jsonb := '{
    "en": {"trip_invite": "{name} invited you to the trip “{title}”.", "trip_invite_accepted": "{name} accepted your invitation to “{title}”.", "trip_invite_declined": "{name} declined your invitation to “{title}”.", "trip_invite_cancelled": "{name} cancelled your invitation to “{title}”.", "trip_member_left": "{name} left the trip “{title}”.", "trip_member_removed": "{name} removed you from the trip “{title}”.", "new_follower": "{name} started following you.", "follow_request": "{name} wants to follow you.", "follow_request_accepted": "{name} accepted your follow request.", "someone": "Someone", "a_trip": "a trip"},
    "de": {"trip_invite": "{name} hat dich zum Trip „{title}“ eingeladen.", "trip_invite_accepted": "{name} hat deine Einladung zu „{title}“ angenommen.", "trip_invite_declined": "{name} hat deine Einladung zu „{title}“ abgelehnt.", "trip_invite_cancelled": "{name} hat deine Einladung zu „{title}“ zurückgezogen.", "trip_member_left": "{name} hat den Trip „{title}“ verlassen.", "trip_member_removed": "{name} hat dich aus dem Trip „{title}“ entfernt.", "new_follower": "{name} folgt dir jetzt.", "follow_request": "{name} möchte dir folgen.", "follow_request_accepted": "{name} hat deine Follow-Anfrage angenommen.", "someone": "Jemand", "a_trip": "einem Trip"},
    "sq": {"trip_invite": "{name} të ftoi në udhëtimin “{title}”.", "trip_invite_accepted": "{name} pranoi ftesën tënde për “{title}”.", "trip_invite_declined": "{name} refuzoi ftesën tënde për “{title}”.", "trip_invite_cancelled": "{name} anuloi ftesën tënde për “{title}”.", "trip_member_left": "{name} u largua nga udhëtimi “{title}”.", "trip_member_removed": "{name} të hoqi nga udhëtimi “{title}”.", "new_follower": "{name} filloi të të ndjekë.", "follow_request": "{name} dëshiron të të ndjekë.", "follow_request_accepted": "{name} pranoi kërkesën tënde për ndjekje.", "someone": "Dikush", "a_trip": "një udhëtim"},
    "fr": {"trip_invite": "{name} vous a invité au voyage « {title} ».", "trip_invite_accepted": "{name} a accepté votre invitation à « {title} ».", "trip_invite_declined": "{name} a refusé votre invitation à « {title} ».", "trip_invite_cancelled": "{name} a annulé votre invitation à « {title} ».", "trip_member_left": "{name} a quitté le voyage « {title} ».", "trip_member_removed": "{name} vous a retiré du voyage « {title} ».", "new_follower": "{name} vous suit désormais.", "follow_request": "{name} souhaite vous suivre.", "follow_request_accepted": "{name} a accepté votre demande d’abonnement.", "someone": "Quelqu’un", "a_trip": "un voyage"},
    "it": {"trip_invite": "{name} ti ha invitato al viaggio “{title}”.", "trip_invite_accepted": "{name} ha accettato il tuo invito a “{title}”.", "trip_invite_declined": "{name} ha rifiutato il tuo invito a “{title}”.", "trip_invite_cancelled": "{name} ha annullato il tuo invito a “{title}”.", "trip_member_left": "{name} ha lasciato il viaggio “{title}”.", "trip_member_removed": "{name} ti ha rimosso dal viaggio “{title}”.", "new_follower": "{name} ha iniziato a seguirti.", "follow_request": "{name} vuole seguirti.", "follow_request_accepted": "{name} ha accettato la tua richiesta di seguirlo.", "someone": "Qualcuno", "a_trip": "un viaggio"},
    "es": {"trip_invite": "{name} te invitó al viaje “{title}”.", "trip_invite_accepted": "{name} aceptó tu invitación a “{title}”.", "trip_invite_declined": "{name} rechazó tu invitación a “{title}”.", "trip_invite_cancelled": "{name} canceló tu invitación a “{title}”.", "trip_member_left": "{name} dejó el viaje “{title}”.", "trip_member_removed": "{name} te quitó del viaje “{title}”.", "new_follower": "{name} empezó a seguirte.", "follow_request": "{name} quiere seguirte.", "follow_request_accepted": "{name} aceptó tu solicitud de seguimiento.", "someone": "Alguien", "a_trip": "un viaje"}
  }'::jsonb;
  reminder_templates constant jsonb := '{
    "en": {
      "trip_starts_soon_title": "✈️ “{title}” starts in 2 days",
      "trip_starts_soon_0": "Pack your bags! Your trip “{title}” starts the day after tomorrow. 🎒",
      "trip_starts_soon_1": "48 hours to go: “{title}” is almost here. Albania is waiting for you! ☀️",
      "trip_starts_soon_2": "The countdown is on: “{title}” begins in 2 days. Take a last look at your plan. 🧭",
      "trip_starts_soon_3": "Only 2 more sleeps until “{title}”! Charge your phone and get excited. 🌊",
      "trip_incomplete_title": "🗺️ Finish planning “{title}”",
      "trip_incomplete_no_places_0": "“{title}” is still empty. Add a few places and make it yours! 📍",
      "trip_incomplete_no_places_1": "Your trip “{title}” needs some spots: restaurants, beaches and hidden gems are waiting. 🏖️",
      "trip_incomplete_no_places_2": "Don’t leave “{title}” blank! A couple of places and your plan is ready. ✨",
      "trip_incomplete_unscheduled_0": "Some places in “{title}” don’t have a day yet. Pick when you’ll visit them! 🗓️",
      "trip_incomplete_unscheduled_1": "Almost there! Choose the days for the open places in “{title}”. 🧭",
      "trip_incomplete_unscheduled_2": "“{title}” is nearly planned. Just set the visit days and you’re all set. ⏰"
    },
    "de": {
      "trip_starts_soon_title": "✈️ „{title}“ startet in 2 Tagen",
      "trip_starts_soon_0": "Koffer packen! Dein Trip „{title}“ startet übermorgen. 🎒",
      "trip_starts_soon_1": "Noch 48 Stunden: „{title}“ ist fast da. Albanien wartet auf dich! ☀️",
      "trip_starts_soon_2": "Der Countdown läuft: „{title}“ beginnt in 2 Tagen. Wirf noch einen Blick auf deinen Plan. 🧭",
      "trip_starts_soon_3": "Nur noch zweimal schlafen bis „{title}“! Handy laden und Vorfreude genießen. 🌊",
      "trip_incomplete_title": "🗺️ Plane „{title}“ fertig",
      "trip_incomplete_no_places_0": "„{title}“ ist noch leer. Füge ein paar Orte hinzu und mach ihn zu deinem Trip! 📍",
      "trip_incomplete_no_places_1": "Dein Trip „{title}“ braucht noch Ziele: Restaurants, Strände und Geheimtipps warten. 🏖️",
      "trip_incomplete_no_places_2": "Lass „{title}“ nicht leer! Ein paar Orte und dein Plan steht. ✨",
      "trip_incomplete_unscheduled_0": "Einige Orte in „{title}“ haben noch keinen Tag. Leg fest, wann du sie besuchst! 🗓️",
      "trip_incomplete_unscheduled_1": "Fast geschafft! Wähle die Tage für die offenen Orte in „{title}“. 🧭",
      "trip_incomplete_unscheduled_2": "„{title}“ ist fast fertig geplant. Nur noch die Besuchstage festlegen. ⏰"
    },
    "sq": {
      "trip_starts_soon_title": "✈️ “{title}” nis pas 2 ditësh",
      "trip_starts_soon_0": "Bëj gati çantat! Udhëtimi “{title}” nis pasnesër. 🎒",
      "trip_starts_soon_1": "Edhe 48 orë: “{title}” është pothuajse këtu. Shqipëria të pret! ☀️",
      "trip_starts_soon_2": "Numërimi mbrapsht ka nisur: “{title}” fillon pas 2 ditësh. Hidhi një sy të fundit planit. 🧭",
      "trip_starts_soon_3": "Edhe dy net deri te “{title}”! Mbush telefonin dhe gëzohu. 🌊",
      "trip_incomplete_title": "🗺️ Përfundo planin për “{title}”",
      "trip_incomplete_no_places_0": "“{title}” është ende bosh. Shto disa vende dhe bëje tëndin! 📍",
      "trip_incomplete_no_places_1": "Udhëtimi “{title}” ka nevojë për vende: restorante, plazhe dhe perla të fshehura të presin. 🏖️",
      "trip_incomplete_no_places_2": "Mos e lër “{title}” bosh! Disa vende dhe plani yt është gati. ✨",
      "trip_incomplete_unscheduled_0": "Disa vende në “{title}” nuk kanë ende ditë. Zgjidh kur do t’i vizitosh! 🗓️",
      "trip_incomplete_unscheduled_1": "Pothuajse gati! Zgjidh ditët për vendet e mbetura në “{title}”. 🧭",
      "trip_incomplete_unscheduled_2": "“{title}” është pothuajse i planifikuar. Vendos vetëm ditët e vizitës. ⏰"
    },
    "fr": {
      "trip_starts_soon_title": "✈️ « {title} » commence dans 2 jours",
      "trip_starts_soon_0": "Faites vos valises ! Votre voyage « {title} » commence après-demain. 🎒",
      "trip_starts_soon_1": "Plus que 48 heures : « {title} » arrive. L’Albanie vous attend ! ☀️",
      "trip_starts_soon_2": "Le compte à rebours est lancé : « {title} » commence dans 2 jours. Jetez un dernier œil à votre plan. 🧭",
      "trip_starts_soon_3": "Plus que deux nuits avant « {title} » ! Chargez votre téléphone et savourez l’attente. 🌊",
      "trip_incomplete_title": "🗺️ Terminez le plan de « {title} »",
      "trip_incomplete_no_places_0": "« {title} » est encore vide. Ajoutez quelques lieux et faites-en votre voyage ! 📍",
      "trip_incomplete_no_places_1": "Votre voyage « {title} » a besoin d’étapes : restaurants, plages et pépites cachées vous attendent. 🏖️",
      "trip_incomplete_no_places_2": "Ne laissez pas « {title} » vide ! Quelques lieux et votre plan est prêt. ✨",
      "trip_incomplete_unscheduled_0": "Certains lieux de « {title} » n’ont pas encore de jour. Choisissez quand les visiter ! 🗓️",
      "trip_incomplete_unscheduled_1": "Presque fini ! Choisissez les jours des lieux restants dans « {title} ». 🧭",
      "trip_incomplete_unscheduled_2": "« {title} » est presque planifié. Il ne reste qu’à fixer les jours de visite. ⏰"
    },
    "it": {
      "trip_starts_soon_title": "✈️ “{title}” inizia tra 2 giorni",
      "trip_starts_soon_0": "Prepara le valigie! Il tuo viaggio “{title}” inizia dopodomani. 🎒",
      "trip_starts_soon_1": "Mancano 48 ore: “{title}” è quasi qui. L’Albania ti aspetta! ☀️",
      "trip_starts_soon_2": "Il conto alla rovescia è iniziato: “{title}” parte tra 2 giorni. Dai un’ultima occhiata al piano. 🧭",
      "trip_starts_soon_3": "Ancora due notti e poi “{title}”! Carica il telefono e goditi l’attesa. 🌊",
      "trip_incomplete_title": "🗺️ Completa il piano di “{title}”",
      "trip_incomplete_no_places_0": "“{title}” è ancora vuoto. Aggiungi qualche luogo e rendilo tuo! 📍",
      "trip_incomplete_no_places_1": "Il tuo viaggio “{title}” ha bisogno di tappe: ristoranti, spiagge e gemme nascoste ti aspettano. 🏖️",
      "trip_incomplete_no_places_2": "Non lasciare “{title}” vuoto! Qualche luogo e il tuo piano è pronto. ✨",
      "trip_incomplete_unscheduled_0": "Alcuni luoghi in “{title}” non hanno ancora un giorno. Scegli quando visitarli! 🗓️",
      "trip_incomplete_unscheduled_1": "Ci sei quasi! Scegli i giorni per i luoghi rimasti in “{title}”. 🧭",
      "trip_incomplete_unscheduled_2": "“{title}” è quasi pianificato. Manca solo scegliere i giorni di visita. ⏰"
    },
    "es": {
      "trip_starts_soon_title": "✈️ “{title}” empieza en 2 días",
      "trip_starts_soon_0": "¡Haz las maletas! Tu viaje “{title}” empieza pasado mañana. 🎒",
      "trip_starts_soon_1": "Quedan 48 horas: “{title}” ya casi está aquí. ¡Albania te espera! ☀️",
      "trip_starts_soon_2": "La cuenta atrás ha empezado: “{title}” comienza en 2 días. Echa un último vistazo a tu plan. 🧭",
      "trip_starts_soon_3": "¡Solo dos noches más hasta “{title}”! Carga el móvil y disfruta la espera. 🌊",
      "trip_incomplete_title": "🗺️ Termina de planear “{title}”",
      "trip_incomplete_no_places_0": "“{title}” todavía está vacío. ¡Añade algunos lugares y hazlo tuyo! 📍",
      "trip_incomplete_no_places_1": "Tu viaje “{title}” necesita paradas: restaurantes, playas y joyas escondidas te esperan. 🏖️",
      "trip_incomplete_no_places_2": "¡No dejes “{title}” en blanco! Unos cuantos lugares y tu plan está listo. ✨",
      "trip_incomplete_unscheduled_0": "Algunos lugares de “{title}” aún no tienen día. ¡Elige cuándo visitarlos! 🗓️",
      "trip_incomplete_unscheduled_1": "¡Casi listo! Elige los días de los lugares pendientes en “{title}”. 🧭",
      "trip_incomplete_unscheduled_2": "“{title}” está casi planeado. Solo falta fijar los días de visita. ⏰"
    }
  }'::jsonb;
  lang text;
  texts jsonb;
  text_key text;
  trip_name text;
  push_title text := 'Dritë Guide';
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

  texts := coalesce(templates -> coalesce(lang, 'en'), templates -> 'en')
    || coalesce(reminder_templates -> coalesce(lang, 'en'), reminder_templates -> 'en');

  -- Reminders pick their text by reason and variant, e.g.
  -- trip_incomplete_no_places_2.
  text_key := new.type;
  if new.type in ('trip_starts_soon', 'trip_incomplete') then
    text_key := new.type
      || coalesce('_' || nullif(new.meta ->> 'reason', ''), '')
      || '_' || coalesce(new.variant, 0);
  end if;

  if texts ->> text_key is null then
    return new;
  end if;

  trip_name := coalesce(nullif(new.trip_title, ''), texts ->> 'a_trip');

  if texts ->> (new.type || '_title') is not null then
    push_title := replace(texts ->> (new.type || '_title'), '{title}', trip_name);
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
    replace(texts ->> text_key, '{name}', actor_name),
    '{title}',
    trip_name
  );

  select count(*)
    into unread_count
  from public.notifications
  where user_id = new.user_id
    and read_at is null;

  select jsonb_agg(
    jsonb_build_object(
      'to', token,
      'title', push_title,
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

-- Writes the day's reminders; returns how many were written.
create or replace function public.send_trip_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  today date := (now() at time zone 'Europe/Tirane')::date;
  written integer := 0;
  row_total integer;
begin
  -- Everyone on a trip: the owner and the members who accepted.
  with trip_facts as (
    select
      t.id,
      t.title,
      t.start_date,
      -- One fixed text per trip.
      ((hashtext(t.id::text) % 4) + 4) % 4 as variant,
      (select count(*) from jsonb_array_elements(coalesce(t.places, '[]'::jsonb))) as total,
      (select count(*) from jsonb_array_elements(coalesce(t.places, '[]'::jsonb)) p
        where nullif(p.value ->> 'visit_date', '') is not null) as scheduled,
      t.owner_id,
      t.members
    from public.trips t
    where t.deleted_at is null
      and t.start_date = today + 2
  ),
  recipients as (
    select distinct f.*, r.user_id
    from trip_facts f
    cross join lateral (
      select f.owner_id as user_id
      union
      select (m.value ->> 'user_id')::uuid
      from jsonb_array_elements(coalesce(f.members, '[]'::jsonb)) m
      where m.value ->> 'status' = 'accepted'
        and nullif(m.value ->> 'user_id', '') is not null
    ) r
    where r.user_id is not null
  )
  insert into public.notifications (user_id, actor_id, type, trip_id, trip_title, variant, meta)
  select
    r.user_id, null, 'trip_starts_soon', r.id, r.title, r.variant,
    jsonb_build_object('days', 2, 'total', r.total, 'scheduled', r.scheduled)
  from recipients r
  where exists (select 1 from auth.users u where u.id = r.user_id)
    and not exists (
      select 1 from public.notifications n
      where n.user_id = r.user_id
        and n.trip_id = r.id
        and n.type = 'trip_starts_soon'
        and n.created_at > now() - interval '5 days'
    );

  get diagnostics row_total = row_count;
  written := written + row_total;

  with trip_facts as (
    select
      t.id,
      t.title,
      ((hashtext(t.id::text) % 3) + 3) % 3 as variant,
      (select count(*) from jsonb_array_elements(coalesce(t.places, '[]'::jsonb))) as total,
      (select count(*) from jsonb_array_elements(coalesce(t.places, '[]'::jsonb)) p
        where nullif(p.value ->> 'visit_date', '') is not null) as scheduled,
      t.start_date - today as days,
      t.owner_id,
      t.members
    from public.trips t
    where t.deleted_at is null
      and t.start_date between today + 3 and today + 10
  ),
  unfinished as (
    select * from trip_facts where total = 0 or scheduled < total
  ),
  recipients as (
    select distinct f.*, r.user_id
    from unfinished f
    cross join lateral (
      select f.owner_id as user_id
      union
      select (m.value ->> 'user_id')::uuid
      from jsonb_array_elements(coalesce(f.members, '[]'::jsonb)) m
      where m.value ->> 'status' = 'accepted'
        and nullif(m.value ->> 'user_id', '') is not null
    ) r
    where r.user_id is not null
  )
  insert into public.notifications (user_id, actor_id, type, trip_id, trip_title, variant, meta)
  select
    r.user_id, null, 'trip_incomplete', r.id, r.title, r.variant,
    jsonb_build_object(
      'reason', case when r.total = 0 then 'no_places' else 'unscheduled' end,
      'days', r.days,
      'total', r.total,
      'scheduled', r.scheduled
    )
  from recipients r
  where exists (select 1 from auth.users u where u.id = r.user_id)
    and not exists (
      select 1 from public.notifications n
      where n.user_id = r.user_id
        and n.trip_id = r.id
        and n.type = 'trip_incomplete'
        and n.created_at > now() - interval '6 days'
    );

  get diagnostics row_total = row_count;
  written := written + row_total;

  return written;
end;
$$;

revoke all on function public.send_trip_reminders() from public, anon, authenticated;

-- Every morning at 07:00 UTC (08:00 or 09:00 in Albania).
create extension if not exists pg_cron;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'trip-reminders') then
    perform cron.unschedule('trip-reminders');
  end if;

  perform cron.schedule('trip-reminders', '0 7 * * *', 'select public.send_trip_reminders();');
end;
$$;

notify pgrst, 'reload schema';
