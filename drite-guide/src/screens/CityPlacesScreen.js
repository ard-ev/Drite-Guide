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

export default function CityPlacesScreen() {
    const navigation = useNavigation();
    const route = useRoute();
    const { places, categories, getCityById } = useAppData();
    const { t, tc, language } = useTranslation();
    const { isRefreshing, refreshApp } = useAppRefresh();
    const { contentWidth } = useDeviceLayout();
    const screenPadding = getListScreenPadding(contentWidth);
    const [selectedCategoryId, setSelectedCategoryId] = useState(null);

    const cityId = route.params?.cityId;
    const city = getCityById(cityId);
    const idsMatch = useCallback((left, right) =>
        left === right || String(left) === String(right), []);

    const matchesCity = useCallback((place) =>
        idsMatch(place.cityId, cityId) ||
        place.legacyId === cityId, [cityId, idsMatch]);

    const matchesCategory = useCallback((place, categoryId) => {
        if (!categoryId) {
            return true;
        }

        if (categoryId === 'religious_sites') {
            return ['religious_sites', 'mosques', 'churches'].includes(place.categoryId);
        }

        return idsMatch(place.categoryId, categoryId);
    }, [idsMatch]);

    const cityPlaces = useMemo(() => {
        return places
            .filter(Boolean)
            .filter(matchesCity);
    }, [matchesCity, places]);

    const categoriesWithCityPlaces = useMemo(() => {
        return categories
            .filter((category) =>
                cityPlaces.some((place) => matchesCategory(place, category?.id))
            )
            .sort((left, right) =>
                String(left?.name || '').localeCompare(String(right?.name || ''))
            );
    }, [categories, cityPlaces, matchesCategory]);

    const filteredPlaces = useMemo(() => {
        return cityPlaces.filter((place) =>
            matchesCategory(place, selectedCategoryId)
        );
    }, [cityPlaces, matchesCategory, selectedCategoryId]);

    const handlePlacePress = (place) => {
        navigation.navigate('PlaceDetails', {
            placeId: place?.id,
            place,
        });
    };

    const renderCategoryFilter = () => (
        <View style={styles.filterSection}>
            <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.filterChipsContent}
            >
                <TouchableOpacity
                    style={[
                        styles.filterChip,
                        !selectedCategoryId && styles.filterChipActive,
                    ]}
                    activeOpacity={0.85}
                    onPress={() => setSelectedCategoryId(null)}
                >
                    <Text
                        style={[
                            styles.filterChipText,
                            !selectedCategoryId && styles.filterChipTextActive,
                        ]}
                    >
                        {t('explore.allCategories')}
                    </Text>
                </TouchableOpacity>

                {categoriesWithCityPlaces.map((category) => {
                    const isActive = idsMatch(selectedCategoryId, category?.id);

                    return (
                        <TouchableOpacity
                            key={category?.id || category?.legacyId || category?.name}
                            style={[
                                styles.filterChip,
                                isActive && styles.filterChipActive,
                            ]}
                            activeOpacity={0.85}
                            onPress={() => setSelectedCategoryId(category?.id)}
                        >
                            <Text
                                style={[
                                    styles.filterChipText,
                                    isActive && styles.filterChipTextActive,
                                ]}
                                numberOfLines={1}
                            >
                                {category.name}
                            </Text>
                        </TouchableOpacity>
                    );
                })}
            </ScrollView>

            {selectedCategoryId ? (
                <TouchableOpacity
                    style={styles.clearFilterButton}
                    activeOpacity={0.85}
                    onPress={() => setSelectedCategoryId(null)}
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
                        <Text style={styles.title}>{city?.name || t('common.city')}</Text>
                        <Text style={styles.subtitle}>
                            {tc('common.countPlacesFound', filteredPlaces.length)}
                        </Text>
                    </View>

                    {renderCategoryFilter()}

                    {filteredPlaces.length > 0 ? (
                        <PlaceCardList
                            places={filteredPlaces}
                            onPlacePress={handlePlacePress}
                            getSubtitle={(place) => getCategoryLabel(place.categoryId, place.categoryName, language)}
                            noDescriptionText={t('common.noDescription')}
                        />
                    ) : (
                        <View style={styles.emptyState}>
                            <Ionicons
                                name="location-outline"
                                size={40}
                                color={colors.primary}
                            />
                            <Text style={styles.emptyStateTitle}>{t('listing.noPlacesYet')}</Text>
                            <Text style={styles.emptyStateText}>
                                {selectedCategoryId
                                    ? t('listing.noFilteredPlaces')
                                    : t('listing.noCityPlaces')}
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
