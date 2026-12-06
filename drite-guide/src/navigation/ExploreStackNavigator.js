import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';
import ExploreScreen from '../screens/ExploreScreen';
import CityPlacesScreen from '../screens/CityPlacesScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableCityPlacesScreen = withReadableWidth(CityPlacesScreen);
const ReadablePlaceDetailScreen = withReadableWidth(PlaceDetailScreen);

export default function ExploreStackNavigator() {
    return (
        <Stack.Navigator
            screenOptions={{
                headerShown: false,
                gestureEnabled: true,
            }}
        >
            <Stack.Screen name="ExploreMain" component={ExploreScreen} />
            <Stack.Screen name="CityPlaces" component={ReadableCityPlacesScreen} />
            <Stack.Screen name="PlaceDetails" component={ReadablePlaceDetailScreen} />
        </Stack.Navigator>
    );
}