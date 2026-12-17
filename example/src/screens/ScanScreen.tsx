import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Alert,
  Dimensions,
  FlatList,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  Camera,
  useCameraDevice,
  useCameraPermission,
  useFrameOutput,
} from 'react-native-vision-camera';
import { scheduleOnRN } from 'react-native-worklets';
import { useBarcodeScannerOutput } from 'react-native-vision-camera-barcode-scanner';
import {
  PhotoRecognizer,
  useTranslate,
} from 'react-native-vision-camera-ocr-plus';
import type {
  Languages,
  ScanRegion,
} from 'react-native-vision-camera-ocr-plus';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAudioPlayer } from 'expo-audio';
import { Button, Chip, Surface } from 'react-native-paper';
import { Ionicons } from '@expo/vector-icons';

import { theme } from '../theme/theme';
import { useAppData } from '../context/AppContext';
import { detectAllergens, isAllergenic } from '../services/allergenDatabase';
import ProductDatabaseService, {
  BarcodeConnectionError,
  type ProductInfo,
} from '../services/productDatabase';
import type {
  RootStackParamList,
  RootTabParamList,
} from '../navigation/types';

const scanRegion = {
  left: '15%',
  top: '34%',
  width: '70%',
  height: '24%',
} as ScanRegion;

const MIN_WORDS_FOR_PROCESSING = 10;
const MIN_WORDS_FOR_MANUAL = 3;
const TRANSLATE_DEBOUNCE = 600;

type LanguageOption = { label: string; value: Languages };

const LANGUAGES: LanguageOption[] = [
  { label: 'English', value: 'en' },
  { label: 'Spanish', value: 'es' },
  { label: 'French', value: 'fr' },
  { label: 'German', value: 'de' },
  { label: 'Italian', value: 'it' },
  { label: 'Portuguese', value: 'pt' },
  { label: 'Russian', value: 'ru' },
  { label: 'Chinese', value: 'zh' },
  { label: 'Japanese', value: 'ja' },
  { label: 'Korean', value: 'ko' },
  { label: 'Arabic', value: 'ar' },
  { label: 'Hindi', value: 'hi' },
  { label: 'Dutch', value: 'nl' },
  { label: 'Polish', value: 'pl' },
  { label: 'Turkish', value: 'tr' },
];

type ScanMode = 'ingredients' | 'barcode';

type ProductResult = {
  kind: 'product';
  product: ProductInfo;
  barcode: string;
  matching: string[];
  risk: 'high' | 'medium' | 'low' | 'unknown';
};

/** A single OCR word, slimmed for crossing the worklet → JS bridge. */
type OcrWord = {
  t: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
};

type OcrPayload = {
  sig: string;
  text: string;
  words: OcrWord[];
  frameW: number;
  frameH: number;
  orientation: string;
};

// Scan-region percentages (of the upright frame) the native OCR crops to —
// must stay in sync with the `scanRegion` passed to useTranslate.
const SR_LEFT_PCT = parseFloat(scanRegion.left);
const SR_TOP_PCT = parseFloat(scanRegion.top);

/** Ported from foodsafe: split OCR text into individual ingredients */
function parseIngredients(text: string): string[] {
  text = text
    .replace(/0il/g, 'oil')
    .replace(/Mik/g, 'Milk')
    .replace(/SỐY/g, 'SOY')
    .replace(/lan Wheat/g, 'Wheat')
    .replace(/Peanut Butter \(Roas/g, 'Peanut Butter')
    .toLowerCase();

  return text
    .split(/[,;()]\s*|\n|\.\s*|\s*and\s*|\s*contains\s*/i)
    .map((item) => item.trim())
    .filter(
      (item) =>
        item.length > 2 &&
        !item.match(/^(allergy|information|facility|processes|tree nuts)$/i)
    )
    .filter(
      (item) =>
        !item.includes('http') &&
        !item.includes('www') &&
        !item.includes('search')
    );
}

export default function ScanScreen() {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const device = useCameraDevice('back');
  const { hasPermission, requestPermission } = useCameraPermission();
  const { allergies, addScan } = useAppData();

  // ---- Example (ocr-plus) features ----
  const [image, setImage] = React.useState<string | null>(null);
  const [imageText, setImageText] = React.useState<string>('');
  const [targetLanguage, setTargetLanguage] = React.useState<Languages>('en');
  const [langPickerVisible, setLangPickerVisible] = React.useState(false);

  // ---- FoodSafe features ----
  const [scanMode, setScanMode] = React.useState<ScanMode>('ingredients');
  const [liveText, setLiveText] = React.useState<string | undefined>();
  const [liveOcr, setLiveOcr] = React.useState<OcrPayload | null>(null);
  const [viewSize, setViewSize] = useState({ w: 0, h: 0 });
  const [translatedLive, setTranslatedLive] = React.useState<
    string | undefined
  >();
  const [result, setResult] = useState<ProductResult | null>(null);
  const [isLoadingBarcode, setIsLoadingBarcode] = useState(false);
  const [barcodeFailure, setBarcodeFailure] = useState<{
    barcode: string;
    kind: 'connection' | 'unavailable' | 'notFound';
  } | null>(null);

  // Sync guards (refs so worklet/Nitro callbacks never see stale state)
  const guard = useRef({
    mode: 'ingredients' as ScanMode,
    resultOpen: false,
    loadingBarcode: false,
    lastBarcode: null as string | null,
    focused: true,
  });
  guard.current.mode = scanMode;
  guard.current.resultOpen = result !== null;
  guard.current.focused = isFocused;

  const wordCount = useMemo(
    () => (liveText ? liveText.split(/\s+/).filter(Boolean).length : 0),
    [liveText]
  );

  const selectedLabel =
    LANGUAGES.find((l) => l.value === targetLanguage)?.label ?? targetLanguage;

  const translatorOptions = React.useMemo(
    () => ({ from: 'en' as Languages, to: targetLanguage, scanRegion }),
    [targetLanguage]
  );

  const { scanText, translate } = useTranslate(translatorOptions);

  // Beep (foodsafe-style alert sound)
  const beepPlayer = useAudioPlayer(require('../../assets/beep.mp3'));
  const playBeep = useCallback(() => {
    beepPlayer
      .seekTo(0)
      .then(() => beepPlayer.play())
      .catch((error) => console.error('Beep error:', error));
  }, [beepPlayer]);

  React.useEffect(() => {
    if (!hasPermission) requestPermission();
  }, [hasPermission, requestPermission]);

  // ---- Photo recognizer (from the example, unchanged) ----
  React.useEffect(() => {
    const readImage = async () => {
      setImageText('');
      try {
        const ocrResult = await PhotoRecognizer({
          uri: image || '',
          orientation: 'portrait',
        });
        const rawText = ocrResult.resultText || '';
        if (rawText) {
          const translated = await translate(rawText);
          setImageText(translated || rawText);
        }
      } catch (error) {
        Alert.alert('Error reading image', (error as Error).message);
      }
    };

    if (image) {
      readImage();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image, targetLanguage]);

  // ---- Live translation (debounced, instead of per-frame) ----
  useEffect(() => {
    if (!liveText || targetLanguage === 'en') {
      setTranslatedLive(undefined);
      return;
    }
    const timeout = setTimeout(() => {
      translate(liveText)
        .then((translated) => setTranslatedLive(translated || undefined))
        .catch(() => setTranslatedLive(undefined));
    }, TRANSLATE_DEBOUNCE);
    return () => clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveText, targetLanguage]);

  const ocrSigRef = useRef('');
  const setOcrThrottled = useCallback((payload: OcrPayload) => {
    if (guard.current.resultOpen) {
      return;
    }
    if (payload.sig === ocrSigRef.current) {
      return;
    }
    ocrSigRef.current = payload.sig;
    setLiveText(payload.text || undefined);
    setLiveOcr(payload.text ? payload : null);
  }, []);

  // ---- Frame output (ingredients mode) ----
  const frameOutput = useFrameOutput({
    pixelFormat: 'rgb',
    onFrame: (frame) => {
      'worklet';
      const scannedText = scanText(frame);
      const text = scannedText?.resultText ?? '';
      const blocks = scannedText?.blocks ?? [];

      // Slim the geometry down before crossing the bridge — we only need
      // per-word text + center/size to draw highlight boxes on the preview.
      const words: OcrWord[] = [];
      for (const block of blocks) {
        for (const line of block.lines) {
          for (const el of line.elements) {
            const f = el.elementFrame;
            words.push({
              t: el.elementText,
              cx: f.boundingCenterX,
              cy: f.boundingCenterY,
              w: f.width,
              h: f.height,
            });
          }
        }
      }

      // Cheap change detector: text + rough extent of the geometry, so the
      // bridge only fires when the recognized text or its position moves.
      let sig = text;
      if (words.length > 0) {
        const first = words[0]!;
        const last = words[words.length - 1]!;
        sig +=
          '|' +
          words.length +
          '|' +
          Math.round(first.cx) +
          ',' +
          Math.round(first.cy) +
          '|' +
          Math.round(last.cx) +
          ',' +
          Math.round(last.cy);
      }

      scheduleOnRN(setOcrThrottled, {
        sig,
        text,
        words,
        frameW: frame.width,
        frameH: frame.height,
        orientation: frame.orientation,
      });
      frame.dispose();
    },
  });

  // ---- Inline analysis (continuous — no popup, results render in the panel) ----
  const analysis = useMemo(() => {
    if (!liveText || allergies.length === 0) return null;
    const ingredients = parseIngredients(liveText);
    if (ingredients.length === 0) return null;
    const matches = detectAllergens(ingredients, allergies).filter(
      (match) => match.confidence > 0.7
    );
    if (matches.length === 0) {
      return {
        riskLevel: 'low' as const,
        allergens: [] as string[],
        ingredients,
      };
    }
    const severityRank: Record<string, number> = { low: 1, medium: 2, high: 3 };
    const worst = matches.reduce((w, m) =>
      severityRank[m.severity]! > severityRank[w.severity]! ? m : w
    );
    return {
      riskLevel: (worst.severity === 'high' ? 'high' : 'medium') as
        'high' | 'medium',
      allergens: [...new Set(matches.map((m) => m.allergen))],
      ingredients,
    };
  }, [liveText, allergies]);

  // ---- Red highlight boxes drawn over the live camera preview ----
  // Word geometry comes from OCR (cropped-image space); map it through the
  // scan-region offset and VisionCamera's "cover" preview scaling into view px.
  const highlightBoxes = useMemo(() => {
    if (!liveOcr || scanMode !== 'ingredients' || viewSize.w === 0) return [];
    const { words, frameW, frameH, orientation } = liveOcr;
    if (frameW <= 0 || frameH <= 0 || words.length === 0) return [];

    // 1) Upright frame dimensions (native rotates left/right buffers before OCR)
    const swap =
      orientation === 'left' ||
      orientation === 'right' ||
      orientation === 'landscapeLeft' ||
      orientation === 'landscapeRight';
    const ufW = swap ? frameH : frameW;
    const ufH = swap ? frameW : frameH;

    // 2) Preview uses resizeMode="cover": scale to fill, center-crop
    const scale = Math.max(viewSize.w / ufW, viewSize.h / ufH);
    const offX = (viewSize.w - ufW * scale) / 2;
    const offY = (viewSize.h - ufH * scale) / 2;

    // 3) Words are relative to the cropped region — add its offset back
    const cropX = (SR_LEFT_PCT / 100) * ufW;
    const cropY = (SR_TOP_PCT / 100) * ufH;

    const boxes: { key: string; x: number; y: number; w: number; h: number }[] =
      [];
    const maxPhraseWords = Math.max(
      1,
      ...allergies.map((allergy) => allergy.trim().split(/\s+/).length)
    );
    for (let i = 0; i < words.length; i++) {
      const word = words[i]!;
      const plain = word.t.replace(/[^\p{L}\p{N}]/gu, '');
      if (plain.length > 2 && isAllergenic(plain, allergies)) {
        boxes.push({
          key: `${i}`,
          x: offX + (cropX + word.cx - word.w / 2) * scale,
          y: offY + (cropY + word.cy - word.h / 2) * scale,
          w: word.w * scale,
          h: word.h * scale,
        });
      }

      for (let phraseLength = 2; phraseLength <= maxPhraseWords; phraseLength++) {
        const phraseWords = words.slice(i, i + phraseLength);
        if (phraseWords.length !== phraseLength) break;
        if (phraseWords.some((phraseWord) => phraseWord.w <= 0 || phraseWord.h <= 0)) {
          continue;
        }
        if (
          phraseWords.some(
            (phraseWord) =>
              Math.abs(phraseWord.cy - word.cy) >
              Math.max(phraseWord.h, word.h)
          )
        ) {
          break;
        }

        const phrase = phraseWords.map((phraseWord) => phraseWord.t).join(' ');
        if (!isAllergenic(phrase, allergies)) continue;

        const left = Math.min(
          ...phraseWords.map((phraseWord) => phraseWord.cx - phraseWord.w / 2)
        );
        const top = Math.min(
          ...phraseWords.map((phraseWord) => phraseWord.cy - phraseWord.h / 2)
        );
        const right = Math.max(
          ...phraseWords.map((phraseWord) => phraseWord.cx + phraseWord.w / 2)
        );
        const bottom = Math.max(
          ...phraseWords.map((phraseWord) => phraseWord.cy + phraseWord.h / 2)
        );
        boxes.push({
          key: `${i}-${i + phraseLength - 1}`,
          x: offX + (cropX + left) * scale,
          y: offY + (cropY + top) * scale,
          w: (right - left) * scale,
          h: (bottom - top) * scale,
        });
      }
    }
    return boxes;
  }, [liveOcr, viewSize, scanMode, allergies]);

  // Beep + history recording, deduped per label session
  const sessionRef = useRef({ recordedRank: 0, alertKey: '' });
  const lastRecordTimeRef = useRef(0);

  useEffect(() => {
    if (!liveText) {
      // Camera moved off the label — reset so the next one alerts again
      sessionRef.current = { recordedRank: 0, alertKey: '' };
      return;
    }
    if (!analysis || wordCount < MIN_WORDS_FOR_MANUAL) return;

    const rank =
      analysis.riskLevel === 'high'
        ? 3
        : analysis.riskLevel === 'medium'
          ? 2
          : 1;
    const ready =
      wordCount >= MIN_WORDS_FOR_PROCESSING ||
      (rank >= 2 && rank > sessionRef.current.recordedRank);
    if (!ready) return;

    // Beep once per newly seen allergen set
    const alertKey = rank >= 2 ? analysis.allergens.join('|') : '';
    if (alertKey && alertKey !== sessionRef.current.alertKey) {
      sessionRef.current.alertKey = alertKey;
      playBeep();
    }

    // Record to history when the risk level for this label first (or newly) appears
    if (rank > sessionRef.current.recordedRank) {
      sessionRef.current.recordedRank = rank;
      if (Date.now() - lastRecordTimeRef.current > 4000) {
        lastRecordTimeRef.current = Date.now();
        addScan({
          type: 'ingredients',
          riskLevel: analysis.riskLevel,
          allergens: analysis.allergens,
          ingredients: analysis.ingredients,
          preview: analysis.ingredients.slice(0, 8).join(', '),
        });
      }
    }
  }, [liveText, analysis, wordCount, playBeep, addScan]);

  // ---- Result / resume handling ----
  const handleCloseBarcodeResult = useCallback(() => {
    // Keep the last barcode so a label still in view won't reopen the result.
    setResult(null);
  }, []);

  const handleScanAgain = useCallback(() => {
    setResult(null);
    setLiveText(undefined);
    setLiveOcr(null);
    setTranslatedLive(undefined);
    ocrSigRef.current = '';
    sessionRef.current = { recordedRank: 0, alertKey: '' };
    guard.current.lastBarcode = null;
  }, []);

  const handleSetScanMode = useCallback((mode: ScanMode) => {
    guard.current.mode = mode;
    setScanMode(mode);
    setResult(null);
    setLiveText(undefined);
    setLiveOcr(null);
    setTranslatedLive(undefined);
    setBarcodeFailure(null);
    ocrSigRef.current = '';
    sessionRef.current = { recordedRank: 0, alertKey: '' };
    guard.current.lastBarcode = null;
  }, []);

  // ---- Barcode lookup (Open Food Facts) ----
  const handleBarcodeScan = useCallback(
    async (barcode: string) => {
      const scanner = guard.current;
      if (
        scanner.mode !== 'barcode' ||
        !scanner.focused ||
        scanner.resultOpen ||
        scanner.loadingBarcode
      ) {
        return;
      }
      scanner.loadingBarcode = true;
      scanner.lastBarcode = barcode;
      setIsLoadingBarcode(true);
      setBarcodeFailure(null);
      const isCurrentScan = () =>
        scanner.mode === 'barcode' &&
        scanner.focused &&
        scanner.lastBarcode === barcode;
      try {
        const productInfo =
          await ProductDatabaseService.lookupProductByBarcode(barcode);

        if (!isCurrentScan()) return;
        if (productInfo.riskLevel === 'unknown') {
          setBarcodeFailure({ barcode, kind: 'notFound' });
          return;
        }

        const allergyCheck = ProductDatabaseService.checkUserAllergies(
          productInfo.allergens,
          allergies
        );
        const ingredientMatches = detectAllergens(
          productInfo.ingredients ?? [],
          allergies
        ).filter((match) => match.confidence > 0.7);
        const matchingAllergens = [
          ...new Set([
            ...allergyCheck.matchingAllergens,
            ...ingredientMatches.map((match) => match.allergen),
          ]),
        ];
        const hasAllergens = matchingAllergens.length > 0;
        const risk = hasAllergens ? 'high' : allergyCheck.riskLevel;

        setResult({
          kind: 'product',
          product: productInfo,
          barcode,
          matching: matchingAllergens,
          risk,
        });
        if (hasAllergens) playBeep();
        addScan({
          type: 'barcode',
          riskLevel: risk,
          allergens: matchingAllergens,
          product: productInfo.name,
          brand: productInfo.brand,
          productImageUrl: productInfo.imageUrl,
          barcode,
          productAllergens: productInfo.allergens,
          preview: `${productInfo.name} (${barcode})`,
        });
      } catch (error) {
        if (isCurrentScan()) {
          setBarcodeFailure({
            barcode,
            kind:
              error instanceof BarcodeConnectionError
                ? 'connection'
                : 'unavailable',
          });
        }
      } finally {
        scanner.loadingBarcode = false;
        setIsLoadingBarcode(false);
      }
    },
    [allergies, addScan, playBeep]
  );

  const barcodeOutput = useBarcodeScannerOutput({
    barcodeFormats: ['all-formats'],
    onBarcodeScanned: (barcodes) => {
      const value = barcodes[0]?.rawValue;
      if (value && value !== guard.current.lastBarcode) handleBarcodeScan(value);
    },
    onError: (error) => {
      console.error('Barcode scan error:', error);
    },
  });

  const outputs = scanMode === 'barcode' ? [barcodeOutput] : [frameOutput];

  // ---- Allergen highlighting in the live text panel ----
  const highlightedWords = useMemo(() => {
    if (!liveText) return null;
    if (allergies.length === 0)
      return <Text style={styles.liveText}>{liveText}</Text>;

    const tokens = liveText.split(/(\s+)/);
    const wordIndices = tokens.flatMap((token, index) =>
      token.trim() ? [index] : []
    );
    const highlightedIndices = new Set<number>();
    const maxPhraseWords = Math.max(
      1,
      ...allergies.map((allergy) => allergy.trim().split(/\s+/).length)
    );

    wordIndices.forEach((startTokenIndex, startWordIndex) => {
      for (
        let phraseLength = 1;
        phraseLength <= maxPhraseWords &&
        startWordIndex + phraseLength <= wordIndices.length;
        phraseLength++
      ) {
        const endTokenIndex = wordIndices[startWordIndex + phraseLength - 1]!;
        const phrase = tokens.slice(startTokenIndex, endTokenIndex + 1).join('');
        if (!isAllergenic(phrase, allergies)) continue;

        for (
          let wordIndex = startWordIndex;
          wordIndex < startWordIndex + phraseLength;
          wordIndex++
        ) {
          highlightedIndices.add(wordIndices[wordIndex]!);
        }
      }
    });

    return (
      <Text style={styles.liveText}>
        {tokens.map((token, index) => {
          return (
            <Text
              key={index}
              style={
                highlightedIndices.has(index) ? styles.allergenWord : undefined
              }
            >
              {token}
            </Text>
          );
        })}
      </Text>
    );
  }, [liveText, allergies]);

  // ---- Photo picker ----
  const pickImage = async () => {
    const permissionResult =
      await ImagePicker.requestMediaLibraryPermissionsAsync();

    if (!permissionResult.granted) {
      Alert.alert(
        'Permission required',
        'Permission to access the media library is required.'
      );
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 1,
      allowsMultipleSelection: false,
    });

    if (!result.canceled) {
      setImage(result.assets[0]!.uri);
    }
  };

  if (!device || !hasPermission) {
    return (
      <View style={styles.center}>
        <Text>
          {!device ? 'No camera device' : 'Requesting camera permission…'}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={styles.container}
      onLayout={(e) =>
        setViewSize({
          w: e.nativeEvent.layout.width,
          h: e.nativeEvent.layout.height,
        })
      }
    >
      <Camera
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={isFocused}
        outputs={outputs}
      />

      {/* Scan guide box */}
      <View
        style={[
          styles.scanRegion,
          scanMode === 'barcode' && styles.scanRegionWide,
        ]}
        pointerEvents="none"
      >
        <View style={[styles.scanCorner, styles.scanCornerTopLeft]} />
        <View style={[styles.scanCorner, styles.scanCornerTopRight]} />
        <View style={[styles.scanCorner, styles.scanCornerBottomLeft]} />
        <View style={[styles.scanCorner, styles.scanCornerBottomRight]} />
      </View>

      {/* Allergen highlights drawn on the actual words in the camera view */}
      {highlightBoxes.map((box) => (
        <View
          key={box.key}
          pointerEvents="none"
          style={[
            styles.allergenHighlight,
            { left: box.x, top: box.y, width: box.w, height: box.h },
          ]}
        />
      ))}

      <Pressable
        style={[
          styles.floatingActionButton,
          styles.languageButton,
          { bottom: 24 + insets.bottom },
        ]}
        onPress={() => setLangPickerVisible(true)}
        accessibilityRole="button"
        accessibilityLabel={`Choose scan language, currently ${selectedLabel}`}
      >
        <Ionicons
          name="globe-outline"
          size={22}
          color={theme.colors.primary}
          accessible={false}
        />
      </Pressable>

      {/* Scan mode switch */}
      <View style={[styles.modeSwitch, { top: insets.top + 58 }]}>
        {(['ingredients', 'barcode'] as ScanMode[]).map((mode) => (
          <Pressable
            key={mode}
            style={[
              styles.modePill,
              scanMode === mode && styles.modePillActive,
            ]}
            onPress={() => handleSetScanMode(mode)}
            accessibilityRole="button"
            accessibilityLabel={
              mode === 'ingredients'
                ? 'Scan ingredient labels'
                : 'Scan barcodes'
            }
            accessibilityState={{ selected: scanMode === mode }}
          >
            <View style={styles.modePillContent}>
              <Ionicons
                name={
                  mode === 'ingredients' ? 'reader-outline' : 'barcode-outline'
                }
                size={16}
                color={
                  scanMode === mode ? '#FFFFFF' : theme.colors.onSurfaceVariant
                }
                accessible={false}
              />
              <Text
                style={[
                  styles.modePillText,
                  scanMode === mode && styles.modePillTextActive,
                ]}
              >
                {mode === 'ingredients' ? 'Ingredients' : 'Barcode'}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>

      <Pressable
        style={[
          styles.floatingActionButton,
          styles.photoButton,
          { bottom: 24 + insets.bottom },
        ]}
        onPress={pickImage}
        accessibilityRole="button"
        accessibilityLabel="Choose a product photo"
      >
        <Ionicons
          name="image-outline"
          size={22}
          color={theme.colors.primary}
          accessible={false}
        />
      </Pressable>

      {/* ---------- Ingredients mode overlays ---------- */}
      {scanMode === 'ingredients' && (
        <>
          {/* Status cards */}
          {!result && wordCount === 0 && (
            <View style={[styles.statusWrap, { bottom: 118 + insets.bottom }]}>
              <Surface style={styles.statusCard}>
                <View style={styles.statusIcon}>
                  <Ionicons
                    name="scan-outline"
                    size={21}
                    color={theme.colors.brandEmerald}
                    accessible={false}
                  />
                </View>
                <View style={styles.statusCopy}>
                  <Text style={styles.statusTitle}>
                    Center the ingredient list
                  </Text>
                  <Text style={styles.statusSubtitle}>
                    Keep the label inside the frame.
                  </Text>
                </View>
              </Surface>
            </View>
          )}

          {/* Live text panel — the recognized text itself with red allergen highlights */}
          {!result && wordCount > 0 && (
            <View style={[styles.livePanel, { bottom: 92 + insets.bottom }]}>
              <View style={styles.livePanelHeader}>
                <Text style={styles.livePanelTitle}>
                  Detected text (→ {selectedLabel})
                </Text>
                <View
                  style={[
                    styles.wordChip,
                    wordCount >= MIN_WORDS_FOR_PROCESSING &&
                      styles.wordChipReady,
                  ]}
                >
                  <Text
                    style={[
                      styles.wordChipText,
                      wordCount >= MIN_WORDS_FOR_PROCESSING &&
                        styles.wordChipTextReady,
                    ]}
                  >
                    {wordCount}
                  </Text>
                </View>
              </View>

              {allergies.length === 0 && (
                <Button
                  mode="text"
                  onPress={() => navigation.navigate('Profile')}
                  textColor="#E8C987"
                  compact
                  style={styles.setupButton}
                  contentStyle={styles.setupButtonContent}
                  accessibilityLabel="Set up your allergy profile"
                >
                  Add allergies to personalize checks
                </Button>
              )}

              {/* Inline verdict — replaces the old popup alert */}
              {analysis && (
                <View
                  style={[
                    styles.verdictStrip,
                    analysis.riskLevel === 'high'
                      ? styles.verdictDanger
                      : analysis.riskLevel === 'medium'
                        ? styles.verdictWarn
                        : styles.verdictSafe,
                  ]}
                >
                  <Ionicons
                    name={
                      analysis.riskLevel === 'low'
                        ? 'checkmark-circle'
                        : 'warning'
                    }
                    size={18}
                    color={
                      analysis.riskLevel === 'high'
                        ? theme.colors.error
                        : analysis.riskLevel === 'medium'
                          ? '#F59E0B'
                          : theme.colors.primary
                    }
                    accessible={false}
                  />
                  <Text
                    style={[
                      styles.verdictText,
                      analysis.riskLevel === 'high' && styles.verdictTextDanger,
                      analysis.riskLevel === 'medium' && styles.verdictTextWarn,
                    ]}
                    numberOfLines={2}
                  >
                    {analysis.riskLevel === 'low'
                      ? 'No allergens detected'
                      : `Contains ${analysis.allergens.join(', ')}`}
                  </Text>
                </View>
              )}

              <ScrollView style={styles.liveTextScroll}>
                <Text style={styles.liveText}>{highlightedWords}</Text>
              </ScrollView>
              {!!translatedLive && (
                <Text style={styles.translatedLive} numberOfLines={3}>
                  {translatedLive}
                </Text>
              )}
            </View>
          )}
        </>
      )}

      {/* ---------- Barcode mode overlays ---------- */}
      {scanMode === 'barcode' && !result && (
        <View style={[styles.livePanel, { bottom: 92 + insets.bottom }]}>
          {isLoadingBarcode ? (
            <View style={styles.barcodeLoading}>
              <Ionicons
                name="search-outline"
                size={18}
                color="#FFFFFF"
                accessible={false}
              />
              <Text style={styles.livePanelTitle}>
                Searching product database…
              </Text>
            </View>
          ) : barcodeFailure ? (
            <View style={styles.barcodeRecovery}>
              <Text style={styles.livePanelTitle} accessibilityRole="alert">
                {barcodeFailure.kind === 'connection'
                  ? 'Check your internet connection'
                  : barcodeFailure.kind === 'notFound'
                    ? 'Product not found'
                    : 'Product lookup unavailable'}
              </Text>
              <Text style={styles.barcodeHint}>
                {barcodeFailure.kind === 'notFound'
                  ? 'Try another barcode or scan the ingredient label.'
                  : 'You can scan the ingredient label without internet.'}
              </Text>
              <Button
                mode="contained"
                icon="text-recognition"
                contentStyle={styles.barcodeRecoveryButton}
                onPress={() => handleSetScanMode('ingredients')}
              >
                Scan the ingredient label
              </Button>
              <Button
                mode="text"
                textColor="#FFFFFF"
                contentStyle={styles.barcodeRecoveryButton}
                onPress={() => handleBarcodeScan(barcodeFailure.barcode)}
              >
                Try again
              </Button>
            </View>
          ) : (
            <View style={styles.barcodeInstructions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="About barcode scanning"
                onPress={() =>
                  Alert.alert(
                    'About barcode scanning',
                    'Scan the barcode printed on the package. FoodSense uses Open Food Facts to look up product details and needs an internet connection for this lookup. You can scan the ingredient label offline.'
                  )
                }
                style={({ pressed }) => [
                  styles.barcodeInfoButton,
                  pressed && styles.barcodeInfoButtonPressed,
                ]}
              >
                <Ionicons
                  name="information-circle-outline"
                  size={18}
                  color={theme.colors.inverseOnSurface}
                  accessible={false}
                />
              </Pressable>
              <Text style={[styles.livePanelTitle, styles.barcodeInstructionTitle]}>
                Align barcode in the frame
              </Text>
              <Text style={[styles.barcodeHint, styles.barcodeInstructionHint]}>
                Hold steady to scan the barcode
              </Text>
            </View>
          )}
        </View>
      )}

      {/* ---------- Product result modal (barcode mode only) ---------- */}
      <Modal
        visible={result !== null}
        transparent
        animationType="fade"
        onRequestClose={handleCloseBarcodeResult}
      >
        <View style={styles.modalOverlay}>
          <Surface style={styles.resultCard}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close barcode result"
              onPress={handleCloseBarcodeResult}
              style={({ pressed }) => [
                styles.resultCloseButton,
                pressed && styles.resultCloseButtonPressed,
              ]}
            >
              <Ionicons
                name="close"
                size={24}
                color={theme.colors.onSurfaceVariant}
                accessible={false}
              />
            </Pressable>
            {result?.kind === 'product' && (
              <>
                <Ionicons
                  name={
                    result.risk === 'high'
                      ? 'alert-circle'
                      : result.risk === 'medium'
                        ? 'warning'
                        : 'shield-checkmark'
                  }
                  size={52}
                  color={
                    result.risk === 'high'
                      ? theme.colors.error
                      : result.risk === 'medium'
                        ? '#B45309'
                        : theme.colors.primary
                  }
                  style={styles.resultIcon}
                  accessible={false}
                />
                <Text
                  style={
                    result.risk === 'high'
                      ? styles.resultTitleWarning
                      : styles.resultTitleSafe
                  }
                >
                  {result.product.name}
                </Text>
                <Text style={styles.productBrand}>
                  {result.product.brand} · {result.product.source}
                </Text>
                {result.risk === 'high' ? (
                  <>
                    <View style={[styles.resultRow, styles.resultRowDanger]}>
                      <Text
                        style={[styles.resultLabel, styles.resultLabelDanger]}
                      >
                        Contains your allergens
                      </Text>
                      <Text style={styles.resultAllergen}>
                        {result.matching.join(', ')}
                      </Text>
                    </View>
                    <Text style={styles.resultFooterText}>
                      This product contains allergens you've configured.
                    </Text>
                  </>
                ) : result.risk === 'medium' ? (
                  <Text style={styles.resultFooterText}>
                    This product contains allergens, but none of the ones you
                    configured.
                  </Text>
                ) : (
                  <Text style={styles.resultFooterText}>
                    None of your configured allergies were found.
                  </Text>
                )}
                {result.product.nutritionGrade && (
                  <Chip style={styles.ingredientChip} mode="outlined">
                    Nutrition grade:{' '}
                    {result.product.nutritionGrade.toUpperCase()}
                  </Chip>
                )}
              </>
            )}

            <Button
              mode="contained"
              onPress={handleScanAgain}
              buttonColor={
                result?.kind === 'product' && result.risk === 'high'
                  ? theme.colors.error
                  : theme.colors.primary
              }
              textColor="#FFFFFF"
              style={styles.scanAgainButton}
              icon="camera"
            >
              Scan Again
            </Button>

            {result?.kind === 'product' && (
              <Button
                mode="outlined"
                onPress={() => {
                  const prod = result.product;
                  const code = result.barcode;
                  const detected =
                    result.matching.length > 0
                      ? result.matching
                      : prod.allergens || [];
                  handleCloseBarcodeResult();
                  (
                    navigation as unknown as NativeStackNavigationProp<RootStackParamList>
                  ).navigate('CallManufacturer', {
                    productName: prod.name,
                    brand: prod.brand,
                    barcode: code,
                    detectedAllergens: detected,
                    listedIngredients: prod.ingredients || [],
                  });
                }}
                textColor={theme.colors.primary}
                style={{ marginTop: 10, width: '100%', borderRadius: 12 }}
                icon="phone-outgoing"
              >
                Call Manufacturer to Report Allergen
              </Button>
            )}
          </Surface>
        </View>
      </Modal>

      {/* Language selection modal */}
      <Modal
        visible={langPickerVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setLangPickerVisible(false)}
      >
        <Pressable
          style={styles.langModalBackdrop}
          onPress={() => setLangPickerVisible(false)}
        >
          <View
            style={[
              styles.langModalSheet,
              { paddingBottom: insets.bottom + 8 },
            ]}
          >
            <Text style={styles.langModalTitle}>Select target language</Text>
            <FlatList
              data={LANGUAGES}
              keyExtractor={(item) => item.value}
              renderItem={({ item }) => (
                <Pressable
                  style={[
                    styles.langOption,
                    item.value === targetLanguage && styles.langOptionSelected,
                  ]}
                  onPress={() => {
                    setTargetLanguage(item.value);
                    setLangPickerVisible(false);
                  }}
                >
                  <Text
                    style={[
                      styles.langOptionText,
                      item.value === targetLanguage &&
                        styles.langOptionTextSelected,
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
          </View>
        </Pressable>
      </Modal>

      {/* Photo recognizer result modal */}
      <Modal visible={!!image} animationType="slide">
        <View style={styles.modalContainer}>
          {image && (
            <Image
              source={{ uri: image }}
              style={styles.image}
              resizeMode="contain"
            />
          )}
          <View style={styles.photoOverlay}>
            <Text style={styles.photoTitle}>
              Translated text from image (→ {selectedLabel}):
            </Text>
            <Text style={styles.photoText}>{imageText}</Text>
          </View>
          <Pressable
            style={[styles.photoClose, { top: insets.top + 12 }]}
            onPress={() => setImage(null)}
          >
            <Text style={styles.buttonText}>Close</Text>
          </Pressable>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  scanRegion: {
    position: 'absolute',
    left: '15%',
    top: '34%',
    width: '70%',
    height: '24%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.42)',
    borderRadius: 12,
  },
  scanRegionWide: {
    left: '10%',
    width: '80%',
    top: '33%',
    height: '20%',
  },
  scanCorner: {
    position: 'absolute',
    width: 23,
    height: 23,
    borderColor: theme.colors.brandEmerald,
  },
  scanCornerTopLeft: {
    top: -1,
    left: -1,
    borderTopWidth: 3,
    borderLeftWidth: 3,
    borderTopLeftRadius: 11,
  },
  scanCornerTopRight: {
    top: -1,
    right: -1,
    borderTopWidth: 3,
    borderRightWidth: 3,
    borderTopRightRadius: 11,
  },
  scanCornerBottomLeft: {
    bottom: -1,
    left: -1,
    borderBottomWidth: 3,
    borderLeftWidth: 3,
    borderBottomLeftRadius: 11,
  },
  scanCornerBottomRight: {
    bottom: -1,
    right: -1,
    borderBottomWidth: 3,
    borderRightWidth: 3,
    borderBottomRightRadius: 11,
  },
  allergenHighlight: {
    position: 'absolute',
    backgroundColor: 'rgba(255,59,48,0.32)',
    borderWidth: 2.5,
    borderColor: '#FF3B30',
    borderRadius: 5,
    shadowColor: '#FF0000',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 5,
    elevation: 6,
  },
  floatingActionButton: {
    position: 'absolute',
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(0,133,77,0.14)',
    ...theme.shadows.md,
  },
  languageButton: { left: 18 },
  photoButton: { right: 18 },
  buttonText: {
    color: theme.colors.onSurface,
    fontSize: 13,
    fontWeight: '700',
  },
  modeSwitch: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: 'rgba(255,254,250,0.96)',
    borderRadius: 18,
    padding: 5,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(0,133,77,0.14)',
    ...theme.shadows.sm,
  },
  modePill: {
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 14,
    minHeight: 44,
    justifyContent: 'center',
  },
  modePillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modePillActive: {
    backgroundColor: theme.colors.primary,
  },
  modePillText: {
    color: theme.colors.onSurfaceVariant,
    fontSize: 13,
    fontWeight: '600',
  },
  modePillTextActive: {
    color: '#FFFFFF',
  },
  statusWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: 18,
  },
  statusCard: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 20,
    backgroundColor: 'rgba(27,42,33,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    elevation: 0,
  },
  statusIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  statusCopy: {
    flex: 1,
    gap: 5,
  },
  statusTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFEFA',
  },
  statusSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: '#E1E9E0',
  },
  setupButton: {
    alignSelf: 'flex-start',
    marginLeft: -9,
    marginTop: 4,
  },
  setupButtonContent: {
    minHeight: 38,
  },
  verdictStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  verdictDanger: {
    backgroundColor: 'rgba(165,63,57,0.28)',
    borderWidth: 1,
    borderColor: 'rgba(255,182,168,0.4)',
  },
  verdictWarn: {
    backgroundColor: 'rgba(139,92,44,0.32)',
    borderWidth: 1,
    borderColor: 'rgba(232,201,135,0.42)',
  },
  verdictSafe: {
    backgroundColor: 'rgba(0,133,77,0.42)',
    borderWidth: 1,
    borderColor: 'rgba(185,210,190,0.36)',
  },
  verdictText: {
    flex: 1,
    color: '#D5E9D7',
    fontSize: 13.5,
    fontWeight: '700',
  },
  verdictTextDanger: { color: '#FFD4C8' },
  verdictTextWarn: { color: '#FFE7B3' },
  livePanel: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: 'rgba(27,42,33,0.94)',
    padding: 15,
    borderRadius: 21,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  livePanelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  livePanelTitle: {
    color: '#FFFEFA',
    fontWeight: '600',
    fontSize: 14,
    flex: 1,
  },
  wordChip: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    minWidth: 28,
    borderRadius: 14,
    paddingVertical: 2,
    paddingHorizontal: 8,
    alignItems: 'center',
  },
  wordChipReady: { backgroundColor: theme.colors.primary },
  wordChipText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  wordChipTextReady: { color: '#fff' },
  liveTextScroll: { maxHeight: 160 },
  liveText: { color: '#FFFEFA', fontSize: 15, lineHeight: 22 },
  allergenWord: {
    color: '#FFFFFF',
    fontWeight: '800',
    backgroundColor: 'rgba(255,59,48,0.85)',
    borderRadius: 4,
  },
  translatedLive: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    fontStyle: 'italic',
    marginTop: 8,
  },
  barcodeLoading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  barcodeHint: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 13,
    marginTop: 4,
  },
  barcodeRecovery: {
    gap: 8,
  },
  barcodeRecoveryButton: {
    minHeight: 48,
  },
  barcodeInstructions: {
    minHeight: 48,
    paddingHorizontal: 44,
    justifyContent: 'center',
  },
  barcodeInstructionTitle: {
    flex: 0,
    textAlign: 'center',
  },
  barcodeInstructionHint: {
    textAlign: 'center',
  },
  barcodeInfoButton: {
    position: 'absolute',
    top: -8,
    left: -8,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
  },
  barcodeInfoButtonPressed: {
    opacity: 0.65,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(27,42,33,0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  resultCard: {
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    elevation: 12,
  },
  resultCloseButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    zIndex: 1,
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
  },
  resultCloseButtonPressed: {
    backgroundColor: theme.colors.surfaceContainerLow,
  },
  resultIcon: { marginBottom: 8 },
  resultTitleWarning: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.error,
    textAlign: 'center',
    marginBottom: 16,
  },
  resultTitleSafe: {
    fontSize: 20,
    fontWeight: '900',
    color: theme.colors.primary,
    textAlign: 'center',
    marginBottom: 12,
  },
  resultRow: {
    width: '100%',
    backgroundColor: theme.colors.surfaceContainerLow,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    alignItems: 'center',
  },
  resultRowDanger: { backgroundColor: theme.colors.errorContainer },
  resultLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  resultLabelDanger: { color: theme.colors.error },
  resultAllergen: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.error,
    textAlign: 'center',
  },
  resultFooterText: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    textAlign: 'center',
    marginBottom: 12,
    lineHeight: 19,
  },
  ingredientChip: { borderRadius: 12 },
  productBrand: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    marginBottom: 14,
    textAlign: 'center',
  },
  scanAgainButton: { borderRadius: 14, marginTop: 6, width: '100%' },
  langModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(20,30,24,0.55)',
    justifyContent: 'flex-end',
  },
  langModalSheet: {
    backgroundColor: theme.colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 16,
    maxHeight: Dimensions.get('window').height * 0.6,
  },
  langModalTitle: {
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 12,
    textAlign: 'center',
  },
  langOption: {
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 8,
  },
  langOptionSelected: { backgroundColor: theme.colors.primaryContainer },
  langOptionText: { fontSize: 15, color: theme.colors.onSurface },
  langOptionTextSelected: { color: theme.colors.primary, fontWeight: '600' },
  modalContainer: { backgroundColor: 'black', flex: 1 },
  image: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height,
  },
  photoOverlay: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 56,
    backgroundColor: 'rgba(0,0,0,0.5)',
    padding: 12,
    borderRadius: 12,
  },
  photoTitle: { color: 'white', fontWeight: '600', marginBottom: 8 },
  photoText: { color: 'white' },
  photoClose: {
    position: 'absolute',
    top: 56,
    right: 16,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
  },
});
