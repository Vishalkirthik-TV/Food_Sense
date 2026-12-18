import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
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
import CommunityPeopleGraph from '../components/CommunityPeopleGraph';
import FoodGraph from '../components/FoodGraph';
import ProfileAllergenModal, {
  type CommunityProfileInput,
} from '../components/ProfileAllergenModal';
import SafePlaceModal from '../components/SafePlaceModal';
import { useAppData } from '../context/AppContext';
import { useAuth } from '../context/AuthContext';
import {
  buildGraph,
  corroborateContribution,
  corroborateSafePlace,
  createContribution,
  createSafePlace,
  deleteContribution,
  fetchContributions,
  fetchCommunityProfiles,
  fetchProductLeaderboard,
  fetchSafePlaces,
  SAMPLE_COMMUNITY_PROFILES,
  SAMPLE_CONTRIBUTIONS,
  SAMPLE_SAFE_PLACES,
  updateCommunityProfile,
  updateContribution,
  type CommunityProfileData,
  type ContributionInput,
  type FoodIntelContribution,
  type GraphNode,
  type LeaderboardItem,
  type ScanAllergenCount,
  type SafePlace,
  type SafePlaceInput,
} from '../services/foodIntelService';
import { theme } from '../theme/theme';
import { syncScansToCloud } from '../services/detailedReportService';
import { isAllergenic } from '../services/allergenDatabase';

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

function sortSafePlaces(list: SafePlace[]): SafePlace[] {
  return [...list].sort(
    (a, b) =>
      Number(b.suitableForYou) - Number(a.suitableForYou) ||
      b.score - a.score ||
      b.corroborations - a.corroborations
  );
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
  const { callApiBaseUrl, allergies, history } = useAppData();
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
  const [communityTab, setCommunityTab] = useState<
    'network' | 'places' | 'leaderboard'
  >('network');
  const [safePlaces, setSafePlaces] = useState<SafePlace[]>([]);
  const [placesStatus, setPlacesStatus] = useState<
    'idle' | 'loading' | 'ready' | 'offline'
  >('idle');
  const [placesError, setPlacesError] = useState<string | null>(null);
  const [placeModalVisible, setPlaceModalVisible] = useState(false);
  const [placeSubmitting, setPlaceSubmitting] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [placeBusyId, setPlaceBusyId] = useState<string | null>(null);
  const [graphView, setGraphView] = useState<'reports' | 'people'>('people');
  const [communityProfiles, setCommunityProfiles] =
    useState<CommunityProfileData | null>(null);
  const [profilesStatus, setProfilesStatus] = useState<
    'idle' | 'loading' | 'ready' | 'offline'
  >('idle');
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [leaderboard, setLeaderboard] = useState<LeaderboardItem[]>([]);
  const [scanAllergens, setScanAllergens] = useState<ScanAllergenCount[]>([]);
  const [scanCount, setScanCount] = useState(0);
  const [leaderboardStatus, setLeaderboardStatus] = useState<
    'idle' | 'loading' | 'ready' | 'offline'
  >('idle');
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const historySyncedRef = useRef(false);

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

  const loadSafePlaces = useCallback(async () => {
    if (!token) {
      setPlacesError('You are not signed in.');
      setPlacesStatus('offline');
      return;
    }
    setPlacesStatus('loading');
    setPlacesError(null);
    try {
      const list = await fetchSafePlaces({
        apiBaseUrl: callApiBaseUrl,
        token,
        allergies,
      });
      setSafePlaces(sortSafePlaces(list));
      setPlacesStatus('ready');
    } catch (error) {
      setPlacesError(
        error instanceof Error
          ? error.message
          : 'Could not load Safe Places.'
      );
      setPlacesStatus('offline');
    }
  }, [callApiBaseUrl, token, allergies]);

  useEffect(() => {
    if (communityTab === 'places') void loadSafePlaces();
  }, [communityTab, loadSafePlaces]);

  const loadCommunityProfiles = useCallback(async () => {
    if (!token) return;
    setProfilesStatus('loading');
    try {
      const data = await fetchCommunityProfiles({
        apiBaseUrl: callApiBaseUrl,
        token,
      });
      setCommunityProfiles(data);
      setProfilesStatus('ready');
    } catch {
      setProfilesStatus('offline');
    }
  }, [callApiBaseUrl, token]);

  useEffect(() => {
    if (communityTab === 'network') void loadCommunityProfiles();
  }, [communityTab, loadCommunityProfiles]);

  const loadLeaderboard = useCallback(async () => {
    if (!token) return;
    setLeaderboardStatus('loading');
    setLeaderboardError(null);

    // One-time backfill so scans that only exist in local history show up.
    if (history.length > 0 && !historySyncedRef.current) {
      try {
        await syncScansToCloud({
          apiBaseUrl: callApiBaseUrl,
          token,
          scans: history.slice(0, 200).map((record) => ({
            scanId: record.id,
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
              timestamp: record.timestamp,
            },
          })),
        });
        historySyncedRef.current = true;
      } catch (error) {
        console.warn('Could not backfill scan history:', error);
      }
    }

    try {
      const data = await fetchProductLeaderboard({
        apiBaseUrl: callApiBaseUrl,
        token,
      });
      setLeaderboard(data.items);
      setScanAllergens(data.scanAllergens);
      setScanCount(data.scanCount);
      setLeaderboardStatus('ready');
    } catch (error) {
      setLeaderboardError(
        error instanceof Error ? error.message : 'Could not load the leaderboard.'
      );
      setLeaderboardStatus('offline');
    }
  }, [callApiBaseUrl, token, history]);

  useEffect(() => {
    if (communityTab === 'leaderboard') void loadLeaderboard();
  }, [communityTab, loadLeaderboard]);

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

  const handleCreatePlace = async (input: SafePlaceInput) => {
    if (!token || placeSubmitting) return;
    setPlaceSubmitting(true);
    setPlaceError(null);
    try {
      const created = await createSafePlace({
        apiBaseUrl: callApiBaseUrl,
        token,
        place: input,
      });
      setSafePlaces((prev) => sortSafePlaces([created, ...prev]));
      setPlaceModalVisible(false);
    } catch (error) {
      setPlaceError(
        error instanceof Error ? error.message : 'Could not save this place.'
      );
    } finally {
      setPlaceSubmitting(false);
    }
  };

  const handleCorroboratePlace = async (place: SafePlace) => {
    if (!token || placeBusyId) return;
    setPlaceBusyId(place.id);
    try {
      const updated = await corroborateSafePlace({
        apiBaseUrl: callApiBaseUrl,
        token,
        id: place.id,
      });
      if (updated) {
        setSafePlaces((prev) =>
          sortSafePlaces(
            prev.map((item) => (item.id === updated.id ? updated : item))
          )
        );
      }
    } catch (error) {
      Alert.alert(
        'Could not update',
        error instanceof Error ? error.message : 'Please try again.'
      );
    } finally {
      setPlaceBusyId(null);
    }
  };

  const handleSaveProfile = async (input: CommunityProfileInput) => {
    if (!token || profileSaving) return;
    setProfileSaving(true);
    setProfileError(null);
    try {
      await updateCommunityProfile({
        apiBaseUrl: callApiBaseUrl,
        token,
        displayName: input.displayName,
        allergens: input.allergens,
        avatarDataUrl: input.avatarDataUrl,
      });
      const data = await fetchCommunityProfiles({
        apiBaseUrl: callApiBaseUrl,
        token,
      });
      setCommunityProfiles(data);
      setProfileModalVisible(false);
    } catch (error) {
      setProfileError(
        error instanceof Error ? error.message : 'Could not save your profile.'
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const allPlaces = useMemo(() => {
    const liveNames = new Set(
      safePlaces.map((place) => place.name.toLowerCase())
    );
    const samples = SAMPLE_SAFE_PLACES.filter(
      (place) => !liveNames.has(place.name.toLowerCase())
    ).map((place) => {
      const covered = allergies.filter((allergy) =>
        place.allergenFreeOptions.some((option) =>
          isAllergenic(option, [allergy])
        )
      );
      const missing = allergies.filter(
        (allergy) => !covered.includes(allergy)
      );
      return {
        ...place,
        coverageCount: covered.length,
        coverageTotal: allergies.length,
        missingAllergenCoverage: missing,
        suitableForYou: allergies.length > 0 && missing.length === 0,
      };
    });
    return sortSafePlaces([...safePlaces, ...samples]);
  }, [safePlaces, allergies]);

  const recommendedPlaces = useMemo(() => {
    const verified = allPlaces.filter(
      (place) => place.communityVerified || place.dataVerified
    );
    const pool = verified.length > 0 ? verified : allPlaces;
    const ratio = (place: SafePlace) =>
      place.coverageTotal > 0
        ? place.coverageCount / place.coverageTotal
        : 0;
    return pool
      .filter(
        (place) => place.coverageTotal === 0 || place.coverageCount > 0
      )
      .sort((a, b) => ratio(b) - ratio(a) || b.score - a.score)
      .slice(0, 3);
  }, [allPlaces]);

  const fullyCoveredRecommendations = recommendedPlaces.filter(
    (place) => place.suitableForYou
  ).length;

  const peopleProfiles = useMemo(() => {    const live = communityProfiles?.profiles ?? [];
    const myAllergens = (communityProfiles?.me?.allergens ?? []).map(
      (allergen) => allergen.toLowerCase()
    );
    const liveNames = new Set(
      live.map((profile) => profile.displayName.toLowerCase())
    );
    const samples = SAMPLE_COMMUNITY_PROFILES.filter(
      (sample) => !liveNames.has(sample.displayName.toLowerCase())
    ).map((sample) => ({
      ...sample,
      sharedAllergens: sample.allergens.filter((allergen) =>
        myAllergens.includes(allergen.toLowerCase())
      ),
    }));
    return [...live, ...samples];
  }, [communityProfiles]);

  const openMaps = (place: SafePlace) => {
    const query = [place.name, place.address || place.area]
      .filter(Boolean)
      .join(' ');
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
    ).catch(() =>
      Alert.alert('Could not open Maps', 'Try searching for the place manually.')
    );
  };

  const maxScanAllergenCount = Math.max(
    1,
    ...scanAllergens.map((allergen) => allergen.count)
  );
  const maxRiskScore = Math.max(1, ...leaderboard.map((i) => i.riskScore));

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

      {/* Network / Safe Places switch */}
      <View style={styles.tabSwitch}>
        {(['network', 'places', 'leaderboard'] as const).map((tab) => {
          const active = communityTab === tab;
          const count =
            tab === 'places'
              ? allPlaces.length
              : tab === 'leaderboard'
                ? leaderboard.length
                : 0;
          const label =
            tab === 'network'
              ? 'Network'
              : tab === 'places'
                ? 'Safe Places'
                : 'Leaderboard';
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.tabButton, active && styles.tabButtonActive]}
              onPress={() => setCommunityTab(tab)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${label}${count > 0 ? `, ${count} items` : ''}`}
            >
              <View style={styles.tabIconWrap}>
                <Ionicons
                  name={
                    tab === 'network'
                      ? 'git-network-outline'
                      : tab === 'places'
                        ? 'storefront-outline'
                        : 'podium-outline'
                  }
                  size={16}
                  color={active ? theme.colors.onPrimary : theme.colors.onSurfaceVariant}
                  accessible={false}
                />
                {count > 0 && (
                  <View
                    style={[styles.tabCount, active && styles.tabCountActive]}
                  >
                    <Text
                      style={[
                        styles.tabCountText,
                        active && styles.tabCountTextActive,
                      ]}
                    >
                      {count > 99 ? '99+' : count}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={[styles.tabButtonText, active && styles.tabButtonTextActive]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {communityTab === 'network' ? (
        <>
      {/* Graph */}
      <Surface style={styles.card}>
        <View style={styles.cardHeaderRow}>
          <View style={styles.cardHeaderText}>
            <Text style={styles.sectionLabel}>LIVE NETWORK</Text>
            <Text style={styles.cardTitle}>
              {graphView === 'people'
                ? 'People connected by allergens'
                : 'Explore the connections'}
            </Text>
          </View>
          <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveBadgeText}>
              {liveStatus === 'ready' ? 'COMMUNITY' : 'SAMPLE'}
            </Text>
          </View>
        </View>

        <View style={styles.graphSwitch}>
          {(['people', 'reports'] as const).map((view) => {
            const active = graphView === view;
            return (
              <TouchableOpacity
                key={view}
                style={[
                  styles.graphSwitchButton,
                  active && styles.graphSwitchButtonActive,
                ]}
                onPress={() => setGraphView(view)}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Ionicons
                  name={view === 'people' ? 'people-outline' : 'analytics-outline'}
                  size={13}
                  color={
                    active
                      ? theme.colors.primary
                      : theme.colors.onSurfaceVariant
                  }
                  accessible={false}
                />
                <Text
                  style={[
                    styles.graphSwitchText,
                    active && styles.graphSwitchTextActive,
                  ]}
                >
                  {view === 'people' ? 'People' : 'Reports'}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {graphView === 'people' ? (
          (profilesStatus === 'loading' || profilesStatus === 'idle') &&
          !communityProfiles ? (
            <View style={styles.peopleLoading}>
              <ActivityIndicator color={theme.colors.primary} />
              <Text style={styles.emptyText}>Loading community profiles...</Text>
            </View>
          ) : profilesStatus === 'offline' && !communityProfiles ? (
            <View style={styles.peopleLoading}>
              <Ionicons
                name="cloud-offline-outline"
                size={20}
                color={theme.colors.tertiary}
              />
              <Text style={styles.emptyText}>
                Could not load people right now.
              </Text>
              <TouchableOpacity onPress={() => void loadCommunityProfiles()}>
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <CommunityPeopleGraph
              me={communityProfiles?.me ?? null}
              profiles={peopleProfiles}
              onOpenMe={() => {
                setProfileError(null);
                setProfileModalVisible(true);
              }}
            />
          )
        ) : (
          <FoodGraph
            nodes={graph.nodes}
            edges={graph.edges}
            selectedNodeId={selectedNode?.id ?? null}
            onSelectNode={setSelectedNode}
          />
        )}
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
        </>
      ) : communityTab === 'places' ? (
        <>
          <Surface style={styles.placeHero}>
            <View style={styles.placeHeroTop}>
              <View style={styles.placeHeroIcon}>
                <Ionicons
                  name="storefront"
                  size={19}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </View>
              <View style={styles.placeHeroText}>
                <Text style={styles.sectionLabel}>SAFE PLACES</Text>
                <Text style={styles.placeHeroTitle}>
                  Where people like you ate well.
                </Text>
              </View>
            </View>
            <Text style={styles.placeHeroCopy}>
              Ranked by community confirmations and attached data sources.
              Being listed is not a guarantee - always tell the restaurant
              about your allergies.
            </Text>
            <TouchableOpacity
              style={styles.placeAddButton}
              onPress={() => {
                setPlaceError(null);
                setPlaceModalVisible(true);
              }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Add a safe place"
            >
              <Ionicons name="add" size={16} color={theme.colors.onPrimary} />
              <Text style={styles.placeAddButtonText}>Add a place</Text>
            </TouchableOpacity>
          </Surface>

          {placesStatus === 'offline' && (
            <View style={styles.offlineBanner}>
              <Ionicons
                name="cloud-offline-outline"
                size={15}
                color={theme.colors.tertiary}
              />
              <Text style={styles.offlineText}>
                Safe Places is unreachable right now
                {placesError ? `: ${placesError}` : '.'}
              </Text>
              <TouchableOpacity
                onPress={() => void loadSafePlaces()}
                hitSlop={8}
              >
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {allergies.length === 0 && (
            <View style={styles.offlineBanner}>
              <Ionicons
                name="person-circle-outline"
                size={15}
                color={theme.colors.tertiary}
              />
              <Text style={styles.offlineText}>
                Add your allergies in Profile to personalize this leaderboard.
              </Text>
            </View>
          )}

          {placesStatus === 'loading' && allPlaces.length === 0 ? (
            <View style={styles.placesLoading}>
              <ActivityIndicator color={theme.colors.primary} />
              <Text style={styles.emptyText}>Loading safe places...</Text>
            </View>
          ) : allPlaces.length === 0 ? (
            <Surface style={styles.emptyCard}>
              <Ionicons
                name="storefront-outline"
                size={26}
                color={theme.colors.outline}
              />
              <Text style={styles.emptyTitle}>No safe places yet</Text>
              <Text style={styles.emptyText}>
                Add the first restaurant that handled your allergies well.
              </Text>
            </Surface>
          ) : (
            <>
              {recommendedPlaces.length > 0 && (
                <View style={styles.recommendBand}>
                  <Ionicons
                    name={
                      fullyCoveredRecommendations > 0
                        ? 'shield-checkmark'
                        : 'shield-half'
                    }
                    size={14}
                    color={theme.colors.primary}
                    accessible={false}
                  />
                  <Text style={styles.recommendBandText}>
                    {fullyCoveredRecommendations > 0
                      ? `${fullyCoveredRecommendations} verified place${
                          fullyCoveredRecommendations === 1 ? '' : 's'
                        } cover all your allergens${
                          recommendedPlaces.length >
                          fullyCoveredRecommendations
                            ? ' · more close matches below'
                            : ''
                        }`
                      : `Closest verified matches for you · best covers ${
                          recommendedPlaces[0]?.coverageCount ?? 0
                        }/${recommendedPlaces[0]?.coverageTotal ?? 0} of your allergens`}
                  </Text>
                </View>
              )}
              {allPlaces.map((place, index) => {
              const rank = index + 1;
              const isTopPick = recommendedPlaces.some(
                (item) => item.id === place.id
              );
              const medal =
                rank === 1
                  ? '#D4A017'
                  : rank === 2
                    ? '#8A8F98'
                    : rank === 3
                      ? '#B06A3B'
                      : theme.colors.onSurfaceVariant;
              return (
                <Surface key={place.id} style={styles.placeCard}>
                  <View style={styles.placeHeader}>
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor:
                            rank <= 3
                              ? `${medal}22`
                              : theme.colors.surfaceVariant,
                        },
                      ]}
                    >
                      <Text style={[styles.rankText, { color: medal }]}>
                        #{rank}
                      </Text>
                    </View>
                    <View style={styles.placeHeaderText}>
                      <View style={styles.placeNameRow}>
                        <Text style={styles.placeName} numberOfLines={1}>
                          {place.name}
                        </Text>
                        {place.suitableForYou && (
                          <View style={styles.forYouBadge}>
                            <Text style={styles.forYouText}>FOR YOU</Text>
                          </View>
                        )}
                        {isTopPick && (
                          <View style={styles.topPickBadge}>
                            <Ionicons
                              name="star"
                              size={8}
                              color={theme.colors.tertiary}
                              accessible={false}
                            />
                            <Text style={styles.topPickText}>TOP PICK</Text>
                          </View>
                        )}
                        {place.isSample && (
                          <View style={styles.samplePill}>
                            <Text style={styles.samplePillText}>SAMPLE</Text>
                          </View>
                        )}
                      </View>
                      <Text style={styles.placeMeta} numberOfLines={1}>
                        {place.area}
                        {place.cuisine ? ` · ${place.cuisine}` : ''}
                      </Text>
                      {!!place.address && (
                        <Text style={styles.placeAddress} numberOfLines={2}>
                          {place.address}
                        </Text>
                      )}
                    </View>
                    <TouchableOpacity
                      style={styles.mapButton}
                      onPress={() => openMaps(place)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${place.name} in Google Maps`}
                    >
                      <Ionicons
                        name="map"
                        size={17}
                        color="#1A73E8"
                        accessible={false}
                      />
                    </TouchableOpacity>
                  </View>

                  <View style={styles.verifyRow}>
                    <View
                      style={[
                        styles.verifyBadge,
                        place.communityVerified
                          ? styles.verifyCommunity
                          : styles.verifyNone,
                      ]}
                    >
                      <Ionicons
                        name={
                          place.communityVerified ? 'people' : 'people-outline'
                        }
                        size={11}
                        color={
                          place.communityVerified
                            ? theme.colors.primary
                            : theme.colors.onSurfaceVariant
                        }
                        accessible={false}
                      />
                      <Text
                        style={[
                          styles.verifyText,
                          place.communityVerified && styles.verifyTextActive,
                        ]}
                      >
                        {place.communityVerified
                          ? 'Community verified'
                          : 'Community unverified'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.verifyBadge,
                        place.dataVerified
                          ? styles.verifyData
                          : styles.verifyNone,
                      ]}
                    >
                      <Ionicons
                        name={place.dataVerified ? 'link' : 'link-outline'}
                        size={11}
                        color={
                          place.dataVerified
                            ? theme.colors.secondary
                            : theme.colors.onSurfaceVariant
                        }
                        accessible={false}
                      />
                      <Text
                        style={[
                          styles.verifyText,
                          place.dataVerified && styles.verifyDataText,
                        ]}
                      >
                        {place.dataVerified
                          ? 'Data verified'
                          : 'No data source'}
                      </Text>
                    </View>
                    {place.coverageTotal > 0 && (
                      <View
                        style={[
                          styles.verifyBadge,
                          place.suitableForYou
                            ? styles.verifyCommunity
                            : styles.verifyNone,
                        ]}
                      >
                        <Ionicons
                          name={
                            place.suitableForYou
                              ? 'shield-checkmark'
                              : 'shield-half'
                          }
                          size={11}
                          color={
                            place.suitableForYou
                              ? theme.colors.primary
                              : theme.colors.onSurfaceVariant
                          }
                          accessible={false}
                        />
                        <Text
                          style={[
                            styles.verifyText,
                            place.suitableForYou && styles.verifyTextActive,
                          ]}
                        >
                          {place.coverageCount}/{place.coverageTotal} of your
                          allergens
                        </Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.placeOptionRow}>
                    {place.allergenFreeOptions.slice(0, 8).map((option) => (
                      <View key={option} style={styles.placeOptionChip}>
                        <Ionicons
                          name="shield-checkmark-outline"
                          size={11}
                          color={theme.colors.primary}
                          accessible={false}
                        />
                        <Text style={styles.placeOptionText}>{option} free</Text>
                      </View>
                    ))}
                  </View>

                  {place.missingAllergenCoverage.length > 0 && (
                    <View style={styles.placeGapRow}>
                      <Ionicons
                        name="alert-circle-outline"
                        size={13}
                        color={theme.colors.tertiary}
                        accessible={false}
                      />
                      <Text style={styles.placeGapText}>
                        Not reported for:{' '}
                        {place.missingAllergenCoverage.join(', ')}
                      </Text>
                    </View>
                  )}

                  {!!place.notes && (
                    <Text style={styles.placeNotes}>{place.notes}</Text>
                  )}

                  {place.sources.map((source) => (
                    <TouchableOpacity
                      key={source.url}
                      style={styles.placeSourceRow}
                      onPress={() => {
                        Linking.openURL(source.url).catch(() => undefined);
                      }}
                      accessibilityRole="link"
                    >
                      <Ionicons
                        name="link-outline"
                        size={12}
                        color={theme.colors.secondary}
                        accessible={false}
                      />
                      <Text style={styles.placeSourceText} numberOfLines={1}>
                        {source.label}
                      </Text>
                      <Ionicons
                        name="open-outline"
                        size={12}
                        color={theme.colors.secondary}
                        accessible={false}
                      />
                    </TouchableOpacity>
                  ))}

                  <View style={styles.placeFooter}>
                    <TouchableOpacity
                      style={[
                        styles.placeConfirmButton,
                        place.corroboratedByMe &&
                          styles.placeConfirmButtonActive,
                      ]}
                      onPress={() => {
                        if (!place.isSample) void handleCorroboratePlace(place);
                      }}
                      disabled={placeBusyId === place.id || place.isSample}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel="Confirm this safe place"
                    >
                      {placeBusyId === place.id ? (
                        <ActivityIndicator
                          size="small"
                          color={theme.colors.primary}
                        />
                      ) : (
                        <Ionicons
                          name={
                            place.corroboratedByMe
                              ? 'thumbs-up'
                              : 'thumbs-up-outline'
                          }
                          size={13}
                          color={
                            place.corroboratedByMe
                              ? theme.colors.onPrimary
                              : theme.colors.primary
                          }
                          accessible={false}
                        />
                      )}
                      <Text
                        style={[
                          styles.placeConfirmText,
                          place.corroboratedByMe &&
                            styles.placeConfirmTextActive,
                        ]}
                      >
                        {place.corroborations > 0
                          ? `${place.corroborations} confirmed`
                          : 'Confirm'}
                      </Text>
                    </TouchableOpacity>
                    <Text style={styles.placeAuthor} numberOfLines={1}>
                      Added by {place.authorName}
                    </Text>
                  </View>
                </Surface>
              );
              })}
            </>
          )}

          <Text style={styles.footerNote}>
            Safe Places is community-reported and source-checked, not a medical
            guarantee. Restaurants change ingredients and kitchens often -
            confirm every time.
          </Text>
        </>
      ) : (
        <>
          <Surface style={styles.placeHero}>
            <View style={styles.placeHeroTop}>
              <View style={styles.placeHeroIcon}>
                <Ionicons
                  name="podium"
                  size={19}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </View>
              <View style={styles.placeHeroText}>
                <Text style={styles.sectionLabel}>ALLERGEN LEADERBOARD</Text>
                <Text style={styles.placeHeroTitle}>
                  Top allergen-risk products for you.
                </Text>
              </View>
            </View>
            <Text style={styles.placeHeroCopy}>
              Ranked by community reports, confirmations, severity and how many
              of your allergens they match.
            </Text>
          </Surface>

          {leaderboardStatus === 'offline' && (
            <View style={styles.offlineBanner}>
              <Ionicons
                name="cloud-offline-outline"
                size={15}
                color={theme.colors.tertiary}
              />
              <Text style={styles.offlineText}>
                Leaderboard is unreachable right now
                {leaderboardError ? `: ${leaderboardError}` : '.'}
              </Text>
              <TouchableOpacity
                onPress={() => void loadLeaderboard()}
                hitSlop={8}
              >
                <Text style={styles.retryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}

          {allergies.length === 0 && (
            <View style={styles.offlineBanner}>
              <Ionicons
                name="person-circle-outline"
                size={15}
                color={theme.colors.tertiary}
              />
              <Text style={styles.offlineText}>
                Add your allergies in Profile to rank products for you.
              </Text>
            </View>
          )}

          {scanAllergens.length > 0 && (
            <Surface style={styles.chartCard}>
              <View style={styles.chartHeader}>
                <View style={styles.chartHeaderCopy}>
                  <Text style={styles.sectionLabel}>TOP ALLERGENS</Text>
                  <Text style={styles.chartTitle}>From your stored scans</Text>
                </View>
                <View style={styles.chartChip}>
                  <Ionicons
                    name="server-outline"
                    size={11}
                    color={theme.colors.primary}
                    accessible={false}
                  />
                  <Text style={styles.chartChipText}>{scanCount} SCANS</Text>
                </View>
              </View>

              <View style={styles.verticalChart}>
                {scanAllergens.slice(0, 6).map((allergen, index) => {
                  const color =
                    index === 0
                      ? theme.colors.error
                      : index === 1
                        ? theme.colors.tertiary
                        : index === 2
                          ? theme.colors.secondary
                          : theme.colors.primary;
                  return (
                    <View key={allergen.name} style={styles.vBarColumn}>
                      <Text
                        style={[
                          styles.vBarValue,
                          allergen.matched && styles.vBarValueMatched,
                        ]}
                      >
                        {allergen.count}
                      </Text>
                      <View style={styles.vBarTrack}>
                        <View
                          style={[
                            styles.vBarFill,
                            {
                              height: `${Math.max(
                                8,
                                (allergen.count / maxScanAllergenCount) * 100
                              )}%`,
                              backgroundColor: color,
                            },
                          ]}
                        />
                      </View>
                      <Text style={styles.vBarLabel} numberOfLines={2}>
                        {allergen.name}
                      </Text>
                      {allergen.matched && (
                        <View style={styles.vBarYou}>
                          <Text style={styles.vBarYouText}>YOU</Text>
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
              <Text style={styles.chartFootnote}>
                Counted from {scanCount} scan{scanCount === 1 ? '' : 's'} saved
                in MongoDB. Allergens matching your profile are highlighted.
              </Text>
            </Surface>
          )}

          {leaderboard.length > 0 && (
            <Text style={[styles.sectionEyebrow, { marginBottom: 8 }]}>
              COMMUNITY PRODUCT REPORTS
            </Text>
          )}

          {leaderboardStatus === 'loading' && leaderboard.length === 0 ? (
            <View style={styles.placesLoading}>
              <ActivityIndicator color={theme.colors.primary} />
              <Text style={styles.emptyText}>Ranking products...</Text>
            </View>
          ) : leaderboard.length === 0 ? (
            <Surface style={styles.emptyCard}>
              <Ionicons
                name="podium-outline"
                size={26}
                color={theme.colors.outline}
              />
              <Text style={styles.emptyTitle}>No reports yet</Text>
              <Text style={styles.emptyText}>
                Community allergy reports will build this leaderboard.
              </Text>
            </Surface>
          ) : (
            leaderboard.map((item, index) => {
              const rank = index + 1;
              const medal =
                rank === 1
                  ? '#D4A017'
                  : rank === 2
                    ? '#8A8F98'
                    : rank === 3
                      ? '#B06A3B'
                      : theme.colors.onSurfaceVariant;
              const severity = SEVERITY_STYLE[item.severity];
              return (
                <Surface key={item.product} style={styles.placeCard}>
                  <View style={styles.placeHeader}>
                    <View
                      style={[
                        styles.rankBadge,
                        {
                          backgroundColor:
                            rank <= 3
                              ? `${medal}22`
                              : theme.colors.surfaceVariant,
                        },
                      ]}
                    >
                      <Text style={[styles.rankText, { color: medal }]}>
                        #{rank}
                      </Text>
                    </View>
                    <View style={styles.placeHeaderText}>
                      <View style={styles.placeNameRow}>
                        <Text style={styles.placeName} numberOfLines={1}>
                          {item.product}
                        </Text>
                        {item.matchedAllergens.length > 0 ? (
                          <View style={styles.matchBadge}>
                            <Text style={styles.matchBadgeText}>
                              MATCHES YOU
                            </Text>
                          </View>
                        ) : allergies.length > 0 ? (
                          <View style={styles.noMatchBadge}>
                            <Text style={styles.noMatchBadgeText}>
                              NO MATCH
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.placeMeta}>
                        {item.reports} report
                        {item.reports === 1 ? '' : 's'} ·{' '}
                        {item.corroborations} confirmed ·{' '}
                        {relativeTime(item.lastReported)}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.severityBadge,
                        { backgroundColor: severity.background },
                      ]}
                    >
                      <Text
                        style={[
                          styles.severityBadgeText,
                          { color: severity.color },
                        ]}
                      >
                        {item.severity.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.placeOptionRow}>
                    {item.allergens.map((allergen) => {
                      const matched = item.matchedAllergens.some(
                        (match) =>
                          match.toLowerCase() === allergen.toLowerCase()
                      );
                      return (
                        <View
                          key={allergen}
                          style={[
                            styles.placeOptionChip,
                            matched && styles.leaderboardMatchChip,
                          ]}
                        >
                          <Ionicons
                            name={
                              matched ? 'warning' : 'alert-circle-outline'
                            }
                            size={11}
                            color={
                              matched
                                ? theme.colors.error
                                : theme.colors.onSurfaceVariant
                            }
                            accessible={false}
                          />
                          <Text
                            style={[
                              styles.placeOptionText,
                              matched && styles.leaderboardMatchText,
                            ]}
                          >
                            {allergen}
                          </Text>
                        </View>
                      );
                    })}
                  </View>

                  {item.matchedAllergens.length > 0 ? (
                    <View style={styles.placeGapRow}>
                      <Ionicons
                        name="warning-outline"
                        size={13}
                        color={theme.colors.error}
                        accessible={false}
                      />
                      <Text style={styles.placeGapText}>
                        Matches your allergens:{' '}
                        {item.matchedAllergens.join(', ')}
                      </Text>
                    </View>
                  ) : allergies.length > 0 ? (
                    <Text style={styles.placeNotes}>
                      No match to your saved allergens in this report - still
                      verify the label.
                    </Text>
                  ) : (
                    <Text style={styles.placeNotes}>
                      Add your allergies in Profile to personalize this
                      ranking.
                    </Text>
                  )}

                  <View style={styles.scoreRow}>
                    <Text style={styles.scoreLabel}>RISK</Text>
                    <View style={styles.scoreTrack}>
                      <View
                        style={[
                          styles.scoreFill,
                          {
                            width: `${Math.max(
                              6,
                              (item.riskScore / maxRiskScore) * 100
                            )}%`,
                            backgroundColor:
                              item.matchedAllergens.length > 0
                                ? theme.colors.error
                                : theme.colors.primary,
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.scoreValue}>{item.riskScore}</Text>
                  </View>
                </Surface>
              );
            })
          )}

          <Text style={styles.footerNote}>
            Community-reported, not medical advice. A "no match" result does
            not mean a product is safe.
          </Text>
        </>
      )}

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

      {placeModalVisible && (
        <SafePlaceModal
          visible
          submitting={placeSubmitting}
          error={placeError}
          onClose={() => setPlaceModalVisible(false)}
          onSubmit={(input) => void handleCreatePlace(input)}
        />
      )}

      {profileModalVisible && (
        <ProfileAllergenModal
          visible
          profile={communityProfiles?.me ?? null}
          saving={profileSaving}
          error={profileError}
          onClose={() => setProfileModalVisible(false)}
          onSave={(input) => void handleSaveProfile(input)}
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
  tabSwitch: {
    flexDirection: 'row',
    gap: 4,
    padding: 5,
    borderRadius: 16,
    backgroundColor: theme.colors.surfaceVariant,
    marginBottom: 14,
  },
  tabButton: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  tabButtonActive: { backgroundColor: theme.colors.primary },
  tabIconWrap: {
    width: 34,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabButtonText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.1,
    color: theme.colors.onSurfaceVariant,
  },
  tabButtonTextActive: { color: theme.colors.onPrimary },
  tabCount: {
    position: 'absolute',
    top: -5,
    right: -5,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderColor: 'transparent',
  },
  tabCountText: {
    fontSize: 8,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
  },
  tabCountTextActive: { color: theme.colors.onPrimary },
  graphSwitch: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    gap: 4,
    padding: 3,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceVariant,
    marginTop: 11,
  },
  graphSwitchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  graphSwitchButtonActive: {
    backgroundColor: theme.colors.surface,
  },
  graphSwitchText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  graphSwitchTextActive: { color: theme.colors.primary },
  peopleLoading: {
    alignItems: 'center',
    gap: 9,
    paddingVertical: 44,
  },
  placeHero: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: theme.colors.primaryContainer,
    marginBottom: 12,
  },
  placeHeroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeHeroIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
  },
  placeHeroText: { flex: 1 },
  placeHeroTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  placeHeroCopy: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurfaceVariant,
    marginTop: 8,
  },
  placeAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    marginTop: 12,
  },
  placeAddButtonText: {
    color: theme.colors.onPrimary,
    fontSize: 13,
    fontWeight: '800',
  },
  placesLoading: { alignItems: 'center', gap: 10, paddingVertical: 30 },
  placeCard: {
    borderRadius: 20,
    padding: 15,
    backgroundColor: theme.colors.surface,
    marginBottom: 11,
    ...theme.shadows.sm,
  },
  placeHeader: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  rankBadge: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: { fontSize: 13, fontWeight: '800' },
  placeHeaderText: { flex: 1, minWidth: 0 },
  placeNameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  placeName: {
    flexShrink: 1,
    fontSize: 15.5,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  forYouBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.primary,
  },
  forYouText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onPrimary,
  },
  placeMeta: {
    fontSize: 11.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  placeAddress: {
    fontSize: 11,
    lineHeight: 15,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  mapButton: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  recommendBand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 11,
    borderRadius: 13,
    backgroundColor: theme.colors.primaryContainer,
    marginBottom: 10,
  },
  recommendBandText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  topPickBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.tertiaryContainer,
  },
  topPickText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.tertiary,
  },
  samplePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  samplePillText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.onSurfaceVariant,
  },
  matchBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.errorContainer,
  },
  matchBadgeText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.error,
  },
  noMatchBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryContainer,
  },
  noMatchBadgeText: {
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.primary,
  },
  leaderboardMatchChip: {
    backgroundColor: theme.colors.errorContainer,
  },
  leaderboardMatchText: {
    color: theme.colors.error,
    fontWeight: '800',
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 11,
    paddingTop: 9,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outlineVariant,
  },
  scoreTrack: {
    flex: 1,
    height: 8,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
    overflow: 'hidden',
  },
  scoreFill: { height: '100%', borderRadius: 999 },
  scoreLabel: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.colors.onSurfaceVariant,
  },
  scoreValue: {
    minWidth: 26,
    textAlign: 'right',
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  chartCard: {
    borderRadius: 22,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginBottom: 12,
    ...theme.shadows.sm,
  },
  chartHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  chartHeaderCopy: { flex: 1, minWidth: 0 },
  chartTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  chartChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryContainer,
  },
  chartChipText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: theme.colors.primary,
  },
  verticalChart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    height: 190,
    marginTop: 4,
  },
  vBarColumn: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  vBarValue: {
    fontSize: 10.5,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    marginBottom: 4,
  },
  vBarValueMatched: { color: theme.colors.error },
  vBarTrack: {
    width: '100%',
    height: 120,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceVariant,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  vBarFill: { width: '100%', borderRadius: 10 },
  vBarLabel: {
    height: 28,
    marginTop: 5,
    fontSize: 8.5,
    lineHeight: 11,
    fontWeight: '700',
    color: theme.colors.onSurface,
    textAlign: 'center',
  },
  vBarYou: {
    marginTop: -2,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: theme.colors.errorContainer,
  },
  vBarYouText: {
    fontSize: 7,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: theme.colors.error,
  },
  chartFootnote: {
    fontSize: 10.5,
    lineHeight: 14,
    color: theme.colors.onSurfaceVariant,
    marginTop: 12,
  },
  verifyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  verifyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  verifyCommunity: { backgroundColor: theme.colors.primaryContainer },
  verifyData: { backgroundColor: theme.colors.secondaryContainer },
  verifyNone: { backgroundColor: theme.colors.surfaceVariant },
  verifyText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  verifyTextActive: { color: theme.colors.primary },
  verifyDataText: { color: theme.colors.secondary },
  placeOptionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  placeOptionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 9,
    backgroundColor: theme.colors.surfaceVariant,
  },
  placeOptionText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  placeGapRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 9,
    padding: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.tertiaryContainer,
  },
  placeGapText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
    color: theme.colors.onSurface,
  },
  placeNotes: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurfaceVariant,
    marginTop: 9,
  },
  placeSourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: theme.colors.surfaceVariant,
  },
  placeSourceText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.secondary,
  },
  placeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outlineVariant,
  },
  placeConfirmButton: {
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
  placeConfirmButtonActive: { backgroundColor: theme.colors.primary },
  placeConfirmText: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  placeConfirmTextActive: { color: theme.colors.onPrimary },
  placeAuthor: {
    flex: 1,
    fontSize: 10.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'right',
  },
});
