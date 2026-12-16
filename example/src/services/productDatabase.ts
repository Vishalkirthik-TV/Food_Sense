// Product Database Service using Open Food Facts API
// Open Food Facts is a free, open-source database with comprehensive allergen information

export interface ProductInfo {
  name: string;
  allergens: string[];
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  ingredients?: string[];
  nutritionGrade?: string;
  imageUrl?: string;
  brand?: string;
  source?: string;
}

export interface OpenFoodFactsResponse {
  status: number;
  product?: {
    product_name?: string;
    brands?: string;
    allergens_tags?: string[];
    allergens_hierarchy?: string[];
    ingredients_text?: string;
    nutrition_grade_fr?: string;
    image_front_url?: string;
    generic_name?: string;
  };
  status_verbose?: string;
}

export class BarcodeConnectionError extends Error {
  constructor() {
    super('Could not connect to Open Food Facts');
  }
}

class ProductDatabaseService {
  private readonly OPENFOODFACTS_BASE_URL =
    'https://world.openfoodfacts.org/api/v0/product';
  private readonly OPENFOODFACTS_SEARCH_URL =
    'https://world.openfoodfacts.org/cgi/search.pl';

  /**
   * Lookup product by barcode using Open Food Facts
   */
  async lookupProductByBarcode(barcode: string): Promise<ProductInfo> {
    const response = await this.fetchLookup(
      `${this.OPENFOODFACTS_BASE_URL}/${encodeURIComponent(barcode)}.json`
    );

    if (response.ok) {
      const data: OpenFoodFactsResponse = await response.json();
      if (data.status === 1 && data.product) {
        return {
          ...this.parseProductData(data.product, barcode),
          source: 'Open Food Facts',
        };
      }
      if (data.status !== 0) {
        throw new Error('Unexpected Open Food Facts product response');
      }
    } else if (response.status !== 404) {
      throw new Error(`Product lookup returned HTTP ${response.status}`);
    }

    const searchUrl = `${this.OPENFOODFACTS_SEARCH_URL}?search_terms=${encodeURIComponent(barcode)}&search_simple=1&action=process&json=1`;
    const searchResponse = await this.fetchLookup(searchUrl);
    if (!searchResponse.ok) {
      throw new Error(`Product search returned HTTP ${searchResponse.status}`);
    }
    const searchData = await searchResponse.json();
    if (!Array.isArray(searchData.products)) {
      throw new Error('Unexpected Open Food Facts search response');
    }
    if (searchData.products.length > 0) {
      return {
        ...this.parseProductData(searchData.products[0], barcode),
        source: 'Open Food Facts',
      };
    }

    return this.getUnknownProduct(barcode);
  }

  private async fetchLookup(url: string): Promise<Response> {
    try {
      return await fetch(url);
    } catch {
      throw new BarcodeConnectionError();
    }
  }

  /**
   * Parse Open Food Facts product data into our format
   */
  private parseProductData(product: any, barcode: string): ProductInfo {
    const productName =
      product.product_name || product.generic_name || 'Unknown Product';
    const brand = product.brands || 'Unknown Brand';

    const allergens = this.extractAllergens(product);
    const riskLevel = this.calculateRiskLevel(allergens);

    const ingredients = product.ingredients_text
      ? this.parseIngredients(product.ingredients_text)
      : [];

    return {
      name: productName,
      brand: brand,
      allergens: allergens,
      riskLevel: riskLevel,
      ingredients: ingredients,
      nutritionGrade: product.nutrition_grade_fr,
      imageUrl: product.image_front_url,
    };
  }

  /**
   * Extract allergens from product data
   */
  private extractAllergens(product: any): string[] {
    const allergens: string[] = [];

    if (product.allergens_tags && Array.isArray(product.allergens_tags)) {
      product.allergens_tags.forEach((tag: string) => {
        const allergen = this.parseAllergenTag(tag);
        if (allergen) allergens.push(allergen);
      });
    }

    if (product.allergens_hierarchy && Array.isArray(product.allergens_hierarchy)) {
      product.allergens_hierarchy.forEach((tag: string) => {
        const allergen = this.parseAllergenTag(tag);
        if (allergen && !allergens.includes(allergen)) {
          allergens.push(allergen);
        }
      });
    }

    if (product.ingredients_text) {
      const ingredientAllergens = this.extractAllergensFromIngredients(
        product.ingredients_text
      );
      ingredientAllergens.forEach((allergen) => {
        if (!allergens.includes(allergen)) {
          allergens.push(allergen);
        }
      });
    }

    return allergens;
  }

  /**
   * Parse allergen tag from Open Food Facts format ("en:milk" → "milk")
   */
  private parseAllergenTag(tag: string): string | null {
    const allergenMap: { [key: string]: string } = {
      'en:milk': 'milk',
      'en:milk-proteins': 'milk',
      'en:eggs': 'eggs',
      'en:peanuts': 'peanuts',
      'en:tree-nuts': 'tree nuts',
      'en:soybeans': 'soy',
      'en:soy': 'soy',
      'en:wheat': 'wheat',
      'en:fish': 'fish',
      'en:crustaceans': 'shellfish',
      'en:molluscs': 'shellfish',
      'en:shellfish': 'shellfish',
      'en:sesame-seeds': 'sesame',
      'en:sesame': 'sesame',
      'en:sulfites': 'sulfites',
      'en:sulphites': 'sulfites',
      'en:mustard': 'mustard',
      'en:celery': 'celery',
      'en:lupin': 'lupin',
      'en:gluten': 'gluten',
      'en:lactose': 'lactose',
      'en:casein': 'casein',
      'en:whey': 'whey',
      'en:almonds': 'almonds',
      'en:walnuts': 'walnuts',
      'en:cashew-nuts': 'cashews',
      'en:cashews': 'cashews',
      'en:pistachios': 'pistachios',
      'en:hazelnuts': 'hazelnuts',
      'en:brazil-nuts': 'brazil nuts',
      'en:macadamia-nuts': 'macadamia nuts',
      'en:pecans': 'pecans',
      'en:pine-nuts': 'pine nuts',
      'en:chestnuts': 'chestnuts',
    };

    return allergenMap[tag] || null;
  }

  /**
   * Extract allergens from ingredients text
   */
  private extractAllergensFromIngredients(ingredientsText: string): string[] {
    const allergens: string[] = [];
    const text = ingredientsText.toLowerCase();

    const allergenKeywords = [
      'milk', 'lactose', 'casein', 'whey', 'dairy',
      'egg', 'eggs', 'albumin',
      'peanut', 'peanuts', 'arachis',
      'almond', 'walnut', 'cashew', 'pecan', 'pistachio', 'hazelnut',
      'brazil nut', 'macadamia', 'pine nut', 'chestnut',
      'soy', 'soya', 'soybean',
      'wheat', 'gluten', 'rye', 'barley',
      'fish', 'tuna', 'salmon', 'cod',
      'shrimp', 'crab', 'lobster', 'oyster', 'clam', 'mussel', 'scallop',
      'sesame', 'sesame seed',
      'sulfite', 'sulphite',
      'mustard', 'mustard seed',
      'celery', 'celery seed',
      'lupin', 'lupine',
    ];

    allergenKeywords.forEach((keyword) => {
      if (text.includes(keyword) && !allergens.includes(keyword)) {
        allergens.push(keyword);
      }
    });

    return allergens;
  }

  /**
   * Parse ingredients text into array
   */
  private parseIngredients(ingredientsText: string): string[] {
    return ingredientsText
      .split(/[,;()]\s*|\n|\.\s*|\s*and\s*|\s*contains\s*/i)
      .map((item) => item.trim())
      .filter((item) => item.length > 2)
      .filter((item) => !item.includes('http') && !item.includes('www'));
  }

  /**
   * Calculate risk level based on allergens
   */
  private calculateRiskLevel(allergens: string[]): 'high' | 'medium' | 'low' {
    if (allergens.length === 0) return 'low';
    if (allergens.length >= 3) return 'high';
    return 'medium';
  }

  /**
   * Get unknown product response
   */
  private getUnknownProduct(barcode: string): ProductInfo {
    return {
      name: 'Product Not Found',
      brand: 'Unknown',
      allergens: [],
      riskLevel: 'unknown',
      ingredients: [],
    };
  }

  /**
   * Check if user is allergic to product allergens
   */
  checkUserAllergies(
    productAllergens: string[],
    userAllergies: string[]
  ): {
    hasAllergens: boolean;
    matchingAllergens: string[];
    riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  } {
    const userAllergiesLower = userAllergies.map((a) => a.toLowerCase().trim());
    const productAllergensLower = productAllergens.map((a) =>
      a.toLowerCase().trim()
    );

    // Enhanced matching with comprehensive allergen mapping
    const allergenMappings: { [key: string]: string[] } = {
      milk: ['milk', 'dairy', 'lactose', 'casein', 'whey', 'butter', 'cream', 'cheese'],
      eggs: ['egg', 'eggs', 'albumin', 'ovalbumin', 'lysozyme'],
      peanuts: ['peanut', 'peanuts', 'arachis', 'groundnut'],
      'tree nuts': [
        'almond', 'almonds', 'walnut', 'walnuts', 'cashew', 'cashews',
        'pecan', 'pecans', 'pistachio', 'pistachios', 'hazelnut', 'hazelnuts',
        'macadamia', 'brazil nut', 'brazil nuts',
      ],
      soy: ['soy', 'soya', 'soybean', 'soybeans', 'tofu', 'edamame'],
      wheat: ['wheat', 'gluten', 'rye', 'barley', 'triticale', 'spelt', 'kamut'],
      fish: ['fish', 'tuna', 'salmon', 'cod', 'bass', 'mackerel', 'sardine', 'anchovy'],
      shellfish: ['shellfish', 'shrimp', 'crab', 'lobster', 'mollusk', 'oyster', 'clam', 'mussel', 'scallop'],
      sesame: ['sesame', 'sesame seed', 'sesame seeds', 'tahini'],
      sulfites: ['sulfite', 'sulfites', 'sulphite', 'sulphites'],
      mustard: ['mustard', 'mustard seed', 'mustard seeds'],
      celery: ['celery', 'celery seed', 'celery seeds'],
      lupin: ['lupin', 'lupine', 'lupini'],
      gluten: ['gluten', 'wheat', 'barley', 'rye'],
    };

    const matchingAllergens: string[] = [];

    userAllergiesLower.forEach((userAllergy) => {
      const allergyVariations = allergenMappings[userAllergy] || [userAllergy];

      const matches = productAllergensLower.filter((productAllergen) => {
        return allergyVariations.some((variation) => {
          if (productAllergen === variation) return true;
          if (productAllergen.includes(variation) || variation.includes(productAllergen)) {
            return true;
          }
          const words = productAllergen.split(/[\s,;()]+/);
          return words.some((word) => word === variation || word.includes(variation));
        });
      });

      if (matches.length > 0) {
        const originalMatches = productAllergens.filter((allergen) =>
          matches.includes(allergen.toLowerCase().trim())
        );
        matchingAllergens.push(...originalMatches);
      }
    });

    const uniqueMatchingAllergens = [...new Set(matchingAllergens)];
    const hasAllergens = uniqueMatchingAllergens.length > 0;
    const riskLevel = hasAllergens
      ? 'high'
      : productAllergens.length > 0
        ? 'medium'
        : 'low';

    return {
      hasAllergens,
      matchingAllergens: uniqueMatchingAllergens,
      riskLevel,
    };
  }
}

export default new ProductDatabaseService();
