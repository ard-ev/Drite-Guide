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
