import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

// The app's icon tile, for example the trip icon on a trip card: a flat
// colour with a white icon and the darker bottom edge of the app's buttons.
const TONES = {
  red: { fill: '#D51E1E', edge: '#A51414' },
  green: { fill: '#10B981', edge: '#047857' },
};

export default function IconTile({
  icon,
  size = 44,
  iconSize,
  tone = 'red',
  style,
}) {
  const colors = TONES[tone] || TONES.red;

  return (
    <View
      style={[
        styles.tile,
        {
          width: size,
          height: size,
          borderRadius: Math.round(size * 0.3),
          backgroundColor: colors.fill,
          borderBottomColor: colors.edge,
        },
        style,
      ]}
    >
      <Ionicons
        name={icon}
        size={iconSize || Math.round(size * 0.46)}
        color="#FFFFFF"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderBottomWidth: 3,
  },
});
