import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { Surface } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import DetailedReportSection from '../components/DetailedReportSection';
import { useAppData } from '../context/AppContext';
import { theme } from '../theme/theme';
import type { RootStackParamList } from '../navigation/types';

type Props = NativeStackScreenProps<RootStackParamList, 'DetailedReport'>;

const RISK_META: Record<
  'high' | 'medium' | 'low' | 'unknown',
  {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    background: string;
  }
> = {
  high: {
    label: 'HIGH RISK',
    icon: 'alert-circle',
    color: theme.colors.error,
    background: theme.colors.errorContainer,
  },
  medium: {
    label: 'CHECK SOURCE',
    icon: 'warning',
    color: theme.colors.tertiary,
    background: theme.colors.tertiaryContainer,
  },
  low: {
    label: 'CLEAR',
    icon: 'checkmark-circle',
    color: theme.colors.primary,
    background: theme.colors.primaryContainer,
  },
  unknown: {
    label: 'UNKNOWN',
    icon: 'help-circle',
    color: theme.colors.onSurfaceVariant,
    background: theme.colors.surfaceContainer,
  },
};

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DetailedReportScreen({ route, navigation }: Props) {
  const { scanId } = route.params;
  const { history } = useAppData();
  const record = history.find((item) => item.id === scanId);

  if (!record) {
    return (
      <View style={styles.missing}>
        <Ionicons
          name="document-text-outline"
          size={48}
          color={theme.colors.outline}
        />
        <Text style={styles.missingTitle}>Scan not found</Text>
        <Text style={styles.missingText}>
          This scan was deleted or the history was cleared.
        </Text>
        <Text style={styles.missingLink} onPress={() => navigation.goBack()}>
          Go back
        </Text>
      </View>
    );
  }

  const risk = RISK_META[record.riskLevel];

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Surface style={styles.header}>
        <View style={styles.headerTop}>
          <View style={styles.headerIcon}>
            <Ionicons
              name="sparkles"
              size={21}
              color={theme.colors.primary}
              accessible={false}
            />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.eyebrow}>DETAILED AI REPORT</Text>
            <Text style={styles.title} accessibilityRole="header">
              {record.product ||
                (record.type === 'barcode' ? 'Barcode scan' : 'Ingredient scan')}
            </Text>
            {!!record.brand && (
              <Text style={styles.brand}>{record.brand}</Text>
            )}
          </View>
        </View>

        <View style={styles.metaRow}>
          <View
            style={[styles.riskBadge, { backgroundColor: risk.background }]}
          >
            <Ionicons
              name={risk.icon}
              size={13}
              color={risk.color}
              accessible={false}
            />
            <Text style={[styles.riskText, { color: risk.color }]}>
              {risk.label}
            </Text>
          </View>
          <View style={styles.metaItem}>
            <Ionicons
              name="time-outline"
              size={13}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
            />
            <Text style={styles.metaText}>{formatDate(record.timestamp)}</Text>
          </View>
        </View>
      </Surface>

      <DetailedReportSection record={record} autoGenerate />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 18, paddingBottom: 40 },
  header: {
    borderRadius: 24,
    padding: 16,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: theme.colors.secondary,
  },
  title: {
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 3,
  },
  brand: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: 14,
  },
  riskBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  riskText: { fontSize: 9.5, fontWeight: '800', letterSpacing: 0.5 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  metaText: { fontSize: 11.5, color: theme.colors.onSurfaceVariant },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
    backgroundColor: theme.colors.background,
  },
  missingTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: theme.colors.onSurface,
    marginTop: 14,
  },
  missingText: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 7,
  },
  missingLink: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.primary,
    marginTop: 18,
  },
});
