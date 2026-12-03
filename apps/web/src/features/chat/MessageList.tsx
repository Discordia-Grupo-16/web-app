import { useEffect, useMemo, useLayoutEffect, useRef, useState } from 'react';
import { Hash } from 'lucide-react';
import type { User } from '@discordia/api';
import type { ChatMessage, MentionDirectory, PendingMessage } from '@discordia/core';
import {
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
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { useProfileViewer } from '@/shared/profile/ProfileViewerContext';
import { MessageItem } from './MessageItem';

interface MessageListProps {
    channelName: string;
    topic: string | null;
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
    maxLength: number;
    /** Rejects with the HTTP error if the server refuses. */
    onEdit: (messageId: string, content: string) => Promise<void>;
    /** MANAGE_MESSAGES: the user may delete messages of others. Their own they can always delete. */
    canManageMessages: boolean;
    /** Rejects with the HTTP error if the server refuses. */
    onDelete: (messageId: string) => Promise<void>;
    /** ADD_REACTIONS: the user may add reactions. Taking back their own never needs it (SCRUM-49). */
    canAddReactions: boolean;
    /** Adds (`reacted: true`) or takes back a reaction. Rejects with the HTTP error if the server refuses. */
    onReact: (messageId: string, emoji: string, reacted: boolean) => Promise<void>;
    /** Opens the report dialog for someone else's message. Without it, no message offers "Reportar". */
    onReportMessage?: (message: ChatMessage) => void;
    /** Names for the marks, the user's roles and who can be suggested while editing (SCRUM-47). */
    mentionDirectory?: MentionDirectory;
    /** MENTION_EVERYONE, for the suggestions while editing. */
    canMentionEveryone?: boolean;
}

const STICK_TO_BOTTOM_PX = 100;
const LOAD_MORE_THRESHOLD_PX = 80;

export const MessageList = ({
    channelName,
    topic,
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
    maxLength,
    onEdit,
    canManageMessages,
    onDelete,
    canAddReactions,
    onReact,
    onReportMessage,
    mentionDirectory = EMPTY_MENTION_DIRECTORY,
    canMentionEveryone = false,
}: MessageListProps) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const nearBottomRef = useRef(true);
    const pendingCountRef = useRef(pending.length);
    const { openProfile } = useProfileViewer();
    const [editingId, setEditingId] = useState<string | null>(null);

    // The permission is read from the props on every render and never kept: if it is taken away with
    // an editor open, the editor closes, and it does not come back when it is given back. Set while
    // rendering (not in an effect) so it does not cascade an extra render.
    if (!canEditOwn && editingId !== null) setEditingId(null);

    const isOwn = (message: ChatMessage) => currentUser !== null && message.authorId === currentUser.id;
    const canDelete = (message: ChatMessage) => isOwn(message) || canManageMessages;
    const [pendingDelete, setPendingDelete] = useState<ChatMessage | null>(null);
    const [deleteError, setDeleteError] = useState<{ messageId: string; text: string } | null>(null);
    // Same rule as the editor: if MANAGE_MESSAGES is taken away with the confirmation open on someone
    // else's message, the confirmation closes.
    if (pendingDelete !== null && !canDelete(pendingDelete)) setPendingDelete(null);

    const confirmDelete = async () => {
        if (!pendingDelete) return;
        const { messageId } = pendingDelete;
        setPendingDelete(null);
        setDeleteError(null);
        try {
            await onDelete(messageId);
        } catch (err) {
            setDeleteError({ messageId, text: deleteErrorText(err) });
        }
    };

    const [reactionError, setReactionError] = useState<{ messageId: string; text: string } | null>(null);
    const react = async (messageId: string, emoji: string, reacted: boolean) => {
        setReactionError(null);
        try {
            await onReact(messageId, emoji, reacted);
        } catch (err) {
            setReactionError({ messageId, text: reactionErrorText(err) });
        }
    };

    // Own messages come from the session, so only the other authors need their public profile.
    const authorIds = useMemo(
        () => [...new Set(messages.map((message) => message.authorId))].filter((id) => id !== currentUser?.id),
        [messages, currentUser?.id],
    );
    const profiles = usePublicProfiles(authorIds);

    // Saved BEFORE calling onLoadMore so the post-update height delta is correct.
    const prevScrollHeightRef = useRef(0);

    const handleScroll = () => {
        const el = containerRef.current;
        if (!el) return;
        nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_TO_BOTTOM_PX;
        if (hasMore && !loadingMore && el.scrollTop < LOAD_MORE_THRESHOLD_PX) {
            prevScrollHeightRef.current = el.scrollHeight;
            onLoadMore();
        }
    };

    // Apply scroll restoration synchronously before paint (prevents Safari jump when prepending).
    useLayoutEffect(() => {
        const el = containerRef.current;
        if (!el || prevScrollHeightRef.current === 0) return;
        el.scrollTop += el.scrollHeight - prevScrollHeightRef.current;
        prevScrollHeightRef.current = 0;
    }, [messages.length]);

    // When loadMore finishes without new messages (error or empty page), clear the saved height so
    // the next unrelated messages.length change doesn't apply a stale scroll adjustment.
    useLayoutEffect(() => {
        if (!loadingMore) prevScrollHeightRef.current = 0;
    }, [loadingMore]);

    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        const ownSend = pending.length > pendingCountRef.current;
        pendingCountRef.current = pending.length;
        if (ownSend || nearBottomRef.current) {
            el.scrollTop = el.scrollHeight;
        }
    }, [messages.length, pending.length]);

    if (!historyLoaded && !historyError) {
        return (
            <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center" style={{ color: '#99aab5' }}>
                <div className="w-6 h-6 border-2 border-blurple border-t-transparent rounded-full animate-spin" />
            </div>
        );
    }

    if (historyError) {
        return (
            <div className="flex-1 min-h-0 overflow-y-auto flex items-center justify-center" style={{ color: '#99aab5' }}>
                <div className="text-center select-none">
                    <p className="text-sm">No se pudo cargar el historial.</p>
                    <button onClick={onRetryHistory} className="mt-2 text-sm text-blurple hover:underline">
                        Reintentar
                    </button>
                </div>
            </div>
        );
    }

    const isEmpty = messages.length === 0 && pending.length === 0;

    return (
        <div ref={containerRef} onScroll={handleScroll} className="flex-1 min-h-0 overflow-y-auto py-2">
            {isEmpty ? (
                <div className="h-full flex items-center justify-center" style={{ color: '#99aab5' }}>
                    <div className="text-center select-none">
                        <Hash size={48} className="mx-auto mb-3 opacity-30" />
                        <p className="text-lg font-semibold">Bienvenido a #{channelName}</p>
                        {topic && <p className="text-sm mt-1">{topic}</p>}
                        <p className="text-sm mt-3">
                            Los mensajes que se envíen mientras estés conectado van a aparecer acá.
                        </p>
                    </div>
                </div>
            ) : (
                <>
                    {loadingMore && (
                        <div className="flex justify-center py-3">
                            <div className="w-5 h-5 border-2 border-blurple border-t-transparent rounded-full animate-spin" />
                        </div>
                    )}
                    {loadMoreError && (
                        <div className="flex flex-col items-center py-2 text-xs gap-1">
                            <span style={{ color: '#ed4245' }}>No se pudo cargar más mensajes.</span>
                            <button onClick={onRetryLoadMore} className="text-blurple hover:underline">
                                Reintentar
                            </button>
                        </div>
                    )}
                    {messages.map((message) => {
                        const author = authorView(message.authorId, currentUser, profiles.get(message.authorId));
                        const canEdit = canEditOwn && currentUser !== null && message.authorId === currentUser.id;
                        return (
                            <MessageItem
                                key={message.messageId}
                                authorId={message.authorId}
                                authorName={author.name}
                                authorAvatarUrl={author.avatarUrl}
                                content={message.content}
                                createdAt={message.createdAt}
                                editedAt={message.editedAt}
                                attachments={message.attachments}
                                canEdit={canEdit}
                                editing={canEdit && editingId === message.messageId}
                                maxLength={maxLength}
                                onStartEdit={() => setEditingId(message.messageId)}
                                onSaveEdit={async (content) => {
                                    await onEdit(message.messageId, content);
                                    setEditingId(null);
                                }}
                                onCancelEdit={() => setEditingId(null)}
                                canDelete={canDelete(message)}
                                onRequestDelete={() => setPendingDelete(message)}
                                deleteError={deleteError?.messageId === message.messageId ? deleteError.text : null}
                                reactions={reactionSummary(message.reactions, currentUser?.id)}
                                canAddReactions={canAddReactions}
                                onReact={(emoji, reacted) => void react(message.messageId, emoji, reacted)}
                                reactionError={reactionError?.messageId === message.messageId ? reactionError.text : null}
                                onReport={
                                    onReportMessage && currentUser !== null && !isOwn(message)
                                        ? () => onReportMessage(message)
                                        : undefined
                                }
                                onSelectAuthor={() => openProfile(message.authorId)}
                                mentions={message.mentions}
                                mentionDirectory={mentionDirectory}
                                canMentionEveryone={canMentionEveryone}
                                highlighted={
                                    currentUser !== null && mentionsMe(message, currentUser.id, mentionDirectory.myRoleIds)
                                }
                            />
                        );
                    })}
                    {pending.map((message) => (
                        <MessageItem
                            key={message.clientMessageId}
                            authorId={currentUser?.id ?? ''}
                            authorName={currentUser?.name || 'Vos'}
                            authorAvatarUrl={currentUser?.avatarUrl ?? null}
                            content={message.content}
                            attachments={message.attachments}
                            sending={message.status === 'sending'}
                            failed={message.status === 'failed'}
                            errorText={message.errorCode && ERROR_TEXTS[message.errorCode]}
                            errorTitle={message.correlationId && `correlationId: ${message.correlationId}`}
                            onRetry={isRetryable(message.errorCode) ? () => onRetry(message.clientMessageId) : undefined}
                            retryDisabled={!canRetry}
                            onDiscard={() => onDiscard(message.clientMessageId)}
                            mentionDirectory={mentionDirectory}
                        />
                    ))}
                </>
            )}
            {pendingDelete && (
                <ConfirmModal
                    title="Eliminar mensaje"
                    message="¿Eliminar este mensaje? Va a dejar de verse para todos y no se puede deshacer."
                    confirmLabel="Eliminar"
                    danger
                    onConfirm={() => void confirmDelete()}
                    onCancel={() => setPendingDelete(null)}
                />
            )}
        </div>
    );
};
