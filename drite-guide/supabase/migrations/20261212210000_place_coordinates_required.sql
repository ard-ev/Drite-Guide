-- Every place needs coordinates: without them it shows up in its city and
-- category but silently never appears on the map. The range is Albania with
-- a little margin, so swapped latitude/longitude or a typo is rejected too.

alter table public.places
  alter column latitude set not null,
  alter column longitude set not null;

alter table public.places
  drop constraint if exists places_coordinates_in_albania;

alter table public.places
  add constraint places_coordinates_in_albania
  check (
    latitude between 39 and 43.5
    and longitude between 18.5 and 21.5
  );
