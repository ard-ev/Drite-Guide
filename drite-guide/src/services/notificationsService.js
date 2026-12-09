import { assertSupabaseConfigured, supabase } from '../lib/supabase';
import { throwIfSupabaseError } from './supabaseService';

const NOTIFICATION_LIMIT = 60;
const ACTOR_SELECT = 'id,first_name,last_name,username,profile_picture_path';

// Notifications are written by the database (trip invites and what happened
// to them, new followers); the app only reads them and marks them read.
export async function getNotifications() {
  assertSupabaseConfigured();

  const { data, error } = await supabase
    .from('notifications')
    .select('id,type,actor_id,trip_id,trip_title,variant,meta,read_at,created_at')
    .order('created_at', { ascending: false })
    .limit(NOTIFICATION_LIMIT);

  throwIfSupabaseError(error, 'Could not load notifications.');

  const notifications = data || [];
  const actorIds = [
    ...new Set(notifications.map((item) => item.actor_id).filter(Boolean)),
  ];

  if (actorIds.length === 0) {
    return notifications.map((item) => ({ ...item, actor: null }));
  }

  const { data: actors, error: actorsError } = await supabase
    .from('user_profile')
    .select(ACTOR_SELECT)
    .in('id', actorIds);

  throwIfSupabaseError(actorsError, 'Could not load notifications.');

  const actorById = new Map((actors || []).map((actor) => [actor.id, actor]));

  return notifications.map((item) => ({
    ...item,
    actor: actorById.get(item.actor_id) || null,
  }));
}

export async function markNotificationsRead(ids) {
  assertSupabaseConfigured();

  const unreadIds = (ids || []).filter(Boolean);

  if (unreadIds.length === 0) {
    return;
  }

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .in('id', unreadIds)
    .is('read_at', null);

  throwIfSupabaseError(error, 'Could not update notifications.');
}

export async function markNotificationUnread(id) {
  assertSupabaseConfigured();

  const { error } = await supabase
    .from('notifications')
    .update({ read_at: null })
    .eq('id', id);

  throwIfSupabaseError(error, 'Could not update notifications.');
}

export async function deleteNotification(id) {
  assertSupabaseConfigured();

  const { error } = await supabase.from('notifications').delete().eq('id', id);

  throwIfSupabaseError(error, 'Could not delete this notification.');
}
