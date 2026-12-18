import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as ImagePicker from 'expo-image-picker';

import type { CommunityProfile } from '../services/foodIntelService';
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

const MAX_AVATAR_LENGTH = 120_000;

export type CommunityProfileInput = {
  displayName: string;
  allergens: string[];
  avatarDataUrl: string;
};

type Props = {
  visible: boolean;
  profile: CommunityProfile | null;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (input: CommunityProfileInput) => void;
};

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

export default function ProfileAllergenModal({
  visible,
  profile,
  saving,
  error,
  onClose,
  onSave,
}: Props) {
  const [displayName, setDisplayName] = React.useState('');
  const [allergens, setAllergens] = React.useState<string[]>([]);
  const [avatarDataUrl, setAvatarDataUrl] = React.useState('');
  const [customAllergen, setCustomAllergen] = React.useState('');
  const [localError, setLocalError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) return;
    setDisplayName(profile?.displayName || '');
    setAllergens(profile?.allergens || []);
    setAvatarDataUrl(profile?.avatarDataUrl || '');
    setCustomAllergen('');
    setLocalError(null);
  }, [visible, profile]);

  const toggleAllergen = (allergen: string) => {
    setAllergens((prev) =>
      prev.some((item) => item.toLowerCase() === allergen.toLowerCase())
        ? prev.filter((item) => item.toLowerCase() !== allergen.toLowerCase())
        : [...prev, allergen]
    );
  };

  const addCustom = () => {
    const values = customAllergen
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (values.length === 0) return;
    setAllergens((prev) => {
      const next = [...prev];
      for (const value of values) {
        if (!next.some((item) => item.toLowerCase() === value.toLowerCase())) {
          next.push(value);
        }
      }
      return next;
    });
    setCustomAllergen('');
  };

  const pickAvatar = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert(
        'Permission required',
        'Allow photo access to choose a profile picture.'
      );
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.25,
      base64: true,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset?.base64) {
      Alert.alert('Could not read image', 'Try another photo.');
      return;
    }
    const mime = asset.mimeType || 'image/jpeg';
    const dataUrl = `data:${mime};base64,${asset.base64}`;
    if (dataUrl.length > MAX_AVATAR_LENGTH) {
      Alert.alert(
        'Image too large',
        'Choose a smaller photo so it can be saved to your profile.'
      );
      return;
    }
    setAvatarDataUrl(dataUrl);
  };

  const handleSave = () => {
    const name = displayName.trim();
    if (!name) {
      setLocalError('Please enter a display name.');
      return;
    }
    setLocalError(null);
    onSave({
      displayName: name,
      allergens,
      avatarDataUrl,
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
                  <Text style={styles.title}>My profile node</Text>
                  <Text style={styles.subtitle}>
                    Shared with the community graph.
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
                <View style={styles.avatarRow}>
                  <View style={styles.avatarPreview}>
                    {avatarDataUrl ? (
                      <Image
                        source={{ uri: avatarDataUrl }}
                        style={styles.avatarImage}
                        resizeMode="cover"
                      />
                    ) : (
                      <Text style={styles.avatarInitials}>
                        {initials(displayName || 'You')}
                      </Text>
                    )}
                  </View>
                  <View style={styles.avatarActions}>
                    <TouchableOpacity
                      style={styles.avatarButton}
                      onPress={() => void pickAvatar()}
                      activeOpacity={0.85}
                    >
                      <Ionicons
                        name="image-outline"
                        size={15}
                        color={theme.colors.primary}
                      />
                      <Text style={styles.avatarButtonText}>
                        {avatarDataUrl ? 'Change photo' : 'Add photo'}
                      </Text>
                    </TouchableOpacity>
                    {!!avatarDataUrl && (
                      <TouchableOpacity
                        onPress={() => setAvatarDataUrl('')}
                        hitSlop={8}
                      >
                        <Text style={styles.removeAvatar}>Remove</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>

                <Text style={styles.label}>Display name</Text>
                <TextInput
                  style={styles.input}
                  value={displayName}
                  onChangeText={setDisplayName}
                  placeholder="How others see you"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  maxLength={80}
                  accessibilityLabel="Display name"
                />

                <Text style={styles.label}>Reported allergens</Text>
                <View style={styles.chipWrap}>
                  {COMMON_ALLERGENS.map((allergen) => {
                    const active = allergens.some(
                      (item) => item.toLowerCase() === allergen.toLowerCase()
                    );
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

                {allergens.filter(
                  (allergen) =>
                    !COMMON_ALLERGENS.some(
                      (common) =>
                        common.toLowerCase() === allergen.toLowerCase()
                    )
                ).length > 0 && (
                  <View style={styles.chipWrap}>
                    {allergens
                      .filter(
                        (allergen) =>
                          !COMMON_ALLERGENS.some(
                            (common) =>
                              common.toLowerCase() ===
                              allergen.toLowerCase()
                          )
                      )
                      .map((allergen) => (
                        <TouchableOpacity
                          key={allergen}
                          style={[styles.chip, styles.chipActive]}
                          onPress={() => toggleAllergen(allergen)}
                          accessibilityRole="button"
                          accessibilityLabel={`Remove ${allergen}`}
                        >
                          <Text style={styles.chipTextActive}>
                            {allergen}
                          </Text>
                          <Ionicons
                            name="close"
                            size={11}
                            color={theme.colors.onPrimary}
                          />
                        </TouchableOpacity>
                      ))}
                  </View>
                )}

                <View style={styles.customRow}>
                  <TextInput
                    style={[styles.input, styles.customInput]}
                    value={customAllergen}
                    onChangeText={setCustomAllergen}
                    placeholder="Other allergen(s), comma separated"
                    placeholderTextColor={theme.colors.onSurfaceVariant}
                    onSubmitEditing={addCustom}
                    accessibilityLabel="Other allergens"
                  />
                  <TouchableOpacity
                    style={styles.addButton}
                    onPress={addCustom}
                    accessibilityRole="button"
                    accessibilityLabel="Add allergen"
                  >
                    <Ionicons
                      name="add"
                      size={20}
                      color={theme.colors.primary}
                    />
                  </TouchableOpacity>
                </View>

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
                    styles.saveButton,
                    saving && styles.saveButtonDisabled,
                  ]}
                  onPress={handleSave}
                  disabled={saving}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Save my profile node"
                >
                  {saving ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.onPrimary}
                    />
                  ) : (
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={18}
                      color={theme.colors.onPrimary}
                    />
                  )}
                  <Text style={styles.saveText}>
                    {saving ? 'Saving...' : 'Save profile node'}
                  </Text>
                </TouchableOpacity>

                <Text style={styles.disclaimer}>
                  This is a community report, not medical advice. Your saved
                  profile stays in the FoodSense database.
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
  avatarRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarPreview: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    overflow: 'hidden',
  },
  avatarImage: { width: '100%', height: '100%' },
  avatarInitials: {
    fontSize: 24,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  avatarActions: { flex: 1, gap: 8, alignItems: 'flex-start' },
  avatarButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryContainer,
  },
  avatarButtonText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  removeAvatar: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.error,
    paddingHorizontal: 6,
  },
  label: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 16,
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
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 7,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
  chipTextActive: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.onPrimary,
  },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  customInput: { flex: 1 },
  addButton: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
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
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: theme.borderRadius.lg,
    backgroundColor: theme.colors.primary,
    marginTop: 20,
  },
  saveButtonDisabled: { opacity: 0.65 },
  saveText: {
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
