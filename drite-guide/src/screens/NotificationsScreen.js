import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';

import ProfileAvatar from '../components/ProfileAvatar';
import SwipeToDeleteRow from '../components/SwipeToDeleteRow';
import confirmDelete from '../utils/confirmDelete';
import { getProfileDisplayName } from '../components/TripFriendPicker';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTranslation } from '../context/TranslationContext';
import colors from '../theme/colors';
import { raisedButton, raisedLightButton } from '../theme/buttons';
import { acceptFollowRequest, declineFollowRequest } from '../services/profileService';
import { getSupabaseErrorMessage } from '../services/supabaseService';
import BackButton from '../components/BackButton';

const MESSAGE_KEY_BY_TYPE = {
  trip_invite: 'notificationInbox.tripInvite',
  trip_invite_accepted: 'notificationInbox.tripInviteAccepted',
  trip_invite_declined: 'notificationInbox.tripInviteDeclined',
  trip_invite_cancelled: 'notificationInbox.tripInviteCancelled',
  trip_member_left: 'notificationInbox.tripMemberLeft',
  trip_member_removed: 'notificationInbox.tripMemberRemoved',
  new_follower: 'notificationInbox.newFollower',
  follow_request: 'notificationInbox.followRequest',
  follow_request_accepted: 'notificationInbox.followRequestAccepted',
};

// Trip reminders, written by the daily job in the database. Each trip keeps
// one of several texts (variant), the same as in its push.
const REMINDER_TYPES = new Set(['trip_starts_soon', 'trip_incomplete']);
const REMINDER_AMBER = '#D97706';

function getReminderMessageKey(item) {
  const variant = Number(item.variant) || 0;

  if (item.type === 'trip_starts_soon') {
    return `notificationInbox.tripStartsSoon${variant}`;
  }

  const reason = item.meta?.reason === 'no_places' ? 'NoPlaces' : 'Unscheduled';
  return `notificationInbox.tripIncomplete${reason}${variant}`;
}

// The tile in place of the avatar: a red countdown before the trip, an amber
// map for a plan that still needs work.
function ReminderTile({ item, t }) {
  if (item.type === 'trip_starts_soon') {
    return (
      <View style={styles.avatarWrap}>
        <View style={[styles.reminderTile, styles.reminderTileSoon]}>
          <Text style={styles.reminderTileNumber}>{item.meta?.days ?? 2}</Text>
          <Text style={styles.reminderTileUnit}>{t('notificationInbox.reminderDays')}</Text>
        </View>
        <View style={[styles.typeBadge, styles.typeBadgeTop]}>
          <Ionicons name="airplane" size={11} color="#FFFFFF" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.avatarWrap}>
      <View style={[styles.reminderTile, styles.reminderTileIncomplete]}>
        <Ionicons name="map-outline" size={22} color={REMINDER_AMBER} />
      </View>
      <View style={[styles.typeBadge, styles.typeBadgeAmber]}>
        <Ionicons name="create-outline" size={11} color="#FFFFFF" />
      </View>
    </View>
  );
}

// Above the text: what kind of reminder; below it, for an unfinished plan, how
// many places already have a day.
function ReminderEyebrow({ item, t }) {
  const isSoon = item.type === 'trip_starts_soon';

  return (
    <Text style={[styles.reminderEyebrow, !isSoon && styles.reminderEyebrowAmber]}>
      {t(isSoon ? 'notificationInbox.reminderStartsSoon' : 'notificationInbox.reminderIncomplete')}
    </Text>
  );
}

function ReminderProgress({ item, t }) {
  if (item.type !== 'trip_incomplete') {
    return null;
  }

  const total = Number(item.meta?.total) || 0;
  const scheduled = Math.min(Number(item.meta?.scheduled) || 0, total);
  const share = total > 0 ? scheduled / total : 0;

  return (
    <View style={styles.reminderProgress}>
      {total > 0 ? (
        <View style={styles.reminderTrack}>
          <View style={[styles.reminderFill, { width: `${Math.max(share * 100, 6)}%` }]} />
        </View>
      ) : null}
      <Text style={styles.reminderProgressText}>
        {total > 0
          ? t('notificationInbox.reminderPlacesPlanned', { scheduled, total })
          : t('notificationInbox.reminderNoPlaces')}
      </Text>
    </View>
  );
}

// Types that open the other person's profile.
const OPENS_PROFILE = new Set(['new_follower', 'follow_request', 'follow_request_accepted']);

const ICON_BY_TYPE = {
  trip_invite: 'mail-outline',
  trip_invite_accepted: 'checkmark-circle-outline',
  trip_invite_declined: 'close-circle-outline',
  trip_invite_cancelled: 'close-circle-outline',
  trip_member_left: 'exit-outline',
  trip_member_removed: 'remove-circle-outline',
  new_follower: 'person-add-outline',
  follow_request: 'person-add-outline',
  follow_request_accepted: 'people-outline',
};

// Types whose trip the user can still open.
const OPENS_TRIP = new Set([
  'trip_invite',
  'trip_invite_accepted',
  'trip_invite_declined',
  'trip_member_left',
  'trip_starts_soon',
  'trip_incomplete',
]);

function getTimeAgo(createdAt, t) {
  const minutes = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);

  if (!Number.isFinite(minutes) || minutes < 1) return t('notificationInbox.justNow');
  if (minutes < 60) return t('notificationInbox.minutesAgo', { count: minutes });

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('notificationInbox.hoursAgo', { count: hours });

  return t('notificationInbox.daysAgo', { count: Math.floor(hours / 24) });
}

export default function NotificationsScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const {
    currentUser,
    getTripInvites,
    getTrips,
    acceptTripInvite,
    declineTripInvite,
    refreshTrips,
  } = useAuth();
  const {
    notifications,
    isLoading,
    refreshNotifications,
    unreadCount,
    markAllRead,
    setNotificationRead,
    removeNotification,
  } = useNotifications();
  const [respondingTripId, setRespondingTripId] = useState(null);
  const [respondingFollowId, setRespondingFollowId] = useState(null);
  // Only one row shows its delete button at a time.
  const [openSwipeId, setOpenSwipeId] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const pendingInviteIds = new Set(getTripInvites().map((trip) => String(trip.id)));
  const acceptedTripIds = new Set(getTrips().map((trip) => String(trip.id)));

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([refreshNotifications(), refreshTrips?.()]);
    setIsRefreshing(false);
  };

  const handleRespond = async (tripId, accept) => {
    setRespondingTripId(tripId);
    const result = accept ? await acceptTripInvite(tripId) : await declineTripInvite(tripId);
    setRespondingTripId(null);

    if (!result.success) {
      Alert.alert(
        accept ? t('tripInvites.acceptFailed') : t('tripInvites.declineFailed'),
        result.message
      );
      return;
    }

    refreshNotifications();

    if (accept) {
      navigation.navigate('TripDetails', { tripId });
    }
  };

  // Accepting turns the request into "X started following you"; declining
  // removes it. The database updates the notification in both cases.
  const handleFollowRequest = async (item, accept) => {
    if (!item.actor_id || !currentUser?.id) return;

    setRespondingFollowId(item.id);

    try {
      if (accept) {
        await acceptFollowRequest(item.actor_id, currentUser.id);
      } else {
        await declineFollowRequest(item.actor_id, currentUser.id);
      }
    } catch (error) {
      Alert.alert(
        t('notificationInbox.followRequestFailed'),
        getSupabaseErrorMessage(error, t('notificationInbox.followRequestFailed'))
      );
    } finally {
      setRespondingFollowId(null);
      refreshNotifications();
    }
  };

  // A notification stays unread until the user opens it, ticks it, or uses
  // "mark all as read" in the header.
  const handleOpen = (item) => {
    // A tap on an open row just closes it again.
    if (openSwipeId) {
      setOpenSwipeId(null);
      return;
    }

    if (!item.read_at) {
      setNotificationRead(item.id, true);
    }

    if (OPENS_PROFILE.has(item.type) && item.actor?.username) {
      navigation.navigate('Profile', { username: item.actor.username, profile: item.actor });
      return;
    }

    if (item.trip_id && OPENS_TRIP.has(item.type)) {
      const tripId = String(item.trip_id);

      if (item.type === 'trip_invite' && !pendingInviteIds.has(tripId) && !acceptedTripIds.has(tripId)) {
        return;
      }

      navigation.navigate('TripDetails', { tripId: item.trip_id });
    }
  };

  const handleLongPress = (item) => {
    confirmDelete({
      t,
      title: t('deleteActions.deleteNotificationTitle'),
      onConfirm: () => removeNotification(item.id),
    });
  };

  const renderInviteState = (item) => {
    const tripId = String(item.trip_id || '');

    if (pendingInviteIds.has(tripId)) {
      const isResponding = respondingTripId === item.trip_id;

      return (
        <View style={styles.inviteButtons}>
          <TouchableOpacity
            style={[styles.inviteButton, styles.inviteAccept]}
            activeOpacity={0.88}
            disabled={Boolean(respondingTripId)}
            onPress={() => handleRespond(item.trip_id, true)}
          >
            {isResponding ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={styles.inviteAcceptText}>{t('tripInvites.accept')}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.inviteButton, styles.inviteDecline]}
            activeOpacity={0.88}
            disabled={Boolean(respondingTripId)}
            onPress={() => handleRespond(item.trip_id, false)}
          >
            <Text style={styles.inviteDeclineText}>{t('tripInvites.decline')}</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <Text style={styles.stateText}>
        {acceptedTripIds.has(tripId) ? t('notificationInbox.accepted') : t('notificationInbox.noLongerOpen')}
      </Text>
    );
  };

  const renderFollowRequest = (item) => {
    const isResponding = respondingFollowId === item.id;

    return (
      <View style={styles.inviteButtons}>
        <TouchableOpacity
          style={[styles.inviteButton, styles.inviteAccept]}
          activeOpacity={0.88}
          disabled={Boolean(respondingFollowId)}
          onPress={() => handleFollowRequest(item, true)}
        >
          {isResponding ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.inviteAcceptText}>{t('tripInvites.accept')}</Text>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.inviteButton, styles.inviteDecline]}
          activeOpacity={0.88}
          disabled={Boolean(respondingFollowId)}
          onPress={() => handleFollowRequest(item, false)}
        >
          <Text style={styles.inviteDeclineText}>{t('tripInvites.decline')}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <StatusBar style="dark" />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          onScrollBeginDrag={() => setOpenSwipeId(null)}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={handleRefresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.headerRow}>
            <BackButton />
            <Text style={styles.headerTitle}>{t('notificationInbox.title')}</Text>
            <TouchableOpacity
              style={[styles.iconButton, unreadCount === 0 && styles.iconButtonDisabled]}
              onPress={markAllRead}
              disabled={unreadCount === 0}
              accessibilityRole="button"
              accessibilityLabel={t('notificationInbox.markAllRead')}
              accessibilityState={{ disabled: unreadCount === 0 }}
            >
              <Ionicons
                name="checkmark-done-outline"
                size={21}
                color={unreadCount === 0 ? '#A1A1AA' : colors.primary}
              />
            </TouchableOpacity>
          </View>

          {isLoading && notifications.length === 0 ? (
            <View style={styles.loader}>
              <ActivityIndicator size="large" color={colors.primary} />
            </View>
          ) : null}

          {!isLoading && notifications.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="notifications-outline" size={48} color="#A1A1AA" />
              <Text style={styles.emptyTitle}>{t('notificationInbox.empty')}</Text>
              <Text style={styles.emptyText}>{t('notificationInbox.emptyHint')}</Text>
            </View>
          ) : null}

          {notifications.map((item) => {
            const name = getProfileDisplayName(item.actor) || t('tripInvites.someone');
            const isReminder = REMINDER_TYPES.has(item.type);
            const messageKey = isReminder
              ? getReminderMessageKey(item)
              : MESSAGE_KEY_BY_TYPE[item.type] || 'notificationInbox.title';
            const message = t(messageKey, {
              name,
              title: item.trip_title || t('notificationInbox.aTrip'),
            });
            const isUnread = !item.read_at;

            return (
              <SwipeToDeleteRow
                key={item.id}
                deleteLabel={t('common.delete')}
                isOpen={openSwipeId === item.id}
                onOpen={() => setOpenSwipeId(item.id)}
                onClose={() => setOpenSwipeId((current) => (current === item.id ? null : current))}
                onDelete={() => {
                  setOpenSwipeId(null);
                  removeNotification(item.id);
                }}
              >
                <TouchableOpacity
                  style={[styles.item, isUnread && styles.itemUnread]}
                  activeOpacity={0.86}
                  onPress={() => handleOpen(item)}
                  onLongPress={() => handleLongPress(item)}
                >
                  {isReminder ? (
                    <ReminderTile item={item} t={t} />
                  ) : (
                    <View style={styles.avatarWrap}>
                      <ProfileAvatar
                        profilePicturePath={item.actor?.profile_picture_path}
                        style={styles.avatar}
                      />
                      <View style={styles.typeBadge}>
                        <Ionicons name={ICON_BY_TYPE[item.type] || 'notifications-outline'} size={12} color="#FFFFFF" />
                      </View>
                    </View>
                  )}

                  <View style={styles.itemBody}>
                    {isReminder ? <ReminderEyebrow item={item} t={t} /> : null}
                    <Text style={[styles.itemText, isUnread && styles.itemTextUnread]}>{message}</Text>
                    {isReminder ? <ReminderProgress item={item} t={t} /> : null}
                    <Text style={styles.itemTime}>{getTimeAgo(item.created_at, t)}</Text>
                    {item.type === 'trip_invite' ? renderInviteState(item) : null}
                    {item.type === 'follow_request' ? renderFollowRequest(item) : null}
                  </View>

                  <TouchableOpacity
                    style={styles.readToggle}
                    onPress={() => setNotificationRead(item.id, isUnread)}
                    hitSlop={8}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: !isUnread }}
                    accessibilityLabel={isUnread ? t('notificationInbox.markRead') : t('notificationInbox.markUnread')}
                  >
                    {isUnread ? (
                      <View style={styles.unreadDot} />
                    ) : (
                      <Ionicons name="checkmark-done" size={18} color="#A1A1AA" />
                    )}
                  </TouchableOpacity>
                </TouchableOpacity>
              </SwipeToDeleteRow>
            );
          })}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  safeArea: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 120,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#222222',
  },
  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonDisabled: {
    opacity: 0.6,
  },
  loader: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 18,
    fontWeight: '800',
    color: '#222222',
    textAlign: 'center',
  },
  emptyText: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 21,
    color: '#6B7280',
    textAlign: 'center',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    boxShadow: '0 4px 10px rgba(0,0,0,0.04)',
    elevation: 2,
  },
  itemUnread: {
    backgroundColor: '#FFF1F1',
    borderWidth: 1,
    borderColor: 'rgba(214, 40, 40, 0.18)',
  },
  avatarWrap: {
    marginRight: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  typeBadge: {
    position: 'absolute',
    right: -3,
    bottom: -3,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  reminderTile: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reminderTileSoon: {
    ...raisedButton,
    backgroundColor: colors.primary,
  },
  reminderTileNumber: {
    fontSize: 19,
    lineHeight: 21,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  reminderTileUnit: {
    marginTop: -1,
    fontSize: 9,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.85)',
  },
  reminderTileIncomplete: {
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderBottomWidth: 3,
    borderBottomColor: '#FCD34D',
  },
  // On the countdown tile the badge sits top right, clear of "days".
  typeBadgeTop: {
    top: -4,
    bottom: 'auto',
  },
  typeBadgeAmber: {
    backgroundColor: REMINDER_AMBER,
  },
  reminderEyebrow: {
    marginBottom: 3,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  reminderEyebrowAmber: {
    color: REMINDER_AMBER,
  },
  reminderProgress: {
    marginTop: 8,
  },
  reminderTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#F3F4F6',
    overflow: 'hidden',
  },
  reminderFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#F59E0B',
  },
  reminderProgressText: {
    marginTop: 5,
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  itemBody: {
    flex: 1,
  },
  itemText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#222222',
  },
  itemTextUnread: {
    fontWeight: '700',
  },
  itemTime: {
    marginTop: 4,
    fontSize: 12,
    color: '#6B7280',
  },
  readToggle: {
    width: 28,
    height: 28,
    marginLeft: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.primary,
  },
  inviteButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  inviteButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteAccept: {
    ...raisedButton,
    backgroundColor: colors.primary,
  },
  inviteAcceptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  inviteDecline: {
    ...raisedLightButton,
    backgroundColor: '#F3F4F6',
  },
  inviteDeclineText: {
    color: '#222222',
    fontSize: 14,
    fontWeight: '800',
  },
  stateText: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
});
