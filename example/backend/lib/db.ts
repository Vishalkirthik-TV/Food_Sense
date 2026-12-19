import { MongoClient, type Collection, type Db, type ObjectId } from 'mongodb';

export type UserDocument = {
  email: string;
  /** Current password field (bcrypt hash). */
  passwordHash?: string;
  /** Legacy field used by the old Foodsafe app (bcrypt hash). */
  password?: string;
  firstName: string;
  lastName: string;
  allergies?: Array<{ name: string; severity?: string } | string>;
  emergencyContacts?: Array<{
    name: string;
    phone: string;
    relationship: string;
  }>;
  profileDetails?: {
    age?: string;
    gender?: string;
    bloodGroup?: string;
  };
  preferences?: {
    notifications?: boolean;
    language?: string;
  };
  createdAt: Date;
  lastLogin: Date;
};

let cachedClient: MongoClient | null = null;
let cachedDb: Db | null = null;
let indexPromise: Promise<string | null> | null = null;
let contributionsIndexPromise: Promise<string | null> | null = null;
let reportsIndexPromise: Promise<unknown> | null = null;
let alternativesIndexPromise: Promise<unknown> | null = null;
let safePlacesIndexPromise: Promise<unknown> | null = null;
let communityProfilesIndexPromise: Promise<unknown> | null = null;
let scanRecordsIndexPromise: Promise<unknown> | null = null;

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('MONGODB_URI is not configured on the server.');
  }

  if (cachedDb) return cachedDb;

  if (!cachedClient) {
    cachedClient = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 8000,
    });
    await cachedClient.connect();
  }

  cachedDb = cachedClient.db(process.env.MONGODB_DB?.trim() || 'FoodSense');
  return cachedDb;
}

export async function getUsersCollection(): Promise<Collection<UserDocument>> {
  const db = await getDb();
  const users = db.collection<UserDocument>('users');

  // Ensure the unique email index exists once per server instance.
  if (!indexPromise) {
    indexPromise = users
      .createIndex({ email: 1 }, { unique: true })
      .catch((error) => {
        indexPromise = null;
        console.error('Failed to ensure users email index:', error);
        return null;
      });
  }
  await indexPromise;

  return users;
}

export type ContributionType = 'reaction' | 'correction';

export type ContributionDocument = {
  /** Owner of the contribution (only they can edit or delete it). */
  userId: ObjectId;
  authorName: string;
  type: ContributionType;
  product: string;
  ingredient?: string;
  allergen: string;
  reaction?: string;
  severity?: 'mild' | 'moderate' | 'severe';
  notes?: string;
  source?: string;
  /** For corrections: the contribution being corrected. */
  targetId?: ObjectId;
  /** Users who confirmed this report. */
  corroborations: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
};

export async function getContributionsCollection(): Promise<
  Collection<ContributionDocument>
> {
  const db = await getDb();
  const contributions = db.collection<ContributionDocument>(
    'foodIntelligenceContributions'
  );

  if (!contributionsIndexPromise) {
    contributionsIndexPromise = contributions
      .createIndex({ createdAt: -1 })
      .catch((error) => {
        contributionsIndexPromise = null;
        console.error('Failed to ensure contributions index:', error);
        return null;
      });
  }
  await contributionsIndexPromise;

  return contributions;
}

export type StoredReportDocument = {
  userId: ObjectId;
  /** Local scan id from the mobile app. */
  scanId: string;
  product?: string;
  barcode?: string;
  report: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
};

export async function getStoredReportsCollection(): Promise<
  Collection<StoredReportDocument>
> {
  const db = await getDb();
  const reports = db.collection<StoredReportDocument>('detailedReports');

  if (!reportsIndexPromise) {
    reportsIndexPromise = Promise.all([
      reports.createIndex({ userId: 1, scanId: 1 }, { unique: true }),
      reports.createIndex({ userId: 1, updatedAt: -1 }),
    ]).catch((error) => {
      reportsIndexPromise = null;
      console.error('Failed to ensure detailed report indexes:', error);
      return null;
    });
  }
  await reportsIndexPromise;

  return reports;
}

export type StoredAlternativeProduct = {
  name: string;
  brand?: string;
  reason: string;
  url: string;
  sourceLabel: string;
};

export type StoredAlternativesDocument = {
  userId: ObjectId;
  /** Local scan id from the mobile app. */
  scanId: string;
  product?: string;
  barcode?: string;
  alternatives: StoredAlternativeProduct[];
  /** Where the links came from, e.g. firecrawl or openfoodfacts. */
  source?: string;
  createdAt: Date;
  updatedAt: Date;
};

export async function getStoredAlternativesCollection(): Promise<
  Collection<StoredAlternativesDocument>
> {
  const db = await getDb();
  const alternatives =
    db.collection<StoredAlternativesDocument>('alternativeProducts');

  if (!alternativesIndexPromise) {
    alternativesIndexPromise = Promise.all([
      alternatives.createIndex({ userId: 1, scanId: 1 }, { unique: true }),
      alternatives.createIndex({ userId: 1, updatedAt: -1 }),
    ]).catch((error) => {
      alternativesIndexPromise = null;
      console.error('Failed to ensure alternative product indexes:', error);
      return null;
    });
  }
  await alternativesIndexPromise;

  return alternatives;
}

export type SafePlaceSource = {
  label: string;
  url: string;
};

export type SafePlaceDocument = {
  name: string;
  area: string;
  /** Full street address used for map links. */
  address?: string;
  cuisine?: string;
  /** Allergens the place has been reported to serve without. */
  allergenFreeOptions: string[];
  notes?: string;
  /** Menu / official page / article backing the entry. */
  sources: SafePlaceSource[];
  createdBy: ObjectId;
  authorName: string;
  /** Users who confirmed the place handled their allergies well. */
  corroborations: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
};

export async function getSafePlacesCollection(): Promise<
  Collection<SafePlaceDocument>
> {
  const db = await getDb();
  const places = db.collection<SafePlaceDocument>('safePlaces');

  if (!safePlacesIndexPromise) {
    safePlacesIndexPromise = places
      .createIndex({ createdAt: -1 })
      .catch((error) => {
        safePlacesIndexPromise = null;
        console.error('Failed to ensure safe places index:', error);
        return null;
      });
  }
  await safePlacesIndexPromise;

  return places;
}

export type CommunityProfileDocument = {
  userId: ObjectId;
  displayName: string;
  /** Small square avatar as a data URL (stored in MongoDB). */
  avatarDataUrl?: string;
  /** Allergens this user reports for the community graph. */
  allergens: string[];
  createdAt: Date;
  updatedAt: Date;
};

export async function getCommunityProfilesCollection(): Promise<
  Collection<CommunityProfileDocument>
> {
  const db = await getDb();
  const profiles = db.collection<CommunityProfileDocument>(
    'communityProfiles'
  );

  if (!communityProfilesIndexPromise) {
    communityProfilesIndexPromise = Promise.all([
      profiles.createIndex({ userId: 1 }, { unique: true }),
      profiles.createIndex({ updatedAt: -1 }),
    ]).catch((error) => {
      communityProfilesIndexPromise = null;
      console.error('Failed to ensure community profile indexes:', error);
      return null;
    });
  }
  await communityProfilesIndexPromise;

  return profiles;
}

export type ScanRecordDocument = {
  userId: ObjectId;
  /** Local scan id from the mobile app. */
  scanId: string;
  type: 'ingredients' | 'barcode' | 'food';
  product?: string;
  brand?: string;
  barcode?: string;
  riskLevel: 'high' | 'medium' | 'low' | 'unknown';
  /** Allergens matching the user's profile. */
  allergens: string[];
  /** Every allergen declared by the product/dish. */
  productAllergens: string[];
  ingredients: string[];
  preview?: string;
  timestamp: number;
  createdAt: Date;
  updatedAt: Date;
};

export async function getScanRecordsCollection(): Promise<
  Collection<ScanRecordDocument>
> {
  const db = await getDb();
  const scans = db.collection<ScanRecordDocument>('scanRecords');

  if (!scanRecordsIndexPromise) {
    scanRecordsIndexPromise = Promise.all([
      scans.createIndex({ userId: 1, scanId: 1 }, { unique: true }),
      scans.createIndex({ allergens: 1 }),
      scans.createIndex({ productAllergens: 1 }),
      scans.createIndex({ updatedAt: -1 }),
    ]).catch((error) => {
      scanRecordsIndexPromise = null;
      console.error('Failed to ensure scan record indexes:', error);
      return null;
    });
  }
  await scanRecordsIndexPromise;

  return scans;
}
