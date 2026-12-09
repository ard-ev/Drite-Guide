import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert,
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
import { useNavigation, useRoute } from '@react-navigation/native';

import colors from '../theme/colors';
import { raisedButton, raisedLightButton } from '../theme/buttons';
import ProfileAvatar from '../components/ProfileAvatar';
import { DEFAULT_PROFILE_PICTURE_URL } from '../config/assets';
import { useAuth } from '../context/AuthContext';
import {
  acceptFollowRequest,
  declineFollowRequest,
  followProfile,
  getProfileByUsername,
  unfollowProfile,
} from '../services/profileService';
import { getSupabaseErrorMessage } from '../services/supabaseService';
import { useTranslation } from '../context/TranslationContext';
import useAppRefresh from '../hooks/useAppRefresh';
import { getSavedPlaces } from '../services/savedService';
import { getCategoryLabel, getImageSource } from '../utils/placeMeta';
import { useAppData } from '../context/AppDataContext';
import { normalizePlace } from '../services/transformers';
import FastImage from '../components/FastImage';
import BackButton from '../components/BackButton';

const DEFAULT_PROFILE_PICTURE = DEFAULT_PROFILE_PICTURE_URL;
const CONNECTION_LONG_PRESS_DELAY = 450;

const normalizeUsername = (value) =>
  String(value || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();

export default function ProfileScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { currentUser, isLoggedIn } = useAuth();
  const { t, language } = useTranslation();
  const { getCityById, getPlaceById } = useAppData();
  const initialProfile = route.params?.profile || null;
  const initialOpenConnections = route.params?.openConnections || '';
  const hasOpenedInitialConnections = useRef(false);
  const connectionLongPressRef = useRef(false);
  const connectionPressTimerRef = useRef(null);
  const username = normalizeUsername(
    route.params?.username || initialProfile?.username || ''
  );

  const [profile, setProfile] = useState(initialProfile);
  const [errorMessage, setErrorMessage] = useState('');
  const [followMessage, setFollowMessage] = useState('');
  const [isFollowLoading, setIsFollowLoading] = useState(false);
  const [isLoading, setIsLoading] = useState(!initialProfile);
  const [connectionMetric, setConnectionMetric] = useState('followers');
  const [followedSavedPlaces, setFollowedSavedPlaces] = useState([]);
  const [isSavedLoading, setIsSavedLoading] = useState(false);
  const isOwnProfile =
    !!currentUser?.username &&
    !!(profile?.username || username) &&
    normalizeUsername(currentUser.username) ===
      normalizeUsername(profile?.username || username);
  const canShowFollowButton = !!profile && !isOwnProfile;
  const isFollowing = !!profile?.is_following;
  const isFollowRequested = !isFollowing && !!profile?.is_follow_requested;
  const hasRequestedToFollowYou = !isOwnProfile && !!profile?.has_requested_to_follow_you;
  const [isAnsweringRequest, setIsAnsweringRequest] = useState(false);
  const displayUsername = normalizeUsername(profile?.username || username);
  const connectionCount =
    connectionMetric === 'followers'
      ? profile?.followers_count ?? 0
      : profile?.following_count ?? 0;
  const connectionLabel =
    connectionMetric === 'followers'
      ? t('common.followers')
      : t('common.following');

  const loadProfile = useCallback(async () => {
    if (!username) {
      setErrorMessage(t('profile.loadError'));
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      const nextProfile = await getProfileByUsername(username, currentUser?.id);
      setProfile(nextProfile);
      setErrorMessage(nextProfile ? '' : t('profile.loadError'));
    } catch (error) {
      setErrorMessage(
        getSupabaseErrorMessage(error, t('profile.loadError'))
      );
    } finally {
      setIsLoading(false);
    }
  }, [currentUser?.id, t, username]);
  const { isRefreshing, refreshApp } = useAppRefresh(loadProfile);

  // People you follow share their saved places with you. Their trips stay
  // private: only the number is shown.
  const canSeeSavedPlaces = !isOwnProfile && isFollowing && Boolean(profile?.id);

  useEffect(() => {
    if (!canSeeSavedPlaces) {
      setFollowedSavedPlaces([]);
      return undefined;
    }

    let isActive = true;
    setIsSavedLoading(true);

    getSavedPlaces(profile.id)
      .then((places) => {
        if (isActive) setFollowedSavedPlaces((places || []).filter(Boolean));
      })
      .catch(() => {
        if (isActive) setFollowedSavedPlaces([]);
      })
      .finally(() => {
        if (isActive) setIsSavedLoading(false);
      });

    return () => {
      isActive = false;
    };
  }, [canSeeSavedPlaces, profile?.id, profile?.saved_places_count]);

  const openPlace = (place) => {
    if (!place?.id) return;
    navigation.navigate('PlaceDetails', { placeId: place.id, place });
  };

  useEffect(() => {
    loadProfile();
  }, [isLoggedIn, loadProfile]);

  const runFollowChange = async (action, optimisticProfile) => {
    const targetUsername = normalizeUsername(profile?.username || username);
    const previousProfile = profile;

    setFollowMessage('');
    setIsFollowLoading(true);
    setProfile(optimisticProfile);

    try {
      const refreshedProfile = await action(targetUsername, currentUser.id);
      setProfile(refreshedProfile);
    } catch (error) {
      setProfile(previousProfile);
      setFollowMessage(
        getSupabaseErrorMessage(error, t('profile.followError'))
      );
    } finally {
      setIsFollowLoading(false);
    }
  };

  // Follow sends a request. Tapping "Requested" withdraws it, tapping
  // "Following" unfollows; both ask first so a stray tap changes nothing.
  const handleFollowPress = () => {
    const targetUsername = normalizeUsername(profile?.username || username);

    if (!targetUsername || isFollowLoading) {
      return;
    }

    if (!isLoggedIn) {
      setFollowMessage(t('profile.loginToFollow'));
      return;
    }

    const name = `@${targetUsername}`;

    if (isFollowing) {
      Alert.alert(t('profile.unfollowTitle', { name }), t('profile.unfollowText'), [
        { text: t('profile.keep'), style: 'cancel' },
        {
          text: t('profile.unfollow'),
          style: 'destructive',
          onPress: () =>
            runFollowChange(unfollowProfile, {
              ...profile,
              is_following: false,
              is_follow_requested: false,
              follow_status: null,
              followers_count: Math.max(0, (profile.followers_count || 0) - 1),
            }),
        },
      ]);
      return;
    }

    if (isFollowRequested) {
      Alert.alert(t('profile.cancelRequestTitle'), '', [
        { text: t('profile.keep'), style: 'cancel' },
        {
          text: t('profile.cancelRequest'),
          style: 'destructive',
          onPress: () =>
            runFollowChange(unfollowProfile, {
              ...profile,
              is_follow_requested: false,
              follow_status: null,
            }),
        },
      ]);
      return;
    }

    runFollowChange(followProfile, {
      ...profile,
      is_follow_requested: true,
      follow_status: 'pending',
    });
  };

  const handleAnswerRequest = async (accept) => {
    if (!profile?.id || !currentUser?.id || isAnsweringRequest) {
      return;
    }

    setIsAnsweringRequest(true);
    setFollowMessage('');

    try {
      if (accept) {
        await acceptFollowRequest(profile.id, currentUser.id);
      } else {
        await declineFollowRequest(profile.id, currentUser.id);
      }
      await loadProfile();
    } catch (error) {
      setFollowMessage(
        getSupabaseErrorMessage(error, t('notificationInbox.followRequestFailed'))
      );
    } finally {
      setIsAnsweringRequest(false);
    }
  };

  const openFollowersList = useCallback(() => {
    const profileUsername = normalizeUsername(profile?.username || username);

    if (!profileUsername) {
      return;
    }

    const isFollowingList = connectionMetric === 'following';

    navigation.navigate(isFollowingList ? 'FollowingList' : 'FollowersList', {
      username: profileUsername,
      titleUsername: profileUsername,
      listType: isFollowingList ? 'following' : 'followers',
    });
  }, [connectionMetric, navigation, profile?.username, username]);

  const toggleConnectionMetric = () => {
    setConnectionMetric((currentMetric) =>
      currentMetric === 'followers' ? 'following' : 'followers'
    );
  };

  const clearConnectionPressTimer = useCallback(() => {
    if (!connectionPressTimerRef.current) {
      return;
    }

    clearTimeout(connectionPressTimerRef.current);
    connectionPressTimerRef.current = null;
  }, []);

  useEffect(() => {
    return clearConnectionPressTimer;
  }, [clearConnectionPressTimer]);

  const handleConnectionPressIn = () => {
    clearConnectionPressTimer();
    connectionLongPressRef.current = false;

    connectionPressTimerRef.current = setTimeout(() => {
      connectionPressTimerRef.current = null;
      connectionLongPressRef.current = true;
      toggleConnectionMetric();
    }, CONNECTION_LONG_PRESS_DELAY);
  };

  const handleConnectionPress = () => {
    if (connectionLongPressRef.current) {
      connectionLongPressRef.current = false;
      return;
    }

    openFollowersList();
  };

  const handleConnectionPressOut = () => {
    clearConnectionPressTimer();
  };

  const navigateToSavedTab = (initialTab) => {
    if (!isOwnProfile) {
      return;
    }

    const parentNavigation = navigation.getParent?.();
    const targetNavigation = parentNavigation || navigation;

    targetNavigation.navigate('Saved', {
      screen: 'SavedMain',
      params: { initialTab },
    });
  };

  useEffect(() => {
    if (
      hasOpenedInitialConnections.current ||
      initialOpenConnections !== 'followers' ||
      !profile?.username
    ) {
      return;
    }

    hasOpenedInitialConnections.current = true;
    openFollowersList();
  }, [initialOpenConnections, openFollowersList, profile?.username]);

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
              onRefresh={refreshApp}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          <BackButton style={styles.backButton} keepSpace={false} />

          <View style={styles.profileCard}>
            <ProfileAvatar
              profilePicturePath={profile?.profile_picture_path}
              fallbackUri={DEFAULT_PROFILE_PICTURE}
              style={styles.avatar}
            />

            <Text style={styles.profileName}>
              {profile
                ? `${profile.first_name} ${profile.last_name}`
                : t('profile.profile')}
            </Text>

            <Text
              style={[
                styles.profileUsername,
                !isOwnProfile && styles.profileUsernamePublic,
              ]}
            >
              @{displayUsername}
            </Text>
            {isOwnProfile ? (
              <Text style={styles.profileEmail}>
                {profile?.email || currentUser?.email || t('common.noEmail')}
              </Text>
            ) : null}

            {canShowFollowButton ? (
              <TouchableOpacity
                style={[
                  styles.followButton,
                  (isFollowing || isFollowRequested) && styles.followButtonActive,
                  isFollowLoading && styles.followButtonDisabled,
                ]}
                activeOpacity={0.85}
                onPress={handleFollowPress}
                disabled={isFollowLoading}
              >
                <Ionicons
                  name={
                    isFollowing
                      ? 'checkmark'
                      : isFollowRequested
                        ? 'time-outline'
                        : 'person-add-outline'
                  }
                  size={18}
                  color={isFollowing || isFollowRequested ? colors.primary : colors.white}
                />
                <Text
                  style={[
                    styles.followButtonText,
                    (isFollowing || isFollowRequested) && styles.followButtonTextActive,
                  ]}
                >
                  {isFollowLoading
                    ? t('common.updating')
                    : isFollowing
                      ? t('common.following')
                      : isFollowRequested
                        ? t('profile.requested')
                      : isLoggedIn
                        ? t('common.follow')
                        : t('profile.followButtonLogin')}
                </Text>
              </TouchableOpacity>
            ) : null}

            {hasRequestedToFollowYou ? (
              <View style={styles.requestCard}>
                <Text style={styles.requestText}>
                  {t('profile.wantsToFollowYou', { name: `@${displayUsername}` })}
                </Text>
                <View style={styles.requestButtons}>
                  <TouchableOpacity
                    style={[styles.requestButton, styles.requestAccept]}
                    activeOpacity={0.88}
                    disabled={isAnsweringRequest}
                    onPress={() => handleAnswerRequest(true)}
                  >
                    <Text style={styles.requestAcceptText}>{t('tripInvites.accept')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.requestButton, styles.requestDecline]}
                    activeOpacity={0.88}
                    disabled={isAnsweringRequest}
                    onPress={() => handleAnswerRequest(false)}
                  >
                    <Text style={styles.requestDeclineText}>{t('tripInvites.decline')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            <View style={styles.statsRow}>
              <TouchableOpacity
                style={styles.statBox}
                activeOpacity={isOwnProfile ? 0.8 : 1}
                onPress={() => navigateToSavedTab('places')}
                disabled={!isOwnProfile}
              >
                <Text style={styles.statValue}>
                  {profile?.saved_places_count ?? 0}
                </Text>
                <Text style={styles.statLabel}>{t('common.saved')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.statBox}
                activeOpacity={isOwnProfile ? 0.8 : 1}
                onPress={() => navigateToSavedTab('trips')}
                disabled={!isOwnProfile}
              >
                <Text style={styles.statValue}>{profile?.trips_count ?? 0}</Text>
                <Text style={styles.statLabel}>{t('common.trips')}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.statBox,
                  styles.connectionStatBox,
                  connectionMetric === 'following' &&
                    styles.connectionStatBoxActive,
                ]}
                activeOpacity={0.8}
                onPress={handleConnectionPress}
                onPressIn={handleConnectionPressIn}
                onPressOut={handleConnectionPressOut}
                accessibilityRole="button"
                accessibilityLabel={`${connectionLabel}: ${connectionCount}`}
              >
                <Text
                  style={[
                    styles.statValue,
                    connectionMetric === 'following' &&
                      styles.connectionStatValueActive,
                  ]}
                >
                  {connectionCount}
                </Text>
                <Text
                  style={[
                    styles.statLabel,
                    connectionMetric === 'following' &&
                      styles.connectionStatLabelActive,
                  ]}
                >
                  {connectionLabel}
                </Text>
              </TouchableOpacity>
            </View>

            {isLoading ? (
              <Text style={styles.helperText}>{t('profile.loadingProfile')}</Text>
            ) : errorMessage ? (
              <Text style={styles.helperText}>{errorMessage}</Text>
            ) : followMessage ? (
              <Text style={styles.helperText}>{followMessage}</Text>
            ) : null}
          </View>

          {!isOwnProfile && profile ? (
            <View style={styles.savedSection}>
              <Text style={styles.savedSectionTitle}>{t('profile.savedPlacesTitle')}</Text>

              {!isFollowing ? (
                <View style={styles.savedHintCard}>
                  <Ionicons name="lock-closed-outline" size={18} color="#6B7280" />
                  <Text style={styles.savedHintText}>
                    {t(
                      isFollowRequested
                        ? 'profile.followRequestSentHint'
                        : 'profile.savedPlacesFollowHint',
                      { name: `@${displayUsername}` }
                    )}
                  </Text>
                </View>
              ) : isSavedLoading && followedSavedPlaces.length === 0 ? (
                <Text style={styles.helperText}>{t('profile.loadingProfile')}</Text>
              ) : followedSavedPlaces.length === 0 ? (
                <View style={styles.savedHintCard}>
                  <Ionicons name="bookmark-outline" size={18} color="#6B7280" />
                  <Text style={styles.savedHintText}>{t('profile.noSavedPlaces')}</Text>
                </View>
              ) : (
                followedSavedPlaces.map((savedPlace) => {
                  // The saved-places query returns plain database rows; the
                  // app's place list has the image, category and city.
                  const place =
                    getPlaceById(savedPlace.id) || normalizePlace(savedPlace, { language });

                  return (
                  <TouchableOpacity
                    key={place.id}
                    style={styles.savedPlaceRow}
                    activeOpacity={0.88}
                    onPress={() => openPlace(place)}
                  >
                    <FastImage
                      source={getImageSource(place.image)}
                      style={styles.savedPlaceImage}
                      resizeMode="cover"
                    />
                    <View style={styles.savedPlaceText}>
                      <Text style={styles.savedPlaceName} numberOfLines={1}>{place.name}</Text>
                      <Text style={styles.savedPlaceMeta} numberOfLines={1}>
                        {[
                          getCategoryLabel(place.categoryId, place.categoryName, language),
                          getCityById(place.cityId)?.name,
                        ].filter(Boolean).join(' · ')}
                      </Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color="#C7C7CC" />
                  </TouchableOpacity>
                  );
                })
              )}
            </View>
          ) : null}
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

  savedSection: {
    marginTop: 22,
  },

  savedSectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 12,
  },

  requestCard: {
    alignSelf: 'stretch',
    marginTop: 14,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#FFF1F1',
    borderWidth: 1,
    borderColor: 'rgba(214, 40, 40, 0.18)',
  },
  requestText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#222222',
    textAlign: 'center',
  },
  requestButtons: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  requestButton: {
    flex: 1,
    minHeight: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestAccept: {
    ...raisedButton,
    backgroundColor: colors.primary,
  },
  requestAcceptText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  requestDecline: {
    ...raisedLightButton,
    backgroundColor: '#FFFFFF',
  },
  requestDeclineText: {
    color: '#222222',
    fontSize: 14,
    fontWeight: '800',
  },
  savedHintCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 16,
  },

  savedHintText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
  },

  savedPlaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 10,
    marginBottom: 10,
  },

  savedPlaceImage: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#E5E7EB',
  },

  savedPlaceText: {
    flex: 1,
    marginHorizontal: 12,
  },

  savedPlaceName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#222222',
  },

  savedPlaceMeta: {
    marginTop: 3,
    fontSize: 13,
    color: '#6B7280',
  },

  backButton: {

      marginTop: 10,
    marginBottom: 20,
    alignSelf: 'flex-start',

  },

  backButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#222222',
    marginLeft: 4,
  },

  profileCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 24,
    boxShadow: '0 8px 16px rgba(0,0,0,0.05)',
    elevation: 4,
    alignItems: 'center',
  },

  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    marginBottom: 14,
    backgroundColor: '#E5E7EB',
  },

  profileName: {
    fontSize: 24,
    fontWeight: '700',
    color: '#222222',
    textAlign: 'center',
  },

  profileUsername: {
    marginTop: 4,
    fontSize: 14,
    color: '#6B7280',
  },

  profileUsernamePublic: {
    marginBottom: 14,
  },

  profileEmail: {
    marginTop: 4,
    fontSize: 14,
    color: '#6B7280',
    marginBottom: 14,
  },

  followButton: {
    ...raisedButton,
    minWidth: 150,
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    marginBottom: 18,
    gap: 8,
  },

  followButtonActive: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
    // Keeps the raised bottom edge, in the outline's red.
    borderBottomWidth: 3,
    borderBottomColor: colors.primary,
  },

  followButtonDisabled: {
    opacity: 0.7,
  },

  followButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.white,
  },

  followButtonTextActive: {
    color: colors.primary,
  },

  statsRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
  },

  statBox: {
    flex: 1,
    backgroundColor: '#F9FAFB',
    borderRadius: 18,
    paddingVertical: 14,
    alignItems: 'center',
  },

  connectionStatBox: {
    borderWidth: 1,
    borderColor: 'transparent',
  },

  connectionStatBoxActive: {
    backgroundColor: '#FFF5F5',
    borderColor: colors.primary,
  },

  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222222',
  },

  connectionStatValueActive: {
    color: colors.primary,
  },

  statLabel: {
    marginTop: 4,
    fontSize: 12,
    color: '#6B7280',
  },

  connectionStatLabelActive: {
    color: colors.primary,
    fontWeight: '700',
  },

  helperText: {
    marginTop: 18,
    fontSize: 13,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
  },
});
