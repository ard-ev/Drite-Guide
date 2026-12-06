import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';
import HomeScreen from '../screens/HomeScreen';
import CategoryPlacesScreen from '../screens/CategoryPlacesScreen';
import CityPlacesScreen from '../screens/CityPlacesScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FollowersScreen from '../screens/FollowersScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableCategoryPlacesScreen = withReadableWidth(CategoryPlacesScreen);
const ReadableCityPlacesScreen = withReadableWidth(CityPlacesScreen);
const ReadablePlaceDetailScreen = withReadableWidth(PlaceDetailScreen);
const ReadableProfileScreen = withReadableWidth(ProfileScreen);
const ReadableFollowersScreen = withReadableWidth(FollowersScreen);

export default function HomeStackNavigator() {
    return (
        <Stack.Navigator
            screenOptions={{
                headerShown: false,
                gestureEnabled: true,
            }}
        >
            <Stack.Screen name="HomeMain" component={HomeScreen} />
            <Stack.Screen name="CategoryPlaces" component={ReadableCategoryPlacesScreen} />
            <Stack.Screen name="CityPlaces" component={ReadableCityPlacesScreen} />
            <Stack.Screen name="PlaceDetails" component={ReadablePlaceDetailScreen} />
            <Stack.Screen name="Profile" component={ReadableProfileScreen} />
            <Stack.Screen name="FollowersList" component={ReadableFollowersScreen} />
            <Stack.Screen name="FollowingList" component={ReadableFollowersScreen} />
        </Stack.Navigator>
    );
}
