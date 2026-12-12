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
const MIDDLE_RAY = 3;

// A short sunrise: the sun dips behind the lettering, rises with a little
// overshoot and its rays spring out from the middle ray outwards. About
// 0.7 s; it plays while the app loads, so the app is not held up by it. If
// the app is still loading afterwards, a wave of light runs over the rays
// until it is ready.
const DIP_MS = 130;
const RISE_MS = 380;
const RAY_DELAY_MS = 80;
const RAY_STAGGER_MS = 60;
const RAY_POP_MS = 260;
const WAVE_STAGGER_MS = 45;
const EXIT_MS = 320;

// Overshoot curves (ease-out-back), also used by the web preview.
const POP_EASING = Easing.bezier(0.34, 1.56, 0.64, 1);
const RISE_EASING = Easing.bezier(0.34, 1.35, 0.64, 1);

// Sun bottom (the horizon) inside the logo box: the image is 1024 px and the
// sun stands on y = 522 there. The sun is clipped below it, so it can set
// and rise behind the lettering.
const HORIZON_Y = Math.ceil((523 / 1024) * SPLASH_LOGO_SIZE);
const SUN_DIP = 30;

const timing = (value, toValue, duration, easing, delay = 0) =>
  Animated.timing(value, { toValue, duration, easing, delay, useNativeDriver: true });

export default function SplashScreen({ isReady, onFinish }) {
  const rayIn = useRef(LOGO_RAYS.map(() => new Animated.Value(1))).current;
  const rayPulse = useRef(LOGO_RAYS.map(() => new Animated.Value(0))).current;
  const sunY = useRef(new Animated.Value(0)).current;
  const glow = useRef(new Animated.Value(0)).current;
  const tagline = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const overlayOpacity = useRef(new Animated.Value(1)).current;

  const isReadyRef = useRef(isReady);
  const onFinishRef = useRef(onFinish);
  const busyRef = useRef(true);
  const exitStartedRef = useRef(false);
  const exitRef = useRef(() => {});

  onFinishRef.current = onFinish;

  exitRef.current = () => {
    if (exitStartedRef.current) {
      return;
    }
    exitStartedRef.current = true;

    // The rays shoot out and the sun opens into the app.
    Animated.parallel([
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

    const settle = (next) => ({ finished }) => {
      busyRef.current = false;
      if (!finished || !isMounted) {
        return;
      }
      if (isReadyRef.current) {
        exitRef.current();
      } else {
        next();
      }
    };

    const playWave = () => {
      if (!isMounted || exitStartedRef.current) {
        return;
      }
      busyRef.current = true;

      Animated.stagger(
        WAVE_STAGGER_MS,
        rayPulse.map((pulse) =>
          Animated.sequence([
            timing(pulse, 1, 110, Easing.out(Easing.quad)),
            timing(pulse, 0, 150, Easing.inOut(Easing.quad)),
          ])
        )
      ).start(settle(playWave));
    };

    const playSunrise = () => {
      busyRef.current = true;

      Animated.sequence([
        // Dip: the rays pull in and the sun sinks behind the lettering.
        Animated.parallel([
          timing(sunY, SUN_DIP, DIP_MS, Easing.in(Easing.quad)),
          ...rayIn.map((ray) => timing(ray, 0, DIP_MS * 0.8, Easing.in(Easing.quad))),
        ]),
        // Rise: the sun comes up, the rays spring out from the middle.
        Animated.parallel([
          timing(sunY, 0, RISE_MS, RISE_EASING),
          timing(glow, 1, RISE_MS + 200, Easing.out(Easing.quad)),
          timing(tagline, 1, 380, Easing.out(Easing.cubic), 160),
          ...rayIn.map((ray, index) =>
            timing(
              ray,
              1,
              RAY_POP_MS,
              POP_EASING,
              RAY_DELAY_MS + Math.abs(index - MIDDLE_RAY) * RAY_STAGGER_MS
            )
          ),
        ]),
      ]).start(settle(playWave));
    };

    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .catch(() => false)
      .then((reduceMotion) => {
        if (!isMounted) {
          return;
        }
        if (reduceMotion) {
          // No movement: show the tagline and leave once the app is ready.
          tagline.setValue(1);
          busyRef.current = false;
          if (isReadyRef.current) exitRef.current();
          return;
        }
        playSunrise();
      });

    return () => {
      isMounted = false;
    };
  }, [glow, rayIn, rayPulse, sunY, tagline]);

  useEffect(() => {
    isReadyRef.current = isReady;

    // Between two waves (or with reduced motion) leave straight away.
    if (isReady && !busyRef.current) {
      exitRef.current();
    }
  }, [isReady]);

  const burstScale = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] });
  const burstOpacity = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const logoScale = burst.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });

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
                outputRange: [0, 0.26, 0, 0],
              }),
              transform: [
                {
                  scale: glow.interpolate({
                    inputRange: [0, 1, 2],
                    outputRange: [0.4, 1.2, 1.8],
                  }),
                },
              ],
            },
          ]}
        />

        {rayIn.map((ray, index) => (
          <Animated.Image
            key={index}
            source={LOGO_RAYS[index]}
            resizeMode="contain"
            style={[
              styles.layer,
              {
                opacity: Animated.multiply(
                  ray.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [0, 1, 1],
                    extrapolate: 'clamp',
                  }),
                  burstOpacity
                ),
                transform: [
                  { scale: ray.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) },
                  {
                    scale: rayPulse[index].interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 1.14],
                    }),
                  },
                  { scale: burstScale },
                ],
              },
            ]}
          />
        ))}

        <View style={styles.sunClip}>
          <Animated.Image
            source={LOGO_SUN}
            resizeMode="contain"
            style={[styles.sun, { transform: [{ translateY: sunY }] }]}
          />
        </View>

        <Image source={LOGO_TEXT} resizeMode="contain" style={styles.layer} />
      </Animated.View>

      <Animated.View
        style={[
          styles.taglineWrap,
          {
            opacity: tagline,
            transform: [
              { translateY: tagline.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
            ],
          },
        ]}
      >
        <Text style={styles.title}>Dritë Guide</Text>
        <Text style={styles.tagline}>Discover Albania with ease</Text>
      </Animated.View>
    </Animated.View>
  );
}

// Sun center inside the logo box (512 / 522 in the 1024 px image).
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
  sunClip: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: SPLASH_LOGO_SIZE,
    height: HORIZON_Y,
    overflow: 'hidden',
  },
  sun: {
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
