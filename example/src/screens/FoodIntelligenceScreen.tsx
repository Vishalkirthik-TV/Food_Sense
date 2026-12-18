import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ContributionModal, {
  type ContributionModalMode,
} from '../components/ContributionModal';
import FoodGraph from '../components/FoodGraph';
import { useAppData } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  buildGraph,
  corroborateContribution,
  createContribution,
  deleteContribution,
  fetchContributions,
  SAMPLE_CONTRIBUTIONS,
  updateContribution,
  type ContributionInput,
  type FoodIntelContribution,
  type GraphNode,
} from '../services/foodIntelService';
import { theme } from '../theme/theme';

const SEVERITY_STYLE: Record<
  FoodIntelContribution['severity'],
  { background: string; color: string }
> = {
  mild: {
    background: theme.colors.primaryContainer,
    color: theme.colors.primary,
  },
  moderate: {
    background: theme.colors.tertiaryContainer,
    color: theme.colors.tertiary,
  },
  severe: {
    background: theme.colors.errorContainer,
    color: theme.colors.error,
  },
};

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '';
  const minutes = Math.max(0, Math.round((Date.now() - then) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return `${days}d ago`;
}

function matchesNode(
  contribution: FoodIntelContribution,
  node: GraphNode
): boolean {
  const label = node.label.toLowerCase();
  switch (node.type) {
    case 'product':
      return contribution.product.toLowerCase() === label;
    case 'ingredient':
      return contribution.ingredient.toLowerCase() === label;
    case 'allergen':
      return contribution.allergen.toLowerCase() === label;
    case 'reaction':
      return contribution.reaction.toLowerCase() === label;
    default:
      return false;
  }
}

export default function FoodIntelligenceScreen() {
  const { callApiBaseUrl } = useAppData();
  const { token } = useAuth();
  const insets = useSafeAreaInsets();

  const [liveContributions, setLiveContributions] = useState<
    FoodIntelContribution[]
  >([]);
  const [liveStatus, setLiveStatus] = useState<
    'loading' | 'ready' | 'offline'
  >('loading');
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [modalMode, setModalMode] = useState<ContributionModalMode | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadContributions = useCallback(async () => {
    if (!token) return;
    setLiveStatus('loading');
    try {
      const list = await fetchContributions({
        apiBaseUrl: callApiBaseUrl,
        token,
      });
      setLiveContributions(list);
      setLiveStatus('ready');
    } catch {
      setLiveStatus('offline');
    }
  }, [callApiBaseUrl, token]);

  useEffect(() => {
    void loadContributions();
  }, [loadContributions]);

  const contributions = useMemo(
    () =>
      [...liveContributions, ...SAMPLE_CONTRIBUTIONS].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      ),
    [liveContributions]
  );

  const graph = useMemo(() => buildGraph(contributions), [contributions]);

  const visibleUpdates = useMemo(
    () =>
      selectedNode
        ? contributions.filter((item) => matchesNode(item, selectedNode))
        : contributions,
    [contributions, selectedNode]
  );

  const findByContributionId = useCallback(
    (id: string | null) =>
      id ? contributions.find((item) => item.id === id) ?? null : null,
    [contributions]
  );

  const replaceLiveContribution = (
    updated: FoodIntelContribution | null
  ) => {
    if (!updated) return;
    setLiveContributions((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
  };

  const handleCorroborate = async (contribution: FoodIntelContribution) => {
    if (contribution.isSample || !token || busyId) return;
    setBusyId(contribution.id);
    try {
      const updated = await corroborateContribution({
        apiBaseUrl: callApiBaseUrl,
        token,
        id: contribution.id,
      });
      replaceLiveContribution(updated);
    } catch (error) {
      Alert.alert(
        'Could not update',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = (contribution: FoodIntelContribution) => {
    if (!token) return;
    Alert.alert(
      'Delete contribution?',
      'This removes your report from the graph for everyone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setBusyId(contribution.id);
            try {
              await deleteContribution({
                apiBaseUrl: callApiBaseUrl,
                token,
                id: contribution.id,
              });
              setLiveContributions((prev) =>
                prev.filter((item) => item.id !== contribution.id)
              );
            } catch (error) {
              Alert.alert(
                'Could not delete',
                error instanceof Error ? error.message : 'Please try again.'
              );
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const handleSubmit = async (input: ContributionInput) => {
    if (!token || !modalMode || submitting) return;
    setSubmitting(true);
    setFormError(null);
    try {
      if (modalMode.kind === 'edit') {
        const updated = await updateContribution({
          apiBaseUrl: callApiBaseUrl,
          token,
          id: modalMode.contribution.id,
          contribution: input,
        });
        replaceLiveContribution(updated);
      } else {
        const created = await createContribution({
          apiBaseUrl: callApiBaseUrl,
          token,
          contribution: input,
        });
        setLiveContributions((prev) => [created, ...prev]);
      }
      setModalMode(null);
    } catch (error) {
      setFormError(
        error instanceof Error ? error.message : 'Could not save. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        { paddingTop: Math.max(insets.top, 10) + 10 },
      ]}
      showsVerticalScrollIndicator={false}
    >
      {/* Intro */}
      <View style={styles.intro}>
        <View style={styles.introTopRow}>
          <View style={styles.introIcon}>
            <Ionicons
              name="git-network-outline"
              size={20}
              color={theme.colors.primary}
              accessible={false}
            />
          </View>
          <Text style={styles.introEyebrow}>COMMUNITY FOOD INTELLIGENCE</Text>
        </View>
        <Text style={styles.introTitle}>Food Intelligence{'\n'}Graph.</Text>
        <Text style={styles.introSubtitle}>
          Every report connects a product, an ingredient, an allergen and a
          reaction. Together they make FoodSense smarter for everyone.
        </Text>
        <View style={styles.introStats}>
          <View style={styles.introStat}>
            <Text style={styles.introStatValue}>{graph.nodes.length}</Text>
            <Text style={styles.introStatLabel}>Nodes</Text>
          </View>
          <View style={styles.introStatDivider} />
          <View style={styles.introStat}>
            <Text style={styles.introStatValue}>{graph.edges.length}</Text>
            <Text style={styles.introStatLabel}>Links</Text>
          </View>
          <View style={styles.introStatDivider} />
          <View style={styles.introStat}>
            <Text style={styles.introStatValue}>
              {contributions.filter((item) => item.type === 'reaction').length}
            </Text>
            <Text style={styles.introStatLabel}>Reports</Text>
          </View>
        </View>
      </View>

      {/* Graph */}
      <Surface style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderText}>
            <Text style={styles.sectionLabel}>LIVE NETWORK</Text>
            <Text style={styles.cardTitle}>Explore the connections</Text>
          </View>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>
              {liveStatus === 'ready' ? 'COMMUNITY' : 'SAMPLE'}
            </Text>
          </View>
        </View>
        <FoodGraph
          nodes={graph.nodes}
          edges={graph.edges}
          selectedNodeId={selectedNode?.id ?? null}
          onSelectNode={setSelectedNode}
        />
      </Surface>

      {/* Recent allergy updates */}
      <View style={styles.sectionHeadingRow}>
        <Text style={styles.sectionEyebrow}>RECENT ALLERGY UPDATES</Text>
        <TouchableOpacity
          onPress={() => {
            setFormError(null);
            setModalMode({ kind: 'create' });
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Add a contribution"
        >
          <View style={styles.addChip}>
            <Ionicons
              name="add"
              size={14}
              color={theme.colors.onPrimary}
            />
            <Text style={styles.addChipText}>Contribute</Text>
          </View>
        </TouchableOpacity>
      </View>

      {liveStatus === 'offline' && (
        <View style={styles.offlineBanner}>
          <Ionicons
            name="cloud-offline-outline"
            size={15}
            color={theme.colors.tertiary}
          />
          <Text style={styles.offlineText}>
            Community service is unreachable right now - showing clearly
            labelled sample data.
          </Text>
          <TouchableOpacity onPress={() => void loadContributions()} hitSlop={8}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      )}

      {selectedNode && (
        <View style={styles.filterBanner}>
          <Text style={styles.filterText} numberOfLines={1}>
            Showing updates linked to “{selectedNode.label}”
          </Text>
          <TouchableOpacity
            onPress={() => setSelectedNode(null)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear filter"
          >
            <Ionicons
              name="close-circle"
              size={17}
              color={theme.colors.onSurfaceVariant}
            />
          </TouchableOpacity>
        </View>
      )}

      {visibleUpdates.length === 0 ? (
        <Surface style={styles.emptyCard}>
          <Ionicons
            name="sparkles-outline"
            size={26}
            color={theme.colors.outline}
          />
          <Text style={styles.emptyTitle}>No updates yet</Text>
          <Text style={styles.emptyText}>
            Be the first to report a reaction for this part of the graph.
          </Text>
        </Surface>
      ) : (
        visibleUpdates.map((contribution) => {
          const target = findByContributionId(contribution.targetId);
          const severity = SEVERITY_STYLE[contribution.severity];
          const isCorrection = contribution.type === 'correction';
          return (
            <Surface key={contribution.id} style={styles.card}>
              <View style={styles.updateHeader}>
                <View style={styles.updateBadges}>
                  <View
                    style={[
                      styles.typeBadge,
                      isCorrection && styles.typeBadgeCorrection,
                    ]}
                  >
                    <Ionicons
                      name={isCorrection ? 'create-outline' : 'alert-circle'}
                      size={11}
                      color={
                        isCorrection ? theme.colors.tertiary : theme.colors.error
                      }
                    />
                    <Text
                      style={[
                        styles.typeBadgeText,
                        isCorrection && styles.typeBadgeTextCorrection,
                      ]}
                    >
                      {isCorrection ? 'CORRECTION' : 'REACTION'}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.severityBadge,
                      { backgroundColor: severity.background },
                    ]}
                  >
                    <Text
                      style={[styles.severityBadgeText, { color: severity.color }]}
                    >
                      {contribution.severity.toUpperCase()}
                    </Text>
                  </View>
                  {contribution.isSample && (
                    <View style={styles.sampleBadge}>
                      <Text style={styles.sampleBadgeText}>SAMPLE</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.timeText}>
                  {relativeTime(contribution.createdAt)}
                </Text>
              </View>

              <Text style={styles.updateProduct}>{contribution.product}</Text>

              {isCorrection ? (
                <Text style={styles.updateNotes}>
                  Correction for {target ? `“${target.product}”` : 'a report'}:{' '}
                  {contribution.notes}
                </Text>
              ) : (
                <>
                  {!!contribution.reaction && (
                    <View style={styles.metaLine}>
                      <Ionicons
                        name="pulse-outline"
                        size={14}
                        color={theme.colors.error}
                      />
                      <Text style={styles.metaText}>
                        Reaction: {contribution.reaction}
                      </Text>
                    </View>
                  )}
                  <View style={styles.metaLine}>
                    <Ionicons
                      name="warning-outline"
                      size={14}
                      color={theme.colors.tertiary}
                    />
                    <Text style={styles.metaText}>
                      Suspected cause: {contribution.allergen}
                      {contribution.ingredient
                        ? ` · ${contribution.ingredient}`
                        : ''}
                    </Text>
                  </View>
                  {!!contribution.notes && (
                    <Text style={styles.updateNotes}>{contribution.notes}</Text>
                  )}
                </>
              )}

              <View style={styles.sourceRow}>
                <Ionicons
                  name="person-circle-outline"
                  size={14}
                  color={theme.colors.onSurfaceVariant}
                />
                <Text style={styles.sourceText} numberOfLines={1}>
                  {contribution.authorName}
                  {contribution.source ? ` · ${contribution.source}` : ''}
                </Text>
              </View>

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[
                    styles.corroborateButton,
                    contribution.corroboratedByMe &&
                      styles.corroborateButtonActive,
                    contribution.isSample && styles.actionDisabled,
                  ]}
                  onPress={() => void handleCorroborate(contribution)}
                  disabled={
                    contribution.isSample || busyId === contribution.id
                  }
                  activeOpacity={0.8}
                  accessibilityRole="button"
                  accessibilityLabel="Corroborate this report"
                >
                  <Ionicons
                    name={
                      contribution.corroboratedByMe
                        ? 'thumbs-up'
                        : 'thumbs-up-outline'
                    }
                    size={13}
                    color={
                      contribution.corroboratedByMe
                        ? theme.colors.onPrimary
                        : theme.colors.primary
                    }
                  />
                  <Text
                    style={[
                      styles.corroborateText,
                      contribution.corroboratedByMe &&
                        styles.corroborateTextActive,
                    ]}
                  >
                    {contribution.corroborations > 0
                      ? `${contribution.corroborations} confirmed`
                      : 'Confirm'}
                  </Text>
                </TouchableOpacity>

                {!contribution.isSample && (
                  <TouchableOpacity
                    style={styles.smallAction}
                    onPress={() => {
                      setFormError(null);
                      setModalMode({ kind: 'correction', target: contribution });
                    }}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Suggest a correction"
                  >
                    <Ionicons
                      name="create-outline"
                      size={13}
                      color={theme.colors.tertiary}
                    />
                    <Text style={styles.smallActionText}>Correct</Text>
                  </TouchableOpacity>
                )}

                {contribution.isOwner && (
                  <>
                    <TouchableOpacity
                      style={styles.smallAction}
                      onPress={() => {
                        setFormError(null);
                        setModalMode({ kind: 'edit', contribution });
                      }}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Edit contribution"
                    >
                      <Ionicons
                        name="pencil-outline"
                        size={13}
                        color={theme.colors.primary}
                      />
                      <Text style={styles.smallActionText}>Edit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smallAction}
                      onPress={() => handleDelete(contribution)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Delete contribution"
                    >
                      <Ionicons
                        name="trash-outline"
                        size={13}
                        color={theme.colors.error}
                      />
                      <Text
                        style={[
                          styles.smallActionText,
                          { color: theme.colors.error },
                        ]}
                      >
                        Delete
                      </Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </Surface>
          );
        })
      )}

      <Text style={styles.footerNote}>
        Community reports help identify patterns but are not verified medical
        information. Always check the product label and consult a professional.
      </Text>

      {modalMode && (
        <ContributionModal
          visible
          mode={modalMode}
          submitting={submitting}
          error={formError}
          onClose={() => setModalMode(null)}
          onSubmit={(input) => void handleSubmit(input)}
        />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 44 },
  intro: {
    padding: 16,
    marginBottom: 14,
    borderRadius: 22,
    backgroundColor: theme.colors.primaryContainer,
  },
  introTopRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  introIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  introEyebrow: {
    color: theme.colors.primary,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.1,
  },
  introTitle: {
    color: theme.colors.onSurface,
    fontSize: 23,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginTop: 10,
  },
  introSubtitle: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
  },
  introStats: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: theme.colors.surface,
    borderRadius: 14,
    paddingVertical: 8,
  },
  introStat: { flex: 1, alignItems: 'center' },
  introStatValue: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  introStatLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: theme.colors.onSurfaceVariant,
    marginTop: 1,
  },
  introStatDivider: {
    width: 1,
    height: 22,
    backgroundColor: theme.colors.outline,
  },
  card: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginBottom: 12,
    ...theme.shadows.sm,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardHeaderText: { flex: 1 },
  sectionLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: theme.colors.onSurfaceVariant,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.colors.brandEmerald,
  },
  liveBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: theme.colors.onSurfaceVariant,
  },
  sectionHeadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    marginBottom: 10,
  },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: theme.colors.onSurfaceVariant,
  },
  addChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.primary,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  addChipText: {
    color: theme.colors.onPrimary,
    fontSize: 11.5,
    fontWeight: '800',
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.tertiaryContainer,
    marginBottom: 10,
  },
  offlineText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    color: theme.colors.onSurface,
  },
  retryText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.tertiary,
  },
  filterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
    marginBottom: 10,
  },
  filterText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  emptyCard: {
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.surface,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  emptyText: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
  },
  updateHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  updateBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  typeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.errorContainer,
  },
  typeBadgeCorrection: { backgroundColor: theme.colors.tertiaryContainer },
  typeBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.error,
  },
  typeBadgeTextCorrection: { color: theme.colors.tertiary },
  severityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  severityBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  sampleBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  sampleBadgeText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onSurfaceVariant,
  },
  timeText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: theme.colors.onSurfaceVariant,
  },
  updateProduct: {
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 10,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
  },
  metaText: {
    flex: 1,
    fontSize: 12.5,
    color: theme.colors.onSurface,
  },
  updateNotes: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurfaceVariant,
    marginTop: 8,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 10,
  },
  sourceText: {
    flex: 1,
    fontSize: 11,
    color: theme.colors.onSurfaceVariant,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outlineVariant,
  },
  corroborateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primaryContainer,
  },
  corroborateButtonActive: {
    backgroundColor: theme.colors.primary,
  },
  corroborateText: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  corroborateTextActive: { color: theme.colors.onPrimary },
  smallAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
  },
  smallActionText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  actionDisabled: { opacity: 0.55 },
  footerNote: {
    fontSize: 11,
    lineHeight: 15.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 8,
  },
});
