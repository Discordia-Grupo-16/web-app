import { useMemo, useState } from 'react';
import type { Role, ServerMember } from '@discordia/api';
import { KeyboardAvoidingView } from '@/shared/ui/keyboard';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { splitMentions, useAuth, useChannelMessages, useMentionDirectory } from '@discordia/core';
import { ConnectionBanner } from './ConnectionBanner';
import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';

interface ChatScreenProps {
  channelId: string;
  channelName: string;
  canSendMessages: boolean;
  /** MANAGE_MESSAGES, resolved by `community`. The backend checks it too: this only shows the option. */
  canManageMessages: boolean;
  /** ADD_REACTIONS, resolved by `community`. The backend checks it too: this only shows the option. */
  canAddReactions: boolean;
  /** MENTION_EVERYONE: roles and `@everyone` are suggested only with it (SCRUM-47). */
  canMentionEveryone?: boolean;
  /** The members and roles of the server: who can be mentioned, and the names of the marks. */
  members?: ServerMember[];
  roles?: Role[];
}

const NO_MEMBERS: ServerMember[] = [];
const NO_ROLES: Role[] = [];

export const ChatScreen = ({
  channelId,
  channelName,
  canSendMessages,
  canManageMessages,
  canAddReactions,
  canMentionEveryone = false,
  members = NO_MEMBERS,
  roles = NO_ROLES,
}: ChatScreenProps) => {
  const { user } = useAuth();
  const headerHeight = useHeaderHeight();
  const {
    messages, pending, status, maxLength,
    send, retry, discard, editMessage, deleteMessage, setReaction,
    historyLoaded, historyError, retryHistory,
    hasMore, loadingMore, loadMoreError, loadMore,
    rejected, clearRejected,
  } = useChannelMessages(channelId);
  const [editingId, setEditingId] = useState<string | null>(null);

  // A message can mention someone who is no longer a member: their name is asked for too.
  const mentionedIds = useMemo(
    () => [
      ...new Set(
        messages.flatMap((m) => splitMentions(m.content, m.mentions).flatMap((s) => (s.kind === 'user' ? [s.id] : []))),
      ),
    ],
    [messages],
  );
  const mentionDirectory = useMentionDirectory(members, roles, user, mentionedIds);

  // What is being edited is looked up on every render and never kept: the message has to still be in
  // the list, be the user's, and the user has to still be able to write. If SEND_MESSAGES is taken
  // away with the editor open, it closes. Set while rendering (not in an effect) to avoid an extra render.
  const editingMessage = editingId === null ? undefined : messages.find((m) => m.messageId === editingId);
  const canEdit = canSendMessages && editingMessage !== undefined && editingMessage.authorId === user?.id;
  if (editingId !== null && !canEdit) setEditingId(null);

  return (
    <SafeAreaView className="flex-1 bg-[#36393f]" edges={['bottom']}>
      <KeyboardAvoidingView className="flex-1" behavior="padding" keyboardVerticalOffset={headerHeight}>
        <ConnectionBanner status={status} />
        <MessageList
          channelName={channelName}
          messages={messages}
          pending={pending}
          currentUser={user}
          canRetry={status === 'open'}
          onRetry={retry}
          onDiscard={discard}
          historyLoaded={historyLoaded}
          historyError={historyError}
          onRetryHistory={retryHistory}
          hasMore={hasMore}
          loadingMore={loadingMore}
          loadMoreError={loadMoreError}
          onLoadMore={loadMore}
          onRetryLoadMore={loadMore}
          canEditOwn={canSendMessages}
          onStartEdit={setEditingId}
          canManageMessages={canManageMessages}
          onDelete={deleteMessage}
          canAddReactions={canAddReactions}
          onReact={setReaction}
          mentionDirectory={mentionDirectory}
        />
        <MessageComposer
          // Keyed by the message: starting or leaving an edit gives the composer a fresh state.
          key={canEdit ? editingId : 'compose'}
          channelName={channelName}
          status={status}
          maxLength={maxLength}
          onSend={send}
          rejected={rejected}
          onRejectedHandled={clearRejected}
          canSendMessages={canSendMessages}
          mentionDirectory={mentionDirectory}
          canMentionEveryone={canMentionEveryone}
          editing={
            canEdit && editingMessage
              ? {
                  initialContent: editingMessage.content,
                  onSave: async (content) => {
                    await editMessage(editingMessage.messageId, content);
                    setEditingId(null);
                  },
                  onCancel: () => setEditingId(null),
                }
              : undefined
          }
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};
