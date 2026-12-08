import { decode } from 'base64-arraybuffer';
import * as FileSystem from 'expo-file-system/legacy';

import { STORAGE_BUCKETS, assertSupabaseConfigured, supabase } from '../lib/supabase';
import {
  isValidEmailAddress,
  normalizeEmail,
  normalizeUsername,
  sanitizeSearchTerm,
  throwIfSupabaseError,
} from './supabaseService';

const DEFAULT_PROFILE_PICTURE_PATH = null;
const PUBLIC_PROFILE_SELECT = [
  'id',
  'first_name',
  'last_name',
  'username',
  'normalized_username',
  'profile_picture_path',
  'bio',
  'preferred_language',
  'created_at',
  'updated_at',
].join(',');
const MAX_PROFILE_PICTURE_BYTES = 5 * 1024 * 1024;
const ALLOWED_PROFILE_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);
const MIME_TYPES_BY_EXTENSION = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

function getProfileId(profile) {
  return profile?.id || null;
}

function pickProfileMetadata(authUser, fallback = {}) {
  const metadata = authUser?.user_metadata || {};
  const email = authUser?.email || fallback.email || '';
  const username =
    normalizeUsername(metadata.username || fallback.username) ||
    normalizeUsername(email.split('@')[0]);

  return {
    id: authUser?.id || fallback.id || fallback.authUserId,
    first_name: metadata.first_name || fallback.first_name || fallback.firstName || '',
    last_name: metadata.last_name || fallback.last_name || fallback.lastName || '',
    email: email.toLowerCase(),
    username,
    preferred_language:
      metadata.preferred_language ||
      fallback.preferred_language ||
      fallback.preferredLanguage ||
      'en',
    profile_picture_path:
      metadata.profile_picture_path ||
      fallback.profile_picture_path ||
      DEFAULT_PROFILE_PICTURE_PATH,
    email_verified: Boolean(authUser?.email_confirmed_at || fallback.email_verified),
  };
}

async function countRows(tableName, columnName, value, extraFilters = {}) {
  if (!value) {
    return 0;
  }

  let query = supabase
    .from(tableName)
    .select('*', { count: 'exact', head: true })
    .eq(columnName, value);

  Object.entries(extraFilters).forEach(([key, filterValue]) => {
    query = query.eq(key, filterValue);
  });

  const { count, error } = await query;

  if (error) {
    return 0;
  }

  return count || 0;
}

// Saved and trip numbers come from a database function, because the rows
// themselves are private (trips) or only visible to followers (saved places).
// Falls back to counting the visible rows if the function is not there yet.
async function getProfileStats(profileId) {
  if (!profileId) {
    return { savedPlacesCount: 0, tripsCount: 0 };
  }

  const { data, error } = await supabase.rpc('get_profile_stats', { target_user: profileId });
  const row = Array.isArray(data) ? data[0] : data;

  if (!error && row) {
    return {
      savedPlacesCount: Number(row.saved_places_count) || 0,
      tripsCount: Number(row.trips_count) || 0,
    };
  }

  const [savedPlacesCount, tripsCount] = await Promise.all([
    countRows('saved_places', 'user_id', profileId),
    countRows('trips', 'owner_id', profileId),
  ]);

  return { savedPlacesCount, tripsCount };
}

const ACCEPTED = { status: 'accepted' };

// Following is a request: 'pending' until the other person accepts it,
// then 'accepted'. Returns null when there is no follow either way.
async function getFollowStatus(followerId, followingId) {
  if (!followerId || !followingId || followerId === followingId) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_followers')
    .select('status')
    .eq('follower_id', followerId)
    .eq('following_id', followingId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data.status || 'accepted';
}

export async function hydrateProfile(profile, currentUserId = null, authUser = null) {
  if (!profile) {
    return null;
  }

  const profileId = getProfileId(profile);
  const [
    followersCount,
    followingCount,
    { savedPlacesCount, tripsCount },
    followStatus,
    followsYouStatus,
  ] = await Promise.all([
    countRows('user_followers', 'following_id', profileId, ACCEPTED),
    countRows('user_followers', 'follower_id', profileId, ACCEPTED),
    getProfileStats(profileId),
    getFollowStatus(currentUserId, profileId),
    getFollowStatus(profileId, currentUserId),
  ]);

  return {
    ...profile,
    id: profileId,
    email: authUser?.email || profile.email,
    email_verified: Boolean(profile.email_verified || authUser?.email_confirmed_at),
    followers_count: followersCount,
    following_count: followingCount,
    saved_places_count: savedPlacesCount,
    trips_count: tripsCount,
    follow_status: followStatus,
    is_following: followStatus === 'accepted',
    is_follow_requested: followStatus === 'pending',
    // This person asked to follow the current user and is waiting.
    has_requested_to_follow_you: followsYouStatus === 'pending',
    follows_you: followsYouStatus === 'accepted',
  };
}

// List variant: two queries for the whole list instead of five per profile.
// Lists only need the follower count and the current user's follow state.
async function hydrateProfileList(profiles, currentUserId = null) {
  const items = (profiles || []).filter((profile) => getProfileId(profile));
  const ids = items.map(getProfileId);

  if (ids.length === 0) {
    return [];
  }

  const [followerRows, followingRows] = await Promise.all([
    supabase
      .from('user_followers')
      .select('following_id')
      .eq('status', 'accepted')
      .in('following_id', ids),
    currentUserId
      ? supabase
          .from('user_followers')
          .select('following_id,status')
          .eq('follower_id', currentUserId)
          .in('following_id', ids)
      : Promise.resolve({ data: [] }),
  ]);

  const followerCountById = new Map();
  (followerRows.data || []).forEach(({ following_id: id }) => {
    followerCountById.set(id, (followerCountById.get(id) || 0) + 1);
  });
  const followStatusById = new Map(
    (followingRows.data || []).map((row) => [row.following_id, row.status || 'accepted'])
  );

  return items.map((profile) => {
    const id = getProfileId(profile);

    return {
      ...profile,
      id,
      followers_count: followerCountById.get(id) || 0,
      follow_status: id !== currentUserId ? followStatusById.get(id) || null : null,
      is_following: id !== currentUserId && followStatusById.get(id) === 'accepted',
      is_follow_requested: id !== currentUserId && followStatusById.get(id) === 'pending',
    };
  });
}

export async function getProfileById(userId, currentUserId = null, authUser = null) {
  assertSupabaseConfigured();

  if (!userId) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .eq('id', userId)
    .maybeSingle();

  throwIfSupabaseError(error, 'Could not load profile.');
  return hydrateProfile(data, currentUserId, authUser);
}

export async function getProfileByAuthUserId(
  authUserId,
  currentUserId = null,
  authUser = null
) {
  assertSupabaseConfigured();

  if (!authUserId) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .eq('id', authUserId)
    .maybeSingle();

  throwIfSupabaseError(error, 'Could not load profile.');
  return hydrateProfile(data, currentUserId, authUser);
}

export async function ensureUserProfile(authUser, fallback = {}) {
  assertSupabaseConfigured();

  if (!authUser?.id) {
    return null;
  }

  const { data: existingProfile, error } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .eq('id', authUser.id)
    .maybeSingle();

  throwIfSupabaseError(error, 'Could not load profile.');

  if (existingProfile) {
    return {
      ...existingProfile,
      id: getProfileId(existingProfile),
      email: authUser?.email || existingProfile.email,
      email_verified: Boolean(existingProfile.email_verified || authUser?.email_confirmed_at),
    };
  }

  return pickProfileMetadata(authUser, fallback);
}

export async function getProfileByUsername(username, currentUserId = null) {
  assertSupabaseConfigured();

  const normalizedUsername = normalizeUsername(username);

  if (!normalizedUsername) {
    return null;
  }

  const { data, error } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .eq('normalized_username', normalizedUsername)
    .maybeSingle();

  throwIfSupabaseError(error, 'Could not load profile.');
  return hydrateProfile(data, currentUserId);
}

export async function isUsernameAvailable(username) {
  assertSupabaseConfigured();

  const normalizedUsername = normalizeUsername(username);

  if (!/^[a-z0-9_.]{3,30}$/.test(normalizedUsername)) {
    return false;
  }

  const { data: rpcData, error: rpcError } = await supabase
    .rpc('is_username_available', { username_value: normalizedUsername });

  if (!rpcError) {
    return Boolean(rpcData);
  }

  const { data: functionData, error: functionError } = await supabase.functions.invoke(
    'check-username',
    {
      body: { username: normalizedUsername },
    }
  );

  if (!functionError && typeof functionData?.available === 'boolean') {
    return functionData.available;
  }

  const { count, error } = await supabase
    .from('user_profile')
    .select('id', { count: 'exact', head: true })
    .eq('normalized_username', normalizedUsername);

  if (!error) {
    return (count || 0) === 0;
  }

  throwIfSupabaseError(error || functionError || rpcError, 'Could not check username.');
  return false;
}

function isMissingEmailAvailabilityFunctionError(error) {
  const message = String(error?.message || '').toLowerCase();

  return (
    error?.code === 'PGRST202' ||
    (
      message.includes('is_email_available') &&
      message.includes('schema cache')
    ) ||
    (
      message.includes('could not find the function') &&
      message.includes('is_email_available')
    )
  );
}

export async function isEmailAvailable(email) {
  assertSupabaseConfigured();

  const normalizedEmail = normalizeEmail(email);

  if (!isValidEmailAddress(normalizedEmail)) {
    return false;
  }

  const { data: functionData, error: functionError } = await supabase.functions.invoke(
    'check-email-available',
    {
      body: { email: normalizedEmail },
    }
  );

  if (!functionError && typeof functionData?.available === 'boolean') {
    return functionData.available;
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'is_email_available',
    { email_value: normalizedEmail }
  );

  if (!rpcError) {
    return Boolean(rpcData);
  }

  if (!isMissingEmailAvailabilityFunctionError(rpcError)) {
    throwIfSupabaseError(rpcError, 'Could not check email.');
  }

  const { count, error } = await supabase
    .from('user_profile')
    .select('id', { count: 'exact', head: true })
    .eq('email', normalizedEmail);

  if (!error) {
    return (count || 0) === 0;
  }

  return true;
}

export async function searchProfiles(query, currentUserId = null, limit = 8) {
  assertSupabaseConfigured();

  const term = sanitizeSearchTerm(query);

  if (!term) {
    return [];
  }

  const normalizedTerm = normalizeUsername(term);
  const { data, error } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .or(
      `username.ilike.%${normalizedTerm}%,first_name.ilike.%${term}%,last_name.ilike.%${term}%`
    )
    .order('username', { ascending: true })
    .limit(limit);

  throwIfSupabaseError(error, 'Could not search profiles.');

  return hydrateProfileList(data, currentUserId);
}

export async function updateProfile(userId, updates) {
  assertSupabaseConfigured();

  const safeUpdates = {
    ...updates,
  };

  delete safeUpdates.id;
  delete safeUpdates.email;
  delete safeUpdates.email_verified;
  delete safeUpdates.role;
  delete safeUpdates.normalized_username;
  delete safeUpdates.created_at;
  delete safeUpdates.updated_at;

  if (safeUpdates.username) {
    safeUpdates.username = normalizeUsername(safeUpdates.username);
  }

  const { data, error } = await supabase
    .from('user_profile')
    .update(safeUpdates)
    .eq('id', userId)
    .select(PUBLIC_PROFILE_SELECT)
    .single();

  throwIfSupabaseError(error, 'Could not update profile.');
  return hydrateProfile(data, userId);
}

export async function updatePreferredLanguage(userId, languageCode) {
  return updateProfile(userId, { preferred_language: languageCode });
}

function getAssetFileName(asset) {
  const rawName =
    asset?.name ||
    asset?.fileName ||
    `profile-picture.${(asset?.mimeType || 'image/jpeg').split('/')[1] || 'jpg'}`;

  return String(rawName)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'profile-picture.jpg';
}

function getAssetMimeType(asset) {
  if (asset?.mimeType) {
    return asset.mimeType;
  }

  const fileName = getAssetFileName(asset);
  const extension = fileName.split('.').pop()?.toLowerCase();
  return MIME_TYPES_BY_EXTENSION[extension] || 'image/jpeg';
}

function getAssetExtension(asset) {
  return getAssetFileName(asset).split('.').pop()?.toLowerCase() || '';
}

async function getAssetFileSize(asset) {
  if (Number.isFinite(asset?.fileSize)) {
    return Number(asset.fileSize);
  }

  if (asset?.base64) {
    return Math.ceil(stripBase64DataUrl(asset.base64).length * 0.75);
  }

  if (asset?.uri?.startsWith('data:')) {
    return Math.ceil(stripBase64DataUrl(asset.uri).length * 0.75);
  }

  const fileInfo = await FileSystem.getInfoAsync(asset.uri, { size: true });
  return Number(fileInfo?.size || 0);
}

async function validateProfilePictureAsset(asset) {
  const mimeType = getAssetMimeType(asset);
  const extension = getAssetExtension(asset);

  if (!ALLOWED_PROFILE_IMAGE_MIME_TYPES.has(mimeType)) {
    throw new Error('Profile picture must be a JPG, PNG, or WebP image.');
  }

  if (!['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
    throw new Error('Profile picture file extension is not allowed.');
  }

  const fileSize = await getAssetFileSize(asset);

  if (!fileSize) {
    throw new Error('Profile image file is empty.');
  }

  if (fileSize > MAX_PROFILE_PICTURE_BYTES) {
    throw new Error('Profile picture must be 5 MB or smaller.');
  }
}

function stripBase64DataUrl(value) {
  return String(value || '').replace(/^data:[^;]+;base64,/, '');
}

async function readAssetAsArrayBuffer(asset) {
  const base64 =
    asset?.base64 ||
    (asset?.uri?.startsWith('data:')
      ? stripBase64DataUrl(asset.uri)
      : await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        }));

  const fileBody = decode(stripBase64DataUrl(base64).replace(/\s/g, ''));

  if (!fileBody.byteLength) {
    throw new Error('Profile image file is empty.');
  }

  return fileBody;
}

export async function uploadProfilePicture(userId, asset) {
  assertSupabaseConfigured();

  if (!userId || !asset?.uri) {
    throw new Error('Missing profile image.');
  }

  await validateProfilePictureAsset(asset);

  const fileName = getAssetFileName(asset);
  const mimeType = getAssetMimeType(asset);
  const fileBody = await readAssetAsArrayBuffer(asset);
  const filePath = `${userId}/${Date.now()}-${fileName}`;

  const { data, error } = await supabase.storage
    .from(STORAGE_BUCKETS.profilePictures)
    .upload(filePath, fileBody, {
      cacheControl: '3600',
      contentType: mimeType,
      upsert: true,
    });

  throwIfSupabaseError(error, 'Could not upload profile picture.');

  return updateProfile(userId, {
    profile_picture_path: data?.path || filePath,
  });
}

export async function resetProfilePicture(userId) {
  return updateProfile(userId, {
    profile_picture_path: DEFAULT_PROFILE_PICTURE_PATH,
  });
}

export async function followProfile(username, currentUserId) {
  assertSupabaseConfigured();

  const targetProfile = await getProfileByUsername(username, currentUserId);

  if (!targetProfile?.id || targetProfile.id === currentUserId) {
    throw new Error('This profile cannot be followed.');
  }

  const { error } = await supabase
    .from('user_followers')
    .insert({
      follower_id: currentUserId,
      following_id: targetProfile.id,
    });

  // A request that already exists is fine: the user tapped twice.
  if (error && error.code !== '23505') {
    throwIfSupabaseError(error, 'Could not follow this user.');
  }
  return getProfileByUsername(username, currentUserId);
}

export async function unfollowProfile(username, currentUserId) {
  assertSupabaseConfigured();

  const targetProfile = await getProfileByUsername(username, currentUserId);

  if (!targetProfile?.id || targetProfile.id === currentUserId) {
    throw new Error('This profile cannot be unfollowed.');
  }

  const { error } = await supabase
    .from('user_followers')
    .delete()
    .eq('follower_id', currentUserId)
    .eq('following_id', targetProfile.id);

  throwIfSupabaseError(error, 'Could not unfollow this user.');
  return getProfileByUsername(username, currentUserId);
}

export async function getProfileConnections(username, listType, currentUserId = null) {
  assertSupabaseConfigured();

  const profile = await getProfileByUsername(username, currentUserId);

  if (!profile?.id) {
    return [];
  }

  const isFollowingList = listType === 'following';
  const filterColumn = isFollowingList ? 'follower_id' : 'following_id';
  const targetColumn = isFollowingList ? 'following_id' : 'follower_id';

  const { data, error } = await supabase
    .from('user_followers')
    .select(`${targetColumn}, created_at`)
    .eq(filterColumn, profile.id)
    .eq('status', 'accepted')
    .order('created_at', { ascending: false });

  throwIfSupabaseError(error, 'Could not load connections.');

  const targetIds = (data || []).map((item) => item[targetColumn]).filter(Boolean);

  if (targetIds.length === 0) {
    return [];
  }

  const { data: profiles, error: profilesError } = await supabase
    .from('user_profile')
    .select(PUBLIC_PROFILE_SELECT)
    .in('id', targetIds);

  throwIfSupabaseError(profilesError, 'Could not load connections.');

  const profileById = new Map(
    (profiles || []).map((item) => [getProfileId(item), item])
  );
  const orderedProfiles = targetIds.map((id) => profileById.get(id)).filter(Boolean);

  return hydrateProfileList(orderedProfiles, currentUserId);
}

// The current user answers someone's follow request, or removes a follower.
export async function acceptFollowRequest(followerId, currentUserId) {
  assertSupabaseConfigured();

  const { data, error } = await supabase
    .from('user_followers')
    .update({ status: 'accepted' })
    .eq('follower_id', followerId)
    .eq('following_id', currentUserId)
    .select('status');

  throwIfSupabaseError(error, 'Could not accept this follow request.');

  if (!data || data.length === 0) {
    throw new Error('This follow request no longer exists.');
  }
}

export async function declineFollowRequest(followerId, currentUserId) {
  assertSupabaseConfigured();

  const { error } = await supabase
    .from('user_followers')
    .delete()
    .eq('follower_id', followerId)
    .eq('following_id', currentUserId);

  throwIfSupabaseError(error, 'Could not decline this follow request.');
}

export const removeFollower = declineFollowRequest;

export async function getPendingFollowRequests(currentUserId) {
  assertSupabaseConfigured();

  if (!currentUserId) {
    return [];
  }

  const { data, error } = await supabase
    .from('user_followers')
    .select('follower_id, created_at')
    .eq('following_id', currentUserId)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  throwIfSupabaseError(error, 'Could not load follow requests.');
  return data || [];
}
