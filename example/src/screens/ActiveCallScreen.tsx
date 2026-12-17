import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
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
  generateTranscriptSummary,
  isValidE164,
  normalizePhoneInput,
  pollManufacturerCall,
  sendCallControl,
  type CallOutcome,
  type CallStatus,
  type CallTranscriptEntry,
} from '../services/manufacturerCallService';
import { theme } from '../theme/theme';

type Props = NativeStackScreenProps<RootStackParamList, 'ActiveCall'>;

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function ActiveCallScreen({ route, navigation }: Props) {
  const {
    callId,
    scanId,
    apiBaseUrl,
    simulation,
    controlUrl: initialControlUrl,
    productName,
    brand,
    barcode,
    manufacturerPhone,
    userTakeoverPhone: initialUserPhone,
    callerName,
    issueType,
    allergens,
  } = route.params;

  const { addManufacturerCall, setUserPhone } = useAppData();

  const [status, setStatus] = useState<CallStatus>(
    simulation ? 'ringing' : 'queued'
  );
  const [controlUrl, setControlUrl] = useState<string | null>(
    initialControlUrl
  );
  const [transcript, setTranscript] = useState<CallTranscriptEntry[]>([]);
  const [generatedSummary, setGeneratedSummary] = useState<string | null>(null);
  const [endedReason, setEndedReason] = useState<string | null>(null);
  const [takenOver, setTakenOver] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const [guideText, setGuideText] = useState('');
  const [sendingGuide, setSendingGuide] = useState(false);
  const [takingOver, setTakingOver] = useState(false);
  const [endingCall, setEndingCall] = useState(false);

  // Inline modal if user clicks Take Over without having entered their phone number
  const [phoneModalVisible, setPhoneModalVisible] = useState(false);
  const [takeoverPhoneInput, setTakeoverPhoneInput] = useState(
    initialUserPhone || ''
  );

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const savedRecordRef = useRef(false);
  const simEndedRef = useRef(false);

  const isCallActive = status !== 'ended';

  // Elapsed timer while call is active
  useEffect(() => {
    if (!isCallActive) return;
    const interval = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [isCallActive]);

  // Auto-scroll transcript to bottom
  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [transcript.length]);

  // Persist call record once it ends
  useEffect(() => {
    if (status !== 'ended' || savedRecordRef.current) return;
    savedRecordRef.current = true;

    const outcome: CallOutcome = takenOver
      ? 'taken_over'
      : endedReason?.toLowerCase().includes('error') ||
          endedReason?.toLowerCase().includes('failed')
        ? 'failed'
        : transcript.length >= 2
          ? 'reported'
          : 'ended';

    addManufacturerCall({
      callId,
      scanId,
      productName,
      brand,
      barcode,
      manufacturerPhone,
      issueType,
      allergens,
      outcome,
      summary: '',
      transcript,
      simulation,
      takenOverByUser: takenOver,
    });
  }, [
    status,
    takenOver,
    endedReason,
    transcript,
    addManufacturerCall,
    callId,
    scanId,
    productName,
    brand,
    barcode,
    manufacturerPhone,
    issueType,
    allergens,
    simulation,
  ]);

  // Live polling for real Vapi calls
  useEffect(() => {
    if (simulation || status === 'ended') return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await pollManufacturerCall(apiBaseUrl, callId);
        if (cancelled) return;
        const nextStatus: CallStatus =
          res.status === 'ended' || Boolean(res.endedReason)
            ? 'ended'
            : res.status;
        setStatus(nextStatus);
        if (res.controlUrl) setControlUrl(res.controlUrl);
        if (res.transcript.length > 0) setTranscript(res.transcript);
        if (res.endedReason) setEndedReason(res.endedReason);
      } catch {
        // Ignore transient network hiccups during polling
      }
    };

    poll();
    const interval = setInterval(poll, 1200);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [simulation, status, apiBaseUrl, callId]);

  // Simulation Mode realistic manufacturer script
  useEffect(() => {
    if (!simulation) return;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const pushMsg = (
      role: CallTranscriptEntry['role'],
      text: string,
      delayMs: number,
      nextStatus?: CallStatus
    ) => {
      timers.push(
        setTimeout(() => {
          if (simEndedRef.current) return;
          if (nextStatus) setStatus(nextStatus);
          setTranscript((prev) => [
            ...prev,
            {
              id: `sim-${Date.now()}-${Math.random()}`,
              role,
              text,
              timestamp: Date.now(),
            },
          ]);
        }, delayMs)
      );
    };

    const brandLabel = brand || 'Customer Care';
    const allergenText = allergens.join(', ');
    const caller = callerName || 'the consumer';

    pushMsg(
      'system',
      `Dialing ${manufacturerPhone} via +1 337 426 5432 (Demo Simulation)...`,
      400,
      'ringing'
    );
    pushMsg(
      'manufacturer',
      `Thank you for calling ${brandLabel} Consumer Affairs. My name is Sarah, how can I help you today?`,
      2400,
      'in-progress'
    );
    pushMsg(
      'assistant',
      `Hello Sarah! I'm an AI assistant calling on behalf of ${caller} regarding ${productName}${barcode ? ` (barcode ${barcode})` : ''}. We noticed ${allergenText} is not clearly declared on the allergen list and wanted to report this to Quality Assurance.`,
      5200
    );
    pushMsg(
      'manufacturer',
      `Thank you for flagging that — food allergy safety is a top priority for us. Do you happen to have the lot number or store location where ${productName} was purchased?`,
      9500
    );
    pushMsg(
      'system',
      'Tip: Try typing an answer below (e.g. "Lot 4829A") or tap "Interrupt & Take Over" to speak yourself!',
      11000
    );

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    simulation,
    brand,
    allergens,
    callerName,
    productName,
    barcode,
    manufacturerPhone,
  ]);

  const handleSendGuide = async () => {
    const trimmed = guideText.trim();
    if (!trimmed || !isCallActive) return;

    setSendingGuide(true);
    setGuideText('');

    // After takeover: human is speaking live directly in the chat
    if (takenOver) {
      setTranscript((prev) => [
        ...prev,
        {
          id: `human-${Date.now()}`,
          role: 'human',
          text: trimmed,
          timestamp: Date.now(),
        },
      ]);

      if (simulation) {
        setTimeout(() => {
          if (simEndedRef.current) return;
          setTranscript((prev) => [
            ...prev,
            {
              id: `rep-human-${Date.now()}`,
              role: 'manufacturer',
              text: `Thank you for explaining directly — I've noted "${trimmed}" in your Quality Assurance ticket #QA-88421 and flagged ${allergens.join(', ')} for our labeling review team.`,
              timestamp: Date.now(),
            },
          ]);
        }, 1600);
      }
      setSendingGuide(false);
      return;
    }

    if (simulation) {
      setTranscript((prev) => [
        ...prev,
        {
          id: `guide-${Date.now()}`,
          role: 'system',
          text: `You guided AI: "${trimmed}"`,
          timestamp: Date.now(),
        },
      ]);
      setTimeout(() => {
        if (simEndedRef.current) return;
        setTranscript((prev) => [
          ...prev,
          {
            id: `ai-guide-${Date.now()}`,
            role: 'assistant',
            text: `Thanks for waiting — ${callerName || 'the customer'} just confirmed: ${trimmed}. Could you include that in the Quality Assurance case?`,
            timestamp: Date.now(),
          },
        ]);
      }, 900);
      setTimeout(() => {
        if (simEndedRef.current) return;
        setTranscript((prev) => [
          ...prev,
          {
            id: `rep-guide-${Date.now()}`,
            role: 'manufacturer',
            text: `Got it, I've logged that under Quality Assurance reference #QA-88421. Our labeling team will review the ${allergens.join(', ')} declaration.`,
            timestamp: Date.now(),
          },
        ]);
      }, 2800);
      setSendingGuide(false);
      return;
    }

    try {
      await sendCallControl({
        apiBaseUrl,
        callId,
        controlUrl,
        action: 'guide',
        text: trimmed,
      });
      setTranscript((prev) => [
        ...prev,
        {
          id: `guide-${Date.now()}`,
          role: 'system',
          text: `You guided AI: "${trimmed}"`,
          timestamp: Date.now(),
        },
      ]);
    } catch (error) {
      Alert.alert(
        'Could not send instruction',
        error instanceof Error ? error.message : 'Unexpected error'
      );
    } finally {
      setSendingGuide(false);
    }
  };

  const executeTakeover = async (rawPhone: string) => {
    const normalized = normalizePhoneInput(rawPhone);
    if (!simulation && !isValidE164(normalized)) {
      Alert.alert(
        'Valid phone number required',
        'Please enter your phone number in E.164 format (e.g. +15551234567).'
      );
      return;
    }
    if (normalized) {
      setUserPhone(normalized);
      setTakeoverPhoneInput(normalized);
    }

    setPhoneModalVisible(false);
    setTakingOver(true);

    if (simulation) {
      setTakenOver(true);
      setStatus('forwarding');
      setTranscript((prev) => [
        ...prev,
        {
          id: `ai-handover-${Date.now()}`,
          role: 'assistant',
          text: `One moment please, I am connecting you directly with ${callerName || 'the customer'} now.`,
          timestamp: Date.now(),
        },
        {
          id: `sys-handover-${Date.now() + 1}`,
          role: 'system',
          text: `AI agent terminated. You are now live on the call with ${manufacturerPhone} — both conversations appear below.`,
          timestamp: Date.now(),
        },
      ]);
      setTimeout(() => {
        if (simEndedRef.current) return;
        setStatus('in-progress');
        setTranscript((prev) => [
          ...prev,
          {
            id: `rep-takeover-${Date.now()}`,
            role: 'manufacturer',
            text: `Hi ${callerName || 'there'}, I can hear you now! Please go ahead and share any extra details about ${productName}.`,
            timestamp: Date.now(),
          },
        ]);
        setTakingOver(false);
      }, 1200);
      return;
    }

    try {
      await sendCallControl({
        apiBaseUrl,
        callId,
        controlUrl,
        action: 'takeover',
        userTakeoverPhone: normalized,
        callerName,
      });
      setTakenOver(true);
      setStatus('forwarding');
      setTranscript((prev) => [
        ...prev,
        {
          id: `takeover-${Date.now()}`,
          role: 'system',
          text: `AI interrupted! Transferring the manufacturer directly to ${normalized}. Answer your incoming phone call now.`,
          timestamp: Date.now(),
        },
      ]);
    } catch (error) {
      Alert.alert(
        'Takeover failed',
        error instanceof Error ? error.message : 'Could not transfer call.'
      );
    } finally {
      setTakingOver(false);
    }
  };

  const handleTakeoverPress = () => {
    if (!isCallActive || takingOver) return;
    if (!simulation && !isValidE164(normalizePhoneInput(takeoverPhoneInput))) {
      setPhoneModalVisible(true);
      return;
    }
    executeTakeover(takeoverPhoneInput);
  };

  const handleEndCall = async () => {
    if (!isCallActive || endingCall) return;
    setEndingCall(true);

    if (simulation) {
      simEndedRef.current = true;
      setStatus('ended');
      setEndedReason('user-ended');
      setEndingCall(false);
      return;
    }

    try {
      await sendCallControl({
        apiBaseUrl,
        callId,
        controlUrl,
        action: 'end',
      });
    } catch {
      // Even if Vapi already closed the call leg, always finish the call in the UI
    } finally {
      setStatus('ended');
      setEndedReason((prev) => prev || 'user-ended');
      setEndingCall(false);
    }
  };

  const statusMeta = (() => {
    if (takenOver && status !== 'ended') {
      return {
        label:
          status === 'forwarding'
            ? 'Connecting You Live...'
            : 'Human Live · AI Terminated',
        color: theme.colors.tertiary,
        bg: theme.colors.tertiaryContainer,
      };
    }
    switch (status) {
      case 'queued':
      case 'ringing':
        return {
          label: 'Dialing Company...',
          color: theme.colors.tertiary,
          bg: theme.colors.tertiaryContainer,
        };
      case 'in-progress':
        return {
          label: 'AI Agent Speaking on Your Behalf',
          color: theme.colors.primary,
          bg: theme.colors.primaryContainer,
        };
      case 'forwarding':
        return {
          label: 'Transferring Call to Your Phone...',
          color: theme.colors.error,
          bg: theme.colors.errorContainer,
        };
      case 'ended':
        return {
          label: takenOver ? 'Call Ended (Human Takeover)' : 'Call Completed',
          color: theme.colors.secondary,
          bg: theme.colors.secondaryContainer,
        };
    }
  })();

  const callingHeaderTitle =
    status === 'ended'
      ? `Called ${manufacturerPhone}`
      : takenOver
        ? `Live with ${manufacturerPhone}`
        : `Calling ${manufacturerPhone}`;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {/* Top Status Banner — prominently shows Calling <number> */}
      <Surface style={styles.statusCard}>
        <View style={styles.statusTopRow}>
          <View style={[styles.statusPill, { backgroundColor: statusMeta.bg }]}>
            <View
              style={[styles.statusDot, { backgroundColor: statusMeta.color }]}
            />
            <Text style={[styles.statusPillText, { color: statusMeta.color }]}>
              {statusMeta.label}
            </Text>
          </View>
          <Text style={styles.timer}>{formatTimer(elapsedSeconds)}</Text>
        </View>

        <View style={styles.callingNumberRow}>
          <Ionicons
            name={takenOver ? 'person' : 'call'}
            size={18}
            color={takenOver ? theme.colors.tertiary : theme.colors.primary}
          />
          <Text style={styles.callingNumberText} numberOfLines={1}>
            {callingHeaderTitle}
          </Text>
        </View>
        <Text style={styles.subInfo} numberOfLines={1}>
          {productName}
          {brand ? ` · ${brand}` : ''}
          {simulation ? ' · Demo Mode' : ''}
        </Text>
        <View style={styles.allergenBadgeRow}>
          {allergens.map((a) => (
            <View key={a} style={styles.allergenTag}>
              <Text style={styles.allergenTagText}>{a}</Text>
            </View>
          ))}
        </View>
      </Surface>

      {/* Live Transcript */}
      <ScrollView
        ref={scrollRef}
        style={styles.transcriptScroll}
        contentContainerStyle={styles.transcriptContent}
      >
        {transcript.length === 0 ? (
          <View style={styles.emptyTranscript}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.emptyTranscriptText}>
              Waiting for the manufacturer to answer... Live transcript will
              appear here.
            </Text>
          </View>
        ) : (
          transcript.map((entry) => {
            if (entry.role === 'system') {
              return (
                <View key={entry.id} style={styles.systemBubble}>
                  <Ionicons
                    name="information-circle-outline"
                    size={14}
                    color={theme.colors.tertiary}
                  />
                  <Text style={styles.systemBubbleText}>{entry.text}</Text>
                </View>
              );
            }
            const isAi = entry.role === 'assistant';
            const isHuman = entry.role === 'human';
            return (
              <View
                key={entry.id}
                style={[
                  styles.bubble,
                  isAi
                    ? styles.aiBubble
                    : isHuman
                      ? styles.humanBubble
                      : styles.repBubble,
                ]}
              >
                <Text
                  style={[
                    styles.bubbleSender,
                    isAi
                      ? styles.aiSender
                      : isHuman
                        ? styles.humanSender
                        : styles.repSender,
                  ]}
                >
                  {isAi
                    ? 'AI Agent (On Your Behalf)'
                    : isHuman
                      ? 'You (Live)'
                      : 'Company Rep'}
                </Text>
                <Text
                  style={[
                    styles.bubbleText,
                    isAi || isHuman ? styles.aiBubbleText : styles.repBubbleText,
                  ]}
                >
                  {entry.text}
                </Text>
              </View>
            );
          })
        )}

        {status === 'ended' && (
          <View style={styles.callEndedFooter}>
            <View style={styles.systemBubble}>
              <Ionicons
                name="checkmark-circle-outline"
                size={15}
                color={theme.colors.primary}
              />
              <Text style={styles.endedNoticeText}>
                Call ended — full conversation saved to product history.
              </Text>
            </View>
            {!!endedReason && (
              <Text style={styles.endedReasonText}>
                Status detail: {endedReason}
              </Text>
            )}

            {generatedSummary ? (
              <Surface style={styles.summaryCard}>
                <View style={styles.summaryHeader}>
                  <Ionicons
                    name="document-text-outline"
                    size={18}
                    color={theme.colors.primary}
                  />
                  <Text style={styles.summaryTitle}>Call Summary</Text>
                </View>
                <Text style={styles.summaryText}>{generatedSummary}</Text>
              </Surface>
            ) : (
              <TouchableOpacity
                style={styles.generateSummaryBtn}
                activeOpacity={0.8}
                onPress={() =>
                  setGeneratedSummary(
                    generateTranscriptSummary({
                      productName,
                      brand,
                      manufacturerPhone,
                      allergens,
                      takenOverByUser: takenOver,
                      transcript,
                    })
                  )
                }
              >
                <Ionicons
                  name="sparkles-outline"
                  size={16}
                  color={theme.colors.primary}
                />
                <Text style={styles.generateSummaryText}>Generate Summary</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>

      {/* Bottom Intervention Controls */}
      {isCallActive ? (
        <Surface style={styles.controlsBar}>
          {/* Type-to-Guide input (or live human message after takeover) */}
          <View style={styles.guideRow}>
            <TextInput
              style={styles.guideInput}
              value={guideText}
              onChangeText={setGuideText}
              placeholder={
                takenOver
                  ? 'Add live note / speak as You...'
                  : 'Guide AI live (e.g. Lot #4829A, ask for QA)...'
              }
              placeholderTextColor={theme.colors.onSurfaceVariant}
              returnKeyType="send"
              onSubmitEditing={handleSendGuide}
            />
            <TouchableOpacity
              style={[
                styles.guideSendBtn,
                takenOver && styles.humanSendBtn,
                (!guideText.trim() || sendingGuide) && styles.btnDisabled,
              ]}
              onPress={handleSendGuide}
              disabled={!guideText.trim() || sendingGuide}
              activeOpacity={0.8}
            >
              {sendingGuide ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="send" size={16} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>

          {/* Interrupt & Take Over + End Call */}
          <View style={styles.actionRow}>
            {!takenOver ? (
              <TouchableOpacity
                style={[
                  styles.takeoverBtn,
                  takingOver && styles.btnDisabled,
                ]}
                onPress={handleTakeoverPress}
                disabled={takingOver}
                activeOpacity={0.85}
              >
                {takingOver ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="hand-left" size={18} color="#FFFFFF" />
                )}
                <Text style={styles.takeoverBtnText}>
                  {takingOver ? 'Interrupting AI...' : 'Interrupt & Take Over'}
                </Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.humanActiveBadge}>
                <Ionicons name="mic" size={18} color={theme.colors.tertiary} />
                <Text style={styles.humanActiveText}>
                  You're Live (AI Terminated)
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.endBtn, endingCall && styles.btnDisabled]}
              onPress={handleEndCall}
              disabled={endingCall}
              activeOpacity={0.85}
            >
              <Ionicons name="call-outline" size={18} color={theme.colors.error} />
              <Text style={styles.endBtnText}>End</Text>
            </TouchableOpacity>
          </View>
        </Surface>
      ) : (
        <Surface style={styles.controlsBar}>
          <TouchableOpacity
            style={styles.doneBtn}
            onPress={() => navigation.goBack()}
            activeOpacity={0.85}
          >
            <Text style={styles.doneBtnText}>Done</Text>
          </TouchableOpacity>
        </Surface>
      )}

      {/* Takeover Phone Prompt Modal */}
      <Modal
        visible={phoneModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPhoneModalVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <Surface style={styles.modalCard}>
            <Text style={styles.modalTitle}>Take Over This Call</Text>
            <Text style={styles.modalSub}>
              Enter your phone number (with country code). Vapi will immediately
              interrupt the AI and transfer the manufacturer directly to your
              phone.
            </Text>
            <TextInput
              style={styles.modalInput}
              value={takeoverPhoneInput}
              onChangeText={setTakeoverPhoneInput}
              keyboardType="phone-pad"
              placeholder="+1 555 123 4567"
              placeholderTextColor={theme.colors.onSurfaceVariant}
              autoFocus
            />
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.modalCancelBtn}
                onPress={() => setPhoneModalVisible(false)}
              >
                <Text style={styles.modalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.modalConfirmBtn}
                onPress={() => executeTakeover(takeoverPhoneInput)}
              >
                <Text style={styles.modalConfirmText}>Transfer Now</Text>
              </TouchableOpacity>
            </View>
          </Surface>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  statusCard: {
    margin: 14,
    marginBottom: 8,
    padding: 15,
    borderRadius: 20,
    backgroundColor: theme.colors.surface,
    ...theme.shadows.sm,
  },
  statusTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusPillText: { fontSize: 12, fontWeight: '800' },
  timer: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.onSurfaceVariant,
    fontVariant: ['tabular-nums'],
  },
  callingNumberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  callingNumberText: {
    flex: 1,
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  subInfo: {
    fontSize: 13,
    color: theme.colors.onSurfaceVariant,
    marginTop: 3,
  },
  allergenBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  allergenTag: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.errorContainer,
  },
  allergenTagText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: theme.colors.error,
  },
  transcriptScroll: { flex: 1 },
  transcriptContent: {
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 20,
    gap: 10,
  },
  emptyTranscript: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
    gap: 12,
  },
  emptyTranscriptText: {
    textAlign: 'center',
    fontSize: 13.5,
    lineHeight: 20,
    color: theme.colors.onSurfaceVariant,
  },
  bubble: {
    maxWidth: '88%',
    padding: 12,
    borderRadius: 16,
  },
  aiBubble: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 4,
  },
  humanBubble: {
    alignSelf: 'flex-end',
    backgroundColor: theme.colors.tertiary,
    borderBottomRightRadius: 4,
  },
  repBubble: {
    alignSelf: 'flex-start',
    backgroundColor: theme.colors.surface,
    borderBottomLeftRadius: 4,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  bubbleSender: {
    fontSize: 10.5,
    fontWeight: '800',
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  aiSender: { color: '#DDF3E7' },
  humanSender: { color: '#F3E6CF' },
  repSender: { color: theme.colors.secondary },
  bubbleText: { fontSize: 14, lineHeight: 20 },
  aiBubbleText: { color: '#FFFFFF' },
  repBubbleText: { color: theme.colors.onSurface },
  systemBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    backgroundColor: theme.colors.tertiaryContainer,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    maxWidth: '94%',
  },
  systemBubbleText: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.tertiary,
    fontWeight: '600',
    flexShrink: 1,
  },
  summaryCard: {
    marginTop: 8,
    padding: 14,
    borderRadius: 16,
    backgroundColor: theme.colors.primaryContainer,
  },
  summaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  summaryTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  summaryText: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurface,
  },
  endedReasonText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.error,
    marginTop: 4,
    textAlign: 'center',
  },
  callEndedFooter: {
    marginTop: 8,
    gap: 10,
    alignItems: 'center',
  },
  endedNoticeText: {
    fontSize: 12,
    lineHeight: 17,
    color: theme.colors.primary,
    fontWeight: '700',
    flexShrink: 1,
  },
  generateSummaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  generateSummaryText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  controlsBar: {
    padding: 14,
    paddingBottom: Platform.OS === 'ios' ? 26 : 16,
    backgroundColor: theme.colors.surface,
    borderTopWidth: 1,
    borderTopColor: theme.colors.outline,
    gap: 10,
  },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  guideInput: {
    flex: 1,
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    color: theme.colors.onSurface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  guideSendBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  humanSendBtn: {
    backgroundColor: theme.colors.tertiary,
  },
  humanActiveBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.tertiaryContainer,
    paddingVertical: 14,
    borderRadius: 14,
  },
  humanActiveText: {
    fontSize: 14,
    fontWeight: '800',
    color: theme.colors.tertiary,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  takeoverBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.tertiary,
    paddingVertical: 14,
    borderRadius: 14,
  },
  takeoverBtnText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  endBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: theme.colors.errorContainer,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 14,
  },
  endBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: theme.colors.error,
  },
  doneBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 14,
  },
  doneBtnText: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  btnDisabled: { opacity: 0.55 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    borderRadius: 20,
    padding: 20,
    backgroundColor: theme.colors.surface,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: theme.colors.onSurface,
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 19,
    color: theme.colors.onSurfaceVariant,
    marginTop: 6,
    marginBottom: 14,
  },
  modalInput: {
    backgroundColor: theme.colors.surfaceVariant,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 15,
    color: theme.colors.onSurface,
    borderWidth: 1,
    borderColor: theme.colors.outline,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.onSurfaceVariant,
  },
  modalConfirmBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.tertiary,
  },
  modalConfirmText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
