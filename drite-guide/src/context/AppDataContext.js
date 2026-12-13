import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';

import { supabase } from '../lib/supabase';
import {
  preloadApplicationData,
  refreshApplicationData,
} from '../services/appBootstrapService';
import { getSupabaseErrorMessage } from '../services/supabaseService';
import {
  normalizeCategory,
  normalizeCity,
  normalizePlace,
} from '../services/transformers';
import { useAuth } from './AuthContext';

const AppDataContext = createContext(null);
const REALTIME_REFRESH_DELAY_MS = 800;
const FOREGROUND_REFRESH_AFTER_MS = 5 * 60 * 1000;
const REALTIME_TABLES = [
  'categories',
  'category_translations',
  'cities',
  'city_translations',
  'places',
  'place_translations',
  'place_images',
];

function normalizeLookupKey(value) {
  return String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '');
}

function filterDatabaseCategories(categories) {
  return categories.filter((category) => {
    const categoryKey = normalizeLookupKey(
      category.legacyId || category.id || category.name
    );

    return categoryKey !== 'mosques' && categoryKey !== 'churches';
  });
}

function findByAnyId(items, id) {
  return (items || []).filter(Boolean).find(
    (item) =>
      item.id === id ||
      item.legacyId === id ||
      String(item.id) === String(id) ||
      String(item.legacyId) === String(id)
  );
}

export function normalizeAppDataSnapshot(
  { categories = [], cities = [], places = [] } = {},
  currentLanguage
) {
  const nextCategories = filterDatabaseCategories(
    (categories || [])
      .map((item) => normalizeCategory(item, { language: currentLanguage }))
      .filter(Boolean)
  );
  const nextCities = (cities || [])
    .map((item) => normalizeCity(item, { language: currentLanguage }))
    .filter(Boolean);
  const categoryNameById = Object.fromEntries(
    nextCategories.map((item) => [item.id, item.name])
  );
  const cityNameById = Object.fromEntries(
    nextCities.map((item) => [item.id, item.name])
  );
  const nextPlaces = (places || [])
    .map((item) =>
      normalizePlace(item, {
        categoryName: categoryNameById[item?.category_id],
        cityName: cityNameById[item?.city_id],
        language: currentLanguage,
      })
    )
    .filter(Boolean);

  return {
    categories: nextCategories,
    cities: nextCities,
    places: nextPlaces,
  };
}

export function AppDataProvider({ children, initialData = undefined }) {
  const { currentLanguage } = useAuth();
  // Raw rows from Supabase; translations are applied in memory, so a language
  // switch never needs a network round trip.
  const [rawData, setRawData] = useState(initialData || null);
  const [isLoading, setIsLoading] = useState(initialData == null);
  const [errorMessage, setErrorMessage] = useState('');
  const fetchPromiseRef = useRef(null);
  const hasFetchedRef = useRef(false);
  // Fingerprint of the data on screen: a reload that brings the same data
  // changes nothing, so the screens using it don't all draw themselves again.
  const dataKeyRef = useRef(null);

  useEffect(() => {
    if (initialData != null) {
      setRawData(initialData);
      setIsLoading(false);
    }
  }, [initialData]);

  const fetchAllData = useCallback(async () => {
    if (fetchPromiseRef.current) {
      return fetchPromiseRef.current;
    }

    setErrorMessage('');

    // The first load reuses the splash-screen preload instead of a second request.
    const request = hasFetchedRef.current
      ? refreshApplicationData()
      : preloadApplicationData().then((result) => result?.data);
    hasFetchedRef.current = true;

    fetchPromiseRef.current = (async () => {
      try {
        const nextData = await request;

        if (nextData) {
          let nextKey = null;
          try {
            nextKey = JSON.stringify(nextData);
          } catch (_error) {
            nextKey = null;
          }

          if (nextKey === null || nextKey !== dataKeyRef.current) {
            dataKeyRef.current = nextKey;
            setRawData(nextData);
          }
        }
      } catch (error) {
        // Keep whatever is already on screen (cache or last good data).
        setErrorMessage(
          getSupabaseErrorMessage(error, 'Could not load data from Supabase.')
        );
      } finally {
        fetchPromiseRef.current = null;
        setIsLoading(false);
      }
    })();

    return fetchPromiseRef.current;
  }, []);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const { categories, cities, places } = useMemo(
    () => normalizeAppDataSnapshot(rawData || {}, currentLanguage),
    [rawData, currentLanguage]
  );

  useEffect(() => {
    let refreshTimer;

    const scheduleRefresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(fetchAllData, REALTIME_REFRESH_DELAY_MS);
    };

    const channel = supabase.channel('app-data-updates');

    REALTIME_TABLES.forEach((table) => {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        scheduleRefresh
      );
    });

    channel.subscribe();

    let lastBackgroundAt = 0;
    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextState) => {
        if (nextState === 'background') {
          lastBackgroundAt = Date.now();
        }

        // Only refresh after a real break, not on every short app switch.
        if (
          nextState === 'active' &&
          lastBackgroundAt &&
          Date.now() - lastBackgroundAt > FOREGROUND_REFRESH_AFTER_MS
        ) {
          scheduleRefresh();
        }
      }
    );

    return () => {
      clearTimeout(refreshTimer);
      appStateSubscription.remove();
      supabase.removeChannel(channel);
    };
  }, [fetchAllData]);

  const getCityById = useCallback((cityId) => findByAnyId(cities, cityId), [cities]);
  const getCategoryById = useCallback(
    (categoryId) => findByAnyId(categories, categoryId),
    [categories]
  );
  const getPlaceById = useCallback(
    (placeId) => findByAnyId(places, placeId),
    [places]
  );

  const value = useMemo(
    () => ({
      categories,
      cities,
      places,
      isLoading,
      errorMessage,
      refreshData: fetchAllData,
      getCityById,
      getCategoryById,
      getPlaceById,
    }),
    [
      categories,
      cities,
      places,
      isLoading,
      errorMessage,
      fetchAllData,
      getCityById,
      getCategoryById,
      getPlaceById,
    ]
  );

  return (
    <AppDataContext.Provider value={value}>
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData() {
  const context = useContext(AppDataContext);

  if (!context) {
    throw new Error('useAppData must be used inside AppDataProvider.');
  }

  return context;
}
