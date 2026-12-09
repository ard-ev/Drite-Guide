import React, { useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import ProfileAvatar from './ProfileAvatar';
import { getProfileDisplayName } from './TripFriendPicker';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../context/TranslationContext';
import colors from '../theme/colors';
import { raisedButton, raisedLightButton } from '../theme/buttons';
import { formatDateRangeForDisplay } from '../utils/dateFormat';

// The person who sent the current user's invite for this trip.
export function getTripInviter(trip, currentUserId) {
  const members = trip?.members || [];
  const ownMembership = members.find(
    (member) => String(member.userId || member.user_id) === String(currentUserId)
  );
  const inviterId =
    ownMembership?.invitedByUserId || ownMembership?.invited_by_user_id || trip?.ownerId || trip?.owner_id;

  return members.find(
    (member) => String(member.userId || member.user_id) === String(inviterId)
  )?.user || null;
}

// Pending trip invitations with accept and decline buttons.
export default function TripInvitesList({ onOpenTrip }) {
  const { currentUser, getTripInvites, acceptTripInvite, declineTripInvite } = useAuth();
  const { t } = useTranslation();
  const [busyTripId, setBusyTripId] = useState(null);
  const invites = getTripInvites() || [];

  if (invites.length === 0) {
    return null;
  }

  const respond = async (trip, accept) => {
    setBusyTripId(trip.id);
    const result = accept ? await acceptTripInvite(trip.id) : await declineTripInvite(trip.id);
    setBusyTripId(null);

    if (!result.success) {
      Alert.alert(
        accept ? t('tripInvites.acceptFailed') : t('tripInvites.declineFailed'),
        result.message
      );
      return;
    }

    if (accept) {
      onOpenTrip?.(trip.id);
    }
  };

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{t('tripInvites.sectionTitle')}</Text>
      {invites.map((trip) => {
        const inviter = getTripInviter(trip, currentUser?.id);
        const inviterName = getProfileDisplayName(inviter) || t('tripInvites.someone');
        const isBusy = busyTripId === trip.id;

        return (
          <View key={trip.id} style={styles.card}>
            <TouchableOpacity
              style={styles.headerRow}
              activeOpacity={0.86}
              onPress={() => onOpenTrip?.(trip.id)}
            >
              <ProfileAvatar profilePicturePath={inviter?.profile_picture_path} style={styles.avatar} />
              <View style={styles.textBlock}>
                <Text style={styles.inviter} numberOfLines={1}>
                  {t('tripInvites.invitedYou', { name: inviterName })}
                </Text>
                <Text style={styles.tripTitle} numberOfLines={1}>{trip.title}</Text>
                <Text style={styles.dates}>
                  {formatDateRangeForDisplay(trip.start_date, trip.end_date)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#A1A1AA" />
            </TouchableOpacity>

            <View style={styles.buttons}>
              <TouchableOpacity
                style={[styles.button, styles.accept, isBusy && styles.disabled]}
                activeOpacity={0.88}
                disabled={isBusy}
                onPress={() => respond(trip, true)}
              >
                <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                <Text style={styles.acceptText}>{t('tripInvites.accept')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.button, styles.decline, isBusy && styles.disabled]}
                activeOpacity={0.88}
                disabled={isBusy}
                onPress={() => respond(trip, false)}
              >
                <Ionicons name="close" size={18} color="#222222" />
                <Text style={styles.declineText}>{t('tripInvites.decline')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: 12,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#222222',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#FBD5D5',
    boxShadow: '0 6px 12px rgba(0,0,0,0.04)',
    elevation: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginRight: 12,
  },
  textBlock: {
    flex: 1,
    marginRight: 8,
  },
  inviter: {
    fontSize: 13,
    color: '#6B7280',
  },
  tripTitle: {
    marginTop: 2,
    fontSize: 16,
    fontWeight: '800',
    color: '#222222',
  },
  dates: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  buttons: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  button: {
    flex: 1,
    minHeight: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  accept: {
    ...raisedButton,
    backgroundColor: colors.primary,
  },
  decline: {
    ...raisedLightButton,
    backgroundColor: '#F3F4F6',
  },
  disabled: {
    opacity: 0.6,
  },
  acceptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  declineText: {
    color: '#222222',
    fontSize: 14,
    fontWeight: '800',
  },
});
