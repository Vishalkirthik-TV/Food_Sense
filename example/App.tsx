import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import HomeScreen from './src/screens/HomeScreen';
import ScanScreen from './src/screens/ScanScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import HistoryDetailScreen from './src/screens/HistoryDetailScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import CallManufacturerScreen from './src/screens/CallManufacturerScreen';
import ActiveCallScreen from './src/screens/ActiveCallScreen';
import { theme } from './src/theme/theme';
import type {
  HistoryStackParamList,
  RootStackParamList,
  RootTabParamList,
} from './src/navigation/types';

type ScanStackParamList = {
  ScanMain: undefined;
};

const ScanStack = createNativeStackNavigator<ScanStackParamList>();

function ScanStackScreen() {
  return (
    <ScanStack.Navigator screenOptions={{ headerShown: false }}>
      <ScanStack.Screen name="ScanMain" component={ScanScreen} />
    </ScanStack.Navigator>
  );
}

const Tab = createBottomTabNavigator<RootTabParamList>();

const RootStack = createNativeStackNavigator<RootStackParamList>();

const HistoryStack = createNativeStackNavigator<HistoryStackParamList>();

function NavigationHeaderTitle({
  icon,
  eyebrow,
  title,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  eyebrow: string;
  title: string;
}) {
  return (
    <View style={styles.headerTitle}>
      <View style={styles.headerTitleIcon}>
        <Ionicons
          name={icon}
          size={19}
          color={theme.colors.primary}
          accessible={false}
        />
      </View>
      <View>
        <Text style={styles.headerTitleEyebrow}>{eyebrow}</Text>
        <Text style={styles.headerTitleText}>{title}</Text>
      </View>
    </View>
  );
}

function HistoryStackScreen() {
  return (
    <HistoryStack.Navigator
      screenOptions={{
        contentStyle: { backgroundColor: theme.colors.background },
        headerStyle: { backgroundColor: theme.colors.background },
        headerShadowVisible: false,
        headerTintColor: theme.colors.onSurface,
        headerTitleAlign: 'left',
      }}
    >
      <HistoryStack.Screen
        name="HistoryList"
        component={HistoryScreen}
        options={{
          headerTitle: () => (
            <NavigationHeaderTitle
              icon="time-outline"
              eyebrow="YOUR FOOD JOURNAL"
              title="Scan History"
            />
          ),
        }}
      />
      <HistoryStack.Screen
        name="HistoryDetail"
        component={HistoryDetailScreen}
        options={{ title: 'Scan Details' }}
      />
    </HistoryStack.Navigator>
  );
}

function TabBarButton(props: BottomTabBarButtonProps) {
  const pressableProps = { ...props };
  delete pressableProps.href;
  delete pressableProps.pressColor;
  delete pressableProps.pressOpacity;
  delete pressableProps.hoverEffect;
  delete pressableProps.android_ripple;

  return <Pressable {...pressableProps} />;
}

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.onSurfaceVariant,
        tabBarButton: TabBarButton,
        tabBarStyle: {
          backgroundColor: theme.colors.surface,
          borderTopColor: theme.colors.outline,
          borderTopWidth: 1,
          elevation: 0,
          paddingTop: 7,
          minHeight: 62,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '600',
        },
        headerStyle: { backgroundColor: theme.colors.surface },
        headerShadowVisible: false,
        headerTintColor: theme.colors.onSurface,
        tabBarIcon: ({ focused, color, size }) => {
          const icons: Record<
            keyof RootTabParamList,
            keyof typeof Ionicons.glyphMap
          > = {
            Home: focused ? 'home' : 'home-outline',
            Scan: focused ? 'camera' : 'camera-outline',
            History: focused ? 'time' : 'time-outline',
            Profile: focused ? 'person' : 'person-outline',
          };
          return (
            <Ionicons
              name={icons[route.name]}
              size={size}
              color={color}
              accessible={false}
            />
          );
        },
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ headerShown: false }}
      />
      <Tab.Screen
        name="Scan"
        component={ScanStackScreen}
        options={{ headerShown: false, title: 'Scan' }}
      />
      <Tab.Screen
        name="History"
        component={HistoryStackScreen}
        options={{ headerShown: false, title: 'History' }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          headerTitle: () => (
            <NavigationHeaderTitle
              icon="person-outline"
              eyebrow="MADE FOR YOU"
              title="Profile"
            />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

export default function App() {
  return (
    <NavigationContainer>
      <RootStack.Navigator
        screenOptions={{
          contentStyle: { backgroundColor: theme.colors.background },
          headerStyle: { backgroundColor: theme.colors.background },
          headerShadowVisible: false,
          headerTintColor: theme.colors.onSurface,
        }}
      >
        <RootStack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="CallManufacturer"
          component={CallManufacturerScreen}
          options={{ title: 'Call Manufacturer' }}
        />
        <RootStack.Screen
          name="ActiveCall"
          component={ActiveCallScreen}
          options={{
            title: 'Live AI Call',
            headerBackVisible: false,
          }}
        />
      </RootStack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  headerTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitleIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  headerTitleEyebrow: {
    color: theme.colors.secondary,
    fontSize: 8,
    lineHeight: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  headerTitleText: {
    color: theme.colors.onSurface,
    fontSize: 17,
    lineHeight: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
});
