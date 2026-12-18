import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Image,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type ListViewToken,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import AllergenIcon from '../components/AllergenIcon';
import { useAppData } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import { ALLERGEN_DATABASE } from '../services/allergenDatabase';
import { theme } from '../theme/theme';

const { width } = Dimensions.get('window');

const RELATIONSHIPS = ['Family', 'Friend', 'Doctor', 'Caregiver', 'Other'];

interface OnboardingStep {
  id: number;
  title: string;
  subtitle: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const STEPS: OnboardingStep[] = [
  {
    id: 1,
    title: 'Set Your Allergy Profile',
    subtitle: 'Personalize your safety',
    description:
      'Select your allergies to get the most accurate scan results and tailored warnings.',
    icon: 'shield-checkmark',
  },
  {
    id: 2,
    title: 'Smart Scanning',
    subtitle: 'Instant allergen detection',
    description:
      'Point your camera at any product label to reveal hidden allergens and safety ratings in real time.',
    icon: 'camera',
  },
  {
    id: 3,
    title: 'Valuable Insights',
    subtitle: 'Detailed reports',
    description:
      'Access nutritional breakdowns, alternative suggestions, and expert tips to make informed choices.',
    icon: 'document-text',
  },
];

type Phase = 'intro' | 'profile';

const OnboardingScreen: React.FC = () => {
  const {
    allergies,
    toggleAllergy,
    addCustomAllergy,
    removeCustomAllergy,
    emergencyContacts,
    addEmergencyContact,
    removeEmergencyContact,
  } = useAppData();
  const { completeOnboarding } = useAuth();

  const [phase, setPhase] = useState<Phase>('intro');
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<FlatList<OnboardingStep>>(null);

  const [customAllergy, setCustomAllergy] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelationship, setContactRelationship] = useState('Family');

  const isLastStep = activeIndex === STEPS.length - 1;
  const customAllergies = allergies.filter(
    (allergy) => !ALLERGEN_DATABASE.some((item) => item.name === allergy)
  );
  const canFinish = allergies.length > 0;

  const goToProfileSetup = () => setPhase('profile');

  const handleNext = () => {
    if (!isLastStep) {
      listRef.current?.scrollToIndex({ index: activeIndex + 1, animated: true });
      return;
    }
    goToProfileSetup();
  };

  const handleAddCustomAllergy = () => {
    if (!customAllergy.trim()) return;
    addCustomAllergy(customAllergy);
    setCustomAllergy('');
  };

  const handleAddContact = () => {
    if (!contactName.trim() || !contactPhone.trim()) return;
    addEmergencyContact({
      name: contactName,
      phone: contactPhone,
      relationship: contactRelationship,
    });
    setContactName('');
    setContactPhone('');
    setContactRelationship('Family');
  };

  const onViewableItemsChanged = useRef(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      if (viewableItems.length > 0) {
        setActiveIndex(viewableItems[0]?.index ?? 0);
      }
    }
  ).current;
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 50 })
    .current;

  const renderItem = ({ item }: { item: OnboardingStep }) => (
    <View style={styles.slide}>
      <View style={styles.contentContainer}>
        <View style={styles.iconContainer}>
          {item.id === 1 ? (
            <Image
              source={require('../../assets/FoodSense_Logo.png')}
              style={styles.stepLogoImage}
              resizeMode="contain"
            />
          ) : (
            <Ionicons
              name={item.icon}
              size={56}
              color={theme.colors.primary}
            />
          )}
        </View>

        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.subtitle}>{item.subtitle}</Text>
        <Text style={styles.description}>{item.description}</Text>
      </View>
    </View>
  );

  const renderHeader = (right?: React.ReactNode) => (
    <View style={styles.header}>
      <Image
        source={require('../../assets/FoodSense_Logo.png')}
        style={styles.logoImage}
        resizeMode="contain"
      />
      {right}
    </View>
  );

  if (phase === 'profile') {
    return (
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <StatusBar barStyle="dark-content" />

        {renderHeader(
          <TouchableOpacity
            onPress={() => {
              setActiveIndex(0);
              setPhase('intro');
            }}
            style={styles.skipButton}
            accessibilityRole="button"
            accessibilityLabel="Back to introduction"
          >
            <Ionicons
              name="arrow-back"
              size={14}
              color={theme.colors.secondary}
            />
            <Text style={styles.skipText}>Back</Text>
          </TouchableOpacity>
        )}

        <ScrollView
          style={styles.profileScroll}
          contentContainerStyle={styles.profileScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.profileTitle}>Complete Your Profile</Text>
          <Text style={styles.profileSubtitle}>
            Help us keep you safe by adding your allergies and emergency
            contacts. You can change these later in Profile.
          </Text>

          {/* Allergies */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons
                name="shield-checkmark-outline"
                size={20}
                color={theme.colors.primary}
              />
              <Text style={styles.cardTitle}>Your allergies</Text>
            </View>
            <Text style={styles.cardHint}>
              Tap everything you need to avoid. At least one is required.
            </Text>

            <View style={styles.chipGrid}>
              {ALLERGEN_DATABASE.map(({ name }) => {
                const selected = allergies.includes(name);
                return (
                  <TouchableOpacity
                    key={name}
                    onPress={() => toggleAllergy(name)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <View
                      style={[
                        styles.allergyChip,
                        selected && styles.allergyChipSelected,
                      ]}
                    >
                      <AllergenIcon
                        allergen={name}
                        size={14}
                        color={
                          selected
                            ? theme.colors.onPrimary
                            : theme.colors.secondary
                        }
                      />
                      <Text
                        style={[
                          styles.allergyChipText,
                          selected && styles.allergyChipTextSelected,
                        ]}
                      >
                        {name}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.addRow}>
              <TextInput
                style={styles.input}
                value={customAllergy}
                onChangeText={setCustomAllergy}
                placeholder="Add your own (e.g. lactose)"
                placeholderTextColor={theme.colors.onSurfaceVariant}
                returnKeyType="done"
                onSubmitEditing={handleAddCustomAllergy}
                accessibilityLabel="Custom allergy"
              />
              <TouchableOpacity
                style={[
                  styles.addButton,
                  !customAllergy.trim() && styles.buttonDisabled,
                ]}
                onPress={handleAddCustomAllergy}
                disabled={!customAllergy.trim()}
                accessibilityRole="button"
                accessibilityLabel="Add custom allergy"
              >
                <Ionicons name="add" size={20} color={theme.colors.onPrimary} />
              </TouchableOpacity>
            </View>

            {customAllergies.length > 0 && (
              <View style={styles.customList}>
                {customAllergies.map((name) => (
                  <TouchableOpacity
                    key={name}
                    style={styles.customChip}
                    onPress={() => removeCustomAllergy(name)}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${name}`}
                  >
                    <Text style={styles.customChipText}>{name}</Text>
                    <Ionicons
                      name="close"
                      size={14}
                      color={theme.colors.primary}
                    />
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>

          {/* Emergency contacts */}
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Ionicons
                name="call-outline"
                size={20}
                color={theme.colors.primary}
              />
              <Text style={styles.cardTitle}>Emergency contact</Text>
            </View>
            <Text style={styles.cardHint}>
              Optional, but one tap away in the emergency panel.
            </Text>

            {emergencyContacts.length > 0 && (
              <View style={styles.contactList}>
                {emergencyContacts.map((contact) => (
                  <View key={contact.id} style={styles.contactRow}>
                    <View style={styles.contactText}>
                      <Text style={styles.contactName}>{contact.name}</Text>
                      <Text style={styles.contactMeta}>
                        {contact.relationship} · {contact.phone}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => removeEmergencyContact(contact.id)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${contact.name}`}
                    >
                      <Ionicons
                        name="trash-outline"
                        size={18}
                        color={theme.colors.error}
                      />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}

            <TextInput
              style={styles.input}
              value={contactName}
              onChangeText={setContactName}
              placeholder="Contact name"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              accessibilityLabel="Contact name"
            />
            <TextInput
              style={[styles.input, styles.inputSpacing]}
              value={contactPhone}
              onChangeText={setContactPhone}
              placeholder="Phone number"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              keyboardType="phone-pad"
              accessibilityLabel="Contact phone number"
            />

            <View style={styles.chipGrid}>
              {RELATIONSHIPS.map((relationship) => {
                const selected = contactRelationship === relationship;
                return (
                  <TouchableOpacity
                    key={relationship}
                    onPress={() => setContactRelationship(relationship)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <View
                      style={[
                        styles.relationshipChip,
                        selected && styles.relationshipChipSelected,
                      ]}
                    >
                      <Text
                        style={[
                          styles.relationshipChipText,
                          selected && styles.relationshipChipTextSelected,
                        ]}
                      >
                        {relationship}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={[
                styles.contactAddButton,
                (!contactName.trim() || !contactPhone.trim()) &&
                  styles.buttonDisabled,
              ]}
              onPress={handleAddContact}
              disabled={!contactName.trim() || !contactPhone.trim()}
              accessibilityRole="button"
              accessibilityLabel="Add emergency contact"
            >
              <Ionicons
                name="add-circle-outline"
                size={18}
                color={theme.colors.onPrimary}
              />
              <Text style={styles.contactAddText}>Add contact</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>

        <View style={styles.profileFooter}>
          {!canFinish && (
            <Text style={styles.requiredHint}>
              Select at least one allergy to continue
            </Text>
          )}
          <TouchableOpacity
            style={[styles.nextButton, !canFinish && styles.buttonDisabled]}
            onPress={completeOnboarding}
            disabled={!canFinish}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Start using FoodSense"
          >
            <Text style={styles.nextButtonText}>Start Using FoodSense</Text>
            <Ionicons
              name="checkmark"
              size={20}
              color={theme.colors.onPrimary}
            />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" />

      {renderHeader(
        <TouchableOpacity
          onPress={goToProfileSetup}
          style={styles.skipButton}
          accessibilityRole="button"
          accessibilityLabel="Skip onboarding"
        >
          <Text style={styles.skipText}>Skip</Text>
        </TouchableOpacity>
      )}

      <FlatList
        data={STEPS}
        ref={listRef}
        style={styles.list}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        renderItem={renderItem}
        keyExtractor={(item) => item.id.toString()}
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
      />

      <View style={styles.footer}>
        <View style={styles.dotsContainer}>
          {STEPS.map((step, index) => (
            <View
              key={step.id}
              style={[styles.dot, index === activeIndex && styles.dotActive]}
            />
          ))}
        </View>

        <TouchableOpacity
          style={styles.nextButton}
          onPress={handleNext}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={isLastStep ? 'Continue to profile setup' : 'Next step'}
        >
          <Text style={styles.nextButtonText}>
            {isLastStep ? 'Get Started' : 'Next'}
          </Text>
          <Ionicons
            name={isLastStep ? 'checkmark' : 'arrow-forward'}
            size={20}
            color={theme.colors.onPrimary}
          />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingTop: 8,
    paddingBottom: 12,
  },
  logoImage: {
    width: 132,
    height: 40,
  },
  skipButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: theme.borderRadius.full,
  },
  skipText: {
    color: theme.colors.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  list: {
    flex: 1,
  },
  slide: {
    width,
    paddingHorizontal: 32,
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: {
    alignItems: 'center',
    maxWidth: 340,
  },
  iconContainer: {
    width: 120,
    height: 120,
    borderRadius: 60,
    marginBottom: 40,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  stepLogoImage: {
    width: 96,
    height: 96,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: theme.colors.onSurface,
    textAlign: 'center',
    marginBottom: 8,
    lineHeight: 36,
  },
  subtitle: {
    fontSize: 17,
    fontWeight: '700',
    color: theme.colors.primary,
    textAlign: 'center',
    marginBottom: 16,
  },
  description: {
    fontSize: 15.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 24,
    paddingHorizontal: 8,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 24,
    paddingTop: 16,
  },
  dotsContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginBottom: 28,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: theme.colors.outline,
    marginHorizontal: 4,
  },
  dotActive: {
    backgroundColor: theme.colors.primary,
    width: 24,
  },
  nextButton: {
    backgroundColor: theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 32,
    borderRadius: theme.borderRadius.lg,
    gap: 8,
    ...theme.shadows.lg,
  },
  nextButtonText: {
    color: theme.colors.onPrimary,
    fontSize: 17,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.45,
  },
  // Profile setup phase
  profileScroll: {
    flex: 1,
  },
  profileScrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  profileTitle: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: theme.colors.onSurface,
    textAlign: 'center',
  },
  profileSubtitle: {
    fontSize: 14.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    lineHeight: 21,
    marginTop: 8,
    marginBottom: 20,
    paddingHorizontal: 8,
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    padding: 16,
    marginBottom: 16,
    ...theme.shadows.md,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  cardHint: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    lineHeight: 18,
    marginBottom: 12,
  },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  allergyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  allergyChipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  allergyChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.colors.onSurface,
  },
  allergyChipTextSelected: {
    color: theme.colors.onPrimary,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.onSurface,
    backgroundColor: theme.colors.surface,
  },
  inputSpacing: {
    marginTop: 8,
  },
  addButton: {
    width: 40,
    height: 40,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  customList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  customChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.primaryContainer,
  },
  customChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  contactList: {
    gap: 8,
    marginBottom: 12,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  contactText: {
    flex: 1,
  },
  contactName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  contactMeta: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  relationshipChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  relationshipChipSelected: {
    backgroundColor: theme.colors.secondaryContainer,
    borderColor: theme.colors.secondary,
  },
  relationshipChipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.colors.onSurfaceVariant,
  },
  relationshipChipTextSelected: {
    color: theme.colors.secondary,
  },
  contactAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.primary,
    borderRadius: theme.borderRadius.md,
    paddingVertical: 12,
    marginTop: 14,
  },
  contactAddText: {
    color: theme.colors.onPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  profileFooter: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  requiredHint: {
    fontSize: 12.5,
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: 8,
    fontWeight: '600',
  },
});

export default OnboardingScreen;
