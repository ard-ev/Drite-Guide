import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import { RAISED_RED_EDGE } from '../theme/buttons';

const RED_TINT = '#FFF1F1';
const RED_EDGE = RAISED_RED_EDGE;
const LIGHT_EDGE = '#F1D4D4';

// The app's action pill, like the "Discover" button on Home: the label on
// the left, the icon in a round chip on the right and a darker bottom edge
// that gives it depth.
//   primary   – red pill, white chip (the main action, e.g. "Add Place")
//   secondary – white pill, grey chip (a side action, e.g. "Edit Visit")
//   danger    – white pill, light red chip (delete / remove)
const VARIANTS = {
  primary: {
    button: { backgroundColor: colors.primary, borderColor: colors.primary, borderBottomColor: RED_EDGE },
    label: { color: colors.white },
    chip: { backgroundColor: colors.white },
    icon: colors.primary,
  },
  secondary: {
    button: { backgroundColor: colors.white, borderColor: '#E5E7EB', borderBottomColor: '#E5E7EB' },
    label: { color: '#101418' },
    chip: { backgroundColor: '#F3F4F6' },
    icon: '#101418',
  },
  danger: {
    button: { backgroundColor: colors.white, borderColor: LIGHT_EDGE, borderBottomColor: LIGHT_EDGE },
    label: { color: '#101418' },
    chip: { backgroundColor: RED_TINT },
    icon: colors.primary,
  },
};

export default function PillButton({
  label,
  icon,
  onPress,
  variant = 'primary',
  disabled = false,
  hitSlop = 4,
  accessibilityLabel,
  style,
}) {
  const look = VARIANTS[variant] || VARIANTS.primary;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel || label}
      style={({ pressed }) => [
        styles.button,
        look.button,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={[styles.label, look.label]} numberOfLines={1}>
        {label}
      </Text>
      {icon ? (
        <View style={[styles.chip, look.chip]}>
          <Ionicons name={icon} size={16} color={look.icon} />
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderBottomWidth: 3,
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 5,
  },
  label: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '800',
  },
  chip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Pressed: the bottom edge sinks in, as if the button is pushed down.
  pressed: {
    borderBottomWidth: 1,
    marginTop: 2,
    transform: [{ scale: 0.98 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
