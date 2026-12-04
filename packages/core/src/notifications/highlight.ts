import type { NotificationLevel } from '@discordia/api';

/** The level that holds when neither the channel nor the server chose one (`chat.yaml`). */
export const DEFAULT_NOTIFICATION_LEVEL: NotificationLevel = 'mentions';

/**
 * How a channel or a server shows: `highlight` is the red mark, `unread` the plain dot, `none`
 * nothing. Silencing never turns `unread` into `none`: a muted channel still counts as unread
 * (CA1 of SCRUM-77), it only stops being highlighted.
 */
export type Highlight = 'none' | 'unread' | 'highlight';

export interface HighlightInput {
    /** The level `chat` resolved for the channel. `undefined` while it is not known yet. */
    level: NotificationLevel | undefined;
    unread: boolean;
    mentionCount: number;
}

/**
 * The one rule of what is highlighted (SCRUM-78, `NotificationLevel` in `chat.yaml`), so web and
 * mobile cannot drift apart. An unknown level never highlights: it is a channel that got its first
 * message after the last load, and highlighting it before `chat` says its level would light a
 * channel of a muted server for a moment.
 */
export const highlightOf = ({ level, unread, mentionCount }: HighlightInput): Highlight => {
    const highlighted =
        (level === 'mentions' && mentionCount > 0) || (level === 'all' && (unread || mentionCount > 0));
    if (highlighted) return 'highlight';
    return unread ? 'unread' : 'none';
};

/**
 * Whether something that just arrived deserves an in-app notice (a toast or a sound), by the level of
 * its channel. A `mention` frame is `'mention'`; a `message.created` of another user is `'message'`.
 * With `all` a mention comes as both, so the caller notifies once per message.
 */
export const shouldAlert = (level: NotificationLevel | undefined, kind: 'mention' | 'message'): boolean =>
    level === 'all' || (level === 'mentions' && kind === 'mention');
