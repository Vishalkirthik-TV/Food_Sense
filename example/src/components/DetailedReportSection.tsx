import React from 'react';
import {
  ActivityIndicator,
  Linking,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';

import { useAppData, type ScanRecord } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  fetchDetailedReport,
  runResearchReport,
  saveDetailedReport,
  type DetailedReport,
  type ResearchProgress,
} from '../services/detailedReportService';
import ResearchProgressCard from './ResearchProgressCard';
import { theme } from '../theme/theme';

type ReportSectionKey =
  | 'productSummary'
  | 'detailedRiskAssessment'
  | 'alternativeProducts'
  | 'nutritionalConsiderations'
  | 'safetyRecommendations'
  | 'emergencyPreparedness'
  | 'shoppingTips'
  | 'restaurantGuidance'
  | 'followUpActions';

const SECTIONS: Array<{
  key: ReportSectionKey;
  title: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'productSummary', title: 'Product summary', icon: 'document-text-outline' },
  { key: 'detailedRiskAssessment', title: 'Risk assessment', icon: 'warning-outline' },
  { key: 'alternativeProducts', title: 'Alternative products', icon: 'swap-horizontal-outline' },
  { key: 'nutritionalConsiderations', title: 'Nutrition notes', icon: 'nutrition-outline' },
  { key: 'safetyRecommendations', title: 'Safety recommendations', icon: 'shield-checkmark-outline' },
  { key: 'emergencyPreparedness', title: 'Emergency preparedness', icon: 'medkit-outline' },
  { key: 'shoppingTips', title: 'Shopping tips', icon: 'cart-outline' },
  { key: 'restaurantGuidance', title: 'Eating out', icon: 'restaurant-outline' },
  { key: 'followUpActions', title: 'Follow-up actions', icon: 'checkmark-done-outline' },
];

function formatReportDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'just now';
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function SectionValue({ value }: { value: string | string[] }) {
  if (Array.isArray(value)) {
    return (
      <View style={styles.bulletList}>
        {value.map((item, index) => (
          <View key={`${item}-${index}`} style={styles.bulletRow}>
            <Ionicons
              name="checkmark-circle"
              size={14}
              color={theme.colors.primary}
              style={styles.bulletIcon}
            />
            <Text style={styles.bulletText}>{item}</Text>
          </View>
        ))}
      </View>
    );
  }
  return <Text style={styles.sectionText}>{value}</Text>;
}

const VERDICT_META: Record<
  NonNullable<DetailedReport['verdict']>,
  {
    label: string;
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    color: string;
    background: string;
  }
> = {
  avoid: {
    label: 'AVOID',
    title: 'Allergen match found',
    icon: 'alert-circle',
    color: theme.colors.error,
    background: theme.colors.errorContainer,
  },
  insufficient: {
    label: 'NOT ENOUGH EVIDENCE',
    title: 'This product cannot be cleared',
    icon: 'help-circle',
    color: theme.colors.tertiary,
    background: theme.colors.tertiaryContainer,
  },
  caution: {
    label: 'CAUTION',
    title: 'Other allergens are declared',
    icon: 'warning',
    color: theme.colors.tertiary,
    background: theme.colors.tertiaryContainer,
  },
  'no-match': {
    label: 'NO MATCH FOUND',
    title: 'Not a safety guarantee',
    icon: 'shield-outline',
    color: theme.colors.primary,
    background: theme.colors.primaryContainer,
  },
};

export default function DetailedReportSection({
  record,
  autoGenerate = false,
}: {
  record: ScanRecord;
  autoGenerate?: boolean;
}) {
  const { allergies, profile, callApiBaseUrl, attachDetailedReport } =
    useAppData();
  const { token } = useAuth();
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [progress, setProgress] = React.useState<ResearchProgress | null>(null);
  const controllerRef = React.useRef<AbortController | null>(null);
  const autoStartedForRef = React.useRef<string | null>(null);
  const cloudSyncedForRef = React.useRef<string | null>(null);

  React.useEffect(() => () => controllerRef.current?.abort(), []);

  const report = record.detailedReport;
  const verdictMeta = report?.verdict ? VERDICT_META[report.verdict] : null;
  const canResume = !!progress && progress.status === 'running';

  const generate = React.useCallback(async () => {
    if (generating) return;
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setGenerating(true);
    setError(null);
    const resumableJobId =
      progress && progress.status === 'running' ? progress.jobId : undefined;
    if (!resumableJobId) setProgress(null);
    try {
      const next = await runResearchReport(
        {
          apiBaseUrl: callApiBaseUrl,
          scan: {
            type: record.type,
            product: record.product,
            brand: record.brand,
            barcode: record.barcode,
            riskLevel: record.riskLevel,
            allergens: record.allergens,
            productAllergens: record.productAllergens,
            ingredients: record.ingredients,
            preview: record.preview,
          },
          profile: {
            allergies,
            age: profile.age,
            gender: profile.gender,
            bloodGroup: profile.bloodGroup,
          },
          signal: controller.signal,
          resumeJobId: resumableJobId,
          onProgress: (nextProgress) => {
            if (!controller.signal.aborted) setProgress(nextProgress);
          },
        }
      );
      attachDetailedReport(record.id, next);
      if (token) {
        saveDetailedReport({
          apiBaseUrl: callApiBaseUrl,
          token,
          scanId: record.id,
          report: next,
          product: record.product,
          barcode: record.barcode,
        }).catch((saveError) =>
          console.warn('Could not save detailed report to MongoDB:', saveError)
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(
        err instanceof Error
          ? err.message
          : 'Could not generate the report. Try again.'
      );
    } finally {
      setGenerating(false);
    }
  }, [
    generating,
    callApiBaseUrl,
    record,
    allergies,
    profile,
    attachDetailedReport,
    progress,
    token,
  ]);

  React.useEffect(() => {
    if (!autoGenerate || report) return;
    if (autoStartedForRef.current === record.id) return;
    autoStartedForRef.current = record.id;
    generate();
  }, [autoGenerate, report, record.id, generate]);

  // Pull a stored report from MongoDB (or backfill an older local-only one).
  React.useEffect(() => {
    if (!token) return;
    const syncKey = `${record.id}|${token}`;
    if (cloudSyncedForRef.current === syncKey) return;
    cloudSyncedForRef.current = syncKey;

    let cancelled = false;
    (async () => {
      try {
        const stored = await fetchDetailedReport({
          apiBaseUrl: callApiBaseUrl,
          token,
          scanId: record.id,
        });
        if (cancelled) return;
        if (stored) {
          if (!record.detailedReport) attachDetailedReport(record.id, stored);
        } else if (record.detailedReport) {
          await saveDetailedReport({
            apiBaseUrl: callApiBaseUrl,
            token,
            scanId: record.id,
            report: record.detailedReport,
            product: record.product,
            barcode: record.barcode,
          });
        }
      } catch (syncError) {
        console.warn('Could not sync detailed report with the server:', syncError);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    token,
    record.id,
    record.detailedReport,
    record.product,
    record.barcode,
    callApiBaseUrl,
    attachDetailedReport,
  ]);

  return (
    <>
      <Surface style={styles.card}>
        <View style={styles.headerRow}>
          <View style={styles.headerIcon}>
            <Ionicons
              name="sparkles"
              size={18}
              color={theme.colors.primary}
            />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.sectionLabel}>DETAILED REPORT</Text>
            <Text style={styles.heading}>
              {report
                ? 'Your personalized safety report'
                : 'Get a personalized safety report'}
            </Text>
          </View>
        </View>

        <Text style={styles.description}>
          {report
            ? `Generated ${formatReportDate(report.generatedAt)}${
                report.format === 'fallback' ? ' (offline template)' : ' with AI'
              }. Saved with this scan.`
            : 'A deep, personalized analysis of this product for your allergy profile: risks, alternatives, nutrition notes, emergency steps and more.'}
        </Text>

        {!report && (
          <TouchableOpacity
            style={[styles.generateButton, generating && styles.buttonDisabled]}
            onPress={generate}
            disabled={generating}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Generate detailed report"
          >
            {generating ? (
              <ActivityIndicator size="small" color={theme.colors.onPrimary} />
            ) : (
              <Ionicons name="sparkles" size={16} color={theme.colors.onPrimary} />
            )}
            <Text style={styles.generateButtonText}>
              {generating
                ? 'Generating report...'
                : canResume
                  ? 'Resume research'
                  : 'Generate detailed report'}
            </Text>
          </TouchableOpacity>
        )}

        {error && (
          <View style={styles.errorBox}>
            <Ionicons
              name="alert-circle"
              size={16}
              color={theme.colors.error}
            />
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {report && (
          <TouchableOpacity
            style={styles.regenerateRow}
            onPress={generate}
            disabled={generating}
            accessibilityRole="button"
            accessibilityLabel="Regenerate detailed report"
          >
            {generating ? (
              <ActivityIndicator size="small" color={theme.colors.primary} />
            ) : (
              <Ionicons
                name="refresh"
                size={14}
                color={theme.colors.primary}
              />
            )}
            <Text style={styles.regenerateText}>
              {generating ? 'Regenerating...' : 'Regenerate report'}
            </Text>
          </TouchableOpacity>
        )}
      </Surface>

      {progress && (
        <ResearchProgressCard progress={progress} generating={generating} />
      )}

      {report && verdictMeta && (
        <Surface
          style={[
            styles.card,
            styles.verdictCard,
            { backgroundColor: verdictMeta.background },
          ]}
        >
          <View style={styles.verdictRow}>
            <Ionicons
              name={verdictMeta.icon}
              size={24}
              color={verdictMeta.color}
              accessible={false}
            />
            <View style={styles.verdictCopy}>
              <Text style={[styles.verdictLabel, { color: verdictMeta.color }]}>
                {verdictMeta.label}
              </Text>
              <Text style={styles.verdictTitle}>{verdictMeta.title}</Text>
            </View>
            {!!report.confidence && (
              <View style={styles.confidencePill}>
                <Text style={styles.confidenceText}>
                  {report.confidence.toUpperCase()} CONFIDENCE
                </Text>
              </View>
            )}
          </View>
          <Text style={styles.verdictNote}>
            {report.verdict === 'avoid'
              ? 'This product matches your allergen profile in the available evidence. Avoid it and verify the physical label.'
              : report.verdict === 'insufficient'
                ? 'Evidence is incomplete, conflicting, or carries cross-contact warnings. This app will not call the product safe - treat it as unverified.'
                : report.verdict === 'caution'
                  ? 'No match to your allergens was found, but the product declares other allergens. Check the label before eating.'
                  : 'No match to your allergens was found in the available evidence. That is not proof the product is safe.'}
          </Text>
        </Surface>
      )}

      {report &&
        SECTIONS.map((section) => {
          const value = report[section.key];
          if (!value || (Array.isArray(value) && value.length === 0)) return null;
          return (
            <Surface key={section.key} style={styles.card}>
              <View style={styles.sectionHeader}>
                <Ionicons
                  name={section.icon}
                  size={16}
                  color={theme.colors.primary}
                />
                <Text style={styles.sectionTitle}>{section.title}</Text>
              </View>
              <SectionValue value={value} />
            </Surface>
          );
        })}

      {report && report.conflicts && report.conflicts.length > 0 && (
        <Surface style={styles.card}>
          <View style={styles.sectionHeader}>
            <Ionicons
              name="git-compare-outline"
              size={16}
              color={theme.colors.error}
            />
            <Text style={styles.sectionTitle}>Conflicting information</Text>
          </View>
          {report.conflicts.map((conflict, index) => (
            <View key={`${conflict}-${index}`} style={styles.flagRow}>
              <Ionicons
                name="alert-circle-outline"
                size={14}
                color={theme.colors.error}
                style={styles.flagIcon}
                accessible={false}
              />
              <Text style={styles.flagText}>{conflict}</Text>
            </View>
          ))}
        </Surface>
      )}

      {report && report.uncertainties && report.uncertainties.length > 0 && (
        <Surface style={styles.card}>
          <View style={styles.sectionHeader}>
            <Ionicons
              name="help-circle-outline"
              size={16}
              color={theme.colors.tertiary}
            />
            <Text style={styles.sectionTitle}>Uncertainty indicators</Text>
          </View>
          {report.uncertainties.map((uncertainty, index) => (
            <View key={`${uncertainty}-${index}`} style={styles.flagRow}>
              <Ionicons
                name="ellipse"
                size={7}
                color={theme.colors.tertiary}
                style={styles.flagIcon}
                accessible={false}
              />
              <Text style={styles.flagText}>{uncertainty}</Text>
            </View>
          ))}
        </Surface>
      )}

      {report && report.sources && report.sources.length > 0 && (
        <Surface style={styles.card}>
          <View style={styles.sectionHeader}>
            <Ionicons
              name="library-outline"
              size={16}
              color={theme.colors.primary}
            />
            <Text style={styles.sectionTitle}>Sources cited</Text>
          </View>
          {report.sources.map((source) => (
            <TouchableOpacity
              key={`${source.id}-${source.title}`}
              style={styles.sourceRow}
              activeOpacity={source.url ? 0.7 : 1}
              disabled={!source.url}
              onPress={() => {
                if (source.url) Linking.openURL(source.url).catch(() => undefined);
              }}
              accessibilityRole={source.url ? 'link' : undefined}
            >
              <View style={styles.sourceIndex}>
                <Text style={styles.sourceIndexText}>{source.id}</Text>
              </View>
              <View style={styles.sourceCopy}>
                <Text style={styles.sourceTitle} numberOfLines={2}>
                  {source.title}
                </Text>
                <Text style={styles.sourceMeta} numberOfLines={1}>
                  {source.source}
                  {source.url ? ` · ${source.url}` : ''}
                </Text>
              </View>
              {!!source.url && (
                <Ionicons
                  name="open-outline"
                  size={14}
                  color={theme.colors.primary}
                  accessible={false}
                />
              )}
            </TouchableOpacity>
          ))}
        </Surface>
      )}

      {report && (
        <Text style={styles.disclaimer}>
          AI-generated guidance for information only - not a substitute for
          professional medical advice. Always verify the physical label.
        </Text>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginTop: 11,
    ...theme.shadows.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  headerText: {
    flex: 1,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
    marginBottom: 2,
  },
  heading: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  description: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    marginBottom: 14,
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 18,
  },
  generateButtonText: {
    color: theme.colors.onPrimary,
    fontSize: 14.5,
    fontWeight: '800',
  },
  buttonDisabled: {
    opacity: 0.65,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.errorContainer,
  },
  errorText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.error,
    fontWeight: '600',
  },
  regenerateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
  },
  regenerateText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  sectionText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.colors.onSurface,
  },
  bulletList: {
    gap: 8,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
  },
  bulletIcon: {
    marginTop: 3,
  },
  bulletText: {
    flex: 1,
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.colors.onSurface,
  },
  disclaimer: {
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 12,
    paddingHorizontal: 12,
  },
  verdictCard: { borderWidth: 0 },
  verdictRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  verdictCopy: { flex: 1, minWidth: 0 },
  verdictLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
  },
  verdictTitle: {
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  confidencePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.65)',
  },
  confidenceText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onSurfaceVariant,
  },
  verdictNote: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurface,
    marginTop: 10,
  },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    marginBottom: 7,
  },
  flagIcon: { marginTop: 3 },
  flagText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurface,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.outlineVariant,
  },
  sourceIndex: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  sourceIndexText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  sourceCopy: { flex: 1, minWidth: 0 },
  sourceTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  sourceMeta: {
    fontSize: 10.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
});
