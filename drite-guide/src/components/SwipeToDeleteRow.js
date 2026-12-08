import React, { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  LayoutAnimation,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import colors from '../theme/colors';

const ACTION_WIDTH = 96;
const OPEN_THRESHOLD = ACTION_WIDTH * 0.6;
// Past this share of the row width a release deletes right away.
const FULL_SWIPE_SHARE = 0.45;

function isSidewaysDrag(gesture) {
  return Math.abs(gesture.dx) > 10 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.5;
}

function triggerHaptic() {
  if (Platform.OS === 'web') return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
}

// A row that slides left to show a red delete action. A short swipe leaves
// the button open to tap; a long swipe deletes straight away. Vertical
// scrolling is left alone: the row only takes over clearly sideways drags.
export default function SwipeToDeleteRow({
  children,
  onDelete,
  deleteLabel,
  isOpen,
  onOpen,
  onClose,
  style,
  borderRadius = 20,
}) {
  const translateX = useRef(new Animated.Value(0)).current;
  const offsetRef = useRef(0);
  const widthRef = useRef(0);
  const passedFullSwipe = useRef(false);
  const lastPositionRef = useRef(0);
  const isDeletingRef = useRef(false);
  const swipedAtRef = useRef(0);
  const contentRef = useRef(null);

  // In a browser the mouse-up after a swipe still "clicks" the row below,
  // which would open it or close the button again. Swallow that one click.
  useEffect(() => {
    const node = contentRef.current;
    if (Platform.OS !== 'web' || !node?.addEventListener) return undefined;

    const swallowClickAfterSwipe = (event) => {
      if (Date.now() - swipedAtRef.current < 400) {
        event.stopPropagation();
        event.preventDefault();
      }
    };
    node.addEventListener('click', swallowClickAfterSwipe, true);
    return () => node.removeEventListener('click', swallowClickAfterSwipe, true);
  }, []);

  const animateTo = (toValue, callback) => {
    offsetRef.current = toValue;
    Animated.spring(translateX, {
      toValue,
      useNativeDriver: Platform.OS !== 'web',
      bounciness: 0,
      speed: 18,
    }).start(callback);
  };

  const deleteRow = () => {
    if (isDeletingRef.current) return;
    isDeletingRef.current = true;
    offsetRef.current = -(widthRef.current || 400);
    Animated.timing(translateX, {
      toValue: -(widthRef.current || 400),
      duration: 180,
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      onDelete?.();
    });
  };

  // Decides from the last dragged position: far enough deletes, half way
  // (or a quick flick) leaves the button open, otherwise it slides back.
  const settle = (velocityX = 0, totalDx = 0) => {
    swipedAtRef.current = Date.now();
    // The release can carry more distance than the last move event did.
    const position = Math.min(
      lastPositionRef.current,
      Math.min(0, offsetRef.current + totalDx)
    );
    lastPositionRef.current = position;

    if (-position > (widthRef.current || 400) * FULL_SWIPE_SHARE) {
      deleteRow();
      return;
    }

    if (-position > OPEN_THRESHOLD || (velocityX < -0.5 && position < 0)) {
      animateTo(-ACTION_WIDTH);
      onOpen?.();
      return;
    }

    animateTo(0);
    onClose?.();
  };

  // The pan responder is created once; it calls the latest settle through
  // this ref so it always sees the current props.
  const settleRef = useRef(settle);
  settleRef.current = settle;

  // Another row opened, or the list asked all rows to close.
  useEffect(() => {
    if (!isOpen && offsetRef.current !== 0 && !isDeletingRef.current) {
      animateTo(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        // Capture phase: the row's content is usually a button that already
        // holds the touch, so a clear sideways drag has to be taken over.
        onMoveShouldSetPanResponderCapture: (_, gesture) => isSidewaysDrag(gesture),
        onMoveShouldSetPanResponder: (_, gesture) => isSidewaysDrag(gesture),
        onPanResponderGrant: () => {
          translateX.stopAnimation();
          passedFullSwipe.current = false;
          lastPositionRef.current = offsetRef.current;
        },
        onPanResponderMove: (_, gesture) => {
          const next = Math.min(0, offsetRef.current + gesture.dx);
          lastPositionRef.current = next;
          translateX.setValue(next);

          const isPast = -next > (widthRef.current || 400) * FULL_SWIPE_SHARE;
          if (isPast !== passedFullSwipe.current) {
            passedFullSwipe.current = isPast;
            triggerHaptic();
          }
        },
        onPanResponderRelease: (_, gesture) => settleRef.current(gesture.vx, gesture.dx),
        onPanResponderTerminationRequest: () => false,
        // If something else takes the touch, finish from where the row is.
        onPanResponderTerminate: () => settleRef.current(0),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  // The red layer grows with the swipe; the icon moves along with the edge.
  const actionOpacity = translateX.interpolate({
    inputRange: [-ACTION_WIDTH, -12, 0],
    outputRange: [1, 0.4, 0],
    extrapolate: 'clamp',
  });
  const iconScale = translateX.interpolate({
    inputRange: [-ACTION_WIDTH, -24, 0],
    outputRange: [1, 0.7, 0.7],
    extrapolate: 'clamp',
  });

  return (
    <View
      style={[styles.container, { borderRadius }, style]}
      onLayout={(event) => {
        widthRef.current = event.nativeEvent.layout.width;
      }}
    >
      <Animated.View
        style={[styles.actionLayer, { borderRadius, opacity: actionOpacity }]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={styles.actionButton}
          activeOpacity={0.8}
          onPress={deleteRow}
          accessibilityRole="button"
          accessibilityLabel={deleteLabel}
        >
          <Animated.View style={[styles.actionContent, { transform: [{ scale: iconScale }] }]}>
            <Ionicons name="trash-outline" size={22} color="#FFFFFF" />
            <Text style={styles.actionText} numberOfLines={1}>
              {deleteLabel}
            </Text>
          </Animated.View>
        </TouchableOpacity>
      </Animated.View>

      <Animated.View
        ref={contentRef}
        style={{ transform: [{ translateX }] }}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    marginBottom: 10,
    overflow: 'hidden',
  },
  actionLayer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  actionButton: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionContent: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  actionText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
  },
});
