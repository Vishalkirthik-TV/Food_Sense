import React from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Button, Surface } from 'react-native-paper';

import { useAppData, type ScanRecord } from '../context/AppContext';
import {
  RecommendationError,
  requestAlternatives,
  type AlternativeProduct,
} from '../services/productRecommendations';
import { theme } from '../theme/theme';

type Recommendation =
  | { status: 'idle' | 'loading' | 'empty' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: AlternativeProduct[]; usedFallback: boolean };

const stores = [
  { name: 'Amazon India', searchUrl: 'https://www.amazon.in/s?k=' },
  { name: 'Flipkart', searchUrl: 'https://www.flipkart.com/search?q=' },
  { name: 'Google', searchUrl: 'https://www.google.com/search?q=' },
];

export default function BarcodeRecommendations({
  record,
}: {
  record: ScanRecord;
}) {
  const { callApiBaseUrl, allergies } = useAppData();
  const [result, setResult] = React.useState<Recommendation>({
    status: 'idle',
  });
  const [visible, setVisible] = React.useState(false);
  const pending = React.useRef(false);

  async function getAlternative() {
    if (pending.current) return;
    const product = record.product?.trim();
    if (!product) {
      setResult({
        status: 'error',
        message: 'This scan has no saved product name.',
      });
      return;
    }

    pending.current = true;
    setResult({ status: 'loading' });
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
      const { items, usedFallback } = await requestAlternatives(
        {
          apiBaseUrl: callApiBaseUrl,
          product,
          brand: record.brand,
          matches: record.allergens,
          userAllergies: allergies,
        },
        controller.signal
      );
      if (items.length === 0) {
        setResult({ status: 'empty' });
      } else {
        setResult({ status: 'ready', items, usedFallback });
      }
    } catch (error) {
      setResult({
        status: 'error',
        message:
          error instanceof RecommendationError
            ? error.message
            : 'Couldn’t reach the recommendation service. Check your connection and try again.',
      });
    } finally {
      clearTimeout(timeout);
      pending.current = false;
    }
  }

  function openRecommendations() {
    setVisible(true);
    if (result.status === 'idle') void getAlternative();
  }

  function closeRecommendations() {
    setVisible(false);
  }

  return (
    <Surface style={styles.card}>
      <Text style={styles.title}>Find safe alternatives</Text>
      <Text style={styles.copy}>
        Uses live web search with AI to find allergen-safe alternatives and
        direct product links.
      </Text>
      <Button
        mode="contained"
        icon="creation"
        contentStyle={styles.button}
        onPress={openRecommendations}
      >
        {result.status === 'ready'
          ? 'View AI recommendations'
          : 'Get AI recommendations'}
      </Button>

      <Modal
        visible={visible}
        transparent
        animationType="fade"
        onRequestClose={closeRecommendations}
      >
        <View style={styles.overlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={closeRecommendations}
            accessible={false}
          />
          <View style={styles.dialog} accessibilityViewIsModal>
            <View style={styles.header}>
              <View style={styles.headerIcon}>
                <Ionicons
                  name="sparkles-outline"
                  size={24}
                  color={theme.colors.primary}
                  accessible={false}
                />
              </View>
              <View style={styles.headerCopy}>
                <Text style={styles.dialogTitle} accessibilityRole="header">
                  Product alternatives
                </Text>
                <Text style={styles.copy} numberOfLines={2}>
                  For {record.product || 'this barcode scan'}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close product alternatives"
                onPress={closeRecommendations}
                style={({ pressed }) => [
                  styles.close,
                  pressed && styles.pressed,
                ]}
              >
                <Ionicons
                  name="close"
                  size={24}
                  color={theme.colors.onSurfaceVariant}
                  accessible={false}
                />
              </Pressable>
            </View>

            <ScrollView
              style={styles.resultsScroll}
              contentContainerStyle={styles.results}
            >
              {result.status === 'ready' ? (
                <>
                  <View style={styles.notice}>
                    <Ionicons
                      name="information-circle-outline"
                      size={20}
                      color={theme.colors.tertiary}
                      accessible={false}
                    />
                    <Text style={[styles.copy, styles.noticeCopy]}>
                      {result.usedFallback
                        ? 'AI is temporarily busy — here are direct allergen-free alternative links you can browse right away. Always check the package label before buying.'
                        : 'AI found these safer alternatives via live web search. Always verify the ingredient and allergen label before buying.'}
                    </Text>
                  </View>
                  {result.items.map((item) => (
                    <View key={item.name} style={styles.productCard}>
                      <Text style={styles.product}>{item.name}</Text>
                      <Text style={styles.reasonText}>{item.reason}</Text>

                      {/* Primary link found by Gemini */}
                      <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={`Open ${item.name} product link`}
                        style={({ pressed }) => [
                          styles.primaryProductLink,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => {
                          Linking.openURL(item.url).catch(() =>
                            Alert.alert(
                              'Couldn’t open link',
                              'Try one of the store search links below.'
                            )
                          );
                        }}
                      >
                        <Ionicons
                          name="globe-outline"
                          size={16}
                          color="#FFFFFF"
                          accessible={false}
                        />
                        <Text style={styles.primaryLinkText} numberOfLines={1}>
                          Open Product Link ({item.sourceLabel})
                        </Text>
                        <Ionicons
                          name="open-outline"
                          size={15}
                          color="#FFFFFF"
                          accessible={false}
                        />
                      </Pressable>

                      <View style={styles.links}>
                        {stores.map((store) => (
                          <Pressable
                            key={store.name}
                            accessibilityRole="link"
                            accessibilityLabel={`Search for ${item.name} on ${store.name}`}
                            style={({ pressed }) => [
                              styles.storeLink,
                              pressed && styles.pressed,
                            ]}
                            onPress={() => {
                              Linking.openURL(
                                store.searchUrl + encodeURIComponent(item.name)
                              ).catch(() =>
                                Alert.alert(
                                  'Couldn’t open link',
                                  'Try again or search for the product in your browser.'
                                )
                              );
                            }}
                          >
                            <Text style={styles.linkText}>{store.name}</Text>
                            <Ionicons
                              name="open-outline"
                              size={14}
                              color={theme.colors.primary}
                              accessible={false}
                            />
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  ))}
                </>
              ) : result.status === 'error' || result.status === 'empty' ? (
                <View style={styles.feedback}>
                  <Text
                    style={styles.copy}
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                  >
                    {result.status === 'error'
                      ? result.message
                      : 'No alternatives were suggested for this product.'}
                  </Text>
                  <Button
                    mode="outlined"
                    contentStyle={styles.button}
                    onPress={getAlternative}
                  >
                    Try again
                  </Button>
                </View>
              ) : (
                <View style={styles.feedback}>
                  <ActivityIndicator color={theme.colors.primary} />
                  <Text style={styles.copy} accessibilityLiveRegion="polite">
                    Finding alternatives…
                  </Text>
                </View>
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Surface>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    padding: 16,
    gap: 8,
    backgroundColor: theme.colors.surface,
    marginTop: 11,
    ...theme.shadows.sm,
  },
  title: { fontSize: 16, fontWeight: '800', color: theme.colors.onSurface },
  copy: { color: theme.colors.onSurfaceVariant, fontSize: 13, lineHeight: 19 },
  button: { minHeight: 48 },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    backgroundColor: 'rgba(18, 31, 24, 0.72)',
  },
  dialog: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    borderRadius: 24,
    backgroundColor: theme.colors.background,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 12,
    backgroundColor: theme.colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.colors.outline,
  },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryContainer,
  },
  headerCopy: { flex: 1 },
  dialogTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  close: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.65 },
  resultsScroll: { flexGrow: 0, flexShrink: 1 },
  results: { padding: 16, gap: 12 },
  notice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    gap: 8,
    borderRadius: 14,
    backgroundColor: theme.colors.tertiaryContainer,
  },
  noticeCopy: { flex: 1, color: theme.colors.onSurface },
  productCard: {
    gap: 12,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.outline,
    backgroundColor: theme.colors.surface,
  },
  product: { fontSize: 16, fontWeight: '800', color: theme.colors.onSurface },
  reasonText: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
  },
  primaryProductLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
  },
  primaryLinkText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  storeLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 48,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primaryContainer,
  },
  linkText: { color: theme.colors.onSurface, fontSize: 13, fontWeight: '700' },
  feedback: {
    minHeight: 100,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
});
