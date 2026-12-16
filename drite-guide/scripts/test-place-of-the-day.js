// Tests for the home screen's "Place of the day" banner and the looping hero
// carousel. Run: npm run test:place-of-the-day
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/core');
const React = require('react');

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

const load = (file, mocks = {}) => {
  const module = { exports: {} };
  vm.runInNewContext(compile(file), {
    module,
    exports: module.exports,
    Math,
    String,
    Array,
    require: (name) => {
      if (name in mocks) return mocks[name];
      throw new Error(`${file}: unexpected import ${name}`);
    },
  });
  return module.exports;
};

const logic = load('src/utils/placeOfTheDay.js');
const { translate, SUPPORTED_LANGUAGE_CODES } = load('src/i18n/translations.js');
const Banner = load('src/components/PlaceOfTheDayBanner.js', {
  react: React,
  'react-native': {
    StyleSheet: { create: (styles) => styles },
    Text: 'Text',
    TouchableOpacity: 'TouchableOpacity',
    View: 'View',
  },
  '@expo/vector-icons': { Ionicons: 'Ionicons' },
  'expo-linear-gradient': { LinearGradient: 'LinearGradient' },
  '../theme/colors': { default: { white: '#FFFFFF', primary: '#d51e1e' } },
  './FastImage': { default: 'FastImage' },
  '../utils/placeMeta': { getImageSource: (image) => ({ uri: image }) },
}).default;

const results = [];
const test = (name, fn) => {
  try {
    fn();
    results.push([true, name]);
  } catch (error) {
    results.push([false, name, error]);
  }
};

const makePlaces = (count, start = 1) =>
  Array.from({ length: count }, (_, i) => ({
    id: `place-${String(start + i).padStart(3, '0')}`,
    name: `Place ${start + i}`,
    image: `https://example.com/${start + i}.jpg`,
  }));
const dayKeyAt = (year, month, day, hour = 12, minute = 0) =>
  logic.getLocalDayKey(new Date(year, month - 1, day, hour, minute));
const daysFrom = (count, year = 2026, month = 1, day = 1) =>
  Array.from({ length: count }, (_, i) => dayKeyAt(year, month, day + i));

// Walks a rendered element tree: all texts and the first button.
const collect = (node, out = { texts: [], buttons: [] }) => {
  if (node == null || typeof node === 'boolean') return out;
  if (typeof node === 'string' || typeof node === 'number') {
    out.texts.push(String(node));
    return out;
  }
  if (Array.isArray(node)) {
    node.forEach((child) => collect(child, out));
    return out;
  }
  if (node.type === 'TouchableOpacity') out.buttons.push(node.props);
  collect(node.props?.children, out);
  return out;
};
const textOf = (out) => out.texts.join('');
// Objects made inside the vm sandbox have another prototype: compare values.
const plain = (value) => JSON.parse(JSON.stringify(value));

// 1. Same date → same place.
test('1. the same day always gives the same place', () => {
  const places = makePlaces(40);
  const key = dayKeyAt(2026, 12, 16);
  const first = logic.pickPlaceOfTheDay(places, key);
  for (let i = 0; i < 20; i += 1) {
    assert.equal(logic.pickPlaceOfTheDay(places, key).id, first.id);
  }
  // Morning and late evening are the same day.
  assert.equal(dayKeyAt(2026, 12, 16, 0, 0), dayKeyAt(2026, 12, 16, 23, 59));
  // The order the list arrives in does not matter.
  assert.equal(logic.pickPlaceOfTheDay([...places].reverse(), key).id, first.id);
});

// 2. The place changes from day to day, at local midnight.
test('2. the place changes at local midnight and differs on most days', () => {
  const beforeMidnight = logic.getLocalDayKey(new Date(2026, 11, 16, 23, 59, 59));
  const afterMidnight = logic.getLocalDayKey(new Date(2026, 11, 17, 0, 0, 0));
  assert.notEqual(beforeMidnight, afterMidnight);
  assert.equal(logic.getLocalDayKey(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
  assert.equal(logic.getLocalDayKey(new Date(2027, 0, 1, 0, 0)), '2027-1-1');

  const places = makePlaces(40);
  const days = daysFrom(365);
  let changes = 0;
  for (let i = 1; i < days.length; i += 1) {
    if (logic.pickPlaceOfTheDay(places, days[i]).id !== logic.pickPlaceOfTheDay(places, days[i - 1]).id) {
      changes += 1;
    }
  }
  // With 40 places a repeat on the next day is rare (about 1 in 40).
  assert.ok(changes >= 350, `place changed on only ${changes} of 364 days`);
});

// 3. Over many days every place with a photo comes up; places without never.
test('3. every place with a photo is picked over time, none without one', () => {
  const withPhoto = makePlaces(30);
  const withoutPhoto = [
    { id: 'no-photo-1', name: 'No photo', image: null },
    { id: 'no-photo-2', name: 'Empty photo', image: '' },
    { id: null, name: 'No id', image: 'https://example.com/x.jpg' },
    null,
  ];
  const seen = new Set();
  for (const key of daysFrom(1000)) {
    const place = logic.pickPlaceOfTheDay([...withPhoto, ...withoutPhoto], key);
    assert.ok(place.image, `${key}: picked a place without a photo`);
    seen.add(place.id);
  }
  assert.equal(seen.size, withPhoto.length, `only ${seen.size} of ${withPhoto.length} places came up`);
});

// 4. New places join the rotation without errors.
test('4. new places join the rotation without errors', () => {
  const places = makePlaces(10);
  const grown = [...places, ...makePlaces(10, 11)];
  const seen = new Set();
  for (const key of daysFrom(500)) {
    const place = logic.pickPlaceOfTheDay(grown, key);
    assert.ok(grown.includes(place));
    seen.add(place.id);
  }
  assert.ok(makePlaces(10, 11).every((place) => seen.has(place.id)), 'a new place never came up');
  // Places with number ids work too.
  assert.ok(logic.pickPlaceOfTheDay([{ id: 7, image: 'a.jpg' }, { id: 12, image: 'b.jpg' }], '2026-12-16'));
});

// 5. Nothing to show → no place, and the banner renders nothing.
test('5. empty list or no photos: no place, banner renders nothing', () => {
  assert.equal(logic.pickPlaceOfTheDay([], '2026-12-16'), null);
  assert.equal(logic.pickPlaceOfTheDay(undefined, '2026-12-16'), null);
  assert.equal(logic.pickPlaceOfTheDay(null, '2026-12-16'), null);
  assert.equal(logic.pickPlaceOfTheDay([{ id: 'a', image: '' }, { id: 'b' }], '2026-12-16'), null);
  assert.equal(Banner({ place: null, t: (key) => key }), null);
});

// 6. The banner shows name, category · city, rating and its labels in all six languages.
test('6. banner shows name, category · city, rating and labels in 6 languages', () => {
  const place = { id: 'p1', name: 'Tradita Geg & Tosk', image: 'x.jpg', rating: 4.4 };
  const meta = logic.getPlaceOfTheDayMeta('Restaurants', 'Shkodër');
  assert.equal(meta, 'Restaurants · Shkodër');
  assert.equal(logic.getPlaceOfTheDayMeta('Restaurants', undefined), 'Restaurants');
  assert.equal(logic.getPlaceOfTheDayMeta('', 'Tirana'), 'Tirana');

  const eyebrows = new Set();
  for (const language of SUPPORTED_LANGUAGE_CODES) {
    const t = (key, params) => translate(language, key, params);
    const eyebrow = t('home.dailyPlaceEyebrow');
    const button = t('home.dailyPlaceButton');
    assert.ok(eyebrow && eyebrow !== 'home.dailyPlaceEyebrow', `${language}: label missing`);
    assert.ok(button && button !== 'home.dailyPlaceButton', `${language}: button text missing`);
    eyebrows.add(eyebrow);

    const out = collect(Banner({ place, meta, photo: 'x.jpg', t }));
    const text = textOf(out);
    for (const expected of [place.name, meta, '4.4', eyebrow, button]) {
      assert.ok(text.includes(expected), `${language}: "${expected}" not shown`);
    }
    assert.equal(out.buttons[0].accessibilityLabel, `${eyebrow}: ${place.name}`);
  }
  assert.equal(eyebrows.size, 6, 'each language has its own label');

  // No rating → no rating chip; no meta → no meta line.
  const bare = textOf(collect(Banner({ place: { ...place, rating: 0 }, meta: '', t: (k) => k })));
  assert.ok(!bare.includes('0.0'));
  assert.ok(bare.includes(place.name));
});

// 7. Tapping opens the place details of that place.
test('7. tapping the banner opens PlaceDetails with the right placeId', () => {
  const place = logic.pickPlaceOfTheDay(makePlaces(12), '2026-12-16');
  const calls = [];
  const navigation = { navigate: (...args) => calls.push(args) };
  const out = collect(Banner({
    place,
    meta: '',
    t: (key) => key,
    onPress: () => navigation.navigate(...logic.getPlaceOfTheDayRoute(place)),
  }));
  assert.equal(out.buttons.length, 1, 'the whole card is one button');
  out.buttons[0].onPress();
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], 'PlaceDetails');
  assert.equal(calls[0][1].placeId, place.id);
  assert.equal(calls[0][1].place, place);
});

// 8. Four banners; auto-slide goes 0 → 1 → 2 → 3 → 0.
test('8. HERO_COUNT is 4 and the auto-slide goes to index 3, then back to 0', () => {
  assert.equal(logic.HERO_COUNT, 4);
  let index = 0;
  const seen = [index];
  for (let i = 0; i < 8; i += 1) {
    index = logic.getNextHeroStep(index).nextIndex;
    seen.push(index);
  }
  assert.deepEqual(seen, [0, 1, 2, 3, 0, 1, 2, 3, 0]);
});

// 9. Loop: from the last banner it slides on (to the copy of the first) and
// then jumps back to x = 0 without animation; the dots never show a 5th state.
test('9. from banner 4 it slides on to the first-card copy, then resets to x = 0', () => {
  const width = 335;
  assert.deepEqual(plain(logic.getNextHeroStep(3)), { scrollToPosition: 4, nextIndex: 0 });
  assert.deepEqual(plain(logic.getNextHeroStep(2)), { scrollToPosition: 3, nextIndex: 3 });

  // Arriving on the copy: dot 1 and a jump to the start.
  assert.deepEqual(plain(logic.getHeroScrollState(4 * width, width)), { index: 0, resetToStart: true });
  // On the real cards: no jump.
  for (let card = 0; card < 4; card += 1) {
    assert.deepEqual(plain(logic.getHeroScrollState(card * width, width)), { index: card, resetToStart: false });
  }
  // Half way from card 4 to the copy, the dot already moves to 1 but no jump yet.
  assert.deepEqual(plain(logic.getHeroScrollState(3.6 * width, width)), { index: 0, resetToStart: false });
  // Never a 5th dot, wherever the scroll lands.
  for (let x = -50; x <= 5 * width; x += 17) {
    const { index } = logic.getHeroScrollState(x, width);
    assert.ok(index >= 0 && index < 4, `x=${x}: dot ${index}`);
  }
  // No width yet (first layout): nothing breaks.
  assert.deepEqual(plain(logic.getHeroScrollState(100, 0)), { index: 0, resetToStart: false });
});

// The home screen uses this logic and keeps the copy of the first card.
test('10. HomeScreen uses the tested logic and renders the loop copy', () => {
  const source = fs.readFileSync(path.join(root, 'src/screens/HomeScreen.js'), 'utf8');
  for (const name of ['pickPlaceOfTheDay', 'getNextHeroStep', 'getHeroScrollState', 'getPlaceOfTheDayRoute', 'PlaceOfTheDayBanner']) {
    assert.ok(source.includes(name), `HomeScreen does not use ${name}`);
  }
  assert.ok(/scrollTo\(\{ x: 0, animated: false \}\)/.test(source), 'reset to x = 0 must not animate');
  assert.ok(source.includes('{introHeroCard}'), 'copy of the first card is missing');
});

let failed = 0;
for (const [ok, name, error] of results) {
  console.log(`${ok ? 'PASS' : 'FAIL'}: ${name}`);
  if (!ok) {
    failed += 1;
    console.log(`      ${error.message}`);
  }
}
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
