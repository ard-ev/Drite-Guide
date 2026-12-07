import { createNavigationContainerRef } from '@react-navigation/native';

// Lets code outside the screens (e.g. the trip invite notifier) navigate.
export const navigationRef = createNavigationContainerRef();

export function openSavedTrips() {
  if (!navigationRef.isReady()) {
    return;
  }

  navigationRef.navigate('Saved', {
    screen: 'SavedMain',
    params: { initialTab: 'trips', refreshKey: Date.now() },
  });
}

// Opens what a tapped push notification is about: the trip, the new
// follower's profile, or else the notifications list.
export function openFromPushNotification(data) {
  if (!navigationRef.isReady() || !data) {
    return;
  }

  if (data.type === 'new_follower' && data.actorUsername) {
    navigationRef.navigate('Account', {
      screen: 'Profile',
      params: { username: data.actorUsername },
      initial: false,
    });
    return;
  }

  const opensTrip = ['trip_invite', 'trip_invite_accepted', 'trip_invite_declined', 'trip_member_left'];

  if (data.tripId && opensTrip.includes(data.type)) {
    navigationRef.navigate('Account', {
      screen: 'TripDetails',
      params: { tripId: data.tripId },
      initial: false,
    });
    return;
  }

  navigationRef.navigate('Account', { screen: 'Notifications', initial: false });
}
