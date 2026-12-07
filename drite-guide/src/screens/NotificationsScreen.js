import React, { useCallback, useRef, useState } from 'react';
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';

import ProfileAvatar from '../components/ProfileAvatar';
import { getProfileDisplayName } from '../components/TripFriendPicker';
import { useAuth } from '../context/AuthContext';
import { useNotifications } from '../context/NotificationsContext';
import { useTranslation } from '../context/TranslationContext';
import colors from '../theme/colors';

const MESSAGE_KEY_BY_TYPE = {
  trip_invite: 'notifications.tripInvite',
  trip_invite_accepted: 'notifications.tripInviteAccepted',
  trip_invite_declined: 'notifications.tripInviteDeclined',
  trip_invite_cancelled: 'notifications.tripInviteCancelled',
  trip_member_left: 'notifications.tripMemberLeft',
  trip_member_removed: 'notifications.tripMemberRemoved',
  new_follower: 'notifications.newFollower',
};

const ICON_BY_TYPE = {
  trip_invite: 'mail-outline',
  trip_invite_accepted: 'checkmark-circle-outline',
  trip_invite_declined: 'close-circle-outline',
  trip_invite_cancelled: 'close-circle-outline',
  trip_member_left: 'exit-outline',
  trip_member_removed: 'remove-circle-outline',
  new_follower: 'person-add-outline',
};

// Types whose trip the user can still open.
const OPENS_TRIP = new Set(['trip_invite', 'trip_invite_accepted', 'trip_invite_declined', 'trip_member_left']);

function getTimeAgo(createdAt, t) {
  const minutes = Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000);

  if (!Number.isFinite(minutes) || minutes < 1) return t('notifications.justNow');
  if (minutes < 60) return t('notifications.minutesAgo', { count: minutes });

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t('notifications.hoursAgo', { count: hours });

  return t('notifications.daysAgo', { count: Math.floor(hours / 24) });
}

export default function NotificationsScreen() {
  const navigation = useNavigation();
  const { t } = useTranslation();
  const { getTripInvites, getTrips, acceptTripInvite, declineTripInvite, refreshTrips } = useAuth();
  const {
    notifications,
    isLoading,
    refreshNotifications,
    markAllRead,
    removeNotification,
  } = useNotifications();
  const [respondingTripId, setRespondingTripId] = useState(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  // Unread items keep their highlight while the screen is open, even though
  // they are marked read in the database as soon as the user sees them.
  const [highlightIds, setHighlightIds] = useState(() => new Set());
  const markAllReadRef = useRef(markAllRead);
  markAllReadRef.current = markAllRead;
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;

  useFocusEffect(
    useCallback(() => {
      setHighlightIds(
        new Set(notificationsRef.current.filter((item) => !item.read_at).map((item) => item.id))
      );
      markAllReadRef.current();

      return () => {
        markAllReadRef.current();
      };
    }, [])
  );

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

  const handleOpen = (item) => {
    if (item.type === 'new_follower' && item.actor?.username) {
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
    Alert.alert(t('notifications.delete'), '', [
      { text: t('notifications.cancel'), style: 'cancel' },
      {
        text: t('notifications.delete'),
        style: 'destructive',
        onPress: () => removeNotification(item.id),
      },
    ]);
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
        {acceptedTripIds.has(tripId) ? t('notifications.accepted') : t('notifications.noLongerOpen')}
      </Text>
    );
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <StatusBar style="dark" />
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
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
            <TouchableOpacity
              style={styles.iconButton}
              onPress={() => navigation.goBack()}
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={22} color="#222222" />
            </TouchableOpacity>
            <Text style={styles.headerTitle}>{t('notifications.title')}</Text>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={markAllRead}
              accessibilityLabel={t('notifications.markAllRead')}
            >
              <Ionicons name="checkmark-done-outline" size={21} color={colors.primary} />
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
              <Text style={styles.emptyTitle}>{t('notifications.empty')}</Text>
              <Text style={styles.emptyText}>{t('notifications.emptyHint')}</Text>
            </View>
          ) : null}

          {notifications.map((item) => {
            const name = getProfileDisplayName(item.actor) || t('tripInvites.someone');
            const message = t(MESSAGE_KEY_BY_TYPE[item.type] || 'notifications.title', {
              name,
              title: item.trip_title || t('notifications.aTrip'),
            });
            const isHighlighted = !item.read_at || highlightIds.has(item.id);

            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.item, isHighlighted && styles.itemUnread]}
                activeOpacity={0.86}
                onPress={() => handleOpen(item)}
                onLongPress={() => handleLongPress(item)}
              >
                <View style={styles.avatarWrap}>
                  <ProfileAvatar
                    profilePicturePath={item.actor?.profile_picture_path}
                    style={styles.avatar}
                  />
                  <View style={styles.typeBadge}>
                    <Ionicons name={ICON_BY_TYPE[item.type] || 'notifications-outline'} size={12} color="#FFFFFF" />
                  </View>
                </View>

                <View style={styles.itemBody}>
                  <Text style={styles.itemText}>{message}</Text>
                  <Text style={styles.itemTime}>{getTimeAgo(item.created_at, t)}</Text>
                  {item.type === 'trip_invite' ? renderInviteState(item) : null}
                </View>

                {isHighlighted ? <View style={styles.unreadDot} /> : null}
              </TouchableOpacity>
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
    marginBottom: 10,
    boxShadow: '0 4px 10px rgba(0,0,0,0.04)',
    elevation: 2,
  },
  itemUnread: {
    backgroundColor: '#FFF5F5',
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
  itemBody: {
    flex: 1,
  },
  itemText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#222222',
  },
  itemTime: {
    marginTop: 4,
    fontSize: 12,
    color: '#6B7280',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.primary,
    marginLeft: 8,
    marginTop: 6,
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
    backgroundColor: colors.primary,
  },
  inviteAcceptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  inviteDecline: {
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
