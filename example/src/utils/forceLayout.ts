export type ForcePerson = {
  id: string;
  allergens: string[];
};

export type ForceLayoutInput = {
  width: number;
  height: number;
  people: ForcePerson[];
  allergens: string[];
  meId: string | null;
  meRadius: number;
  personRadius: number;
  padding: number;
};

export type ForceLayoutResult = {
  positions: Record<string, { x: number; y: number }>;
  /** How many people report each allergen (allergen key is lowercase). */
  allergenCounts: Record<string, number>;
};

type SimNode = {
  id: string;
  kind: 'person' | 'allergen';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  anchor: number;
};

function jitter(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index++) {
    hash = (hash * 31 + id.charCodeAt(index)) | 0;
  }
  return (Math.abs(hash % 1000) / 1000) * 2 - 1;
}

/**
 * Small deterministic force simulation (no random, no dependencies) that
 * produces an uneven hub-and-spoke network instead of a symmetric ring.
 */
export function computeForceLayout(input: ForceLayoutInput): ForceLayoutResult {
  const { width, height, people, allergens, meId } = input;
  const centerX = width / 2;
  const centerY = height / 2;

  const nodes: SimNode[] = [];
  const indexById = new Map<string, number>();

  people.forEach((person, index) => {
    const isMe = person.id === meId;
    const angle =
      (index / Math.max(1, people.length)) * Math.PI * 2 +
      jitter(person.id) * 0.7;
    const radius = isMe ? 0 : 105 + jitter(person.id) * 38;
    indexById.set(`person:${person.id}`, nodes.length);
    nodes.push({
      id: `person:${person.id}`,
      kind: 'person',
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      radius: isMe ? input.meRadius : input.personRadius,
      anchor: isMe ? 0.13 : 0.025,
    });
  });

  const allergenCounts: Record<string, number> = {};
  allergens.forEach((name, index) => {
    const key = name.toLowerCase();
    const angle =
      (index / Math.max(1, allergens.length)) * Math.PI * 2 +
      0.9 +
      jitter(name) * 0.8;
    const radius = 55 + Math.abs(jitter(name)) * 70;
    indexById.set(`allergen:${key}`, nodes.length);
    nodes.push({
      id: `allergen:${key}`,
      kind: 'allergen',
      x: centerX + Math.cos(angle) * radius,
      y: centerY + Math.sin(angle) * radius,
      vx: 0,
      vy: 0,
      radius: 18,
      anchor: 0.018,
    });
    allergenCounts[key] = 0;
  });

  const springs: Array<{ a: number; b: number; length: number; k: number }> =
    [];
  const personIndexes: number[] = [];

  people.forEach((person) => {
    const personIndex = indexById.get(`person:${person.id}`);
    if (personIndex === undefined) return;
    personIndexes.push(personIndex);
    for (const allergen of person.allergens) {
      const key = allergen.toLowerCase();
      const allergenIndex = indexById.get(`allergen:${key}`);
      if (allergenIndex === undefined) continue;
      allergenCounts[key] = (allergenCounts[key] || 0) + 1;
      springs.push({ a: personIndex, b: allergenIndex, length: 72, k: 0.035 });
    }
  });

  // A very soft mesh keeps everyone in one connected picture without
  // collapsing the clusters into a circle.
  for (let i = 0; i < personIndexes.length; i++) {
    for (let j = i + 1; j < personIndexes.length; j++) {
      springs.push({
        a: personIndexes[i]!,
        b: personIndexes[j]!,
        length: 210,
        k: 0.0022,
      });
    }
  }

  const iterations = 280;
  for (let iteration = 0; iteration < iterations; iteration++) {
    // Repulsion + collision.
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        const a = nodes[i]!;
        const b = nodes[j]!;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distance = Math.hypot(dx, dy);
        if (distance < 0.01) {
          dx = jitter(a.id + b.id) || 0.5;
          dy = jitter(b.id + a.id) || 0.5;
          distance = Math.hypot(dx, dy);
        }
        const ux = dx / distance;
        const uy = dy / distance;
        const repulsion =
          a.kind === 'person' && b.kind === 'person' ? 8500 : 5000;
        const force = repulsion / (distance * distance);
        a.vx -= ux * force;
        a.vy -= uy * force;
        b.vx += ux * force;
        b.vy += uy * force;

        const minDistance = a.radius + b.radius + 8;
        if (distance < minDistance) {
          const push = (minDistance - distance) * 0.3;
          a.vx -= ux * push;
          a.vy -= uy * push;
          b.vx += ux * push;
          b.vy += uy * push;
        }
      }
    }

    // Springs.
    for (const spring of springs) {
      const a = nodes[spring.a]!;
      const b = nodes[spring.b]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const distance = Math.max(0.01, Math.hypot(dx, dy));
      const force = (distance - spring.length) * spring.k;
      const ux = dx / distance;
      const uy = dy / distance;
      a.vx += ux * force;
      a.vy += uy * force;
      b.vx -= ux * force;
      b.vy -= uy * force;
    }

    // Gravity, damping and integration.
    for (const node of nodes) {
      node.vx += (centerX - node.x) * node.anchor;
      node.vy += (centerY - node.y) * node.anchor;
      node.vx *= 0.82;
      node.vy *= 0.82;
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > 12) {
        node.vx = (node.vx / speed) * 12;
        node.vy = (node.vy / speed) * 12;
      }
      node.x += node.vx;
      node.y += node.vy;
    }
  }

  // Fit the settled graph into the canvas with room for labels.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const node of nodes) {
    minX = Math.min(minX, node.x - node.radius);
    minY = Math.min(minY, node.y - node.radius);
    maxX = Math.max(maxX, node.x + node.radius);
    maxY = Math.max(maxY, node.y + node.radius + 12);
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const availableWidth = width - input.padding * 2;
  const availableHeight = height - input.padding * 2;
  const fit = Math.min(availableWidth / spanX, availableHeight / spanY, 1.35);
  const offsetX = input.padding + (availableWidth - spanX * fit) / 2 - minX * fit;
  const offsetY =
    input.padding + (availableHeight - spanY * fit) / 2 - minY * fit;

  const positions: Record<string, { x: number; y: number }> = {};
  for (const node of nodes) {
    positions[node.id] = {
      x: node.x * fit + offsetX,
      y: node.y * fit + offsetY,
    };
  }

  return { positions, allergenCounts };
}
