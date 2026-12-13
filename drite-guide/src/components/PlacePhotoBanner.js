import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import FastImage from './FastImage';
import BackButton from './BackButton';
import colors from '../theme/colors';
import { getImageSource } from '../utils/placeMeta';

const PAGE_BACKGROUND = '#F5F5F5';
// Banner height below the status bar, unless the page passes one.
const DEFAULT_BANNER_HEIGHT = 380;

// The top of a place page on every screen size: the place's photos edge to edge and
// under the status bar, one per swipe, fading into the page like the
// category and city banners. Every photo is cropped to the banner's shape,
// so there are never bars beside it, whatever photos a place has.
export default function PlacePhotoBanner({
  photos,
  width,
  height: bannerHeight = DEFAULT_BANNER_HEIGHT,
  screenPadding,
  categoryLabel,
  rating,
  title,
  cityName,
  address,
  isSaved,
  onToggleSaved,
  keyPrefix = 'place',
  // Tablets: larger text, buttons and pills.
  large = false,
}) {
  const insets = useSafeAreaInsets();
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const height = bannerHeight + insets.top;
  const count = photos.length;
  const buttonSize = large ? 48 : 40;
  const buttonTop = insets.top + (large ? 16 : 8);
  const iconSize = large ? 26 : 22;

  const handleScroll = (event) => {
    if (width <= 0) return;
    const index = Math.round(event.nativeEvent.contentOffset.x / width);
    const clamped = Math.min(count - 1, Math.max(0, index));

    if (clamped !== activeIndexRef.current) {
      activeIndexRef.current = clamped;
      setActiveIndex(clamped);
    }
  };

  return (
    <View style={[styles.banner, { height, marginHorizontal: -screenPadding }]}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={handleScroll}
        scrollEventThrottle={32}
        bounces={count > 1}
      >
        {photos.map((photo, index) => (
          <FastImage
            key={`${keyPrefix}-banner-${index}`}
            source={getImageSource(photo)}
            style={{ width, height }}
            resizeMode="cover"
          />
        ))}
      </ScrollView>

      {/* A light shade at the top keeps the status bar and buttons clear. */}
      <LinearGradient
        colors={['rgba(0,0,0,0.38)', 'rgba(0,0,0,0)']}
        style={[styles.topShade, { height: insets.top + 90 }]}
        pointerEvents="none"
      />

      {/* A short fade into the page, just behind the name and place so they
          stay readable; the rest of the photo stays clear. */}
      <LinearGradient
        colors={[
          'rgba(245,245,245,0)',
          'rgba(245,245,245,0.6)',
          'rgba(245,245,245,0.92)',
          PAGE_BACKGROUND,
        ]}
        locations={[0, 0.3, 0.62, 1]}
        style={[styles.bottomFade, { height: large ? 200 : 150 }]}
        pointerEvents="none"
      />

      <BackButton
        style={[
          styles.topButton,
          { top: buttonTop, left: screenPadding },
          large && { width: buttonSize, height: buttonSize, borderRadius: 16 },
        ]}
        keepSpace={false}
      />

      <TouchableOpacity
        style={[
          styles.topButton,
          styles.saveButton,
          { top: buttonTop, right: screenPadding },
          large && { width: buttonSize, height: buttonSize, borderRadius: 16 },
        ]}
        onPress={onToggleSaved}
        activeOpacity={0.85}
        accessibilityRole="button"
      >
        <Ionicons
          name={isSaved ? 'bookmark' : 'bookmark-outline'}
          size={iconSize}
          color={colors.primary}
        />
      </TouchableOpacity>

      {count > 1 ? (
        <View
          style={[
            styles.counter,
            large && styles.counterLarge,
            { top: buttonTop + buttonSize + 10, right: screenPadding },
          ]}
          pointerEvents="none"
        >
          <Text style={[styles.counterText, large && styles.counterTextLarge]}>
            {activeIndex + 1} / {count}
          </Text>
        </View>
      ) : null}

      <View
        style={[
          styles.textBlock,
          large && styles.textBlockLarge,
          { left: screenPadding, right: screenPadding },
        ]}
        pointerEvents="none"
      >
        <View style={[styles.badgeRow, large && styles.badgeRowLarge]}>
          <View style={[styles.categoryPill, large && styles.pillLarge]}>
            <Ionicons name="pricetag-outline" size={large ? 15 : 12} color={colors.primary} />
            <Text style={[styles.categoryText, large && styles.categoryTextLarge]} numberOfLines={1}>
              {categoryLabel}
            </Text>
          </View>

          {rating ? (
            <View style={[styles.ratingPill, large && styles.pillLarge]}>
              <Ionicons name="star" size={large ? 16 : 13} color="#F59E0B" />
              <Text style={[styles.ratingText, large && styles.ratingTextLarge]}>{rating}</Text>
            </View>
          ) : null}
        </View>

        <Text style={[styles.title, large && styles.titleLarge]} numberOfLines={2}>
          {title}
        </Text>

        <View style={[styles.metaRow, large && styles.metaRowLarge]}>
          <Ionicons name="location-outline" size={large ? 19 : 15} color={colors.primary} />
          <Text
            style={[styles.metaText, styles.metaCity, large && styles.metaTextLarge]}
            numberOfLines={1}
          >
            {cityName}
          </Text>
          <View style={styles.metaDot} />
          <Ionicons name="navigate-outline" size={large ? 19 : 15} color={colors.primary} />
          <Text
            style={[styles.metaText, styles.metaAddress, large && styles.metaTextLarge]}
            numberOfLines={1}
          >
            {address}
          </Text>
        </View>

        {count > 1 ? (
          <View style={[styles.dots, large && styles.dotsLarge]}>
            {photos.map((_, index) => (
              <View
                key={`${keyPrefix}-dot-${index}`}
                style={[
                  styles.dot,
                  large && styles.dotLarge,
                  index === activeIndex && styles.dotActive,
                  index === activeIndex && large && styles.dotActiveLarge,
                ]}
              />
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginBottom: 16,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
  },
  topShade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  bottomFade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  topButton: {
    position: 'absolute',
  },
  saveButton: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  counter: {
    position: 'absolute',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  counterText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  textBlock: {
    position: 'absolute',
    bottom: 4,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  categoryPill: {
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  categoryText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  ratingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
  },
  ratingText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
  },
  title: {
    fontSize: 30,
    lineHeight: 35,
    fontWeight: '800',
    color: colors.black,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  metaText: {
    fontSize: 14,
    fontWeight: '500',
    color: '#4B5563',
  },
  // The city always shows whole; only the address gets shortened.
  metaCity: {
    flexShrink: 0,
  },
  metaAddress: {
    flexShrink: 1,
  },
  metaDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginHorizontal: 4,
    backgroundColor: '#C9CDD3',
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 10,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#C9CDD3',
  },
  dotActive: {
    width: 22,
    backgroundColor: colors.primary,
  },

  // Tablets.
  counterLarge: {
    paddingHorizontal: 13,
    paddingVertical: 6,
  },
  counterTextLarge: {
    fontSize: 14,
  },
  textBlockLarge: {
    bottom: 10,
  },
  // On a wide screen the rating sits next to the category, not far away.
  badgeRowLarge: {
    justifyContent: 'flex-start',
    marginBottom: 12,
  },
  pillLarge: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    gap: 7,
  },
  categoryTextLarge: {
    fontSize: 14,
  },
  ratingTextLarge: {
    fontSize: 16,
  },
  titleLarge: {
    fontSize: 44,
    lineHeight: 50,
  },
  metaRowLarge: {
    gap: 7,
    marginTop: 8,
  },
  metaTextLarge: {
    fontSize: 17,
  },
  dotsLarge: {
    gap: 8,
    marginTop: 16,
  },
  dotLarge: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  dotActiveLarge: {
    width: 28,
  },
});
