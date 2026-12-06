// Material 3 navigation bar: an 80dp container (icon + label), placed above the
// Android system navigation (gesture handle ~24dp, three-button bar 48dp).
export const ANDROID_TAB_BAR = {
  containerHeight: 80,
  paddingTop: 10,
  // Space between the labels and the system navigation bar.
  bottomBuffer: 12,
};

// Keep the tappable menu area stable; reserve system controls below its labels.
export function getTabBarLayout(platform, bottomInset = 0) {
  if (platform !== 'android') {
    return { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, paddingTop: 6, paddingBottom: 10 };
  }

  const systemNavigationHeight = Math.max(0, Math.round(bottomInset || 0));
  const paddingBottom = systemNavigationHeight + ANDROID_TAB_BAR.bottomBuffer;

  return {
    height: ANDROID_TAB_BAR.containerHeight + systemNavigationHeight,
    paddingTop: ANDROID_TAB_BAR.paddingTop,
    paddingBottom,
  };
}
