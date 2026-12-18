import * as React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import {
  createBottomTabNavigator,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import {
  Animated,
  Image,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import HomeScreen from './src/screens/HomeScreen';
import ScanScreen from './src/screens/ScanScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import HistoryDetailScreen from './src/screens/HistoryDetailScreen';
import DetailedReportScreen from './src/screens/DetailedReportScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import CallManufacturerScreen from './src/screens/CallManufacturerScreen';
import ActiveCallScreen from './src/screens/ActiveCallScreen';
import OnboardingScreen from './src/screens/OnboardingScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import FoodIntelligenceScreen from './src/screens/FoodIntelligenceScreen';
import FoodTabBar from './src/components/FoodTabBar';
import { useAppData } from './src/context/AppContext';
import { useAuth } from './src/context/AuthContext';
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

function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <FoodTabBar {...props} />}
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.surface },
        headerShadowVisible: false,
        headerTintColor: theme.colors.onSurface,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{ headerShown: false }}
      />
      <Tab.Screen
        name="History"
        component={HistoryStackScreen}
        options={{ headerShown: false, title: 'History' }}
      />
      <Tab.Screen
        name="Scan"
        component={ScanStackScreen}
        options={{ headerShown: false, title: 'Scan' }}
      />
      <Tab.Screen
        name="Community"
        component={FoodIntelligenceScreen}
        options={{ headerShown: false, title: 'Community' }}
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

function BootScreen() {
  return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />;
}

export default function App() {
  const { isLoaded } = useAppData();
  const { isAuthLoaded, user, hasCompletedOnboarding, isAccountProfileLoaded } =
    useAuth();
  const [splashAnimationDone, setSplashAnimationDone] =
    React.useState(false);
  const splashOpacity = React.useRef(new Animated.Value(1)).current;
  const splashVisible =
    !splashAnimationDone ||
    !isLoaded ||
    !isAuthLoaded ||
    (!!user && !isAccountProfileLoaded);

  React.useEffect(() => {
    const timer = setTimeout(() => {
      Animated.timing(splashOpacity, {
        toValue: 0,
        duration: 420,
        useNativeDriver: true,
      }).start(() => setSplashAnimationDone(true));
    }, 950);
    return () => clearTimeout(timer);
  }, [splashOpacity]);

  return (
    <View style={{ flex: 1 }}>
      <NavigationContainer>
        <RootStack.Navigator
          screenOptions={{
            contentStyle: { backgroundColor: theme.colors.background },
            headerStyle: { backgroundColor: theme.colors.background },
            headerShadowVisible: false,
            headerTintColor: theme.colors.onSurface,
          }}
        >
          {!isLoaded || !isAuthLoaded || (!!user && !isAccountProfileLoaded) ? (
            <RootStack.Screen
              name="Boot"
              component={BootScreen}
              options={{ headerShown: false }}
            />
          ) : !user ? (
            <>
              <RootStack.Screen
                name="Login"
                component={LoginScreen}
                options={{ headerShown: false }}
              />
              <RootStack.Screen
                name="Register"
                component={RegisterScreen}
                options={{ headerShown: false }}
              />
            </>
          ) : !hasCompletedOnboarding ? (
            <RootStack.Screen
              name="Onboarding"
              component={OnboardingScreen}
              options={{ headerShown: false }}
            />
          ) : (
            <>
              <RootStack.Screen
                name="MainTabs"
                component={MainTabs}
                options={{ headerShown: false }}
              />
              <RootStack.Screen
                name="DetailedReport"
                component={DetailedReportScreen}
                options={{ title: 'Detailed Report' }}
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
            </>
          )}
        </RootStack.Navigator>
      </NavigationContainer>

      {splashVisible && (
        <Animated.View
          style={[styles.splashOverlay, { opacity: splashOpacity }]}
          pointerEvents="none"
        >
          <Image
            source={require('./assets/FoodSense_Logo.png')}
            style={styles.splashLogo}
            resizeMode="contain"
          />
          <Text style={styles.splashTagline}>
            Smart Allergen &amp; Ingredient Safety
          </Text>
        </Animated.View>
      )}
    </View>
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
  splashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 36,
    zIndex: 999,
  },
  splashLogo: {
    width: '78%',
    maxWidth: 300,
    height: 92,
  },
  splashTagline: {
    marginTop: 12,
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: theme.colors.secondary,
  },
});
