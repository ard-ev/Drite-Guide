const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');

const root = path.dirname(require.resolve('../package.json'));
const compile = (file) => babel.transformSync(
  fs.readFileSync(path.join(root, file), 'utf8'),
  {
    filename: file,
    babelrc: false,
    configFile: false,
    plugins: ['@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'],
  }
).code;

const layoutModule = { exports: {} };
vm.runInNewContext(compile('src/navigation/tabBarLayout.js'), {
  module: layoutModule, exports: layoutModule.exports,
});
const navigatorSource = compile('src/navigation/TabNavigator.js');

const deviceLayoutModule = { exports: {} };
vm.runInNewContext(compile('src/hooks/useDeviceLayout.js'), {
  module: deviceLayoutModule,
  exports: deviceLayoutModule.exports,
  require: (name) => {
    if (name === 'react') return { useMemo: (fn) => fn() };
    if (name === 'react-native') return { useWindowDimensions: () => ({ width: 390, height: 844 }) };
    if (name === 'react-native-safe-area-context') return { useSafeAreaInsets: () => ({ left: 0, right: 0 }) };
    throw new Error(`Unexpected layout import: ${name}`);
  },
});
const { getDeviceLayout, getGridColumns } = deviceLayoutModule.exports;

// Menu bar position for real devices (window size in points / dp).
const DEVICES = [
  ['iPhone 16 Pro', 402, 874, 'bottom'],
  ['iPhone 16 Pro Max', 440, 956, 'bottom'],
  ['iPhone Duo folded (outer display)', 466, 678, 'right'],
  ['iPhone Duo unfolded landscape', 890, 626, 'left'],
  ['iPhone Duo unfolded portrait', 626, 890, 'bottom'],
  ['iPad Air 11 portrait', 820, 1180, 'bottom'],
  ['iPad Air 11 landscape', 1180, 820, 'left'],
  ['iPad Pro 13 landscape', 1376, 1032, 'left'],
  ['Android phone', 412, 915, 'bottom'],
  ['Pixel Fold folded', 411, 797, 'bottom'],
  ['Galaxy Z Fold unfolded portrait', 673, 841, 'bottom'],
  ['Galaxy Z Fold unfolded landscape', 841, 673, 'left'],
  ['Android tablet landscape', 1280, 800, 'left'],
  ['Android tablet portrait', 800, 1280, 'bottom'],
];
for (const [device, width, height, expected] of DEVICES) {
  const layout = getDeviceLayout(width, height);
  assert.equal(layout.menuPosition, expected, `${device}: menu bar should be ${expected}`);
  assert.equal(layout.contentWidth + layout.railWidth, width, `${device}: content and menu bar fill the width`);
  assert.equal(layout.isWide, width >= 600, `${device}: wide flag`);
}
assert.equal(getDeviceLayout(890, 626).splitView, true, 'Unfolded landscape shows list and map side by side');
assert.equal(getDeviceLayout(626, 890).splitView, false, 'Portrait keeps one column');
assert.equal(getGridColumns(374), 2);
assert.equal(getGridColumns(626), 3);
assert.equal(getGridColumns(1100), 4);

// Execute the actual navigator configuration with platform/inset fixtures.
// This checks wiring and geometry; it is not a native Android renderer.
function renderNavigator(platform, bottomInset, layout = getDeviceLayout(390, 844)) {
  const module = { exports: {} };
  const requireMock = (name) => {
    if (name === 'react') {
      return { createElement: (type, props, ...children) => ({ type, props: props || {}, children }) };
    }
    if (name === 'react-native') return { Platform: { OS: platform } };
    if (name === '@react-navigation/bottom-tabs') {
      return { createBottomTabNavigator: () => ({ Navigator: 'Navigator', Screen: 'Screen' }) };
    }
    if (name === '@react-navigation/native') return { CommonActions: {} };
    if (name === '@expo/vector-icons') return { Ionicons: 'Icon' };
    if (name === 'react-native-safe-area-context') {
      return {
        SafeAreaView: 'SafeAreaView',
        useSafeAreaInsets: () => ({ top: 24, bottom: bottomInset, left: 0, right: 0 }),
      };
    }
    if (name === '../context/TranslationContext') return { useTranslation: () => ({ t: (key) => key }) };
    if (name === '../context/AuthContext') return { useAuth: () => ({ tripInvites: [] }) };
    if (name === '../theme/colors') return { primary: '#d51e1e' };
    if (name === './tabBarLayout') return layoutModule.exports;
    if (name === './SideTabBar') return 'SideTabBar';
    if (name === '../hooks/useDeviceLayout') return () => layout;
    if (/StackNavigator$/.test(name)) return () => null;
    throw new Error(`Unexpected navigator import: ${name}`);
  };
  vm.runInNewContext(navigatorSource, { module, exports: module.exports, require: requireMock });
  const wrapper = module.exports.default();
  const navigator = wrapper.children.find((child) => child?.type === 'Navigator');
  assert.ok(navigator, 'The main navigator must remain within the safe-area boundary');
  return { wrapper, navigator };
}

for (const bottomInset of [0, 24, 48, 80]) {
  const { wrapper, navigator } = renderNavigator('android', bottomInset);
  assert.deepEqual(Array.from(wrapper.props.edges), ['left', 'right']);
  assert.deepEqual({ ...navigator.props.safeAreaInsets }, { left: 0, right: 0 },
    'The outer Android safe-area boundary must not add horizontal insets twice');
  for (const routeName of ['Home', 'Explore', 'Saved', 'Account']) {
    const { tabBarStyle: style } = navigator.props.screenOptions({ route: { name: routeName } });
    assert.notEqual(style.position, 'absolute', 'Android scenes must reserve menu space automatically');
    assert.ok(style.paddingBottom >= bottomInset + 12, 'Labels need a buffer above the Android system navigation');
    assert.equal(style.height - bottomInset, 80, 'Material 3 navigation bar is 80dp above the system bar');
    assert.ok(style.height - style.paddingBottom - style.paddingTop >= 48,
      'System bars must not shrink the icon/label touch area');
    for (const screenHeight of [640, 800, 960]) {
      const sceneBottom = screenHeight - style.height;
      const menuContentBottom = screenHeight - style.paddingBottom;
      const systemNavigationTop = screenHeight - bottomInset;
      assert.ok(sceneBottom + 48 <= menuContentBottom,
        'The menu needs room for a 48px touch target below the scene');
      assert.ok(menuContentBottom <= systemNavigationTop,
        'Gesture and three-button system navigation must not cover menu controls');
    }
  }
}

for (const platform of ['ios', 'web']) {
  for (const bottomInset of [0, 24, 34, 48, 80]) {
    const { wrapper, navigator } = renderNavigator(platform, bottomInset);
    assert.deepEqual(Array.from(wrapper.props.edges), [], 'No new outer iOS/web buffer');
    assert.equal(navigator.props.safeAreaInsets, undefined, 'Preserve iOS/web navigator inset handling');
    const { tabBarStyle: style } = navigator.props.screenOptions({ route: { name: 'Home' } });
    assert.deepEqual(
      Object.fromEntries(['position', 'left', 'right', 'bottom', 'height', 'paddingBottom'].map((key) => [key, style[key]])),
      { position: 'absolute', left: 0, right: 0, bottom: 0, height: 80, paddingBottom: 10 },
      'iOS/web menu placement and spacing must remain unchanged',
    );
  }
}

for (const [width, height, side] of [[890, 626, 'left'], [466, 678, 'right']]) {
  for (const platform of ['ios', 'android']) {
    const { navigator } = renderNavigator(platform, 24, getDeviceLayout(width, height));
    assert.equal(typeof navigator.props.tabBar, 'function', 'Side menu bar uses the custom rail');
    const rail = navigator.props.tabBar({ state: {}, descriptors: {}, navigation: {} });
    assert.equal(rail.props.side, side);
    const options = navigator.props.screenOptions({ route: { name: 'Home' } });
    assert.equal(options.tabBarPosition, side);
  }
}
for (const platform of ['ios', 'android']) {
  const { navigator } = renderNavigator(platform, 24, getDeviceLayout(820, 1180));
  assert.equal(navigator.props.tabBar, undefined, 'Portrait tablets keep the standard bottom bar');
  assert.equal(navigator.props.screenOptions({ route: { name: 'Home' } }).tabBarPosition, 'bottom');
}

console.log('PASS: menu bar position for phones, iPhone Duo, iPad, Android tablets and foldables');
console.log('PASS: navigator configuration for all four tabs; Android gesture/three-button inset geometry; unchanged iOS/web menu');
