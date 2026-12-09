import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    View,
    Platform,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    RefreshControl,
    Modal,
    Pressable,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';
import Constants from 'expo-constants';

import colors from '../theme/colors';
import { raisedButton, raisedOutlineButton } from '../theme/buttons';
import { useAppData } from '../context/AppDataContext';
import { getCategoryLabel, getImageSource } from '../utils/placeMeta';
import { useTranslation } from '../context/TranslationContext';
import { logWarning } from '../utils/logger';
import useAppRefresh from '../hooks/useAppRefresh';
import FastImage from '../components/FastImage';
import useDeviceLayout, { getGridColumns } from '../hooks/useDeviceLayout';

const FALLBACK_REGION = {
    latitude: 41.3275,
    longitude: 19.8187,
    latitudeDelta: 1.8,
    longitudeDelta: 1.8,
};

// Google Maps on Android needs a Maps SDK key in the build (see app.config.js)
// and crashes without one. Builds without a key show an OpenStreetMap view.
const USE_WEB_MAP =
    Platform.OS === 'android' && !Constants.expoConfig?.extra?.androidGoogleMapsEnabled;

const WEB_MAP_HTML = `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" />
    <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body, #map { width: 100%; height: 100%; }
      body { background: #f5f5f5; font-family: -apple-system, Roboto, sans-serif; }
      .leaflet-bottom.leaflet-left { margin-bottom: 170px; }
      .leaflet-control-attribution { font-size: 10px; }
      .pin { position: relative; width: 0; height: 0; }
      .pin svg { position: absolute; left: -15px; top: -34px; width: 30px; height: 34px; }
      .pin .label { display: none; position: absolute; bottom: 36px; left: 50%; transform: translateX(-50%);
        background: #fff; color: #222; font-size: 12px; font-weight: 700; padding: 4px 8px; border-radius: 10px;
        white-space: nowrap; max-width: 160px; overflow: hidden; text-overflow: ellipsis;
        box-shadow: 0 2px 6px rgba(0,0,0,0.18); }
      .show-labels .pin .label { display: block; }
      .dot { width: 12px; height: 12px; margin: -6px 0 0 -6px; border-radius: 6px; background: #D62828;
        border: 2px solid #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script>
      var map = L.map('map', { zoomControl: false, attributionControl: false }).setView([${FALLBACK_REGION.latitude}, ${FALLBACK_REGION.longitude}], 8);
      L.control.attribution({ position: 'bottomleft', prefix: false }).addTo(map);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      }).addTo(map);
      var send = function (message) { window.ReactNativeWebView.postMessage(JSON.stringify(message)); };
      var markerLayer = L.layerGroup().addTo(map);
      var userMarker = null;
      var hasFitted = false;
      var pinSvg = '<svg viewBox="0 0 24 28"><path fill="#D62828" stroke="#fff" stroke-width="1.5" d="M12 1C6.5 1 2 5.3 2 10.7 2 18 12 27 12 27s10-9 10-16.3C22 5.3 17.5 1 12 1z"/><circle cx="12" cy="10.5" r="3.6" fill="#fff"/></svg>';
      function escapeHtml(value) {
        return String(value || '').replace(/[&<>"']/g, function (c) {
          return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
      }
      function updateZoomClasses() {
        document.body.classList.toggle('show-labels', map.getZoom() >= 12);
      }
      map.on('zoomend', updateZoomClasses);
      map.on('click', function () { send({ type: 'map' }); });
      window.setMapData = function (places, userLocation) {
        markerLayer.clearLayers();
        places.forEach(function (place) {
          var icon = L.divIcon({
            className: '',
            html: '<div class="pin">' + pinSvg + '<div class="label">' + escapeHtml(place.name) + '</div></div>',
            iconSize: [0, 0]
          });
          L.marker([place.lat, place.lng], { icon: icon })
            .on('click', function (event) {
              L.DomEvent.stopPropagation(event);
              send({ type: 'marker', id: place.id });
            })
            .addTo(markerLayer);
        });
        if (userMarker) { map.removeLayer(userMarker); userMarker = null; }
        if (userLocation) {
          userMarker = L.circleMarker([userLocation.latitude, userLocation.longitude], {
            radius: 8, color: '#fff', weight: 3, fillColor: '#1A73E8', fillOpacity: 1
          }).addTo(map);
        }
        if (!hasFitted) {
          hasFitted = true;
          if (userLocation) {
            map.setView([userLocation.latitude, userLocation.longitude], 11);
          } else if (places.length > 0) {
            map.fitBounds(places.map(function (p) { return [p.lat, p.lng]; }), { padding: [40, 40] });
          }
        }
        updateZoomClasses();
      };
      window.centerOn = function (lat, lng) { map.flyTo([lat, lng], 12, { duration: 0.7 }); };
      send({ type: 'ready' });
    </script>
  </body>
</html>`;

const ZOOM_LEVELS = {
    DOTS_ONLY: 1.2,
    PINS_ONLY: 0.32,
};
const NEARBY_RADIUS_KM = 30;

const CITY_PRIORITY = ['tirana', 'durres', 'vlore', 'gjirokaster'];

const normalizeCityKey = (value) =>
    String(value || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '');

const getCitySortKey = (city) => normalizeCityKey(city?.legacyId || city?.id || city?.name);

const getCityPriority = (city) => {
    const cityKeys = [city?.legacyId, city?.id, city?.name, city?.city_name].map(
        normalizeCityKey
    );

    return CITY_PRIORITY.findIndex((priorityKey) =>
        cityKeys.some((cityKey) => cityKey === priorityKey)
    );
};

const getStableRandomScore = (city) => {
    const key = getCitySortKey(city);
    let hash = 0;

    for (let index = 0; index < key.length; index += 1) {
        hash = (hash * 31 + key.charCodeAt(index)) % 9973;
    }

    return hash;
};

const idsMatch = (left, right) =>
    left === right || String(left) === String(right);

const idListIncludes = (ids, id) =>
    (ids || []).some((selectedId) => idsMatch(selectedId, id));

const toggleIdInList = (ids, id) =>
    idListIncludes(ids, id)
        ? ids.filter((selectedId) => !idsMatch(selectedId, id))
        : [...ids, id];

const removeIdFromList = (ids, id) =>
    ids.filter((selectedId) => !idsMatch(selectedId, id));

export const calculateDistanceKm = (userLat, userLng, placeLat, placeLng) => {
    const toRad = (value) => (value * Math.PI) / 180;
    const R = 6371;

    const dLat = toRad(placeLat - userLat);
    const dLon = toRad(placeLng - userLng);

    const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(toRad(userLat)) *
        Math.cos(toRad(placeLat)) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
};

const CITY_GRID_GAP = 14;

export default function ExploreScreen({ route }) {
    const insets = useSafeAreaInsets();
    // Landscape tablets / unfolded foldables show the list and the map side by side.
    const { splitView, contentWidth, isWide } = useDeviceLayout();
    const splitListWidth = Math.round(Math.min(420, Math.max(340, contentWidth * 0.42)));
    const navigation = useNavigation();
    const screenScrollRef = useRef(null);
    const mapRef = useRef(null);
    const webMapRef = useRef(null);
    const { places, cities, categories, refreshData } = useAppData();
    const { t, tc, language } = useTranslation();

    // Tablets and unfolded foldables show the cities as a card grid, like the
    // categories on Home; phones keep the big full-width city cards.
    const [citiesWidth, setCitiesWidth] = useState(0);
    const cityColumns = isWide && citiesWidth > 0 ? getGridColumns(citiesWidth) : 1;
    const cityGridCardStyle = cityColumns > 1
        ? { width: Math.floor((citiesWidth - CITY_GRID_GAP * (cityColumns - 1)) / cityColumns) }
        : null;

    const [showMapExpanded, setShowMapExpanded] = useState(false);
    const isMapVisible = showMapExpanded || splitView;
    const [userLocation, setUserLocation] = useState(null);
    const [selectedPlace, setSelectedPlace] = useState(null);
    const [showPlacePreview, setShowPlacePreview] = useState(false);
    const [showFilterSheet, setShowFilterSheet] = useState(false);
    const [selectedCategoryIds, setSelectedCategoryIds] = useState([]);
    const [selectedCityIds, setSelectedCityIds] = useState([]);
    const [nearbyOnly, setNearbyOnly] = useState(false);
    const [locationPermissionDenied, setLocationPermissionDenied] = useState(false);
    const [locationErrorMessage, setLocationErrorMessage] = useState('');
    const [mapRegion, setMapRegion] = useState(FALLBACK_REGION);
    const refreshKey = route?.params?.refreshKey;

    useEffect(() => {
        getUserLocation({ requestPermission: false });
    }, []);

    useFocusEffect(
        React.useCallback(() => {
            refreshData?.();
        }, [refreshData])
    );

    const cityMap = useMemo(() => {
        return cities.filter(Boolean).reduce((acc, city) => {
            if (city?.id) {
                acc[city.id] = city;
            }
            return acc;
        }, {});
    }, [cities]);

    const categoryMap = useMemo(() => {
        return categories.filter(Boolean).reduce((acc, category) => {
            if (category?.id) {
                acc[category.id] = category;
            }
            return acc;
        }, {});
    }, [categories]);

    const getUserLocation = async ({ requestPermission = true } = {}) => {
        try {
            const permission = requestPermission
                ? await Location.requestForegroundPermissionsAsync()
                : await Location.getForegroundPermissionsAsync();

            if (permission.status !== 'granted') {
                setLocationPermissionDenied(true);
                setUserLocation(null);
                setMapRegion(FALLBACK_REGION);
                setLocationErrorMessage(
                    requestPermission
                        ? 'Location permission is needed to show nearby places.'
                        : ''
                );
                return null;
            }

            setLocationPermissionDenied(false);
            setLocationErrorMessage('');

            const currentLocation = await Location.getCurrentPositionAsync({
                accuracy: Location.Accuracy.Balanced,
            });

            const nextLocation = {
                latitude: currentLocation.coords.latitude,
                longitude: currentLocation.coords.longitude,
            };

            setUserLocation(nextLocation);
            setMapRegion({
                latitude: nextLocation.latitude,
                longitude: nextLocation.longitude,
                latitudeDelta: 0.18,
                longitudeDelta: 0.18,
            });
            return nextLocation;
        } catch (error) {
            logWarning('Error getting user location:', error?.message);
            setUserLocation(null);
            setMapRegion(FALLBACK_REGION);
            setLocationErrorMessage('Your location is currently unavailable. Please try again.');
            return null;
        }
    };
    const { isRefreshing, refreshApp } = useAppRefresh(() =>
        getUserLocation({ requestPermission: false })
    );

    useEffect(() => {
        if (!refreshKey) {
            return;
        }

        setShowMapExpanded(false);
        setSelectedPlace(null);
        setShowPlacePreview(false);
        screenScrollRef.current?.scrollTo({ y: 0, animated: false });
        getUserLocation({ requestPermission: false });
    }, [refreshKey]);

    const visibleCities = useMemo(() => {
        return [...cities].sort((left, right) => {
            const leftPriority = getCityPriority(left);
            const rightPriority = getCityPriority(right);

            if (leftPriority !== -1 || rightPriority !== -1) {
                if (leftPriority === -1) return 1;
                if (rightPriority === -1) return -1;
                return leftPriority - rightPriority;
            }

            return getStableRandomScore(left) - getStableRandomScore(right);
        });
    }, [cities]);

    const getPlacesCount = (cityId) => {
        return places.filter((place) => idsMatch(place.cityId, cityId)).length;
    };

    const handleCityPress = (cityId) => {
        navigation.navigate('CityPlaces', { cityId });
    };

    const handleOpenMap = async () => {
        if (!userLocation) {
            await getUserLocation({ requestPermission: false });
        }

        setSelectedPlace(null);
        setShowPlacePreview(false);
        setShowMapExpanded(true);
    };

    const clearFilters = () => {
        setSelectedCategoryIds([]);
        setSelectedCityIds([]);
        setNearbyOnly(false);
        setLocationErrorMessage('');
        setSelectedPlace(null);
        setShowPlacePreview(false);
    };

    const handleShowAllPlaces = () => {
        clearFilters();
        setShowFilterSheet(false);
    };

    const handleToggleNearby = async () => {
        if (nearbyOnly) {
            setNearbyOnly(false);
            setLocationErrorMessage('');
            return;
        }

        const nextLocation = userLocation || await getUserLocation({ requestPermission: true });

        if (!nextLocation) {
            setNearbyOnly(false);
            return;
        }

        setNearbyOnly(true);
        setLocationErrorMessage('');
    };

    const placesWithCoordinates = useMemo(() => {
        return places.filter(
            (place) =>
                typeof place.latitude === 'number' &&
                typeof place.longitude === 'number'
        );
    }, [places]);

    const filteredPlaces = useMemo(() => {
        const basePlaces = placesWithCoordinates.filter((place) => {
            if (
                selectedCategoryIds.length > 0 &&
                !idListIncludes(selectedCategoryIds, place.categoryId)
            ) {
                return false;
            }

            if (
                selectedCityIds.length > 0 &&
                !idListIncludes(selectedCityIds, place.cityId)
            ) {
                return false;
            }

            return true;
        });

        if (!nearbyOnly) {
            return basePlaces;
        }

        if (!userLocation) {
            return [];
        }

        return basePlaces.filter((place) => {
            const distance = calculateDistanceKm(
                userLocation.latitude,
                userLocation.longitude,
                place.latitude,
                place.longitude
            );

            return distance <= NEARBY_RADIUS_KM;
        });
    }, [
        nearbyOnly,
        placesWithCoordinates,
        selectedCategoryIds,
        selectedCityIds,
        userLocation,
    ]);

    const selectedCategories = selectedCategoryIds
        .map((categoryId) => categoryMap[categoryId])
        .filter(Boolean);
    const selectedFilterCities = selectedCityIds
        .map((cityId) => cityMap[cityId])
        .filter(Boolean);
    const hasActiveFilters = Boolean(
        selectedCategoryIds.length > 0 ||
        selectedCityIds.length > 0 ||
        nearbyOnly
    );

    const activeFilterChips = useMemo(() => {
        const chips = [];

        selectedCategories.forEach((category) => {
            chips.push({
                key: `category-${category.id}`,
                label: `Category: ${category.name}`,
                onRemove: () =>
                    setSelectedCategoryIds((currentIds) =>
                        removeIdFromList(currentIds, category.id)
                    ),
            });
        });

        selectedFilterCities.forEach((city) => {
            chips.push({
                key: `city-${city.id}`,
                label: `City: ${city.name}`,
                onRemove: () =>
                    setSelectedCityIds((currentIds) =>
                        removeIdFromList(currentIds, city.id)
                    ),
            });
        });

        if (nearbyOnly) {
            chips.push({
                key: 'nearby',
                label: `Nearby: ${NEARBY_RADIUS_KM} km`,
                onRemove: () => setNearbyOnly(false),
            });
        }

        return chips;
    }, [nearbyOnly, selectedCategories, selectedFilterCities]);

    const initialMapRegion = userLocation
        ? {
            latitude: userLocation.latitude,
            longitude: userLocation.longitude,
            latitudeDelta: 0.18,
            longitudeDelta: 0.18,
        }
        : FALLBACK_REGION;

    const centerOnUserLocation = async () => {
        try {
            if (!userLocation) {
                await getUserLocation({ requestPermission: true });
                return;
            }

            const targetRegion = {
                latitude: userLocation.latitude,
                longitude: userLocation.longitude,
                latitudeDelta: 0.14,
                longitudeDelta: 0.14,
            };

            setMapRegion(targetRegion);

            if (USE_WEB_MAP) {
                webMapRef.current?.injectJavaScript(
                    `window.centerOn && window.centerOn(${targetRegion.latitude}, ${targetRegion.longitude}); true;`
                );
                return;
            }

            if (mapRef.current) {
                mapRef.current.animateToRegion(targetRegion, 700);
            }
        } catch (error) {
            logWarning('Error centering on location:', error?.message);
        }
    };

    const handleMarkerPress = (place) => {
        setSelectedPlace(place);
        setShowPlacePreview(true);
    };

    const closePlacePreview = () => {
        setSelectedPlace(null);
        setShowPlacePreview(false);
    };

    const openPlaceDetailsFromPreview = () => {
        if (!selectedPlace) return;

        const placeId = selectedPlace?.id;
        if (!placeId) return;

        setShowMapExpanded(false);
        setShowPlacePreview(false);
        setSelectedPlace(null);

        setTimeout(() => {
            navigation.navigate('PlaceDetails', { placeId });
        }, 150);
    };

    const webMapPlacesJson = useMemo(
        () =>
            JSON.stringify(
                filteredPlaces.filter(Boolean).map((place) => ({
                    id: String(place.id),
                    name: place.name,
                    lat: place.latitude,
                    lng: place.longitude,
                }))
            ),
        [filteredPlaces]
    );

    const pushWebMapData = () => {
        webMapRef.current?.injectJavaScript(
            `window.setMapData && window.setMapData(${webMapPlacesJson}, ${JSON.stringify(userLocation || null)}); true;`
        );
    };

    useEffect(() => {
        if (USE_WEB_MAP && isMapVisible) {
            pushWebMapData();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [webMapPlacesJson, userLocation, isMapVisible]);

    const handleWebMapMessage = (event) => {
        let message = null;

        try {
            message = JSON.parse(event.nativeEvent.data);
        } catch (_error) {
            return;
        }

        if (message?.type === 'ready') {
            pushWebMapData();
            return;
        }

        if (message?.type === 'marker') {
            const place = filteredPlaces.find((item) => String(item?.id) === String(message.id));

            if (place) {
                handleMarkerPress(place);
            }
            return;
        }

        if (message?.type === 'map' && showPlacePreview) {
            closePlacePreview();
        }
    };

    const handleRegionChangeComplete = (region) => {
        setMapRegion(region);
    };

    const markerDisplayMode = useMemo(() => {
        const currentDelta = mapRegion?.latitudeDelta ?? FALLBACK_REGION.latitudeDelta;

        if (currentDelta > ZOOM_LEVELS.DOTS_ONLY) {
            return 'dots';
        }

        if (currentDelta > ZOOM_LEVELS.PINS_ONLY) {
            return 'pins';
        }

        return 'labels';
    }, [mapRegion]);

    const renderMarkerContent = (place) => {
        if (markerDisplayMode === 'dots') {
            return (
                <View style={styles.dotMarkerWrapper}>
                    <View style={styles.dotMarker} />
                </View>
            );
        }

        if (markerDisplayMode === 'pins') {
            return (
                <View style={styles.pinOnlyMarkerWrapper}>
                    <Ionicons name="location-sharp" size={34} color="#D62828" />
                </View>
            );
        }

        return (
            <View style={styles.customMarkerWrapper}>
                <View style={styles.customMarkerLabel}>
                    <Text
                        style={styles.customMarkerLabelText}
                        numberOfLines={1}
                    >
                        {place.name}
                    </Text>
                </View>

                <View style={styles.customMarkerPin}>
                    <Ionicons
                        name="location-sharp"
                        size={34}
                        color="#D62828"
                    />
                </View>
            </View>
        );
    };

    const renderCityCard = (city) => {
        const placesCount = getPlacesCount(city?.id);

        if (cityGridCardStyle) {
            return (
                <TouchableOpacity
                    key={city?.id || city?.legacyId || city?.name}
                    style={[styles.cityGridCard, cityGridCardStyle]}
                    activeOpacity={0.85}
                    onPress={() => handleCityPress(city?.id)}
                >
                    <FastImage
                        source={getImageSource(city.image)}
                        style={styles.cityGridImage}
                        resizeMode="cover"
                    />
                    <View style={styles.cityGridContent}>
                        <Text style={styles.cityGridName} numberOfLines={1}>{city.name}</Text>
                        <Text style={styles.cityGridPlaces}>{tc('common.countPlaces', placesCount)}</Text>
                    </View>
                </TouchableOpacity>
            );
        }

        return (
            <TouchableOpacity
                key={city?.id || city?.legacyId || city?.name}
                style={styles.cityCard}
                activeOpacity={0.88}
                onPress={() => handleCityPress(city?.id)}
            >
                <View style={styles.cityImage}>
                    <FastImage
                        source={getImageSource(city.image)}
                        style={styles.cityImageMedia}
                        resizeMode="cover"
                    />
                    <View style={styles.cityOverlay} />

                    <View style={styles.cityContent}>
                        <View style={styles.cityTextWrapper}>
                            <Text style={styles.cityName}>{city.name}</Text>
                            <Text style={styles.cityPlaces}>
                                {tc('common.countPlaces', placesCount)}
                            </Text>
                        </View>

                        <View style={styles.cityArrow}>
                            <Ionicons name="arrow-forward" size={18} color={colors.white} />
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    const previewHtml = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css" />
        <script src="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js"></script>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          html, body { width: 100%; height: 100%; overflow: hidden; }
          body { background: #f5f5f5; }
          #map { width: 100%; height: 100%; }
          .leaflet-control-attribution,
          .leaflet-control-container {
            display: none !important;
          }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          const map = L.map('map', {
            zoomControl: false,
            dragging: false,
            scrollWheelZoom: false,
            doubleClickZoom: false,
            boxZoom: false,
            keyboard: false,
            tap: false,
            touchZoom: false
          }).setView([41.3275, 19.8187], 7);

          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '',
            maxZoom: 19
          }).addTo(map);

          const markers = ${JSON.stringify(
              placesWithCoordinates.filter(Boolean).slice(0, 80).map((place) => ({
                  latitude: place.latitude,
                  longitude: place.longitude,
                  name: place.name,
              }))
          )};

          markers.forEach((marker) => {
            L.marker([marker.latitude, marker.longitude]).addTo(map);
          });

          if (markers.length > 0) {
            const bounds = L.latLngBounds(
              markers.map((marker) => [marker.latitude, marker.longitude])
            );
            map.fitBounds(bounds, { padding: [24, 24] });
          }
        </script>
      </body>
    </html>
  `;

    const selectedCity = selectedPlace ? cityMap[selectedPlace.cityId] : null;
    const selectedPlaceCategory = selectedPlace
        ? getCategoryLabel(selectedPlace.categoryId, selectedPlace.categoryName, language)
        : t('common.place');

    const mapPanel = (
                        <View style={styles.expandedMapContainer}>
                            {USE_WEB_MAP ? (
                            <WebView
                                ref={webMapRef}
                                source={{ html: WEB_MAP_HTML }}
                                style={styles.expandedMapView}
                                originWhitelist={['*']}
                                onMessage={handleWebMapMessage}
                                setSupportMultipleWindows={false}
                            />
                            ) : (
                            <MapView
                                ref={mapRef}
                                style={styles.expandedMapView}
                                initialRegion={initialMapRegion}
                                showsUserLocation={Boolean(userLocation)}
                                showsMyLocationButton={false}
                                showsCompass={false}
                                loadingEnabled={true}
                                onMapReady={centerOnUserLocation}
                                onRegionChangeComplete={handleRegionChangeComplete}
                                onPress={() => {
                                    if (showPlacePreview) {
                                        closePlacePreview();
                                    }
                                }}
                            >
                                {filteredPlaces.filter(Boolean).map((place) => (
                                    <Marker
                                        key={place?.id || place?.legacyId || place?.name}
                                        coordinate={{
                                            latitude: place.latitude,
                                            longitude: place.longitude,
                                        }}
                                        anchor={{ x: 0.5, y: 1 }}
                                        tracksViewChanges={false}
                                        onPress={(e) => {
                                            e.stopPropagation?.();
                                            handleMarkerPress(place);
                                        }}
                                    >
                                        {renderMarkerContent(place)}
                                    </Marker>
                                ))}
                            </MapView>
                            )}

                            <SafeAreaView
                                edges={Platform.OS === 'android' ? [] : undefined}
                                pointerEvents="box-none"
                                style={[
                                    styles.mapOverlaySafeArea,
                                    Platform.OS === 'android' && !splitView && {
                                        top: insets.top,
                                        bottom: insets.bottom,
                                        left: insets.left,
                                        right: insets.right,
                                    },
                                ]}
                            >
                                <View style={styles.mapHeaderFloating}>
                                    <View style={styles.mapHeaderLeft}>
                                        <View style={styles.mapFloatingPill}>
                                            <Ionicons
                                                name="compass-outline"
                                                size={15}
                                                color={colors.black}
                                            />
                                            <Text
                                                style={styles.mapFloatingPillText}
                                                maxFontSizeMultiplier={1.1}
                                            >
                                                {filteredPlaces.length} places
                                            </Text>
                                        </View>

                                        {activeFilterChips.length > 0 && (
                                            <ScrollView
                                                horizontal
                                                showsHorizontalScrollIndicator={false}
                                                contentContainerStyle={styles.activeFiltersContent}
                                                style={styles.activeFiltersRow}
                                            >
                                                {activeFilterChips.map((chip) => (
                                                    <Pressable
                                                        key={chip.key}
                                                        style={styles.activeFilterChip}
                                                        onPress={chip.onRemove}
                                                    >
                                                        <Text
                                                            style={styles.activeFilterChipText}
                                                            numberOfLines={1}
                                                            ellipsizeMode="tail"
                                                            maxFontSizeMultiplier={1.05}
                                                        >
                                                            {chip.label}
                                                        </Text>
                                                        <Ionicons
                                                            name="close"
                                                            size={14}
                                                            color={colors.primary}
                                                        />
                                                    </Pressable>
                                                ))}
                                            </ScrollView>
                                        )}

                                        {(locationPermissionDenied || locationErrorMessage) && (
                                            <View style={styles.mapWarningPill}>
                                                <Ionicons
                                                    name="location-off-outline"
                                                    size={14}
                                                    color="#A15C00"
                                                />
                                                <Text
                                                    style={styles.mapWarningPillText}
                                                    numberOfLines={2}
                                                    maxFontSizeMultiplier={1.1}
                                                >
                                                    {locationErrorMessage || 'Location permission unavailable.'}
                                                </Text>
                                            </View>
                                        )}
                                    </View>

                                    <View style={styles.mapActionsColumn}>
                                        {splitView ? null : (
                                        <Pressable
                                            style={styles.floatingActionButton}
                                            onPress={() => setShowMapExpanded(false)}
                                        >
                                            <Ionicons
                                                name="close"
                                                size={22}
                                                color={colors.black}
                                            />
                                        </Pressable>
                                        )}

                                        <Pressable
                                            style={styles.floatingActionButton}
                                            onPress={() => setShowFilterSheet(true)}
                                        >
                                            <Ionicons
                                                name="options-outline"
                                                size={20}
                                                color={hasActiveFilters ? colors.primary : colors.black}
                                            />
                                        </Pressable>

                                        <Pressable
                                            style={styles.floatingActionButton}
                                            onPress={centerOnUserLocation}
                                        >
                                            <Ionicons
                                                name="locate"
                                                size={20}
                                                color={colors.black}
                                            />
                                        </Pressable>
                                    </View>
                                </View>

                                {!showPlacePreview && (
                                    <View style={styles.mapBottomOverlay}>
                                        <View style={styles.mapInfoCard}>
                                            <View style={styles.mapInfoTopRow}>
                                                <View>
                                                    <Text
                                                        style={styles.mapInfoTitle}
                                                        maxFontSizeMultiplier={1.1}
                                                    >
                                                        {hasActiveFilters ? 'Filtered places' : 'All places'}
                                                    </Text>
                                                    <Text
                                                        style={styles.mapInfoSubtext}
                                                        maxFontSizeMultiplier={1.1}
                                                    >
                                                        {filteredPlaces.length > 0
                                                            ? t('explore.tapMarker')
                                                            : 'No places match these filters.'}
                                                    </Text>
                                                </View>

                                                <View style={styles.mapInfoCountBadge}>
                                                    <Text
                                                        style={styles.mapInfoCountText}
                                                        maxFontSizeMultiplier={1.1}
                                                    >
                                                        {filteredPlaces.length}
                                                    </Text>
                                                </View>
                                            </View>
                                        </View>
                                    </View>
                                )}

                                {showPlacePreview && selectedPlace && (
                                    <View style={styles.placePreviewContainer}>
                                        <View style={styles.placePreviewHandle} />

                                        {selectedPlace.image && (
                                            <FastImage
                                                source={getImageSource(selectedPlace.image)}
                                                style={styles.placePreviewImage}
                                                resizeMode="cover"
                                            />
                                        )}

                                        <View style={styles.placePreviewHeader}>
                                            <View style={styles.placePreviewHeaderText}>
                                                <Text style={styles.placePreviewTitle}>
                                                    {selectedPlace.name}
                                                </Text>

                                                <View style={styles.previewTagsRow}>
                                                    <View style={styles.previewTag}>
                                                        <Text style={styles.previewTagText}>
                                                            {selectedPlaceCategory}
                                                        </Text>
                                                    </View>

                                                    {selectedCity?.name && (
                                                        <View style={styles.previewTagSecondary}>
                                                            <Ionicons
                                                                name="location-outline"
                                                                size={13}
                                                                color="#555"
                                                            />
                                                            <Text
                                                                style={
                                                                    styles.previewTagSecondaryText
                                                                }
                                                            >
                                                                {selectedCity.name}
                                                            </Text>
                                                        </View>
                                                    )}
                                                </View>
                                            </View>

                                            <Pressable
                                                style={styles.placePreviewClose}
                                                onPress={closePlacePreview}
                                            >
                                                <Ionicons
                                                    name="close"
                                                    size={20}
                                                    color={colors.black}
                                                />
                                            </Pressable>
                                        </View>

                                        <View style={styles.placePreviewMetaRow}>
                                            <View style={styles.placePreviewRatingPill}>
                                                <Ionicons
                                                    name="star"
                                                    size={15}
                                                    color="#FFB400"
                                                />
                                                <Text style={styles.placePreviewRating}>
                                                    {selectedPlace.rating ?? 'N/A'}
                                                </Text>
                                            </View>
                                        </View>

                                        <Text
                                            style={styles.placePreviewDescription}
                                            numberOfLines={3}
                                        >
                                            {selectedPlace.description}
                                        </Text>

                                        <TouchableOpacity
                                            activeOpacity={0.88}
                                            style={styles.placePreviewButton}
                                            onPress={openPlaceDetailsFromPreview}
                                        >
                                            <Text style={styles.placePreviewButtonText}>
                                                {t('explore.openDetails')}
                                            </Text>
                                            <Ionicons
                                                name="arrow-forward"
                                                size={18}
                                                color={colors.white}
                                            />
                                        </TouchableOpacity>
                                    </View>
                                )}
                            </SafeAreaView>

                            <Modal
                                visible={showFilterSheet}
                                transparent
                                animationType="slide"
                                onRequestClose={() => setShowFilterSheet(false)}
                            >
                                <Pressable
                                    style={styles.filterBackdrop}
                                    onPress={() => setShowFilterSheet(false)}
                                />

                                <SafeAreaView
                                    edges={['bottom']}
                                    style={styles.filterSheetSafeArea}
                                >
                                    <View style={styles.filterSheet}>
                                        <View style={styles.filterSheetHandle} />

                                        <View style={styles.filterHeader}>
                                            <View>
                                                <Text
                                                    style={styles.filterTitle}
                                                    maxFontSizeMultiplier={1.1}
                                                >
                                                    Map filters
                                                </Text>
                                                <Text
                                                    style={styles.filterSubtitle}
                                                    maxFontSizeMultiplier={1.1}
                                                >
                                                    {filteredPlaces.length} places visible
                                                </Text>
                                            </View>

                                            <Pressable
                                                style={styles.filterCloseButton}
                                                onPress={() => setShowFilterSheet(false)}
                                            >
                                                <Ionicons name="close" size={20} color={colors.black} />
                                            </Pressable>
                                        </View>

                                        <View style={styles.placeModeToggle}>
                                            <TouchableOpacity
                                                style={[
                                                    styles.placeModeOption,
                                                    !nearbyOnly && styles.placeModeOptionActive,
                                                ]}
                                                activeOpacity={0.88}
                                                onPress={handleShowAllPlaces}
                                            >
                                                <Ionicons
                                                    name="map-outline"
                                                    size={18}
                                                    color={!nearbyOnly ? colors.white : colors.primary}
                                                />
                                                <Text
                                                    style={[
                                                        styles.placeModeOptionText,
                                                        !nearbyOnly && styles.placeModeOptionTextActive,
                                                    ]}
                                                    numberOfLines={1}
                                                    adjustsFontSizeToFit
                                                    maxFontSizeMultiplier={1.05}
                                                >
                                                    All Places
                                                </Text>
                                            </TouchableOpacity>

                                            <TouchableOpacity
                                                style={[
                                                    styles.placeModeOption,
                                                    nearbyOnly && styles.placeModeOptionActive,
                                                ]}
                                                activeOpacity={0.88}
                                                onPress={handleToggleNearby}
                                            >
                                                <Ionicons
                                                    name="navigate-outline"
                                                    size={18}
                                                    color={nearbyOnly ? colors.white : colors.primary}
                                                />
                                                <Text
                                                    style={[
                                                        styles.placeModeOptionText,
                                                        nearbyOnly && styles.placeModeOptionTextActive,
                                                    ]}
                                                    numberOfLines={1}
                                                    adjustsFontSizeToFit
                                                    maxFontSizeMultiplier={1.05}
                                                >
                                                    Nearby 30 km
                                                </Text>
                                            </TouchableOpacity>
                                        </View>

                                        <TouchableOpacity
                                            style={styles.clearFiltersButton}
                                            activeOpacity={0.88}
                                            onPress={clearFilters}
                                        >
                                            <Text
                                                style={styles.clearFiltersButtonText}
                                                maxFontSizeMultiplier={1.05}
                                            >
                                                Clear Filters
                                            </Text>
                                        </TouchableOpacity>

                                        {locationErrorMessage ? (
                                            <View style={styles.filterErrorBox}>
                                                <Ionicons
                                                    name="alert-circle-outline"
                                                    size={16}
                                                    color="#8A5A00"
                                                />
                                                <Text
                                                    style={styles.filterErrorText}
                                                    maxFontSizeMultiplier={1.1}
                                                >
                                                    {locationErrorMessage}
                                                </Text>
                                            </View>
                                        ) : null}

                                        <Text
                                            style={styles.filterSectionTitle}
                                            maxFontSizeMultiplier={1.05}
                                        >
                                            Category Filter
                                        </Text>
                                        <ScrollView
                                            horizontal
                                            showsHorizontalScrollIndicator={false}
                                            contentContainerStyle={styles.filterOptionsRow}
                                        >
                                            {categories.filter(Boolean).map((category) => (
                                                <TouchableOpacity
                                                    key={category?.id || category?.legacyId || category?.name}
                                                    style={[
                                                        styles.filterOptionChip,
                                                        idListIncludes(selectedCategoryIds, category.id) &&
                                                            styles.filterOptionChipActive,
                                                    ]}
                                                    activeOpacity={0.88}
                                                    onPress={() =>
                                                        setSelectedCategoryIds((currentIds) =>
                                                            toggleIdInList(currentIds, category.id)
                                                        )
                                                    }
                                                >
                                                    <Text
                                                        style={[
                                                            styles.filterOptionChipText,
                                                            idListIncludes(selectedCategoryIds, category.id) &&
                                                                styles.filterOptionChipTextActive,
                                                        ]}
                                                        numberOfLines={1}
                                                        adjustsFontSizeToFit
                                                        maxFontSizeMultiplier={1.05}
                                                    >
                                                        {category.name}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>

                                        <Text
                                            style={styles.filterSectionTitle}
                                            maxFontSizeMultiplier={1.05}
                                        >
                                            City Filter
                                        </Text>
                                        <ScrollView
                                            horizontal
                                            showsHorizontalScrollIndicator={false}
                                            contentContainerStyle={styles.filterOptionsRow}
                                        >
                                            {visibleCities.filter(Boolean).map((city) => (
                                                <TouchableOpacity
                                                    key={city?.id || city?.legacyId || city?.name}
                                                    style={[
                                                        styles.filterOptionChip,
                                                        idListIncludes(selectedCityIds, city.id) &&
                                                            styles.filterOptionChipActive,
                                                    ]}
                                                    activeOpacity={0.88}
                                                    onPress={() =>
                                                        setSelectedCityIds((currentIds) =>
                                                            toggleIdInList(currentIds, city.id)
                                                        )
                                                    }
                                                >
                                                    <Text
                                                        style={[
                                                            styles.filterOptionChipText,
                                                            idListIncludes(selectedCityIds, city.id) &&
                                                                styles.filterOptionChipTextActive,
                                                        ]}
                                                        numberOfLines={1}
                                                        adjustsFontSizeToFit
                                                        maxFontSizeMultiplier={1.05}
                                                    >
                                                        {city.name}
                                                    </Text>
                                                </TouchableOpacity>
                                            ))}
                                        </ScrollView>
                                    </View>
                                </SafeAreaView>
                            </Modal>
                        </View>
    );

    return (
        <View style={styles.screen}>
            <SafeAreaView edges={['top']} style={[styles.safeArea, splitView && styles.splitRow]}>
                <StatusBar style="dark" />

                <ScrollView
                    ref={screenScrollRef}
                    style={splitView ? [styles.splitList, { width: splitListWidth }] : undefined}
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={styles.content}
                    refreshControl={
                        <RefreshControl
                            refreshing={isRefreshing}
                            onRefresh={refreshApp}
                            tintColor={colors.primary}
                            colors={[colors.primary]}
                        />
                    }
                >
                    <View style={styles.headerRow}>
                        <Text style={styles.title}>{t('explore.title')}</Text>

                        <Ionicons name="map-outline" size={24} color="#222222" />
                    </View>

                    {splitView ? null : (
                    <TouchableOpacity
                        style={styles.heroCard}
                        activeOpacity={0.9}
                        onPress={handleOpenMap}
                    >
                        <WebView
                            source={{ html: previewHtml }}
                            scrollEnabled={false}
                            overScrollMode="never"
                            style={styles.webViewMap}
                        />

                        <View style={styles.heroGradientOverlay} />
                        <View style={styles.mapTextOverlay}>
                            <View style={styles.heroBadge}>
                                <Ionicons
                                    name="map-outline"
                                    size={16}
                                    color={colors.white}
                                />
                                <Text style={styles.heroBadgeText}>{t('explore.interactiveMap')}</Text>
                            </View>

                            <Text style={styles.heroTitle}>{t('explore.heroTitle')}</Text>
                            <Text style={styles.heroText}>
                                {t('explore.heroText')}
                            </Text>
                        </View>
                    </TouchableOpacity>
                    )}

                    <View
                        style={[styles.citiesSection, cityGridCardStyle && styles.citiesGrid]}
                        onLayout={(event) => setCitiesWidth(Math.floor(event.nativeEvent.layout.width))}
                    >
                        {visibleCities.map(renderCityCard)}
                    </View>
                </ScrollView>

                {splitView ? <View style={styles.splitMap}>{mapPanel}</View> : null}
            </SafeAreaView>

            {splitView ? null : (
                <Modal
                    visible={showMapExpanded}
                    transparent={false}
                    animationType="fade"
                    onRequestClose={() => setShowMapExpanded(false)}
                >
                    {mapPanel}
                </Modal>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        backgroundColor: '#F5F5F5',
    },

    safeArea: {
        flex: 1,
        backgroundColor: '#F5F5F5',
    },

    content: {
        paddingHorizontal: 20,
        paddingBottom: Platform.OS === 'android' ? 32 : 120,
    },

    headerRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginTop: 10,
        marginBottom: 20,
    },

    title: {
        fontSize: 28,
        fontWeight: '700',
        color: colors.black,
    },

    headerIcon: {
        width: 44,
        height: 44,
        borderRadius: 22,
        backgroundColor: colors.white,
        alignItems: 'center',
        justifyContent: 'center',
    boxShadow: '0 4px 10px rgba(0,0,0,0.05)',
        elevation: 2,
    },

    heroCard: {
        borderRadius: 24,
        overflow: 'hidden',
        marginBottom: 22,
        height: 210,
        position: 'relative',
        backgroundColor: '#EDEDED',
    },

    webViewMap: {
        flex: 1,
    },

    heroGradientOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0,0,0,0.30)',
    },

    mapTextOverlay: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        alignItems: 'flex-start',
        justifyContent: 'flex-end',
        paddingHorizontal: 18,
        paddingBottom: 18,
    },

    heroBadge: {
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        backgroundColor: 'rgba(255,255,255,0.16)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.18)',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
        marginBottom: 12,
    },

    heroBadgeText: {
        marginLeft: 6,
        color: colors.white,
        fontSize: 12,
        fontWeight: '600',
    },

    heroTitle: {
        fontSize: 26,
        fontWeight: '700',
        color: colors.white,
        marginBottom: 6,
        textShadowColor: 'rgba(0,0,0,0.35)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },

    heroText: {
        fontSize: 13,
        color: 'rgba(255,255,255,0.95)',
        lineHeight: 20,
        maxWidth: '82%',
        textShadowColor: 'rgba(0,0,0,0.35)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 4,
    },

    citiesSection: {
        gap: 16,
    },

    citiesGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: CITY_GRID_GAP,
    },

    cityGridCard: {
        backgroundColor: colors.white,
        borderRadius: 20,
        overflow: 'hidden',
        boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
        elevation: 3,
    },

    cityGridImage: {
        width: '100%',
        height: 135,
        backgroundColor: '#E5E7EB',
    },

    cityGridContent: {
        padding: 16,
    },

    cityGridName: {
        fontSize: 16,
        fontWeight: '700',
        color: '#222222',
        marginBottom: 4,
    },

    cityGridPlaces: {
        fontSize: 13,
        color: '#6B7280',
    },

    cityCard: {
        borderRadius: 22,
        overflow: 'hidden',
        backgroundColor: colors.white,
    boxShadow: '0 6px 14px rgba(0,0,0,0.05)',
        elevation: 3,
    },

    cityImage: {
        height: 185,
        justifyContent: 'flex-end',
    },

    cityImageMedia: {
        ...StyleSheet.absoluteFillObject,
    },

    cityOverlay: {
        ...StyleSheet.absoluteFillObject,
        backgroundColor: 'rgba(0,0,0,0.28)',
    },

    cityContent: {
        flexDirection: 'row',
        alignItems: 'flex-end',
        justifyContent: 'space-between',
        paddingHorizontal: 16,
        paddingVertical: 16,
    },

    cityTextWrapper: {
        flex: 1,
        marginRight: 12,
    },

    cityName: {
        fontSize: 24,
        fontWeight: '700',
        color: colors.white,
        marginBottom: 4,
    },

    cityPlaces: {
        fontSize: 14,
        color: 'rgba(255,255,255,0.9)',
    },

    cityArrow: {
        width: 40,
        height: 40,
        borderRadius: 20,
        backgroundColor: 'rgba(255,255,255,0.22)',
        alignItems: 'center',
        justifyContent: 'center',
    },

    expandedMapContainer: {
        flex: 1,
        backgroundColor: '#000',
    },

    splitRow: {
        flexDirection: 'row',
    },

    splitList: {
        flexGrow: 0,
        flexShrink: 0,
        borderRightWidth: StyleSheet.hairlineWidth,
        borderRightColor: '#E5E5E5',
    },

    splitMap: {
        flex: 1,
        overflow: 'hidden',
    },

    expandedMapView: {
        flex: 1,
    },

    mapOverlaySafeArea: {
        ...StyleSheet.absoluteFillObject,
    },

    mapHeaderFloating: {
        position: 'absolute',
        top: 60,
        left: 16,
        right: 16,
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        zIndex: 30,
    },

    mapHeaderLeft: {
        flex: 1,
        paddingRight: 14,
    },

    mapFloatingPill: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,255,255,0.96)',
        minHeight: 40,
        paddingHorizontal: 12,
        paddingVertical: 8,
        borderRadius: 999,
    boxShadow: '0 6px 12px rgba(0,0,0,0.08)',
        elevation: 5,
        marginBottom: 8,
    },

    mapFloatingPillText: {
        marginLeft: 7,
        fontSize: 13,
        fontWeight: '600',
        color: colors.black,
    },

    mapWarningPill: {
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: 'rgba(255,244,224,0.98)',
        paddingHorizontal: 11,
        paddingVertical: 8,
        borderRadius: 999,
    },

    mapWarningPillText: {
        marginLeft: 6,
        fontSize: 12,
        fontWeight: '600',
        color: '#8A5A00',
    },

    activeFiltersRow: {
        maxWidth: '100%',
        marginBottom: 6,
    },

    activeFiltersContent: {
        gap: 6,
        paddingRight: 8,
    },

    activeFilterChip: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        height: 38,
        maxWidth: 176,
        backgroundColor: '#FDECEC',
        borderWidth: 1,
        borderColor: 'rgba(213,30,30,0.18)',
        paddingHorizontal: 10,
        borderRadius: 19,
    },

    activeFilterChipText: {
        marginRight: 6,
        fontSize: 11,
        fontWeight: '700',
        color: colors.primary,
        flexShrink: 1,
    },

    mapActionsColumn: {
        gap: 10,
    },

    floatingActionButton: {
        width: 48,
        height: 48,
        borderRadius: 16,
        backgroundColor: 'rgba(255,255,255,0.96)',
        alignItems: 'center',
        justifyContent: 'center',
    boxShadow: '0 8px 14px rgba(0,0,0,0.12)',
        elevation: 8,
    },

    mapBottomOverlay: {
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 24,
        maxWidth: 520,
    },

    mapInfoCard: {
        backgroundColor: colors.white,
        borderRadius: 24,
        paddingHorizontal: 18,
        paddingVertical: 16,
    boxShadow: '0 8px 18px rgba(0,0,0,0.1)',
        elevation: 6,
    },

    mapInfoTopRow: {
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
    },

    mapInfoTitle: {
        fontSize: 17,
        fontWeight: '700',
        color: colors.black,
        marginBottom: 4,
    },

    mapInfoSubtext: {
        fontSize: 13,
        lineHeight: 18,
        color: '#666',
    },

    mapInfoCountBadge: {
        minWidth: 42,
        height: 42,
        borderRadius: 21,
        backgroundColor: '#F3F3F3',
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 12,
    },

    mapInfoCountText: {
        fontSize: 15,
        fontWeight: '700',
        color: colors.black,
    },

    filterBackdrop: {
        flex: 1,
        backgroundColor: 'transparent',
    },

    filterSheetSafeArea: {
        backgroundColor: colors.white,
        width: '100%',
        maxWidth: 640,
        alignSelf: 'center',
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
    },

    filterSheet: {
        backgroundColor: colors.white,
        paddingHorizontal: 16,
        paddingTop: 10,
        paddingBottom: 14,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
    },

    filterSheetHandle: {
        width: 42,
        height: 5,
        borderRadius: 3,
        backgroundColor: '#D9D9D9',
        alignSelf: 'center',
        marginBottom: 14,
    },

    filterHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 16,
    },

    filterTitle: {
        fontSize: 21,
        fontWeight: '800',
        color: colors.black,
    },

    filterSubtitle: {
        marginTop: 3,
        fontSize: 13,
        color: '#666',
        fontWeight: '600',
    },

    filterCloseButton: {
        width: 36,
        height: 36,
        borderRadius: 18,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F2F2F2',
    },

    filterQuickActions: {
        flexDirection: 'row',
        gap: 10,
        marginBottom: 12,
    },

    placeModeToggle: {
        flexDirection: 'row',
        gap: 6,
        padding: 4,
        borderRadius: 16,
        backgroundColor: '#F8F8F8',
        borderWidth: 1,
        borderColor: '#ECECEC',
        marginBottom: 12,
    },

    placeModeOption: {
        flex: 1,
        minHeight: 44,
        borderRadius: 13,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 10,
    },

    placeModeOptionActive: {
        backgroundColor: colors.primary,
    },

    placeModeOptionText: {
        marginLeft: 7,
        color: colors.primary,
        fontSize: 14,
        fontWeight: '800',
    },

    placeModeOptionTextActive: {
        color: colors.white,
    },

    showAllButton: {
        ...raisedButton,
        flex: 1,
        minHeight: 48,
        borderRadius: 16,
        backgroundColor: colors.primary,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 12,
    },

    showAllButtonText: {
        marginLeft: 8,
        color: colors.white,
        fontSize: 14,
        fontWeight: '800',
    },

    clearFiltersButton: {
        ...raisedOutlineButton,
        minHeight: 44,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 14,
        backgroundColor: colors.white,
    },

    clearFiltersButtonText: {
        color: colors.primary,
        fontSize: 14,
        fontWeight: '800',
    },

    nearbyToggle: {
        minHeight: 64,
        borderRadius: 18,
        borderWidth: 1.5,
        borderColor: '#F0D2D2',
        backgroundColor: '#FFF7F7',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingHorizontal: 14,
        paddingVertical: 12,
        marginBottom: 10,
    },

    nearbyToggleActive: {
        borderColor: colors.primary,
        backgroundColor: colors.primary,
    },

    nearbyToggleTextWrapper: {
        flex: 1,
        paddingRight: 12,
    },

    nearbyToggleTitle: {
        fontSize: 15,
        fontWeight: '800',
        color: colors.black,
    },

    nearbyToggleTitleActive: {
        color: colors.white,
    },

    nearbyToggleSubtitle: {
        marginTop: 3,
        fontSize: 12,
        color: '#666',
        fontWeight: '600',
    },

    nearbyToggleSubtitleActive: {
        color: 'rgba(255,255,255,0.86)',
    },

    filterErrorBox: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF4E0',
        borderRadius: 14,
        paddingHorizontal: 12,
        paddingVertical: 10,
        marginBottom: 12,
    },

    filterErrorText: {
        flex: 1,
        marginLeft: 8,
        fontSize: 12,
        lineHeight: 17,
        color: '#8A5A00',
        fontWeight: '600',
    },

    filterSectionTitle: {
        fontSize: 13,
        fontWeight: '800',
        color: colors.black,
        marginTop: 10,
        marginBottom: 9,
    },

    filterOptionsRow: {
        gap: 9,
        paddingRight: 18,
        paddingBottom: 4,
    },

    filterOptionChip: {
        height: 40,
        maxWidth: 168,
        borderRadius: 999,
        borderWidth: 1.2,
        borderColor: '#E8E8E8',
        backgroundColor: '#F8F8F8',
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 14,
    },

    filterOptionChipActive: {
        borderColor: colors.primary,
        backgroundColor: '#FDECEC',
    },

    filterOptionChipText: {
        fontSize: 12,
        fontWeight: '700',
        color: '#444',
    },

    filterOptionChipTextActive: {
        color: colors.primary,
    },

    dotMarkerWrapper: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    dotMarker: {
        width: 14,
        height: 14,
        borderRadius: 7,
        backgroundColor: '#D62828',
        borderWidth: 2,
        borderColor: colors.white,
    boxShadow: '0 2px 4px rgba(0,0,0,0.18)',
        elevation: 4,
    },

    pinOnlyMarkerWrapper: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    customMarkerWrapper: {
        alignItems: 'center',
    },

    customMarkerLabel: {
        backgroundColor: colors.white,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 14,
        marginBottom: -2,
        maxWidth: 150,
    boxShadow: '0 3px 6px rgba(0,0,0,0.12)',
        elevation: 4,
    },

    customMarkerLabelText: {
        fontSize: 12,
        fontWeight: '700',
        color: colors.black,
        textAlign: 'center',
    },

    customMarkerPin: {
        alignItems: 'center',
        justifyContent: 'center',
    },

    placePreviewContainer: {
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 24,
        maxWidth: 520,
        backgroundColor: colors.white,
        borderRadius: 28,
        paddingHorizontal: 16,
        paddingTop: 12,
        paddingBottom: 16,
    boxShadow: '0 10px 18px rgba(0,0,0,0.14)',
        elevation: 8,
        borderWidth: 1,
        borderColor: '#EFEFEF',
    },

    placePreviewHandle: {
        width: 42,
        height: 5,
        borderRadius: 3,
        backgroundColor: '#D9D9D9',
        alignSelf: 'center',
        marginBottom: 14,
    },

    placePreviewImage: {
        width: '100%',
        height: 145,
        borderRadius: 18,
        marginBottom: 14,
    },

    placePreviewHeader: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        marginBottom: 10,
    },

    placePreviewHeaderText: {
        flex: 1,
    },

    placePreviewTitle: {
        fontSize: 21,
        fontWeight: '700',
        color: colors.black,
        marginBottom: 8,
    },

    previewTagsRow: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
    },

    previewTag: {
        backgroundColor: '#F3F3F3',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },

    previewTagText: {
        fontSize: 12,
        fontWeight: '600',
        color: '#444',
    },

    previewTagSecondary: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#F8F8F8',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },

    previewTagSecondaryText: {
        marginLeft: 4,
        fontSize: 12,
        fontWeight: '600',
        color: '#555',
    },

    placePreviewClose: {
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: '#F2F2F2',
        alignItems: 'center',
        justifyContent: 'center',
        marginLeft: 12,
    },

    placePreviewMetaRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: 10,
    },

    placePreviewRatingPill: {
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: '#FFF8E7',
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: 999,
    },

    placePreviewRating: {
        fontSize: 14,
        fontWeight: '700',
        color: colors.black,
        marginLeft: 6,
    },

    placePreviewDescription: {
        fontSize: 14,
        color: '#666',
        lineHeight: 20,
        marginBottom: 16,
    },

    placePreviewButton: {
        height: 52,
        borderRadius: 16,
        backgroundColor: '#D62828',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        marginTop: 4,
    },

    placePreviewButtonText: {
        color: colors.white,
        fontSize: 15,
        fontWeight: '700',
        marginRight: 8,
    },
});
