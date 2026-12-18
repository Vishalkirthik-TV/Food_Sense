import { Platform } from 'react-native';
import { requireNativeModule, type EventSubscription } from 'expo';

export const VOLUME_UP_DOUBLE_PRESS_EVENT = 'onVolumeUpDoublePress';

type VolumeKeyModuleEvents = {
  onVolumeUpDoublePress: () => void;
};

type VolumeKeyModule = {
  addListener<K extends keyof VolumeKeyModuleEvents>(
    eventName: K,
    listener: VolumeKeyModuleEvents[K]
  ): EventSubscription;
};

let volumeKeyModule: VolumeKeyModule | null = null;

if (Platform.OS === 'android') {
  try {
    volumeKeyModule = requireNativeModule<VolumeKeyModule>('VolumeKey');
  } catch {
    // Native module isn't part of this build (e.g. Expo Go): feature is a no-op.
    volumeKeyModule = null;
  }
}

/**
 * Subscribes to a double-press of the hardware volume-up key.
 * Returns a no-op subscription on platforms without the native module.
 */
export function addVolumeUpDoublePressListener(
  listener: () => void
): EventSubscription {
  if (!volumeKeyModule) {
    return { remove: () => {} };
  }
  return volumeKeyModule.addListener(VOLUME_UP_DOUBLE_PRESS_EVENT, listener);
}
