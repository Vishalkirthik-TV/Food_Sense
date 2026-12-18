import React from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, Surface } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';

import { theme } from '../theme/theme';

export type ScanVerdict = {
  kind: 'allergen' | 'safe';
  riskLevel: 'high' | 'medium' | 'low';
  allergens: string[];
  ingredients: string[];
  primaryIngredient?: string;
  severity?: 'high' | 'medium' | 'low';
};

type Props = {
  verdict: ScanVerdict | null;
  onClose: () => void;
  onDetailedReport: () => void;
  onScanAgain: () => void;
};

export default function ScanVerdictModal({
  verdict,
  onClose,
  onDetailedReport,
  onScanAgain,
}: Props) {
  const isAllergen = verdict?.kind === 'allergen';

  return (
    <Modal
      visible={verdict !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <Surface style={styles.card}>
          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
          >
            <View
              style={[
                styles.iconWrap,
                isAllergen ? styles.iconWrapDanger : styles.iconWrapSafe,
              ]}
            >
              <Ionicons
                name={isAllergen ? 'warning' : 'checkmark-circle'}
                size={38}
                color={
                  isAllergen ? theme.colors.error : theme.colors.primary
                }
                accessible={false}
              />
            </View>

            <Text
              style={[
                styles.title,
                isAllergen ? styles.titleDanger : styles.titleSafe,
              ]}
              accessibilityRole="header"
            >
              {isAllergen ? 'ALLERGEN DETECTED' : 'SAFE TO EAT'}
            </Text>

            {isAllergen && verdict ? (
              <>
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>DETECTED INGREDIENT</Text>
                  <Text style={styles.infoValue}>
                    "{verdict.primaryIngredient ||
                      verdict.ingredients[0] ||
                      'Ingredient list'}"
                  </Text>
                </View>
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>CONTAINS ALLERGEN</Text>
                  <Text style={styles.infoValue}>
                    {verdict.allergens.join(', ') || 'Unlisted allergen'}
                  </Text>
                </View>
                <View style={styles.infoCard}>
                  <Text style={styles.infoLabel}>RISK LEVEL</Text>
                  <Text
                    style={[
                      styles.infoValue,
                      {
                        color:
                          verdict.riskLevel === 'high'
                            ? theme.colors.error
                            : theme.colors.tertiary,
                      },
                    ]}
                  >
                    {(verdict.severity || verdict.riskLevel).toUpperCase()}
                  </Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.safeText}>
                  No known allergens detected that match your profile.
                </Text>
                <Text style={styles.safeSubtext}>
                  This product appears safe for your dietary restrictions.
                </Text>
                {!!verdict && verdict.ingredients.length > 0 && (
                  <View style={styles.infoCard}>
                    <Text style={styles.infoLabel}>INGREDIENTS CHECKED</Text>
                    <Text style={styles.infoValue}>
                      {verdict.ingredients.length}
                    </Text>
                  </View>
                )}
              </>
            )}

            <View style={styles.actions}>
              {isAllergen ? (
                <>
                  <Button
                    mode="contained"
                    onPress={onDetailedReport}
                    buttonColor={theme.colors.primary}
                    textColor="#FFFFFF"
                    style={styles.primaryButton}
                    icon="sparkles"
                  >
                    Get Detailed Report
                  </Button>
                  <Button
                    mode="outlined"
                    onPress={onScanAgain}
                    textColor={theme.colors.primary}
                    style={styles.secondaryButton}
                    icon="camera"
                  >
                    Scan Again
                  </Button>
                  <Button
                    mode="text"
                    onPress={onClose}
                    textColor={theme.colors.onSurfaceVariant}
                  >
                    Close
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    mode="contained"
                    onPress={onClose}
                    buttonColor={theme.colors.primary}
                    textColor="#FFFFFF"
                    style={styles.primaryButton}
                    icon="checkmark"
                  >
                    Great!
                  </Button>
                  <Button
                    mode="outlined"
                    onPress={onDetailedReport}
                    textColor={theme.colors.primary}
                    style={styles.secondaryButton}
                    icon="sparkles"
                  >
                    Get Detailed Report
                  </Button>
                  <Button
                    mode="text"
                    onPress={onScanAgain}
                    textColor={theme.colors.onSurfaceVariant}
                  >
                    Scan Again
                  </Button>
                </>
              )}
            </View>

            <Text style={styles.disclaimer}>
              Always verify the physical label. AI-supported checks can miss
              hidden or cross-contact allergens.
            </Text>
          </ScrollView>
        </Surface>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(16, 24, 19, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '84%',
    borderRadius: 26,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
    ...theme.shadows.md,
  },
  scroll: {
    padding: 22,
    alignItems: 'center',
  },
  iconWrap: {
    width: 74,
    height: 74,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  iconWrapDanger: { backgroundColor: theme.colors.errorContainer },
  iconWrapSafe: { backgroundColor: theme.colors.primaryContainer },
  title: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
    marginBottom: 16,
  },
  titleDanger: { color: theme.colors.error },
  titleSafe: { color: theme.colors.primary },
  infoCard: {
    width: '100%',
    borderRadius: 14,
    padding: 13,
    backgroundColor: theme.colors.surfaceVariant,
    marginBottom: 8,
  },
  infoLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.colors.onSurfaceVariant,
    marginBottom: 4,
  },
  infoValue: {
    fontSize: 15.5,
    lineHeight: 21,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  safeText: {
    fontSize: 15,
    lineHeight: 21,
    color: theme.colors.onSurface,
    textAlign: 'center',
    fontWeight: '600',
  },
  safeSubtext: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 14,
  },
  actions: {
    width: '100%',
    marginTop: 10,
  },
  primaryButton: {
    borderRadius: 13,
    marginBottom: 8,
  },
  secondaryButton: {
    borderRadius: 13,
    marginBottom: 4,
    borderColor: theme.colors.primary,
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 16,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 12,
  },
});
