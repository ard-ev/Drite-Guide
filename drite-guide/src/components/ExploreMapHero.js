import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import { raisedButton } from '../theme/buttons';
import { useTranslation } from '../context/TranslationContext';

export const EXPLORE_HERO_HEIGHT = 300;

// Explore header on tablets and unfolded foldables: an info card and the map
// side by side, lined up with the city grid below. A map stretched over the
// whole width shows more of Italy and the Balkans than of Albania; this way
// it keeps a proportion close to the country's own.
export default function ExploreMapHero({
  map,
  cardWidth,
  columns,
  gap,
  citiesCount,
  placesCount,
  onOpenMap,
}) {
  const { t, tc } = useTranslation();
  // Four columns: half info, half map. Fewer: one column of info.
  const infoColumns = columns >= 4 ? 2 : 1;
  const infoWidth = cardWidth * infoColumns + gap * (infoColumns - 1);
  // A narrow info card (portrait tablets) drops the description.
  const compact = infoWidth < 320;

  return (
    <View style={[styles.row, { gap }]}>
      <View style={[styles.infoCard, compact && styles.infoCardCompact, { width: infoWidth }]}>
        <View style={styles.badge}>
          <Ionicons name="map-outline" size={15} color={colors.primary} />
          <Text style={styles.badgeText}>{t('explore.interactiveMap')}</Text>
        </View>

        <Text style={[styles.title, compact && styles.titleCompact]} numberOfLines={2}>
          {t('explore.heroTitle')}
        </Text>
        {compact ? null : <Text style={styles.text}>{t('explore.heroText')}</Text>}

        <View style={styles.statsRow}>
          <View style={styles.stat}>
            <Ionicons name="business-outline" size={16} color={colors.primary} />
            <Text style={styles.statText}>
              {citiesCount} {t('common.cities')}
            </Text>
          </View>
          <View style={styles.stat}>
            <Ionicons name="location-outline" size={16} color={colors.primary} />
            <Text style={styles.statText}>{tc('common.countPlaces', placesCount)}</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.openButton} activeOpacity={0.88} onPress={onOpenMap}>
          <Ionicons name="expand-outline" size={18} color="#FFFFFF" />
          <Text style={styles.openButtonText} numberOfLines={1}>
            {t('explore.interactiveMap')}
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.mapCard} activeOpacity={0.92} onPress={onOpenMap}>
        {map}
        {/* Catches the tap above the map, which would otherwise take it. */}
        <View style={styles.mapTapLayer} />
        <View style={styles.mapPill} pointerEvents="none">
          <Ionicons name="expand-outline" size={16} color="#222222" />
        </View>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    height: EXPLORE_HERO_HEIGHT,
    marginBottom: 22,
  },
  infoCard: {
    backgroundColor: colors.white,
    borderRadius: 24,
    padding: 24,
    justifyContent: 'center',
    boxShadow: '0 8px 16px rgba(0,0,0,0.05)',
    elevation: 4,
  },
  infoCardCompact: {
    padding: 18,
  },
  titleCompact: {
    fontSize: 22,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#FDECEC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    marginBottom: 14,
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.primary,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#222222',
  },
  text: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 21,
    color: '#6B7280',
  },
  statsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
  },
  statText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#222222',
  },
  openButton: {
    ...raisedButton,
    backgroundColor: colors.primary,
    marginTop: 18,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 16,
  },
  openButtonText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  mapCard: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    backgroundColor: '#EDEDED',
  },
  mapTapLayer: {
    ...StyleSheet.absoluteFillObject,
  },
  mapPill: {
    position: 'absolute',
    right: 14,
    bottom: 14,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.94)',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0 4px 10px rgba(0,0,0,0.15)',
  },
});
