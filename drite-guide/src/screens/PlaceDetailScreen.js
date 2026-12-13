import React, { useCallback, useRef, useState } from 'react';
import {
  View,
  Platform,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Linking,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import colors from '../theme/colors';
import { raisedButton, raisedOutlineButton } from '../theme/buttons';
import { useAuth } from '../context/AuthContext';
import { useAppData } from '../context/AppDataContext';
import { getCategoryLabel } from '../utils/placeMeta';
import { useTranslation } from '../context/TranslationContext';
import AddToTripModal from '../components/AddToTripModal';
import { getPlaceById as fetchPlaceById } from '../services/placesService';
import { normalizePlace } from '../services/transformers';
import { logWarning } from '../utils/logger';
import useAppRefresh from '../hooks/useAppRefresh';
import BackButton from '../components/BackButton';
import PlacePhotoBanner from '../components/PlacePhotoBanner';
import useDeviceLayout, { WIDE_MIN_WIDTH } from '../hooks/useDeviceLayout';

// From this content width on, the description and the details sit side by side.
const TWO_COLUMN_MIN_WIDTH = 900;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const normalizeUrl = (url) => {
  if (!url || typeof url !== 'string') return null;
  const trimmedUrl = url.trim();
  if (!trimmedUrl) return null;
  if (/^https?:\/\//i.test(trimmedUrl)) {
    return trimmedUrl;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmedUrl)) {
    return null;
  }
  return `https://${trimmedUrl}`;
};

const isAllowedMapUrl = (url) => {
  try {
    const parsedUrl = new URL(url);
    const host = parsedUrl.hostname.toLowerCase();

    return (
      parsedUrl.protocol === 'https:' &&
      (
        host === 'maps.app.goo.gl' ||
        host === 'www.google.com' ||
        host === 'google.com' ||
        host.endsWith('.google.com') ||
        host === 'maps.apple.com'
      )
    );
  } catch (_error) {
    return false;
  }
};

export default function PlaceDetailScreen({ route }) {
  const routeParams = route.params || {};
  const placeId =
    routeParams.placeId ||
    routeParams.id ||
    routeParams.place?.id;
  const { getSavedPlaces, savePlace, removeSavedPlace, isLoggedIn } =
    useAuth();
  const { getPlaceById, getCityById, getCategoryById, refreshData } = useAppData();
  const { t, language } = useTranslation();
  const [tripModalVisible, setTripModalVisible] = useState(false);
  const [remotePlace, setRemotePlace] = useState(null);
  const [isPlaceLoading, setIsPlaceLoading] = useState(Boolean(placeId));
  const [placeErrorMessage, setPlaceErrorMessage] = useState('');
  const { contentWidth, height: windowHeight, isLandscape } = useDeviceLayout();

  // Tablets and unfolded foldables: the page fills the screen instead of
  // leaving empty bands at the sides. Padding, gallery and columns all grow
  // with the available width.
  const isTablet = contentWidth >= WIDE_MIN_WIDTH;
  const isTwoColumn = contentWidth >= TWO_COLUMN_MIN_WIDTH;
  const pagePadding = isTablet ? Math.round(clamp(contentWidth * 0.035, 24, 48)) : 20;
  const innerWidth = Math.max(0, contentWidth - pagePadding * 2);
  // The banner takes about half the screen height: shorter on landscape
  // tablets and the folded iPhone Duo, never a full screen of photo. Tall
  // tablet screens (iPad upright) give the photos a bit more room.
  const isTallTablet = isTablet && !isLandscape;
  const bannerHeight = Math.round(
    isTallTablet
      ? clamp(windowHeight * 0.55, 420, 680)
      : clamp(windowHeight * 0.47, 260, 520)
  );
  // Tablets get larger text and buttons below the banner.
  const big = isTablet;
  const columnGap = isTwoColumn ? Math.round(clamp(innerWidth * 0.035, 24, 40)) : 0;

  const place = remotePlace || getPlaceById(placeId) || (!placeId ? routeParams.place : null);
  const savedPlaces = getSavedPlaces() || [];
  const safePlaceId = place?.id || placeId;
  const isSaved = savedPlaces
    .filter(Boolean)
    .some((item) => String(item.id) === String(safePlaceId));

  // The store lookups change every time the store reloads. Read through a
  // ref, so reloading the store does not make a new loader: a new loader
  // re-ran the focus effect below, which reloaded the store again, an
  // endless loop of requests (about 20 a second) while the page was open.
  const lookupsRef = useRef({ getCategoryById, getCityById });
  lookupsRef.current = { getCategoryById, getCityById };

  const loadFreshPlaceDetails = useCallback(async ({ refreshStore = false } = {}) => {
    if (!placeId) {
      setIsPlaceLoading(false);
      return;
    }

    setIsPlaceLoading(true);
    setPlaceErrorMessage('');

    try {
      const [freshPlace] = await Promise.all([
        fetchPlaceById(placeId),
        refreshStore ? refreshData?.() : Promise.resolve(),
      ]);
      const { getCategoryById: findCategory, getCityById: findCity } = lookupsRef.current;
      const category = freshPlace?.category_id ? findCategory(freshPlace.category_id) : null;
      const city = freshPlace?.city_id ? findCity(freshPlace.city_id) : null;
      const nextPlace = normalizePlace(freshPlace, {
        categoryName: category?.name,
        cityName: city?.name,
        language,
      });

      setRemotePlace(nextPlace);
    } catch (error) {
      logWarning('Could not load place detail:', error?.message);
      setPlaceErrorMessage('Could not refresh this place from Supabase.');
    } finally {
      setIsPlaceLoading(false);
    }
  }, [language, placeId, refreshData]);

  const { isRefreshing, refreshApp } = useAppRefresh(loadFreshPlaceDetails);

  useFocusEffect(
    React.useCallback(() => {
      if (!placeId) {
        setIsPlaceLoading(false);
        return undefined;
      }

      loadFreshPlaceDetails({ refreshStore: true });
      return undefined;
    }, [loadFreshPlaceDetails, placeId])
  );

  if (!place) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <StatusBar style="dark" />
        <View style={styles.stateBackRow}>
          <BackButton keepSpace={false} />
        </View>
        <View style={styles.notFound}>
          <Text style={styles.notFoundTitle}>
            {isPlaceLoading ? 'Loading place...' : t('placeDetail.notFoundTitle')}
          </Text>
          <Text style={styles.notFoundText}>
            {placeErrorMessage || t('placeDetail.notFoundText')}
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const city = getCityById(place.cityId);

  const imageGallery =
    Array.isArray(place.images) && place.images.length > 0
      ? place.images
      : place.image
        ? [place.image]
        : ['https://placehold.co/1200x800/E5E7EB/222222?text=No+Image'];

  // A place has a phone number only when the field holds digits; without
  // one the Call button is hidden and Navigate becomes the main action.
  const rawPhone = typeof place.phone === 'string' ? place.phone.trim() : '';
  const dialablePhone = rawPhone.replace(/[^\d+]/g, '');
  const hasPhone = /\d{3,}/.test(dialablePhone);
  const phoneNumber = hasPhone ? rawPhone : t('common.nA');
  const address =
    place.address ||
    t('placeDetail.albaniaCenter', { city: city?.name || 'Albania' });

  const handleCall = async () => {
    if (!hasPhone) return;
    const url = `tel:${dialablePhone}`;
    const supported = await Linking.canOpenURL(url);

    if (!supported) {
      Alert.alert(t('placeDetail.callUnavailableTitle'), t('placeDetail.callUnavailableText'));
      return;
    }

    Linking.openURL(url);
  };

  const handleOpenWebsite = async () => {
    const normalizedUrl = normalizeUrl(place.website);

    if (!normalizedUrl) {
      Alert.alert('Website unavailable', 'This website could not be opened.');
      return;
    }

    const supported = await Linking.canOpenURL(normalizedUrl);

    if (!supported) {
      Alert.alert('Website unavailable', 'This website could not be opened.');
      return;
    }

    await Linking.openURL(normalizedUrl);
  };

  const handleAddToTrip = () => {
    if (!isLoggedIn) {
      Alert.alert(
        'Sign in required',
        'Create an account or sign in to add places to trips.'
      );
      return;
    }

    setTripModalVisible(true);
  };

  const handleNavigate = async () => {
    try {
      const mapUrl = normalizeUrl(place?.google_maps_link);

      if (!mapUrl || !isAllowedMapUrl(mapUrl)) {
        Alert.alert(t('placeDetail.noMapLinkTitle'), t('placeDetail.noMapLinkText'));
        return;
      }

      await Linking.openURL(mapUrl);
    } catch (error) {
      logWarning('Navigation error:', error?.message);
      Alert.alert(t('placeDetail.mapErrorTitle'), t('placeDetail.mapErrorText'));
    }
  };

  const handleToggleSaved = async () => {
    if (isSaved) {
      const result = await removeSavedPlace(safePlaceId);

      if (result && !result.success) {
        Alert.alert('Save failed', result.message);
      }

      return;
    }

    const result = await savePlace(place);

    if (result && !result.success) {
      Alert.alert('Save failed', result.message);
    }
  };

  // Portrait tablets have room for all actions in one row.
  const actionButtonStyle = [
    styles.actionButton,
    big && styles.actionButtonLarge,
    isTablet && !isTwoColumn && styles.actionButtonRow,
  ];

  const categoryLabel = getCategoryLabel(place.categoryId, place.categoryName, language);
  const cityName = city?.name || t('common.unknownCityTitle');

  const descriptionCard = (
      <View style={[styles.card, big && styles.cardLarge]}>
        <Text style={[styles.cardTitle, big && styles.cardTitleLarge]}>{t('common.description')}</Text>
        {placeErrorMessage ? (
          <Text style={styles.errorText}>{placeErrorMessage}</Text>
        ) : null}
        <Text style={[styles.description, big && styles.descriptionLarge]}>
          {place.description || t('common.noDescriptionPlace')}
        </Text>
      </View>
  );

  const detailsContent = (
    <>
      <View style={styles.infoGrid}>
        <View style={[styles.infoCard, big && styles.infoCardLarge, { marginRight: 8 }]}>
          <Ionicons name="star-outline" size={22} color={colors.primary} />
          <Text style={[styles.infoLabel, big && styles.infoLabelLarge]}>{t('common.rating')}</Text>
          <Text style={[styles.infoValue, big && styles.infoValueLarge]}>{place.rating || t('common.nA')}</Text>
        </View>

        <View style={[styles.infoCard, big && styles.infoCardLarge, { marginLeft: 8 }]}>
          <Ionicons name="call-outline" size={22} color={colors.primary} />
          <Text style={[styles.infoLabel, big && styles.infoLabelLarge]}>{t('common.phone')}</Text>
          <Text style={[styles.infoValue, big && styles.infoValueLarge]} numberOfLines={1}>
            {phoneNumber}
          </Text>
        </View>
      </View>

      <View style={styles.actionButtons}>
        <TouchableOpacity
          style={[
            ...actionButtonStyle,
            hasPhone ? styles.secondaryActionButton : styles.primaryActionButton,
          ]}
          onPress={handleNavigate}
          activeOpacity={0.88}
        >
          <Ionicons name="navigate" size={20} color={hasPhone ? colors.primary : '#FFFFFF'} />
          <Text
            style={[
              hasPhone ? styles.actionButtonText : styles.primaryActionButtonText,
              big && styles.actionTextLarge,
            ]}
          >
            {t('common.navigate')}
          </Text>
        </TouchableOpacity>

        {hasPhone ? (
          <TouchableOpacity
            style={[...actionButtonStyle, styles.primaryActionButton]}
            onPress={handleCall}
            activeOpacity={0.88}
          >
            <Ionicons name="call" size={20} color="#FFFFFF" />
            <Text style={[styles.primaryActionButtonText, big && styles.actionTextLarge]}>{t('common.call')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={actionButtonStyle}
          onPress={handleAddToTrip}
          activeOpacity={0.88}
        >
          <Ionicons name="calendar-outline" size={22} color={colors.primary} />
          <Text style={[styles.actionButtonText, big && styles.actionTextLarge]}>{t('placeDetail.addToTrip')}</Text>
        </TouchableOpacity>

        {place.website ? (
          <TouchableOpacity style={actionButtonStyle} onPress={handleOpenWebsite}>
            <Ionicons name="globe-outline" size={22} color={colors.primary} />
            <Text style={[styles.actionButtonText, big && styles.actionTextLarge]}>{t('placeDetail.website')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </>
  );

  return (
    <View style={styles.screen}>
      {/* The photo banner runs under the status bar on every screen size. */}
      <SafeAreaView style={styles.safeArea} edges={[]}>
        <StatusBar style="light" />

        <ScrollView
          style={styles.content}
          contentContainerStyle={[
            styles.contentContainer,
            { paddingHorizontal: pagePadding },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={refreshApp}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <PlacePhotoBanner
            key={String(safePlaceId || 'place')}
            photos={imageGallery}
            width={contentWidth}
            height={bannerHeight}
            screenPadding={pagePadding}
            categoryLabel={categoryLabel}
            rating={place.rating}
            title={place.name}
            cityName={cityName}
            address={address}
            isSaved={isSaved}
            onToggleSaved={handleToggleSaved}
            keyPrefix={String(safePlaceId || 'place')}
            large={big}
          />

          {isTwoColumn ? (
            <View style={[styles.splitRow, { columnGap }]}>
              <View style={styles.splitMain}>{descriptionCard}</View>
              <View style={styles.splitSide}>{detailsContent}</View>
            </View>
          ) : (
            <>
              {descriptionCard}
              {detailsContent}
            </>
          )}
        </ScrollView>

        <AddToTripModal
          visible={tripModalVisible}
          place={place}
          onClose={() => setTripModalVisible(false)}
        />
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

  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },

  content: {
    flex: 1,
  },

  contentContainer: {
    paddingTop: 0,
    paddingBottom: Platform.OS === 'android' ? 40 : 140,
  },

  splitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },

  // Wide screens: description on the left, details and actions on the right.
  splitMain: {
    flex: 1.3,
  },

  splitSide: {
    flex: 1,
  },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 18,
    marginBottom: 16,
  },

  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 10,
  },

  description: {
    fontSize: 15,
    lineHeight: 23,
    color: '#4B5563',
  },

  // Tablets: larger text and roomier cards and buttons.
  cardLarge: {
    padding: 24,
    borderRadius: 24,
    marginBottom: 18,
  },

  cardTitleLarge: {
    fontSize: 19,
    marginBottom: 12,
  },

  descriptionLarge: {
    fontSize: 17,
    lineHeight: 27,
  },

  infoCardLarge: {
    paddingVertical: 22,
    borderRadius: 22,
  },

  infoLabelLarge: {
    fontSize: 14,
  },

  infoValueLarge: {
    fontSize: 19,
  },

  actionButtonLarge: {
    paddingVertical: 19,
    borderRadius: 18,
  },

  actionTextLarge: {
    fontSize: 16,
  },

  errorText: {
    fontSize: 13,
    lineHeight: 19,
    color: '#B45309',
    marginBottom: 10,
    fontWeight: '600',
  },

  infoGrid: {
    flexDirection: 'row',
    marginBottom: 20,
  },

  infoCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    alignItems: 'center',
  },

  infoLabel: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 8,
    fontWeight: '500',
  },

  infoValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#222222',
    marginTop: 4,
    textAlign: 'center',
  },

  actionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 20,
  },

  actionButton: {
    ...raisedOutlineButton,
    flexGrow: 1,
    flexBasis: '47%',
    minWidth: 138,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.primary,
  },

  actionButtonRow: {
    flexBasis: '22%',
    minWidth: 0,
  },

  primaryActionButton: {
    ...raisedButton,
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },

  secondaryActionButton: {
    backgroundColor: '#FFFFFF',
  },

  actionButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },

  primaryActionButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    marginLeft: 8,
  },

  stateBackRow: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },

  notFound: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },

  notFoundTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 8,
  },

  notFoundText: {
    fontSize: 14,
    color: '#6B7280',
    textAlign: 'center',
  },
});
