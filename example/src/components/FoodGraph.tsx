import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import type {
  GraphEdge,
  GraphNode,
  GraphNodeType,
} from '../services/foodIntelService';
import { theme } from '../theme/theme';

const CANVAS_WIDTH = 416;
const CANVAS_HEIGHT = 440;
const NODE_WIDTH = 92;
const NODE_HEIGHT = 32;
const ROW_GAP = 44;
const MIN_SCALE = 0.5;
const MAX_SCALE = 2.5;

const TYPE_STYLE: Record<
  GraphNodeType,
  { background: string; border: string; dot: string; label: string }
> = {
  product: {
    background: theme.colors.primaryContainer,
    border: '#B9D2BE',
    dot: theme.colors.primary,
    label: 'Product',
  },
  ingredient: {
    background: theme.colors.tertiaryContainer,
    border: '#E0C9A6',
    dot: theme.colors.tertiary,
    label: 'Ingredient',
  },
  allergen: {
    background: theme.colors.errorContainer,
    border: '#E3B8B0',
    dot: theme.colors.error,
    label: 'Allergen',
  },
  reaction: {
    background: theme.colors.secondaryContainer,
    border: '#BFCED2',
    dot: theme.colors.secondary,
    label: 'Reaction',
  },
};

const TYPE_ORDER: GraphNodeType[] = [
  'product',
  'ingredient',
  'allergen',
  'reaction',
];

const COLUMN_X: Record<GraphNodeType, number> = {
  product: 58,
  ingredient: 158,
  allergen: 258,
  reaction: 358,
};

/**
 * Semantic left-to-right layout: products -> ingredients -> allergens ->
 * reactions. Nodes are stacked vertically per column, strongest first.
 */
function layoutNodes(nodes: GraphNode[]): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  for (const type of TYPE_ORDER) {
    const group = nodes
      .filter((node) => node.type === type)
      .sort((a, b) => b.mentions - a.mentions);
    const totalHeight = Math.max(0, group.length - 1) * ROW_GAP;
    const startY = CANVAS_HEIGHT / 2 - totalHeight / 2;
    group.forEach((node, index) => {
      positions[node.id] = {
        x: COLUMN_X[type],
        y: startY + index * ROW_GAP,
      };
    });
  }
  return positions;
}

type FoodGraphProps = {
  nodes: GraphNode[];
  edges: GraphEdge[];
  selectedNodeId: string | null;
  onSelectNode: (node: GraphNode | null) => void;
};

export default function FoodGraph({
  nodes,
  edges,
  selectedNodeId,
  onSelectNode,
}: FoodGraphProps) {
  const [visibleTypes, setVisibleTypes] = useState<Set<GraphNodeType>>(
    () => new Set(TYPE_ORDER)
  );
  const [viewportWidth, setViewportWidth] = useState(0);
  const [initialized, setInitialized] = useState(false);

  const visibleNodes = useMemo(
    () => nodes.filter((node) => visibleTypes.has(node.type)),
    [nodes, visibleTypes]
  );
  const visibleNodeIds = useMemo(
    () => new Set(visibleNodes.map((node) => node.id)),
    [visibleNodes]
  );
  const visibleEdges = useMemo(
    () =>
      edges.filter(
        (edge) => visibleNodeIds.has(edge.from) && visibleNodeIds.has(edge.to)
      ),
    [edges, visibleNodeIds]
  );
  const positions = useMemo(() => layoutNodes(visibleNodes), [visibleNodes]);

  // Neighbours of the selected node (everything else fades out).
  const connectedIds = useMemo(() => {
    if (!selectedNodeId) return null;
    const set = new Set<string>([selectedNodeId]);
    for (const edge of visibleEdges) {
      if (edge.from === selectedNodeId) set.add(edge.to);
      if (edge.to === selectedNodeId) set.add(edge.from);
    }
    return set;
  }, [selectedNodeId, visibleEdges]);

  useEffect(() => {
    if (selectedNodeId && !visibleNodeIds.has(selectedNodeId)) {
      onSelectNode(null);
    }
  }, [selectedNodeId, visibleNodeIds, onSelectNode]);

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
    setScale(1);
    panRef.current = { x: 0, y: 0 };
    Animated.spring(translate, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
      friction: 7,
    }).start();
  };

  const handleLayout = (event: LayoutChangeEvent) => {
    const width = event.nativeEvent.layout.width;
    setViewportWidth(width);
    if (!initialized && width > 0) {
      setInitialized(true);
      setScale(Math.min(width / CANVAS_WIDTH, 1), false);
    }
  };

  const toggleType = (type: GraphNodeType) => {
    setVisibleTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) {
        if (next.size > 1) next.delete(type);
      } else {
        next.add(type);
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

  const selected = selectedNodeId
    ? nodes.find((node) => node.id === selectedNodeId) ?? null
    : null;

  return (
    <View>
      {/* Type filters double as the legend */}
      <View style={styles.filterRow}>
        {TYPE_ORDER.map((type) => {
          const active = visibleTypes.has(type);
          return (
            <Pressable
              key={type}
              onPress={() => toggleType(type)}
              style={[styles.filterChip, active && styles.filterChipActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${active ? 'Hide' : 'Show'} ${TYPE_STYLE[type].label.toLowerCase()} nodes`}
            >
              <View
                style={[
                  styles.filterDot,
                  {
                    backgroundColor: TYPE_STYLE[type].dot,
                    opacity: active ? 1 : 0.35,
                  },
                ]}
              />
              <Text
                style={[
                  styles.filterText,
                  active && styles.filterTextActive,
                ]}
              >
                {TYPE_STYLE[type].label}s
              </Text>
            </Pressable>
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
            {/* Column lanes */}
            {TYPE_ORDER.filter((type) => visibleTypes.has(type)).map((type) => (
              <View
                key={`lane-${type}`}
                pointerEvents="none"
                style={[
                  styles.lane,
                  { left: COLUMN_X[type] - 50 },
                ]}
              />
            ))}

            {/* Edges below nodes */}
            {visibleEdges.map((edge) => {
              const from = positions[edge.from];
              const to = positions[edge.to];
              if (!from || !to) return null;
              const dx = to.x - from.x;
              const dy = to.y - from.y;
              const length = Math.hypot(dx, dy);
              const angle = Math.atan2(dy, dx);
              const highlighted =
                !!selectedNodeId &&
                (edge.from === selectedNodeId || edge.to === selectedNodeId);
              const faded = !!selectedNodeId && !highlighted;
              return (
                <View
                  key={edge.id}
                  pointerEvents="none"
                  style={[
                    styles.edge,
                    {
                      left: (from.x + to.x) / 2 - length / 2,
                      top: (from.y + to.y) / 2 - 1,
                      width: length,
                      opacity: faded
                        ? 0.06
                        : highlighted
                          ? 0.9
                          : Math.min(0.45, 0.12 + edge.weight * 0.06),
                      backgroundColor: highlighted
                        ? theme.colors.primary
                        : theme.colors.onSurfaceVariant,
                      transform: [{ rotate: `${angle}rad` }],
                    },
                  ]}
                />
              );
            })}

            {visibleNodes.map((node) => {
              const position = positions[node.id];
              if (!position) return null;
              const typeStyle = TYPE_STYLE[node.type];
              const isSelected = selectedNodeId === node.id;
              const isDimmed = !!connectedIds && !connectedIds.has(node.id);
              return (
                <Pressable
                  key={node.id}
                  onPress={() => onSelectNode(isSelected ? null : node)}
                  style={[
                    styles.node,
                    {
                      left: position.x - NODE_WIDTH / 2,
                      top: position.y - NODE_HEIGHT / 2,
                      backgroundColor: typeStyle.background,
                      borderColor: isSelected
                        ? theme.colors.onSurface
                        : typeStyle.border,
                      borderWidth: isSelected ? 2 : 1,
                      opacity: isDimmed ? 0.18 : 1,
                    },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`${typeStyle.label}: ${node.label}`}
                >
                  <View
                    style={[styles.nodeDot, { backgroundColor: typeStyle.dot }]}
                  />
                  <Text style={styles.nodeLabel} numberOfLines={1}>
                    {node.label}
                  </Text>
                </Pressable>
              );
            })}
          </Animated.View>
        </View>

        {/* Zoom controls */}
        <View style={styles.zoomControls}>
          <Pressable
            style={styles.zoomButton}
            onPress={() => setScale(scaleRef.current * 1.25)}
            accessibilityRole="button"
            accessibilityLabel="Zoom in"
          >
            <Ionicons name="add" size={18} color={theme.colors.onSurface} />
          </Pressable>
          <Pressable
            style={styles.zoomButton}
            onPress={() => setScale(scaleRef.current / 1.25)}
            accessibilityRole="button"
            accessibilityLabel="Zoom out"
          >
            <Ionicons name="remove" size={18} color={theme.colors.onSurface} />
          </Pressable>
          <Pressable
            style={styles.zoomButton}
            onPress={resetView}
            accessibilityRole="button"
            accessibilityLabel="Reset graph view"
          >
            <Ionicons
              name="scan-outline"
              size={16}
              color={theme.colors.onSurface}
            />
          </Pressable>
        </View>

        <View style={styles.gestureHint} pointerEvents="none">
          <Ionicons
            name="hand-left-outline"
            size={12}
            color={theme.colors.onSurfaceVariant}
          />
          <Text style={styles.gestureHintText}>
            Drag to pan · pinch or +/− to zoom
          </Text>
        </View>
      </View>

      <View style={styles.selectionRow}>
        {selected ? (
          <>
            <View
              style={[
                styles.selectionPill,
                { backgroundColor: TYPE_STYLE[selected.type].background },
              ]}
            >
              <View
                style={[
                  styles.filterDot,
                  { backgroundColor: TYPE_STYLE[selected.type].dot },
                ]}
              />
              <Text style={styles.selectionText} numberOfLines={1}>
                {selected.label} · {selected.mentions}{' '}
                {selected.mentions === 1 ? 'mention' : 'mentions'}
              </Text>
            </View>
            <Pressable
              onPress={() => onSelectNode(null)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Clear selected node"
            >
              <Ionicons
                name="close-circle"
                size={18}
                color={theme.colors.onSurfaceVariant}
              />
            </Pressable>
          </>
        ) : (
          <Text style={styles.selectionHint}>
            Tap a node to focus it · dimmed edges show what connects
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: {
    flexDirection: 'row',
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
  filterDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  filterText: {
    fontSize: 10.5,
    fontWeight: '600',
    color: theme.colors.onSurfaceVariant,
    opacity: 0.6,
  },
  filterTextActive: {
    opacity: 1,
    color: theme.colors.onSurface,
  },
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
  lane: {
    position: 'absolute',
    top: 18,
    bottom: 18,
    width: 100,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 254, 250, 0.45)',
  },
  edge: {
    position: 'absolute',
    height: 2,
    borderRadius: 1,
  },
  node: {
    position: 'absolute',
    width: NODE_WIDTH,
    height: NODE_HEIGHT,
    borderRadius: 12,
    paddingHorizontal: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    shadowColor: '#1F3226',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 1,
  },
  nodeDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  nodeLabel: {
    flex: 1,
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.onSurface,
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
  selectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    minHeight: 26,
  },
  selectionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  selectionText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  selectionHint: {
    fontSize: 11.5,
    color: theme.colors.onSurfaceVariant,
  },
});
