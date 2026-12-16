import React from 'react';
import { FontAwesome6, MaterialCommunityIcons } from '@expo/vector-icons';
import { getRelevantCategories } from '../services/allergenDatabase';

const foodIcons = new Map<string, keyof typeof MaterialCommunityIcons.glyphMap>([
  ['milk', 'bottle-soda-outline'],
  ['eggs', 'egg-outline'],
  ['peanuts', 'peanut-outline'],
  ['tree nuts', 'tree-outline'],
  ['soy', 'soy-sauce'],
  ['wheat', 'barley'],
  ['fish', 'fish'],
  ['sesame', 'seed-outline'],
  ['sulfites', 'flask-outline'],
  ['mustard', 'seed-outline'],
  ['celery', 'leaf'],
  ['lupin', 'sprout-outline'],
]);

export default function AllergenIcon({
  allergen,
  color,
  size = 18,
}: {
  allergen: string;
  color: string;
  size?: number;
}) {
  let category = allergen.trim().toLowerCase();
  if (category !== 'shellfish' && !foodIcons.has(category)) {
    const matches = getRelevantCategories([allergen]);
    if (matches.length === 1) category = matches[0]!.name.toLowerCase();
  }
  if (category === 'shellfish') {
    return (
      <FontAwesome6 name="shrimp" size={size} color={color} accessible={false} />
    );
  }
  return (
    <MaterialCommunityIcons
      name={foodIcons.get(category) ?? 'food-variant'}
      size={size}
      color={color}
      accessible={false}
    />
  );
}
