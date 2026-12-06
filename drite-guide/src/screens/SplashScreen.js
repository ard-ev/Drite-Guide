import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Image, StyleSheet, Text } from 'react-native';
import colors from '../theme/colors';

// Same image, size and color as the native splash (app.json), so the hand-off
// from the native splash to this overlay is seamless.
export const SPLASH_LOGO_SIZE = 220;

export default function SplashScreen({ isReady, onFinish }) {
  const logoScale = useRef(new Animated.Value(1)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.timing(taglineOpacity, {
      toValue: 1,
      duration: 350,
      delay: 120,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [taglineOpacity]);

  useEffect(() => {
    if (!isReady) {
      return;
    }

    Animated.parallel([
      Animated.timing(logoScale, {
        toValue: 1.12,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(overlayOpacity, {
        toValue: 0,
        duration: 320,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) {
        onFinish?.();
      }
    });
  }, [isReady, logoScale, overlayOpacity, onFinish]);

  return (
    <Animated.View
      pointerEvents={isReady ? 'none' : 'auto'}
      style={[styles.container, { opacity: overlayOpacity }]}
    >
      <Animated.View style={{ transform: [{ scale: logoScale }] }}>
        <Image
          source={require('../../assets/splash-logo.png')}
          style={styles.logo}
          resizeMode="contain"
        />
      </Animated.View>

      <Animated.View style={[styles.taglineWrap, { opacity: taglineOpacity }]}>
        <Text style={styles.title}>Dritë Guide</Text>
        <Text style={styles.tagline}>Discover Albania with ease</Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1000,
    elevation: 1000,
  },
  logo: {
    width: SPLASH_LOGO_SIZE,
    height: SPLASH_LOGO_SIZE,
  },
  taglineWrap: {
    position: 'absolute',
    bottom: '22%',
    alignItems: 'center',
  },
  title: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  tagline: {
    marginTop: 6,
    color: 'rgba(255,255,255,0.85)',
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
});
