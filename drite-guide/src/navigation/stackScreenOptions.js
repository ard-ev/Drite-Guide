import { useMemo } from 'react';
import useDeviceLayout from '../hooks/useDeviceLayout';

// Shared options for the tab stacks. iOS only starts the back swipe at the
// left screen edge; when the side menu bar sits there (tablets, foldables)
// that edge is the bar, so on those layouts the swipe works from anywhere.
export default function useStackScreenOptions() {
    const { menuPosition, isWide } = useDeviceLayout();
    const fullScreenGestureEnabled = isWide || menuPosition !== 'bottom';

    return useMemo(() => ({
        headerShown: false,
        gestureEnabled: true,
        fullScreenGestureEnabled,
    }), [fullScreenGestureEnabled]);
}
