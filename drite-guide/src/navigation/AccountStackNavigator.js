import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { withReadableWidth } from '../components/ReadableWidth';

import AccountScreen from '../screens/AccountScreen';
import LoginScreen from '../screens/LoginScreen';
import SignupScreen from '../screens/SignupScreen';
import LanguageSettingScreen from '../screens/LanguageSettingScreen';
import NotificationSettingsScreen from '../screens/NotificationSettingsScreen';
import PrivacyPolicyScreen from '../screens/PrivacyPolicyScreen';
import TermsConditionsScreen from '../screens/TermsConditionsScreen';
import CookiePolicyScreen from '../screens/CookiePolicyScreen';
import LegalNoticeScreen from '../screens/LegalNoticeScreen';
import ProfileScreen from '../screens/ProfileScreen';
import FollowersScreen from '../screens/FollowersScreen';
import TripsScreen from '../screens/TripsScreen';
import TripDetailScreen from '../screens/TripDetailScreen';
import PlaceDetailScreen from '../screens/PlaceDetailScreen';
import NotificationsScreen from '../screens/NotificationsScreen';

const Stack = createNativeStackNavigator();

// Tablets and unfolded foldables show these screens as a readable centered column.
const ReadableAccountScreen = withReadableWidth(AccountScreen);
const ReadableLoginScreen = withReadableWidth(LoginScreen);
const ReadableSignupScreen = withReadableWidth(SignupScreen);
const ReadableLanguageSettingScreen = withReadableWidth(LanguageSettingScreen);
const ReadableNotificationSettingsScreen = withReadableWidth(NotificationSettingsScreen);
const ReadablePrivacyPolicyScreen = withReadableWidth(PrivacyPolicyScreen);
const ReadableTermsConditionsScreen = withReadableWidth(TermsConditionsScreen);
const ReadableCookiePolicyScreen = withReadableWidth(CookiePolicyScreen);
const ReadableLegalNoticeScreen = withReadableWidth(LegalNoticeScreen);
const ReadableProfileScreen = withReadableWidth(ProfileScreen);
const ReadableFollowersScreen = withReadableWidth(FollowersScreen);
const ReadableTripsScreen = withReadableWidth(TripsScreen);
const ReadableTripDetailScreen = withReadableWidth(TripDetailScreen);
const ReadablePlaceDetailScreen = withReadableWidth(PlaceDetailScreen);
const ReadableNotificationsScreen = withReadableWidth(NotificationsScreen);

export default function AccountStackNavigator() {
    return (
        <Stack.Navigator
            screenOptions={{
                headerShown: false,
                gestureEnabled: true,
            }}
        >
            <Stack.Screen name="AccountMain" component={ReadableAccountScreen} />
            <Stack.Screen name="Login" component={ReadableLoginScreen} />
            <Stack.Screen name="Signup" component={ReadableSignupScreen} />
            <Stack.Screen
                name="LanguageSettings"
                component={ReadableLanguageSettingScreen}
            />
            <Stack.Screen
                name="NotificationsSettings"
                component={ReadableNotificationSettingsScreen}
            />
            <Stack.Screen
                name="PrivacyPolicy"
                component={ReadablePrivacyPolicyScreen}
            />
            <Stack.Screen
                name="TermsConditions"
                component={ReadableTermsConditionsScreen}
            />
            <Stack.Screen
                name="CookiePolicy"
                component={ReadableCookiePolicyScreen}
            />
            <Stack.Screen
                name="LegalNotice"
                component={ReadableLegalNoticeScreen}
            />
            <Stack.Screen name="Profile" component={ReadableProfileScreen} />
            <Stack.Screen name="FollowersList" component={ReadableFollowersScreen} />
            <Stack.Screen name="FollowingList" component={ReadableFollowersScreen} />
            <Stack.Screen name="Trips" component={ReadableTripsScreen} />
            <Stack.Screen name="TripDetails" component={ReadableTripDetailScreen} />
            <Stack.Screen name="PlaceDetails" component={ReadablePlaceDetailScreen} />
            <Stack.Screen name="Notifications" component={ReadableNotificationsScreen} />
        </Stack.Navigator>
    );
}
