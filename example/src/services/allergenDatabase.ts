// Comprehensive Allergen Database for FoodSafe
// This database includes common allergens, scientific names, and ingredient variations

export interface AllergenCategory {
  name: string;
  keywords: string[];
  severity: 'high' | 'medium' | 'low';
  description: string;
}

export interface AllergenMatch {
  ingredient: string;
  allergen: string;
  category: string;
  confidence: number;
  severity: 'high' | 'medium' | 'low';
}

// Comprehensive allergen database
export const ALLERGEN_DATABASE: AllergenCategory[] = [
  {
    name: 'Milk',
    keywords: [
      'milk', 'lactose', 'casein', 'whey', 'dairy', 'cream', 'butter', 'cheese',
      'yogurt', 'curd', 'ghee', 'lactoglobulin', 'lactalbumin', 'milk protein',
      'milk solids', 'milk fat', 'milk sugar', 'lactose', 'galactose',
      'sodium caseinate', 'calcium caseinate', 'potassium caseinate',
      'milk derivative', 'milk product', 'milk ingredient'
    ],
      severity: 'high',
    description: 'Dairy products and milk derivatives'
  },
  {
    name: 'Eggs',
    keywords: [
      'egg', 'eggs', 'albumin', 'ovalbumin', 'lysozyme', 'egg white', 'egg yolk',
      'egg protein', 'egg solids', 'egg powder', 'dried egg', 'egg derivative',
      'egg product', 'egg ingredient', 'egg albumin', 'egg globulin',
      'egg lecithin', 'egg phospholipid', 'egg fat'
    ],
      severity: 'high',
    description: 'Eggs and egg derivatives'
  },
  {
      name: 'Peanuts',
    keywords: [
      'peanut', 'peanuts', 'arachis', 'groundnut', 'monkey nut', 'goober pea',
      'peanut butter', 'peanut oil', 'peanut protein', 'peanut flour',
      'peanut meal', 'peanut extract', 'peanut derivative', 'arachis hypogaea'
    ],
      severity: 'high',
    description: 'Peanuts and peanut products'
  },
  {
    name: 'Tree Nuts',
    keywords: [
      'almond', 'almonds', 'walnut', 'walnuts', 'cashew', 'cashews', 'pecan', 'pecans',
      'pistachio', 'pistachios', 'hazelnut', 'hazelnuts', 'brazil nut', 'brazil nuts',
      'macadamia', 'macadamias', 'pine nut', 'pine nuts', 'chestnut', 'chestnuts',
      'filbert', 'filberts', 'nut', 'nuts', 'tree nut', 'tree nuts',
      'nut oil', 'nut butter', 'nut flour', 'nut meal', 'nut protein',
      'almond oil', 'walnut oil', 'cashew oil', 'hazelnut oil'
    ],
      severity: 'high',
    description: 'Tree nuts and their derivatives'
  },
  {
      name: 'Soy',
    keywords: [
      'soy', 'soya', 'soybean', 'soybeans', 'soy protein', 'soy oil', 'soy flour',
      'soy lecithin', 'soy sauce', 'soy milk', 'soy isolate', 'soy concentrate',
      'soy derivative', 'soy product', 'soy ingredient', 'glycine max',
      'soybean oil', 'soybean protein', 'soybean flour', 'soybean meal'
    ],
      severity: 'high',
    description: 'Soybeans and soy products'
    },
  {
      name: 'Wheat',
    keywords: [
      'wheat', 'gluten', 'rye', 'barley', 'triticale', 'spelt', 'kamut', 'durum',
      'wheat flour', 'wheat protein', 'wheat gluten', 'wheat starch', 'wheat bran',
      'wheat germ', 'wheat oil', 'wheat derivative', 'wheat product',
      'gluten protein', 'gluten flour', 'gluten starch', 'gluten derivative',
      'rye flour', 'rye protein', 'barley flour', 'barley protein',
      'triticale flour', 'spelt flour', 'kamut flour', 'durum flour'
    ],
      severity: 'high',
    description: 'Wheat and gluten-containing grains'
  },
  {
      name: 'Fish',
    keywords: [
      'fish', 'tuna', 'salmon', 'cod', 'bass', 'trout', 'mackerel', 'sardine',
      'anchovy', 'herring', 'halibut', 'flounder', 'sole', 'perch', 'catfish',
      'tilapia', 'swordfish', 'marlin', 'shark', 'fish oil', 'fish protein',
      'fish derivative', 'fish product', 'fish ingredient', 'fish meal',
      'fish sauce', 'fish paste', 'fish extract'
    ],
      severity: 'high',
    description: 'Fish and fish products'
    },
  {
      name: 'Shellfish',
    keywords: [
      'shellfish', 'shrimp', 'crab', 'lobster', 'crayfish', 'prawn', 'prawns',
      'oyster', 'oysters', 'clam', 'clams', 'mussel', 'mussels', 'scallop',
      'scallops', 'squid', 'octopus', 'cuttlefish', 'abalone', 'conch',
      'shellfish oil', 'shellfish protein', 'shellfish derivative',
      'shellfish product', 'shellfish ingredient', 'crustacean', 'mollusk'
    ],
      severity: 'high',
    description: 'Shellfish and crustaceans'
    },
  {
      name: 'Sesame',
    keywords: [
      'sesame', 'sesame seed', 'sesame seeds', 'sesame oil', 'sesame protein',
      'sesame flour', 'sesame paste', 'tahini', 'sesame derivative',
      'sesame product', 'sesame ingredient', 'sesamum indicum'
    ],
      severity: 'high',
    description: 'Sesame seeds and products'
  },
  {
    name: 'Sulfites',
    keywords: [
      'sulfite', 'sulfites', 'sulphite', 'sulphites', 'sulfur dioxide',
      'sodium sulfite', 'potassium sulfite', 'calcium sulfite',
      'sodium bisulfite', 'potassium bisulfite', 'sodium metabisulfite',
      'potassium metabisulfite', 'sulfite derivative', 'sulfite preservative'
    ],
    severity: 'medium',
    description: 'Sulfite preservatives'
  },
  {
      name: 'Mustard',
    keywords: [
      'mustard', 'mustard seed', 'mustard seeds', 'mustard oil', 'mustard protein',
      'mustard flour', 'mustard derivative', 'mustard product', 'mustard ingredient',
      'sinapis alba', 'brassica juncea', 'brassica nigra'
    ],
      severity: 'medium',
    description: 'Mustard seeds and products'
    },
  {
      name: 'Celery',
    keywords: [
      'celery', 'celery seed', 'celery seeds', 'celery salt', 'celery extract',
      'celery derivative', 'celery product', 'celery ingredient', 'apium graveolens'
    ],
      severity: 'medium',
    description: 'Celery and celery products'
    },
  {
      name: 'Lupin',
    keywords: [
      'lupin', 'lupine', 'lupini', 'lupin flour', 'lupin protein', 'lupin derivative',
      'lupin product', 'lupin ingredient', 'lupinus', 'lupin seed', 'lupin seeds'
    ],
      severity: 'medium',
    description: 'Lupin beans and products'
  }
];

// FAST OCR Quality Assessment
function assessOCRQuality(text: string): number {
  const cleanText = text.toLowerCase().trim();
  
  // Skip very short text
  if (cleanText.length < 3) return 0;
  
  // Quick checks for obvious garbage
  if (cleanText.includes('http') || cleanText.includes('www')) return 0;
  if (cleanText.includes('bing') || cleanText.includes('search')) return 0;
  if (cleanText.includes('view') || cleanText.includes('detail')) return 0;
  if (cleanText.includes('image') || cleanText.includes('photo')) return 0;
  if (/\d{6,}/.test(cleanText)) return 0; // Long number sequences
  
  // Enhanced quality assessment
  const letterRatio = (cleanText.match(/[a-zA-Z]/g) || []).length / cleanText.length;
  if (letterRatio < 0.4) return 0; // Too many non-letters
  
  // Check for common food-related words (positive indicator)
  const foodWords = ['ingredient', 'contains', 'made', 'from', 'with', 'natural', 'organic'];
  const hasFoodWords = foodWords.some(word => cleanText.includes(word));
  
  // Check for common allergens (positive indicator)
  const allergenWords = ['milk', 'egg', 'nut', 'wheat', 'soy', 'fish', 'shellfish'];
  const hasAllergenWords = allergenWords.some(word => cleanText.includes(word));
  
  // Base quality score
  let quality = 0.8;
  
  // Boost for food-related content
  if (hasFoodWords) quality += 0.1;
  if (hasAllergenWords) quality += 0.1;
  
  // Penalty for very long text (likely OCR errors)
  if (cleanText.length > 50) quality *= 0.8;
  
  // Penalty for too many numbers
  const numberRatio = (cleanText.match(/\d/g) || []).length / cleanText.length;
  if (numberRatio > 0.3) quality *= 0.7;
  
  return Math.min(quality, 1.0);
}

// Text Preprocessing for Better Matching
function preprocessText(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s,.-]/g, ' ') // Remove special characters except commas, dots, hyphens
    .replace(/\s+/g, ' ') // Normalize spaces
    .trim();
}

function normalizeAllergyText(text: string): string {
  return preprocessText(text)
    .replace(/[,.()-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getCustomAllergies(userAllergies: string[]): string[] {
  return userAllergies
    .map((allergy) => allergy.trim())
    .filter((allergy) => {
      const normalized = normalizeAllergyText(allergy);
      return (
        normalized.length > 0 &&
        !ALLERGEN_DATABASE.some(
          (category) =>
            normalizeAllergyText(category.name) === normalized ||
            category.keywords.some(
              (keyword) => normalizeAllergyText(keyword) === normalized
            )
        )
      );
    });
}

function containsAllergyTerm(text: string, allergy: string): boolean {
  const normalizedText = normalizeAllergyText(text);
  const normalizedAllergy = normalizeAllergyText(allergy);

  return (
    normalizedAllergy.length > 0 &&
    ` ${normalizedText} `.includes(` ${normalizedAllergy} `)
  );
}

// FAST ingredient validation
function isValidIngredient(text: string): boolean {
  const cleanText = preprocessText(text);
  
  // Must be at least 3 characters
  if (cleanText.length < 3) return false;
  
  // Must contain at least some letters
  if (!/[a-zA-Z]/.test(cleanText)) return false;
  
  // Quick UI text check
  const uiTextPatterns = ['ingredients', 'contains', 'product', 'label', 'view', 'image'];
  return !uiTextPatterns.some(pattern => cleanText.includes(pattern.toLowerCase()));
}

// CONFIDENCE-BASED allergen detection function
export function detectAllergens(ingredients: string[], userAllergies: string[]): AllergenMatch[] {
  const matches: AllergenMatch[] = [];
  const userAllergiesLower = userAllergies.map(a => a.toLowerCase().trim());
  const customAllergies = getCustomAllergies(userAllergies);

  // If no user allergies, return empty array
  if (userAllergiesLower.length === 0) {
    return matches;
  }

  // Track processed ingredients to avoid duplicates
  const processedIngredients = new Set<string>();

  ingredients.forEach(ingredient => {
    // Step 1: OCR Quality Assessment
    const ocrQuality = assessOCRQuality(ingredient);
    if (ocrQuality < 0.3) {
      console.log(`🚫 Skipping low-quality OCR text: "${ingredient}" (quality: ${ocrQuality})`);
      return;
    }
    
    // Step 2: Ingredient Validation
    if (!isValidIngredient(ingredient)) {
      console.log(`🚫 Skipping invalid ingredient: "${ingredient}"`);
      return;
    }
    
    const ingredientLower = preprocessText(ingredient);
    
    // Skip if we've already processed this ingredient
    if (processedIngredients.has(ingredientLower)) {
      console.log(`🚫 Skipping duplicate ingredient: "${ingredient}"`);
      return;
    }
    processedIngredients.add(ingredientLower);
    
    console.log(`✅ Processing ingredient: "${ingredient}" (quality: ${ocrQuality})`);
    
    ALLERGEN_DATABASE.forEach(category => {
      // Step 3: Check if user is allergic to this category
      const isUserAllergic = userAllergiesLower.some(userAllergy => {
        // Exact match with category name
        if (category.name.toLowerCase() === userAllergy) return true;
        
        // Check if user allergy matches any category keywords
        return category.keywords.some(keyword => {
          const keywordLower = keyword.toLowerCase();
          return keywordLower === userAllergy || userAllergy === keywordLower;
        });
      });

      if (!isUserAllergic) return; // Skip if user is not allergic to this category

      // Step 4: PRECISE MATCHING with enhanced confidence scoring
      let bestMatch = null;
      let highestConfidence = 0;
      
      category.keywords.forEach(keyword => {
        const keywordLower = keyword.toLowerCase();
        
        // Calculate match confidence with enhanced scoring
        let confidence = 0;
        
        // 1. Exact match (highest confidence)
        if (ingredientLower === keywordLower) {
          confidence = 0.95;
        }
        // 2. Word boundary match (very high confidence)
        else if (ingredientLower.includes(` ${keywordLower} `) || 
                 ingredientLower.startsWith(`${keywordLower} `) || 
                 ingredientLower.endsWith(` ${keywordLower}`)) {
          confidence = 0.9;
        }
        // 3. Comma-separated list match (high confidence)
        else if (ingredientLower.includes(`, ${keywordLower}`) || 
                 ingredientLower.includes(`${keywordLower},`)) {
          confidence = 0.85;
        }
        // 4. Hyphenated compound match (medium-high confidence)
        else if (ingredientLower.includes(`-${keywordLower}`) || 
                 ingredientLower.includes(`${keywordLower}-`)) {
          confidence = 0.8;
        }
        // 5. Parentheses match (medium confidence)
        else if (ingredientLower.includes(`(${keywordLower})`) || 
                 ingredientLower.includes(`${keywordLower})`)) {
          confidence = 0.75;
        }
        // 6. Partial word match (lower confidence, but still valid)
        else if (ingredientLower.includes(keywordLower) && keywordLower.length > 3) {
          // Only allow partial matches for longer keywords to reduce false positives
          confidence = 0.6;
        }
        
        // Apply OCR quality penalty
        confidence *= ocrQuality;
        
        // Additional confidence boost for exact category name matches
        if (category.name.toLowerCase() === keywordLower) {
          confidence += 0.05; // Small boost for exact category matches
        }
        
        // Ensure confidence doesn't exceed 1.0
        confidence = Math.min(confidence, 1.0);
        
        if (confidence > highestConfidence && confidence > 0.6) {
          highestConfidence = confidence;
          bestMatch = keyword;
        }
      });

      if (bestMatch && highestConfidence > 0.6) {
        console.log(`🎯 High-confidence match: "${ingredient}" → ${category.name} (${highestConfidence})`);
        matches.push({
          ingredient: ingredient,
          allergen: category.name,
          category: category.name,
          confidence: highestConfidence,
          severity: category.severity
        });
      }
    });

    customAllergies.forEach((allergy) => {
      if (!containsAllergyTerm(ingredient, allergy)) return;

      matches.push({
        ingredient,
        allergen: allergy,
        category: 'Custom',
        confidence:
          (normalizeAllergyText(ingredient) === normalizeAllergyText(allergy)
            ? 0.98
            : 0.9) * ocrQuality,
        severity: 'high',
      });
    });
  });

  // Sort matches by confidence (highest first) and return only the best matches
  return matches
    .sort((a, b) => b.confidence - a.confidence)
    .slice(0, 3); // Limit to top 3 matches to prevent overwhelming the user
}

// PRECISE function to check if a single ingredient is allergenic
export function isAllergenic(ingredient: string, userAllergies: string[]): boolean {
  const userAllergiesLower = userAllergies.map(a => a.toLowerCase().trim());
  const ingredientLower = preprocessText(ingredient);

  if (userAllergiesLower.length === 0 || !isValidIngredient(ingredient)) return false;

  const ocrQuality = assessOCRQuality(ingredient);
  if (ocrQuality < 0.3) return false;

  const matchesKnownAllergen = ALLERGEN_DATABASE.some(category => {
    // Check if user is allergic to this category
    const isUserAllergic = userAllergiesLower.some(userAllergy => {
      if (category.name.toLowerCase() === userAllergy) return true;
      return category.keywords.some(keyword => {
        const keywordLower = keyword.toLowerCase();
        return keywordLower === userAllergy || userAllergy === keywordLower;
      });
    });

    if (!isUserAllergic) return false;

    // Check if ingredient contains this allergen with precise matching
    return category.keywords.some(keyword => {
      const keywordLower = keyword.toLowerCase();
      
      // Only exact and word boundary matches
      if (ingredientLower === keywordLower) return true;
      if (ingredientLower.includes(` ${keywordLower} `) || 
          ingredientLower.startsWith(`${keywordLower} `) || 
          ingredientLower.endsWith(` ${keywordLower}`)) return true;
      if (ingredientLower.includes(`, ${keywordLower}`) || 
          ingredientLower.includes(`${keywordLower},`)) return true;
      
      return false;
    });
  });

  return (
    matchesKnownAllergen ||
    getCustomAllergies(userAllergies).some((allergy) =>
      containsAllergyTerm(ingredient, allergy)
    )
  );
}

// Get allergen categories for user allergies
export function getRelevantCategories(userAllergies: string[]): AllergenCategory[] {
  const userAllergiesLower = userAllergies.map(a => a.toLowerCase().trim());
  
  return ALLERGEN_DATABASE.filter(category => {
    return userAllergiesLower.some(userAllergy => {
      if (category.name.toLowerCase() === userAllergy) return true;
      return category.keywords.some(keyword => {
        const keywordLower = keyword.toLowerCase();
        return keywordLower === userAllergy || userAllergy === keywordLower;
      });
    });
  });
} 