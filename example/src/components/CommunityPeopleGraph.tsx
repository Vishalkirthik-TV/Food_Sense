import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  PanResponder,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type { CommunityProfile } from '../services/foodIntelService';
import { computeForceLayout } from '../utils/forceLayout';
import { theme } from '../theme/theme';

const CANVAS_WIDTH = 380;
const CANVAS_HEIGHT = 380;
const CENTER_X = CANVAS_WIDTH / 2;
const CENTER_Y = CANVAS_HEIGHT / 2;
const ME_SIZE = 58;
const USER_SIZE = 44;
const ALLERGEN_WIDTH = 82;
const ALLERGEN_HEIGHT = 22;
const MAX_ALLERGENS = 12;
const MAX_USERS = 10;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;
const DARK_GREEN = '#0B5D3B';
const ME_POSITION = { x: CENTER_X, y: CENTER_Y };

type NodeKind = 'people' | 'allergens';
type Point = { x: number; y: number };

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0]}${parts[1]![0]}`.toUpperCase();
}

function Avatar({
  profile,
  size,
  ring,
}: {
  profile: CommunityProfile;
  size: number;
  ring: string;
}) {
  return (
    <View
      style={[
        styles.avatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          borderColor: ring,
          borderStyle: profile.isSample ? 'dashed' : 'solid',
        },
      ]}
    >
      {profile.avatarDataUrl ? (
        <Image
          source={{ uri: profile.avatarDataUrl }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          accessible={false}
        />
      ) : (
        <Text style={[styles.avatarInitials, { fontSize: size * 0.32 }]}>
          {initials(profile.displayName)}
        </Text>
      )}
    </View>
  );
}

function Line({
  from,
  to,
  color,
  opacity,
  thickness = 2,
}: {
  from: Point;
  to: Point;
  color: string;
  opacity: number;
  thickness?: number;
}) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  const angle = Math.atan2(dy, dx);
  return (
    <View
      pointerEvents="none"
      style={[
        styles.edge,
        {
          left: (from.x + to.x) / 2 - length / 2,
          top: (from.y + to.y) / 2 - thickness / 2,
          width: length,
          height: thickness,
          opacity,
          backgroundColor: color,
          transform: [{ rotate: `${angle}rad` }],
        },
      ]}
    />
  );
}

/**
 * A node that owns its own touch responder, so dragging it never pans the
 * canvas. A release without movement is treated as a tap.
 */
function DraggableNode({
  id,
  left,
  top,
  offset,
  scaleRef,
  onOffsetChange,
  onTap,
  children,
  accessibilityLabel,
}: {
  id: string;
  left: number;
  top: number;
  offset: Point;
  scaleRef: React.MutableRefObject<number>;
  onOffsetChange: (id: string, offset: Point) => void;
  onTap: () => void;
  children: React.ReactNode;
  accessibilityLabel: string;
}) {
  const startRef = useRef({ x: offset.x, y: offset.y });
  const movedRef = useRef(false);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  const idRef = useRef(id);
  idRef.current = id;
  const callbacksRef = useRef({ onOffsetChange, onTap });
  callbacksRef.current = { onOffsetChange, onTap };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keep the canvas from stealing the gesture mid-drag.
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        startRef.current = { ...offsetRef.current };
        movedRef.current = false;
      },
      onPanResponderMove: (_event, gesture) => {
        if (!movedRef.current) {
          if (Math.abs(gesture.dx) < 5 && Math.abs(gesture.dy) < 5) return;
          movedRef.current = true;
        }
        const canvasScale = scaleRef.current || 1;
        callbacksRef.current.onOffsetChange(idRef.current, {
          x: startRef.current.x + gesture.dx / canvasScale,
          y: startRef.current.y + gesture.dy / canvasScale,
        });
      },
      onPanResponderRelease: () => {
        if (!movedRef.current) callbacksRef.current.onTap();
      },
      onPanResponderTerminate: () => {
        movedRef.current = false;
      },
    })
  ).current;

  return (
    <View
      style={[styles.userNode, { left, top }]}
      {...panResponder.panHandlers}
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName === 'activate') {
          callbacksRef.current.onTap();
        }
      }}
    >
      {children}
    </View>
  );
}

type Props = {
  me: CommunityProfile | null;
  profiles: CommunityProfile[];
  onOpenMe: () => void;
};

export default function CommunityPeopleGraph({
  me,
  profiles,
  onOpenMe,
}: Props) {
  const [visibleKinds, setVisibleKinds] = useState<Set<NodeKind>>(
    () => new Set<NodeKind>(['people', 'allergens'])
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nodeOffsets, setNodeOffsets] = useState<Record<string, Point>>({});

  const updateNodeOffset = (id: string, offset: Point) => {
    setNodeOffsets((prev) => ({ ...prev, [id]: offset }));
  };

  const peopleVisible = visibleKinds.has('people');
  const allergensVisible = visibleKinds.has('allergens');

  const others = useMemo(
    () =>
      profiles
        .filter((profile) => !profile.isMe && profile.id !== me?.id)
        .slice(0, MAX_USERS),
    [profiles, me?.id]
  );

  const myAllergens = useMemo(
    () =>
      new Set(
        (me?.allergens || []).map((allergen) => allergen.toLowerCase())
      ),
    [me]
  );

  const allergenList = useMemo(() => {
    const map = new Map<string, { name: string; count: number }>();
    for (const profile of [me, ...others].filter(
      (item): item is CommunityProfile => !!item
    )) {
      for (const allergen of profile.allergens) {
        const key = allergen.trim().toLowerCase();
        if (!key) continue;
        const existing = map.get(key);
        if (existing) existing.count += 1;
        else map.set(key, { name: allergen.trim(), count: 1 });
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, MAX_ALLERGENS);
  }, [me, others]);

  const peopleForLayout = useMemo(
    () => [...(me ? [me] : []), ...others],
    [me, others]
  );

  const layout = useMemo(
    () =>
      computeForceLayout({
        width: CANVAS_WIDTH,
        height: CANVAS_HEIGHT,
        people: peopleForLayout.map((profile) => ({
          id: profile.id,
          allergens: profile.allergens,
        })),
        allergens: allergenList.map((allergen) => allergen.name),
        meId: me?.id ?? null,
        meRadius: ME_SIZE / 2,
        personRadius: USER_SIZE / 2,
        padding: 40,
      }),
    [peopleForLayout, allergenList, me?.id]
  );

  const allergenPositions = useMemo(() => {
    const positions: Record<string, Point> = {};
    for (const allergen of allergenList) {
      const key = allergen.name.toLowerCase();
      const position = layout.positions[`allergen:${key}`];
      if (position) positions[key] = position;
    }
    return positions;
  }, [allergenList, layout]);

  const userPositions = useMemo(() => {
    const positions: Record<string, Point> = {};
    for (const profile of others) {
      const position = layout.positions[`person:${profile.id}`];
      if (position) positions[profile.id] = position;
    }
    return positions;
  }, [others, layout]);

  const meBasePosition = me
    ? layout.positions[`person:${me.id}`] || ME_POSITION
    : ME_POSITION;

  const peopleNodes = useMemo(
    () => [
      ...(me
        ? [
            {
              profile: me,
              position: {
                x: meBasePosition.x + (nodeOffsets[`person:${me.id}`]?.x || 0),
                y: meBasePosition.y + (nodeOffsets[`person:${me.id}`]?.y || 0),
              },
            },
          ]
        : []),
      ...others.map((profile) => {
        const base = userPositions[profile.id] || ME_POSITION;
        const offset = nodeOffsets[`person:${profile.id}`] || { x: 0, y: 0 };
        return {
          profile,
          position: { x: base.x + offset.x, y: base.y + offset.y },
        };
      }),
    ],
    [me, others, userPositions, nodeOffsets, meBasePosition]
  );

  const personEdges = useMemo(() => {
    const list: Array<{
      id: string;
      from: Point;
      to: Point;
      userIds: string[];
      shared: number;
    }> = [];
    for (let i = 0; i < peopleNodes.length; i++) {
      for (let j = i + 1; j < peopleNodes.length; j++) {
        const from = peopleNodes[i]!;
        const to = peopleNodes[j]!;
        const shared = from.profile.allergens.filter((allergen) =>
          to.profile.allergens.some(
            (other) => other.toLowerCase() === allergen.toLowerCase()
          )
        ).length;
        list.push({
          id: `people-${from.profile.id}-${to.profile.id}`,
          from: from.position,
          to: to.position,
          userIds: [from.profile.id, to.profile.id],
          shared,
        });
      }
    }
    return list;
  }, [peopleNodes]);

  const allergenEdges = useMemo(() => {
    const list: Array<{
      id: string;
      from: Point;
      to: Point;
      userId: string;
      allergen: string;
    }> = [];
    for (const { profile, position } of peopleNodes) {
      for (const allergen of profile.allergens) {
        const target = allergenPositions[allergen.trim().toLowerCase()];
        if (!target) continue;
        list.push({
          id: `${profile.id}-${allergen.toLowerCase()}`,
          from: position,
          to: target,
          userId: profile.id,
          allergen: allergen.trim(),
        });
      }
    }
    return list;
  }, [peopleNodes, allergenPositions]);

  const connectedAllergens = useMemo(() => {
    if (!selectedId) return null;
    const selected = others.find((profile) => profile.id === selectedId);
    if (!selected) return null;
    return new Set(
      selected.allergens.map((allergen) => allergen.toLowerCase())
    );
  }, [selectedId, others]);

  const selectedProfile = selectedId
    ? others.find((profile) => profile.id === selectedId) || null
    : null;

  const meNodeKey = me ? `person:${me.id}` : 'person:me';
  const meNodeOffset = nodeOffsets[meNodeKey] || { x: 0, y: 0 };
  const meNodePosition = {
    x: meBasePosition.x + meNodeOffset.x,
    y: meBasePosition.y + meNodeOffset.y,
  };

  useEffect(() => {
    if (selectedId && !peopleVisible) setSelectedId(null);
  }, [selectedId, peopleVisible]);

  // ---- Pan / pinch / zoom ----
  const [initialized, setInitialized] = useState(false);
  const fitScaleRef = useRef(1);

  const scale = useRef(new Animated.Value(1)).current;
  const translate = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const scaleRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const panStartRef = useRef({ x: 0, y: 0 });
  const pinchRef = useRef({ startDistance: 0, startScale: 1 });

  const setScale = (next: number, animated = true) => {
    const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    scaleRef.current = clamped;
    if (animated) {
      Animated.spring(scale, {
        toValue: clamped,
        useNativeDriver: true,
        friction: 7,
      }).start();
    } else {
      scale.setValue(clamped);
    }
  };

  const resetView = () => {
    setScale(fitScaleRef.current);
    setNodeOffsets({});
    panRef.current = { x: 0, y: 0 };
    Animated.spring(translate, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
      friction: 7,
    }).start();
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    if (width > 0) {
      fitScaleRef.current = Math.min(width / CANVAS_WIDTH, 1);
      if (!initialized) {
        setInitialized(true);
        setScale(fitScaleRef.current, false);
      }
    }
  };

  const toggleKind = (kind: NodeKind) => {
    setVisibleKinds((prev) => {
      const next = new Set(prev);
      if (next.has(kind)) {
        if (next.size > 1) next.delete(kind);
      } else {
        next.add(kind);
      }
      return next;
    });
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (event, gesture) =>
        event.nativeEvent.touches.length === 2 ||
        Math.abs(gesture.dx) > 4 ||
        Math.abs(gesture.dy) > 4,
      onPanResponderGrant: () => {
        pinchRef.current.startDistance = 0;
        panStartRef.current = { ...panRef.current };
      },
      onPanResponderMove: (event, gesture) => {
        const touches = event.nativeEvent.touches;
        if (touches.length === 2) {
          const [a, b] = touches;
          const distance = Math.hypot(
            (a?.pageX ?? 0) - (b?.pageX ?? 0),
            (a?.pageY ?? 0) - (b?.pageY ?? 0)
          );
          if (pinchRef.current.startDistance === 0) {
            pinchRef.current.startDistance = distance;
            pinchRef.current.startScale = scaleRef.current;
          }
          const next = Math.min(
            MAX_SCALE,
            Math.max(
              MIN_SCALE,
              pinchRef.current.startScale *
                (distance / pinchRef.current.startDistance)
            )
          );
          scaleRef.current = next;
          scale.setValue(next);
          return;
        }
        if (pinchRef.current.startDistance > 0) return;
        const x = panStartRef.current.x + gesture.dx;
        const y = panStartRef.current.y + gesture.dy;
        panRef.current = { x, y };
        translate.setValue({ x, y });
      },
      onPanResponderRelease: () => {
        pinchRef.current.startDistance = 0;
      },
      onPanResponderTerminate: () => {
        pinchRef.current.startDistance = 0;
      },
    })
  ).current;

  return (
    <View>
      {/* Filters double as the legend */}
      <View style={styles.filterRow}>
        {(
          [
            { key: 'people' as const, label: 'People', dot: DARK_GREEN },
            { key: 'allergens' as const, label: 'Allergens', dot: theme.colors.error },
          ]
        ).map((filter) => {
          const active = visibleKinds.has(filter.key);
          return (
            <TouchableOpacity
              key={filter.key}
              onPress={() => toggleKind(filter.key)}
              style={[styles.filterChip, active && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${active ? 'Hide' : 'Show'} ${filter.label.toLowerCase()}`}
            >
              <View
                style={[
                  styles.filterDot,
                  { backgroundColor: filter.dot, opacity: active ? 1 : 0.35 },
                ]}
              />
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive,
                ]}
              >
                {filter.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <View
        style={styles.viewport}
        onLayout={handleLayout}
        {...panResponder.panHandlers}
      >
        <View style={styles.canvasCenter} pointerEvents="box-none">
          <Animated.View
            style={[
              styles.canvas,
              {
                transform: [
                  { translateX: translate.x },
                  { translateY: translate.y },
                  { scale },
                ],
              },
            ]}
          >
            {/* Dark-green mesh between every badge */}
            {peopleVisible &&
              personEdges.map((edge) => {
                const involvesSelected =
                  !!selectedId && edge.userIds.includes(selectedId);
                const faded = !!selectedId && !involvesSelected;
                return (
                  <Line
                    key={edge.id}
                    from={edge.from}
                    to={edge.to}
                    color={DARK_GREEN}
                    thickness={1 + Math.min(2, edge.shared * 0.5)}
                    opacity={
                      faded
                        ? 0.04
                        : involvesSelected
                          ? 0.85
                          : 0.13 + Math.min(0.3, edge.shared * 0.08)
                    }
                  />
                );
              })}

            {/* Badge -> allergen links */}
            {peopleVisible &&
              allergensVisible &&
              allergenEdges.map((edge) => {
                const isMine = !!me && edge.userId === me.id;
                const involvesSelected = selectedId === edge.userId;
                const faded = !!selectedId && !involvesSelected;
                return (
                  <Line
                    key={edge.id}
                    from={edge.from}
                    to={edge.to}
                    color={
                      involvesSelected || isMine
                        ? theme.colors.primary
                        : theme.colors.onSurfaceVariant
                    }
                    opacity={
                      faded ? 0.06 : involvesSelected ? 0.9 : isMine ? 0.45 : 0.16
                    }
                  />
                );
              })}

            {/* Allergen nodes */}
            {allergensVisible &&
              allergenList.map((allergen) => {
                const position =
                  allergenPositions[allergen.name.toLowerCase()];
                if (!position) return null;
                const dimmed =
                  !!connectedAllergens &&
                  !connectedAllergens.has(allergen.name.toLowerCase());
                const mineHas = myAllergens.has(allergen.name.toLowerCase());
                return (
                  <TouchableOpacity
                    key={`allergen-${allergen.name}`}
                    style={[
                      styles.allergenNode,
                      mineHas && styles.allergenNodeMine,
                      {
                        left: position.x - ALLERGEN_WIDTH / 2,
                        top: position.y - ALLERGEN_HEIGHT / 2,
                        opacity: dimmed ? 0.3 : 1,
                      },
                    ]}
                    onPress={mineHas ? onOpenMe : undefined}
                    disabled={!mineHas}
                    activeOpacity={0.8}
                    accessibilityRole={mineHas ? 'button' : undefined}
                    accessibilityLabel={
                      mineHas
                        ? `Edit your reported ${allergen.name} allergen`
                        : undefined
                    }
                  >
                    <Text style={styles.allergenText} numberOfLines={1}>
                      {allergen.name}
                    </Text>
                    {mineHas ? (
                      <Ionicons
                        name="pencil"
                        size={8}
                        color={theme.colors.primary}
                        accessible={false}
                      />
                    ) : allergen.count > 1 ? (
                      <View style={styles.allergenCount}>
                        <Text style={styles.allergenCountText}>
                          {allergen.count}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}

            {/* My profile node */}
            {peopleVisible && (
              <DraggableNode
                id={meNodeKey}
                left={meNodePosition.x - ME_SIZE / 2}
                top={meNodePosition.y - ME_SIZE / 2}
                offset={meNodeOffset}
                scaleRef={scaleRef}
                onOffsetChange={updateNodeOffset}
                onTap={onOpenMe}
                accessibilityLabel="Open my reported allergens"
              >
                {me ? (
                  <Avatar
                    profile={me}
                    size={ME_SIZE}
                    ring={theme.colors.primary}
                  />
                ) : (
                  <View style={[styles.avatar, styles.addAvatar]}>
                    <Ionicons
                      name="add"
                      size={24}
                      color={theme.colors.primary}
                      accessible={false}
                    />
                  </View>
                )}
                <View style={styles.meLabel}>
                  <Text style={styles.meLabelText} numberOfLines={1}>
                    {me ? 'You' : 'Add you'}
                  </Text>
                </View>
              </DraggableNode>
            )}

            {/* Other profile nodes */}
            {peopleVisible &&
              others.map((profile) => {
                const base = userPositions[profile.id];
                if (!base) return null;
                const key = `person:${profile.id}`;
                const offset = nodeOffsets[key] || { x: 0, y: 0 };
                const position = {
                  x: base.x + offset.x,
                  y: base.y + offset.y,
                };
                const isSelected = selectedId === profile.id;
                const isDimmed = !!selectedId && !isSelected;
                const nodeSize =
                  USER_SIZE + Math.min(8, profile.allergens.length * 2);
                return (
                  <DraggableNode
                    key={profile.id}
                    id={key}
                    left={position.x - nodeSize / 2}
                    top={position.y - nodeSize / 2}
                    offset={offset}
                    scaleRef={scaleRef}
                    onOffsetChange={updateNodeOffset}
                    onTap={() =>
                      setSelectedId(isSelected ? null : profile.id)
                    }
                    accessibilityLabel={`View ${profile.displayName}'s reported allergens`}
                  >
                    <View style={{ opacity: isDimmed ? 0.3 : 1 }}>
                      <Avatar
                        profile={profile}
                        size={nodeSize}
                        ring={
                          isSelected
                            ? theme.colors.primary
                            : profile.isSample
                              ? theme.colors.tertiary
                              : theme.colors.surface
                        }
                      />
                      <Text style={styles.userLabel} numberOfLines={1}>
                        {profile.displayName.split(' ')[0]}
                      </Text>
                    </View>
                  </DraggableNode>
                );
              })}
          </Animated.View>
        </View>

        {/* Zoom controls */}
        <View style={styles.zoomControls}>
          <TouchableOpacity
            style={styles.zoomButton}
            onPress={() => setScale(scaleRef.current * 1.25)}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Ionicons name="add" size={18} color={theme.colors.onSurface} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.zoomButton}
            onPress={() => setScale(scaleRef.current / 1.25)}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Ionicons name="remove" size={18} color={theme.colors.onSurface} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.zoomButton}
            onPress={resetView}
            accessibilityRole="button"
            accessibilityLabel="Fit graph to view"
          >
            <Ionicons
              name="scan-outline"
              size={16}
              color={theme.colors.onSurface}
            />
          </TouchableOpacity>
        </View>

        <View style={styles.gestureHint} pointerEvents="none">
          <Ionicons
            name="hand-left-outline"
            size={12}
            color={theme.colors.onSurfaceVariant}
            accessible={false}
          />
          <Text style={styles.gestureHintText}>
            Drag to pan · pinch or +/− to zoom
          </Text>
        </View>
      </View>

      {selectedProfile ? (
        <View style={styles.selectionCard}>
          <View style={styles.selectionHeader}>
            <Avatar
              profile={selectedProfile}
              size={34}
              ring={theme.colors.primary}
            />
            <View style={styles.selectionCopy}>
              <Text style={styles.selectionName}>
                {selectedProfile.displayName}
              </Text>
              <Text style={styles.selectionMeta}>
                {selectedProfile.isSample ? 'Sample profile · ' : ''}
                {selectedProfile.sharedAllergens.length > 0
                  ? `Shares ${selectedProfile.sharedAllergens.join(', ')} with you`
                  : 'No shared allergens with you'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setSelectedId(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Close person details"
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </TouchableOpacity>
          </View>
          <View style={styles.chipRow}>
            {selectedProfile.allergens.length > 0 ? (
              selectedProfile.allergens.map((allergen) => (
                <View key={allergen} style={styles.allergenChip}>
                  <Text style={styles.allergenChipText}>{allergen}</Text>
                </View>
              ))
            ) : (
              <Text style={styles.emptyText}>No allergens reported yet.</Text>
            )}
          </View>
        </View>
      ) : (
        <Text style={styles.hint}>
          Tap your avatar or your allergen nodes to edit them · tap another
          person to see what they reported
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    height: 400,
    marginTop: 10,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: theme.colors.outlineVariant,
  },
  canvasCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  canvas: {
    width: CANVAS_WIDTH,
    height: CANVAS_HEIGHT,
  },
  edge: {
    position: 'absolute',
    borderRadius: 1,
  },
  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 12,
  },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  filterChipActive: {
    backgroundColor: theme.colors.surfaceVariant,
    borderColor: theme.colors.outlineVariant,
  },
  filterDot: { width: 7, height: 7, borderRadius: 3.5 },
  filterText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: theme.colors.onSurfaceVariant,
    opacity: 0.6,
  },
  filterTextActive: { opacity: 1, color: theme.colors.onSurface },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    backgroundColor: theme.colors.primaryContainer,
    overflow: 'hidden',
  },
  avatarInitials: { fontWeight: '800', color: theme.colors.primary },
  addAvatar: {
    width: ME_SIZE,
    height: ME_SIZE,
    borderRadius: ME_SIZE / 2,
    borderColor: theme.colors.primary,
    borderStyle: 'solid',
    backgroundColor: theme.colors.surface,
  },
  userNode: { position: 'absolute', alignItems: 'center' },
  userLabel: {
    maxWidth: 76,
    fontSize: 9.5,
    fontWeight: '700',
    color: theme.colors.onSurface,
    textAlign: 'center',
    marginTop: 2,
    paddingHorizontal: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255,254,250,0.75)',
    overflow: 'hidden',
  },
  meLabel: {
    marginTop: 2,
    paddingHorizontal: 7,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: theme.colors.primary,
  },
  meLabelText: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: theme.colors.onPrimary,
  },
  allergenNode: {
    position: 'absolute',
    width: ALLERGEN_WIDTH,
    height: ALLERGEN_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.errorContainer,
    borderWidth: 1,
    borderColor: '#E3B8B0',
  },
  allergenNodeMine: {
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
  },
  allergenText: {
    flexShrink: 1,
    fontSize: 8.5,
    fontWeight: '800',
    color: theme.colors.error,
  },
  allergenCount: {
    minWidth: 12,
    paddingHorizontal: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.error,
    alignItems: 'center',
  },
  allergenCountText: {
    fontSize: 7,
    fontWeight: '800',
    color: theme.colors.onError,
  },
  zoomControls: {
    position: 'absolute',
    top: 10,
    right: 10,
    gap: 6,
  },
  zoomButton: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  gestureHint: {
    position: 'absolute',
    left: 10,
    bottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,254,250,0.85)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  gestureHintText: {
    fontSize: 9.5,
    fontWeight: '600',
    color: theme.colors.onSurfaceVariant,
  },
  hint: {
    fontSize: 11,
    lineHeight: 15,
    color: theme.colors.onSurfaceVariant,
    marginTop: 9,
    textAlign: 'center',
  },
  selectionCard: {
    marginTop: 9,
    padding: 11,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceVariant,
  },
  selectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  selectionCopy: { flex: 1, minWidth: 0 },
  selectionName: {
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  selectionMeta: {
    fontSize: 10.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 1,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 },
  allergenChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.errorContainer,
  },
  allergenChipText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.error,
  },
  emptyText: { fontSize: 11, color: theme.colors.onSurfaceVariant },
});
