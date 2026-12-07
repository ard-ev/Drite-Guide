import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';
import useStackScreenOptions from './stackScreenOptions';
import HomeScreen from '../screens/HomeScreen';
import CategoryPlacesScreen from '../screens/CategoryPlacesScreen';
import CityPlacesScreen from '../screens/CityPlacesScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FollowersScreen from '../screens/FollowersScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableProfileScreen = withReadableWidth(ProfileScreen);
const ReadableFollowersScreen = withReadableWidth(FollowersScreen);

export default function HomeStackNavigator() {
    const screenOptions = useStackScreenOptions();

    return (
        <Stack.Navigator
            screenOptions={screenOptions}
        >
            <Stack.Screen name="HomeMain" component={HomeScreen} />
            <Stack.Screen name="CategoryPlaces" component={CategoryPlacesScreen} />
            <Stack.Screen name="CityPlaces" component={CityPlacesScreen} />
            <Stack.Screen name="PlaceDetails" component={PlaceDetailScreen} />
            <Stack.Screen name="Profile" component={ReadableProfileScreen} />
            <Stack.Screen name="FollowersList" component={ReadableFollowersScreen} />
            <Stack.Screen name="FollowingList" component={ReadableFollowersScreen} />
        </Stack.Navigator>
    );
}
