import React from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';

import { theme } from '../theme/theme';
import type { RootTabParamList } from '../navigation/types';

type TabName = keyof RootTabParamList;

const TAB_META: Record<
  TabName,
  {
    label: string;
    active: keyof typeof Ionicons.glyphMap;
    inactive: keyof typeof Ionicons.glyphMap;
  }
> = {
  Home: { label: 'Home', active: 'home', inactive: 'home-outline' },
  History: { label: 'History', active: 'time', inactive: 'time-outline' },
  Scan: { label: 'Scan', active: 'camera', inactive: 'camera-outline' },
  Community: {
    label: 'Community',
    active: 'git-network',
    inactive: 'git-network-outline',
  },
  Profile: { label: 'Profile', active: 'person', inactive: 'person-outline' },
};

const BAR_HEIGHT = 74;
/** Extra transparent space above the bar where the scan button rises. */
const SCAN_STAGE = 24;
const SCAN_BUTTON_SIZE = 58;
const SCAN_INNER_SIZE = 46;

export default function FoodTabBar({
  state,
  descriptors,
  navigation,
  insets,
}: BottomTabBarProps) {
  const [keyboardVisible, setKeyboardVisible] = React.useState(false);

  React.useEffect(() => {
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () =>
      setKeyboardVisible(true)
    );
    const hide = Keyboard.addListener(hideEvent, () =>
      setKeyboardVisible(false)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  if (keyboardVisible) return null;

  const navigateTo = (
    route: (typeof state.routes)[number],
    focused: boolean
  ) => {
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });
    if (!focused && !event.defaultPrevented) {
      navigation.navigate(route.name, route.params);
    }
  };

  const scanIndex = state.routes.findIndex((route) => route.name === 'Scan');
  const scanRoute = state.routes[scanIndex];
  const scanFocused = state.index === scanIndex;

  return (
    <View
      style={[
        styles.container,
        { height: BAR_HEIGHT + insets.bottom + SCAN_STAGE },
      ]}
    >
      {/* Bar surface */}
      <View style={[styles.bar, { height: BAR_HEIGHT + insets.bottom }]} />

      {/* Big Scan button */}
      {scanRoute && (
        <Pressable
          onPress={() => navigateTo(scanRoute, scanFocused)}
          style={styles.scanButton}
          accessibilityRole="button"
          accessibilityLabel="Scan"
          accessibilityState={scanFocused ? { selected: true } : {}}
        >
          <View style={styles.scanOuter}>
            <View
              style={[
                styles.scanInner,
                scanFocused && styles.scanInnerFocused,
              ]}
            >
              <Ionicons
                name={scanFocused ? 'camera' : 'camera-outline'}
                size={24}
                color={theme.colors.onPrimary}
                accessible={false}
              />
            </View>
          </View>
        </Pressable>
      )}

      {/* Tab items */}
      <View
        style={[
          styles.itemsRow,
          {
            height: BAR_HEIGHT + insets.bottom,
            paddingBottom: insets.bottom + 6,
          },
        ]}
      >
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const meta = TAB_META[route.name as TabName];
          if (!meta) return null;
          const options = descriptors[route.key]?.options;
          return (
            <Pressable
              key={route.key}
              onPress={() => navigateTo(route, focused)}
              onLongPress={() =>
                navigation.emit({ type: 'tabLongPress', target: route.key })
              }
              style={styles.item}
              accessibilityRole="button"
              accessibilityLabel={
                typeof options?.tabBarAccessibilityLabel === 'string'
                  ? options.tabBarAccessibilityLabel
                  : meta.label
              }
              accessibilityState={focused ? { selected: true } : {}}
            >
              <View style={styles.iconArea}>
                {route.name !== 'Scan' && (
                  <View
                    style={[
                      styles.iconCircle,
                      focused && styles.iconCircleActive,
                    ]}
                  >
                    <Ionicons
                      name={focused ? meta.active : meta.inactive}
                      size={22}
                      color={
                        focused
                          ? theme.colors.primary
                          : theme.colors.onSurfaceVariant
                      }
                      accessible={false}
                    />
                  </View>
                )}
              </View>
              <Text style={[styles.label, focused && styles.labelActive]}>
                {meta.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    justifyContent: 'flex-end',
  },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.colors.outlineVariant,
  },
  scanButton: {
    position: 'absolute',
    top: 6,
    left: '50%',
    marginLeft: -SCAN_BUTTON_SIZE / 2,
    width: SCAN_BUTTON_SIZE,
    height: SCAN_BUTTON_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  scanOuter: {
    width: SCAN_BUTTON_SIZE,
    height: SCAN_BUTTON_SIZE,
    borderRadius: SCAN_BUTTON_SIZE / 2,
    backgroundColor: theme.colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#1F3226',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.16,
    shadowRadius: 10,
    elevation: 6,
  },
  scanInner: {
    width: SCAN_INNER_SIZE,
    height: SCAN_INNER_SIZE,
    borderRadius: SCAN_INNER_SIZE / 2,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scanInnerFocused: {
    backgroundColor: theme.colors.brandEmerald,
  },
  itemsRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: 4,
    zIndex: 3,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  iconArea: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 54,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  iconCircleActive: {
    backgroundColor: theme.colors.primaryContainer,
    borderColor: 'rgba(0,133,77,0.16)',
  },
  label: {
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.1,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  labelActive: {
    color: theme.colors.primary,
    fontWeight: '700',
  },
});
