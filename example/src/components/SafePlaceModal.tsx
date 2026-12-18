import React from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import type { SafePlaceInput } from '../services/foodIntelService';
import { theme } from '../theme/theme';

const COMMON_ALLERGENS = [
  'Milk',
  'Egg',
  'Peanut',
  'Tree nuts',
  'Wheat',
  'Soy',
  'Fish',
  'Shellfish',
  'Sesame',
  'Mustard',
  'Celery',
  'Sulphites',
];

type Props = {
  visible: boolean;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: SafePlaceInput) => void;
};

export default function SafePlaceModal({
  visible,
  submitting,
  error,
  onClose,
  onSubmit,
}: Props) {
  const [name, setName] = React.useState('');
  const [area, setArea] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [cuisine, setCuisine] = React.useState('');
  const [selectedAllergens, setSelectedAllergens] = React.useState<string[]>(
    []
  );
  const [customAllergen, setCustomAllergen] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [sourceUrl, setSourceUrl] = React.useState('');
  const [localError, setLocalError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) return;
    setName('');
    setArea('');
    setAddress('');
    setCuisine('');
    setSelectedAllergens([]);
    setCustomAllergen('');
    setNotes('');
    setSourceUrl('');
    setLocalError(null);
  }, [visible]);

  const toggleAllergen = (allergen: string) => {
    setSelectedAllergens((prev) =>
      prev.includes(allergen)
        ? prev.filter((item) => item !== allergen)
        : [...prev, allergen]
    );
  };

  const handleSubmit = () => {
    const cleanName = name.trim();
    const cleanArea = area.trim();
    if (!cleanName) {
      setLocalError('Please enter the restaurant or place name.');
      return;
    }
    if (!cleanArea) {
      setLocalError('Please enter the area or city.');
      return;
    }
    const customOptions = customAllergen
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    const allergenFreeOptions = Array.from(
      new Set([...selectedAllergens, ...customOptions])
    );
    if (allergenFreeOptions.length === 0) {
      setLocalError(
        'Select or type at least one allergen the place can serve without.'
      );
      return;
    }
    const trimmedSource = sourceUrl.trim();
    if (trimmedSource && !/^https?:\/\//i.test(trimmedSource)) {
      setLocalError('The source link must start with http:// or https://.');
      return;
    }

    setLocalError(null);
    onSubmit({
      name: cleanName,
      area: cleanArea,
      address: address.trim(),
      cuisine: cuisine.trim(),
      allergenFreeOptions,
      notes: notes.trim(),
      sources: trimmedSource
        ? [{ label: 'Menu / source', url: trimmedSource }]
        : [],
    });
  };

  const shownError = localError || error;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdrop} onPress={onClose}>
          <Pressable style={styles.sheetWrap} onPress={() => {}}>
            <SafeAreaView edges={['bottom']} style={styles.sheet}>
              <View style={styles.handle} />
              <View style={styles.header}>
                <View style={styles.headerText}>
                  <Text style={styles.title}>Add a safe place</Text>
                  <Text style={styles.subtitle}>
                    Share a restaurant that handled your allergies well.
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={onClose}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                >
                  <Ionicons
                    name="close"
                    size={22}
                    color={theme.colors.onSurfaceVariant}
                  />
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
              >
                <Text style={styles.label}>Restaurant / place *</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Green Leaf Kitchen"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Restaurant or place name"
                />

                <Text style={styles.label}>Area / city *</Text>
                <TextInput
                  style={styles.input}
                  value={area}
                  onChangeText={setArea}
                  placeholder="e.g. Indiranagar, Bengaluru"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Area or city"
                />

                <Text style={styles.label}>Address (for Google Maps)</Text>
                <TextInput
                  style={styles.input}
                  value={address}
                  onChangeText={setAddress}
                  placeholder="e.g. 12th Main Rd, Indiranagar, Bengaluru 560038"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Street address"
                />

                <Text style={styles.label}>Cuisine (optional)</Text>
                <TextInput
                  style={styles.input}
                  value={cuisine}
                  onChangeText={setCuisine}
                  placeholder="e.g. North Indian, bakery"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Cuisine"
                />

                <Text style={styles.label}>Can serve without *</Text>
                <View style={styles.chipWrap}>
                  {COMMON_ALLERGENS.map((allergen) => {
                    const active = selectedAllergens.includes(allergen);
                    return (
                      <TouchableOpacity
                        key={allergen}
                        style={[styles.chip, active && styles.chipActive]}
                        onPress={() => toggleAllergen(allergen)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            active && styles.chipTextActive,
                          ]}
                        >
                          {allergen}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput
                  style={[styles.input, styles.inputSpaced]}
                  value={customAllergen}
                  onChangeText={setCustomAllergen}
                  placeholder="Other allergens, comma separated"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Other allergens"
                />

                <Text style={styles.label}>Notes</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="What did you eat, and how did the staff handle cross-contact?"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel="Notes"
                />

                <Text style={styles.label}>Source link (optional)</Text>
                <TextInput
                  style={styles.input}
                  value={sourceUrl}
                  onChangeText={setSourceUrl}
                  placeholder="https://restaurant.com/allergen-menu"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  accessibilityLabel="Source link"
                />

                {shownError && (
                  <View style={styles.errorBox}>
                    <Ionicons
                      name="alert-circle"
                      size={16}
                      color={theme.colors.error}
                    />
                    <Text style={styles.errorText}>{shownError}</Text>
                  </View>
                )}

                <TouchableOpacity
                  style={[
                    styles.submitButton,
                    submitting && styles.submitButtonDisabled,
                  ]}
                  onPress={handleSubmit}
                  disabled={submitting}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Add safe place"
                >
                  {submitting ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.onPrimary}
                    />
                  ) : (
                    <Ionicons
                      name="storefront-outline"
                      size={17}
                      color={theme.colors.onPrimary}
                    />
                  )}
                  <Text style={styles.submitText}>
                    {submitting ? 'Saving...' : 'Add to Safe Places'}
                  </Text>
                </TouchableOpacity>

                <Text style={styles.disclaimer}>
                  Community-reported. Being listed is not a guarantee - always
                  tell the restaurant about your allergies.
                </Text>
              </ScrollView>
            </SafeAreaView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(24, 36, 28, 0.45)',
  },
  sheetWrap: { maxHeight: '92%' },
  sheet: {
    backgroundColor: theme.colors.background,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
  },
  handle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    marginTop: 10,
    backgroundColor: theme.colors.outline,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 10,
  },
  headerText: { flex: 1 },
  title: {
    fontSize: 19,
    fontWeight: '800',
    color: theme.colors.onSurface,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  scroll: { maxHeight: 540 },
  scrollContent: { paddingHorizontal: 20, paddingBottom: 20 },
  label: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 14,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.outline,
    borderRadius: theme.borderRadius.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14.5,
    color: theme.colors.onSurface,
    backgroundColor: theme.colors.surface,
  },
  inputSpaced: { marginTop: 8 },
  textArea: { minHeight: 88 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  chipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  chipText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  chipTextActive: { color: theme.colors.onPrimary },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 14,
    padding: 12,
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.errorContainer,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '600',
    color: theme.colors.error,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.primary,
    marginTop: 20,
  },
  submitButtonDisabled: { opacity: 0.65 },
  submitText: {
    color: theme.colors.onPrimary,
    fontSize: 15,
    fontWeight: '800',
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 15,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 12,
  },
});
