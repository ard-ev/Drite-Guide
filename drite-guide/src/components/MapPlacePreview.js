import React from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import { raisedButton } from '../theme/buttons';
import { getImageSource } from '../utils/placeMeta';
import FastImage from './FastImage';

// The card that opens when a pin on the map is tapped. Phones: a card over
// the bottom of the map. Tablets, unfolded foldables and desktops: a compact
// floating card in the lower left corner, so the map stays visible instead
// of a sheet stretched across the whole screen.
export default function MapPlacePreview({
  place,
  categoryLabel,
  cityName,
  openLabel,
  wide = false,
  bottom = 24,
  onClose,
  onOpen,
}) {
  if (!place) {
    return null;
  }

  const rating = place.rating ?? null;

  return (
    <View style={[styles.card, wide ? styles.cardWide : styles.cardPhone, { bottom }]}>
      <View style={[styles.imageWrap, wide && styles.imageWrapWide]}>
        <FastImage
          source={getImageSource(place.image)}
          style={styles.image}
          resizeMode="cover"
        />
        <View style={styles.imageShade} pointerEvents="none" />

        {rating !== null ? (
          <View style={styles.ratingPill}>
            <Ionicons name="star" size={13} color="#F59E0B" />
            <Text style={styles.ratingText}>{rating}</Text>
          </View>
        ) : null}

        <Pressable
          style={styles.closeButton}
          onPress={onClose}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Close"
        >
          <Ionicons name="close" size={18} color="#222222" />
        </Pressable>
      </View>

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={2}>
          {place.name}
        </Text>

        <View style={styles.tagsRow}>
          {categoryLabel ? (
            <View style={styles.tagPrimary}>
              <Text style={styles.tagPrimaryText} numberOfLines={1}>
                {categoryLabel}
              </Text>
            </View>
          ) : null}

          {cityName ? (
            <View style={styles.tag}>
              <Ionicons name="location-outline" size={13} color="#6B7280" />
              <Text style={styles.tagText} numberOfLines={1}>
                {cityName}
              </Text>
            </View>
          ) : null}
        </View>

        {place.description ? (
          <Text style={styles.description} numberOfLines={wide ? 3 : 2}>
            {place.description}
          </Text>
        ) : null}

        <TouchableOpacity style={styles.openButton} activeOpacity={0.88} onPress={onOpen}>
          <Text style={styles.openButtonText} numberOfLines={1}>
            {openLabel}
          </Text>
          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'absolute',
    backgroundColor: colors.white,
    borderRadius: 26,
    overflow: 'hidden',
    boxShadow: '0 14px 30px rgba(0,0,0,0.18)',
    elevation: 10,
    zIndex: 25,
  },
  cardPhone: {
    left: 16,
    right: 16,
  },
  cardWide: {
    left: 24,
    width: 380,
  },
  imageWrap: {
    height: 150,
    backgroundColor: '#E5E7EB',
  },
  imageWrapWide: {
    height: 190,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  imageShade: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  ratingPill: {
    position: 'absolute',
    left: 12,
    top: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#222222',
  },
  closeButton: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.95)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 18,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#222222',
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 10,
  },
  tagPrimary: {
    backgroundColor: '#FDECEC',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagPrimaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  tagText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  description: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: '#6B7280',
  },
  openButton: {
    ...raisedButton,
    marginTop: 14,
    height: 48,
    borderRadius: 16,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  openButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
