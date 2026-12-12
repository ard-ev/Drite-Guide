-- Limits for what people type into trips, checked by the database so a
-- changed app cannot store more (the app uses the same numbers in
-- src/utils/tripInput.js). Notes are plain text: no HTML / script tags.

create or replace function public.trip_text_is_safe(value text, max_length integer)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select value is null
    or (char_length(value) <= max_length and value !~ '[<>]');
$$;

-- Visits are stored in trips.places (jsonb array). At most 200 visits, each
-- note at most 500 characters, plain text.
create or replace function public.trip_places_are_safe(places jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select places is null
    or (
      jsonb_typeof(places) = 'array'
      and jsonb_array_length(places) <= 200
      and not exists (
        select 1
        from jsonb_array_elements(places) as visit
        where jsonb_typeof(visit) = 'object'
          and not public.trip_text_is_safe(visit ->> 'note', 500)
      )
    );
$$;

alter table public.trips
  add constraint trips_title_safe check (public.trip_text_is_safe(title, 80)),
  add constraint trips_description_safe check (public.trip_text_is_safe(description, 500)),
  add constraint trips_shared_note_safe check (public.trip_text_is_safe(shared_note, 2000)),
  add constraint trips_places_safe check (public.trip_places_are_safe(places));
