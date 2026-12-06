import React from 'react';
import { Platform } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { CommonActions } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import HomeStackNavigator from './HomeStackNavigator';
import ExploreStackNavigator from './ExploreStackNavigator';
import SavedStackNavigator from './SavedStackNavigator';
import AccountStackNavigator from './AccountStackNavigator';
import colors from '../theme/colors';
import { useTranslation } from '../context/TranslationContext';
import { useAuth } from '../context/AuthContext';
import { getTabBarLayout } from './tabBarLayout';
import SideTabBar from './SideTabBar';
import useDeviceLayout from '../hooks/useDeviceLayout';

const Tab = createBottomTabNavigator();
const TAB_ROOT_SCREENS = {
  Home: 'HomeMain',
  Explore: 'ExploreMain',
  Saved: 'SavedMain',
  Account: 'AccountMain',
};

export default function TabNavigator() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { tripInvites } = useAuth();
  const pendingInviteCount = tripInvites?.length || 0;
  // Bottom bar on phones and portrait tablets; vertical bar on the left for
  // landscape tablets / unfolded foldables and on the right for folded ones.
  const { menuPosition } = useDeviceLayout();
  const isSideMenu = menuPosition === 'left' || menuPosition === 'right';

  return (
    <SafeAreaView edges={Platform.OS === 'android' ? ['left', 'right'] : []} style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
    <Tab.Navigator
      safeAreaInsets={Platform.OS === 'android' ? { left: 0, right: 0 } : undefined}
      tabBar={isSideMenu ? (props) => <SideTabBar {...props} side={menuPosition} /> : undefined}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarPosition: isSideMenu ? menuPosition : 'bottom',
        tabBarShowLabel: true,
        tabBarStyle: {
          ...getTabBarLayout(Platform.OS, insets.bottom),
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          backgroundColor: '#FFFFFF',
          borderTopWidth: 0,
          boxShadow: '0 -4px 14px rgba(0,0,0,0.06)',
          elevation: 10,
        },
        tabBarLabelStyle: {
          fontSize: 12,
          fontWeight: '600',
          marginTop: 4,
        },
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: '#9CA3AF',
        tabBarIcon: ({ color, size }) => {
          let iconName = 'ellipse-outline';

          if (route.name === 'Home') iconName = 'home-outline';
          if (route.name === 'Explore') iconName = 'map-outline';
          if (route.name === 'Saved') iconName = 'bookmark-outline';
          if (route.name === 'Account') iconName = 'person-circle-outline';

          return <Ionicons name={iconName} size={size || 24} color={color} />;
        },
      })}
    >
      {[ 
        ['Home', HomeStackNavigator],
        ['Explore', ExploreStackNavigator],
        ['Saved', SavedStackNavigator],
        ['Account', AccountStackNavigator],
      ].map(([name, component]) => (
        <Tab.Screen
          key={name}
          name={name}
          component={component}
          options={{
            tabBarLabel: t(`tabs.${name.toLowerCase()}`),
            // Pending trip invitations show as a badge on the Saved tab,
            // where trips live.
            tabBarBadge: name === 'Saved' && pendingInviteCount > 0 ? pendingInviteCount : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.primary, color: '#FFFFFF' },
          }}
          listeners={({ navigation }) => ({
            tabPress: (event) => {
              const state = navigation.getState();
              const isFocused = state.routes[state.index]?.name === name;

              if (!isFocused) {
                return;
              }

              event.preventDefault();

              navigation.dispatch(
                CommonActions.navigate({
                  name,
                  params: {
                    screen: TAB_ROOT_SCREENS[name],
                    params: {
                      refreshKey: Date.now(),
                    },
                  },
                })
              );
            },
          })}
        />
      ))}
    </Tab.Navigator>
    </SafeAreaView>
  );
}
