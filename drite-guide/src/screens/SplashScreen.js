import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import colors from '../theme/colors';

// Same image, size and color as the native splash (app.json), so the hand-off
// from the native splash to this overlay is seamless. The logo is drawn from
// layers (assets/splash/) that together are exactly assets/splash-logo.png:
// the "Dritë" lettering, the sun and its seven rays, left to right.
export const SPLASH_LOGO_SIZE = 220;

const LOGO_TEXT = require('../../assets/splash/text.png');
const LOGO_SUN = require('../../assets/splash/sun.png');
const LOGO_RAYS = [
  require('../../assets/splash/ray-0.png'),
  require('../../assets/splash/ray-1.png'),
  require('../../assets/splash/ray-2.png'),
  require('../../assets/splash/ray-3.png'),
  require('../../assets/splash/ray-4.png'),
  require('../../assets/splash/ray-5.png'),
  require('../../assets/splash/ray-6.png'),
];

// One wave of light across the rays takes about half a second. The splash
// never waits for the app because of it: it plays while the app loads, and
// the splash leaves after the wave that is running when the app is ready.
const RAY_STAGGER_MS = 45;
const RAY_OUT_MS = 110;
const RAY_BACK_MS = 150;
const EXIT_MS = 320;

const timing = (value, toValue, duration, easing, delay = 0) =>
  Animated.timing(value, { toValue, duration, easing, delay, useNativeDriver: true });

export default function SplashScreen({ isReady, onFinish }) {
  const rays = useRef(LOGO_RAYS.map(() => new Animated.Value(0))).current;
  const burst = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const taglineOpacity = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  const isReadyRef = useRef(isReady);
  const onFinishRef = useRef(onFinish);
  const waveRunningRef = useRef(false);
  const exitStartedRef = useRef(false);
  const reduceMotionRef = useRef(false);
  const exitRef = useRef(() => {});

  onFinishRef.current = onFinish;

  exitRef.current = () => {
    if (exitStartedRef.current) {
      return;
    }
    exitStartedRef.current = true;

    Animated.parallel([
      // The rays shoot out and the sun opens into the app.
      timing(burst, 1, EXIT_MS, Easing.out(Easing.cubic)),
      timing(glow, 2, EXIT_MS, Easing.out(Easing.quad)),
      timing(overlayOpacity, 0, EXIT_MS, Easing.out(Easing.quad)),
    ]).start(({ finished }) => {
      if (finished) {
        onFinishRef.current?.();
      }
    });
  };

  useEffect(() => {
    let isMounted = true;

    const playWave = (isFirst) => {
      if (!isMounted || exitStartedRef.current) {
        return;
      }
      if (reduceMotionRef.current) {
        if (isReadyRef.current) exitRef.current();
        return;
      }

      waveRunningRef.current = true;

      const wave = Animated.stagger(
        RAY_STAGGER_MS,
        rays.map((ray) =>
          Animated.sequence([
            timing(ray, 1, RAY_OUT_MS, Easing.out(Easing.quad)),
            timing(ray, 0, RAY_BACK_MS, Easing.inOut(Easing.quad)),
          ])
        )
      );

      Animated.parallel(
        isFirst ? [wave, timing(glow, 1, 520, Easing.out(Easing.quad))] : [wave]
      ).start(({ finished }) => {
        waveRunningRef.current = false;
        if (!finished || !isMounted) {
          return;
        }
        if (isReadyRef.current) {
          exitRef.current();
        } else {
          playWave(false);
        }
      });
    };

    timing(taglineOpacity, 1, 350, Easing.out(Easing.quad), 120).start();

    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .catch(() => false)
      .then((reduceMotion) => {
        reduceMotionRef.current = !!reduceMotion;
        playWave(true);
      });

    return () => {
      isMounted = false;
    };
  }, [glow, rays, taglineOpacity]);

  useEffect(() => {
    isReadyRef.current = isReady;

    // Between two waves (or with reduced motion) leave straight away.
    if (isReady && !waveRunningRef.current) {
      exitRef.current();
    }
  }, [isReady]);

  const burstScale = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 1.5] });
  const burstOpacity = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const logoScale = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

  return (
    <Animated.View
      pointerEvents={isReady ? 'none' : 'auto'}
      style={[styles.container, { opacity: overlayOpacity }]}
    >
      <Animated.View style={[styles.logo, { transform: [{ scale: logoScale }] }]}>
        <Animated.View
          style={[
            styles.glow,
            {
              opacity: glow.interpolate({
                inputRange: [0, 0.5, 1, 2],
                outputRange: [0, 0.22, 0, 0],
              }),
              transform: [
                {
                  scale: glow.interpolate({
                    inputRange: [0, 1, 2],
                    outputRange: [0.6, 1.1, 1.7],
                  }),
                },
              ],
            },
          ]}
        />

        {rays.map((ray, index) => (
          <Animated.Image
            key={index}
            source={LOGO_RAYS[index]}
            resizeMode="contain"
            style={[
              styles.layer,
              {
                opacity: burstOpacity,
                transform: [
                  { scale: ray.interpolate({ inputRange: [0, 1], outputRange: [1, 1.16] }) },
                  { scale: burstScale },
                ],
              },
            ]}
          />
        ))}

        <Image source={LOGO_SUN} resizeMode="contain" style={styles.layer} />
        <Image source={LOGO_TEXT} resizeMode="contain" style={styles.layer} />
      </Animated.View>

      <Animated.View style={[styles.taglineWrap, { opacity: taglineOpacity }]}>
        <Text style={styles.title}>Dritë Guide</Text>
        <Text style={styles.tagline}>Discover Albania with ease</Text>
      </Animated.View>
    </Animated.View>
  );
}

// Sun center inside the logo box (the image is 1024 px, the sun sits at
// 512 / 522 there).
const SUN_CENTER_Y = (522 / 1024) * SPLASH_LOGO_SIZE;
const GLOW_SIZE = SPLASH_LOGO_SIZE * 0.55;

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
  layer: {
    ...StyleSheet.absoluteFillObject,
    width: SPLASH_LOGO_SIZE,
    height: SPLASH_LOGO_SIZE,
  },
  glow: {
    position: 'absolute',
    width: GLOW_SIZE,
    height: GLOW_SIZE,
    borderRadius: GLOW_SIZE / 2,
    left: (SPLASH_LOGO_SIZE - GLOW_SIZE) / 2,
    top: SUN_CENTER_Y - GLOW_SIZE / 2,
    backgroundColor: '#FFE9A8',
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
