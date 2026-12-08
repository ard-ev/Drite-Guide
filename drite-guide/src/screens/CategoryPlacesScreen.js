import React, { useCallback, useMemo, useState } from 'react';
import {
    View,
    Platform,
    Text,
    StyleSheet,
    TouchableOpacity,
    ScrollView,
    RefreshControl,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useNavigation, useRoute } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import colors from '../theme/colors';
import { useAppData } from '../context/AppDataContext';
import { getCategoryLabel } from '../utils/placeMeta';
import { useTranslation } from '../context/TranslationContext';
import useAppRefresh from '../hooks/useAppRefresh';
import PlaceCardList, { getListScreenPadding } from '../components/PlaceCardList';
import BackButton from '../components/BackButton';
import useDeviceLayout from '../hooks/useDeviceLayout';

export default function CategoryPlacesScreen() {
    const navigation = useNavigation();
    const route = useRoute();
    const { places, cities, getCategoryById, getCityById } = useAppData();
    const { t, tc, language } = useTranslation();
    const { isRefreshing, refreshApp } = useAppRefresh();
    const { contentWidth } = useDeviceLayout();
    const screenPadding = getListScreenPadding(contentWidth);
    const [selectedCityId, setSelectedCityId] = useState(null);

    const categoryId = route.params?.categoryId;
    const categoryLabel =
        getCategoryById(categoryId)?.name ||
        route.params?.categoryLabel ||
        t('common.category');
    const matchesCategory = useCallback((place) => {
        if (categoryId === 'religious_sites') {
            return ['religious_sites', 'mosques', 'churches'].includes(place.categoryId);
        }

        return (
            place.categoryId === categoryId ||
            String(place.categoryId) === String(categoryId) ||
            place.legacyId === categoryId
        );
    }, [categoryId]);

    const idsMatch = (left, right) =>
        left === right || String(left) === String(right);

    const getCityName = (cityId) => {
        return getCityById(cityId)?.name || t('common.unknownCityTitle');
    };

    const categoryPlaces = useMemo(() => {
        return places
            .filter(Boolean)
            .filter(matchesCategory);
    }, [matchesCategory, places]);

    const citiesWithCategoryPlaces = useMemo(() => {
        return cities
            .filter((city) =>
                categoryPlaces.some((place) => idsMatch(place.cityId, city?.id))
            )
            .sort((left, right) =>
                String(left?.name || '').localeCompare(String(right?.name || ''))
            );
    }, [categoryPlaces, cities]);

    const filteredPlaces = useMemo(() => {
        const nextPlaces = selectedCityId
            ? categoryPlaces.filter((place) => idsMatch(place.cityId, selectedCityId))
            : categoryPlaces;

        return [...nextPlaces].sort((a, b) => Number(b.rating || 0) - Number(a.rating || 0));
    }, [categoryPlaces, selectedCityId]);

    const handlePlacePress = (place) => {
        navigation.navigate('PlaceDetails', {
            placeId: place?.id,
            place,
        });
    };

    const renderCityFilter = () => (
        <View style={styles.filterSection}>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterChipsContent}
            >
                <TouchableOpacity
                    style={[
                        styles.filterChip,
                        !selectedCityId && styles.filterChipActive,
                    ]}
                    activeOpacity={0.85}
                    onPress={() => setSelectedCityId(null)}
                >
                    <Text
                        style={[
                            styles.filterChipText,
                            !selectedCityId && styles.filterChipTextActive,
                        ]}
                    >
                        {t('home.allCities')}
                    </Text>
                </TouchableOpacity>

                {citiesWithCategoryPlaces.map((city) => {
                    const isActive = idsMatch(selectedCityId, city?.id);

                    return (
                        <TouchableOpacity
                            key={city?.id || city?.legacyId || city?.name}
                            style={[
                                styles.filterChip,
                                isActive && styles.filterChipActive,
                            ]}
                            activeOpacity={0.85}
                            onPress={() => setSelectedCityId(city?.id)}
                        >
                            <Text
                                style={[
                                    styles.filterChipText,
                                    isActive && styles.filterChipTextActive,
                                ]}
                                numberOfLines={1}
                            >
                                {city.name}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {selectedCityId ? (
                <TouchableOpacity
                    style={styles.clearFilterButton}
                    activeOpacity={0.85}
                    onPress={() => setSelectedCityId(null)}
                >
                    <Ionicons name="close" size={16} color={colors.primary} />
                    <Text style={styles.clearFilterText}>{t('common.clear')}</Text>
                </TouchableOpacity>
            ) : null}
        </View>
    );

    return (
        <View style={styles.screen}>
            <SafeAreaView edges={['top']} style={styles.safeArea}>
                <StatusBar style="dark" />

                <ScrollView
                    showsVerticalScrollIndicator={false}
                    contentContainerStyle={[styles.content, { paddingHorizontal: screenPadding }]}
                    refreshControl={
                        <RefreshControl
                            refreshing={isRefreshing}
                            onRefresh={refreshApp}
                            tintColor={colors.primary}
                            colors={[colors.primary]}
                        />
                    }
                >
                    <BackButton style={styles.backButton} keepSpace={false} />
                    <View style={styles.headerBlock}>
                        <Text style={styles.title}>{categoryLabel}</Text>
                        <Text style={styles.subtitle}>
                            {tc('common.countPlacesFound', filteredPlaces.length)}
                        </Text>
                    </View>

                    {renderCityFilter()}

                    {filteredPlaces.length > 0 ? (
                        <PlaceCardList
                            places={filteredPlaces}
                            onPlacePress={handlePlacePress}
                            getSubtitle={(place) => `${getCategoryLabel(place.categoryId, place.categoryName, language)} • ${getCityName(place.cityId)}`}
                            noDescriptionText={t('common.noDescription')}
                        />
                    ) : (
                        <View style={styles.emptyState}>
                            <Ionicons name="grid-outline" size={40} color={colors.primary} />
                            <Text style={styles.emptyStateTitle}>{t('listing.noPlacesYet')}</Text>
                            <Text style={styles.emptyStateText}>
                                {selectedCityId
                                    ? t('listing.noFilteredPlaces')
                                    : t('listing.noCategoryPlaces')}
                            </Text>
                        </View>
                    )}
                </ScrollView>
            </SafeAreaView>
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

    headerBlock: {
        marginTop: 10,
        marginBottom: 20,
    },

    title: {
        fontSize: 28,
        fontWeight: '700',
        color: colors.black,
    },

    subtitle: {
        marginTop: 4,
        fontSize: 14,
        color: '#6B7280',
    },

    backButton: {
        marginTop: 8,
        marginBottom: 6,
    },

    filterSection: {
        marginBottom: 18,
    },

    filterChipsContent: {
        gap: 10,
        paddingRight: 4,
    },

    filterChip: {
        minHeight: 40,
        maxWidth: 180,
        paddingHorizontal: 14,
        borderRadius: 999,
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: '#ECECEC',
        alignItems: 'center',
        justifyContent: 'center',
    },

    filterChipActive: {
        backgroundColor: colors.primary,
        borderColor: colors.primary,
    },

    filterChipText: {
        fontSize: 13,
        fontWeight: '700',
        color: '#555',
    },

    filterChipTextActive: {
        color: colors.white,
    },

    clearFilterButton: {
        marginTop: 10,
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 36,
        paddingHorizontal: 12,
        borderRadius: 999,
        backgroundColor: '#FFF1F1',
    },

    clearFilterText: {
        marginLeft: 4,
        fontSize: 13,
        fontWeight: '700',
        color: colors.primary,
    },

    emptyState: {
        backgroundColor: colors.white,
        borderRadius: 22,
        paddingVertical: 36,
        paddingHorizontal: 24,
        alignItems: 'center',
        justifyContent: 'center',
    },

    emptyStateTitle: {
        marginTop: 10,
        marginBottom: 6,
        fontSize: 18,
        fontWeight: '700',
        color: colors.black,
    },

    emptyStateText: {
        fontSize: 13,
        color: '#6B7280',
        textAlign: 'center',
        lineHeight: 20,
    },
});
