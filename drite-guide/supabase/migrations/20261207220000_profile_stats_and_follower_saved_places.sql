-- Public profile numbers and saved places for followers.
--
-- * Everyone sees how many places a user saved and how many trips they have
--   (own trips plus trips they joined). Only the numbers: trips stay private.
-- * People who follow a user can see which places that user saved.

create or replace function public.get_profile_stats(target_user uuid)
returns table (saved_places_count bigint, trips_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from public.saved_places sp where sp.user_id = target_user),
    (
      select count(*) from public.trips t
      where t.owner_id = target_user
        or t.members @> jsonb_build_array(
          jsonb_build_object('user_id', target_user::text, 'status', 'accepted')
        )
    );
$$;

revoke all on function public.get_profile_stats(uuid) from public;
grant execute on function public.get_profile_stats(uuid) to anon, authenticated;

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
    )
  );

notify pgrst, 'reload schema';
