// Logic behind the home screen's "Place of the day" banner and the hero
// carousel it sits in. Kept free of React so it can be tested on its own.

export const HERO_COUNT = 4;

// The local calendar day, e.g. "2026-12-9": the place of the day changes with
// it, at local midnight.
export function getLocalDayKey(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

// FNV-1a: spreads neighbouring days over the whole list, so tomorrow's place
// is not simply the next one in line.
export function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

// Everyone sees the same place on the same day; only places with a photo.
export function pickPlaceOfTheDay(places, dayKey) {
  const candidates = (Array.isArray(places) ? places : [])
    .filter((place) => place?.id && place.image)
    .sort((a, b) => String(a.id).localeCompare(String(b.id)));

  if (candidates.length === 0) return null;
  return candidates[hashString(String(dayKey)) % candidates.length];
}

// Where tapping the banner leads.
export function getPlaceOfTheDayRoute(place) {
  return ['PlaceDetails', { placeId: place.id, place }];
}

// "Restaurants · Tirana"; leaves out what is missing.
export function getPlaceOfTheDayMeta(categoryLabel, cityName) {
  return [categoryLabel, cityName].filter(Boolean).join(' · ');
}

// Auto-slide: the next position to scroll to (animated) and the dot to show.
// From the last card it goes on to the copy of the first card (position
// HERO_COUNT), which looks like a normal swipe; getHeroScrollState then jumps
// back to the real first card.
export function getNextHeroStep(activeIndex, heroCount = HERO_COUNT) {
  const scrollToPosition = activeIndex + 1;
  return { scrollToPosition, nextIndex: scrollToPosition % heroCount };
}

// While the carousel scrolls: which dot is active, and whether it has reached
// the copy of the first card and must jump (without animation) to x = 0.
export function getHeroScrollState(offsetX, heroWidth, heroCount = HERO_COUNT) {
  if (!(heroWidth > 0)) return { index: 0, resetToStart: false };

  const position = Math.max(0, Math.min(Math.round(offsetX / heroWidth), heroCount));
  return {
    index: position % heroCount,
    resetToStart: offsetX >= heroCount * heroWidth - 1,
  };
}
