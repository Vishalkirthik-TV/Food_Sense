import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  Text,
  ScrollView,
  Modal,
  Pressable,
  StatusBar,
  TouchableOpacity,
  Linking,
  Image,
} from 'react-native';
import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { useAppData } from '../context/AppContext';
import { theme } from '../theme/theme';
import type { RootTabParamList } from '../navigation/types';
import { addVolumeUpDoublePressListener } from '../../modules/volume-key';

type Props = BottomTabScreenProps<RootTabParamList, 'Home'>;

const ACTIVITY_SEGMENTS = [
  theme.colors.error,
  '#E98243',
  '#D9B34B',
  '#91B85D',
  theme.colors.brandEmerald,
];

function ActivityGauge({
  value,
  totalScans,
}: {
  value: number;
  totalScans: number;
}) {
  const [gaugeWidth, setGaugeWidth] = useState(280);
  const hasScans = totalScans > 0;
  const radius = Math.min(gaugeWidth * 0.34, 96);
  const centerX = gaugeWidth / 2;
  const centerY = radius + 17;
  const needleLength = radius * 0.72;
  const needleAngle = Math.PI + (value / 100) * Math.PI;
  const gaugeMarks = Array.from({ length: 31 }, (_, index) => {
    const angle = 180 + (index / 30) * 180;
    const radians = (angle * Math.PI) / 180;
    return {
      angle,
      color:
        ACTIVITY_SEGMENTS[
          Math.min(
            Math.floor((index / 31) * ACTIVITY_SEGMENTS.length),
            ACTIVITY_SEGMENTS.length - 1
          )
        ]!,
      left: centerX + radius * Math.cos(radians),
      top: centerY + radius * Math.sin(radians),
    };
  });
  const scoreColor =
    value >= 80
      ? theme.colors.brandEmerald
      : value >= 60
        ? '#709D52'
        : value >= 40
          ? '#B28B36'
          : value >= 20
            ? '#C86F3D'
            : theme.colors.error;

  return (
    <View
      style={styles.gaugeWrap}
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        hasScans
          ? `${value}% of your ${totalScans} scans were clear`
          : 'No scans yet. Scan a product to see your safety activity.'
      }
      onLayout={(event) => setGaugeWidth(event.nativeEvent.layout.width)}
    >
      {gaugeMarks.map((mark) => (
        <View
          key={mark.angle}
          style={[
            styles.gaugeMark,
            {
              left: mark.left - 4,
              top: mark.top - 9,
              backgroundColor: mark.color,
              transform: [{ rotate: `${mark.angle + 90}deg` }],
            },
          ]}
        />
      ))}
      {hasScans && (
        <View
          style={[
            styles.gaugeNeedle,
            {
              left:
                centerX +
                Math.cos(needleAngle) * needleLength * 0.5 -
                needleLength / 2,
              top:
                centerY +
                Math.sin(needleAngle) * needleLength * 0.5 -
                2,
              width: needleLength,
              transform: [
                { rotate: `${(needleAngle * 180) / Math.PI}deg` },
              ],
            },
          ]}
        />
      )}
      {hasScans && (
        <View
          style={[
            styles.gaugePivot,
            {
              left: centerX - 7,
              top: centerY - 7,
              borderColor: scoreColor,
            },
          ]}
        />
      )}
      <View style={styles.gaugeReading}>
        <Text style={[styles.gaugeValue, { color: scoreColor }]}>
          {hasScans ? `${value}%` : '—'}
        </Text>
        <Text style={styles.gaugeCaption}>
          {hasScans ? 'scans were clear' : 'ready when you are'}
        </Text>
      </View>
    </View>
  );
}

const HomeScreen: React.FC<Props> = ({ navigation }: Props) => {
  const {
    stats,
    displayName,
    allergies,
    profile,
    emergencyContacts,
    profileGaps,
    history,
  } = useAppData();
  const nameForDisplay = displayName.trim().replace(/^"(.*)"$/, '$1');
  const insets = useSafeAreaInsets();
  const latestScan = history[0];
  const clearRate =
    stats.totalScans > 0
      ? Math.round((stats.safeProducts / stats.totalScans) * 100)
      : 0;
  const hour = new Date().getHours();
  const greeting =
    hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';

  // Emergency bottom sheet
  const [emergencyVisible, setEmergencyVisible] = useState(false);
  const [showMedicalInfo, setShowMedicalInfo] = useState(false);

  const openEmergency = () => {
    setShowMedicalInfo(false);
    setEmergencyVisible(true);
  };

  const closeEmergency = () => {
    setEmergencyVisible(false);
    setShowMedicalInfo(false);
  };

  // Double-press the hardware volume-up key to open the emergency panel.
  React.useEffect(() => {
    const subscription = addVolumeUpDoublePressListener(() => {
      setShowMedicalInfo(false);
      setEmergencyVisible(true);
    });
    return () => subscription.remove();
  }, []);

  const callNumber = (number: string) => {
    closeEmergency();
    Linking.openURL(`tel:${number}`).catch(() => {});
  };

  const openHospitalSearch = () => {
    closeEmergency();
    Linking.openURL('https://maps.google.com/maps?q=hospital+near+me').catch(
      () => {}
    );
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" />

      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingTop: Math.max(insets.top, 10) + 8 },
        ]}
      >
        <View style={styles.appHeaderSection}>
          <View style={styles.appHeader}>
            <View style={styles.appBranding}>
              <Image
                source={require('../../assets/FoodSense_Logo.png')}
                style={styles.logoImage}
                resizeMode="contain"
              />
              {/* <View style={styles.appTextContainer}>
                <Text style={styles.appTagline}>Eat well. Feel safe.</Text>
              </View> */}
            </View>
            <TouchableOpacity
              style={styles.profileButton}
              onPress={() => navigation.navigate('Profile')}
              accessibilityRole="button"
              accessibilityLabel={
                nameForDisplay
                  ? `Open profile for ${nameForDisplay}`
                  : 'Open profile'
              }
            >
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>
                  {(nameForDisplay || 'U').charAt(0).toUpperCase()}
                </Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.welcomeSection}>
          <Text style={styles.greetingText}>
            {greeting}, {nameForDisplay || 'there'}
          </Text>
          <Text style={styles.welcomeText}>A little more peace of mind.</Text>
        </View>

        <View style={styles.heroWrap}>
          <View style={styles.heroCard}>
            <View
              pointerEvents="none"
              accessible={false}
              style={styles.heroGlassSheen}
            />
            <View
              pointerEvents="none"
              accessible={false}
              style={styles.heroGlassOrb}
            />
            <View style={styles.heroCopy}>
              <View style={styles.heroEyebrow}>
                <Ionicons
                  name="sparkles"
                  size={12}
                  color="#E8C987"
                  accessible={false}
                />
                <Text style={styles.heroEyebrowText}>
                  FOOD SAFETY, SIMPLIFIED
                </Text>
              </View>
              <Text style={styles.heroTitle}>Know what’s on your plate.</Text>
              <Text style={styles.heroSubtitle}>
                Check ingredients against your personal allergy profile.
              </Text>
              <Pressable
                style={({ pressed }) => [
                  styles.scanCta,
                  pressed && styles.pressed,
                ]}
                onPress={() => navigation.navigate('Scan')}
                accessibilityRole="button"
              >
                <Ionicons
                  name="scan"
                  size={18}
                  color={theme.colors.primary}
                  accessible={false}
                />
                <Text style={styles.scanCtaText}>Scan a product</Text>
                <Ionicons
                  name="arrow-forward"
                  size={16}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </Pressable>
            </View>
          </View>
        </View>

        <View style={styles.statsSection}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionEyebrow}>YOUR ACTIVITY</Text>
            <Text style={styles.sectionAside}>ALL TIME</Text>
          </View>
          <View style={styles.statsCard}>
            <View style={styles.activityCardHeading}>
              <View>
                <Text style={styles.activityCardTitle}>Clear scan rate</Text>
                <Text style={styles.activityCardSubtitle}>
                  Products that passed your checks
                </Text>
              </View>
              <View style={styles.activityBadge}>
                <Ionicons
                  name="pulse-outline"
                  size={15}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </View>
            </View>
            <ActivityGauge value={clearRate} totalScans={stats.totalScans} />
            <View style={styles.gaugeLegend}>
              <Text style={styles.gaugeLegendText}>Needs a closer look</Text>
              <Text style={styles.gaugeLegendText}>Looking good</Text>
            </View>
            <View style={styles.activityMetrics}>
              <View style={styles.activityMetric}>
                <Ionicons
                  name="scan-outline"
                  size={16}
                  color={theme.colors.onSurfaceVariant}
                  accessible={false}
                />
                <Text style={styles.activityMetricValue}>
                  {stats.totalScans}
                </Text>
                <Text style={styles.activityMetricLabel}>Scans</Text>
              </View>
              <View style={[styles.activityMetric, styles.clearMetric]}>
                <Ionicons
                  name="checkmark-circle-outline"
                  size={16}
                  color={theme.colors.primary}
                  accessible={false}
                />
                <Text style={[styles.activityMetricValue, styles.clearValue]}>
                  {stats.safeProducts}
                </Text>
                <Text style={styles.activityMetricLabel}>Clear</Text>
              </View>
              <View style={[styles.activityMetric, styles.alertMetric]}>
                <Ionicons
                  name="warning-outline"
                  size={16}
                  color={theme.colors.error}
                  accessible={false}
                />
                <Text style={[styles.activityMetricValue, styles.alertValue]}>
                  {stats.allergensFound}
                </Text>
                <Text style={styles.activityMetricLabel}>Alerts</Text>
              </View>
            </View>
          </View>
        </View>

        <View style={styles.setupSection}>
          <View style={styles.sectionHeadingRow}>
            <Text style={styles.sectionEyebrow}>YOUR SAFETY SETUP</Text>
            {profileGaps.length > 0 && (
              <Text style={styles.sectionAside}>ACTION NEEDED</Text>
            )}
          </View>
          <View style={styles.setupCard}>
            <TouchableOpacity
              style={styles.setupRow}
              onPress={() => navigation.navigate('Profile')}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Manage your allergy profile"
            >
              <View style={styles.setupIcon}>
                <Ionicons
                  name="leaf-outline"
                  size={20}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </View>
              <View style={styles.setupCopy}>
                <Text style={styles.setupTitle}>Allergy profile</Text>
                <Text style={styles.setupSubtitle} numberOfLines={1}>
                  {allergies.length > 0
                    ? `${allergies.length} ${
                        allergies.length === 1 ? 'allergy' : 'allergies'
                      } monitored`
                    : 'Add allergies for tailored checks'}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={19}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
            </TouchableOpacity>
            <View style={styles.setupDivider} />
            <TouchableOpacity
              style={styles.setupRow}
              onPress={openEmergency}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Open emergency information"
            >
              <View style={styles.emergencySetupIcon}>
                <Ionicons
                  name="medical-outline"
                  size={19}
                  color={theme.colors.error}
                  accessible={false}
                />
              </View>
              <View style={styles.setupCopy}>
                <Text style={styles.setupTitle}>Emergency information</Text>
                <Text style={styles.setupSubtitle} numberOfLines={1}>
                  {emergencyContacts.length > 0
                    ? `${emergencyContacts.length} ${
                        emergencyContacts.length === 1 ? 'contact' : 'contacts'
                      } saved`
                    : 'Keep important details close'}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={19}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.intelSection}>
          <TouchableOpacity
            style={styles.intelCard}
            onPress={() => navigation.navigate('Community')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Open the Food Intelligence Graph"
          >
            <View style={styles.intelIcon}>
              <Ionicons
                name="git-network-outline"
                size={22}
                color={theme.colors.primary}
                accessible={false}
              />
            </View>
            <View style={styles.intelCopy}>
              <Text style={styles.intelTitle}>Food Intelligence Graph</Text>
              <Text style={styles.intelSubtitle} numberOfLines={2}>
                Explore how products, ingredients, allergens and reactions
                connect - and add your own reports.
              </Text>
            </View>
            <Ionicons
              name="chevron-forward"
              size={19}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
            />
          </TouchableOpacity>
        </View>

        {latestScan && (
          <View style={styles.recentSection}>
            <View style={styles.sectionHeadingRow}>
              <Text style={styles.sectionEyebrow}>RECENTLY CHECKED</Text>
              <Pressable
                onPress={() => navigation.navigate('History')}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="View scan history"
              >
                <Text style={styles.linkText}>See all</Text>
              </Pressable>
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.recentCard,
                pressed && styles.pressedCard,
              ]}
              onPress={() => navigation.navigate('History')}
              accessibilityRole="button"
              accessibilityLabel="Open scan history"
            >
              <View
                style={[
                  styles.recentRiskMark,
                  {
                    backgroundColor:
                      latestScan.riskLevel === 'high'
                        ? theme.colors.error
                        : latestScan.riskLevel === 'low'
                          ? theme.colors.primary
                          : theme.colors.tertiary,
                  },
                ]}
              />
              <View style={styles.recentCopy}>
                <Text style={styles.recentTitle} numberOfLines={1}>
                  {latestScan.product ||
                    (latestScan.type === 'ingredients'
                      ? 'Ingredient label'
                      : 'Barcode scan')}
                </Text>
                <Text style={styles.recentText}>
                  {new Date(latestScan.timestamp).toLocaleDateString(
                    undefined,
                    {
                      month: 'short',
                      day: 'numeric',
                    }
                  )}
                  {'  ·  '}
                  {latestScan.type === 'ingredients'
                    ? 'Ingredient scan'
                    : 'Barcode scan'}
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={19}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
            </Pressable>
          </View>
        )}
      </ScrollView>

      {/* Emergency bottom sheet */}
      <Modal
        visible={emergencyVisible}
        transparent
        animationType="slide"
        onRequestClose={closeEmergency}
      >
        <Pressable style={styles.emergencyBackdrop} onPress={closeEmergency}>
          <Pressable
            style={[
              styles.emergencySheet,
              { paddingBottom: insets.bottom + 20 },
            ]}
            onPress={() => {}}
          >
            <View style={styles.sheetHandle} />
            <View style={styles.emergencyHeader}>
              <View style={styles.emergencyHeaderLeft}>
                <View style={styles.emergencyIconCircle}>
                  <Ionicons name="medical" size={22} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.emergencySheetTitle}>Emergency Help</Text>
                  <Text style={styles.emergencySheetSubtitle}>
                    Get help fast — tap outside to close
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.emergencyClose}
                onPress={closeEmergency}
                hitSlop={10}
              >
                <Ionicons
                  name="close"
                  size={22}
                  color={theme.colors.onSurfaceVariant}
                />
              </TouchableOpacity>
            </View>

            {/* India emergency numbers */}
            <View style={styles.callGrid}>
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => callNumber('112')}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="call"
                  size={20}
                  color={theme.colors.error}
                />
                <Text style={styles.callNumber}>112</Text>
                <Text style={styles.callLabel}>All emergencies</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => callNumber('108')}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="medkit"
                  size={20}
                  color={theme.colors.error}
                />
                <Text style={styles.callNumber}>108</Text>
                <Text style={styles.callLabel}>Ambulance</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => callNumber('100')}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="shield"
                  size={20}
                  color={theme.colors.error}
                />
                <Text style={styles.callNumber}>100</Text>
                <Text style={styles.callLabel}>Police</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.callButton}
                onPress={() => callNumber('101')}
                activeOpacity={0.85}
              >
                <Ionicons
                  name="flame"
                  size={20}
                  color={theme.colors.error}
                />
                <Text style={styles.callNumber}>101</Text>
                <Text style={styles.callLabel}>Fire</Text>
              </TouchableOpacity>
            </View>

            {/* Option rows */}
            <TouchableOpacity
              style={styles.emergencyRow}
              onPress={openHospitalSearch}
              activeOpacity={0.7}
            >
              <View style={[styles.rowIcon, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="business" size={20} color="#DC2626" />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>Nearest Hospital</Text>
                <Text style={styles.rowSubtitle}>
                  Open maps to find hospitals near you
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.emergencyRow}
              onPress={() => setShowMedicalInfo((prev) => !prev)}
              activeOpacity={0.7}
            >
              <View style={[styles.rowIcon, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="heart" size={20} color="#DC2626" />
              </View>
              <View style={styles.rowText}>
                <Text style={styles.rowTitle}>My Medical Info</Text>
                <Text style={styles.rowSubtitle}>
                  Show your allergies to emergency staff
                </Text>
              </View>
              <Ionicons
                name={showMedicalInfo ? 'chevron-up' : 'chevron-down'}
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </TouchableOpacity>

            {showMedicalInfo && (
              <View style={styles.medicalInfoBox}>
                <Text style={styles.medicalInfoLabel}>VITALS</Text>
                <View style={styles.medicalChips}>
                  {profile.bloodGroup !== '' && (
                    <View style={styles.medicalChip}>
                      <Text style={styles.medicalChipText}>
                        Blood group {profile.bloodGroup}
                      </Text>
                    </View>
                  )}
                  {profile.age !== '' && (
                    <View style={styles.medicalChip}>
                      <Text style={styles.medicalChipText}>
                        Age {profile.age}
                      </Text>
                    </View>
                  )}
                  {profile.gender !== '' && (
                    <View style={styles.medicalChip}>
                      <Text style={styles.medicalChipText}>
                        {profile.gender}
                      </Text>
                    </View>
                  )}
                  {profile.bloodGroup === '' &&
                    profile.age === '' &&
                    profile.gender === '' && (
                      <Text style={styles.medicalEmpty}>
                        No vitals saved yet — add them in Profile.
                      </Text>
                    )}
                </View>

                <Text style={[styles.medicalInfoLabel, { marginTop: 14 }]}>
                  I AM ALLERGIC TO:
                </Text>
                <View style={styles.medicalChips}>
                  {allergies.length > 0 ? (
                    allergies.map((allergy) => (
                      <View key={allergy} style={styles.medicalChip}>
                        <Text style={styles.medicalChipText}>{allergy}</Text>
                      </View>
                    ))
                  ) : (
                    <Text style={styles.medicalEmpty}>
                      No allergies configured yet. Add them in the Profile tab
                      so they're ready here.
                    </Text>
                  )}
                </View>

                <Text style={[styles.medicalInfoLabel, { marginTop: 14 }]}>
                  EMERGENCY CONTACTS
                </Text>
                {emergencyContacts.length > 0 ? (
                  emergencyContacts.map((contact) => (
                    <TouchableOpacity
                      key={contact.id}
                      style={styles.medicalContactRow}
                      onPress={() => callNumber(contact.phone)}
                      activeOpacity={0.7}
                    >
                      <View style={styles.medicalContactText}>
                        <Text style={styles.medicalContactName}>
                          {contact.name}
                        </Text>
                        <Text style={styles.medicalContactMeta}>
                          {contact.relationship} · {contact.phone}
                        </Text>
                      </View>
                      <View style={styles.medicalContactCall}>
                        <Ionicons name="call" size={16} color="#FFFFFF" />
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <Text style={styles.medicalEmpty}>
                    No emergency contacts yet — add them in Profile for one-tap
                    calling here.
                  </Text>
                )}
              </View>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 36,
  },
  appHeaderSection: {
    paddingHorizontal: 22,
    paddingBottom: 12,
  },
  appHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  appBranding: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  logoImage: {
    width: 142,
    height: 42,
    resizeMode: 'contain',
    marginRight: 10,
  },
  appTextContainer: {
    flex: 1,
  },
  appName: {
    fontSize: 19,
    fontWeight: '800',
    color: theme.colors.primary,
    letterSpacing: -0.3,
  },
  appTagline: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 1,
  },
  welcomeSection: {
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 17,
  },
  welcomeText: {
    fontSize: 23,
    fontWeight: '700',
    color: theme.colors.onSurface,
    letterSpacing: -0.5,
    marginTop: 5,
  },
  greetingText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  profileButton: {
    marginLeft: 12,
    borderRadius: 22,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: theme.colors.brandEmerald,
    backgroundColor: theme.colors.primaryContainer,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  heroWrap: {
    paddingHorizontal: 18,
  },
  heroCard: {
    minHeight: 0,
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 28,
    paddingHorizontal: 22,
    paddingVertical: 22,
    backgroundColor: '#008C54',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.3)',
    shadowColor: '#006A40',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.2,
    shadowRadius: 18,
    elevation: 4,
  },
  heroGlassSheen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '48%',
    backgroundColor: 'rgba(255,255,255,0.055)',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.08)',
  },
  heroGlassOrb: {
    position: 'absolute',
    width: 190,
    height: 190,
    top: -112,
    right: -58,
    borderRadius: 95,
    backgroundColor: 'rgba(255,255,255,0.075)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  heroCopy: {
    alignItems: 'flex-start',
    width: '100%',
  },
  heroEyebrow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 13,
  },
  heroEyebrowText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#F1E2BE',
    letterSpacing: 1,
  },
  heroTitle: {
    maxWidth: '100%',
    fontSize: 27,
    lineHeight: 33,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: '#FFFEFA',
  },
  heroSubtitle: {
    maxWidth: '100%',
    fontSize: 13,
    lineHeight: 19,
    color: '#E1E9E0',
    marginTop: 9,
  },
  scanCta: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 15,
    marginTop: 18,
    borderRadius: 16,
    backgroundColor: 'rgba(255,254,250,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.7)',
  },
  scanCtaText: {
    fontSize: 14,
    color: theme.colors.primary,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.78,
  },
  pressedCard: {
    opacity: 0.78,
  },
  statsSection: {
    paddingHorizontal: 22,
    marginTop: 27,
    marginBottom: 24,
  },
  sectionHeadingRow: {
    minHeight: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 11,
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.15,
    color: theme.colors.onSurfaceVariant,
  },
  sectionAside: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: theme.colors.tertiary,
  },
  statsCard: {
    padding: 16,
    borderRadius: 24,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    ...theme.shadows.sm,
  },
  activityCardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activityCardTitle: {
    color: theme.colors.onSurface,
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  activityCardSubtitle: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 12,
    marginTop: 3,
  },
  activityBadge: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  gaugeWrap: {
    position: 'relative',
    width: '100%',
    height: 182,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gaugeMark: {
    position: 'absolute',
    width: 8,
    height: 18,
    borderRadius: 4,
  },
  gaugeNeedle: {
    position: 'absolute',
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.colors.onSurface,
  },
  gaugePivot: {
    position: 'absolute',
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: theme.colors.onSurface,
    borderWidth: 3,
  },
  gaugeReading: {
    position: 'absolute',
    top: 136,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  gaugeValue: {
    fontSize: 33,
    lineHeight: 38,
    fontWeight: '800',
    letterSpacing: -1,
  },
  gaugeCaption: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 1,
  },
  gaugeLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: -4,
    marginBottom: 15,
  },
  gaugeLegendText: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 10,
    fontWeight: '600',
  },
  activityMetrics: {
    flexDirection: 'row',
    gap: 8,
  },
  activityMetric: {
    flex: 1,
    minHeight: 76,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    backgroundColor: theme.colors.surfaceContainerLow,
    paddingVertical: 8,
  },
  clearMetric: {
    backgroundColor: '#EFF7F0',
  },
  alertMetric: {
    backgroundColor: theme.colors.errorContainer,
  },
  activityMetricValue: {
    color: theme.colors.onSurface,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    marginTop: 3,
  },
  clearValue: {
    color: theme.colors.primary,
  },
  alertValue: {
    color: theme.colors.error,
  },
  activityMetricLabel: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 10,
    marginTop: 1,
  },
  setupSection: {
    paddingHorizontal: 22,
    marginBottom: 24,
  },
  intelSection: {
    paddingHorizontal: 22,
    marginBottom: 20,
  },
  intelCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    ...theme.shadows.sm,
  },
  intelIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  intelCopy: {
    flex: 1,
  },
  intelTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  intelSubtitle: {
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  setupCard: {
    paddingHorizontal: 14,
    borderRadius: 22,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  setupRow: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  setupIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  emergencySetupIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.errorContainer,
  },
  setupCopy: {
    flex: 1,
  },
  setupTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  setupSubtitle: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  setupDivider: {
    height: StyleSheet.hairlineWidth,
    marginLeft: 52,
    backgroundColor: theme.colors.outline,
  },
  recentSection: {
    paddingHorizontal: 22,
    marginBottom: 20,
  },
  recentCard: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingHorizontal: 15,
    paddingVertical: 12,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  recentRiskMark: {
    width: 9,
    height: 36,
    borderRadius: 5,
  },
  recentTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  recentText: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 4,
  },
  recentCopy: {
    flex: 1,
    minWidth: 0,
  },
  linkText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  // Emergency bottom sheet
  emergencyBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  emergencySheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.outline,
    marginBottom: 14,
  },
  emergencyHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  emergencyHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  emergencyIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: theme.colors.error,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emergencySheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  emergencySheetSubtitle: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  emergencyClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surfaceContainerLow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 14,
  },
  callButton: {
    width: '47.5%',
    backgroundColor: '#F4DAD6',
    borderRadius: 16,
    paddingVertical: 12,
    alignItems: 'center',
    shadowColor: '#D08E87',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.14,
    shadowRadius: 5,
    elevation: 1,
  },
  callNumber: {
    color: theme.colors.error,
    fontSize: 20,
    fontWeight: '900',
    marginTop: 3,
  },
  callLabel: {
    color: theme.colors.error,
    fontSize: 11,
    marginTop: 2,
  },
  emergencyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceContainerLow,
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    gap: 12,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1 },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  rowSubtitle: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  medicalInfoBox: {
    backgroundColor: theme.colors.errorContainer,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
  },
  medicalInfoLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.error,
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  medicalChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  medicalChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  medicalChipText: {
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 13,
  },
  medicalEmpty: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    lineHeight: 18,
  },
  medicalContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    marginTop: 8,
    gap: 10,
  },
  medicalContactText: { flex: 1 },
  medicalContactName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  medicalContactMeta: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 1,
  },
  medicalContactCall: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default HomeScreen;
