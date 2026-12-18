import React from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';

import type {
  ResearchProgress,
  ResearchStage,
  ResearchStageStatus,
} from '../services/detailedReportService';
import { theme } from '../theme/theme';

const SOURCE_META: Record<
  string,
  { label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  openfoodfacts: { label: 'Open Food Facts', icon: 'barcode-outline' },
  tavily: { label: 'Web', icon: 'globe-outline' },
  firecrawl: { label: 'Deep research', icon: 'flask-outline' },
};

function stageIcon(status: ResearchStageStatus): keyof typeof Ionicons.glyphMap {
  switch (status) {
    case 'done':
      return 'checkmark-circle';
    case 'skipped':
      return 'remove-circle-outline';
    case 'failed':
      return 'alert-circle';
    case 'active':
      return 'radio-button-on';
    default:
      return 'ellipse-outline';
  }
}

function stageColor(status: ResearchStageStatus): string {
  switch (status) {
    case 'done':
      return theme.colors.primary;
    case 'failed':
      return theme.colors.error;
    case 'active':
      return theme.colors.secondary;
    default:
      return theme.colors.outline;
  }
}

function displayStatus(
  stage: ResearchStage,
  index: number,
  firstOpenIndex: number,
  generating: boolean
): ResearchStageStatus {
  if (
    generating &&
    index === firstOpenIndex &&
    (stage.status === 'pending' || stage.status === 'active')
  ) {
    return 'active';
  }
  // A stuck "active" stage after an aborted/error poll should not spin forever.
  if (!generating && stage.status === 'active') return 'pending';
  return stage.status;
}

export default function ResearchProgressCard({
  progress,
  generating,
}: {
  progress: ResearchProgress;
  generating: boolean;
}) {
  const stages = progress.stages;
  const firstOpenIndex = stages.findIndex(
    (stage) => stage.status === 'pending' || stage.status === 'active'
  );

  let completedWeight = 0;
  stages.forEach((stage, index) => {
    const status = displayStatus(stage, index, firstOpenIndex, generating);
    if (status === 'done' || status === 'skipped' || status === 'failed') {
      completedWeight += 1;
    } else if (status === 'active') {
      completedWeight += 0.45;
    }
  });
  const percent =
    stages.length > 0
      ? Math.min(100, Math.round((completedWeight / stages.length) * 100))
      : 0;

  const sourceEntries = Object.entries(progress.sourceCounts).filter(
    ([, count]) => count > 0
  );
  const criticalConflicts = progress.conflicts.filter(
    (conflict) => conflict.severity === 'critical'
  ).length;
  const warningConflicts = progress.conflicts.filter(
    (conflict) => conflict.severity !== 'info'
  ).length;

  return (
    <Surface style={styles.card}>
      <View style={styles.headerRow}>
        <View style={styles.headerIcon}>
          <Ionicons
            name="sparkles"
            size={18}
            color={theme.colors.primary}
            accessible={false}
          />
        </View>
        <View style={styles.headerText}>
          <Text style={styles.eyebrow}>RESEARCH PIPELINE</Text>
          <Text style={styles.title}>
            {generating ? 'Checking sources and building your report' : 'Research results'}
          </Text>
        </View>
        <View style={styles.percentPill}>
          <Text style={styles.percentText}>{percent}%</Text>
        </View>
      </View>

      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${percent}%` }]} />
      </View>

      <View style={styles.stageList}>
        {stages.map((stage, index) => {
          const status = displayStatus(
            stage,
            index,
            firstOpenIndex,
            generating
          );
          const color = stageColor(status);
          return (
            <View key={stage.key} style={styles.stageRow}>
              <View style={styles.stageIcon}>
                {status === 'active' ? (
                  <ActivityIndicator size="small" color={color} />
                ) : (
                  <Ionicons
                    name={stageIcon(status)}
                    size={18}
                    color={color}
                    accessible={false}
                  />
                )}
              </View>
              <View style={styles.stageCopy}>
                <Text
                  style={[
                    styles.stageLabel,
                    status === 'active' && styles.stageLabelActive,
                    status === 'failed' && styles.stageLabelFailed,
                  ]}
                >
                  {stage.label}
                </Text>
                {!!stage.detail && (
                  <Text style={styles.stageDetail} numberOfLines={2}>
                    {stage.detail}
                  </Text>
                )}
              </View>
              {status === 'skipped' && (
                <Text style={styles.stageTag}>skipped</Text>
              )}
              {status === 'failed' && (
                <Text style={[styles.stageTag, styles.stageTagFailed]}>
                  failed
                </Text>
              )}
            </View>
          );
        })}
      </View>

      {(sourceEntries.length > 0 || progress.matches.length > 0) && (
        <View style={styles.chipWrap}>
          {sourceEntries.map(([source, count]) => {
            const meta = SOURCE_META[source] || {
              label: source,
              icon: 'document-text-outline' as const,
            };
            return (
              <View key={source} style={styles.sourceChip}>
                <Ionicons
                  name={meta.icon}
                  size={12}
                  color={theme.colors.secondary}
                  accessible={false}
                />
                <Text style={styles.sourceChipText}>
                  {meta.label} · {count}
                </Text>
              </View>
            );
          })}
          {progress.matches.length > 0 && (
            <View style={[styles.sourceChip, styles.matchChip]}>
              <Ionicons
                name="warning"
                size={12}
                color={theme.colors.error}
                accessible={false}
              />
              <Text style={[styles.sourceChipText, styles.matchChipText]}>
                {progress.matches.join(', ')}
              </Text>
            </View>
          )}
        </View>
      )}

      {(criticalConflicts > 0 ||
        warningConflicts > 0 ||
        progress.uncertainties.length > 0) && (
        <View style={styles.flagsWrap}>
          {criticalConflicts > 0 && (
            <View style={[styles.flagRow, styles.flagCritical]}>
              <Ionicons
                name="git-compare-outline"
                size={14}
                color={theme.colors.error}
                accessible={false}
              />
              <Text style={[styles.flagText, styles.flagCriticalText]}>
                {criticalConflicts} conflicting source
                {criticalConflicts === 1 ? '' : 's'} - needs verification
              </Text>
            </View>
          )}
          {warningConflicts > 0 && criticalConflicts === 0 && (
            <View style={[styles.flagRow, styles.flagWarn]}>
              <Ionicons
                name="help-circle-outline"
                size={14}
                color={theme.colors.tertiary}
                accessible={false}
              />
              <Text style={[styles.flagText, styles.flagWarnText]}>
                {warningConflicts} open question
                {warningConflicts === 1 ? '' : 's'} in the evidence
              </Text>
            </View>
          )}
          {progress.uncertainties.length > 0 && (
            <View style={[styles.flagRow, styles.flagInfo]}>
              <Ionicons
                name="information-circle-outline"
                size={14}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
              <Text style={styles.flagText}>
                {progress.uncertainties.length} uncertainty indicator
                {progress.uncertainties.length === 1 ? '' : 's'} will be shown
                in the report
              </Text>
            </View>
          )}
        </View>
      )}

      <Text style={styles.footer}>
        Evidence is cached per product - retrying resumes where it stopped
        instead of repeating research requests.
      </Text>
    </Surface>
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
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  headerText: { flex: 1, minWidth: 0 },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.colors.onSurfaceVariant,
  },
  title: {
    fontSize: 14.5,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  percentPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryContainer,
  },
  percentText: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  track: {
    height: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
    overflow: 'hidden',
    marginTop: 14,
  },
  trackFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: theme.colors.primary,
  },
  stageList: { marginTop: 14, gap: 11 },
  stageRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stageIcon: { width: 20, alignItems: 'center' },
  stageCopy: { flex: 1, minWidth: 0 },
  stageLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  stageLabelActive: { color: theme.colors.onSurface },
  stageLabelFailed: { color: theme.colors.error },
  stageDetail: {
    fontSize: 11.5,
    lineHeight: 15,
    color: theme.colors.onSurfaceVariant,
    marginTop: 1,
  },
  stageTag: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: theme.colors.onSurfaceVariant,
  },
  stageTagFailed: { color: theme.colors.error },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 14,
  },
  sourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.secondaryContainer,
  },
  sourceChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  matchChip: { backgroundColor: theme.colors.errorContainer },
  matchChipText: { color: theme.colors.error },
  flagsWrap: { marginTop: 12, gap: 7 },
  flagRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 7,
    padding: 9,
    borderRadius: 11,
  },
  flagCritical: { backgroundColor: theme.colors.errorContainer },
  flagWarn: { backgroundColor: theme.colors.tertiaryContainer },
  flagInfo: { backgroundColor: theme.colors.surfaceVariant },
  flagText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.onSurfaceVariant,
    fontWeight: '600',
  },
  flagCriticalText: { color: theme.colors.error },
  flagWarnText: { color: theme.colors.tertiary },
  footer: {
    fontSize: 11,
    lineHeight: 15,
    color: theme.colors.onSurfaceVariant,
    marginTop: 13,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outlineVariant,
  },
});
