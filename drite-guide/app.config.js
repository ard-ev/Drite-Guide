// Extends app.json at build time.
//
// Android shows Google Maps only when a Maps SDK key is configured (EAS
// environment variable GOOGLE_MAPS_ANDROID_API_KEY). Without a key, Google
// Maps crashes on Android, so the app falls back to an OpenStreetMap view.
module.exports = ({ config }) => {
  const googleMapsAndroidApiKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY || '';

  return {
    ...config,
    android: {
      ...config.android,
      ...(googleMapsAndroidApiKey
        ? {
            config: {
              ...(config.android?.config || {}),
              googleMaps: { apiKey: googleMapsAndroidApiKey },
            },
          }
        : {}),
    },
    extra: {
      ...config.extra,
      androidGoogleMapsEnabled: Boolean(googleMapsAndroidApiKey),
    },
  };
};
