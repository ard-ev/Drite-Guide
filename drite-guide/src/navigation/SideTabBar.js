import React from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { CommonActions } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import colors from '../theme/colors';
import { RAIL_WIDTH } from '../hooks/useDeviceLayout';

// Vertical menu bar for tablets and foldables. The buttons sit at the lower
// end of the bar, where the thumb of the hand holding the device reaches them.
export default function SideTabBar({ state, descriptors, navigation, side = 'left' }) {
  const insets = useSafeAreaInsets();
  // On Android the surrounding SafeAreaView already keeps left/right insets free.
  const sideInset = Platform.OS === 'android' ? 0 : side === 'left' ? insets.left : insets.right;

  return (
    <View
      accessibilityRole="tablist"
      style={[
        styles.rail,
        side === 'left' ? styles.railLeft : styles.railRight,
        {
          width: RAIL_WIDTH + sideInset,
          paddingTop: insets.top + 16,
          paddingBottom: Math.max(insets.bottom, 12) + 20,
          paddingLeft: side === 'left' ? sideInset : 0,
          paddingRight: side === 'right' ? sideInset : 0,
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === index;
        const color = isFocused ? colors.primary : '#6B7280';
        const label =
          typeof options.tabBarLabel === 'string'
            ? options.tabBarLabel
            : options.title ?? route.name;
        const badge = options.tabBarBadge;

        const onPress = () => {
          const event = navigation.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          });

          if (!isFocused && !event.defaultPrevented) {
            navigation.dispatch({
              ...CommonActions.navigate(route),
              target: state.key,
            });
          }
        };

        const onLongPress = () => {
          navigation.emit({ type: 'tabLongPress', target: route.key });
        };

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: isFocused }}
            accessibilityLabel={
              badge != null ? `${label}, ${badge}` : options.tabBarAccessibilityLabel ?? label
            }
            onPress={onPress}
            onLongPress={onLongPress}
            style={({ pressed }) => [
              styles.item,
              isFocused && styles.itemActive,
              pressed && styles.itemPressed,
            ]}
          >
            <View>
              {options.tabBarIcon?.({ focused: isFocused, color, size: 24 })}
              {badge != null ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{badge}</Text>
                </View>
              ) : null}
            </View>
            <Text
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
              maxFontSizeMultiplier={1.2}
              style={[styles.label, { color }, isFocused && styles.labelActive]}
            >
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
    borderColor: '#EEEEEE',
  },
  railLeft: {
    borderRightWidth: StyleSheet.hairlineWidth,
    boxShadow: '4px 0 14px rgba(0,0,0,0.04)',
  },
  railRight: {
    borderLeftWidth: StyleSheet.hairlineWidth,
    boxShadow: '-4px 0 14px rgba(0,0,0,0.04)',
  },
  item: {
    width: RAIL_WIDTH - 12,
    minHeight: 64,
    borderRadius: 18,
    paddingHorizontal: 4,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  itemActive: {
    backgroundColor: '#FDECEC',
  },
  itemPressed: {
    opacity: 0.7,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  labelActive: {
    fontWeight: '700',
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -12,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
});
