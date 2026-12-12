import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';
import useStackScreenOptions from './stackScreenOptions';
import SavedScreen, { SAVED_MAX_WIDTH } from '../screens/SavedScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import TripDetailScreen from '../screens/TripDetailScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableSavedScreenWide = withReadableWidth(SavedScreen, SAVED_MAX_WIDTH);
const ReadableTripDetailScreen = withReadableWidth(TripDetailScreen);

export default function SavedStackNavigator() {
    const screenOptions = useStackScreenOptions();

    return (
        <Stack.Navigator
            screenOptions={screenOptions}
        >
            <Stack.Screen name="SavedMain" component={ReadableSavedScreenWide} />
            <Stack.Screen name="PlaceDetails" component={PlaceDetailScreen} />
            <Stack.Screen name="TripDetails" component={ReadableTripDetailScreen} />
        </Stack.Navigator>
    );
}
