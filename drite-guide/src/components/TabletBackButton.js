import React from 'react';
import { StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import useDeviceLayout from '../hooks/useDeviceLayout';

// Back button for tablets and foldables. Phones go back with the edge swipe,
// but next to the side menu bar the screen edge belongs to the bar, so wide
// screens get a visible button as well. Renders `fallback` everywhere else.
export default function TabletBackButton({ style, fallback = null }) {
  const navigation = useNavigation();
  const { isWide, menuPosition } = useDeviceLayout();
  const show = (isWide || menuPosition !== 'bottom') && navigation.canGoBack();

  if (!show) return fallback;

  return (
    <TouchableOpacity
      style={[styles.button, style]}
      onPress={() => navigation.goBack()}
      activeOpacity={0.85}
      accessibilityRole="button"
      accessibilityLabel="Back"
      hitSlop={8}
    >
      <Ionicons name="chevron-back" size={22} color={colors.black} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  button: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow: '0 4px 10px rgba(0,0,0,0.05)',
  },
});
