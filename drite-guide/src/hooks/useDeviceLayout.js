import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

// Width of the vertical menu bar (navigation rail) on wide and folded screens.
export const RAIL_WIDTH = 92;
// From this width on, a window counts as a tablet / unfolded foldable.
export const WIDE_MIN_WIDTH = 600;
// Text-heavy screens never get wider than this, so lines stay readable.
export const READABLE_MAX_WIDTH = 760;

// One place that decides how the app is laid out for a window size:
// - phones: menu bar at the bottom (unchanged)
// - book-style foldables while folded (wide, short cover screen such as the
//   iPhone Duo outer display): menu bar on the right, buttons low for the thumb
// - tablets and unfolded foldables in landscape: menu bar on the left
// - tablets and unfolded foldables in portrait: menu bar at the bottom
// sideInsets: the system areas at the left and right edge (for example the
// status strip beside the iPhone Duo outer display). Content never uses them.
export function getDeviceLayout(width, height, sideInsets = null) {
  const safeWidth = Math.max(0, Number(width) || 0);
  const safeHeight = Math.max(0, Number(height) || 0);
  const isLandscape = safeWidth > safeHeight;
  const isWide = safeWidth >= WIDE_MIN_WIDTH;

  let menuPosition = 'bottom';

  if (isWide && isLandscape) {
    menuPosition = 'left';
  } else if (!isWide && safeWidth >= 450 && safeHeight > 0 && safeHeight / safeWidth < 1.7) {
    menuPosition = 'right';
  }

  const railWidth = menuPosition === 'bottom' ? 0 : RAIL_WIDTH;
  const insetLeft = Math.max(0, Number(sideInsets?.left) || 0);
  const insetRight = Math.max(0, Number(sideInsets?.right) || 0);
  const contentWidth = Math.max(0, safeWidth - railWidth - insetLeft - insetRight);

  return {
    width: safeWidth,
    height: safeHeight,
    isLandscape,
    isWide,
    isLargeScreen: Math.min(safeWidth, safeHeight) >= WIDE_MIN_WIDTH,
    menuPosition,
    railWidth,
    contentWidth,
    // Enough room to show a list and its detail (e.g. list + map) side by side.
    splitView: isWide && isLandscape && contentWidth >= 700,
  };
}

// Number of columns for card grids at a given content width.
export function getGridColumns(contentWidth) {
  if (contentWidth >= 900) return 4;
  if (contentWidth >= WIDE_MIN_WIDTH) return 3;
  return 2;
}

export default function useDeviceLayout() {
  const { width, height } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();

  return useMemo(
    () => getDeviceLayout(width, height, { left, right }),
    [width, height, left, right]
  );
}
