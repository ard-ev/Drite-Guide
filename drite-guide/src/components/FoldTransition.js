import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, AppState, Easing, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import colors from '../theme/colors';

// From this shortest side on, a window counts as "open" (unfolded foldable or
// tablet). The iPhone Duo outer display (466 x 678) stays below it, the inner
// display (951 x 669) is above it.
const OPEN_MIN_SIDE = 600;

const UNFOLD_MS = 620;
const FOLD_MS = 380;
const REDUCED_MS = 200;

export function getFoldState(width, height) {
  return Math.min(Number(width) || 0, Number(height) || 0) >= OPEN_MIN_SIDE ? 'open' : 'folded';
}

// Which animation to play when the window changes from one size to another.
export function getFoldTransition(previousState, nextState) {
  if (!previousState || previousState === nextState) return null;
  return nextState === 'open' ? 'unfold' : 'fold';
}

const useNativeDriver = Platform.OS !== 'web';

// Plays a short animation when a foldable such as the iPhone Duo is opened or
// closed. Unfolding: two panels part from the hinge in the middle like a book
// opening while the app grows into the large screen. Folding: the app settles
// into the small screen with a soft zoom. With Reduce Motion only a short
// fade is shown.
export default function FoldTransition({ children }) {
  const { width, height } = useWindowDimensions();
  const foldState = getFoldState(width, height);

  const previousStateRef = useRef(foldState);
  const reduceMotionRef = useRef(false);
  const [progress] = useState(() => new Animated.Value(1));
  const [activeTransition, setActiveTransition] = useState(null);

  useEffect(() => {
    let isMounted = true;
    Promise.resolve(AccessibilityInfo.isReduceMotionEnabled?.())
      .then((enabled) => {
        if (isMounted) reduceMotionRef.current = Boolean(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      reduceMotionRef.current = Boolean(enabled);
    });
    return () => {
      isMounted = false;
      subscription?.remove?.();
    };
  }, []);

  useEffect(() => {
    const transition = getFoldTransition(previousStateRef.current, foldState);
    previousStateRef.current = foldState;
    if (!transition) return undefined;

    const kind = reduceMotionRef.current ? 'reduced' : transition;
    setActiveTransition(kind);
    progress.stopAnimation();
    progress.setValue(0);

    const animation = kind === 'unfold'
      ? Animated.timing(progress, {
        toValue: 1,
        duration: UNFOLD_MS,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver,
      })
      : Animated.timing(progress, {
        toValue: 1,
        duration: kind === 'fold' ? FOLD_MS : REDUCED_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver,
      });

    const start = () => {
      animation.start(({ finished }) => {
        if (finished) setActiveTransition(null);
      });
    };

    // While the system switches displays it can pause the app. The
    // animation then waits in its start position until the app is active
    // again, so it plays on the screen people look at, not on a dark one.
    let subscription = null;
    if (AppState.currentState === 'active') {
      start();
    } else {
      subscription = AppState.addEventListener('change', (state) => {
        if (state !== 'active') return;
        subscription?.remove();
        subscription = null;
        start();
      });
    }

    return () => {
      subscription?.remove();
      animation.stop();
    };
  }, [foldState, progress]);

  let contentStyle = null;
  if (activeTransition === 'unfold') {
    contentStyle = {
      opacity: progress.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0.2, 0.85, 1] }),
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) }],
    };
  } else if (activeTransition === 'fold') {
    contentStyle = {
      opacity: progress.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
      transform: [{ scale: progress.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1] }) }],
    };
  } else if (activeTransition === 'reduced') {
    contentStyle = { opacity: progress };
  }

  const halfWidth = width / 2;

  return (
    <View style={styles.root}>
      <Animated.View style={[styles.root, contentStyle]}>{children}</Animated.View>

      {activeTransition === 'unfold' ? (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Animated.View
            style={[
              styles.panel,
              { left: 0, width: halfWidth },
              {
                opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.6, 0] }),
                transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, -halfWidth] }) }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.panel,
              { left: halfWidth, width: halfWidth },
              {
                opacity: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0.6, 0] }),
                transform: [{ translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, halfWidth] }) }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.hinge,
              { left: halfWidth - 1 },
              {
                opacity: progress.interpolate({ inputRange: [0, 0.15, 0.55], outputRange: [0, 1, 0] }),
                transform: [{ scaleY: progress.interpolate({ inputRange: [0, 0.4], outputRange: [0.2, 1], extrapolate: 'clamp' }) }],
              },
            ]}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    backgroundColor: '#111114',
  },
  hinge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 2,
    backgroundColor: colors.primary,
  },
});
