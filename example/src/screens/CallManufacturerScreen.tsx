import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Surface } from 'react-native-paper';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';

import { useAppData } from '../context/AppContext';
import type { RootStackParamList } from '../navigation/types';
import {
  buildCallScriptPreview,
  checkBackendHealth,
  ISSUE_TYPE_OPTIONS,
  isValidE164,
  isValidEmail,
  lookupManufacturerPhone,
  normalizePhoneInput,
  openEmailComposerFallback,
  sendManufacturerEmail,
  startManufacturerCall,
  type ReportIssueType,
} from '../services/manufacturerCallService';
import { theme } from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'CallManufacturer'>;

export default function CallManufacturerScreen({ route, navigation }: Props) {
  const {
    scanId,
    productName: initialProductName,
    brand: initialBrand,
    barcode,
    detectedAllergens = [],
    listedIngredients = [],
    initialPhone = '',
  } = route.params;

  const {
    displayName,
    allergies: profileAllergies,
    callApiBaseUrl,
    setCallApiBaseUrl,
    userPhone,
    setUserPhone,
  } = useAppData();

  const [productName, setProductName] = useState(
    initialProductName || 'Scanned Food Product'
  );
  const [brand, setBrand] = useState(initialBrand || '');
  const [issueType, setIssueType] =
    useState<ReportIssueType>('missing_allergen');

  const initialAllergens = useMemo(() => {
    const seed =
      detectedAllergens.length > 0 ? detectedAllergens : profileAllergies;
    return Array.from(new Set(seed.filter(Boolean)));
  }, [detectedAllergens, profileAllergies]);

  const [selectedAllergens, setSelectedAllergens] =
    useState<string[]>(initialAllergens);
  const [customAllergenInput, setCustomAllergenInput] = useState('');
  const [manufacturerPhone, setManufacturerPhone] = useState(initialPhone);
  const [manufacturerEmail, setManufacturerEmail] = useState('');
  const [lookingUpPhone, setLookingUpPhone] = useState(false);
  const [phoneLookupNote, setPhoneLookupNote] = useState<string | null>(null);
  const [emailLookupNote, setEmailLookupNote] = useState<string | null>(null);
  const [takeoverPhone, setTakeoverPhone] = useState(userPhone);

  React.useEffect(() => {
    if (!callApiBaseUrl) return;
    if (!initialBrand && !initialProductName && !barcode) return;

    let cancelled = false;
    setLookingUpPhone(true);
    lookupManufacturerPhone({
      apiBaseUrl: callApiBaseUrl,
      brand: initialBrand,
      productName: initialProductName,
      barcode,
    })
      .then((res) => {
        if (cancelled) return;
        if (!initialPhone.trim()) {
          if (res.phone) {
            setManufacturerPhone((prev) => prev.trim() || res.phone || '');
            setPhoneLookupNote(
              `Auto-found via ${res.source || 'web scrape'} (editable)`
            );
          } else {
            setPhoneLookupNote(
              'No company number found online — please enter manually.'
            );
          }
        }
        if (res.email) {
          setManufacturerEmail((prev) => prev.trim() || res.email || '');
          setEmailLookupNote(
            `Auto-found via ${res.emailSource || 'web scrape'} (editable)`
          );
        } else {
          setEmailLookupNote(
            'No company email found online — enter manually to send an email.'
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          if (!initialPhone.trim()) {
            setPhoneLookupNote(
              'No company number found online — please enter manually.'
            );
          }
          setEmailLookupNote(
            'No company email found online — enter manually to send an email.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLookingUpPhone(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initialPhone, callApiBaseUrl, initialBrand, initialProductName, barcode]);
  const [extraNotes, setExtraNotes] = useState('');

  // Default to Simulation Mode when no Vercel URL is configured yet
  const [simulationMode, setSimulationMode] = useState(!callApiBaseUrl);
  const [backendSettingsOpen, setBackendSettingsOpen] = useState(
    !callApiBaseUrl
  );
  const [backendUrlInput, setBackendUrlInput] = useState(callApiBaseUrl);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [startingCall, setStartingCall] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);

  const suggestedAllergens = useMemo(() => {
    const pool = [
      ...detectedAllergens,
      ...profileAllergies,
      'Peanuts',
      'Tree Nuts',
      'Milk',
      'Eggs',
      'Soy',
      'Wheat',
      'Sesame',
      'Shellfish',
    ];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const item of pool) {
      const key = item.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push(item.trim());
    }
    return result;
  }, [detectedAllergens, profileAllergies]);

  const toggleAllergen = (item: string) => {
    setSelectedAllergens((prev) =>
      prev.some((a) => a.toLowerCase() === item.toLowerCase())
        ? prev.filter((a) => a.toLowerCase() !== item.toLowerCase())
        : [...prev, item]
    );
  };

  const handleAddCustomAllergen = () => {
    const trimmed = customAllergenInput.trim();
    if (!trimmed) return;
    if (
      !selectedAllergens.some((a) => a.toLowerCase() === trimmed.toLowerCase())
    ) {
      setSelectedAllergens((prev) => [...prev, trimmed]);
    }
    setCustomAllergenInput('');
  };

  const scriptPreview = useMemo(
    () =>
      buildCallScriptPreview({
        callerName: displayName,
        productName: productName.trim() || 'this product',
        brand: brand.trim(),
        barcode,
        issueType,
        allergens: selectedAllergens,
        extraNotes,
      }),
    [
      displayName,
      productName,
      brand,
      barcode,
      issueType,
      selectedAllergens,
      extraNotes,
    ]
  );

  const handleTestBackend = async () => {
    const trimmed = backendUrlInput.trim();
    setCallApiBaseUrl(trimmed);
    if (!trimmed) {
      setHealthStatus('Enter your deployed Vercel URL first.');
      return;
    }
    setCheckingHealth(true);
    setHealthStatus(null);
    try {
      const res = await checkBackendHealth(trimmed);
      if (res.configured) {
        setHealthStatus(
          `Connected! Caller ID: ${res.callerNumber || '+13374265432'}`
        );
        setSimulationMode(false);
      } else {
        setHealthStatus(
          `Reachable, but missing Vercel env vars: ${(res.missingEnv || []).join(', ')}`
        );
      }
    } catch (error) {
      setHealthStatus(
        error instanceof Error ? error.message : 'Could not reach backend.'
      );
    } finally {
      setCheckingHealth(false);
    }
  };

  const handleEmailInstead = async () => {
    const trimmed = manufacturerEmail.trim();
    if (!isValidEmail(trimmed)) {
      Alert.alert(
        'Enter a valid email',
        'Please enter the company customer care email address (e.g. care@company.com).'
      );
      return;
    }

    const effectiveBackendUrl = backendUrlInput.trim() || callApiBaseUrl;
    const emailPayload = {
      to: trimmed,
      callerName: displayName || undefined,
      productName: productName.trim() || 'Scanned Food Product',
      brand: brand.trim() || undefined,
      barcode,
      allergens: selectedAllergens,
      listedIngredients,
      extraNotes: extraNotes.trim() || undefined,
    };
    setSendingEmail(true);
    try {
      await sendManufacturerEmail({
        apiBaseUrl: effectiveBackendUrl,
        ...emailPayload,
      });
      Alert.alert(
        'Email Sent!',
        `Your allergen sourcing & labeling inquiry was sent to ${trimmed}.`
      );
    } catch {
      const opened = await openEmailComposerFallback(emailPayload);
      if (!opened) {
        Alert.alert(
          'Could not open Gmail',
          `Please email ${trimmed} directly from your mail app.`
        );
      }
    } finally {
      setSendingEmail(false);
    }
  };

  const handleStartCall = async () => {
    if (!productName.trim()) {
      Alert.alert('Product required', 'Please enter the product name.');
      return;
    }
    if (selectedAllergens.length === 0) {
      Alert.alert(
        'Select allergen(s)',
        'Please choose or add at least one allergic ingredient to report.'
      );
      return;
    }

    const normalizedManufacturer = simulationMode
      ? normalizePhoneInput(manufacturerPhone) || '+18005550199'
      : normalizePhoneInput(manufacturerPhone);

    if (!simulationMode && !isValidE164(normalizedManufacturer)) {
      Alert.alert(
        'Invalid manufacturer number',
        'Enter the manufacturer phone number with country code (e.g. +18005551234).'
      );
      return;
    }

    const normalizedUserPhone = takeoverPhone.trim()
      ? normalizePhoneInput(takeoverPhone)
      : '';
    if (normalizedUserPhone && !isValidE164(normalizedUserPhone)) {
      Alert.alert(
        'Invalid takeover phone number',
        'Enter your phone number with country code (e.g. +15551234567) so you can take over the call.'
      );
      return;
    }

    if (normalizedUserPhone) {
      setUserPhone(normalizedUserPhone);
    }
    const effectiveBackendUrl = backendUrlInput.trim() || callApiBaseUrl;
    if (effectiveBackendUrl !== callApiBaseUrl) {
      setCallApiBaseUrl(effectiveBackendUrl);
    }

    if (!simulationMode && !effectiveBackendUrl) {
      Alert.alert(
        'Backend URL needed',
        'Add your Vercel Functions URL under Call Engine Settings, or toggle Demo Mode to test locally.'
      );
      setBackendSettingsOpen(true);
      return;
    }

    setStartingCall(true);
    try {
      const response = await startManufacturerCall({
        apiBaseUrl: effectiveBackendUrl,
        simulationMode,
        manufacturerPhone: normalizedManufacturer,
        userTakeoverPhone: normalizedUserPhone || undefined,
        callerName: displayName || undefined,
        productName: productName.trim(),
        brand: brand.trim() || undefined,
        barcode,
        issueType,
        allergens: selectedAllergens,
        listedIngredients,
        extraNotes: extraNotes.trim() || undefined,
      });

      navigation.replace('ActiveCall', {
        callId: response.callId,
        scanId,
        apiBaseUrl: effectiveBackendUrl,
        simulation: response.simulation,
        controlUrl: response.controlUrl,
        productName: productName.trim(),
        brand: brand.trim() || undefined,
        barcode,
        manufacturerPhone: normalizedManufacturer,
        userTakeoverPhone: normalizedUserPhone || undefined,
        callerName: displayName || undefined,
        issueType,
        allergens: selectedAllergens,
        extraNotes: extraNotes.trim() || undefined,
      });
    } catch (error) {
      Alert.alert(
        'Could not place call',
        error instanceof Error ? error.message : 'Unexpected error'
      );
    } finally {
      setStartingCall(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        {/* Product Call Card */}
        <Surface style={styles.card}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.iconBadge}>
              <Ionicons
                name="call-outline"
                size={20}
                color={theme.colors.primary}
              />
            </View>
            <View style={styles.flex}>
              <Text style={styles.eyebrow}>AI MANUFACTURER CALL CARD</Text>
              <Text style={styles.cardTitle}>
                Report Missing or Unlisted Allergens
              </Text>
            </View>
          </View>
          <Text style={styles.helperText}>
            Our AI voice agent calls the manufacturer on your behalf, explains
            the allergen concern, and lets you watch live, type instructions, or
            interrupt and take over the call anytime.
          </Text>

          <Text style={styles.fieldLabel}>PRODUCT NAME</Text>
          <TextInput
            style={styles.input}
            value={productName}
            onChangeText={setProductName}
            placeholder="e.g. Organic Oat Cookies"
            placeholderTextColor={theme.colors.onSurfaceVariant}
          />

          <View style={styles.rowGap}>
            <View style={styles.flex}>
              <Text style={styles.fieldLabel}>BRAND / MANUFACTURER</Text>
              <TextInput
                style={styles.input}
                value={brand}
                onChangeText={setBrand}
                placeholder="e.g. Nature Valley"
                placeholderTextColor={theme.colors.onSurfaceVariant}
              />
            </View>
          </View>

          {!!barcode && (
            <View style={styles.barcodeChip}>
              <Ionicons
                name="barcode-outline"
                size={15}
                color={theme.colors.onSurfaceVariant}
              />
              <Text style={styles.barcodeText}>Barcode: {barcode}</Text>
            </View>
          )}
        </Surface>

        {/* Issue Type */}
        <Surface style={styles.card}>
          <Text style={styles.sectionLabel}>WHAT SHOULD THE AI REPORT?</Text>
          <View style={styles.issueList}>
            {ISSUE_TYPE_OPTIONS.map((option) => {
              const active = option.value === issueType;
              return (
                <Pressable
                  key={option.value}
                  onPress={() => setIssueType(option.value)}
                  style={[styles.issueOption, active && styles.issueOptionActive]}
                >
                  <Ionicons
                    name={active ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={
                      active
                        ? theme.colors.primary
                        : theme.colors.onSurfaceVariant
                    }
                  />
                  <View style={styles.flex}>
                    <Text
                      style={[
                        styles.issueTitle,
                        active && styles.issueTitleActive,
                      ]}
                    >
                      {option.label}
                    </Text>
                    <Text style={styles.issueDesc}>{option.description}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Surface>

        {/* Allergens to Report */}
        <Surface style={styles.card}>
          <Text style={styles.sectionLabel}>
            ALLERGIC INGREDIENT(S) TO REPORT
          </Text>
          <View style={styles.chipWrap}>
            {suggestedAllergens.map((item) => {
              const selected = selectedAllergens.some(
                (a) => a.toLowerCase() === item.toLowerCase()
              );
              return (
                <Pressable
                  key={item}
                  onPress={() => toggleAllergen(item)}
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'add-circle-outline'}
                    size={16}
                    color={
                      selected
                        ? theme.colors.onPrimary
                        : theme.colors.onSurfaceVariant
                    }
                  />
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {item}
                  </Text>
                </Pressable>
              );
            })}
            {selectedAllergens
              .filter(
                (item) =>
                  !suggestedAllergens.some(
                    (s) => s.toLowerCase() === item.toLowerCase()
                  )
              )
              .map((custom) => (
                <Pressable
                  key={custom}
                  onPress={() => toggleAllergen(custom)}
                  style={[styles.chip, styles.chipSelected]}
                >
                  <Ionicons
                    name="close-circle"
                    size={16}
                    color={theme.colors.onPrimary}
                  />
                  <Text style={[styles.chipText, styles.chipTextSelected]}>
                    {custom}
                  </Text>
                </Pressable>
              ))}
          </View>

          <View style={styles.inlineInputRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={customAllergenInput}
              onChangeText={setCustomAllergenInput}
              placeholder="Add another ingredient (e.g. Soy lecithin)"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              returnKeyType="done"
              onSubmitEditing={handleAddCustomAllergen}
            />
            <TouchableOpacity
              style={styles.addBtn}
              onPress={handleAddCustomAllergen}
              activeOpacity={0.8}
            >
              <Text style={styles.addBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        </Surface>

        {/* Phone Numbers */}
        <Surface style={styles.card}>
          <Text style={styles.sectionLabel}>PHONE NUMBERS</Text>

          <Text style={styles.fieldLabel}>
            MANUFACTURER CUSTOMER CARE NUMBER
          </Text>
          <TextInput
            style={styles.input}
            value={manufacturerPhone}
            onChangeText={setManufacturerPhone}
            keyboardType="phone-pad"
            placeholder={
              lookingUpPhone
                ? 'Searching company number...'
                : '+1 800 555 0199 (include country code)'
            }
            placeholderTextColor={theme.colors.onSurfaceVariant}
          />
          <Text style={styles.fieldHint}>
            {lookingUpPhone
              ? 'Searching online for the company customer care number...'
              : phoneLookupNote ||
                'Tip: You can edit this number anytime to test with your own phone.'}
          </Text>

          <Text style={[styles.fieldLabel, styles.fieldSpacing]}>
            MANUFACTURER CUSTOMER CARE EMAIL (OPTIONAL)
          </Text>
          <View style={styles.inlineInputRow}>
            <TextInput
              style={[styles.input, styles.flex]}
              value={manufacturerEmail}
              onChangeText={setManufacturerEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              placeholder={
                lookingUpPhone
                  ? 'Searching company email...'
                  : 'care@company.com'
              }
              placeholderTextColor={theme.colors.onSurfaceVariant}
            />
            <TouchableOpacity
              style={styles.addBtn}
              onPress={handleEmailInstead}
              disabled={sendingEmail}
              activeOpacity={0.8}
            >
              <Text style={styles.addBtnText}>
                {sendingEmail ? 'Sending...' : 'Send Email'}
              </Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.fieldHint}>
            {lookingUpPhone
              ? 'Searching online for the company customer care email...'
              : emailLookupNote ||
                'Opens your mail app with a pre-written allergen sourcing & labeling inquiry.'}
          </Text>

          <Text style={[styles.fieldLabel, styles.fieldSpacing]}>
            YOUR PHONE NUMBER (FOR LIVE TAKEOVER)
          </Text>
          <TextInput
            style={styles.input}
            value={takeoverPhone}
            onChangeText={setTakeoverPhone}
            keyboardType="phone-pad"
            placeholder="+1 555 123 4567"
            placeholderTextColor={theme.colors.onSurfaceVariant}
          />
          <Text style={styles.fieldHint}>
            When you tap "Interrupt & Take Over" during the call, Vapi transfers
            the manufacturer straight to this number.
          </Text>

          <Text style={[styles.fieldLabel, styles.fieldSpacing]}>
            OPTIONAL NOTES (LOT #, STORE, DETAILS)
          </Text>
          <TextInput
            style={[styles.input, styles.multilineInput]}
            value={extraNotes}
            onChangeText={setExtraNotes}
            multiline
            numberOfLines={3}
            placeholder="e.g. Lot #4829A, purchased today. Ingredient wasn't listed under Contains."
            placeholderTextColor={theme.colors.onSurfaceVariant}
          />
        </Surface>

        {/* AI Script Preview */}
        <Surface style={styles.card}>
          <View style={styles.previewHeader}>
            <Ionicons
              name="sparkles-outline"
              size={16}
              color={theme.colors.primary}
            />
            <Text style={styles.sectionLabelInline}>
              AI OPENING BRIEF PREVIEW
            </Text>
          </View>
          <View style={styles.scriptBox}>
            <Text style={styles.scriptText}>{scriptPreview}</Text>
          </View>
          <Text style={styles.fieldHint}>
            The AI always discloses it is calling on behalf of{' '}
            {displayName.trim() || 'you'} and never invents details.
          </Text>
        </Surface>

        {/* Call Engine / Vercel Settings */}
        <Surface style={styles.card}>
          <Pressable
            style={styles.settingsToggleRow}
            onPress={() => setBackendSettingsOpen((v) => !v)}
          >
            <View style={styles.flex}>
              <Text style={styles.sectionLabelInline}>
                VAPI + VERCEL BACKEND SETTINGS
              </Text>
              <Text style={styles.settingsSub}>
                {simulationMode
                  ? 'Demo / Simulation Mode (no credits used)'
                  : callApiBaseUrl
                    ? `Live Vapi via ${callApiBaseUrl}`
                    : 'Not configured yet'}
              </Text>
            </View>
            <Ionicons
              name={backendSettingsOpen ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={theme.colors.onSurfaceVariant}
            />
          </Pressable>

          {backendSettingsOpen && (
            <View style={styles.settingsBody}>
              <View style={styles.switchRow}>
                <View style={styles.flex}>
                  <Text style={styles.switchTitle}>Demo / Simulation Mode</Text>
                  <Text style={styles.fieldHint}>
                    Test the live transcript, Type-to-Guide, and Takeover UI
                    without placing a real PSTN call.
                  </Text>
                </View>
                <Switch
                  value={simulationMode}
                  onValueChange={setSimulationMode}
                  trackColor={{
                    false: theme.colors.outline,
                    true: theme.colors.primaryContainer,
                  }}
                  thumbColor={
                    simulationMode
                      ? theme.colors.primary
                      : theme.colors.onSurfaceVariant
                  }
                />
              </View>

              <Text style={[styles.fieldLabel, styles.fieldSpacing]}>
                VERCEL BACKEND URL
              </Text>
              <TextInput
                style={styles.input}
                value={backendUrlInput}
                onChangeText={setBackendUrlInput}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                placeholder="https://your-vapi-backend.vercel.app"
                placeholderTextColor={theme.colors.onSurfaceVariant}
              />

              <TouchableOpacity
                style={styles.testBtn}
                onPress={handleTestBackend}
                disabled={checkingHealth}
                activeOpacity={0.8}
              >
                {checkingHealth ? (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                ) : (
                  <Ionicons
                    name="pulse-outline"
                    size={16}
                    color={theme.colors.primary}
                  />
                )}
                <Text style={styles.testBtnText}>
                  {checkingHealth ? 'Checking...' : 'Save & Test Connection'}
                </Text>
              </TouchableOpacity>

              {!!healthStatus && (
                <Text style={styles.healthStatusText}>{healthStatus}</Text>
              )}
            </View>
          )}
        </Surface>

        {/* Confirm & Call Button */}
        <TouchableOpacity
          style={[
            styles.primaryButton,
            startingCall && styles.primaryButtonDisabled,
          ]}
          onPress={handleStartCall}
          disabled={startingCall}
          activeOpacity={0.85}
        >
          {startingCall ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Ionicons name="call" size={20} color="#FFFFFF" />
          )}
          <Text style={styles.primaryButtonText}>
            {startingCall
              ? 'Placing Call...'
              : simulationMode
                ? 'Start Simulated AI Call'
                : 'Confirm & Place AI Call'}
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  container: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: 18, paddingBottom: 44 },
  card: {
    borderRadius: 20,
    padding: 16,
    backgroundColor: theme.colors.surface,
    marginBottom: 12,
    ...theme.shadows.sm,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 10,
  },
  iconBadge: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: theme.colors.primaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: theme.colors.secondary,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.onSurface,
    marginTop: 2,
  },
  helperText: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    marginBottom: 14,
  },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
    marginBottom: 12,
  },
  sectionLabelInline: {
    fontSize: 10,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 1,
  },
  fieldLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  fieldSpacing: { marginTop: 12 },
  fieldHint: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.onSurfaceVariant,
    marginTop: 6,
  },
  rowGap: { flexDirection: 'row', gap: 10, marginTop: 10 },
  input: {
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14.5,
    color: theme.colors.onSurface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  multilineInput: {
    minHeight: 74,
    textAlignVertical: 'top',
  },
  barcodeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: theme.colors.surfaceVariant,
  },
  barcodeText: {
    fontSize: 12,
    color: theme.colors.onSurfaceVariant,
    fontWeight: '600',
  },
  issueList: { gap: 8 },
  issueOption: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  issueOptionActive: {
    backgroundColor: theme.colors.primaryContainer,
    borderColor: theme.colors.primary,
  },
  issueTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  issueTitleActive: { color: theme.colors.primary },
  issueDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.onSurfaceVariant,
    marginTop: 2,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.surfaceVariant,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  chipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: theme.colors.onSurface,
  },
  chipTextSelected: { color: '#FFFFFF' },
  inlineInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.secondaryContainer,
  },
  addBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 10,
  },
  scriptBox: {
    backgroundColor: theme.colors.secondaryContainer,
    borderRadius: 14,
    padding: 13,
  },
  scriptText: {
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.colors.onSurface,
    fontStyle: 'italic',
  },
  settingsToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  settingsSub: {
    fontSize: 12.5,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  settingsBody: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  switchTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurface,
  },
  testBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryContainer,
  },
  testBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  healthStatusText: {
    fontSize: 12.5,
    color: theme.colors.secondary,
    fontWeight: '600',
    marginTop: 8,
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: theme.colors.primary,
    borderRadius: 16,
    paddingVertical: 15,
    marginTop: 6,
    ...theme.shadows.md,
  },
  primaryButtonDisabled: { opacity: 0.65 },
  primaryButtonText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
