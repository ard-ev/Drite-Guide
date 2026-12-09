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

// Opens what a tapped push notification is about: the trip, the other
// person's profile, or else the notifications list (where follow requests
// are accepted or declined).
export function openFromPushNotification(data) {
  if (!navigationRef.isReady() || !data) {
    return;
  }

  const opensProfile = ['new_follower', 'follow_request_accepted'];

  if (opensProfile.includes(data.type) && data.actorUsername) {
    navigationRef.navigate('Account', {
      screen: 'Profile',
      params: { username: data.actorUsername },
      initial: false,
    });
    return;
  }

  const opensTrip = [
    'trip_invite',
    'trip_invite_accepted',
    'trip_invite_declined',
    'trip_member_left',
    'trip_starts_soon',
    'trip_incomplete',
  ];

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
