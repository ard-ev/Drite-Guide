import React from 'react';
import { StyleSheet, View } from 'react-native';

import colors from '../theme/colors';
import { READABLE_MAX_WIDTH } from '../hooks/useDeviceLayout';

// Wraps a screen so that on tablets and unfolded foldables its content stays a
// readable column in the middle instead of stretching across the whole display.
// On phones the column is as wide as the screen, so nothing changes there.
export function withReadableWidth(Screen, maxWidth = READABLE_MAX_WIDTH) {
  function ReadableWidthScreen(props) {
    return (
      <View style={styles.outer}>
        <View style={[styles.inner, { maxWidth }]}>
          <Screen {...props} />
        </View>
      </View>
    );
  }

  ReadableWidthScreen.displayName = `ReadableWidth(${Screen.displayName || Screen.name || 'Screen'})`;

  return ReadableWidthScreen;
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
    backgroundColor: colors.gray,
  },
  inner: {
    flex: 1,
    width: '100%',
  },
});
