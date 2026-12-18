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

import type {
  ContributionInput,
  FoodIntelContribution,
  Severity,
} from '../services/foodIntelService';
import { theme } from '../theme/theme';

export type ContributionModalMode =
  | { kind: 'create' }
  | { kind: 'edit'; contribution: FoodIntelContribution }
  | { kind: 'correction'; target: FoodIntelContribution };

type Props = {
  visible: boolean;
  mode: ContributionModalMode;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: ContributionInput) => void;
};

const SEVERITIES: Severity[] = ['mild', 'moderate', 'severe'];

export default function ContributionModal({
  visible,
  mode,
  submitting,
  error,
  onClose,
  onSubmit,
}: Props) {
  const initial = mode.kind === 'edit' ? mode.contribution : null;
  const target = mode.kind === 'correction' ? mode.target : null;

  const [product, setProduct] = React.useState('');
  const [ingredient, setIngredient] = React.useState('');
  const [allergen, setAllergen] = React.useState('');
  const [reaction, setReaction] = React.useState('');
  const [severity, setSeverity] = React.useState<Severity>('moderate');
  const [notes, setNotes] = React.useState('');
  const [source, setSource] = React.useState('');
  const [localError, setLocalError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!visible) return;
    setProduct(target?.product ?? initial?.product ?? '');
    setIngredient(initial?.ingredient ?? '');
    setAllergen(target?.allergen ?? initial?.allergen ?? '');
    setReaction(initial?.reaction ?? '');
    setSeverity(initial?.severity ?? 'moderate');
    setNotes(initial?.notes ?? '');
    setSource(initial?.source ?? '');
    setLocalError(null);
  }, [visible, mode]);

  const isCorrection = mode.kind === 'correction';
  const title = isCorrection
    ? 'Suggest a correction'
    : mode.kind === 'edit'
      ? 'Edit contribution'
      : 'Add a contribution';

  const handleSubmit = () => {
    const cleanProduct = product.trim();
    const cleanAllergen = allergen.trim();
    if (!cleanProduct) {
      setLocalError('Please enter the product name.');
      return;
    }
    if (!isCorrection && !cleanAllergen) {
      setLocalError('Please enter the allergen.');
      return;
    }
    if (isCorrection && !notes.trim()) {
      setLocalError('Please describe the correction.');
      return;
    }
    setLocalError(null);
    onSubmit({
      type: isCorrection ? 'correction' : 'reaction',
      product: cleanProduct,
      ingredient: ingredient.trim(),
      allergen: cleanAllergen,
      reaction: isCorrection ? '' : reaction.trim(),
      severity,
      notes: notes.trim(),
      source: source.trim(),
      targetId: target?.id ?? null,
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
                  <Text style={styles.title}>{title}</Text>
                  <Text style={styles.subtitle}>
                    {isCorrection
                      ? `For “${target?.product}” reported by ${target?.authorName}`
                      : 'Helps other FoodSense users spot allergen risks.'}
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
                <Text style={styles.label}>Product *</Text>
                <TextInput
                  style={[styles.input, isCorrection && styles.inputDisabled]}
                  value={product}
                  onChangeText={setProduct}
                  editable={!isCorrection}
                  placeholder="e.g. Peanut Butter Cookies"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Product"
                />

                {!isCorrection && (
                  <>
                    <Text style={styles.label}>Ingredient (optional)</Text>
                    <TextInput
                      style={styles.input}
                      value={ingredient}
                      onChangeText={setIngredient}
                      placeholder="e.g. whey protein"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      accessibilityLabel="Ingredient"
                    />
                  </>
                )}

                <Text style={styles.label}>Allergen *</Text>
                <TextInput
                  style={styles.input}
                  value={allergen}
                  onChangeText={setAllergen}
                  placeholder="e.g. Milk"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Allergen"
                />

                {!isCorrection && (
                  <>
                    <Text style={styles.label}>Reaction</Text>
                    <TextInput
                      style={styles.input}
                      value={reaction}
                      onChangeText={setReaction}
                      placeholder="e.g. Hives"
                      placeholderTextColor={theme.colors.onSurfaceVariant}
                      accessibilityLabel="Reaction"
                    />
                  </>
                )}

                <Text style={styles.label}>Severity</Text>
                <View style={styles.severityRow}>
                  {SEVERITIES.map((option) => {
                    const active = severity === option;
                    return (
                      <TouchableOpacity
                        key={option}
                        style={[
                          styles.severityChip,
                          active && styles.severityChipActive,
                        ]}
                        onPress={() => setSeverity(option)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                      >
                        <Text
                          style={[
                            styles.severityText,
                            active && styles.severityTextActive,
                          ]}
                        >
                          {option.charAt(0).toUpperCase() + option.slice(1)}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={styles.label}>
                  {isCorrection ? 'What should be corrected? *' : 'Notes'}
                </Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  value={notes}
                  onChangeText={setNotes}
                  placeholder={
                    isCorrection
                      ? 'e.g. The label also warns about shared equipment with peanuts.'
                      : 'Anything you noticed: timing, symptoms, label details...'
                  }
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  multiline
                  textAlignVertical="top"
                  accessibilityLabel="Notes"
                />

                <Text style={styles.label}>Source (optional)</Text>
                <TextInput
                  style={styles.input}
                  value={source}
                  onChangeText={setSource}
                  placeholder="e.g. Self-reported, label photo, clinic"
                  placeholderTextColor={theme.colors.onSurfaceVariant}
                  accessibilityLabel="Source"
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
                  accessibilityLabel="Save contribution"
                >
                  {submitting ? (
                    <ActivityIndicator
                      size="small"
                      color={theme.colors.onPrimary}
                    />
                  ) : (
                    <Ionicons
                      name={isCorrection ? 'create-outline' : 'git-network-outline'}
                      size={17}
                      color={theme.colors.onPrimary}
                    />
                  )}
                  <Text style={styles.submitText}>
                    {submitting
                      ? 'Saving...'
                      : isCorrection
                        ? 'Submit correction'
                        : mode.kind === 'edit'
                          ? 'Save changes'
                          : 'Add to the graph'}
                  </Text>
                </TouchableOpacity>
                <Text style={styles.disclaimer}>
                  Contributions are community-reported and reviewed against the
                  product label when possible. They are not medical advice.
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
  sheetWrap: {
    maxHeight: '92%',
  },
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
  scroll: {
    maxHeight: 520,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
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
  inputDisabled: {
    opacity: 0.6,
    backgroundColor: theme.colors.surfaceVariant,
  },
  textArea: {
    minHeight: 88,
  },
  severityRow: {
    flexDirection: 'row',
    gap: 8,
  },
  severityChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  severityChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  severityText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  severityTextActive: {
    color: theme.colors.onPrimary,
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
