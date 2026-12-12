import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Platform,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import IconTile from '../components/IconTile';
import { useNavigation } from '@react-navigation/native';
import colors from '../theme/colors';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';
import { getCategoryLabel, getImageSource } from '../utils/placeMeta';
import { useTranslation } from '../context/TranslationContext';
import { formatDateRangeForDisplay } from '../utils/dateFormat';
import useAppRefresh from '../hooks/useAppRefresh';
import FastImage from '../components/FastImage';
import TripInvitesList from '../components/TripInvitesList';
import BackButton from '../components/BackButton';
import DeleteButton from '../components/DeleteButton';
import confirmDelete from '../utils/confirmDelete';
import useDeviceLayout from '../hooks/useDeviceLayout';

// Widest the Saved screen gets (see SavedStackNavigator), and the gap
// between grid cards.
export const SAVED_MAX_WIDTH = 1200;
const GRID_GAP = 16;
const SCREEN_PADDING = 20;

export default function SavedScreen({ route }) {
  const navigation = useNavigation();
  const screenScrollRef = useRef(null);
  const {
    currentUser,
    isLoggedIn,
    getSavedPlaces,
    getTrips,
    removeSavedPlace,
  } = useAuth();
  const { getCityById, getPlaceById } = useAppData();
  const { t, tc, language } = useTranslation();
  const { isRefreshing, refreshApp } = useAppRefresh();
  const { contentWidth } = useDeviceLayout();

  // Phones and folded foldables: one list. Tablets and unfolded foldables:
  // a grid of photo cards, 2 columns, 3 on wide landscape screens.
  const innerWidth = Math.min(contentWidth, SAVED_MAX_WIDTH) - SCREEN_PADDING * 2;
  const columns = innerWidth >= 1000 ? 3 : innerWidth >= 560 ? 2 : 1;
  const isGrid = columns > 1;
  const cardWidth = isGrid
    ? Math.floor((innerWidth - GRID_GAP * (columns - 1)) / columns)
    : undefined;
  // One way to remove a saved place: the trash button, with a confirm step.
  const askRemoveSavedPlace = (placeId, name) => {
    confirmDelete({
      t,
      title: t('deleteActions.removeSavedTitle'),
      message: t('deleteActions.removeSavedText', { name: name || t('common.unnamedPlace') }),
      confirmLabel: t('common.remove'),
      onConfirm: () => removeSavedPlace(placeId),
    });
  };

  const savedPlaces = useMemo(() => getSavedPlaces() || [], [getSavedPlaces]);
  const trips = useMemo(() => getTrips() || [], [getTrips]);
  const [selectedTab, setSelectedTab] = useState(
    (route?.params?.initialTab === 'trips') ? 'trips' : 'places'
  );

  const activeTab = isLoggedIn ? selectedTab : 'places';

  useEffect(() => {
    if (route?.params?.refreshKey && !route?.params?.initialTab) {
      setSelectedTab('places');
      screenScrollRef.current?.scrollTo({ y: 0, animated: false });
      return;
    }

    if ((route?.params?.initialTab === 'trips')) {
      setSelectedTab('trips');
      screenScrollRef.current?.scrollTo({ y: 0, animated: false });
      return;
    }

    if (route?.params?.initialTab === 'places') {
      setSelectedTab('places');
      screenScrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [route?.params?.initialTab, route?.params?.refreshKey]);

  const getCityName = (cityId) => {
    return getCityById(cityId)?.name || t('common.unknownCity');
  };

  const tripSummary = useMemo(
    () =>
      `${trips.length} ${tc('savedScreen.plannedTrip', trips.length)}`,
    [tc, trips]
  );

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <StatusBar style="dark" />

        <ScrollView
          ref={screenScrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.content}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={refreshApp}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <View style={styles.headerRow}>
            <BackButton />
            <Text style={styles.title}>{t('savedScreen.title')}</Text>
            <Ionicons name="bookmark-outline" size={24} color="#222222" />
          </View>

          <View style={isGrid ? styles.wideTopRow : null}>
          <View style={[styles.infoCard, isGrid && styles.wideTopItem]}>
            <Text style={styles.infoTitle}>
              {isLoggedIn
                ? activeTab === 'trips'
                  ? t('savedScreen.plannedTripsTitle')
                  : t('savedScreen.savedPlacesTitle')
                : t('savedScreen.deviceSavedTitle')}
            </Text>

            <Text style={styles.infoSubtitle}>
              {isLoggedIn
                ? t('savedScreen.loggedInAs', { username: currentUser?.username })
                : t('savedScreen.guestSubtitle')}
            </Text>
          </View>

          {isLoggedIn ? (
            <View style={[styles.segmentedControl, isGrid && styles.wideTopItem]}>
              <TouchableOpacity
                style={[
                  styles.segmentButton,
                  activeTab === 'places' && styles.segmentButtonActive,
                ]}
                activeOpacity={0.88}
                onPress={() => setSelectedTab('places')}
              >
                <Text
                  style={[
                    styles.segmentButtonText,
                    activeTab === 'places' && styles.segmentButtonTextActive,
                  ]}
                >
                  {t('common.places')}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.segmentButton,
                  activeTab === 'trips' && styles.segmentButtonActive,
                ]}
                activeOpacity={0.88}
                onPress={() => setSelectedTab('trips')}
              >
                <Text
                  style={[
                    styles.segmentButtonText,
                    activeTab === 'trips' && styles.segmentButtonTextActive,
                  ]}
                >
                  {t('common.trips')}
                </Text>
              </TouchableOpacity>
            </View>
          ) : null}
          </View>

          {isLoggedIn ? (
            <TripInvitesList
              onOpenTrip={(tripId) => navigation.navigate('TripDetails', { tripId })}
            />
          ) : null}

          {activeTab === 'trips' ? (
            trips.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="map-outline" size={54} color="#A1A1AA" />
                <Text style={styles.emptyTitle}>{t('savedScreen.noTripsTitle')}</Text>
                <Text style={styles.emptySubtitle}>
                  {t('savedScreen.noTripsSubtitle', { summary: tripSummary })}
                </Text>
              </View>
            ) : (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('savedScreen.plannedTrips')}</Text>

                <View style={isGrid ? styles.grid : null}>
                {trips.map((trip) => (
                  <TouchableOpacity
                    key={trip.id}
                    style={[styles.tripCard, isGrid && [styles.tripCardGrid, { width: cardWidth }]]}
                    activeOpacity={0.88}
                    onPress={() => navigation.navigate('TripDetails', { tripId: trip.id })}
                  >
                    <IconTile icon="map-outline" size={42} iconSize={19} style={styles.tripBadge} />

                    <View style={styles.tripContent}>
                      <Text style={styles.tripTitle}>{trip.title}</Text>
                      <Text style={styles.tripDescription} numberOfLines={2}>
                        {trip.description || t('savedScreen.noTripDescription')}
                      </Text>
                      <Text style={styles.tripMeta}>
                        {formatDateRangeForDisplay(trip.start_date, trip.end_date)}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ))}
                </View>
              </View>
            )
          ) : savedPlaces.length === 0 ? (
            <View style={styles.emptyCard}>
              <Ionicons name="bookmark-outline" size={54} color="#A1A1AA" />
              <Text style={styles.emptyTitle}>{t('savedScreen.noSavedTitle')}</Text>
              <Text style={styles.emptySubtitle}>
                {t('savedScreen.noSavedSubtitle')}
              </Text>
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>{t('savedScreen.savedPlaces')}</Text>

              <View style={isGrid ? styles.grid : null}>
              {savedPlaces.filter(Boolean).map((savedPlace) => {
                const place = getPlaceById(savedPlace.id) || savedPlace;
                const placeId = place.id || savedPlace.id;

                return (
                <View
                  key={placeId}
                  style={isGrid ? { width: cardWidth } : styles.placeRow}
                >
                <TouchableOpacity
                  style={[styles.placeCard, isGrid && styles.placeCardGrid]}
                  activeOpacity={0.88}
                  onPress={() => {
                    navigation.navigate('PlaceDetails', {
                      placeId: place.id || savedPlace.id,
                      place,
                    });
                  }}
                >
                  <FastImage
                    source={getImageSource(place.image)}
                    style={[
                      styles.placeImage,
                      isGrid && { width: cardWidth, height: Math.round(cardWidth * 0.62) },
                    ]}
                    resizeMode="cover"
                  />

                  <View style={[styles.placeContent, isGrid && styles.placeContentGrid]}>
                    <Text style={styles.placeName} numberOfLines={1}>
                      {place.name || t('common.unnamedPlace')}
                    </Text>

                    <Text style={styles.placeMeta} numberOfLines={1}>
                      {getCategoryLabel(place.categoryId, place.categoryName, language)} • {getCityName(place.cityId)}
                    </Text>

                    {place.rating ? (
                      <View style={styles.ratingRow}>
                        <Ionicons name="star" size={14} color="#F59E0B" />
                        <Text style={styles.ratingText}>{place.rating}</Text>
                      </View>
                    ) : null}
                  </View>

                  <DeleteButton
                    style={isGrid ? styles.deleteButtonGrid : styles.deleteButton}
                    label={t('common.remove')}
                    onPress={() => askRemoveSavedPlace(placeId, place.name)}
                  />
                </TouchableOpacity>
                </View>
              )})}
              </View>
            </View>
          )}
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.gray,
  },

  safeArea: {
    flex: 1,
    backgroundColor: colors.gray,
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'android' ? 32 : 120,
  },

  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },


  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#222222',
  },

  infoCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 22,
    marginBottom: 20,
    boxShadow: '0 8px 16px rgba(0,0,0,0.05)',
    elevation: 4,
  },

  infoTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
  },

  infoSubtitle: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 22,
    color: '#6B7280',
  },

  segmentedControl: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 6,
    marginBottom: 16,
  },

  segmentButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    alignItems: 'center',
  },

  segmentButtonActive: {
    backgroundColor: '#FDECEC',
  },

  segmentButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#6B7280',
  },

  segmentButtonTextActive: {
    color: colors.primary,
  },

  emptyCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 30,
    alignItems: 'center',
    boxShadow: '0 8px 16px rgba(0,0,0,0.05)',
    elevation: 4,
  },

  emptyTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
    marginTop: 14,
    textAlign: 'center',
  },

  emptySubtitle: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
    lineHeight: 22,
    marginTop: 8,
  },

  section: {
    marginTop: 4,
  },

  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 12,
  },

  placeCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    boxShadow: '0 6px 12px rgba(0,0,0,0.04)',
    elevation: 2,
  },

  placeImage: {
    width: 96,
    height: 96,
    backgroundColor: '#E5E7EB',
  },

  placeContent: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },

  placeName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222222',
  },

  placeMeta: {
    marginTop: 4,
    fontSize: 13,
    color: '#6B7280',
  },

  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },

  ratingText: {
    marginLeft: 4,
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },

  deleteButton: {
    marginRight: 12,
  },

  placeRow: {
    marginBottom: 12,
  },

  // Tablets and unfolded foldables.
  wideTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: GRID_GAP,
    marginBottom: 20,
  },

  wideTopItem: {
    flex: 1,
    marginBottom: 0,
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
  },

  placeCardGrid: {
    flexDirection: 'column',
    alignItems: 'stretch',
    borderRadius: 22,
  },

  placeContentGrid: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 16,
  },

  deleteButtonGrid: {
    position: 'absolute',
    top: 12,
    right: 12,
    boxShadow: '0 4px 10px rgba(0,0,0,0.12)',
  },

  tripCardGrid: {
    marginBottom: 0,
    minHeight: 118,
  },

  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    marginBottom: 12,
    flexDirection: 'row',
    alignItems: 'flex-start',
    boxShadow: '0 6px 12px rgba(0,0,0,0.04)',
    elevation: 2,
  },

  tripBadge: {
    marginRight: 12,
  },

  tripContent: {
    flex: 1,
  },

  tripTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#222222',
  },

  tripDescription: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 20,
    color: '#6B7280',
  },

  tripMeta: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
  },
});
