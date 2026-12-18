package expo.modules.volumekey

import android.view.KeyEvent
import android.view.Window
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Emits `onVolumeUpDoublePress` when the hardware volume-up key is pressed twice
 * in quick succession.
 *
 * The key events are observed by wrapping the Activity window's callback, so the
 * volume key keeps its normal behaviour - we never consume the event.
 */
class VolumeKeyModule : Module() {
  private var lastVolumeUpPressAt = 0L
  private var patchedWindow: Window? = null
  private var originalCallback: Window.Callback? = null

  private fun installKeyInterceptor() {
    val window = appContext.currentActivity?.window ?: return
    if (patchedWindow === window) {
      return
    }
    restoreKeyInterceptor()

    val original = window.callback ?: return
    patchedWindow = window
    originalCallback = original

    window.callback = object : Window.Callback by original {
      override fun dispatchKeyEvent(event: KeyEvent?): Boolean {
        if (event != null) {
          maybeHandleVolumeUp(event)
        }
        return original.dispatchKeyEvent(event)
      }
    }
  }

  private fun maybeHandleVolumeUp(event: KeyEvent) {
    if (
      event.keyCode != KeyEvent.KEYCODE_VOLUME_UP ||
      event.action != KeyEvent.ACTION_DOWN ||
      event.repeatCount != 0
    ) {
      return
    }

    val now = System.currentTimeMillis()
    if (lastVolumeUpPressAt > 0 && now - lastVolumeUpPressAt <= DOUBLE_PRESS_WINDOW_MS) {
      lastVolumeUpPressAt = 0L
      sendEvent(ON_VOLUME_UP_DOUBLE_PRESS)
    } else {
      lastVolumeUpPressAt = now
    }
  }

  private fun restoreKeyInterceptor() {
    val window = patchedWindow
    val original = originalCallback
    if (window != null && original != null && window.callback !== original) {
      window.callback = original
    }
    patchedWindow = null
    originalCallback = null
    lastVolumeUpPressAt = 0L
  }

  override fun definition() = ModuleDefinition {
    Name("VolumeKey")
    Events(ON_VOLUME_UP_DOUBLE_PRESS)

    OnCreate {
      installKeyInterceptor()
    }

    OnActivityEntersForeground {
      installKeyInterceptor()
    }

    OnActivityEntersBackground {
      restoreKeyInterceptor()
    }

    OnActivityDestroys {
      restoreKeyInterceptor()
    }

    OnDestroy {
      restoreKeyInterceptor()
    }
  }

  companion object {
    const val ON_VOLUME_UP_DOUBLE_PRESS = "onVolumeUpDoublePress"
    private const val DOUBLE_PRESS_WINDOW_MS = 650L
  }
}
