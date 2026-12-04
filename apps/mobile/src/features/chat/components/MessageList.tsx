import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import type { User } from '@discordia/api';
import type { ChatMessage, MentionDirectory, PendingMessage } from '@discordia/core';
import {
  REPORT_TEXTS,
  authorView,
  deleteErrorText,
  EMPTY_MENTION_DIRECTORY,
  ERROR_TEXTS,
  isRetryable,
  mentionsMe,
  reactionErrorText,
  reactionSummary,
  usePublicProfiles,
} from '@discordia/core';
import { MessageItem } from './MessageItem';
import { ReactionPicker } from './ReactionPicker';

interface MessageListProps {
  channelName: string;
  messages: ChatMessage[];
  pending: PendingMessage[];
  currentUser: User | null;
  canRetry: boolean;
  onRetry: (clientMessageId: string) => void;
  onDiscard: (clientMessageId: string) => void;
  historyLoaded: boolean;
  historyError: boolean;
  onRetryHistory: () => void;
  hasMore: boolean;
  loadingMore: boolean;
  loadMoreError: boolean;
  onLoadMore: () => void;
  onRetryLoadMore: () => void;
  /** The user can still write in the channel (SEND_MESSAGES): without it their messages cannot be edited. */
  canEditOwn: boolean;
  /** The user chose "Editar" in the menu of one of their own messages. */
  onStartEdit: (messageId: string) => void;
  /** MANAGE_MESSAGES: the user may delete messages of others. Their own they can always delete. */
  canManageMessages: boolean;
  /** Rejects with the HTTP error if the server refuses. */
  onDelete: (messageId: string) => Promise<void>;
  /** ADD_REACTIONS: the user may add reactions. Taking back their own never needs it (SCRUM-49). */
  canAddReactions: boolean;
  /** Adds (`reacted: true`) or takes back a reaction. Rejects with the HTTP error if the server refuses. */
  onReact: (messageId: string, emoji: string, reacted: boolean) => Promise<void>;
  /** Opens the report sheet for someone else's message. Without it, no menu offers "Reportar". */
  onReportMessage?: (message: ChatMessage) => void;
  /** Names for the marks and the user's roles, to tell which messages mention them (SCRUM-47). */
  mentionDirectory?: MentionDirectory;
}

// There is no tooltip on mobile: the correlationId (for searching the logs) is shown on long-press.
const showErrorDetails = (errorCode: string | undefined, correlationId: string | undefined) =>
  Alert.alert('Detalle del error', `Código: ${errorCode ?? 'desconocido'}\ncorrelationId: ${correlationId ?? 'sin dato'}`);

// Deleting cannot be undone, so it asks first. A refusal from the server is told in another alert.
const confirmDelete = (onDelete: () => Promise<void>) =>
  Alert.alert('Eliminar mensaje', '¿Eliminar este mensaje? Va a dejar de verse para todos y no se puede deshacer.', [
    { text: 'Cancelar', style: 'cancel' },
    {
      text: 'Eliminar',
      style: 'destructive',
      onPress: () => {
        onDelete().catch((err: unknown) => Alert.alert('No se pudo eliminar', deleteErrorText(err)));
      },
    },
  ]);

// The long-press menu of a message: only the actions the user can take on it. Android shows three
// buttons at most: an own message has at most "Editar", "Eliminar" and "Cancelar", and someone
// else's at most "Eliminar", "Reportar" and "Cancelar", because "Reportar" is never on an own one.
const showMessageMenu = (actions: { onEdit?: () => void; onDelete?: () => Promise<void>; onReport?: () => void }) =>
  Alert.alert('Mensaje', undefined, [
    ...(actions.onEdit ? [{ text: 'Editar', onPress: actions.onEdit }] : []),
    ...(actions.onDelete
      ? [{ text: 'Eliminar', style: 'destructive' as const, onPress: () => confirmDelete(actions.onDelete!) }]
      : []),
    ...(actions.onReport ? [{ text: REPORT_TEXTS.action, onPress: actions.onReport }] : []),
    { text: 'Cancelar', style: 'cancel' as const },
  ]);

type ListItem =
  | { kind: 'pending'; message: PendingMessage }
  | { kind: 'confirmed'; message: ChatMessage };

export const MessageList = ({
  channelName,
  messages,
  pending,
  currentUser,
  canRetry,
  onRetry,
  onDiscard,
  historyLoaded,
  historyError,
  onRetryHistory,
  hasMore,
  loadingMore,
  loadMoreError,
  onLoadMore,
  onRetryLoadMore,
  canEditOwn,
  onStartEdit,
  canManageMessages,
  onDelete,
  canAddReactions,
  onReact,
  onReportMessage,
  mentionDirectory = EMPTY_MENTION_DIRECTORY,
}: MessageListProps) => {
  const listRef = useRef<FlatList<ListItem>>(null);
  // One picker for the whole list, for the message it was opened on.
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const pickerMessage = pickerFor === null ? undefined : messages.find((m) => m.messageId === pickerFor);
  // Read from the props on every render, never kept: if ADD_REACTIONS is taken away, or the message
  // is deleted, with the picker open, it closes. Set while rendering to avoid an extra render.
  if (pickerFor !== null && (!canAddReactions || pickerMessage === undefined)) setPickerFor(null);

  const react = (messageId: string, emoji: string, reacted: boolean) => {
    onReact(messageId, emoji, reacted).catch((err: unknown) =>
      Alert.alert('No se pudo reaccionar', reactionErrorText(err)),
    );
  };
  const pendingCountRef = useRef(pending.length);
  const router = useRouter();

  // Own messages come from the session, so only the other authors need their public profile.
  const authorIds = useMemo(
    () => [...new Set(messages.map((message) => message.authorId))].filter((id) => id !== currentUser?.id),
    [messages, currentUser?.id],
  );
  const profiles = usePublicProfiles(authorIds);

  // Inverted list: index 0 is the bottom, so newest first and pending ones (always newer) before confirmed.
  const data = useMemo<ListItem[]>(
    () => [
      ...[...pending].reverse().map((message): ListItem => ({ kind: 'pending', message })),
      ...[...messages].reverse().map((message): ListItem => ({ kind: 'confirmed', message })),
    ],
    [messages, pending],
  );

  // A new pending message is our own send: always follow it, even if the user had scrolled up.
  useEffect(() => {
    if (pending.length > pendingCountRef.current) listRef.current?.scrollToOffset({ offset: 0, animated: true });
    pendingCountRef.current = pending.length;
  }, [pending.length]);

  if (!historyLoaded && !historyError) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#7289da" />
      </View>
    );
  }

  if (historyError) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-sm text-[#99aab5]">No se pudo cargar el historial.</Text>
        <Text className="mt-2 text-sm text-[#7289da]" onPress={onRetryHistory}>
          Reintentar
        </Text>
      </View>
    );
  }

  // Rendered outside the FlatList: ListEmptyComponent would come out upside down in an inverted list.
  if (data.length === 0) {
    return (
      <View className="flex-1 items-center justify-center px-6">
        <Text className="text-lg font-semibold text-[#99aab5]">Bienvenido a #{channelName}</Text>
        <Text className="text-sm mt-3 text-center text-[#99aab5]">
          Los mensajes que se envíen mientras estés conectado van a aparecer acá.
        </Text>
      </View>
    );
  }

  return (
    <>
      <FlatList
        ref={listRef}
        className="flex-1"
        inverted
        data={data}
        // clientMessageId is unique per channel and keeps the row mounted when a pending message is confirmed.
        keyExtractor={(item) => item.message.clientMessageId}
        keyboardShouldPersistTaps="handled"
        // In an inverted list, onEndReached fires when scrolling to the visual top (oldest messages).
        onEndReached={hasMore ? onLoadMore : undefined}
        onEndReachedThreshold={0.2}
        ListFooterComponent={
          loadingMore ? (
            <ActivityIndicator size="small" color="#7289da" style={{ paddingVertical: 12 }} />
          ) : loadMoreError ? (
            <View className="items-center py-2 gap-1">
              <Text className="text-xs text-center text-[#ed4245]">No se pudo cargar más mensajes.</Text>
              <Text className="text-xs text-[#7289da]" onPress={onRetryLoadMore}>Reintentar</Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          if (item.kind === 'confirmed') {
            const { authorId } = item.message;
            const author = authorView(authorId, currentUser, profiles.get(authorId));
            // Read from the props on every render, never kept: if SEND_MESSAGES is taken away with the
            // screen open the menu stops existing on the next render.
            const isOwn = currentUser !== null && authorId === currentUser.id;
            const canEdit = canEditOwn && isOwn;
            // The own message can always be deleted, even without SEND_MESSAGES.
            const canDelete = isOwn || canManageMessages;
            const messageId = item.message.messageId;
            const message = item.message;
            const canReport = !isOwn && currentUser !== null && onReportMessage !== undefined;
            return (
              <MessageItem
                authorId={authorId}
                authorName={author.name}
                authorAvatarUrl={author.avatarUrl}
                content={item.message.content}
                createdAt={item.message.createdAt}
                editedAt={item.message.editedAt}
                onLongPress={
                  canEdit || canDelete || canReport
                    ? () =>
                        showMessageMenu({
                          onEdit: canEdit ? () => onStartEdit(messageId) : undefined,
                          onDelete: canDelete ? () => onDelete(messageId) : undefined,
                          onReport: canReport ? () => onReportMessage(message) : undefined,
                        })
                    : undefined
                }
                onSelectAuthor={() => router.push({ pathname: '/user/[userId]', params: { userId: authorId } })}
                reactions={reactionSummary(item.message.reactions, currentUser?.id)}
                canAddReactions={canAddReactions}
                onReact={(emoji, reacted) => react(messageId, emoji, reacted)}
                onOpenReactionPicker={() => setPickerFor(messageId)}
                attachments={item.message.attachments}
                mentions={item.message.mentions}
                mentionNames={mentionDirectory.names}
                highlighted={currentUser !== null && mentionsMe(item.message, currentUser.id, mentionDirectory.myRoleIds)}
              />
            );
          }
          return (
            <MessageItem
              authorId={currentUser?.id ?? ''}
              authorName={currentUser?.name || 'Vos'}
              authorAvatarUrl={currentUser?.avatarUrl ?? null}
              content={item.message.content}
              attachments={item.message.attachments}
              sending={item.message.status === 'sending'}
              failed={item.message.status === 'failed'}
              errorText={item.message.errorCode && ERROR_TEXTS[item.message.errorCode]}
              onLongPress={
                item.message.status === 'failed'
                  ? () => showErrorDetails(item.message.errorCode, item.message.correlationId)
                  : undefined
              }
              onRetry={isRetryable(item.message.errorCode) ? () => onRetry(item.message.clientMessageId) : undefined}
              retryDisabled={!canRetry}
              onDiscard={() => onDiscard(item.message.clientMessageId)}
              mentionNames={mentionDirectory.names}
            />
          );
        }}
      />
      {pickerMessage && canAddReactions && (
        <ReactionPicker
          mine={new Set(reactionSummary(pickerMessage.reactions, currentUser?.id).filter((c) => c.mine).map((c) => c.emoji))}
          onPick={(emoji, reacted) => react(pickerMessage.messageId, emoji, reacted)}
          onClose={() => setPickerFor(null)}
        />
      )}
    </>
  );
};
