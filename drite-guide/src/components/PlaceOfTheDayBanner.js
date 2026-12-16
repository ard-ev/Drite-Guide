import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';

import colors from '../theme/colors';
import FastImage from './FastImage';
import { getImageSource } from '../utils/placeMeta';

// The home screen's "Place of the day" card: the place's photo with its name,
// category and city, rating and a Discover button. The whole card is one
// button that opens the place. Renders nothing without a place.
export default function PlaceOfTheDayBanner({ place, meta, photo, imageStyle, style, t, onPress }) {
  if (!place) return null;

  return (
    <TouchableOpacity
      style={style}
      activeOpacity={0.92}
      onPress={() => onPress?.(place)}
      accessibilityRole="button"
      accessibilityLabel={`${t('home.dailyPlaceEyebrow')}: ${place.name}`}
    >
      {photo ? (
        <FastImage
          source={getImageSource(photo)}
          style={imageStyle}
          resizeMode="cover"
        />
      ) : null}
      <LinearGradient
        colors={['rgba(0,0,0,0.38)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.82)']}
        locations={[0, 0.36, 1]}
        style={styles.shade}
      />

      <View style={styles.topRow}>
        <View style={styles.pill}>
          <Ionicons name="sparkles" size={13} color="#FFD166" />
          <Text style={styles.pillText}>
            {t('home.dailyPlaceEyebrow')}
          </Text>
        </View>

        {place.rating > 0 ? (
          <View style={styles.rating}>
            <Ionicons name="star" size={12} color="#F59E0B" />
            <Text style={styles.ratingText}>
              {place.rating.toFixed(1)}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottom}>
        <View style={styles.textBlock}>
          {meta ? (
            <View style={styles.metaRow}>
              <Ionicons
                name="location-sharp"
                size={12}
                color="rgba(255,255,255,0.85)"
              />
              <Text style={styles.meta} numberOfLines={1}>
                {meta}
              </Text>
            </View>
          ) : null}
          <Text style={styles.name} numberOfLines={2}>
            {place.name}
          </Text>
        </View>

        <View style={styles.button}>
          <Text style={styles.buttonText}>
            {t('home.dailyPlaceButton')}
          </Text>
          <View style={styles.arrow}>
            <Ionicons name="arrow-forward" size={15} color={colors.white} />
          </View>
        </View>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  shade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },

  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },

  pill: {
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

  pillText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.white,
  },

  rating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.white,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },

  ratingText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#101418',
  },

  bottom: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 12,
  },

  textBlock: {
    flex: 1,
  },

  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginBottom: 4,
  },

  meta: {
    flexShrink: 1,
    fontSize: 12,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
  },

  name: {
    fontSize: 24,
    fontWeight: '800',
    lineHeight: 29,
    color: colors.white,
  },

  button: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 999,
    paddingLeft: 12,
    paddingRight: 5,
    paddingVertical: 5,
  },

  buttonText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#101418',
    marginRight: 8,
  },

  arrow: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
