import React from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { useAppData, type ScanRecord } from '../context/AppContext';
import { theme } from '../theme/theme';
import type {
  HistoryStackParamList,
  RootStackParamList,
} from '../navigation/types';
import ConfirmationModal from './ConfirmationModal';

type Props = NativeStackScreenProps<HistoryStackParamList, 'HistoryList'>;

function riskIcon(
  risk: ScanRecord['riskLevel']
): keyof typeof Ionicons.glyphMap {
  switch (risk) {
    case 'high':
      return 'alert-circle';
    case 'medium':
      return 'warning';
    case 'low':
      return 'checkmark-circle';
    default:
      return 'help-circle';
  }
}

function riskColor(risk: ScanRecord['riskLevel']): string {
  switch (risk) {
    case 'high':
      return theme.colors.error;
    case 'medium':
      return theme.colors.tertiary;
    case 'low':
      return theme.colors.primary;
    default:
      return theme.colors.onSurfaceVariant;
  }
}

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HistoryScreen({ navigation }: Props) {
  const { history, stats, clearHistory } = useAppData();
  const rootNavigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [clearConfirmationVisible, setClearConfirmationVisible] =
    React.useState(false);

  const confirmClear = () => {
    setClearConfirmationVisible(true);
  };

  const renderItem = ({ item }: { item: ScanRecord }) => (
    <Pressable
      onPress={() => navigation.navigate('HistoryDetail', { scanId: item.id })}
      style={({ pressed }) => [styles.recordCard, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={`View ${item.riskLevel} risk scan details for ${
        item.product ||
        (item.type === 'barcode' ? 'barcode scan' : 'ingredient scan')
      }`}
    >
      <>
        <View style={styles.recordHeader}>
          <View
            style={[
              styles.recordIcon,
              {
                backgroundColor:
                  item.riskLevel === 'high'
                    ? theme.colors.errorContainer
                    : item.riskLevel === 'medium'
                      ? theme.colors.tertiaryContainer
                      : item.riskLevel === 'low'
                        ? theme.colors.primaryContainer
                        : theme.colors.surfaceContainer,
              },
            ]}
          >
            <Ionicons
              name={riskIcon(item.riskLevel)}
              size={21}
              color={riskColor(item.riskLevel)}
              accessible={false}
            />
          </View>
          <View style={styles.recordHeaderText}>
            <Text style={styles.recordTitle} numberOfLines={1}>
              {item.product ||
                (item.type === 'barcode' ? 'Barcode scan' : 'Ingredient scan')}
            </Text>
            <Text style={styles.recordDate}>{formatDate(item.timestamp)}</Text>
          </View>
          <View
            style={[
              styles.riskTag,
              {
                backgroundColor:
                  item.riskLevel === 'high'
                    ? theme.colors.errorContainer
                    : item.riskLevel === 'medium'
                      ? theme.colors.tertiaryContainer
                      : theme.colors.primaryContainer,
              },
            ]}
          >
            <Text
              style={[styles.riskTagText, { color: riskColor(item.riskLevel) }]}
            >
              {item.riskLevel === 'high'
                ? 'ALERT'
                : item.riskLevel === 'medium'
                  ? 'CHECK'
                  : item.riskLevel === 'low'
                    ? 'CLEAR'
                    : 'N/A'}
            </Text>
          </View>
        </View>
        {!!item.brand && (
          <Text style={styles.recordBrand} numberOfLines={1}>
            {item.brand}
          </Text>
        )}
        {!!item.preview && (
          <Text style={styles.recordPreview} numberOfLines={2}>
            {item.preview}
          </Text>
        )}
        {item.allergens.length > 0 && (
          <View style={styles.allergenRow}>
            <Ionicons
              name="warning-outline"
              size={14}
              color={theme.colors.error}
              accessible={false}
            />
            {item.allergens.slice(0, 3).map((allergen, index) => (
              <Text key={`${allergen}-${index}`} style={styles.allergenText}>
                {allergen}
              </Text>
            ))}
            {item.allergens.length > 3 && (
              <Text style={styles.allergenOverflow}>
                +{item.allergens.length - 3}
              </Text>
            )}
          </View>
        )}
        {item.detailedReport ? (
          <View style={styles.reportReady}>
            <Ionicons
              name="document-text"
              size={13}
              color={theme.colors.secondary}
              accessible={false}
            />
            <Text style={styles.reportReadyText}>Detailed report ready</Text>
          </View>
        ) : (
          <Pressable
            onPress={() =>
              rootNavigation.navigate('DetailedReport', { scanId: item.id })
            }
            style={({ pressed }) => [
              styles.reportButton,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Get detailed report for this scan"
          >
            <Ionicons
              name="sparkles"
              size={14}
              color={theme.colors.primary}
              accessible={false}
            />
            <Text style={styles.reportButtonText}>Get detailed report</Text>
            <Ionicons
              name="chevron-forward"
              size={14}
              color={theme.colors.primary}
              accessible={false}
            />
          </Pressable>
        )}
      </>
    </Pressable>
  );

  return (
    <View style={styles.container}>
      <ConfirmationModal
        visible={clearConfirmationVisible}
        title="Clear scan history?"
        message="This will permanently remove all saved scans from this device."
        confirmLabel="Clear history"
        onCancel={() => setClearConfirmationVisible(false)}
        onConfirm={() => {
          setClearConfirmationVisible(false);
          clearHistory();
        }}
      />
      <FlatList
        data={history}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <View style={styles.overviewCard}>
              <View style={styles.overviewHeading}>
                <View style={styles.overviewIcon}>
                  <Ionicons
                    name="time-outline"
                    size={21}
                    color="#FFFEFA"
                    accessible={false}
                  />
                </View>
                <View style={styles.overviewHeadingCopy}>
                  <Text style={styles.overviewEyebrow}>YOUR FOOD JOURNAL</Text>
                  <Text style={styles.overviewTitle}>Scan history</Text>
                </View>
              </View>
              <Text style={styles.overviewSubtitle}>
                A clear record of every food check.
              </Text>
              <View style={styles.overviewStats}>
                <View style={styles.overviewStat}>
                  <View style={styles.overviewStatLabelRow}>
                    <Ionicons
                      name="checkmark-circle-outline"
                      size={14}
                      color={theme.colors.primary}
                      accessible={false}
                    />
                    <Text style={styles.overviewLabel}>clear</Text>
                  </View>
                  <Text style={styles.overviewValue}>{stats.safeProducts}</Text>
                </View>
                <View style={styles.overviewStat}>
                  <View style={styles.overviewStatLabelRow}>
                    <Ionicons
                      name="warning-outline"
                      size={14}
                      color={theme.colors.error}
                      accessible={false}
                    />
                    <Text style={[styles.overviewLabel, styles.overviewAlert]}>
                      alerts
                    </Text>
                  </View>
                  <Text style={[styles.overviewValue, styles.overviewAlert]}>
                    {stats.allergensFound}
                  </Text>
                </View>
                <View style={styles.overviewStat}>
                  <View style={styles.overviewStatLabelRow}>
                    <Ionicons
                      name="scan-outline"
                      size={14}
                      color={theme.colors.secondary}
                      accessible={false}
                    />
                    <Text style={styles.overviewLabel}>scans</Text>
                  </View>
                  <Text style={styles.overviewValue}>{stats.totalScans}</Text>
                </View>
              </View>
            </View>
            {history.length > 0 && (
              <Text style={styles.sectionEyebrow}>RECENT SCANS</Text>
            )}
          </View>
        }
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <View style={styles.emptyIcon}>
              <Ionicons
                name="scan-outline"
                size={29}
                color={theme.colors.primary}
                accessible={false}
              />
            </View>
            <Text style={styles.emptyTitle}>No scans yet</Text>
            <Text style={styles.emptySubtitle}>
              Your ingredient and barcode checks will find a home here.
            </Text>
          </View>
        }
        ListFooterComponent={
          history.length > 0 ? (
            <Pressable
              onPress={confirmClear}
              style={({ pressed }) => [
                styles.clearButton,
                pressed && styles.pressed,
              ]}
              accessibilityRole="button"
            >
              <Ionicons
                name="trash-outline"
                size={16}
                color={theme.colors.error}
                accessible={false}
              />
              <Text style={styles.clearButtonText}>Clear history</Text>
            </Pressable>
          ) : undefined
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  listContent: { paddingHorizontal: 18, paddingBottom: 32 },
  listHeader: { paddingTop: 7, paddingBottom: 18 },
  overviewCard: {
    overflow: 'hidden',
    padding: 20,
    borderRadius: 24,
    backgroundColor: theme.colors.primary,
  },
  overviewHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  overviewIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
  },
  overviewHeadingCopy: { flex: 1 },
  overviewEyebrow: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1.15,
    color: '#E1E9E0',
  },
  overviewTitle: {
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: '#FFFEFA',
    marginTop: 2,
  },
  overviewSubtitle: {
    fontSize: 12,
    lineHeight: 18,
    color: '#E1E9E0',
    marginTop: 13,
  },
  overviewStats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 17,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.28)',
  },
  overviewStat: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 13,
    backgroundColor: theme.colors.surface,
  },
  overviewStatLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  overviewValue: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '800',
    color: theme.colors.primary,
    marginTop: 4,
    textAlign: 'center',
  },
  overviewAlert: {
    color: theme.colors.error,
  },
  overviewLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  sectionEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: theme.colors.onSurfaceVariant,
    marginTop: 22,
  },
  recordCard: {
    borderRadius: 20,
    padding: 15,
    marginBottom: 11,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  pressed: { opacity: 0.76 },
  recordHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  recordIcon: {
    width: 42,
    height: 42,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordHeaderText: { flex: 1, minWidth: 0 },
  recordTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  recordDate: {
    fontSize: 11.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 4,
  },
  recordBrand: {
    fontSize: 12,
    color: theme.colors.secondary,
    marginTop: 10,
  },
  riskTag: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 9,
  },
  riskTagText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  recordPreview: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    marginTop: 10,
    lineHeight: 19,
  },
  allergenRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
  },
  allergenText: {
    color: theme.colors.error,
    fontSize: 11.5,
    fontWeight: '700',
  },
  allergenOverflow: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  reportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 40,
    marginTop: 11,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryContainer,
  },
  reportButtonText: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '800',
    color: theme.colors.primary,
    textAlign: 'center',
  },
  reportReady: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 11,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.secondaryContainer,
  },
  reportReadyText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  emptyState: { alignItems: 'center', paddingTop: 38 },
  emptyIcon: {
    width: 66,
    height: 66,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.onSurface,
    marginTop: 16,
  },
  emptySubtitle: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    lineHeight: 19,
    marginTop: 7,
    textAlign: 'center',
    paddingHorizontal: 28,
  },
  clearButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.errorContainer,
  },
  clearButtonText: {
    color: theme.colors.error,
    fontSize: 13,
    fontWeight: '700',
  },
});
