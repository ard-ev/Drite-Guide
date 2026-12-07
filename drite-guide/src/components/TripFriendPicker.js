import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import ProfileAvatar from './ProfileAvatar';
import { useAuth } from '../context/AuthContext';
import { useTranslation } from '../context/TranslationContext';
import colors from '../theme/colors';

export function getProfileDisplayName(profile) {
  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
  return fullName || (profile?.username ? `@${profile.username}` : '');
}

// Lists the people the user can invite to a trip (mutual followers) and lets
// the user pick who to invite. People already on the trip show their status.
export default function TripFriendPicker({ visible, existingMembers = [], selectedIds, onToggle, onSetSelection }) {
  const { getTripInviteCandidates } = useAuth();
  const { t } = useTranslation();
  const [candidates, setCandidates] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!visible) {
      return undefined;
    }

    let isActive = true;
    setIsLoading(true);

    getTripInviteCandidates().then((result) => {
      if (!isActive) {
        return;
      }

      setCandidates(result.candidates || []);
      setIsLoading(false);
    });

    return () => {
      isActive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const memberStatusById = new Map(
    existingMembers
      .filter((member) => member?.role !== 'owner')
      .map((member) => [String(member.userId || member.user_id), member.status])
  );

  // Everyone who can still be invited (not already on the trip).
  const invitableIds = candidates
    .map((profile) => String(profile.id))
    .filter((id) => !memberStatusById.has(id));
  const allSelected =
    invitableIds.length > 0 && invitableIds.every((id) => selectedIds.has(id));

  const handleToggleAll = () => {
    if (!onSetSelection) return;
    onSetSelection(allSelected ? new Set() : new Set(invitableIds));
  };

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Ionicons name="people-outline" size={18} color={colors.primary} />
        <Text style={styles.title}>{t('tripInvites.inviteFriends')}</Text>
        {onSetSelection && invitableIds.length > 1 ? (
          <TouchableOpacity
            style={styles.selectAllButton}
            onPress={handleToggleAll}
            activeOpacity={0.85}
            accessibilityRole="button"
          >
            <Text style={styles.selectAllText}>
              {allSelected
                ? t('tripInvites.deselectAll')
                : `${t('tripInvites.selectAll')} (${invitableIds.length})`}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
      <Text style={styles.hint}>{t('tripInvites.inviteFriendsHint')}</Text>

      {isLoading ? (
        <ActivityIndicator color={colors.primary} style={styles.loader} />
      ) : candidates.length === 0 ? (
        <Text style={styles.empty}>{t('tripInvites.noFriends')}</Text>
      ) : (
        candidates.map((profile) => {
          const id = String(profile.id);
          const memberStatus = memberStatusById.get(id);
          const isSelected = selectedIds.has(id);

          return (
            <TouchableOpacity
              key={id}
              style={[styles.row, isSelected && styles.rowSelected]}
              activeOpacity={memberStatus ? 1 : 0.86}
              disabled={Boolean(memberStatus)}
              onPress={() => onToggle(id)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: isSelected || Boolean(memberStatus) }}
            >
              <ProfileAvatar profilePicturePath={profile.profile_picture_path} style={styles.avatar} />
              <View style={styles.nameBlock}>
                <Text style={styles.name} numberOfLines={1}>
                  {getProfileDisplayName(profile)}
                </Text>
                {profile.username ? (
                  <Text style={styles.username} numberOfLines={1}>@{profile.username}</Text>
                ) : null}
              </View>
              {memberStatus ? (
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>
                    {memberStatus === 'accepted' ? t('tripInvites.joined') : t('tripInvites.invited')}
                  </Text>
                </View>
              ) : (
                <Ionicons
                  name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                  size={24}
                  color={isSelected ? colors.primary : '#C7C7CC'}
                />
              )}
            </TouchableOpacity>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: '#222222',
  },
  selectAllButton: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FDECEC',
  },
  selectAllText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  hint: {
    marginTop: 4,
    marginBottom: 10,
    fontSize: 12,
    lineHeight: 18,
    color: '#6B7280',
  },
  loader: {
    marginVertical: 12,
  },
  empty: {
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
    backgroundColor: '#F9FAFB',
    borderRadius: 14,
    padding: 14,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#F3F4F6',
    marginBottom: 8,
  },
  rowSelected: {
    borderColor: colors.primary,
    backgroundColor: '#FDECEC',
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    marginRight: 10,
  },
  nameBlock: {
    flex: 1,
    marginRight: 8,
  },
  name: {
    fontSize: 14,
    fontWeight: '700',
    color: '#222222',
  },
  username: {
    marginTop: 2,
    fontSize: 12,
    color: '#6B7280',
  },
  statusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4B5563',
  },
});
