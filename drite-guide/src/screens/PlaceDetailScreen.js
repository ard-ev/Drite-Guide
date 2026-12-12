import React, { useCallback, useEffect, useMemo, useState } from 'react';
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
import { getCategoryLabel, getImageSource } from '../utils/placeMeta';
import { useTranslation } from '../context/TranslationContext';
import AddToTripModal from '../components/AddToTripModal';
import { getPlaceById as fetchPlaceById } from '../services/placesService';
import { normalizePlace } from '../services/transformers';
import { logWarning } from '../utils/logger';
import useAppRefresh from '../hooks/useAppRefresh';
import FastImage from '../components/FastImage';
import BackButton from '../components/BackButton';
import useDeviceLayout, { WIDE_MIN_WIDTH } from '../hooks/useDeviceLayout';
import useImageRatios, { getPlacePhotos } from '../hooks/useImageRatios';

// Phone gallery: every card is as wide as its photo's shape needs at this
// height (within limits), so portrait and landscape photos both show whole.
const GALLERY_HEIGHT = 220;
const GALLERY_MIN_WIDTH = 165;
const GALLERY_MAX_WIDTH = 330;
const GALLERY_DEFAULT_WIDTH = 280;
// Tablet main photo: when its shape differs this much from the frame, it is
// shown whole on a blurred copy of itself instead of being cropped.
const MAIN_PHOTO_CROP_LIMIT = 0.18;

// From this content width on, the gallery and the details sit side by side.
const TWO_COLUMN_MIN_WIDTH = 900;
const THUMB_GAP = 10;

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
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const { contentWidth } = useDeviceLayout();

  // Tablets and unfolded foldables: the page fills the screen instead of
  // leaving empty bands at the sides. Padding, gallery and columns all grow
  // with the available width.
  const isTablet = contentWidth >= WIDE_MIN_WIDTH;
  const isTwoColumn = contentWidth >= TWO_COLUMN_MIN_WIDTH;
  const pagePadding = isTablet ? Math.round(clamp(contentWidth * 0.035, 24, 48)) : 20;
  const innerWidth = Math.max(0, contentWidth - pagePadding * 2);
  const columnGap = isTwoColumn ? Math.round(clamp(innerWidth * 0.035, 24, 40)) : 0;
  const mediaWidth = isTwoColumn ? Math.floor((innerWidth - columnGap) * 0.54) : innerWidth;
  const infoWidth = isTwoColumn ? innerWidth - columnGap - mediaWidth : innerWidth;
  const mainImageHeight = Math.round(mediaWidth * (isTwoColumn ? 0.78 : 0.58));
  const thumbWidth = Math.floor((mediaWidth - THUMB_GAP * 3) / 4);
  const thumbHeight = Math.round(thumbWidth * 0.72);

  const place = remotePlace || getPlaceById(placeId) || (!placeId ? routeParams.place : null);
  const savedPlaces = getSavedPlaces() || [];
  const placePhotos = useMemo(() => getPlacePhotos(place), [place]);
  const { ratios: photoRatios } = useImageRatios(placePhotos);
  const getPhotoRatio = (img) => (typeof img === 'string' ? photoRatios[img.trim()] : undefined);
  const safePlaceId = place?.id || placeId;
  const isSaved = savedPlaces
    .filter(Boolean)
    .some((item) => String(item.id) === String(safePlaceId));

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
      const category = freshPlace?.category_id
        ? getCategoryById(freshPlace.category_id)
        : null;
      const city = freshPlace?.city_id
        ? getCityById(freshPlace.city_id)
        : null;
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
  }, [
    getCategoryById,
    getCityById,
    language,
    placeId,
    refreshData,
  ]);

  const { isRefreshing, refreshApp } = useAppRefresh(loadFreshPlaceDetails);

  useEffect(() => {
    setActiveImageIndex(0);
  }, [placeId]);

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

  const activeImage = imageGallery[Math.min(activeImageIndex, imageGallery.length - 1)];
  const activeRatio = getPhotoRatio(activeImage);
  const showWholeMainPhoto =
    !!activeRatio &&
    mediaWidth > 0 &&
    Math.abs(Math.log(activeRatio / (mediaWidth / mainImageHeight))) > MAIN_PHOTO_CROP_LIMIT;
  const tabletGallery = (
    <View style={styles.tabletGallery}>
      {showWholeMainPhoto ? (
        <View style={[styles.tabletMainImage, { height: mainImageHeight }]}>
          <FastImage
            source={getImageSource(activeImage)}
            style={StyleSheet.absoluteFill}
            resizeMode="cover"
            blurRadius={28}
          />
          <View style={styles.tabletMainImageDim} />
          <FastImage
            source={getImageSource(activeImage)}
            style={StyleSheet.absoluteFill}
            resizeMode="contain"
          />
        </View>
      ) : (
        <FastImage
          source={getImageSource(activeImage)}
          style={[styles.tabletMainImage, { height: mainImageHeight }]}
          resizeMode="cover"
        />
      )}

      {imageGallery.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.thumbRow}
        >
          {imageGallery.map((img, index) => (
            <TouchableOpacity
              key={`${safePlaceId || 'place'}-thumb-${index}`}
              activeOpacity={0.85}
              onPress={() => setActiveImageIndex(index)}
              style={[
                styles.thumbFrame,
                { width: thumbWidth, height: thumbHeight },
                index === activeImageIndex && styles.thumbFrameActive,
              ]}
            >
              <FastImage
                source={getImageSource(img)}
                style={styles.thumbImage}
                resizeMode="cover"
              />
            </TouchableOpacity>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );

  // Portrait tablets have room for all actions in one row.
  const actionButtonStyle = [styles.actionButton, isTablet && !isTwoColumn && styles.actionButtonRow];

  const infoContent = (
    <>
      <View style={styles.topSection}>
        <View style={styles.categoryBadge}>
          <Ionicons name="pricetag-outline" size={16} color={colors.primary} />
          <Text style={styles.categoryLabel}>
            {getCategoryLabel(place.categoryId, place.categoryName, language)}
          </Text>
        </View>

        {place.rating ? (
          <View style={styles.ratingBadge}>
            <Ionicons name="star" size={16} color="#F59E0B" />
            <Text style={styles.ratingText}>{place.rating}</Text>
          </View>
        ) : null}
      </View>

      <Text style={styles.placeName}>{place.name}</Text>

      <View style={styles.metaRow}>
        <View style={styles.metaItem}>
          <Ionicons name="location-outline" size={16} color={colors.primary} />
          <Text style={styles.metaText}>{city?.name || t('common.unknownCityTitle')}</Text>
        </View>

        <View style={styles.metaDot} />

        <View style={styles.metaItem}>
          <Ionicons name="navigate-outline" size={16} color={colors.primary} />
          <Text style={styles.metaText} numberOfLines={1}>
            {address}
          </Text>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>{t('common.description')}</Text>
        {placeErrorMessage ? (
          <Text style={styles.errorText}>{placeErrorMessage}</Text>
        ) : null}
        <Text style={styles.description}>
          {place.description || t('common.noDescriptionPlace')}
        </Text>
      </View>

      <View style={styles.infoGrid}>
        <View style={[styles.infoCard, { marginRight: 8 }]}>
          <Ionicons name="star-outline" size={22} color={colors.primary} />
          <Text style={styles.infoLabel}>{t('common.rating')}</Text>
          <Text style={styles.infoValue}>{place.rating || t('common.nA')}</Text>
        </View>

        <View style={[styles.infoCard, { marginLeft: 8 }]}>
          <Ionicons name="call-outline" size={22} color={colors.primary} />
          <Text style={styles.infoLabel}>{t('common.phone')}</Text>
          <Text style={styles.infoValue} numberOfLines={1}>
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
          <Text style={hasPhone ? styles.actionButtonText : styles.primaryActionButtonText}>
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
            <Text style={styles.primaryActionButtonText}>{t('common.call')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          style={actionButtonStyle}
          onPress={handleAddToTrip}
          activeOpacity={0.88}
        >
          <Ionicons name="calendar-outline" size={22} color={colors.primary} />
          <Text style={styles.actionButtonText}>{t('placeDetail.addToTrip')}</Text>
        </TouchableOpacity>

        {place.website ? (
          <TouchableOpacity style={actionButtonStyle} onPress={handleOpenWebsite}>
            <Ionicons name="globe-outline" size={22} color={colors.primary} />
            <Text style={styles.actionButtonText}>{t('placeDetail.website')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </>
  );

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <StatusBar style="dark" />

        <View style={[styles.header, { paddingHorizontal: pagePadding }]}>
          <BackButton />
          <Text style={styles.headerTitle}>{t('common.details')}</Text>

          <TouchableOpacity
            style={styles.iconButton}
            onPress={handleToggleSaved}
            activeOpacity={0.85}
          >
            <Ionicons
              name={isSaved ? 'bookmark' : 'bookmark-outline'}
              size={22}
              color={colors.primary}
            />
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.content}
          contentContainerStyle={[styles.contentContainer, { paddingHorizontal: pagePadding }]}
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
          {isTablet ? (
            <View style={isTwoColumn ? [styles.splitRow, { columnGap }] : null}>
              <View style={{ width: mediaWidth }}>{tabletGallery}</View>
              <View style={{ width: infoWidth }}>{infoContent}</View>
            </View>
          ) : (
            <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.galleryRow}
            >
              {imageGallery.map((img, index) => {
                const ratio = getPhotoRatio(img);
                const width = ratio
                  ? Math.round(clamp(GALLERY_HEIGHT * ratio, GALLERY_MIN_WIDTH, GALLERY_MAX_WIDTH))
                  : GALLERY_DEFAULT_WIDTH;

                return (
                  <FastImage
                    key={`${safePlaceId || 'place'}-image-${index}`}
                    source={getImageSource(img)}
                    style={[
                      styles.galleryImage,
                      { width },
                      index === 0 ? styles.galleryImageFirst : null,
                    ]}
                    resizeMode="cover"
                  />
                );
              })}
            </ScrollView>
              {infoContent}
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

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 12,
    backgroundColor: '#F5F5F5',
  },

  headerSpacer: {
    width: 40,
    height: 40,
  },

  iconButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
  },

  content: {
    flex: 1,
  },

  contentContainer: {
    paddingTop: 4,
    paddingBottom: Platform.OS === 'android' ? 40 : 140,
  },

  galleryRow: {
    paddingRight: 6,
    marginBottom: 18,
  },

  galleryImage: {
    width: 280,
    height: 220,
    borderRadius: 24,
    marginRight: 12,
    backgroundColor: '#E5E7EB',
  },

  galleryImageFirst: {
    marginLeft: 0,
  },

  splitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },

  tabletGallery: {
    marginBottom: 22,
  },

  tabletMainImage: {
    width: '100%',
    borderRadius: 26,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
  },

  tabletMainImageDim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.18)',
  },

  thumbRow: {
    gap: THUMB_GAP,
    paddingTop: THUMB_GAP,
  },

  thumbFrame: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: '#E5E7EB',
  },

  thumbFrameActive: {
    borderColor: colors.primary,
  },

  thumbImage: {
    width: '100%',
    height: '100%',
  },

  topSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },

  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FDECEC',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },

  categoryLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
    marginLeft: 6,
  },

  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },

  ratingText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#92400E',
    marginLeft: 6,
  },

  placeName: {
    fontSize: 30,
    fontWeight: '800',
    color: '#222222',
    marginBottom: 10,
  },

  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    marginBottom: 20,
  },

  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    maxWidth: '46%',
  },

  metaText: {
    fontSize: 14,
    color: '#6B7280',
    fontWeight: '500',
    marginLeft: 6,
  },

  metaDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    marginHorizontal: 10,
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
