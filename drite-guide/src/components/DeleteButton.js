import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import colors from '../theme/colors';
import { useTranslation } from '../context/TranslationContext';

export const DELETE_TINT = '#FFF1F1';

// The one delete button of the app, the same on iOS, Android and web:
// a light red tile with a red trash icon, optionally with a label.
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

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={showLabel ? 4 : 8}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={({ pressed }) => [
        styles.button,
        showLabel ? styles.withLabel : styles.iconOnly,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Ionicons name={icon} size={showLabel ? 17 : 19} color={colors.primary} />
      {showLabel ? (
        <Text style={styles.label} numberOfLines={1}>
          {text}
        </Text>
      ) : null}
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
  withLabel: {
    flexDirection: 'row',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 16,
  },
  label: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.96 }],
  },
  disabled: {
    opacity: 0.5,
  },
});
