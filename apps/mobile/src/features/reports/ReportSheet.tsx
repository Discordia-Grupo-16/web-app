import { useMemo } from 'react';
import { ActivityIndicator, Modal, Text, TextInput, TouchableOpacity, View } from 'react-native';
import type { Role } from '@discordia/api';
import {
  REPORT_REASON_MAX,
  REPORT_TEXTS,
  mentionsAsText,
  reportFailureText,
  useMentionNames,
  useReportFlow,
  type ReportSource,
  type ReportTarget,
} from '@discordia/core';
import { ReportAttachments } from './ReportAttachments';
import { KeyboardAvoidingView } from '@/shared/ui/keyboard';

interface Props {
  source: ReportSource;
  target: ReportTarget;
  /** The author of the message, or the reported member. */
  targetName: string;
  serverName: string;
  newClientReportId: () => string;
  onClose: () => void;
  /** A 403: the caller lost the server or the channel, the app reads the server again. */
  onAccessLost?: () => void;
  /** The server's roles, to name the role mentions of a reported message. */
  roles?: readonly Pick<Role, 'id' | 'name'>[];
}

const NO_CONTENTS: readonly string[] = [];

const formatTime = (date: string): string =>
  new Date(date).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });

/**
 * "Reportar" on a message or a member (Reportar mensaje o usuario), as a bottom sheet like the ban
 * dialog. The steps, the texts and the states are core's, the same as on web. It uses no system
 * permission.
 */
export function ReportSheet({ source, target, targetName, serverName, newClientReportId, onClose, onAccessLost, roles }: Props) {
  const flow = useReportFlow({ source, target, newClientReportId, onAccessLost });
  const content = target.type === 'message' ? target.content : null;
  // The mentions as @Name, like in the chat, and never as the raw id.
  const contents = useMemo(() => (content === null ? NO_CONTENTS : [content]), [content]);
  const mentionNames = useMentionNames(contents, roles);
  const { state } = flow;
  const isMessage = target.type === 'message';
  const sending = state.step === 'sending';
  const failure = state.step === 'form' ? state.failure : null;
  const tooLong = flow.reasonLength > REPORT_REASON_MAX;

  // While sending, closing would hide the answer: the backdrop, the X and Android's back wait.
  const close = () => {
    if (!sending) onClose();
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" className="flex-1 justify-end bg-black/60">
        <View className="bg-[#36393f] rounded-t-2xl p-6">
          {state.step === 'checking' && (
            <View className="py-6 items-center">
              <ActivityIndicator color="#7289da" accessibilityLabel={REPORT_TEXTS.checking} />
            </View>
          )}

          {(state.step === 'already-reported' || state.step === 'sent') && (
            <View>
              <Text accessibilityRole="header" className="text-white font-black text-xl mb-2">
                {state.step === 'sent' ? REPORT_TEXTS.sentTitle : REPORT_TEXTS.alreadyTitle}
              </Text>
              <Text className="text-[#b9bbbe] text-sm mb-6">
                {state.step === 'sent'
                  ? REPORT_TEXTS.sentBody
                  : isMessage
                    ? REPORT_TEXTS.alreadyMessage
                    : REPORT_TEXTS.alreadyUser}
              </Text>
              <TouchableOpacity onPress={onClose} className="bg-[#7289da] rounded-lg py-3 items-center" style={{ minHeight: 48 }}>
                <Text className="text-white text-base font-semibold">
                  {state.step === 'sent' ? REPORT_TEXTS.done : REPORT_TEXTS.understood}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {(state.step === 'form' || sending) && (
            <View>
              <Text accessibilityRole="header" className="text-white font-black text-xl mb-1">
                {isMessage ? REPORT_TEXTS.titleMessage : REPORT_TEXTS.titleUser(targetName)}
              </Text>
              <Text className="text-[#b9bbbe] text-sm mb-4">
                {isMessage
                  ? REPORT_TEXTS.noticeMessage(serverName)
                  : REPORT_TEXTS.noticeUser(serverName)}
              </Text>

              <View className="bg-[#2f3136] rounded-lg p-3 mb-4">
                <Text className="text-sm">
                  <Text className="text-white font-bold">{targetName}</Text>
                  {target.type === 'message' && (
                    <Text className="text-[#8e9297]"> · {formatTime(target.createdAt)}</Text>
                  )}
                </Text>
                {target.type === 'message' && target.content !== '' && (
                  <Text className="text-[#dcddde] text-sm mt-1">{mentionsAsText(target.content, mentionNames)}</Text>
                )}
                {target.type === 'message' && <ReportAttachments attachments={target.attachments} />}
              </View>

              <Text className="text-[#b9bbbe] text-xs font-semibold uppercase tracking-widest mb-2">
                {REPORT_TEXTS.reasonLabel}
              </Text>
              <TextInput
                value={flow.reason}
                onChangeText={flow.setReason}
                editable={!sending}
                multiline
                numberOfLines={4}
                placeholder={REPORT_TEXTS.reasonPlaceholder}
                placeholderTextColor="#72767d"
                accessibilityLabel={REPORT_TEXTS.reasonLabel}
                className="bg-[#202225] text-white text-sm rounded-lg px-3 py-2"
                style={{ minHeight: 96, textAlignVertical: 'top' }}
              />
              <Text className={`text-xs self-end mt-1 ${tooLong ? 'text-[#ed4245]' : 'text-[#8e9297]'}`}>
                {REPORT_TEXTS.reasonCounter(flow.reasonLength)}
              </Text>
              {tooLong && <Text className="text-[#ed4245] text-xs">{REPORT_TEXTS.reasonTooLong}</Text>}

              {failure && (
                <Text accessibilityRole="alert" className="text-[#ed4245] text-sm mt-3">
                  {reportFailureText(failure, target.type)}
                </Text>
              )}

              <TouchableOpacity
                onPress={() => void (failure ? flow.retry() : flow.submit())}
                disabled={sending || !flow.canSubmit}
                accessibilityState={{ disabled: sending || !flow.canSubmit }}
                className="bg-[#7289da] rounded-lg py-3 items-center mt-5"
                style={{ minHeight: 48, opacity: sending || !flow.canSubmit ? 0.5 : 1 }}
              >
                <Text className="text-white text-base font-semibold">
                  {sending ? REPORT_TEXTS.sending : failure ? REPORT_TEXTS.retry : REPORT_TEXTS.submit}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={close} disabled={sending} className="py-3 items-center" style={{ minHeight: 44 }}>
                <Text className="text-[#b9bbbe] text-base">{REPORT_TEXTS.cancel}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
