import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  Image,
  Keyboard,
  Linking,
  Platform,
  PixelRatio,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { VideoView, useVideoPlayer } from 'expo-video';
import { LinearGradient } from 'expo-linear-gradient';
import ProfileAvatar from '../components/ProfileAvatar';
import colors from '../theme/colors';
import { raisedButton } from '../theme/buttons';
import { useAppData } from '../context/AppDataContext';
import { useAuth } from '../context/AuthContext';
import { getCategoryLabel, getImageSource } from '../utils/placeMeta';
import { getProfileByUsername, searchProfiles } from '../services/profileService';
import { useTranslation } from '../context/TranslationContext';
import useAppRefresh from '../hooks/useAppRefresh';
import FastImage from '../components/FastImage';
import useDeviceLayout, { getGridColumns } from '../hooks/useDeviceLayout';
import useImageRatios, { getPlacePhotos, pickBestFitPhoto } from '../hooks/useImageRatios';

const HERO_COUNT = 4;
const SCREEN_HORIZONTAL_PADDING = 20;
const HERO_GAP = 14;
const CATEGORY_GAP = 14;
// From this content width on, all hero cards are shown side by side.
const HERO_ROW_MIN_WIDTH = 940;
const VIDEO_HERO_INDEX = 1;
const CATEGORY_PRIORITY = [
  'restaurants',
  'hotels',
  'cafes',
  'bars',
  'beaches',
  'historical',
  'hidden_gems',
  'government_help',
  'governmenthelp',
  'governmentservices',
];
const HIDDEN_HOME_CATEGORY_KEYS = ['mosque', 'mosques', 'church', 'churches'];
const CONTACT_PAGE_URL = 'https://driteguide.com/contact.html';

// The local calendar day, e.g. "2026-12-09": the place of the day changes
// with it.
function getLocalDayKey(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

// FNV-1a: spreads neighbouring days over the whole list, so tomorrow's place
// is not simply the next one in line.
function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

// Everyone sees the same place on the same day; only places with a photo.
function pickPlaceOfTheDay(places, dayKey) {
  const candidates = (places || [])
    .filter((place) => place?.id && place.image)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  if (candidates.length === 0) return null;
  return candidates[hashString(dayKey) % candidates.length];
}

// Carousel on phones; a plain row of cards on wide screens.
function HeroContainer({ isRow, scrollRef, frameStyle, snapInterval, onScroll, children }) {
  if (isRow) {
    return <>{children}</>;
  }

  return (
    <ScrollView
      ref={scrollRef}
      style={frameStyle}
      horizontal
      pagingEnabled
      snapToInterval={snapInterval || undefined}
      showsHorizontalScrollIndicator={false}
      decelerationRate="fast"
      bounces={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      {children}
    </ScrollView>
  );
}

export default function HomeScreen({ route }) {
  const navigation = useNavigation();
  const isFocused = useIsFocused();
  const { fontScale } = useWindowDimensions();
  // Width next to the vertical menu bar on tablets and foldables.
  const { contentWidth: windowWidth } = useDeviceLayout();
  const screenScrollRef = useRef(null);
  const heroScrollRef = useRef(null);
  const activeHeroIndexRef = useRef(0);
  const userSearchRequestRef = useRef(0);
  const { categories, places, cities, errorMessage } = useAppData();
  const { currentUser } = useAuth();
  const { t, tc, language } = useTranslation();

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [categorySuggestions, setCategorySuggestions] = useState([]);
  const [citySuggestions, setCitySuggestions] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [activeHeroIndex, setActiveHeroIndex] = useState(0);
  const [userSuggestions, setUserSuggestions] = useState([]);
  const [userResults, setUserResults] = useState([]);
  const [categoryResults, setCategoryResults] = useState([]);
  const [cityResults, setCityResults] = useState([]);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const refreshKey = route?.params?.refreshKey;
  // Re-read on every render (cheap), so the place moves on after midnight.
  const dayKey = getLocalDayKey();
  const dailyPlace = useMemo(() => pickPlaceOfTheDay(places, dayKey), [places, dayKey]);
  const dailyPlaceCity = dailyPlace
    ? cities.find((city) => String(city.id) === String(dailyPlace.cityId))?.name
    : '';
  const dailyPlaceMeta = dailyPlace
    ? [
        getCategoryLabel(dailyPlace.categoryId, dailyPlace.categoryName, language),
        dailyPlaceCity,
      ].filter(Boolean).join(' · ')
    : '';
  const availableWidth = Math.max(windowWidth - SCREEN_HORIZONTAL_PADDING * 2, 0);
  // Wide screens show the three hero cards next to each other instead of a
  // swipeable carousel.
  const isHeroRow = availableWidth >= HERO_ROW_MIN_WIDTH;
  // In the carousel a card must be a whole number of screen pixels wide:
  // otherwise each snap position lands a fraction of a pixel off and a thin
  // strip of the neighbouring card (the dark partner card next to the video)
  // shows at the edge.
  const heroWidth = isHeroRow
    ? Math.floor((availableWidth - HERO_GAP * (HERO_COUNT - 1)) / HERO_COUNT)
    : Math.floor(availableWidth * PixelRatio.get()) / PixelRatio.get();
  const baseHeroHeight = isHeroRow ? 250 : heroWidth < 250 ? 230 : heroWidth < 370 ? 218 : 206;
  const heroHeight = Math.round(baseHeroHeight * Math.max(1, fontScale));
  const heroFrameStyle = { width: heroWidth, height: heroHeight };
  // The card shows the place's photo whose shape fits the card best (main
  // picture when it fits), so a portrait photo is not cut down to a strip.
  // Until the photos are measured the card stays dark instead of flashing
  // the main picture first.
  const dailyPlacePhotos = useMemo(() => getPlacePhotos(dailyPlace), [dailyPlace]);
  const { ratios: dailyPhotoRatios, ready: dailyPhotosMeasured } = useImageRatios(dailyPlacePhotos);
  const dailyHeroPhoto = dailyPhotosMeasured
    ? pickBestFitPhoto(dailyPlacePhotos, dailyPhotoRatios, heroWidth / heroHeight)
    : null;
  // Only portrait photos left: show the whole photo on a blurred copy of
  // itself instead of cutting it down to a thin strip.
  const dailyHeroRatio = dailyHeroPhoto ? dailyPhotoRatios[dailyHeroPhoto] : null;
  const showWholeDailyPhoto =
    !!dailyHeroRatio && Math.abs(Math.log(dailyHeroRatio / (heroWidth / heroHeight))) > 0.45;
  const categoryColumns = getGridColumns(windowWidth);
  const categoryCardStyle = categoryColumns > 2
    ? {
        width: Math.floor(
          (availableWidth - CATEGORY_GAP * (categoryColumns - 1)) / categoryColumns
        ),
      }
    : null;

  const heroVideoPlayer = useVideoPlayer(
    require('../../assets/videos/albania-hero.mp4'),
    (player) => {
      // The hero video is silent decoration: it must never take the audio
      // session, so music from other apps (Spotify etc.) keeps playing.
      player.muted = true;
      player.volume = 0;
      player.audioMixingMode = 'mixWithOthers';
      player.showNowPlayingNotification = false;
      player.staysActiveInBackground = false;
      player.loop = true;
      player.currentTime = 0;
    }
  );

  useEffect(() => {
    if (!heroVideoPlayer) return;

    if (isFocused && (isHeroRow || activeHeroIndex === VIDEO_HERO_INDEX)) {
      heroVideoPlayer.play();
    } else {
      heroVideoPlayer.pause();
    }
  }, [heroVideoPlayer, isFocused, activeHeroIndex, isHeroRow]);

  useEffect(() => {
    activeHeroIndexRef.current = activeHeroIndex;
  }, [activeHeroIndex]);

  useEffect(() => {
    if (heroWidth <= 0 || isHeroRow) return;

    heroScrollRef.current?.scrollTo({
      x: activeHeroIndexRef.current * heroWidth,
      animated: false,
    });
  }, [heroWidth, isHeroRow]);

  useEffect(() => {
    if (hasSearched || heroWidth <= 0 || isHeroRow) return;

    const interval = setInterval(() => {
      // From the last card this slides on to the copy of the first card
      // (position HERO_COUNT); handleHeroScroll then jumps back to the start.
      const nextPosition = activeHeroIndexRef.current + 1;

      heroScrollRef.current?.scrollTo({
        x: nextPosition * heroWidth,
        animated: true,
      });
      setActiveHeroIndex(nextPosition % HERO_COUNT);
    }, 10000);

    return () => clearInterval(interval);
  }, [hasSearched, heroWidth, isHeroRow]);

  useEffect(() => {
    const keyboardShowEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const keyboardHideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSubscription = Keyboard.addListener(keyboardShowEvent, (event) => {
      setKeyboardHeight(event.endCoordinates?.height || 0);
    });
    const hideSubscription = Keyboard.addListener(keyboardHideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const normalizeCategoryKey = (value) =>
    String(value || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '');

  const getCategoryKey = (category) => {
    const candidates = [
      category?.legacyId,
      category?.id,
      category?.name,
    ].map(normalizeCategoryKey);

    const aliases = {
      historical: 'historicalsites',
      historicalsites: 'historical',
      cat000006: 'historical',
      hiddengems: 'hidden_gems',
      religioussites: 'religious_sites',
      government: 'government_help',
      catgovernment: 'government_help',
      cat000008: 'government_help',
      government_help: 'government_help',
      governmentservice: 'government_help',
      governmentservices: 'government_help',
      governmenthelp: 'government_help',
      mosques: 'religious_sites',
      churches: 'religious_sites',
    };

    for (const candidate of candidates) {
      if (aliases[candidate]) {
        return aliases[candidate];
      }

      if (CATEGORY_PRIORITY.includes(candidate)) {
        return candidate;
      }
    }

    return candidates[0] || '';
  };

  const isHiddenHomeCategory = (category) => {
    const rawKeys = [category?.legacyId, category?.id, category?.name].map(
      normalizeCategoryKey
    );

    return rawKeys.some((key) => HIDDEN_HOME_CATEGORY_KEYS.includes(key));
  };

  const categoryCards = [...categories].filter(Boolean)
    .filter((category) => !isHiddenHomeCategory(category))
    .sort((left, right) => {
      const leftKey = getCategoryKey(left);
      const rightKey = getCategoryKey(right);
      const leftPriority = CATEGORY_PRIORITY.indexOf(leftKey);
      const rightPriority = CATEGORY_PRIORITY.indexOf(rightKey);

      if (leftPriority !== -1 || rightPriority !== -1) {
        if (leftPriority === -1) return 1;
        if (rightPriority === -1) return -1;
        return leftPriority - rightPriority;
      }

      return String(left.name || '').localeCompare(String(right.name || ''));
    })
    .map((category) => ({
      id: category.id,
      label: category.name,
      subtitle: category.subtitle || t(`categories.subtitles.${getCategoryKey(category)}`),
      image: category.image,
    }));

  const getCityName = (cityId) => {
    return cities.filter(Boolean).find((city) => city.id === cityId)?.name || t('common.unknownCityTitle');
  };

  const normalizeText = (text) => {
    return (text || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, '')
      .trim();
  };

  const levenshteinDistance = (a, b) => {
    const matrix = Array.from({ length: b.length + 1 }, () =>
      Array(a.length + 1).fill(0)
    );

    for (let i = 0; i <= a.length; i += 1) {
      matrix[0][i] = i;
    }

    for (let j = 0; j <= b.length; j += 1) {
      matrix[j][0] = j;
    }

    for (let j = 1; j <= b.length; j += 1) {
      for (let i = 1; i <= a.length; i += 1) {
        const indicator = a[i - 1] === b[j - 1] ? 0 : 1;

        matrix[j][i] = Math.min(
          matrix[j][i - 1] + 1,
          matrix[j - 1][i] + 1,
          matrix[j - 1][i - 1] + indicator
        );
      }
    }

    return matrix[b.length][a.length];
  };

  const getSimilarityScore = (query, target) => {
    if (!query || !target) return 0;

    const normalizedQuery = normalizeText(query);
    const normalizedTarget = normalizeText(target);

    if (!normalizedQuery || !normalizedTarget) return 0;

    if (normalizedTarget === normalizedQuery) return 100;
    if (normalizedTarget.startsWith(normalizedQuery)) return 80;
    if (normalizedTarget.includes(normalizedQuery)) return 60;

    const queryWords = normalizedQuery.split(' ').filter(Boolean);
    const targetWords = normalizedTarget.split(' ').filter(Boolean);

    let partialMatches = 0;

    queryWords.forEach((queryWord) => {
      if (
        targetWords.some(
          (targetWord) =>
            targetWord.includes(queryWord) ||
            queryWord.includes(targetWord) ||
            levenshteinDistance(queryWord, targetWord) <= 1
        )
      ) {
        partialMatches += 1;
      }
    });

    if (partialMatches > 0) {
      return 30 + partialMatches * 10;
    }

    if (levenshteinDistance(normalizedQuery, normalizedTarget) <= 2) {
      return 25;
    }

    return 0;
  };

  const buildSearchResults = (query) => {
    return places
      .filter(Boolean)
      .map((place) => {
        const cityName = getCityName(place.cityId);
        const categoryLabel = getCategoryLabel(
          place.categoryId,
          place.categoryName,
          language
        );

        const score = Math.max(
          getSimilarityScore(query, place.name),
          getSimilarityScore(query, cityName),
          getSimilarityScore(query, place.categoryId),
          getSimilarityScore(query, categoryLabel)
        );

        return {
          ...place,
          searchScore: score,
        };
      })
      .filter((place) => place.searchScore > 0)
      .sort((a, b) => {
        if (b.searchScore !== a.searchScore) {
          return b.searchScore - a.searchScore;
        }
        return Number(b.rating || 0) - Number(a.rating || 0);
      });
  };

  const buildCategorySearchResults = (query) => {
    return categories
      .filter(Boolean)
      .map((category) => {
        const score = Math.max(
          getSimilarityScore(query, category.name),
          getSimilarityScore(query, category.id),
          getSimilarityScore(query, category.legacyId),
          getSimilarityScore(query, getCategoryKey(category))
        );

        return {
          ...category,
          searchScore: score,
        };
      })
      .filter((category) => category.searchScore > 0)
      .sort((a, b) => {
        if (b.searchScore !== a.searchScore) {
          return b.searchScore - a.searchScore;
        }

        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  };

  const buildCitySearchResults = (query) => {
    return cities
      .filter(Boolean)
      .map((city) => {
        const score = Math.max(
          getSimilarityScore(query, city.name),
          getSimilarityScore(query, city.id),
          getSimilarityScore(query, city.legacyId),
          getSimilarityScore(query, city.location_text)
        );

        return {
          ...city,
          searchScore: score,
        };
      })
      .filter((city) => city.searchScore > 0)
      .sort((a, b) => {
        if (b.searchScore !== a.searchScore) {
          return b.searchScore - a.searchScore;
        }

        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  };

  const searchUsers = async (query) => {
    const userQuery = String(query || '').trim().replace(/^@+/, '');
    const requestId = userSearchRequestRef.current + 1;
    userSearchRequestRef.current = requestId;

    if (!userQuery) {
      setUserSuggestions([]);
      return [];
    }

    try {
      const nextUsers = await searchProfiles(userQuery, currentUser?.id);

      if (requestId === userSearchRequestRef.current) {
        setUserSuggestions(nextUsers.slice(0, 5));
      }

      return nextUsers;
    } catch (_searchError) {
      try {
        const fallbackProfile = await getProfileByUsername(userQuery, currentUser?.id);
        const fallbackUsers = fallbackProfile ? [fallbackProfile] : [];

        if (requestId === userSearchRequestRef.current) {
          setUserSuggestions(fallbackUsers);
        }

        return fallbackUsers;
      } catch (_profileError) {
        if (requestId === userSearchRequestRef.current) {
          setUserSuggestions([]);
        }

        return [];
      }
    }
  };

  const clearSearchState = useCallback(() => {
    userSearchRequestRef.current += 1;
    setSearchResults([]);
    setCategoryResults([]);
    setCityResults([]);
    setUserResults([]);
    setSuggestions([]);
    setCategorySuggestions([]);
    setCitySuggestions([]);
    setUserSuggestions([]);
    setHasSearched(false);
    setSearchQuery('');
  }, []);
  const { isRefreshing, refreshApp } = useAppRefresh(clearSearchState);

  const handleSearchInputChange = async (text) => {
    setSearchQuery(text);
    setHasSearched(false);

    const query = normalizeText(text);

    if (!query) {
      userSearchRequestRef.current += 1;
      setSuggestions([]);
      setCategorySuggestions([]);
      setCitySuggestions([]);
      setUserSuggestions([]);
      return;
    }

    const suggestionResults = buildSearchResults(query).slice(0, 5);
    const nextCategorySuggestions = buildCategorySearchResults(query).slice(0, 4);
    const nextCitySuggestions = buildCitySearchResults(query).slice(0, 4);
    setSuggestions(suggestionResults);
    setCategorySuggestions(nextCategorySuggestions);
    setCitySuggestions(nextCitySuggestions);
    await searchUsers(text);
  };

  const handleSearch = async () => {
    const query = normalizeText(searchQuery);

    if (!query) {
      return;
    }

    const filteredPlaces = buildSearchResults(query);
    const filteredCategories = buildCategorySearchResults(query);
    const filteredCities = buildCitySearchResults(query);
    const filteredUsers = await searchUsers(searchQuery);

    setSearchResults(filteredPlaces);
    setCategoryResults(filteredCategories);
    setCityResults(filteredCities);
    setUserResults(filteredUsers);
    setSuggestions([]);
    setCategorySuggestions([]);
    setCitySuggestions([]);
    setUserSuggestions([]);
    setHasSearched(true);
  };

  const handleCategoryPress = (category) => {
    setSuggestions([]);
    setHasSearched(false);

    navigation.navigate('CategoryPlaces', {
      categoryId: category.id,
      categoryLabel: category.label,
    });
  };

  const clearSearchResults = () => {
    clearSearchState();
  };

  useEffect(() => {
    if (!refreshKey) {
      return;
    }

    clearSearchState();
    setActiveHeroIndex(0);
    screenScrollRef.current?.scrollTo({ y: 0, animated: false });
    heroScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [clearSearchState, refreshKey]);

  const clearSearchSuggestions = () => {
    userSearchRequestRef.current += 1;
    setSuggestions([]);
    setCategorySuggestions([]);
    setCitySuggestions([]);
    setUserSuggestions([]);
    setSearchQuery('');
  };

  const navigateToCategory = (category) => {
    clearSearchSuggestions();
    navigation.navigate('CategoryPlaces', {
      categoryId: category.id,
      categoryLabel: category.name,
    });
  };

  const navigateToCity = (city) => {
    clearSearchSuggestions();
    navigation.navigate('CityPlaces', {
      cityId: city.id,
    });
  };

  const navigateToProfile = (user) => {
    clearSearchSuggestions();
    navigation.navigate('Profile', {
      username: user.username,
      profile: user,
    });
  };

  const navigateToPlace = (place) => {
    clearSearchSuggestions();
    if (!place?.id) return;
    navigation.navigate('PlaceDetails', { placeId: place.id, place });
  };

  // "Tell us what you do" opens the contact page on driteguide.com.
  const handlePartnerContactPress = () => {
    Linking.openURL(CONTACT_PAGE_URL);
  };

  const handleSupportPress = () => {
    Linking.openURL(CONTACT_PAGE_URL);
  };

  // Runs while the carousel scrolls, so the dots follow a swipe at once (the
  // web never sends a momentum end event); same index → no re-render.
  const handleHeroScroll = (event) => {
    if (heroWidth <= 0) return;

    const offsetX = event.nativeEvent.contentOffset.x;
    const position = Math.max(0, Math.min(Math.round(offsetX / heroWidth), HERO_COUNT));

    // Arrived on the copy of the first card: jump to the real one. Both look
    // the same, so the jump cannot be seen.
    if (offsetX >= HERO_COUNT * heroWidth - 1) {
      heroScrollRef.current?.scrollTo({ x: 0, animated: false });
    }

    setActiveHeroIndex(position % HERO_COUNT);
  };

  // The first hero card; also shown again after the last card for the loop.
  const introHeroCard = (
    <View style={[styles.heroCard, heroFrameStyle]}>
      <Text style={styles.heroEyebrow}>{t('home.heroEyebrow')}</Text>
      <Text style={styles.heroTitle}>{t('home.heroTitle')}</Text>
      <Text style={styles.heroText}>{t('home.heroText')}</Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <StatusBar style="dark" />

        <ScrollView
          ref={screenScrollRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[
            styles.content,
            keyboardHeight > 0 && { paddingBottom: keyboardHeight + (Platform.OS === 'android' ? 32 : 120) },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onScrollBeginDrag={Keyboard.dismiss}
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
            <View style={styles.headerTextWrap}>
              <Text style={styles.title}>Dritë Guide</Text>
              <Text style={styles.subtitle}>{t('home.subtitle')}</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.82}
              onPress={handleSupportPress}
              accessibilityRole="button"
              accessibilityLabel="Open Drite Guide contact page"
            >
              <Image
                source={require('../../assets/logo.png')}
                style={styles.headerLogo}
                resizeMode="cover"
              />
            </TouchableOpacity>
          </View>

          {errorMessage && places.length === 0 ? (
            <View style={styles.noResultsCard}>
              <Text style={styles.noResultsText}>{errorMessage}</Text>
            </View>
          ) : null}

          <View style={styles.searchWrapper}>
            <TextInput
              style={styles.searchInput}
              placeholder={t('home.searchPlaceholder')}
              placeholderTextColor="#8E8E93"
              value={searchQuery}
              onChangeText={handleSearchInputChange}
              onSubmitEditing={handleSearch}
              returnKeyType="search"
            />
            <TouchableOpacity
              style={styles.searchButton}
              activeOpacity={0.85}
              onPress={handleSearch}
            >
              <Text style={styles.searchButtonText}>{t('common.search')}</Text>
            </TouchableOpacity>
            {searchQuery.trim().length > 0 ||
            hasSearched ||
            citySuggestions.length > 0 ||
            categorySuggestions.length > 0 ||
            userSuggestions.length > 0 ||
            suggestions.length > 0 ? (
              <TouchableOpacity
                style={styles.clearSearchButton}
                activeOpacity={0.85}
                onPress={clearSearchState}
                accessibilityRole="button"
                accessibilityLabel={t('home.clearSearchAccessibility')}
              >
                <Ionicons name="close" size={20} color="#6B7280" />
              </TouchableOpacity>
            ) : null}
          </View>

          {searchQuery.trim().length > 0 &&
            (citySuggestions.length > 0 ||
              categorySuggestions.length > 0 ||
              userSuggestions.length > 0 ||
              suggestions.length > 0) &&
            !hasSearched ? (
            <View style={styles.suggestionsBox}>
              {citySuggestions.map((city) => (
                <TouchableOpacity
                  key={`city-${city.id}`}
                  style={styles.suggestionItem}
                  activeOpacity={0.85}
                  onPress={() => navigateToCity(city)}
                >
                  <FastImage
                    source={getImageSource(city.heroImage || city.image)}
                    style={styles.suggestionThumb}
                    resizeMode="cover"
                  />
                  <View style={styles.suggestionTextWrap}>
                    <Text style={styles.suggestionTitle}>{city.name}</Text>
                    <Text style={styles.suggestionSubtitle}>{t('common.city')}</Text>
                  </View>
                </TouchableOpacity>
              ))}

              {categorySuggestions.map((category) => (
                <TouchableOpacity
                  key={`category-${category.id}`}
                  style={styles.suggestionItem}
                  activeOpacity={0.85}
                  onPress={() => navigateToCategory(category)}
                >
                  <FastImage
                    source={getImageSource(category.image)}
                    style={styles.suggestionThumb}
                    resizeMode="cover"
                  />
                  <View style={styles.suggestionTextWrap}>
                    <Text style={styles.suggestionTitle}>{category.name}</Text>
                    <Text style={styles.suggestionSubtitle}>{t('common.category')}</Text>
                  </View>
                </TouchableOpacity>
              ))}

              {userSuggestions.map((user, userIndex) => (
                <TouchableOpacity
                  key={`user-${user.id}`}
                  style={[
                    styles.suggestionItem,
                    userIndex === userSuggestions.length - 1 &&
                      suggestions.length === 0 &&
                      styles.suggestionItemLast,
                  ]}
                  activeOpacity={0.85}
                  onPress={() => navigateToProfile(user)}
                >
                  <View style={styles.userSuggestionAvatarWrap}>
                    <ProfileAvatar
                      profilePicturePath={user.profile_picture_path}
                      fallbackUri="https://placehold.co/120x120/E5E7EB/222222?text=DG"
                      style={styles.userSuggestionAvatar}
                    />
                  </View>
                  <View style={styles.suggestionTextWrap}>
                    <Text style={styles.suggestionTitle}>@{user.username}</Text>
                    <Text style={styles.suggestionSubtitle}>
                      {user.first_name} {user.last_name}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}

              {suggestions.filter(Boolean).map((item, index) => (
                <TouchableOpacity
                  key={item?.id || item?.legacyId || item?.name}
                  style={[
                    styles.suggestionItem,
                    index === suggestions.length - 1 &&
                    userSuggestions.length === 0 &&
                    styles.suggestionItemLast,
                  ]}
                  activeOpacity={0.85}
                  onPress={() => navigateToPlace(item)}
                >
                  <View style={styles.suggestionTextWrap}>
                    <Text style={styles.suggestionTitle}>{item.name}</Text>
                    <Text style={styles.suggestionSubtitle}>
                      {getCategoryLabel(item.categoryId, item.categoryName, language)} •{' '}
                      {getCityName(item.cityId)}
                    </Text>
                  </View>

                  {item.rating ? (
                    <View style={styles.suggestionRatingBadge}>
                      <Text style={styles.suggestionRatingText}>
                        ★ {item.rating}
                      </Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          ) : null}

          {hasSearched ? (
            <View style={styles.section}>
              <View style={styles.resultsHeaderRow}>
                <Text style={styles.sectionTitleNoMargin}>{t('home.searchResults')}</Text>

                <TouchableOpacity
                  onPress={clearSearchResults}
                  activeOpacity={0.8}
                >
                  <Text style={styles.clearResultsText}>{t('common.clear')}</Text>
                </TouchableOpacity>
              </View>

              {cityResults.length > 0 ||
                categoryResults.length > 0 ||
                userResults.length > 0 ||
                searchResults.length > 0 ? (
                <View>
                  {cityResults.length > 0 ? (
                    <View style={styles.searchGroup}>
                      <Text style={styles.searchGroupTitle}>{t('common.cities')}</Text>
                      {cityResults.filter(Boolean).map((city) => (
                        <TouchableOpacity
                          key={`result-city-${city?.id || city?.legacyId || city?.name}`}
                          style={styles.resultCard}
                          activeOpacity={0.85}
                          onPress={() => navigateToCity(city)}
                        >
                          <FastImage
                            source={getImageSource(city.heroImage || city.image)}
                            style={styles.resultImage}
                            resizeMode="cover"
                          />

                          <View style={styles.resultContent}>
                            <Text style={styles.resultTitle}>{city.name}</Text>
                            <Text style={styles.resultSubtitle}>{t('common.city')}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}

                  {categoryResults.length > 0 ? (
                    <View style={styles.searchGroup}>
                      <Text style={styles.searchGroupTitle}>{t('common.categories')}</Text>
                      {categoryResults.filter(Boolean).map((category) => (
                        <TouchableOpacity
                          key={`result-category-${category?.id || category?.legacyId || category?.name}`}
                          style={styles.resultCard}
                          activeOpacity={0.85}
                          onPress={() => navigateToCategory(category)}
                        >
                          <FastImage
                            source={getImageSource(category.image)}
                            style={styles.resultImage}
                            resizeMode="cover"
                          />

                          <View style={styles.resultContent}>
                            <Text style={styles.resultTitle}>{category.name}</Text>
                            <Text style={styles.resultSubtitle}>{t('common.category')}</Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}

                  {userResults.length > 0 ? (
                    <View style={styles.searchGroup}>
                      <Text style={styles.searchGroupTitle}>{t('common.profiles')}</Text>
                      {userResults.filter(Boolean).map((user) => (
                        <TouchableOpacity
                          key={`result-user-${user?.id || user?.username}`}
                          style={styles.userResultCard}
                          activeOpacity={0.85}
                          onPress={() => navigateToProfile(user)}
                        >
                          <ProfileAvatar
                            profilePicturePath={user.profile_picture_path}
                            fallbackUri="https://placehold.co/120x120/E5E7EB/222222?text=DG"
                            style={styles.userResultAvatar}
                          />
                          <View style={styles.userResultContent}>
                            <Text style={styles.resultTitle}>
                              {user.first_name} {user.last_name}
                            </Text>
                            <Text style={styles.resultSubtitle}>
                              @{user.username} • {tc('common.countFollowers', user.followers_count || 0)}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}

                  {searchResults.length > 0 ? (
                    <Text style={styles.searchGroupTitle}>{t('common.places')}</Text>
                  ) : null}

                  {searchResults.filter(Boolean).map((place) => (
                    <TouchableOpacity
                      key={place?.id || place?.legacyId || place?.name}
                      style={styles.resultCard}
                      activeOpacity={0.85}
                      onPress={() => navigateToPlace(place)}
                    >
                      <FastImage
                        source={getImageSource(place.image)}
                        style={styles.resultImage}
                        resizeMode="cover"
                      />

                      <View style={styles.resultContent}>
                        <View style={styles.resultTopRow}>
                          <View style={styles.resultTextWrap}>
                            <Text style={styles.resultTitle}>{place.name}</Text>
                            <Text style={styles.resultSubtitle}>
                              {getCategoryLabel(place.categoryId, place.categoryName, language)} •{' '}
                              {getCityName(place.cityId)}
                            </Text>
                          </View>

                          {place.rating ? (
                            <View style={styles.ratingBadge}>
                              <Text style={styles.ratingText}>
                                ★ {place.rating}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <Text style={styles.resultDescription} numberOfLines={2}>
                          {place.description}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : (
                <View style={styles.noResultsCard}>
                  <Text style={styles.noResultsText}>{t('common.noResults')}</Text>
                </View>
              )}
            </View>
          ) : (
            <>
              <View style={styles.heroSection}>
                <View
                  style={
                    isHeroRow
                      ? [styles.heroRow, { height: heroHeight }]
                      : [styles.heroViewport, heroFrameStyle]
                  }
                >
                  <HeroContainer
                    isRow={isHeroRow}
                    scrollRef={heroScrollRef}
                    frameStyle={heroFrameStyle}
                    snapInterval={heroWidth}
                    onScroll={handleHeroScroll}
                  >
                    {introHeroCard}

                    <View style={[styles.videoHeroCard, heroFrameStyle]}>
                      <View style={styles.videoHeroBleed}>
                        <VideoView
                          style={styles.videoHero}
                          player={heroVideoPlayer}
                          nativeControls={false}
                          allowsPictureInPicture={false}
                          fullscreenOptions={{ enable: false }}
                          contentFit="cover"
                          surfaceType="textureView"
                        />
                      </View>
                    </View>

                    <View style={[styles.partnerHeroCard, heroFrameStyle]}>
                      <View style={styles.partnerHeroGlowOne} />
                      <View style={styles.partnerHeroGlowTwo} />

                      <View style={styles.partnerHeroTopRow}>
                        <Text style={styles.partnerHeroEyebrow}>{t('home.businessEyebrow')}</Text>
                        <View style={styles.partnerHeroBadge}>
                          <Text style={styles.partnerHeroBadgeText}>{t('home.partnerBadge')}</Text>
                        </View>
                      </View>

                      <Text style={styles.partnerHeroTitle}>
                        {t('home.partnerTitle')}
                      </Text>
                      <Text style={styles.partnerHeroText}>
                        {t('home.partnerText')}
                      </Text>

                      <TouchableOpacity
                        style={styles.partnerHeroFooter}
                        activeOpacity={0.86}
                        onPress={handlePartnerContactPress}
                      >
                        <Text style={styles.dailyHeroButtonText}>{t('home.partnerButton')}</Text>
                        <View style={styles.dailyHeroArrow}>
                          <Ionicons name="arrow-forward" size={15} color={colors.white} />
                        </View>
                      </TouchableOpacity>
                    </View>

                    {dailyPlace ? (
                      <TouchableOpacity
                        style={[styles.dailyHeroCard, heroFrameStyle]}
                        activeOpacity={0.92}
                        onPress={() =>
                          navigation.navigate('PlaceDetails', {
                            placeId: dailyPlace.id,
                            place: dailyPlace,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`${t('home.dailyPlaceEyebrow')}: ${dailyPlace.name}`}
                      >
                        {dailyHeroPhoto && showWholeDailyPhoto ? (
                          <>
                            <FastImage
                              source={getImageSource(dailyHeroPhoto)}
                              style={styles.dailyHeroImage}
                              resizeMode="cover"
                              blurRadius={28}
                            />
                            <FastImage
                              source={getImageSource(dailyHeroPhoto)}
                              style={styles.dailyHeroImage}
                              resizeMode="contain"
                            />
                          </>
                        ) : dailyHeroPhoto ? (
                          <FastImage
                            source={getImageSource(dailyHeroPhoto)}
                            style={styles.dailyHeroImage}
                            resizeMode="cover"
                          />
                        ) : null}
                        <LinearGradient
                          colors={['rgba(0,0,0,0.38)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.82)']}
                          locations={[0, 0.36, 1]}
                          style={styles.dailyHeroShade}
                        />

                        <View style={styles.dailyHeroTopRow}>
                          <View style={styles.dailyHeroPill}>
                            <Ionicons name="sparkles" size={13} color="#FFD166" />
                            <Text style={styles.dailyHeroPillText}>
                              {t('home.dailyPlaceEyebrow')}
                            </Text>
                          </View>

                          {dailyPlace.rating > 0 ? (
                            <View style={styles.dailyHeroRating}>
                              <Ionicons name="star" size={12} color="#F59E0B" />
                              <Text style={styles.dailyHeroRatingText}>
                                {dailyPlace.rating.toFixed(1)}
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        <View style={styles.dailyHeroBottom}>
                          <View style={styles.dailyHeroTextBlock}>
                            {dailyPlaceMeta ? (
                              <View style={styles.dailyHeroMetaRow}>
                                <Ionicons
                                  name="location-sharp"
                                  size={12}
                                  color="rgba(255,255,255,0.85)"
                                />
                                <Text style={styles.dailyHeroMeta} numberOfLines={1}>
                                  {dailyPlaceMeta}
                                </Text>
                              </View>
                            ) : null}
                            <Text style={styles.dailyHeroName} numberOfLines={2}>
                              {dailyPlace.name}
                            </Text>
                          </View>

                          <View style={styles.dailyHeroButton}>
                            <Text style={styles.dailyHeroButtonText}>
                              {t('home.dailyPlaceButton')}
                            </Text>
                            <View style={styles.dailyHeroArrow}>
                              <Ionicons name="arrow-forward" size={15} color={colors.white} />
                            </View>
                          </View>
                        </View>
                      </TouchableOpacity>
                    ) : (
                      // Places are still loading: keep the slot so the dots match.
                      <View style={[styles.dailyHeroCard, styles.dailyHeroLoading, heroFrameStyle]} />
                    )}

                    {/* A copy of the first card after the last one: the
                        carousel slides on to it, then jumps unseen back to the
                        real first card, so it seems to go round in a loop. */}
                    {isHeroRow ? null : (
                      <View
                        accessibilityElementsHidden
                        importantForAccessibility="no-hide-descendants"
                        aria-hidden
                      >
                        {introHeroCard}
                      </View>
                    )}
                  </HeroContainer>
                </View>

                {isHeroRow ? null : (
                <View style={styles.pagination}>
                  {Array.from({ length: HERO_COUNT }).map((_, index) => (
                    <View
                      key={index}
                      style={[
                        styles.paginationDot,
                        activeHeroIndex === index &&
                        styles.paginationDotActive,
                      ]}
                    />
                  ))}
                </View>
                )}
              </View>

              <View style={styles.section}>
                <Text style={styles.sectionTitle}>{t('home.popularCategories')}</Text>

                <View style={[styles.categoryGrid, categoryColumns > 2 && styles.categoryGridWide]}>
                  {categoryCards.map((category) => (
                    <TouchableOpacity
                      key={category.id}
                      style={[styles.categoryCard, categoryCardStyle]}
                      activeOpacity={0.85}
                      onPress={() => handleCategoryPress(category)}
                    >
                      <FastImage
                        source={getImageSource(category.image)}
                        style={styles.categoryImage}
                        resizeMode="cover"
                      />

                      <View style={styles.categoryContent}>
                        <Text style={styles.categoryTitle}>
                          {category.label}
                        </Text>
                        <Text style={styles.categorySubtitle}>
                          {category.subtitle}
                        </Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            </>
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
    alignItems: 'flex-start',
    marginTop: 10,
    marginBottom: 20,
  },

  headerTextWrap: {
    flex: 1,
    marginRight: 12,
  },

  title: {
    fontSize: 28,
    fontWeight: '700',
    color: colors.black,
  },

  subtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 20,
  },

  headerLogo: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: colors.white,
  },

  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 8,
    boxShadow: '0 6px 12px rgba(0,0,0,0.08)',
    elevation: 4,
  },

  searchInput: {
    flex: 1,
    height: 46,
    paddingHorizontal: 14,
    fontSize: 15,
    color: '#222222',
  },

  searchButton: {
    ...raisedButton,
    backgroundColor: colors.primary,
    minHeight: 46,
    paddingHorizontal: 18,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },

  searchButtonText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '700',
  },

  clearSearchButton: {
    width: 46,
    height: 46,
    marginLeft: 8,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },

  suggestionsBox: {
    marginTop: 10,
    backgroundColor: colors.white,
    borderRadius: 18,
    overflow: 'hidden',
    boxShadow: '0 6px 12px rgba(0,0,0,0.08)',
    elevation: 4,
  },

  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },

  suggestionItemLast: {
    borderBottomWidth: 0,
  },

  suggestionTextWrap: {
    flex: 1,
    marginRight: 12,
  },

  userSuggestionAvatarWrap: {
    marginRight: 12,
  },

  userSuggestionAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#E5E7EB',
  },

  suggestionThumb: {
    width: 42,
    height: 42,
    borderRadius: 21,
    marginRight: 12,
    backgroundColor: '#E5E7EB',
  },

  suggestionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#222222',
  },

  suggestionSubtitle: {
    marginTop: 4,
    fontSize: 12,
    color: '#6B7280',
  },

  suggestionRatingBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },

  suggestionRatingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },

  heroSection: {
    marginTop: 22,
  },

  heroViewport: {
    overflow: 'hidden',
    borderRadius: 24,
  },

  heroCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 22,
    justifyContent: 'center',
    boxShadow: '0 8px 16px rgba(0,0,0,0.06)',
    elevation: 4,
  },

  videoHeroCard: {
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: colors.white,
    boxShadow: '0 8px 16px rgba(0,0,0,0.06)',
    elevation: 4,
  },

  // The player can round its frame a pixel short of the card, which showed a
  // dark hairline on the right and bottom; bleed it past every edge instead
  // (the card clips it) and keep its background transparent.
  videoHeroBleed: {
    position: 'absolute',
    top: -2,
    left: -2,
    right: -2,
    bottom: -2,
  },

  videoHero: {
    width: '100%',
    height: '100%',
    backgroundColor: 'transparent',
  },

  partnerHeroCard: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 14,
    overflow: 'hidden',
    backgroundColor: '#101418',
    justifyContent: 'space-between',
    boxShadow: '0 8px 16px rgba(0,0,0,0.08)',
    elevation: 4,
  },

  partnerHeroGlowOne: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    right: -54,
    top: -62,
    backgroundColor: 'rgba(214, 40, 40, 0.82)',
  },

  partnerHeroGlowTwo: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    left: -62,
    bottom: -64,
    backgroundColor: 'rgba(255, 184, 77, 0.34)',
  },

  partnerHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },

  partnerHeroEyebrow: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFD166',
  },

  partnerHeroBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },

  partnerHeroBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.white,
  },

  partnerHeroTitle: {
    maxWidth: '94%',
    fontSize: 22,
    fontWeight: '800',
    color: colors.white,
    lineHeight: 27,
    marginBottom: 6,
  },

  partnerHeroText: {
    maxWidth: '94%',
    fontSize: 12,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.82)',
  },

  // Same pill as the "Discover" button of the place of the day; its text
  // and arrow reuse the dailyHero* styles.
  partnerHeroFooter: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingLeft: 12,
    paddingRight: 5,
    paddingVertical: 5,
  },

  dailyHeroCard: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 16,
    justifyContent: 'space-between',
    backgroundColor: '#1F2937',
    boxShadow: '0 8px 16px rgba(0,0,0,0.08)',
    elevation: 4,
  },

  dailyHeroLoading: {
    backgroundColor: '#E5E7EB',
  },

  // Pinned to all four edges, no width/height '100%': on Android a
  // percentage size of an absolute child leaves out the card's padding, so
  // the photo ended 32pt short and left a dark strip on the right.
  dailyHeroImage: {
    ...StyleSheet.absoluteFillObject,
  },

  dailyHeroShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },

  dailyHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  dailyHeroPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 20, 24, 0.55)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },

  dailyHeroPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.white,
  },

  dailyHeroRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },

  dailyHeroRatingText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#101418',
  },

  dailyHeroBottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },

  dailyHeroTextBlock: {
    flex: 1,
  },

  dailyHeroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },

  dailyHeroMeta: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
  },

  dailyHeroName: {
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 29,
    color: colors.white,
  },

  dailyHeroButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingLeft: 12,
    paddingRight: 5,
    paddingVertical: 5,
  },

  dailyHeroButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#101418',
    marginRight: 8,
  },

  dailyHeroArrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  heroEyebrow: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.primary,
    marginBottom: 10,
  },

  heroTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 10,
    lineHeight: 34,
  },

  heroText: {
    fontSize: 15,
    lineHeight: 24,
    color: '#6B7280',
  },

  pagination: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
  },

  paginationDot: {
    width: 8,
    height: 8,
    borderRadius: 999,
    backgroundColor: '#D1D5DB',
    marginHorizontal: 4,
  },

  paginationDotActive: {
    width: 22,
    backgroundColor: colors.primary,
  },

  section: {
    marginTop: 28,
  },

  resultsHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },

  sectionTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 14,
  },

  sectionTitleNoMargin: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
  },

  clearResultsText: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.primary,
  },

  resultCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    marginBottom: 14,
    overflow: 'hidden',
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  userResultsSection: {
    marginBottom: 16,
  },

  searchGroup: {
    marginBottom: 16,
  },

  searchGroupTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 10,
  },

  userResultCard: {
    backgroundColor: colors.white,
    borderRadius: 20,
    marginBottom: 12,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  userResultAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#E5E7EB',
    marginRight: 14,
  },

  userResultContent: {
    flex: 1,
  },

  resultImage: {
    width: '100%',
    height: 150,
    backgroundColor: '#E5E7EB',
  },

  resultContent: {
    padding: 16,
  },

  resultTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },

  resultTextWrap: {
    flex: 1,
    marginRight: 12,
  },

  resultTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222222',
  },

  resultSubtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#6B7280',
  },

  resultDescription: {
    marginTop: 10,
    fontSize: 13,
    lineHeight: 20,
    color: '#6B7280',
  },

  ratingBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },

  ratingText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },

  noResultsCard: {
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 18,
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  noResultsText: {
    fontSize: 14,
    color: '#6B7280',
  },

  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },

  categoryGridWide: {
    justifyContent: 'flex-start',
    columnGap: CATEGORY_GAP,
  },

  heroRow: {
    flexDirection: 'row',
    gap: HERO_GAP,
  },

  categoryCard: {
    width: '48%',
    backgroundColor: colors.white,
    borderRadius: 20,
    marginBottom: 14,
    overflow: 'hidden',
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  categoryImage: {
    width: '100%',
    height: 120,
    backgroundColor: '#E5E7EB',
  },

  categoryContent: {
    padding: 16,
  },

  categoryTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 4,
  },

  categorySubtitle: {
    fontSize: 13,
    color: '#6B7280',
  },
});
