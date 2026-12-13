import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import FastImage from './FastImage';
import BackButton from './BackButton';
import colors from '../theme/colors';
import { getImageSource } from '../utils/placeMeta';

const PAGE_BACKGROUND = '#F5F5F5';

// The top of a category or city page: its cover photo, edge to edge and under
// the status bar, fading into the page so the title below stays easy to read.
export default function ListingHeroBanner({
  image,
  eyebrow,
  eyebrowIcon,
  title,
  subtitle,
  screenPadding,
  height = 260,
}) {
  const insets = useSafeAreaInsets();
  const totalHeight = height + insets.top;

  return (
    <View
      style={[
        styles.banner,
        { height: totalHeight, marginHorizontal: -screenPadding },
      ]}
    >
      {image ? (
        <FastImage
          source={getImageSource(image)}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.noImage]} />
      )}

      {/* A light shade at the top keeps the status bar and back button clear. */}
      <LinearGradient
        colors={['rgba(0,0,0,0.38)', 'rgba(0,0,0,0)']}
        style={[styles.topShade, { height: insets.top + 90 }]}
        pointerEvents="none"
      />

      {/* A short fade into the page, just behind the title so it stays
          readable; the rest of the photo stays clear. */}
      <LinearGradient
        colors={[
          'rgba(245,245,245,0)',
          'rgba(245,245,245,0.6)',
          'rgba(245,245,245,0.92)',
          PAGE_BACKGROUND,
        ]}
        locations={[0, 0.3, 0.62, 1]}
        style={styles.bottomFade}
        pointerEvents="none"
      />

      <BackButton
        style={[styles.backButton, { top: insets.top + 8, left: screenPadding }]}
        keepSpace={false}
      />

      <View style={[styles.textBlock, { left: screenPadding, right: screenPadding }]}>
        {eyebrow ? (
          <View style={styles.eyebrow}>
            {eyebrowIcon ? (
              <Ionicons name={eyebrowIcon} size={12} color={colors.primary} />
            ) : null}
            <Text style={styles.eyebrowText}>{eyebrow}</Text>
          </View>
        ) : null}
        <Text style={styles.title} numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    marginBottom: 18,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
  },
  noImage: {
    backgroundColor: '#FDE8E8',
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
    height: 140,
  },
  backButton: {
    position: 'absolute',
  },
  textBlock: {
    position: 'absolute',
    bottom: 2,
  },
  eyebrow: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  eyebrowText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: colors.primary,
  },
  title: {
    fontSize: 32,
    lineHeight: 37,
    fontWeight: '800',
    color: colors.black,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 14,
    fontWeight: '600',
    color: '#4B5563',
  },
});
