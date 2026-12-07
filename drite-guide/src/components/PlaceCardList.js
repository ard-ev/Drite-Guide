import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import FastImage from './FastImage';
import { getImageSource } from '../utils/placeMeta';
import useDeviceLayout, { getGridColumns, WIDE_MIN_WIDTH } from '../hooks/useDeviceLayout';

const GRID_GAP = 16;

// Horizontal padding of the place list screens: phones keep 20, wider screens
// grow it with the display so the tiles never touch the menu bar or the edge.
export function getListScreenPadding(contentWidth) {
  if (contentWidth < WIDE_MIN_WIDTH) return 20;
  return Math.round(Math.min(40, Math.max(24, contentWidth * 0.03)));
}

// A list of places. Phones show the familiar rows (image left, text right);
// tablets and unfolded foldables show image tiles in a grid, like the
// category tiles on Home and the city tiles on Explore.
export default function PlaceCardList({ places, onPlacePress, getSubtitle, noDescriptionText }) {
  const { contentWidth } = useDeviceLayout();
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const isGrid = contentWidth >= WIDE_MIN_WIDTH;

  if (!isGrid) {
    return (
      <View style={styles.list}>
        {places.map((place) => (
          <TouchableOpacity
            key={place?.id || place?.legacyId || place?.name}
            style={styles.rowCard}
            activeOpacity={0.9}
            onPress={() => onPlacePress(place)}
          >
            <FastImage
              source={getImageSource(place.image)}
              style={styles.rowImage}
              resizeMode="cover"
            />

            <View style={styles.rowContent}>
              <View style={styles.topRow}>
                <Text style={styles.placeName} numberOfLines={1}>
                  {place.name}
                </Text>
                <RatingBadge rating={place.rating} />
              </View>

              <Text style={styles.placeCategory} numberOfLines={1}>
                {getSubtitle(place)}
              </Text>

              <Text style={styles.placeDescription} numberOfLines={2}>
                {place.description || noDescriptionText}
              </Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    );
  }

  const gridWidth = measuredWidth || contentWidth - getListScreenPadding(contentWidth) * 2;
  const columns = getGridColumns(contentWidth);
  const tileWidth = Math.floor((gridWidth - GRID_GAP * (columns - 1)) / columns);
  const imageHeight = Math.round(Math.min(220, Math.max(150, tileWidth * 0.68)));

  return (
    <View
      style={styles.grid}
      onLayout={(event) => {
        const width = Math.round(event.nativeEvent.layout.width);
        if (width > 0 && width !== measuredWidth) setMeasuredWidth(width);
      }}
    >
      {places.map((place) => (
        <TouchableOpacity
          key={place?.id || place?.legacyId || place?.name}
          style={[styles.tile, { width: tileWidth }]}
          activeOpacity={0.9}
          onPress={() => onPlacePress(place)}
        >
          <View>
            <FastImage
              source={getImageSource(place.image)}
              style={[styles.tileImage, { height: imageHeight }]}
              resizeMode="cover"
            />
            {place.rating ? (
              <View style={styles.tileRating}>
                <Ionicons name="star" size={12} color="#F59E0B" />
                <Text style={styles.ratingText}>{place.rating}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.tileContent}>
            <Text style={styles.tileName} numberOfLines={1}>
              {place.name}
            </Text>
            <Text style={styles.placeCategory} numberOfLines={1}>
              {getSubtitle(place)}
            </Text>
            <Text style={styles.placeDescription} numberOfLines={3}>
              {place.description || noDescriptionText}
            </Text>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function RatingBadge({ rating }) {
  if (!rating) return null;

  return (
    <View style={styles.ratingBadge}>
      <Ionicons name="star" size={12} color="#F59E0B" />
      <Text style={styles.ratingText}>{rating}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: 14,
  },

  rowCard: {
    flexDirection: 'row',
    backgroundColor: colors.white,
    borderRadius: 22,
    overflow: 'hidden',
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  rowImage: {
    width: 118,
    height: 118,
    backgroundColor: '#E5E7EB',
  },

  rowContent: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },

  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    gap: 10,
  },

  placeName: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
    color: colors.black,
  },

  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF7ED',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
    gap: 4,
  },

  ratingText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#9A3412',
  },

  placeCategory: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.primary,
    marginBottom: 6,
  },

  placeDescription: {
    fontSize: 13,
    color: '#6B7280',
    lineHeight: 19,
  },

  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: GRID_GAP,
    rowGap: GRID_GAP,
  },

  tile: {
    backgroundColor: colors.white,
    borderRadius: 20,
    overflow: 'hidden',
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
    elevation: 3,
  },

  tileImage: {
    width: '100%',
    backgroundColor: '#E5E7EB',
  },

  tileRating: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
    gap: 4,
  },

  tileContent: {
    padding: 16,
  },

  tileName: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.black,
    marginBottom: 4,
  },
});
