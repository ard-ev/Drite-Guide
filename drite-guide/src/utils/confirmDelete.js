import { Alert, Platform } from 'react-native';

// The same "are you sure?" step for every delete in the app: Cancel and a
// red Delete (or Remove) button. Alert.alert has no buttons on web, so the
// browser's confirm dialog stands in there.
export default function confirmDelete({ t, title, message = '', confirmLabel, onConfirm }) {
  const confirmText = confirmLabel || t('common.delete');

  if (Platform.OS === 'web') {
    const question = [title, message].filter(Boolean).join('\n\n');
    if (typeof window !== 'undefined' && window.confirm(question)) {
      onConfirm?.();
    }
    return;
  }

  Alert.alert(title, message, [
    { text: t('common.cancel'), style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: () => onConfirm?.() },
  ]);
}
