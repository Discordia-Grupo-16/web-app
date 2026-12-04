import { View, Text, Image, Linking, Pressable, TouchableOpacity } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { MentionsDto, MessageAttachment } from '@discordia/api';
import { EMPTY_MENTION_DIRECTORY, type MentionNames, type ReactionChip } from '@discordia/core';
import { MessageContent } from './MessageContent';
import { ReactionBar } from './ReactionBar';

interface MessageItemProps {
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  content: string;
  createdAt?: string;
  /** Last edit, or null/absent if the message was never edited. */
  editedAt?: string | null;
  sending?: boolean;
  failed?: boolean;
  errorText?: string;
  onLongPress?: () => void;
  onRetry?: () => void;
  retryDisabled?: boolean;
  onDiscard?: () => void;
  onSelectAuthor?: () => void;
  attachments?: MessageAttachment[];
  /** The reactions of the message (SCRUM-49), already summarised for the user. */
  reactions?: ReactionChip[];
  /** ADD_REACTIONS: shows "＋" and lets the user join others' chips. Their own never needs it. */
  canAddReactions?: boolean;
  /** Adds (`true`) or takes back the user's reaction. Absent on a message still being sent. */
  onReact?: (emoji: string, reacted: boolean) => void;
  onOpenReactionPicker?: () => void;
  /** What `chat` resolved as mentions (SCRUM-47). Absent on a message still being sent. */
  mentions?: MentionsDto | null;
  /** The names to show for the marks. */
  mentionNames?: MentionNames;
  /** The message mentions the user: the row stands out (SCRUM-47). */
  highlighted?: boolean;
}

async function openFile(url: string, filename: string): Promise<void> {
  const dir = FileSystem.cacheDirectory;
  if (dir && await Sharing.isAvailableAsync()) {
    const localUri = dir + filename;
    const { uri } = await FileSystem.downloadAsync(url, localUri);
    await Sharing.shareAsync(uri);
  } else {
    await Linking.openURL(url);
  }
}

const NO_REACTIONS: ReactionChip[] = [];

const AVATAR_COLORS = ['#7289da', '#43b581', '#faa61a', '#f47fff', '#f04747', '#00b0f4', '#747f8d', '#e67e22'];

const avatarColor = (authorId: string): string => {
  let hash = 0;
  for (const char of authorId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

// Formatted by hand: Intl locale support varies between Hermes builds and would not always give HH:mm.
const formatTime = (createdAt: string): string => {
  const date = new Date(createdAt);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
};

export const MessageItem = ({
  authorId,
  authorName,
  authorAvatarUrl = null,
  content,
  createdAt,
  editedAt = null,
  sending = false,
  failed = false,
  errorText,
  onLongPress,
  onRetry,
  retryDisabled = false,
  onDiscard,
  onSelectAuthor,
  attachments,
  reactions = NO_REACTIONS,
  canAddReactions = false,
  onReact,
  onOpenReactionPicker,
  mentions = null,
  mentionNames = EMPTY_MENTION_DIRECTORY.names,
  highlighted = false,
}: MessageItemProps) => (
  <Pressable
    className="flex-row px-4 py-1"
    testID={highlighted ? 'message-highlighted' : undefined}
    style={{
      opacity: sending ? 0.5 : 1,
      borderLeftWidth: 2,
      borderLeftColor: failed ? '#ed4245' : highlighted ? '#faa61a' : 'transparent',
      backgroundColor: highlighted ? 'rgba(250, 166, 26, 0.08)' : undefined,
    }}
    onLongPress={onLongPress}
  >
    <TouchableOpacity
      accessibilityLabel={`Ver perfil de ${authorName}`}
      disabled={!onSelectAuthor}
      onPress={onSelectAuthor}
      className="self-start mr-3"
    >
      <View
        className="w-9 h-9 rounded-full items-center justify-center overflow-hidden"
        style={{ backgroundColor: authorAvatarUrl ? 'transparent' : avatarColor(authorId) }}
      >
        {authorAvatarUrl ? (
          <Image source={{ uri: authorAvatarUrl }} testID="author-avatar" className="w-full h-full" />
        ) : (
          <Text className="text-white font-bold">{(authorName.trim()[0] ?? '?').toUpperCase()}</Text>
        )}
      </View>
    </TouchableOpacity>
    <View className="flex-1">
      <View className="flex-row items-baseline">
        <TouchableOpacity disabled={!onSelectAuthor} onPress={onSelectAuthor} accessibilityLabel={authorName}>
          <Text className="text-white font-bold text-sm mr-2">{authorName}</Text>
        </TouchableOpacity>
        {createdAt && <Text className="text-xs text-[#72767d]">{formatTime(createdAt)}</Text>}
      </View>
      {/* Content comes from other users: always rendered as plain text. Not selectable when failed so the long-press reaches the row. */}
      {!!content && (
        <Text selectable={!failed} className="text-sm text-[#dcddde]">
          <MessageContent content={content} mentions={mentions} names={mentionNames} />
          {editedAt && <Text className="text-xs text-[#72767d]"> (editado)</Text>}
        </Text>
      )}
      {attachments && attachments.length > 0 && (
        <View className="flex-row flex-wrap gap-1 mt-1">
          {attachments.map((a, i) =>
            a.contentType.startsWith('image/') ? (
              <TouchableOpacity key={i} onPress={() => void Linking.openURL(a.url)} accessibilityLabel={a.filename}>
                <Image
                  source={{ uri: a.url }}
                  className="rounded"
                  style={{ width: 200, height: 150 }}
                  resizeMode="cover"
                />
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                key={i}
                onPress={() => void openFile(a.url, a.filename)}
                accessibilityLabel={a.filename}
                className="px-3 py-2 rounded"
                style={{ backgroundColor: '#2f3136' }}
              >
                <Text className="text-xs text-[#7289da] underline">📄 {a.filename}</Text>
              </TouchableOpacity>
            ),
          )}
        </View>
      )}
      {onReact && onOpenReactionPicker && (
        <ReactionBar
          chips={reactions}
          canAddReactions={canAddReactions}
          onToggle={onReact}
          onOpenPicker={onOpenReactionPicker}
        />
      )}
      {failed && (
        <View className="flex-row flex-wrap items-center mt-1">
          {errorText && <Text className="text-xs mr-3 text-[#ed4245]">{errorText}</Text>}
          {onRetry && (
            <TouchableOpacity className="mr-3 py-1" onPress={onRetry} disabled={retryDisabled} style={{ opacity: retryDisabled ? 0.4 : 1 }}>
              <Text className="text-xs font-semibold underline text-[#ed4245]">Reintentar</Text>
            </TouchableOpacity>
          )}
          {onDiscard && (
            <TouchableOpacity className="py-1" onPress={onDiscard}>
              <Text className="text-xs font-semibold underline text-[#ed4245]">Descartar</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </View>
  </Pressable>
);
