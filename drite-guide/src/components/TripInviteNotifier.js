import { useEffect, useRef } from 'react';
import { Alert } from 'react-native';

import { getProfileDisplayName } from './TripFriendPicker';
import { getTripInviter } from './TripInvitesList';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../context/TranslationContext';
import { openSavedTrips } from '../navigation/navigationRef';
import { safeGetItem, safeSetItem } from '../utils/storage';

const SEEN_INVITES_KEY_PREFIX = '@drite_guide_seen_trip_invites:';

// Shows an in-app notification once for every new trip invitation, both when
// the app starts and when an invite arrives while the app is open.
export default function TripInviteNotifier() {
  const { currentUser, tripInvites } = useAuth();
  const { t } = useTranslation();
  const seenIdsRef = useRef(null);
  const userId = currentUser?.id;

  useEffect(() => {
    seenIdsRef.current = null;
  }, [userId]);

  useEffect(() => {
    if (!userId || !tripInvites?.length) {
      return;
    }

    let isActive = true;

    (async () => {
      const storageKey = `${SEEN_INVITES_KEY_PREFIX}${userId}`;

      if (!seenIdsRef.current) {
        try {
          seenIdsRef.current = new Set(JSON.parse((await safeGetItem(storageKey)) || '[]'));
        } catch (_error) {
          seenIdsRef.current = new Set();
        }
      }

      const newInvites = tripInvites.filter(
        (trip) => trip?.id && !seenIdsRef.current.has(String(trip.id))
      );

      if (!isActive || newInvites.length === 0) {
        return;
      }

      newInvites.forEach((trip) => seenIdsRef.current.add(String(trip.id)));
      safeSetItem(storageKey, JSON.stringify([...seenIdsRef.current])).catch(() => {});

      const firstInvite = newInvites[0];
      const inviterName =
        getProfileDisplayName(getTripInviter(firstInvite, userId)) || t('tripInvites.someone');

      Alert.alert(
        t('tripInvites.newInviteTitle'),
        t('tripInvites.newInviteMessage', { name: inviterName, title: firstInvite.title }),
        [
          { text: t('tripInvites.later'), style: 'cancel' },
          { text: t('tripInvites.view'), onPress: openSavedTrips },
        ]
      );
    })();

    return () => {
      isActive = false;
    };
  }, [t, tripInvites, userId]);

  return null;
}
