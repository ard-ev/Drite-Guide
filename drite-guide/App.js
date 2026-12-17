import React, { useCallback, useEffect, useState } from 'react';
import { Dimensions, Platform, View } from 'react-native';
import * as ScreenOrientation from 'expo-screen-orientation';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { NavigationContainer } from '@react-navigation/native';
import { navigationRef } from './src/navigation/navigationRef';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import RootNavigator from './src/navigation/RootNavigator';
import { AuthProvider } from './src/context/AuthContext';
import { AppDataProvider } from './src/context/AppDataContext';
import { TranslationProvider } from './src/context/TranslationContext';
import { NotificationsProvider } from './src/context/NotificationsContext';
import {
  readCachedApplicationData,
  preloadApplicationData,
  warmApplicationImages,
} from './src/services/appBootstrapService';
import { logWarning } from './src/utils/logger';
import AppSplashScreen from './src/screens/SplashScreen';
import FoldTransition from './src/components/FoldTransition';
import { installWebAlertPolyfill } from './src/utils/webAlertPolyfill';

installWebAlertPolyfill();
ExpoSplashScreen.preventAutoHideAsync().catch(() => {});

// Phones stay in portrait. Tablets and foldables (shortest side >= 600dp) may
// rotate and resize, as Google Play / Android 16 require for large screens.
// Foldables switch between both while running (fold / unfold), so the policy
// is applied again whenever the screen changes.
const LARGE_SCREEN_MIN_DP = 600;
let appliedOrientationPolicy = null;

function applyOrientationPolicy(screen) {
  if (Platform.OS === 'web' || !screen) return;

  const policy = Math.min(screen.width, screen.height) < LARGE_SCREEN_MIN_DP ? 'portrait' : 'free';

  if (policy === appliedOrientationPolicy) return;
  appliedOrientationPolicy = policy;

  const request = policy === 'portrait'
    ? ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.PORTRAIT_UP)
    : ScreenOrientation.unlockAsync();

  request.catch(() => {
    appliedOrientationPolicy = null;
  });
}

applyOrientationPolicy(Dimensions.get('screen'));

// With cached data the app can open almost immediately; on a first launch we
// wait for the network a little, but never longer than this.
const MIN_SPLASH_MS = 450;
const MAX_SPLASH_MS = 1800;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default function App() {
  const [bootstrapData, setBootstrapData] = useState(undefined);
  const [isReady, setIsReady] = useState(false);
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const subscription = Dimensions.addEventListener('change', ({ screen }) => {
      applyOrientationPolicy(screen);
    });

    return () => subscription?.remove?.();
  }, []);

  useEffect(() => {
    const ErrorUtilsRef = global.ErrorUtils;
    const previousHandler = ErrorUtilsRef?.getGlobalHandler?.();

    if (ErrorUtilsRef?.setGlobalHandler && previousHandler) {
      ErrorUtilsRef.setGlobalHandler((error, isFatal) => {
        logWarning('Global app error:', { message: error?.message, isFatal });
        previousHandler(error, isFatal);
      });
    }

    let isMounted = true;
    const minDelay = wait(MIN_SPLASH_MS);

    const preloadPromise = preloadApplicationData()
      .then((result) => {
        if (result?.usedCache && result?.error) {
          logWarning('Using cached app data after preload error:', result.error?.message);
        }

        if (isMounted) {
          setBootstrapData(result?.data || null);
        }
      })
      .catch((error) => {
        logWarning('Splash prepare error:', error?.message);
      });

    async function prepare() {
      const cachedData = await readCachedApplicationData();

      if (cachedData && isMounted) {
        setBootstrapData((current) => current ?? cachedData);
        warmApplicationImages(cachedData);
      }

      // Cached content is enough to open the app; fresh data replaces it
      // in the background. Without a cache, wait briefly for the network.
      await Promise.all([
        minDelay,
        cachedData ? null : Promise.race([preloadPromise, wait(MAX_SPLASH_MS)]),
      ]);

      if (isMounted) {
        setIsReady(true);
      }
    }

    prepare();

    return () => {
      isMounted = false;
    };
  }, []);

  // Hand over from the native splash once the identical JS splash is on screen.
  const handleRootLayout = useCallback(() => {
    ExpoSplashScreen.hideAsync().catch(() => {});
  }, []);

  const handleSplashFinish = useCallback(() => {
    setShowSplash(false);
  }, []);

  return (
    <View style={{ flex: 1 }} onLayout={handleRootLayout}>
      <SafeAreaProvider initialMetrics={initialWindowMetrics} style={{ flex: 1 }}>
        {bootstrapData !== undefined || isReady ? (
          <AuthProvider>
            <TranslationProvider>
              <AppDataProvider initialData={bootstrapData}>
                <NotificationsProvider>
                  <FoldTransition>
                    <NavigationContainer ref={navigationRef}>
                      <RootNavigator />
                    </NavigationContainer>
                  </FoldTransition>
                </NotificationsProvider>
              </AppDataProvider>
            </TranslationProvider>
          </AuthProvider>
        ) : null}
      </SafeAreaProvider>

      {showSplash ? (
        <AppSplashScreen isReady={isReady} onFinish={handleSplashFinish} />
      ) : null}
    </View>
  );
}
