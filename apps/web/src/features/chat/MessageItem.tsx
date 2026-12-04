import { useMemo, useState } from 'react';
import type { MentionsDto, MessageAttachment } from '@discordia/api';
import { EMPTY_MENTION_DIRECTORY, REPORT_TEXTS, type MentionDirectory, type ReactionChip } from '@discordia/core';
import { MessageContent } from './MessageContent';
import { MessageEditor } from './MessageEditor';
import { ReactionBar } from './ReactionBar';
import { ReactionPicker } from './ReactionPicker';

async function downloadFile(url: string, filename: string) {
    try {
        const res = await fetch(url);
        const blob = await res.blob();
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(blobUrl);
    } catch {
        window.open(url, '_blank');
    }
}

interface MessageItemProps {
    authorId: string;
    authorName: string;
    authorAvatarUrl?: string | null;
    content: string;
    createdAt?: string;
    /** Last edit, or null/absent if the message was never edited. */
    editedAt?: string | null;
    /** The user may edit this message: it is theirs and they can still write in the channel. */
    canEdit?: boolean;
    editing?: boolean;
    maxLength?: number;
    onStartEdit?: () => void;
    onSaveEdit?: (content: string) => Promise<void>;
    onCancelEdit?: () => void;
    /** The user may delete this message: it is theirs, or they have MANAGE_MESSAGES. */
    canDelete?: boolean;
    onRequestDelete?: () => void;
    /** Opens the report dialog. Only given for someone else's confirmed message. */
    onReport?: () => void;
    /** Why the last delete of this message failed. */
    deleteError?: string | null;
    /** The reactions of the message (SCRUM-49), already summarised for the user. */
    reactions?: ReactionChip[];
    /** ADD_REACTIONS: shows "Reaccionar" and lets the user join others' chips. Their own never needs it. */
    canAddReactions?: boolean;
    /** Adds (`true`) or takes back the user's reaction. Absent on a message still being sent. */
    onReact?: (emoji: string, reacted: boolean) => void;
    /** Why the last reaction to this message failed. */
    reactionError?: string | null;
    sending?: boolean;
    failed?: boolean;
    errorText?: string;
    errorTitle?: string;
    onRetry?: () => void;
    retryDisabled?: boolean;
    onDiscard?: () => void;
    onSelectAuthor?: () => void;
    /** What `chat` resolved as mentions (SCRUM-47). Absent on a message still being sent. */
    mentions?: MentionsDto | null;
    /** Names for the marks, and who can be suggested while editing. */
    mentionDirectory?: MentionDirectory;
    /** MENTION_EVERYONE, for the suggestions while editing. */
    canMentionEveryone?: boolean;
    /** The message mentions the user: the row stands out (SCRUM-47). */
    highlighted?: boolean;
    attachments?: MessageAttachment[];
}

const NO_REACTIONS: ReactionChip[] = [];

const AVATAR_COLORS = ['#7289da', '#43b581', '#faa61a', '#f47fff', '#f04747', '#00b0f4', '#747f8d', '#e67e22'];

const avatarColor = (authorId: string): string => {
    let hash = 0;
    for (const char of authorId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return AVATAR_COLORS[hash % AVATAR_COLORS.length];
};

const formatTime = (createdAt: string): string =>
    new Date(createdAt).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

const formatFullDate = (date: string): string =>
    new Date(date).toLocaleString('es-AR', { dateStyle: 'long', timeStyle: 'short' });

export const MessageItem = ({
    authorId,
    authorName,
    authorAvatarUrl = null,
    content,
    createdAt,
    editedAt = null,
    canEdit = false,
    editing = false,
    maxLength = 2000,
    onStartEdit,
    onSaveEdit,
    onCancelEdit,
    canDelete = false,
    onRequestDelete,
    onReport,
    deleteError = null,
    reactions = NO_REACTIONS,
    canAddReactions = false,
    onReact,
    reactionError = null,
    sending = false,
    failed = false,
    errorText,
    errorTitle,
    onRetry,
    retryDisabled = false,
    onDiscard,
    onSelectAuthor,
    mentions = null,
    mentionDirectory = EMPTY_MENTION_DIRECTORY,
    canMentionEveryone = false,
    highlighted = false,
    attachments,
}: MessageItemProps) => {
    const [lightbox, setLightbox] = useState<string | null>(null);
    const mineEmojis = useMemo(
        () => new Set(reactions.filter((chip) => chip.mine).map((chip) => chip.emoji)),
        [reactions],
    );
    const canPick = canAddReactions && onReact !== undefined;

    const avatar = (
        <div
            className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center text-white font-bold select-none overflow-hidden"
            style={{ backgroundColor: authorAvatarUrl ? 'transparent' : avatarColor(authorId) }}
        >
            {authorAvatarUrl ? (
                <img src={authorAvatarUrl} alt="" className="w-full h-full object-cover" />
            ) : (
                (authorName.trim()[0] ?? '?').toUpperCase()
            )}
        </div>
    );

    return (
        <div
            className="group flex gap-4 px-4 py-1 hover:bg-black/5"
            data-highlighted={highlighted || undefined}
            style={{
                opacity: sending ? 0.5 : 1,
                borderLeft: failed ? '2px solid #ed4245' : highlighted ? '2px solid #faa61a' : '2px solid transparent',
                backgroundColor: highlighted ? 'rgba(250, 166, 26, 0.08)' : undefined,
            }}
            title={errorTitle}
        >
            {onSelectAuthor ? (
                <button
                    type="button"
                    onClick={onSelectAuthor}
                    aria-label={`Ver perfil de ${authorName}`}
                    className="shrink-0 self-start rounded-full cursor-pointer"
                >
                    {avatar}
                </button>
            ) : (
                avatar
            )}
            <div className="min-w-0 flex-1">
                <div className="flex items-baseline gap-2">
                    {onSelectAuthor ? (
                        <button
                            type="button"
                            onClick={onSelectAuthor}
                            className="font-bold text-sm text-white hover:underline cursor-pointer"
                        >
                            {authorName}
                        </button>
                    ) : (
                        <span className="font-bold text-sm text-white">{authorName}</span>
                    )}
                    {createdAt && (
                        <span className="text-xs" style={{ color: '#72767d' }}>{formatTime(createdAt)}</span>
                    )}
                    {!editing && (canPick || (canEdit && onStartEdit) || (canDelete && onRequestDelete) || onReport) && (
                        <span className="ml-auto flex gap-3">
                            {canPick && <ReactionPicker mine={mineEmojis} onPick={onReact} />}
                            {canEdit && onStartEdit && (
                                <button
                                    type="button"
                                    onClick={onStartEdit}
                                    aria-label="Editar mensaje"
                                    className="text-xs font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:underline"
                                    style={{ color: '#99aab5' }}
                                >
                                    Editar
                                </button>
                            )}
                            {canDelete && onRequestDelete && (
                                <button
                                    type="button"
                                    onClick={onRequestDelete}
                                    aria-label="Eliminar mensaje"
                                    className="text-xs font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:underline"
                                    style={{ color: '#ed4245' }}
                                >
                                    Eliminar
                                </button>
                            )}
                            {onReport && (
                                <button
                                    type="button"
                                    onClick={onReport}
                                    aria-label={REPORT_TEXTS.reportMessageLabel}
                                    className="text-xs font-semibold opacity-0 group-hover:opacity-100 focus:opacity-100 hover:underline"
                                    style={{ color: '#faa61a' }}
                                >
                                    {REPORT_TEXTS.action}
                                </button>
                            )}
                        </span>
                    )}
                </div>
                {editing && onSaveEdit && onCancelEdit ? (
                    <MessageEditor
                        initialContent={content}
                        maxLength={maxLength}
                        onSave={onSaveEdit}
                        onCancel={onCancelEdit}
                        mentionDirectory={mentionDirectory}
                        canMentionEveryone={canMentionEveryone}
                    />
                ) : (
                    /* Content comes from other users: always rendered as text, never as HTML. */
                    <>
                        {content && (
                            <p className="text-sm whitespace-pre-wrap break-words" style={{ color: '#dcddde' }}>
                                <MessageContent content={content} mentions={mentions} names={mentionDirectory.names} />
                                {editedAt && (
                                    <span className="ml-1 text-xs" style={{ color: '#72767d' }} title={formatFullDate(editedAt)}>
                                        (editado)
                                    </span>
                                )}
                            </p>
                        )}
                        {attachments && attachments.length > 0 && (
                            <div className="flex flex-wrap gap-2 mt-1">
                                {attachments.map((a, i) => (
                                    a.contentType.startsWith('image/') ? (
                                        <button key={i} type="button" onClick={() => setLightbox(a.url)}>
                                            <img
                                                src={a.url}
                                                alt={a.filename}
                                                className="max-h-60 max-w-xs rounded object-contain cursor-zoom-in"
                                            />
                                        </button>
                                    ) : (
                                        <button
                                            key={i}
                                            type="button"
                                            onClick={() => void downloadFile(a.url, a.filename)}
                                            className="flex items-center gap-1 px-3 py-2 rounded text-xs underline"
                                            style={{ backgroundColor: '#2f3136', color: '#7289da' }}
                                        >
                                            📄 {a.filename}
                                        </button>
                                    )
                                ))}
                            </div>
                        )}
                        {lightbox && (
                            <div
                                className="fixed inset-0 z-50 flex items-center justify-center bg-black/80"
                                onClick={() => setLightbox(null)}
                            >
                                <img
                                    src={lightbox}
                                    alt=""
                                    className="max-h-[90vh] max-w-[90vw] rounded object-contain"
                                    onClick={e => e.stopPropagation()}
                                />
                            </div>
                        )}
                    </>
                )}
                {onReact && (
                    <ReactionBar chips={reactions} canAddReactions={canAddReactions} onToggle={onReact} />
                )}
                {reactionError && (
                    <p role="alert" className="text-xs mt-1" style={{ color: '#ed4245' }}>{reactionError}</p>
                )}
                {deleteError && (
                    <p role="alert" className="text-xs mt-1" style={{ color: '#ed4245' }}>{deleteError}</p>
                )}
                {failed && (
                    <div className="flex items-center gap-3 mt-1 text-xs" style={{ color: '#ed4245' }}>
                        {errorText && <span>{errorText}</span>}
                        {onRetry && (
                            <button
                                type="button"
                                onClick={onRetry}
                                disabled={retryDisabled}
                                className="font-semibold underline disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                                Reintentar
                            </button>
                        )}
                        {onDiscard && (
                            <button type="button" onClick={onDiscard} className="font-semibold underline">
                                Descartar
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};
