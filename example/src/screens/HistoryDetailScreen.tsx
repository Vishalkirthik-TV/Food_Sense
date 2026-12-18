import React from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import AllergenIcon from '../components/AllergenIcon';
import BarcodeRecommendations from '../components/BarcodeRecommendations';
import DetailedReportSection from '../components/DetailedReportSection';
import {
  useAppData,
  type ManufacturerCallRecord,
  type ScanRecord,
} from '../context/AppContext';
import { isAllergenic } from '../services/allergenDatabase';
import {
  generateTranscriptSummary,
  isValidE164,
  isValidEmail,
  lookupManufacturerPhone,
  normalizePhoneInput,
  openEmailComposerFallback,
  sendManufacturerEmail,
  startManufacturerCall,
} from '../services/manufacturerCallService';
import { theme } from '../theme/theme';
import {
  buildEmergencyMessage,
  sendEmergencySms,
} from '../services/emergencyMessageService';
import type {
  HistoryStackParamList,
  RootStackParamList,
} from '../navigation/types';
import ConfirmationModal from './ConfirmationModal';

type Props = NativeStackScreenProps<HistoryStackParamList, 'HistoryDetail'>;

function ScanArtwork({ record }: { record: ScanRecord }) {
  const [failed, setFailed] = React.useState(false);
  const uri =
    record.capturedImageUri ||
    (record.type === 'barcode' ? record.productImageUrl : undefined);
  const showPhoto =
    !!uri && /^(https?:\/\/|file:\/\/|content:\/\/|data:image\/)/i.test(uri) && !failed;

  return (
    <View style={[styles.artwork, showPhoto && styles.artworkWithPhoto]}>
      {showPhoto ? (
        <Image
          source={{ uri }}
          style={styles.productImage}
          resizeMode="cover"
          accessible={false}
          onError={() => setFailed(true)}
        />
      ) : (
        <Ionicons
          name={
            record.type === 'barcode' ? 'cube-outline' : 'document-text-outline'
          }
          size={34}
          color={theme.colors.primary}
          accessible={false}
        />
      )}
    </View>
  );
}

type RiskInfo = {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  background: string;
  title: string;
  subtitle: string;
};

function getRiskInfo(record: ScanRecord): RiskInfo {
  switch (record.riskLevel) {
    case 'high':
      return {
        icon: 'alert-circle',
        color: theme.colors.error,
        background: theme.colors.errorContainer,
        title: 'HIGH RISK',
        subtitle:
          record.type === 'ingredients'
            ? 'This label contains allergens you have configured.'
            : 'This product contains allergens you have configured.',
      };
    case 'medium':
      return {
        icon: 'warning',
        color: theme.colors.tertiary,
        background: theme.colors.tertiaryContainer,
        title: 'MODERATE RISK',
        subtitle:
          record.type === 'ingredients'
            ? 'Allergens matching your profile were found at a lower severity — double-check the label.'
            : 'This product contains allergens, but none of the ones you configured.',
      };
    case 'low':
      return {
        icon: 'checkmark-circle',
        color: theme.colors.primary,
        background: theme.colors.primaryContainer,
        title: 'SAFE',
        subtitle: 'None of your configured allergens were detected.',
      };
    default:
      return {
        icon: 'help-circle',
        color: theme.colors.onSurfaceVariant,
        background: theme.colors.surfaceContainer,
        title: 'NOT FOUND',
        subtitle: 'This product could not be found in the database.',
      };
  }
}

const AMBIGUOUS_INGREDIENT_RE =
  /\b(natural flavou?rs?|artificial flavou?rs?|flavou?rings?|spices?|seasonings?|vegetable oil|lecithin|emulsifier|modified .*starch|starch|mono-?\s*and\s*diglycerides|hydroly[sz]ed|caramel colou?r|processing aid|whey|casein|gelatin)\b/i;

type IngredientStatus = 'flagged' | 'verify' | 'clear';

type ClassifiedIngredient = {
  name: string;
  status: IngredientStatus;
};

type IngredientFilter = 'all' | 'flagged' | 'verify';

function formatFullDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function HistoryDetailScreen({ route, navigation }: Props) {
  const { scanId } = route.params;
  const {
    history,
    removeScan,
    manufacturerCalls,
    displayName,
    allergies,
    emergencyContacts,
    callApiBaseUrl,
    userPhone,
  } = useAppData();
  const rootNav =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [deleteConfirmationVisible, setDeleteConfirmationVisible] =
    React.useState(false);
  const [phoneInput, setPhoneInput] = React.useState('');
  const [emailInput, setEmailInput] = React.useState('');
  const [lookingUpPhone, setLookingUpPhone] = React.useState(false);
  const [phoneSource, setPhoneSource] = React.useState<string | null>(null);
  const [emailSource, setEmailSource] = React.useState<string | null>(null);
  const [lookupNotFound, setLookupNotFound] = React.useState(false);
  const [emailNotFound, setEmailNotFound] = React.useState(false);
  const [callingNow, setCallingNow] = React.useState(false);
  const [sendingEmail, setSendingEmail] = React.useState(false);
  const [sendingEmergency, setSendingEmergency] = React.useState(false);
  const [emergencySentTo, setEmergencySentTo] = React.useState<string | null>(
    null
  );
  const [selectedCall, setSelectedCall] =
    React.useState<ManufacturerCallRecord | null>(null);
  const [callSummaries, setCallSummaries] = React.useState<
    Record<string, string>
  >({});
  const [ingredientFilter, setIngredientFilter] =
    React.useState<IngredientFilter>('all');
  const [ingredientSearch, setIngredientSearch] = React.useState('');
  const [ingredientsExpanded, setIngredientsExpanded] = React.useState(false);

  const record = history.find((r) => r.id === scanId);
  const relatedCalls = React.useMemo(
    () => manufacturerCalls.filter((c) => c.scanId === scanId),
    [manufacturerCalls, scanId]
  );

  const classifiedIngredients = React.useMemo<ClassifiedIngredient[]>(() => {
    const raw = record?.ingredients || [];
    const seen = new Set<string>();
    const list: ClassifiedIngredient[] = [];
    for (const item of raw) {
      const cleaned = item.trim();
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const matchedByRecord = (record?.allergens || []).some(
        (a) =>
          key.includes(a.toLowerCase()) || a.toLowerCase().includes(key)
      );
      const isFlagged =
        matchedByRecord ||
        (allergies.length > 0 && isAllergenic(cleaned, allergies));

      const status: IngredientStatus = isFlagged
        ? 'flagged'
        : AMBIGUOUS_INGREDIENT_RE.test(cleaned)
          ? 'verify'
          : 'clear';

      list.push({ name: cleaned, status });
    }

    const order: Record<IngredientStatus, number> = {
      flagged: 0,
      verify: 1,
      clear: 2,
    };
    return list.sort((a, b) => order[a.status] - order[b.status]);
  }, [record?.ingredients, record?.allergens, allergies]);

  const ingredientCounts = React.useMemo(() => {
    let flagged = 0;
    let verify = 0;
    let clear = 0;
    for (const item of classifiedIngredients) {
      if (item.status === 'flagged') flagged += 1;
      else if (item.status === 'verify') verify += 1;
      else clear += 1;
    }
    return {
      total: classifiedIngredients.length,
      flagged,
      verify,
      clear,
    };
  }, [classifiedIngredients]);

  const filteredIngredients = React.useMemo(() => {
    const q = ingredientSearch.trim().toLowerCase();
    return classifiedIngredients.filter((item) => {
      if (ingredientFilter !== 'all' && item.status !== ingredientFilter) {
        return false;
      }
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [classifiedIngredients, ingredientFilter, ingredientSearch]);

  // Auto-scrape manufacturer customer care number when opening a saved product
  React.useEffect(() => {
    if (!record || !callApiBaseUrl) return;
    if (!record.brand && !record.product && !record.barcode) return;

    let cancelled = false;
    setLookingUpPhone(true);
    setPhoneSource(null);
    setEmailSource(null);
    setLookupNotFound(false);
    setEmailNotFound(false);

    lookupManufacturerPhone({
      apiBaseUrl: callApiBaseUrl,
      brand: record.brand,
      productName: record.product,
      barcode: record.barcode,
    })
      .then((res) => {
        if (cancelled) return;
        if (res.phone) {
          setPhoneInput((prev) => prev.trim() || res.phone || '');
          setPhoneSource(res.source || 'Scraped online');
          setLookupNotFound(false);
        } else {
          setLookupNotFound(true);
        }
        if (res.email) {
          setEmailInput((prev) => prev.trim() || res.email || '');
          setEmailSource(res.emailSource || 'Scraped online');
          setEmailNotFound(false);
        } else {
          setEmailNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setLookupNotFound(true);
          setEmailNotFound(true);
        }
      })
      .finally(() => {
        if (!cancelled) setLookingUpPhone(false);
      });

    return () => {
      cancelled = true;
    };
  }, [record?.id, record?.brand, record?.product, record?.barcode, callApiBaseUrl]);

  if (!record) {
    return (
      <View style={styles.missing}>
        <Ionicons
          name="alert-circle-outline"
          size={48}
          color={theme.colors.outline}
        />
        <Text style={styles.missingTitle}>Scan not found</Text>
        <Text style={styles.missingText}>
          This scan was deleted or the history was cleared.
        </Text>
        <TouchableOpacity
          style={styles.missingBack}
          onPress={() => navigation.goBack()}
        >
          <Text style={styles.missingBackText}>Go back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const risk = getRiskInfo(record);
  const isIngredients = record.type === 'ingredients';

  const confirmDelete = () => {
    setDeleteConfirmationVisible(true);
  };

  const handleEmailCompany = async () => {
    const trimmedEmail = emailInput.trim();
    if (!isValidEmail(trimmedEmail)) {
      Alert.alert(
        'Enter a valid email',
        'Type the company customer care email address (e.g. care@company.com).'
      );
      return;
    }

    const productTitle =
      record.product || (isIngredients ? 'Scanned Product' : 'Barcode Product');
    const reportAllergens =
      record.allergens.length > 0
        ? record.allergens
        : record.productAllergens && record.productAllergens.length > 0
          ? record.productAllergens
          : allergies.length > 0
            ? allergies
            : ['potential hidden allergens'];

    setSendingEmail(true);
    const emailPayload = {
      to: trimmedEmail,
      callerName: displayName || undefined,
      productName: productTitle,
      brand: record.brand,
      barcode: record.barcode,
      allergens: reportAllergens,
      listedIngredients: record.ingredients || [],
    };
    try {
      await sendManufacturerEmail({
        apiBaseUrl: callApiBaseUrl,
        ...emailPayload,
      });
      Alert.alert(
        'Email Sent!',
        `Your allergen sourcing & labeling inquiry was sent to ${trimmedEmail}.`
      );
    } catch {
      const opened = await openEmailComposerFallback(emailPayload);
      if (!opened) {
        Alert.alert(
          'Could not open Gmail',
          `Please email ${trimmedEmail} directly from your mail app.`
        );
      }
    } finally {
      setSendingEmail(false);
    }
  };

  const handleQuickCall = async () => {
    const normalized = normalizePhoneInput(phoneInput);
    if (!isValidE164(normalized)) {
      Alert.alert(
        'Enter a valid phone number',
        'Include country code, e.g. +15551234567 or +919876543210.'
      );
      return;
    }

    const productTitle =
      record.product || (isIngredients ? 'Scanned Product' : 'Barcode Product');
    const reportAllergens =
      record.allergens.length > 0
        ? record.allergens
        : record.productAllergens && record.productAllergens.length > 0
          ? record.productAllergens
          : allergies.length > 0
            ? allergies
            : ['unlisted allergen'];

    setCallingNow(true);
    try {
      const response = await startManufacturerCall({
        apiBaseUrl: callApiBaseUrl,
        simulationMode: false,
        manufacturerPhone: normalized,
        userTakeoverPhone: userPhone || undefined,
        callerName: displayName || undefined,
        productName: productTitle,
        brand: record.brand,
        barcode: record.barcode,
        issueType: 'missing_allergen',
        allergens: reportAllergens,
        listedIngredients: record.ingredients || [],
      });

      rootNav.navigate('ActiveCall', {
        callId: response.callId,
        scanId: record.id,
        apiBaseUrl: callApiBaseUrl,
        simulation: false,
        controlUrl: response.controlUrl,
        productName: productTitle,
        brand: record.brand,
        barcode: record.barcode,
        manufacturerPhone: normalized,
        userTakeoverPhone: userPhone || undefined,
        callerName: displayName || undefined,
        issueType: 'missing_allergen',
        allergens: reportAllergens,
      });
    } catch (error) {
      Alert.alert(
        'Could not start AI call',
        error instanceof Error ? error.message : 'Unexpected error'
      );
    } finally {
      setCallingNow(false);
    }
  };

  const openProfile = () => {
    const parent = navigation.getParent();
    if (parent) parent.navigate('Profile' as never);
  };

  const sendEmergency = async (
    contactName: string,
    phone: string,
    message: string,
    productName: string
  ) => {
    setSendingEmergency(true);
    try {
      await sendEmergencySms({
        apiBaseUrl: callApiBaseUrl,
        to: phone,
        message,
        productName,
        brand: record.brand,
      });
      setEmergencySentTo(contactName);
      Alert.alert(
        'Emergency message sent',
        `A short SMS was sent to ${contactName}.`
      );
    } catch (error) {
      Alert.alert(
        'Could not send message',
        error instanceof Error ? error.message : 'Unexpected error'
      );
    } finally {
      setSendingEmergency(false);
    }
  };

  const handleSendEmergency = () => {
    const contact = emergencyContacts[0];
    if (!contact) {
      Alert.alert(
        'Add a trusted contact first',
        'FoodSense needs an emergency contact in your Profile before it can send an emergency message.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'Open Profile', onPress: openProfile },
        ]
      );
      return;
    }

    const phone = normalizePhoneInput(contact.phone);
    if (!isValidE164(phone)) {
      Alert.alert(
        'Contact number needs a country code',
        `Update ${contact.name}'s number in Profile (for example +919876543210).`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Profile', onPress: openProfile },
        ]
      );
      return;
    }

    const productName =
      record.product ||
      (record.type === 'ingredients' ? 'the scanned food' : 'the scanned product');
    const message = buildEmergencyMessage({
      productName,
      brand: record.brand,
      senderName: displayName,
    });

    Alert.alert(
      'Send emergency message?',
      `To ${contact.name} (${phone})\n\n"${message}"`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Send',
          style: 'destructive',
          onPress: () => {
            void sendEmergency(contact.name, phone, message, productName);
          },
        },
      ]
    );
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <ConfirmationModal
        visible={deleteConfirmationVisible}
        title="Delete this scan?"
        message="This scan will be permanently removed from your history."
        confirmLabel="Delete scan"
        onCancel={() => setDeleteConfirmationVisible(false)}
        onConfirm={() => {
          setDeleteConfirmationVisible(false);
          removeScan(record.id);
          navigation.goBack();
        }}
      />
      <Surface style={styles.scanHeader}>
        <View style={styles.identityRow}>
          <ScanArtwork
            key={`${record.id}:${record.capturedImageUri ?? record.productImageUrl ?? ''}`}
            record={record}
          />
          <View style={styles.identityText}>
            {!isIngredients && !!record.product && (
              <Text style={styles.scanType}>Barcode scan</Text>
            )}
            {isIngredients && !!record.capturedImageUri && (
              <Text style={styles.scanType}>AI Photo Scan</Text>
            )}
            <Text style={styles.productName} accessibilityRole="header">
              {record.product || (isIngredients ? 'Ingredient scan' : 'Barcode scan')}
            </Text>
            {!!record.brand && (
              <Text style={styles.productBrand}>{record.brand}</Text>
            )}
          </View>
        </View>
        <View style={[styles.riskBanner, { backgroundColor: risk.background }]}>
          <Ionicons
            name={risk.icon}
            size={24}
            color={risk.color}
            accessible={false}
          />
          <View style={styles.identityText}>
            <Text style={[styles.riskTitle, { color: risk.color }]}>
              {risk.title}
            </Text>
            <Text style={styles.riskSubtitle}>{risk.subtitle}</Text>
          </View>
        </View>
        <View style={styles.meta}>
          <View style={styles.metaItem}>
            <Ionicons
              name="time-outline"
              size={16}
              color={theme.colors.onSurfaceVariant}
              accessible={false}
            />
            <Text style={styles.metaText}>
              {formatFullDate(record.timestamp)}
            </Text>
          </View>
          {!!record.barcode && (
            <View style={styles.metaItem}>
              <Ionicons
                name="barcode-outline"
                size={16}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
              <Text style={styles.metaText}>{record.barcode}</Text>
            </View>
          )}
          {!isIngredients && !!record.product && (
            <View style={styles.metaItem}>
              <Ionicons
                name="information-circle-outline"
                size={16}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
              <Text style={styles.metaText}>Open Food Facts</Text>
            </View>
          )}
        </View>
      </Surface>

      {/* Captured Product Photo (for AI Photo Scans) */}
      {!!record.capturedImageUri && (
        <Surface style={styles.card}>
          <Text style={styles.sectionLabel}>CAPTURED PHOTO</Text>
          <Image
            source={{ uri: record.capturedImageUri }}
            style={styles.capturedPhotoPreview}
            resizeMode="cover"
          />
        </Surface>
      )}

      {/* Emergency SMS to trusted contact */}
      <Surface style={styles.card}>
        <Text style={styles.sectionLabel}>EMERGENCY</Text>
        <Text style={styles.reportDesc}>
          Send a short SMS with this product's name to your trusted contact.
        </Text>
        {emergencyContacts[0] ? (
          <View style={styles.emergencyContactRow}>
            <View style={styles.emergencyContactIcon}>
              <Ionicons
                name="person-circle-outline"
                size={24}
                color={theme.colors.primary}
                accessible={false}
              />
            </View>
            <View style={styles.emergencyContactCopy}>
              <Text style={styles.emergencyContactName}>
                {emergencyContacts[0].name}
              </Text>
              <Text style={styles.emergencyContactPhone} numberOfLines={1}>
                {emergencyContacts[0].phone} ·{' '}
                {emergencyContacts[0].relationship}
              </Text>
            </View>
          </View>
        ) : (
          <View style={styles.emergencyEmptyRow}>
            <Ionicons
              name="alert-circle-outline"
              size={18}
              color={theme.colors.tertiary}
              accessible={false}
            />
            <Text style={styles.emergencyEmptyText}>
              No trusted contact saved. Add one in Profile to enable emergency
              messages.
            </Text>
          </View>
        )}
        <TouchableOpacity
          style={[
            styles.emergencyButton,
            sendingEmergency && styles.emergencyButtonDisabled,
          ]}
          onPress={handleSendEmergency}
          disabled={sendingEmergency}
          activeOpacity={0.85}
        >
          {sendingEmergency ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons
              name="chatbubble-ellipses"
              size={18}
              color="#FFFFFF"
              accessible={false}
            />
          )}
          <Text style={styles.emergencyButtonText}>
            {sendingEmergency ? 'Sending...' : 'Send Emergency Message'}
          </Text>
        </TouchableOpacity>
        {!!emergencySentTo && (
          <View style={styles.emergencySentRow}>
            <Ionicons
              name="checkmark-circle"
              size={14}
              color={theme.colors.primary}
              accessible={false}
            />
            <Text style={styles.emergencySentText}>
              Last message sent to {emergencySentTo}
            </Text>
          </View>
        )}
      </Surface>

      {/* Call Company / Manufacturer directly from saved product */}
      <Surface style={styles.card}>
        <Text style={styles.sectionLabel}>CALL COMPANY / MANUFACTURER</Text>
        <Text style={styles.reportDesc}>
          Unsure about ingredient sourcing, processing aids, or hidden
          allergens? Enter a number to have the AI agent call and verify with
          the company on your behalf.
        </Text>
        <View style={styles.quickCallRow}>
          <TextInput
            style={styles.quickPhoneInput}
            value={phoneInput}
            onChangeText={(val) => {
              setPhoneInput(val);
              if (phoneSource) setPhoneSource(null);
            }}
            keyboardType="phone-pad"
            placeholder={
              lookingUpPhone
                ? 'Searching company number...'
                : '+1 555 123 4567 (manual)'
            }
            placeholderTextColor={theme.colors.onSurfaceVariant}
            editable={!callingNow}
          />
          <TouchableOpacity
            style={[
              styles.quickCallButton,
              callingNow && styles.quickCallButtonDisabled,
            ]}
            activeOpacity={0.85}
            disabled={callingNow}
            onPress={handleQuickCall}
          >
            {callingNow ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Ionicons name="call" size={18} color="#FFFFFF" />
            )}
            <Text style={styles.callManufacturerText}>
              {callingNow ? 'Calling...' : 'Call'}
            </Text>
          </TouchableOpacity>
        </View>

        {lookingUpPhone ? (
          <View style={styles.lookupStatusRow}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.lookupStatusText}>
              Looking up {record.brand || record.product || 'company'} customer
              care number...
            </Text>
          </View>
        ) : phoneSource ? (
          <View style={styles.lookupStatusRow}>
            <Ionicons
              name="checkmark-circle"
              size={14}
              color={theme.colors.primary}
            />
            <Text style={styles.lookupFoundText}>
              Found via {phoneSource} (you can edit it to test another number)
            </Text>
          </View>
        ) : lookupNotFound ? (
          <View style={styles.lookupStatusRow}>
            <Ionicons
              name="create-outline"
              size={14}
              color={theme.colors.tertiary}
            />
            <Text style={styles.lookupManualText}>
              No company number found online — enter a number manually above.
            </Text>
          </View>
        ) : null}

        {/* Email Company Option (Scraped + Manual fallback) */}
        <View style={styles.emailSection}>
          <View style={styles.quickCallRow}>
            <TextInput
              style={styles.quickPhoneInput}
              value={emailInput}
              onChangeText={(val) => {
                setEmailInput(val);
                if (emailSource) setEmailSource(null);
              }}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={
                lookingUpPhone
                  ? 'Searching company email...'
                  : 'care@company.com (manual)'
              }
              placeholderTextColor={theme.colors.onSurfaceVariant}
            />
            <TouchableOpacity
              style={[
                styles.quickEmailButton,
                sendingEmail && styles.quickCallButtonDisabled,
              ]}
              activeOpacity={0.85}
              disabled={sendingEmail}
              onPress={handleEmailCompany}
            >
              {sendingEmail ? (
                <ActivityIndicator size="small" color={theme.colors.primary} />
              ) : (
                <Ionicons
                  name="mail-outline"
                  size={18}
                  color={theme.colors.primary}
                />
              )}
              <Text style={styles.quickEmailButtonText}>
                {sendingEmail ? 'Sending...' : 'Email'}
              </Text>
            </TouchableOpacity>
          </View>

          {!lookingUpPhone && emailSource ? (
            <View style={styles.lookupStatusRow}>
              <Ionicons
                name="checkmark-circle"
                size={14}
                color={theme.colors.primary}
              />
              <Text style={styles.lookupFoundText}>
                Email found via {emailSource} (editable)
              </Text>
            </View>
          ) : !lookingUpPhone && emailNotFound ? (
            <View style={styles.lookupStatusRow}>
              <Ionicons
                name="create-outline"
                size={14}
                color={theme.colors.tertiary}
              />
              <Text style={styles.lookupManualText}>
                No company email found online — enter an email manually above.
              </Text>
            </View>
          ) : null}
        </View>

        <TouchableOpacity
          style={styles.customizeLink}
          activeOpacity={0.75}
          onPress={() =>
            rootNav.navigate('CallManufacturer', {
              scanId: record.id,
              productName:
                record.product ||
                (isIngredients ? 'Scanned Product' : 'Barcode Product'),
              brand: record.brand,
              barcode: record.barcode,
              detectedAllergens:
                record.allergens.length > 0
                  ? record.allergens
                  : record.productAllergens || [],
              listedIngredients: record.ingredients || [],
              initialPhone: phoneInput,
            })
          }
        >
          <Ionicons
            name="options-outline"
            size={15}
            color={theme.colors.primary}
          />
          <Text style={styles.customizeLinkText}>
            Customize allergens, takeover number, or Demo mode
          </Text>
        </TouchableOpacity>

        {relatedCalls.length > 0 && (
          <View style={styles.pastCallsList}>
            <Text style={styles.pastCallsHeading}>
              CALL TRANSCRIPTS ({relatedCalls.length})
            </Text>
            {relatedCalls.map((call) => (
              <TouchableOpacity
                key={call.id}
                style={styles.pastCallRowCard}
                activeOpacity={0.8}
                onPress={() => setSelectedCall(call)}
              >
                <View style={styles.pastCallRowIcon}>
                  <Ionicons
                    name={
                      call.takenOverByUser
                        ? 'person'
                        : 'chatbubbles-outline'
                    }
                    size={18}
                    color={
                      call.takenOverByUser
                        ? theme.colors.tertiary
                        : theme.colors.primary
                    }
                  />
                </View>
                <View style={styles.pastCallRowBody}>
                  <Text style={styles.pastCallNumber} numberOfLines={1}>
                    {call.manufacturerPhone}
                  </Text>
                  <Text style={styles.pastCallMeta} numberOfLines={1}>
                    {call.takenOverByUser ? 'Human Takeover' : 'AI Agent Call'}
                    {call.simulation ? ' · Demo' : ''} · {call.transcript.length}{' '}
                    msg{call.transcript.length === 1 ? '' : 's'}
                  </Text>
                  <Text style={styles.pastCallDate}>
                    {formatFullDate(call.timestamp)}
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={theme.colors.onSurfaceVariant}
                />
              </TouchableOpacity>
            ))}
          </View>
        )}
      </Surface>

      {/* Your allergens */}
      <Surface style={styles.card}>
        <Text style={styles.sectionLabel}>YOUR ALLERGENS FOUND</Text>
        {record.allergens.length > 0 ? (
          <View style={styles.chipRow}>
            {record.allergens.map((allergen, index) => (
              <View
                key={`${allergen}-${index}`}
                style={[styles.ingredientPill, styles.alertPill]}
              >
                <AllergenIcon allergen={allergen} color={theme.colors.error} />
                <Text style={styles.alertPillText}>{allergen}</Text>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.safeRow}>
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={theme.colors.primary}
            />
            <Text style={styles.safeText}>
              None of your configured allergens detected
            </Text>
          </View>
        )}
      </Surface>

      {/* All product allergens (barcode scans) */}
      {!isIngredients &&
        !!record.productAllergens &&
        record.productAllergens.length > 0 && (
          <Surface style={styles.card}>
            <Text style={styles.sectionLabel}>
              ALL ALLERGENS IN THIS PRODUCT
            </Text>
            <View style={styles.chipRow}>
              {record.productAllergens.map((allergen, index) => (
                <View
                  key={`${allergen}-${index}`}
                  style={styles.ingredientPill}
                >
                  <AllergenIcon
                    allergen={allergen}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <Text style={styles.ingredientPillText}>{allergen}</Text>
                </View>
              ))}
            </View>
          </Surface>
        )}

      {/* Detected Ingredients (shown for every scan) */}
      {(classifiedIngredients.length > 0 || !!record.preview) && (
        <Surface style={styles.card}>
          <View style={styles.ingredientsHeaderRow}>
            <Text style={styles.sectionLabelInline}>
              {classifiedIngredients.length > 0
                ? 'DETECTED INGREDIENTS'
                : 'DETECTED TEXT'}
            </Text>
            {classifiedIngredients.length > 0 && (
              <View style={styles.ingredientTotalPill}>
                <Text style={styles.ingredientTotalText}>
                  {ingredientCounts.total} total
                </Text>
              </View>
            )}
          </View>

          {classifiedIngredients.length > 0 ? (
            <>
              {/* Quick visual breakdown */}
              <View style={styles.ingredientStatsRow}>
                {ingredientCounts.flagged > 0 && (
                  <View style={[styles.statPill, styles.statPillDanger]}>
                    <Ionicons
                      name="alert-circle"
                      size={13}
                      color={theme.colors.error}
                    />
                    <Text style={styles.statPillDangerText}>
                      {ingredientCounts.flagged} Flagged
                    </Text>
                  </View>
                )}
                {ingredientCounts.verify > 0 && (
                  <View style={[styles.statPill, styles.statPillWarn]}>
                    <Ionicons
                      name="help-circle"
                      size={13}
                      color={theme.colors.tertiary}
                    />
                    <Text style={styles.statPillWarnText}>
                      {ingredientCounts.verify} Check Source
                    </Text>
                  </View>
                )}
                <View style={[styles.statPill, styles.statPillClear]}>
                  <Ionicons
                    name="checkmark-circle"
                    size={13}
                    color={theme.colors.primary}
                  />
                  <Text style={styles.statPillClearText}>
                    {ingredientCounts.clear} Clear
                  </Text>
                </View>
              </View>

              {/* Filter tabs + search (when helpful) */}
              {(ingredientCounts.flagged > 0 ||
                ingredientCounts.verify > 0) && (
                <View style={styles.filterTabsRow}>
                  {(
                    [
                      { key: 'all', label: `All (${ingredientCounts.total})` },
                      ...(ingredientCounts.flagged > 0
                        ? [
                            {
                              key: 'flagged' as const,
                              label: `Flagged (${ingredientCounts.flagged})`,
                            },
                          ]
                        : []),
                      ...(ingredientCounts.verify > 0
                        ? [
                            {
                              key: 'verify' as const,
                              label: `Check Source (${ingredientCounts.verify})`,
                            },
                          ]
                        : []),
                    ] as Array<{ key: IngredientFilter; label: string }>
                  ).map((tab) => {
                    const active = ingredientFilter === tab.key;
                    return (
                      <TouchableOpacity
                        key={tab.key}
                        style={[
                          styles.filterTab,
                          active && styles.filterTabActive,
                        ]}
                        activeOpacity={0.8}
                        onPress={() => setIngredientFilter(tab.key)}
                      >
                        <Text
                          style={[
                            styles.filterTabText,
                            active && styles.filterTabTextActive,
                          ]}
                        >
                          {tab.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              {classifiedIngredients.length >= 8 && (
                <View style={styles.ingredientSearchWrap}>
                  <Ionicons
                    name="search-outline"
                    size={16}
                    color={theme.colors.onSurfaceVariant}
                  />
                  <TextInput
                    style={styles.ingredientSearchInput}
                    value={ingredientSearch}
                    onChangeText={setIngredientSearch}
                    placeholder="Filter ingredients (e.g. soy, oil, milk)..."
                    placeholderTextColor={theme.colors.onSurfaceVariant}
                  />
                  {!!ingredientSearch && (
                    <TouchableOpacity onPress={() => setIngredientSearch('')}>
                      <Ionicons
                        name="close-circle"
                        size={16}
                        color={theme.colors.onSurfaceVariant}
                      />
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {/* Categorized ingredient chips */}
              {filteredIngredients.length > 0 ? (
                <>
                  <View style={styles.chipRow}>
                    {(ingredientsExpanded || ingredientSearch.trim()
                      ? filteredIngredients
                      : filteredIngredients.slice(0, 12)
                    ).map((item, index) => (
                      <View
                        key={`${item.name}-${index}`}
                        style={[
                          styles.ingredientPill,
                          item.status === 'flagged' && styles.alertPill,
                          item.status === 'verify' && styles.verifyPill,
                          item.status === 'clear' && styles.clearPill,
                        ]}
                      >
                        <Ionicons
                          name={
                            item.status === 'flagged'
                              ? 'alert-circle'
                              : item.status === 'verify'
                                ? 'help-circle-outline'
                                : 'checkmark-circle-outline'
                          }
                          size={14}
                          color={
                            item.status === 'flagged'
                              ? theme.colors.error
                              : item.status === 'verify'
                                ? theme.colors.tertiary
                                : theme.colors.primary
                          }
                        />
                        <Text
                          style={[
                            styles.ingredientPillText,
                            item.status === 'flagged' && styles.alertPillText,
                            item.status === 'verify' && styles.verifyPillText,
                          ]}
                        >
                          {item.name}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {!ingredientSearch.trim() &&
                    filteredIngredients.length > 12 && (
                      <TouchableOpacity
                        style={styles.expandIngredientsBtn}
                        activeOpacity={0.8}
                        onPress={() => setIngredientsExpanded((v) => !v)}
                      >
                        <Text style={styles.expandIngredientsText}>
                          {ingredientsExpanded
                            ? 'Show fewer ingredients'
                            : `Show all ${filteredIngredients.length} ingredients (+${filteredIngredients.length - 12} more)`}
                        </Text>
                        <Ionicons
                          name={
                            ingredientsExpanded ? 'chevron-up' : 'chevron-down'
                          }
                          size={16}
                          color={theme.colors.primary}
                        />
                      </TouchableOpacity>
                    )}
                </>
              ) : (
                <Text style={styles.noMatchText}>
                  No ingredients match "{ingredientSearch}".
                </Text>
              )}
            </>
          ) : (
            <Text style={styles.previewText}>{record.preview}</Text>
          )}

          <Text style={styles.hint}>
            Flagged items match your allergy profile; amber items may have
            hidden allergen sourcing. Always verify the physical label.
          </Text>
        </Surface>
      )}

      <BarcodeRecommendations key={record.id} record={record} />

      <DetailedReportSection key={`report-${record.id}`} record={record} />

      {/* Delete */}
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={confirmDelete}
        activeOpacity={0.75}
      >
        <Ionicons name="trash-outline" size={18} color={theme.colors.error} />
        <Text style={styles.deleteText}>Delete this scan</Text>
      </TouchableOpacity>

      {/* Full Conversation Transcript Modal */}
      <Modal
        visible={selectedCall !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedCall(null)}
      >
        <View style={styles.transcriptModalBackdrop}>
          <Surface style={styles.transcriptModalSheet}>
            {selectedCall && (
              <>
                <View style={styles.transcriptModalHeader}>
                  <View style={styles.transcriptModalHeaderText}>
                    <Text style={styles.transcriptModalTitle} numberOfLines={1}>
                      {selectedCall.manufacturerPhone}
                    </Text>
                    <Text style={styles.transcriptModalSub} numberOfLines={1}>
                      {selectedCall.takenOverByUser
                        ? 'Human Takeover'
                        : 'AI Agent Call'}
                      {selectedCall.simulation ? ' · Demo' : ''} ·{' '}
                      {formatFullDate(selectedCall.timestamp)}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.transcriptModalClose}
                    onPress={() => setSelectedCall(null)}
                    accessibilityLabel="Close call transcript"
                  >
                    <Ionicons
                      name="close"
                      size={22}
                      color={theme.colors.onSurface}
                    />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.transcriptModalScroll}
                  contentContainerStyle={styles.transcriptModalScrollContent}
                >
                  {selectedCall.transcript.length > 0 ? (
                    selectedCall.transcript.map((entry) => {
                      if (entry.role === 'system') {
                        return (
                          <View key={entry.id} style={styles.chatSystemRow}>
                            <Text style={styles.chatSystemText}>
                              {entry.text}
                            </Text>
                          </View>
                        );
                      }
                      const isAi = entry.role === 'assistant';
                      const isHuman = entry.role === 'human';
                      return (
                        <View
                          key={entry.id}
                          style={[
                            styles.chatBubble,
                            isAi
                              ? styles.chatBubbleAi
                              : isHuman
                                ? styles.chatBubbleHuman
                                : styles.chatBubbleRep,
                          ]}
                        >
                          <Text
                            style={[
                              styles.chatSender,
                              isAi
                                ? styles.chatSenderAi
                                : isHuman
                                  ? styles.chatSenderHuman
                                  : styles.chatSenderRep,
                            ]}
                          >
                            {isAi
                              ? 'AI Agent'
                              : isHuman
                                ? 'You (Live)'
                                : 'Company Rep'}
                          </Text>
                          <Text
                            style={[
                              styles.chatText,
                              (isAi || isHuman) && styles.chatTextLight,
                            ]}
                          >
                            {entry.text}
                          </Text>
                        </View>
                      );
                    })
                  ) : (
                    <Text style={styles.emptyTranscriptNote}>
                      No conversation transcript was recorded for this call.
                    </Text>
                  )}

                  {callSummaries[selectedCall.id] && (
                    <View style={styles.onDemandSummaryBox}>
                      <Text style={styles.onDemandSummaryLabel}>SUMMARY</Text>
                      <Text style={styles.onDemandSummaryText}>
                        {callSummaries[selectedCall.id]}
                      </Text>
                    </View>
                  )}
                </ScrollView>

                <View style={styles.transcriptModalFooter}>
                  {!callSummaries[selectedCall.id] && (
                    <TouchableOpacity
                      style={styles.summaryToggleBtn}
                      activeOpacity={0.8}
                      onPress={() =>
                        setCallSummaries((prev) => ({
                          ...prev,
                          [selectedCall.id]: generateTranscriptSummary({
                            productName: selectedCall.productName,
                            brand: selectedCall.brand,
                            manufacturerPhone: selectedCall.manufacturerPhone,
                            allergens: selectedCall.allergens,
                            takenOverByUser: selectedCall.takenOverByUser,
                            transcript: selectedCall.transcript,
                          }),
                        }))
                      }
                    >
                      <Ionicons
                        name="sparkles-outline"
                        size={15}
                        color={theme.colors.primary}
                      />
                      <Text style={styles.summaryToggleText}>
                        Generate Summary
                      </Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={styles.modalDoneBtn}
                    activeOpacity={0.85}
                    onPress={() => setSelectedCall(null)}
                  >
                    <Text style={styles.modalDoneBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}
          </Surface>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 18, paddingBottom: 40 },
  scanHeader: {
    gap: 16,
    padding: 16,
    borderRadius: 24,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1, minWidth: 0 },
  artwork: {
    width: 84,
    height: 84,
    padding: 8,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  artworkWithPhoto: { backgroundColor: theme.colors.surfaceBright },
  productImage: { width: '100%', height: '100%', borderRadius: 12 },
  capturedPhotoPreview: {
    width: '100%',
    height: 220,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceVariant,
  },
  scanType: {
    color: theme.colors.secondary,
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 4,
  },
  riskBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  riskTitle: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  riskSubtitle: {
    fontSize: 13,
    color: theme.colors.onSurface,
    marginTop: 4,
    lineHeight: 18,
  },
  card: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginTop: 11,
    ...theme.shadows.sm,
  },
  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 14,
    rowGap: 8,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  metaText: {
    flexShrink: 1,
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
    marginBottom: 12,
  },
  productName: {
    fontSize: 22,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  productBrand: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    gap: 7,
  },
  ingredientPill: {
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 13,
    backgroundColor: theme.colors.surfaceVariant,
  },
  ingredientPillText: {
    flexShrink: 1,
    minWidth: 0,
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurface,
  },
  alertPill: {
    backgroundColor: theme.colors.errorContainer,
  },
  alertPillText: {
    flexShrink: 1,
    minWidth: 0,
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 12.5,
    lineHeight: 18,
  },
  verifyPill: {
    backgroundColor: theme.colors.tertiaryContainer,
    borderWidth: 1,
    borderColor: '#E5CEAA',
  },
  verifyPillText: {
    color: theme.colors.tertiary,
    fontWeight: '700',
  },
  clearPill: {
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  ingredientsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sectionLabelInline: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
  },
  ingredientTotalPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
  },
  ingredientTotalText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  ingredientStatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginBottom: 12,
  },
  statPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statPillDanger: { backgroundColor: theme.colors.errorContainer },
  statPillDangerText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.error,
  },
  statPillWarn: { backgroundColor: theme.colors.tertiaryContainer },
  statPillWarnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.tertiary,
  },
  statPillClear: { backgroundColor: theme.colors.primaryContainer },
  statPillClearText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  filterTabsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  filterTab: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceVariant,
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
  },
  filterTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  filterTabTextActive: {
    color: '#FFFFFF',
  },
  ingredientSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    marginBottom: 12,
  },
  ingredientSearchInput: {
    flex: 1,
    fontSize: 13.5,
    color: theme.colors.onSurface,
    paddingVertical: 0,
  },
  expandIngredientsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryContainer,
  },
  expandIngredientsText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  noMatchText: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    fontStyle: 'italic',
    paddingVertical: 8,
  },
  safeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  safeText: {
    fontSize: 14,
    color: theme.colors.secondary,
    fontWeight: '600',
    flex: 1,
  },
  previewText: {
    fontSize: 14,
    color: theme.colors.onSurface,
    lineHeight: 20,
  },
  hint: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 10,
    lineHeight: 16,
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 20,
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: 15,
    backgroundColor: theme.colors.errorContainer,
  },
  deleteText: {
    color: theme.colors.error,
    fontWeight: '700',
    fontSize: 15,
  },
  reportDesc: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    marginBottom: 12,
  },
  emergencyContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 13,
    backgroundColor: theme.colors.surfaceVariant,
    marginBottom: 12,
  },
  emergencyContactIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  emergencyContactCopy: { flex: 1, minWidth: 0 },
  emergencyContactName: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  emergencyContactPhone: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  emergencyEmptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 13,
    backgroundColor: theme.colors.tertiaryContainer,
    marginBottom: 12,
  },
  emergencyEmptyText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurface,
  },
  emergencyButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: theme.colors.error,
  },
  emergencyButtonDisabled: { opacity: 0.65 },
  emergencyButtonText: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
  },
  emergencySentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
  },
  emergencySentText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: theme.colors.secondary,
  },
  quickCallRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  quickPhoneInput: {
    flex: 1,
    minHeight: 48,
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
    color: theme.colors.onSurface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  quickCallButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 48,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: theme.colors.primary,
  },
  quickCallButtonDisabled: {
    opacity: 0.65,
  },
  callManufacturerText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14.5,
  },
  emailSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
  },
  quickEmailButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: theme.colors.primaryContainer,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  quickEmailButtonText: {
    color: theme.colors.primary,
    fontWeight: '800',
    fontSize: 14.5,
  },
  customizeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  customizeLinkText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  lookupStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  lookupStatusText: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    flexShrink: 1,
  },
  lookupFoundText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
    flexShrink: 1,
  },
  lookupManualText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.tertiary,
    flexShrink: 1,
  },
  pastCallsList: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
    gap: 8,
  },
  pastCallsHeading: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 0.8,
  },
  pastCallRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceVariant,
  },
  pastCallRowIcon: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pastCallRowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  pastCallNumber: {
    fontSize: 13.5,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  pastCallMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.primary,
  },
  pastCallDate: {
    fontSize: 11,
    color: theme.colors.onSurfaceVariant,
  },
  transcriptModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  transcriptModalSheet: {
    maxHeight: '88%',
    minHeight: '55%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    backgroundColor: theme.colors.background,
    overflow: 'hidden',
  },
  transcriptModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 15,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.outline,
  },
  transcriptModalHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  transcriptModalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  transcriptModalSub: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  transcriptModalClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.surfaceVariant,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcriptModalScroll: {
    flex: 1,
  },
  transcriptModalScrollContent: {
    padding: 16,
    gap: 10,
  },
  transcriptModalFooter: {
    padding: 14,
    paddingBottom: 24,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
    gap: 8,
  },
  modalDoneBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
  },
  modalDoneBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  chatBubble: {
    maxWidth: '90%',
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 14,
  },
  chatBubbleAi: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 4,
  },
  chatBubbleHuman: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.tertiary,
    borderBottomRightRadius: 4,
  },
  chatBubbleRep: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  chatSender: {
    fontSize: 10,
    fontWeight: '800',
    marginBottom: 2,
  },
  chatSenderAi: { color: '#DDF3E7' },
  chatSenderHuman: { color: '#F3E6CF' },
  chatSenderRep: { color: theme.colors.secondary },
  chatText: {
    fontSize: 13,
    lineHeight: 18,
    color: theme.colors.onSurface,
  },
  chatTextLight: { color: '#FFFFFF' },
  chatSystemRow: {
    alignSelf: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: theme.colors.tertiaryContainer,
  },
  chatSystemText: {
    fontSize: 11.5,
    color: theme.colors.tertiary,
    fontWeight: '600',
    textAlign: 'center',
  },
  emptyTranscriptNote: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    fontStyle: 'italic',
  },
  summaryToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  summaryToggleText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  onDemandSummaryBox: {
    padding: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryContainer,
    gap: 4,
  },
  onDemandSummaryLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: theme.colors.primary,
  },
  onDemandSummaryText: {
    fontSize: 12.5,
    lineHeight: 18,
    color: theme.colors.onSurface,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    backgroundColor: theme.colors.background,
  },
  missingTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 12,
  },
  missingText: {
    fontSize: 13.5,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
  },
  missingBack: {
    marginTop: 18,
    paddingHorizontal: 24,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
  },
  missingBackText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
