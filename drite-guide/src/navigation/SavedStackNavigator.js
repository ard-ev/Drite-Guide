import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';
import SavedScreen from '../screens/SavedScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import TripDetailScreen from '../screens/TripDetailScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableSavedScreenWide = withReadableWidth(SavedScreen, 900);
const ReadablePlaceDetailScreen = withReadableWidth(PlaceDetailScreen);
const ReadableTripDetailScreen = withReadableWidth(TripDetailScreen);

export default function SavedStackNavigator() {
    return (
        <Stack.Navigator
            screenOptions={{
                headerShown: false,
                gestureEnabled: true,
            }}
        >
            <Stack.Screen name="SavedMain" component={ReadableSavedScreenWide} />
            <Stack.Screen name="PlaceDetails" component={ReadablePlaceDetailScreen} />
            <Stack.Screen name="TripDetails" component={ReadableTripDetailScreen} />
        </Stack.Navigator>
    );
}
