import React from 'react';
import {
  Image,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import AllergenIcon from '../components/AllergenIcon';
import BarcodeRecommendations from '../components/BarcodeRecommendations';
import { useAppData, type ScanRecord } from '../context/AppContext';
import { theme } from '../theme/theme';
import type { HistoryStackParamList } from '../navigation/types';
import ConfirmationModal from './ConfirmationModal';

type Props = NativeStackScreenProps<HistoryStackParamList, 'HistoryDetail'>;

function ScanArtwork({ record }: { record: ScanRecord }) {
  const [failed, setFailed] = React.useState(false);
  const uri = record.type === 'barcode' ? record.productImageUrl : undefined;
  const showPhoto = !!uri && /^https:\/\//i.test(uri) && !failed;

  return (
    <View style={[styles.artwork, showPhoto && styles.artworkWithPhoto]}>
      {showPhoto ? (
        <Image
          source={{ uri }}
          style={styles.productImage}
          resizeMode="contain"
          accessible={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <Ionicons
          name={
            record.type === 'barcode' ? 'cube-outline' : 'document-text-outline'
          }
          size={34}
          color={theme.colors.primary}
          accessible={false}
        />
      )}
    </View>
  );
}

type RiskInfo = {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  background: string;
  title: string;
  subtitle: string;
};

function getRiskInfo(record: ScanRecord): RiskInfo {
  switch (record.riskLevel) {
    case 'high':
      return {
        icon: 'alert-circle',
        color: theme.colors.error,
        background: theme.colors.errorContainer,
        title: 'HIGH RISK',
        subtitle:
          record.type === 'ingredients'
            ? 'This label contains allergens you have configured.'
            : 'This product contains allergens you have configured.',
      };
    case 'medium':
      return {
        icon: 'warning',
        color: theme.colors.tertiary,
        background: theme.colors.tertiaryContainer,
        title: 'MODERATE RISK',
        subtitle:
          record.type === 'ingredients'
            ? 'Allergens matching your profile were found at a lower severity — double-check the label.'
            : 'This product contains allergens, but none of the ones you configured.',
      };
    case 'low':
      return {
        icon: 'checkmark-circle',
        color: theme.colors.primary,
        background: theme.colors.primaryContainer,
        title: 'SAFE',
        subtitle: 'None of your configured allergens were detected.',
      };
    default:
      return {
        icon: 'help-circle',
        color: theme.colors.onSurfaceVariant,
        background: theme.colors.surfaceContainer,
        title: 'NOT FOUND',
        subtitle: 'This product could not be found in the database.',
      };
  }
}

function formatFullDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HistoryDetailScreen({ route, navigation }: Props) {
  const { scanId } = route.params;
  const { history, removeScan } = useAppData();
  const [deleteConfirmationVisible, setDeleteConfirmationVisible] =
    React.useState(false);

  const record = history.find((r) => r.id === scanId);

  if (!record) {
    return (
      <View style={styles.missing}>
        <Ionicons
          name="alert-circle-outline"
          size={48}
          color={theme.colors.outline}
        />
        <Text style={styles.missingTitle}>Scan not found</Text>
        <Text style={styles.missingText}>
          This scan was deleted or the history was cleared.
        </Text>
        <TouchableOpacity
          style={styles.missingBack}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.missingBackText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const risk = getRiskInfo(record);
  const isIngredients = record.type === 'ingredients';

  const confirmDelete = () => {
    setDeleteConfirmationVisible(true);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <ConfirmationModal
        visible={deleteConfirmationVisible}
        title="Delete this scan?"
        message="This scan will be permanently removed from your history."
        confirmLabel="Delete scan"
        onCancel={() => setDeleteConfirmationVisible(false)}
        onConfirm={() => {
          setDeleteConfirmationVisible(false);
          removeScan(record.id);
          navigation.goBack();
        }}
      />
      <Surface style={styles.scanHeader}>
        <View style={styles.identityRow}>
          <ScanArtwork
            key={`${record.id}:${record.productImageUrl ?? ''}`}
            record={record}
          />
          <View style={styles.identityText}>
            {!isIngredients && !!record.product && (
              <Text style={styles.scanType}>Barcode scan</Text>
            )}
            <Text style={styles.productName} accessibilityRole="header">
              {isIngredients
                ? 'Ingredient scan'
                : record.product || 'Barcode scan'}
            </Text>
            {!isIngredients && !!record.brand && (
              <Text style={styles.productBrand}>{record.brand}</Text>
            )}
          </View>
        </View>
        <View style={[styles.riskBanner, { backgroundColor: risk.background }]}>
          <Ionicons
            name={risk.icon}
            size={24}
            color={risk.color}
            accessible={false}
          />
          <View style={styles.identityText}>
            <Text style={[styles.riskTitle, { color: risk.color }]}>
              {risk.title}
            </Text>
            <Text style={styles.riskSubtitle}>{risk.subtitle}</Text>
          </View>
        </View>
        <View style={styles.meta}>
          <View style={styles.metaItem}>
            <Ionicons
              name="time-outline"
              size={16}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
            />
            <Text style={styles.metaText}>
              {formatFullDate(record.timestamp)}
            </Text>
          </View>
          {!!record.barcode && (
            <View style={styles.metaItem}>
              <Ionicons
                name="barcode-outline"
                size={16}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
              <Text style={styles.metaText}>{record.barcode}</Text>
            </View>
          )}
          {!isIngredients && !!record.product && (
            <View style={styles.metaItem}>
              <Ionicons
                name="information-circle-outline"
                size={16}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
              <Text style={styles.metaText}>Open Food Facts</Text>
            </View>
          )}
        </View>
      </Surface>

      {/* Your allergens */}
      <Surface style={styles.card}>
        <Text style={styles.sectionLabel}>YOUR ALLERGENS FOUND</Text>
        {record.allergens.length > 0 ? (
          <View style={styles.chipRow}>
            {record.allergens.map((allergen, index) => (
              <View
                key={`${allergen}-${index}`}
                style={[styles.ingredientPill, styles.alertPill]}
              >
                <AllergenIcon allergen={allergen} color={theme.colors.error} />
                <Text style={styles.alertPillText}>{allergen}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.safeRow}>
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={theme.colors.primary}
            />
            <Text style={styles.safeText}>
              None of your configured allergens detected
            </Text>
          </View>
        )}
      </Surface>

      {/* All product allergens (barcode scans) */}
      {!isIngredients &&
        !!record.productAllergens &&
        record.productAllergens.length > 0 && (
          <Surface style={styles.card}>
            <Text style={styles.sectionLabel}>
              ALL ALLERGENS IN THIS PRODUCT
            </Text>
            <View style={styles.chipRow}>
              {record.productAllergens.map((allergen, index) => (
                <View
                  key={`${allergen}-${index}`}
                  style={styles.ingredientPill}
                >
                  <AllergenIcon
                    allergen={allergen}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <Text style={styles.ingredientPillText}>{allergen}</Text>
                </View>
              ))}
            </View>
          </Surface>
        )}

      {/* Ingredients */}
      {isIngredients && (
        <Surface style={styles.card}>
          <Text style={styles.sectionLabel}>
            {record.ingredients && record.ingredients.length > 0
              ? `DETECTED INGREDIENTS (${record.ingredients.length})`
              : 'DETECTED TEXT'}
          </Text>
          {record.ingredients && record.ingredients.length > 0 ? (
            <View style={styles.chipRow}>
              {record.ingredients.map((ingredient, index) => (
                <View
                  key={`${ingredient}-${index}`}
                  style={styles.ingredientPill}
                >
                  <Text style={styles.ingredientPillText}>{ingredient}</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={styles.previewText}>{record.preview}</Text>
          )}
          <Text style={styles.hint}>
            Recognized on-device — always verify the physical label.
          </Text>
        </Surface>
      )}

      {record.type === 'barcode' && (
        <BarcodeRecommendations key={record.id} record={record} />
      )}

      {/* Delete */}
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={confirmDelete}
        activeOpacity={0.75}
      >
        <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
        <Text style={styles.deleteText}>Delete this scan</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 18, paddingBottom: 40 },
  scanHeader: {
    gap: 16,
    padding: 16,
    borderRadius: 24,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1, minWidth: 0 },
  artwork: {
    width: 84,
    height: 84,
    padding: 8,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  artworkWithPhoto: { backgroundColor: theme.colors.surfaceBright },
  productImage: { width: '100%', height: '100%' },
  scanType: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  riskBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  riskTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  riskSubtitle: {
    fontSize: 13,
    color: theme.colors.onSurface,
    marginTop: 4,
    lineHeight: 18,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginTop: 11,
    ...theme.shadows.sm,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  metaText: {
    flexShrink: 1,
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
    marginBottom: 12,
  },
  productName: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  productBrand: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 7,
  },
  ingredientPill: {
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    backgroundColor: theme.colors.surfaceVariant,
  },
  ingredientPillText: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurface,
  },
  alertPill: {
    backgroundColor: theme.colors.errorContainer,
  },
  alertPillText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 12.5,
    lineHeight: 18,
  },
  safeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  safeText: {
    fontSize: 14,
    color: theme.colors.secondary,
    fontWeight: '600',
    flex: 1,
  },
  previewText: {
    fontSize: 14,
    color: theme.colors.onSurface,
    lineHeight: 20,
  },
  hint: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 10,
    lineHeight: 16,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: 15,
    backgroundColor: theme.colors.errorContainer,
  },
  deleteText: {
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 15,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: theme.colors.background,
  },
  missingTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 12,
  },
  missingText: {
    fontSize: 13.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  missingBack: {
    marginTop: 18,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
  },
  missingBackText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
