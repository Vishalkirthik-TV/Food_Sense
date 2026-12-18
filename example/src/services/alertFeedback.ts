import { Platform, Vibration } from 'react-native';

export type AlertSeverity = 'high' | 'medium';

/**
 * Strong, unmistakable vibration for allergen alerts.
 * Android gets a multi-pulse pattern; iOS only supports a fixed haptic,
 * so it gets a single long buzz.
 */
export function vibrateAllergenAlert(severity: AlertSeverity = 'high') {
  Vibration.cancel();
  if (Platform.OS === 'android') {
    Vibration.vibrate(
      severity === 'high'
        ? [0, 340, 120, 340, 120, 600]
        : [0, 200, 100, 200]
    );
  } else {
    Vibration.vibrate(severity === 'high' ? 600 : 300);
  }
}
