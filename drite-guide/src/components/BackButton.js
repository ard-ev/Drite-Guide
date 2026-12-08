import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';

import { useTranslation } from '../context/TranslationContext';

export const BACK_BUTTON_SIZE = 40;

// The one back button of the app: a small round button with a chevron.
// It only shows when there is a page to go back to; otherwise it leaves an
// empty space of the same size so centered titles stay centered (or renders
// nothing with `keepSpace={false}`). The edge swipe keeps working as well.
export default function BackButton({
  style,
  variant = 'light',
  keepSpace = true,
  onPress,
}) {
  const navigation = useNavigation();
  const { t } = useTranslation();
  // Only pages inside the same stack count, the same pages the edge swipe
  // can go back to. On a tab's first page canGoBack() would mean "previous
  // tab", which is not a back step for the user.
  const stackIndex = navigation.getState?.()?.index ?? 0;
  const canGoBack = Boolean(onPress) || (stackIndex > 0 && navigation.canGoBack());

  if (!canGoBack) {
    return keepSpace ? <View style={[styles.spacer, style]} /> : null;
  }

  const isDark = variant === 'dark';

  return (
    <Pressable
      onPress={onPress || (() => navigation.goBack())}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={({ pressed }) => [
        styles.button,
        isDark ? styles.buttonDark : styles.buttonLight,
        pressed && styles.pressed,
        style,
      ]}
    >
      <Ionicons
        name="chevron-back"
        size={21}
        color={isDark ? '#FFFFFF' : '#222222'}
        style={styles.icon}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  spacer: {
    width: BACK_BUTTON_SIZE,
    height: BACK_BUTTON_SIZE,
  },
  button: {
    width: BACK_BUTTON_SIZE,
    height: BACK_BUTTON_SIZE,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonLight: {
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    boxShadow: '0 3px 10px rgba(0, 0, 0, 0.06)',
    elevation: 2,
  },
  buttonDark: {
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.28)',
  },
  pressed: {
    opacity: 0.7,
    transform: [{ scale: 0.94 }],
  },
  // The chevron's visual center sits a little right of its box.
  icon: {
    marginLeft: -2,
  },
});
