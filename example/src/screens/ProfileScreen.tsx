import React, { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Button, Chip, Surface, TextInput } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';

import AllergenIcon from '../components/AllergenIcon';
import { useAppData } from '../context/AppContext';
import { ALLERGEN_DATABASE } from '../services/allergenDatabase';
import { theme } from '../theme/theme';

const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const RELATIONSHIPS = ['Family', 'Friend', 'Doctor', 'Caregiver', 'Other'];
const profileInputProps = {
  outlineColor: theme.colors.outlineVariant,
  activeOutlineColor: theme.colors.brandEmerald,
  selectionColor: theme.colors.brandEmerald,
  textColor: theme.colors.onSurface,
  outlineStyle: { borderRadius: 17 },
};

type SectionHeadingProps = {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
};

function SectionHeading({ icon, title, description }: SectionHeadingProps) {
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.sectionIcon}>
        <Ionicons
          name={icon}
          size={19}
          color={theme.colors.primary}
          accessible={false}
        />
      </View>
      <View style={styles.sectionHeadingCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionDescription}>{description}</Text>
      </View>
    </View>
  );
}

export default function ProfileScreen() {
  const {
    displayName,
    setDisplayName,
    profile,
    setProfileField,
    emergencyContacts,
    addEmergencyContact,
    removeEmergencyContact,
    allergies,
    toggleAllergy,
    addCustomAllergy,
    removeCustomAllergy,
    profileGaps,
  } = useAppData();

  const [customName, setCustomName] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactRelationship, setContactRelationship] = useState('Family');

  const commonAllergies = ALLERGEN_DATABASE.map((category) => category.name);
  const customAllergies = allergies.filter(
    (allergy) => !commonAllergies.includes(allergy)
  );
  const profileCompletion = Math.round(((4 - profileGaps.length) / 4) * 100);
  const nameForDisplay = displayName.trim().replace(/^"(.*)"$/, '$1');
  const initials =
    nameForDisplay
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || 'F';

  const handleAddCustom = () => {
    if (customName.trim()) {
      addCustomAllergy(customName);
      setCustomName('');
    }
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

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.intro}>
        <View style={styles.introTopRow}>
          <View style={styles.introIcon}>
            <Ionicons
              name="leaf-outline"
              size={20}
              color={theme.colors.primary}
              accessible={false}
            />
          </View>
          <Text style={styles.introEyebrow}>YOUR FOODSENSE PROFILE</Text>
        </View>
        <Text style={styles.introTitle}>Food safety,{'\n'}made personal.</Text>
        <Text style={styles.introSubtitle}>
          Your details stay on this device and help make every scan more
          personal.
        </Text>
      </View>

      <Surface style={styles.heroCard}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroAvatar}>
            <Text style={styles.heroInitials}>{initials}</Text>
          </View>
          <View style={styles.heroCopy}>
            <Text style={styles.heroTitle} numberOfLines={1}>
              {nameForDisplay || 'Your profile'}
            </Text>
            <View style={styles.heroMetaRow}>
              <Ionicons
                name="leaf-outline"
                size={14}
                color={theme.colors.brandEmerald}
                accessible={false}
              />
              <Text style={styles.heroSubtitle}>
                {allergies.length > 0
                  ? `${allergies.length} ${
                      allergies.length === 1 ? 'allergy' : 'allergies'
                    } monitored`
                  : 'Personal food safety'}
              </Text>
            </View>
          </View>
        </View>
        <View style={styles.progressLabelRow}>
          <Text style={styles.progressLabel}>PROFILE COMPLETION</Text>
          <Text style={styles.progressValue}>{profileCompletion}%</Text>
        </View>
        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: profileCompletion }}
        >
          <View
            style={[styles.progressFill, { width: `${profileCompletion}%` }]}
          />
        </View>
        <Text style={styles.progressHint}>
          {profileGaps.length > 0
            ? `${profileGaps.length} ${
                profileGaps.length === 1 ? 'detail' : 'details'
              } left to make your profile more personal.`
            : 'You’re all set. Your profile is ready for tailored scans.'}
        </Text>
      </Surface>

      {/* Display name */}
      <SectionHeading
        icon="person-outline"
        title="About you"
        description="How FoodSense personalizes your experience"
      />
      <Surface style={styles.card}>
        <View style={styles.inputField}>
          <Text style={styles.inputLabel}>Display name</Text>
          <TextInput
            {...profileInputProps}
            accessibilityLabel="Display name"
            value={displayName}
            onChangeText={setDisplayName}
            mode="outlined"
            placeholder="e.g. Alex"
            left={
              <TextInput.Icon
                icon="account-outline"
                color={theme.colors.brandEmerald}
              />
            }
            style={styles.input}
            contentStyle={styles.inputContent}
          />
        </View>
        <Text style={styles.hint}>
          Used for greetings on the Home screen. Stored on this device only.
        </Text>
      </Surface>

      {/* Personal details */}
      <SectionHeading
        icon="document-text-outline"
        title="Personal details"
        description="Helpful context for your emergency card"
      />
      <Surface style={styles.card}>
        <View style={[styles.ageRow, styles.inputField]}>
          <Text style={styles.inputLabel}>Age</Text>
          <TextInput
            {...profileInputProps}
            accessibilityLabel="Age"
            value={profile.age}
            onChangeText={(value) => setProfileField('age', value)}
            mode="outlined"
            placeholder="e.g. 24"
            keyboardType="number-pad"
            style={[styles.input, styles.ageInput]}
            contentStyle={styles.inputContent}
            left={
              <TextInput.Icon
                icon="calendar-outline"
                color={theme.colors.brandEmerald}
              />
            }
          />
        </View>

        <Text style={styles.fieldLabel}>Gender</Text>
        <View style={styles.chipGrid}>
          {GENDERS.map((gender) => {
            const selected = profile.gender === gender;
            return (
              <Chip
                key={gender}
                selected={selected}
                onPress={() =>
                  setProfileField('gender', selected ? '' : gender)
                }
                mode={selected ? 'flat' : 'outlined'}
                style={[styles.chip, selected && styles.chipSelected]}
                textStyle={selected ? styles.chipTextSelected : styles.chipText}
                showSelectedCheck
              >
                {gender}
              </Chip>
            );
          })}
        </View>

        <Text style={styles.fieldLabel}>Blood Group</Text>
        <View style={styles.chipGrid}>
          {BLOOD_GROUPS.map((group) => {
            const selected = profile.bloodGroup === group;
            return (
              <Chip
                key={group}
                selected={selected}
                onPress={() =>
                  setProfileField('bloodGroup', selected ? '' : group)
                }
                mode={selected ? 'flat' : 'outlined'}
                style={[
                  styles.chip,
                  styles.bloodChip,
                  selected && styles.chipSelected,
                ]}
                textStyle={selected ? styles.chipTextSelected : styles.chipText}
                showSelectedCheck
              >
                {group}
              </Chip>
            );
          })}
        </View>
        <Text style={styles.hint}>
          Shown in the emergency sheet so responders see it fast.
        </Text>
      </Surface>

      {/* Emergency contacts */}
      <SectionHeading
        icon="people-outline"
        title="Trusted contacts"
        description="People you can reach in an emergency"
      />
      <Surface style={styles.card}>
        {emergencyContacts.length > 0 ? (
          <View style={styles.contactList}>
            {emergencyContacts.map((contact) => (
              <View key={contact.id} style={styles.contactRow}>
                <View style={styles.contactAvatar}>
                  <Ionicons
                    name="person"
                    size={18}
                    color={theme.colors.primary}
                    accessible={false}
                  />
                </View>
                <View style={styles.contactText}>
                  <Text style={styles.contactName}>{contact.name}</Text>
                  <Text style={styles.contactMeta}>
                    {contact.relationship} · {contact.phone}
                  </Text>
                </View>
                <Chip
                  compact
                  icon="delete-outline"
                  onPress={() => removeEmergencyContact(contact.id)}
                  style={styles.contactDelete}
                  textStyle={styles.contactDeleteText}
                >
                  Remove
                </Chip>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyContacts}>
            <View style={styles.emptyContactsIcon}>
              <Ionicons
                name="call-outline"
                size={19}
                color={theme.colors.primary}
                accessible={false}
              />
            </View>
            <View style={styles.emptyContactsCopy}>
              <Text style={styles.emptyContactsTitle}>Your people, close by</Text>
              <Text style={styles.hint}>
                Add someone you trust for one-tap calling from the Home screen.
              </Text>
            </View>
          </View>
        )}

        <View style={styles.contactForm}>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>Name</Text>
            <TextInput
              {...profileInputProps}
              accessibilityLabel="Name"
              value={contactName}
              onChangeText={setContactName}
              mode="outlined"
              style={styles.contactInput}
              contentStyle={styles.inputContent}
              left={
                <TextInput.Icon
                  icon="account-outline"
                  color={theme.colors.brandEmerald}
                />
              }
            />
          </View>
          <View style={styles.inputField}>
            <Text style={styles.inputLabel}>Phone</Text>
            <TextInput
              {...profileInputProps}
              accessibilityLabel="Phone"
              value={contactPhone}
              onChangeText={setContactPhone}
              mode="outlined"
              keyboardType="phone-pad"
              placeholder="e.g. 9876543210"
              style={styles.contactInput}
              contentStyle={styles.inputContent}
              left={
                <TextInput.Icon
                  icon="phone-outline"
                  color={theme.colors.brandEmerald}
                />
              }
            />
          </View>
        </View>
        <Text style={styles.fieldLabel}>Relationship</Text>
        <View style={styles.chipGrid}>
          {RELATIONSHIPS.map((relationship) => {
            const selected = contactRelationship === relationship;
            return (
              <Chip
                key={relationship}
                selected={selected}
                onPress={() => setContactRelationship(relationship)}
                mode={selected ? 'flat' : 'outlined'}
                style={[styles.chip, selected && styles.chipSelected]}
                textStyle={selected ? styles.chipTextSelected : styles.chipText}
                showSelectedCheck
              >
                {relationship}
              </Chip>
            );
          })}
        </View>
        <Button
          mode="contained"
          onPress={handleAddContact}
          disabled={!contactName.trim() || !contactPhone.trim()}
          buttonColor={theme.colors.primary}
          textColor={theme.colors.onPrimary}
          style={styles.addButton}
          icon="plus"
        >
          Add Contact
        </Button>
      </Surface>

      {/* Common allergies */}
      <SectionHeading
        icon="shield-checkmark-outline"
        title="Allergies to watch"
        description="Choose ingredients to flag while you scan"
      />
      <Surface style={styles.card}>
        <Text style={styles.hint}>
          Tap to select. These are checked live while you scan ingredient
          labels.
        </Text>
        <View style={styles.chipGrid}>
          {ALLERGEN_DATABASE.map(({ name, severity }) => {
            const selected = allergies.includes(name);
            return (
              <Chip
                key={name}
                selected={selected}
                onPress={() => toggleAllergy(name)}
                mode={selected ? 'flat' : 'outlined'}
                style={[styles.chip, selected && styles.allergyChipSelected]}
                textStyle={
                  selected ? styles.allergyChipTextSelected : styles.chipText
                }
                icon={({ size }) => (
                  <AllergenIcon
                    allergen={name}
                    color={selected ? theme.colors.error : theme.colors.secondary}
                    size={size}
                  />
                )}
              >
                {name}
                {selected ? ` · ${severity}` : ''}
              </Chip>
            );
          })}
        </View>
      </Surface>

      {/* Custom allergies */}
      <SectionHeading
        icon="add-circle-outline"
        title="Custom ingredients"
        description="Add a food or ingredient of your own"
      />
      <Surface style={styles.card}>
        <View style={styles.inputField}>
          <Text style={styles.inputLabel}>Add your own</Text>
          <View style={styles.addRow}>
            <TextInput
              {...profileInputProps}
              accessibilityLabel="Add your own"
              value={customName}
              onChangeText={setCustomName}
              mode="outlined"
              placeholder="e.g. lactose"
              style={styles.addInput}
              contentStyle={styles.inputContent}
              left={
                <TextInput.Icon
                  icon="plus"
                  color={theme.colors.brandEmerald}
                />
              }
              onSubmitEditing={handleAddCustom}
            />
            <Button
              mode="contained"
              onPress={handleAddCustom}
              disabled={!customName.trim()}
              buttonColor={theme.colors.primary}
              textColor={theme.colors.onPrimary}
              style={styles.addButton}
            >
              Add
            </Button>
          </View>
        </View>
        {customAllergies.length > 0 ? (
          <View style={[styles.chipGrid, styles.customAllergyList]}>
            {customAllergies.map((name) => (
              <Chip
                key={name}
                mode="flat"
                selected
                onPress={() => removeCustomAllergy(name)}
                onClose={() => removeCustomAllergy(name)}
                closeIconAccessibilityLabel={`Remove ${name}`}
                icon={({ size }) => (
                  <AllergenIcon allergen={name} color={theme.colors.error} size={size} />
                )}
                style={[styles.chip, styles.allergyChipSelected]}
                textStyle={styles.allergyChipTextSelected}
              >
                {name}
              </Chip>
            ))}
          </View>
        ) : (
          <Text style={styles.hint}>
            Custom terms also match their synonyms (e.g. "lactose" matches milk
            ingredients).
          </Text>
        )}
      </Surface>

      {/* About */}
      <SectionHeading
        icon="lock-closed-outline"
        title="Made for your privacy"
        description="Your safety information stays yours"
      />
      <Surface style={styles.card}>
        <View style={styles.aboutRow}>
          <Ionicons
            name="shield-checkmark"
            size={22}
            color={theme.colors.primary}
          />
          <View style={styles.aboutText}>
            <Text style={styles.aboutTitle}>100% on-device</Text>
            <Text style={styles.hint}>
              OCR, allergen detection, profile and history stay on your phone.
              No account, no server.
            </Text>
          </View>
        </View>
        <View style={styles.aboutRow}>
          <Ionicons
            name="cloud-offline"
            size={22}
            color={theme.colors.brandEmerald}
          />
          <View style={styles.aboutText}>
            <Text style={styles.aboutTitle}>Works offline</Text>
            <Text style={styles.hint}>
              Barcode lookups use the free Open Food Facts database and need
              internet; everything else works offline.
            </Text>
          </View>
        </View>
      </Surface>
      <View style={styles.madeWithLove}>
        <View style={styles.madeWithLoveCaption}>
          <Text style={styles.madeWithLoveText}>Made with</Text>
          <Ionicons
            name="heart"
            size={14}
            color={theme.colors.error}
            accessible={false}
          />
          <Text style={styles.madeWithLoveText}>by</Text>
        </View>
        <View style={styles.madeWithLoveBrand}>
          <Image
            source={require('../../assets/FoodSense_Logo.png')}
            style={styles.madeWithLoveLogo}
            resizeMode="contain"
            accessible={false}
          />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  intro: {
    padding: 18,
    marginBottom: 18,
    borderRadius: 24,
    backgroundColor: theme.colors.primaryContainer,
  },
  introTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  introIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  introEyebrow: {
    color: theme.colors.primary,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
  },
  introTitle: {
    color: theme.colors.onSurface,
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.8,
    marginTop: 13,
  },
  introSubtitle: {
    color: theme.colors.secondary,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 7,
    maxWidth: 340,
  },
  heroCard: {
    padding: 20,
    borderRadius: 24,
    marginBottom: 4,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: '#E1EDE5',
    ...theme.shadows.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroAvatar: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroInitials: {
    color: theme.colors.primary,
    fontSize: 19,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  heroCopy: { flex: 1 },
  heroMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: theme.colors.onSurface,
  },
  heroSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.secondary,
  },
  progressLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 9,
  },
  progressLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 0.8,
  },
  progressValue: {
    fontSize: 12,
    color: theme.colors.primary,
    fontWeight: '700',
  },
  progressTrack: {
    height: 7,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: theme.colors.primaryContainer,
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: theme.colors.primary,
  },
  progressHint: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.onSurfaceVariant,
    marginTop: 10,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 22,
    marginBottom: 12,
  },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeadingCopy: { flex: 1 },
  sectionDescription: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: -0.2,
    color: theme.colors.onSurface,
  },
  card: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: '#EAEDE6',
    ...theme.shadows.sm,
  },
  emptyContacts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: theme.colors.surfaceVariant,
    marginBottom: 8,
  },
  emptyContactsIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyContactsCopy: { flex: 1 },
  emptyContactsTitle: {
    color: theme.colors.onSurface,
    fontSize: 13,
    fontWeight: '700',
  },
  input: {
    backgroundColor: theme.colors.surfaceContainerLow,
    borderRadius: 17,
  },
  inputContent: {
    minHeight: 54,
    paddingHorizontal: 4,
  },
  inputField: {
    gap: 7,
  },
  inputLabel: {
    marginLeft: 3,
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.15,
  },
  hint: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 8,
    lineHeight: 17,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.onSurface,
    marginTop: 17,
    marginBottom: 8,
  },
  ageRow: { flexDirection: 'column' },
  ageInput: { flex: 1 },
  chipGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  customAllergyList: {
    marginTop: 16,
  },
  chip: { borderRadius: 14 },
  bloodChip: { minWidth: 58, justifyContent: 'center' },
  chipSelected: {
    backgroundColor: theme.colors.primaryContainer,
  },
  chipText: { color: theme.colors.onSurfaceVariant },
  chipTextSelected: {
    color: theme.colors.primary,
    fontWeight: '700',
  },
  allergyChipSelected: {
    backgroundColor: theme.colors.errorContainer,
  },
  allergyChipTextSelected: {
    color: theme.colors.error,
    fontWeight: '700',
  },
  contactList: { marginBottom: 6 },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: 14,
    padding: 10,
    marginBottom: 8,
    gap: 10,
  },
  contactAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactText: { flex: 1 },
  contactName: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  contactMeta: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  contactDelete: {
    backgroundColor: theme.colors.errorContainer,
    borderRadius: 10,
  },
  contactDeleteText: {
    color: theme.colors.error,
    fontSize: 11,
    fontWeight: '700',
  },
  contactForm: { gap: 14, marginTop: 10 },
  contactInput: { backgroundColor: theme.colors.surfaceContainerLow },
  addButton: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: 14,
    marginTop: 14,
  },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  addInput: { flex: 1 },
  aboutRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 14,
    gap: 12,
  },
  aboutText: { flex: 1 },
  aboutTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  madeWithLove: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    marginTop: 20,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: '#EAEDE6',
  },
  madeWithLoveCaption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  madeWithLoveText: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 12,
    fontWeight: '600',
  },
  madeWithLoveBrand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  madeWithLoveLogo: {
    width: 140,
    height: 30
    +3,
  },
  madeWithLoveBrandText: {
    color: theme.colors.primary,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
});
