import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute } from '@react-navigation/native';

import colors from '../theme/colors';
import ProfileAvatar from '../components/ProfileAvatar';
import { DEFAULT_PROFILE_PICTURE_URL } from '../config/assets';
import { useAuth } from '../context/AuthContext';
import {
  followProfile,
  getProfileConnections,
  unfollowProfile,
} from '../services/profileService';
import { getSupabaseErrorMessage } from '../services/supabaseService';
import { useTranslation } from '../context/TranslationContext';
import useAppRefresh from '../hooks/useAppRefresh';

const DEFAULT_PROFILE_PICTURE = DEFAULT_PROFILE_PICTURE_URL;

const normalizeUsername = (value) =>
  String(value || '')
    .trim()
    .replace(/^@+/, '')
    .toLowerCase();

export default function FollowersScreen() {
  const navigation = useNavigation();
  const route = useRoute();
  const { currentUser, isLoggedIn } = useAuth();
  const { t } = useTranslation();
  const listType =
    route.params?.listType || (route.name === 'FollowingList' ? 'following' : 'followers');
  const username = normalizeUsername(route.params?.username || '');
  const titleUsername = normalizeUsername(route.params?.titleUsername || username);
  const pageTitle =
    listType === 'following' ? t('common.following') : t('common.followers');

  const [followers, setFollowers] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const [updatingUsername, setUpdatingUsername] = useState('');

  const loadFollowers = useCallback(async () => {
    if (!username) {
      setErrorMessage(t('profile.followersLoadError', { type: pageTitle }));
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setFollowers(
        await getProfileConnections(username, listType, currentUser?.id)
      );
      setErrorMessage('');
    } catch (error) {
      setErrorMessage(
        getSupabaseErrorMessage(
          error,
          t('profile.followersLoadError', { type: pageTitle })
        )
      );
    } finally {
      setIsLoading(false);
    }
  }, [currentUser?.id, listType, pageTitle, t, username]);

  useEffect(() => {
    loadFollowers();
  }, [loadFollowers]);
  const { isRefreshing, refreshApp } = useAppRefresh(loadFollowers);

  const handleProfilePress = (user) => {
    navigation.navigate('Profile', {
      username: user.username,
      profile: user,
    });
  };

  // Unfollowing asks first; withdrawing a request or sending one does not.
  const handleToggleFollow = (user) => {
    if (user?.is_following) {
      const name = `@${normalizeUsername(user.username)}`;
      Alert.alert(t('profile.unfollowTitle', { name }), t('profile.unfollowText'), [
        { text: t('profile.keep'), style: 'cancel' },
        { text: t('profile.unfollow'), style: 'destructive', onPress: () => changeFollow(user) },
      ]);
      return;
    }

    changeFollow(user);
  };

  const changeFollow = async (user) => {
    const targetUsername = normalizeUsername(user?.username);

    if (!isLoggedIn || !targetUsername || updatingUsername) {
      return;
    }

    const isOwnUser =
      normalizeUsername(currentUser?.username) === targetUsername;

    if (isOwnUser) {
      return;
    }

    setUpdatingUsername(targetUsername);

    const previousFollowers = followers;
    // Following sends a request; tapping again withdraws it or unfollows.
    const shouldFollow = !user.is_following && !user.is_follow_requested;

    setFollowers((currentFollowers) =>
      currentFollowers.map((follower) =>
        normalizeUsername(follower.username) === targetUsername
          ? {
              ...follower,
              is_following: false,
              is_follow_requested: shouldFollow,
              followers_count: user.is_following
                ? Math.max(0, (follower.followers_count || 0) - 1)
                : follower.followers_count,
            }
          : follower
      )
    );

    try {
      const updatedProfile = shouldFollow
        ? await followProfile(targetUsername, currentUser.id)
        : await unfollowProfile(targetUsername, currentUser.id);

      setFollowers((currentFollowers) =>
        currentFollowers.map((follower) =>
          normalizeUsername(follower.username) === targetUsername
            ? updatedProfile
            : follower
        )
      );
    } catch (error) {
      setFollowers(previousFollowers);
      setErrorMessage(
        getSupabaseErrorMessage(error, t('profile.followError'))
      );
    } finally {
      setUpdatingUsername('');
    }
  };

  const renderFollower = (user) => {
    const targetUsername = normalizeUsername(user.username);
    const isOwnUser = normalizeUsername(currentUser?.username) === targetUsername;
    const showFollowButton = isLoggedIn && !isOwnUser;

    return (
      <TouchableOpacity
        key={user.id}
        style={styles.userRow}
        activeOpacity={0.85}
        onPress={() => handleProfilePress(user)}
      >
        <ProfileAvatar
          profilePicturePath={user.profile_picture_path}
          fallbackUri={DEFAULT_PROFILE_PICTURE}
          style={styles.avatar}
        />

        <View style={styles.userText}>
          <Text style={styles.userName}>
            {user.first_name} {user.last_name}
          </Text>
          <Text style={styles.username}>@{user.username}</Text>
        </View>

        {showFollowButton ? (
          <TouchableOpacity
            style={[
              styles.followButton,
              (user.is_following || user.is_follow_requested) && styles.followButtonActive,
              updatingUsername === targetUsername && styles.followButtonDisabled,
            ]}
            activeOpacity={0.85}
            disabled={updatingUsername === targetUsername}
            onPress={(event) => {
              event.stopPropagation?.();
              handleToggleFollow(user);
            }}
          >
            <Text
              style={[
                styles.followButtonText,
                (user.is_following || user.is_follow_requested) && styles.followButtonTextActive,
              ]}
            >
              {updatingUsername === targetUsername
                ? '...'
                : user.is_following
                  ? t('common.following')
                  : user.is_follow_requested
                    ? t('profile.requested')
                    : t('common.follow')}
            </Text>
          </TouchableOpacity>
        ) : null}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <StatusBar style="dark" />

        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            activeOpacity={0.85}
            onPress={() => navigation.goBack()}
          >
            <Ionicons name="chevron-back" size={22} color="#222222" />
          </TouchableOpacity>

          <View style={styles.headerText}>
            <Text style={styles.title}>{pageTitle}</Text>
            <Text style={styles.subtitle}>@{titleUsername}</Text>
          </View>

          <View style={styles.headerSpacer} />
        </View>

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
          {isLoading ? (
            <View style={styles.emptyState}>
              <ActivityIndicator color={colors.primary} />
              <Text style={styles.helperText}>
                {t('profile.loadingList', { type: pageTitle.toLowerCase() })}
              </Text>
            </View>
          ) : errorMessage ? (
            <View style={styles.emptyState}>
              <Text style={styles.helperText}>{errorMessage}</Text>
            </View>
          ) : followers.length > 0 ? (
            followers.map(renderFollower)
          ) : (
            <View style={styles.emptyState}>
              <Text style={styles.emptyTitle}>
                {t('profile.noFollowersTitle', { type: pageTitle.toLowerCase() })}
              </Text>
              <Text style={styles.helperText}>
                {t('profile.noFollowersText', { type: pageTitle })}
              </Text>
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

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 16,
  },

  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },

  headerText: {
    flex: 1,
    alignItems: 'center',
  },

  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#222222',
  },

  subtitle: {
    marginTop: 3,
    fontSize: 13,
    color: '#6B7280',
  },

  headerSpacer: {
    width: 40,
  },

  content: {
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'android' ? 32 : 120,
  },

  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 18,
    padding: 14,
    marginBottom: 12,
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E5E7EB',
    marginRight: 12,
  },

  userText: {
    flex: 1,
  },

  userName: {
    fontSize: 15,
    fontWeight: '700',
    color: '#222222',
  },

  username: {
    marginTop: 3,
    fontSize: 13,
    color: '#6B7280',
  },

  followButton: {
    minWidth: 88,
    minHeight: 38,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },

  followButtonActive: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.primary,
  },

  followButtonDisabled: {
    opacity: 0.7,
  },

  followButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.white,
  },

  followButtonTextActive: {
    color: colors.primary,
  },

  emptyState: {
    minHeight: 260,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderRadius: 22,
    paddingHorizontal: 24,
  },

  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#222222',
    marginBottom: 8,
    textAlign: 'center',
  },

  helperText: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
    textAlign: 'center',
  },
});
