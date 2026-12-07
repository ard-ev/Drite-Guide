import { Alert, Platform } from 'react-native';

// react-native-web ships Alert.alert as a no-op, so on the web every
// confirmation (remove place, delete trip, remove member, ...) silently did
// nothing. Map it to the browser's own dialogs instead.
export function installWebAlertPolyfill() {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || Alert.__driteWebPolyfill) {
    return;
  }

  Alert.alert = (title, message, buttons) => {
    const text = [title, message].filter(Boolean).join('\n\n');
    const list = Array.isArray(buttons) ? buttons.filter(Boolean) : [];

    if (list.length <= 1) {
      window.alert(text);
      list[0]?.onPress?.();
      return;
    }

    const cancelButton = list.find((button) => button.style === 'cancel');
    const actionButton = [...list].reverse().find((button) => button !== cancelButton);

    if (window.confirm(text || actionButton?.text || '')) {
      actionButton?.onPress?.();
    } else {
      cancelButton?.onPress?.();
    }
  };
  Alert.__driteWebPolyfill = true;
}
