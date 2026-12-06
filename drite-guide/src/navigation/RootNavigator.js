import React from 'react';
import TabNavigator from './TabNavigator';
import TripInviteNotifier from '../components/TripInviteNotifier';

export default function RootNavigator() {
    return (
        <>
            <TabNavigator />
            <TripInviteNotifier />
        </>
    );
}
