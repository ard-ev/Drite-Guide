import { useEffect, useMemo, useState } from 'react';
import { Image, Platform } from 'react-native';

// Width / height of every photo measured so far, shared by all screens:
// a photo is only measured once per app start.
const ratioCache = new Map();
const pending = new Map();

const MEASURE_TIMEOUT_MS = 8000;

function measureRatio(uri) {
  if (ratioCache.has(uri)) return Promise.resolve(ratioCache.get(uri));
  if (pending.has(uri)) return pending.get(uri);

  const promise = new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), MEASURE_TIMEOUT_MS);

    // Web: the browser's own image element reports the size as soon as the
    // header is read.
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.Image) {
      const image = new window.Image();
      image.onload = () => {
        clearTimeout(timer);
        resolve(
          image.naturalWidth > 0 && image.naturalHeight > 0
            ? image.naturalWidth / image.naturalHeight
            : null
        );
      };
      image.onerror = () => {
        clearTimeout(timer);
        resolve(null);
      };
      image.src = uri;
      return;
    }

    Image.getSize(
      uri,
      (width, height) => {
        clearTimeout(timer);
        resolve(width > 0 && height > 0 ? width / height : null);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      }
    );
  }).then((ratio) => {
    // A photo that failed to load stays out of the cache, so it is tried
    // again next time (e.g. after the connection came back).
    if (ratio) ratioCache.set(uri, ratio);
    pending.delete(uri);
    return ratio;
  });

  pending.set(uri, promise);
  return promise;
}

function isUsablePhoto(uri) {
  return typeof uri === 'string' && /^https?:\/\//.test(uri) && !/\.svg(\?|$)/i.test(uri);
}

// The place's photos, main picture first, without duplicates or placeholders.
export function getPlacePhotos(place) {
  const seen = new Set();
  return [place?.image, ...(Array.isArray(place?.images) ? place.images : [])]
    .map((uri) => (typeof uri === 'string' ? uri.trim() : uri))
    .filter((uri) => {
      if (!isUsablePhoto(uri) || seen.has(uri)) return false;
      seen.add(uri);
      return true;
    });
}

// Measures the given photos. Returns { ratios, ready }: ratios maps a photo
// to its width / height; ready turns true once all of them are measured (or
// failed / timed out).
export default function useImageRatios(uris) {
  const key = (uris || []).join('|');
  const list = useMemo(() => (key ? key.split('|') : []), [key]);
  // The measured sizes live in state (not read from the module cache while
  // rendering), so the React Compiler re-renders when they arrive.
  const [measured, setMeasured] = useState({ key: null, ratios: {} });

  useEffect(() => {
    let cancelled = false;
    Promise.all(list.map(measureRatio)).then((values) => {
      if (cancelled) return;
      const ratios = {};
      list.forEach((uri, index) => {
        if (values[index]) ratios[uri] = values[index];
      });
      setMeasured({ key, ratios });
    });

    return () => {
      cancelled = true;
    };
  }, [key, list]);

  const ready = measured.key === key;
  return { ratios: ready ? measured.ratios : {}, ready };
}

// How far a photo is from the frame's shape: 0 = same shape.
function fitDistance(ratio, targetRatio) {
  return Math.abs(Math.log(ratio / targetRatio));
}

// The main picture stays when it fits about as well as the best other photo;
// otherwise the photo whose shape is closest to the frame wins.
const MAIN_PICTURE_TOLERANCE = 0.18;

export function pickBestFitPhoto(photos, ratios, targetRatio) {
  if (!photos.length) return null;
  if (!(targetRatio > 0)) return photos[0];

  const measured = photos.filter((uri) => ratios[uri]);
  if (!measured.length) return photos[0];

  const best = measured.reduce((winner, uri) =>
    fitDistance(ratios[uri], targetRatio) < fitDistance(ratios[winner], targetRatio)
      ? uri
      : winner
  );
  const main = photos[0];

  if (
    ratios[main] &&
    fitDistance(ratios[main], targetRatio) <=
      fitDistance(ratios[best], targetRatio) + MAIN_PICTURE_TOLERANCE
  ) {
    return main;
  }
  return best;
}
