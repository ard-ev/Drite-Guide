import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import { useTranslation } from '../context/TranslationContext';
import PillButton from './PillButton';

export const DELETE_TINT = '#FFF1F1';

// The one delete button of the app, the same on iOS, Android and web:
// a light red tile with a red trash icon, or with a label a white pill with
// the trash in a light red chip.
// `icon` can swap the trash for a matching icon (e.g. removing a person).
export default function DeleteButton({
  onPress,
  label,
  showLabel = false,
  icon = 'trash-outline',
  disabled = false,
  style,
}) {
  const { t } = useTranslation();
  const text = label || t('common.delete');

  // With a label it is the app's action pill (danger look); without one it
  // stays the small light red tile.
  if (showLabel) {
    return (
      <PillButton
        variant="danger"
        label={text}
        icon={icon}
        onPress={onPress}
        disabled={disabled}
        style={style}
      />
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={({ pressed }) => [
        styles.button,
        styles.iconOnly,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Ionicons name={icon} size={19} color={colors.primary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: DELETE_TINT,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconOnly: {
    width: 40,
    height: 40,
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
