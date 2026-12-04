import type { MentionsDto } from '@discordia/api';

/**
 * Mentions (SCRUM-47). The marks travel inside `content` and are stored as written: `<@userId>`,
 * `<@&roleId>` and `@everyone`. `chat` resolves them when the message is saved, and only what it
 * listed in `mentions` is a mention; any other mark is text (CA4). The user never types or sees a
 * mark: the composer shows `@Name`, and `encodeMentions` turns it into the mark just before sending.
 *
 * The rules here copy `ParseMentions` in `chat` (internal/domain/mention.go), so the client shows a
 * message the way the server read it.
 */

/** More distinct users than this in one message are rejected with TOO_MANY_MENTIONS. */
export const MAX_MENTIONED_USERS = 20;
/** More distinct roles than this in one message are rejected with TOO_MANY_MENTIONS. */
export const MAX_MENTIONED_ROLES = 5;

export const EVERYONE_MARK = '@everyone';

/** A piece of a message's content. A mark the server did not resolve has `resolved: false`. */
export type MentionSegment =
    | { kind: 'text'; text: string }
    | { kind: 'user'; id: string; resolved: boolean }
    | { kind: 'role'; id: string; resolved: boolean }
    | { kind: 'everyone'; resolved: boolean };

/** Something the user picked from the suggestions. `label` is what the composer shows after the `@`. */
export type MentionPick =
    | { kind: 'user'; id: string; label: string }
    | { kind: 'role'; id: string; label: string }
    | { kind: 'everyone' };

const MARKS = /<@&([0-9a-fA-F-]{36})>|<@([0-9a-fA-F-]{36})>|@everyone/g;
// What uuid.Parse accepts at 36 characters: anything else in a mark leaves it as text.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Go's unicode.IsLetter and unicode.IsDigit. The fallback is for an engine without property escapes.
const WORD_CHAR = ((): RegExp => {
    try {
        return new RegExp('[\\p{L}\\p{Nd}_]', 'u');
    } catch {
        return /[A-Za-z0-9_À-ɏ]/;
    }
})();

const isWordChar = (char: string | undefined): boolean => char !== undefined && WORD_CHAR.test(char);

type Mark = { kind: 'user' | 'role'; id: string } | { kind: 'everyone' };

interface FoundMark {
    mark: Mark;
    start: number;
    end: number;
}

/** The marks of `content` in order, with the same rules as the server. Ids come out in lower case. */
const findMarks = (content: string): FoundMark[] => {
    const found: FoundMark[] = [];
    for (const match of content.matchAll(MARKS)) {
        const start = match.index ?? 0;
        const end = start + match[0].length;
        const [, roleId, userId] = match;
        const id = roleId ?? userId;
        if (id !== undefined) {
            if (UUID.test(id)) found.push({ mark: { kind: roleId ? 'role' : 'user', id: id.toLowerCase() }, start, end });
            continue;
        }
        // "@everyoneelse" is text: the server only counts it when no word character follows.
        if (!isWordChar(content[end])) found.push({ mark: { kind: 'everyone' }, start, end });
    }
    return found;
};

/**
 * Splits a message's content into text and marks, marking each one as resolved or not according to
 * `mentions`. How to show an unresolved mark is the UI's call, but never as the raw id. Without
 * `mentions` (a message built before they existed) nothing is resolved.
 */
export const splitMentions = (content: string, mentions?: MentionsDto | null): MentionSegment[] => {
    const users = new Set((mentions?.userIds ?? []).map((id) => id.toLowerCase()));
    const roles = new Set((mentions?.roleIds ?? []).map((id) => id.toLowerCase()));
    const segments: MentionSegment[] = [];
    let cursor = 0;
    const pushText = (text: string) => {
        if (text === '') return;
        const last = segments[segments.length - 1];
        if (last?.kind === 'text') last.text += text;
        else segments.push({ kind: 'text', text });
    };
    for (const { mark, start, end } of findMarks(content)) {
        pushText(content.slice(cursor, start));
        if (mark.kind === 'everyone') segments.push({ kind: 'everyone', resolved: mentions?.everyone === true });
        else segments.push({ kind: mark.kind, id: mark.id, resolved: (mark.kind === 'user' ? users : roles).has(mark.id) });
        cursor = end;
    }
    pushText(content.slice(cursor));
    return segments;
};

/**
 * Whether a message mentions the user: directly, through one of their roles, or with `@everyone`.
 * Never their own message, the same rule the server uses to decide whom to notify.
 */
export const mentionsMe = (
    message: { authorId: string; mentions?: MentionsDto | null },
    userId: string,
    myRoleIds: readonly string[] = [],
): boolean => {
    const { mentions } = message;
    if (!mentions || message.authorId === userId) return false;
    if (mentions.everyone) return true;
    const me = userId.toLowerCase();
    if (mentions.userIds.some((id) => id.toLowerCase() === me)) return true;
    const mine = new Set(myRoleIds.map((id) => id.toLowerCase()));
    return mentions.roleIds.some((id) => mine.has(id.toLowerCase()));
};

/** Longest query that still opens the suggestions: past it, the user is not looking for a name. */
const MAX_QUERY_LENGTH = 32;

/**
 * The `@...` the cursor is right after, which is what opens the suggestions: `query` is what was
 * typed after the `@`, and `start..end` is what `insertMention` replaces. The `@` has to start a
 * word (so an email address does not open it) and the query cannot have spaces. null when there is
 * nothing to suggest.
 */
export const mentionQuery = (
    text: string,
    caret: number,
): { query: string; start: number; end: number } | null => {
    const end = Math.min(Math.max(caret, 0), text.length);
    const start = text.lastIndexOf('@', end - 1);
    if (start === -1) return null;
    if (start > 0 && !/\s/.test(text[start - 1])) return null;
    const query = text.slice(start + 1, end);
    if (query.length > MAX_QUERY_LENGTH || /[\s@<>]/.test(query)) return null;
    return { query, start, end };
};

/** What the composer shows for a pick, with its `@`. */
export const mentionLabel = (pick: MentionPick): string => (pick.kind === 'everyone' ? EVERYONE_MARK : `@${pick.label}`);

/**
 * Replaces the `@query` at `range` with the pick's label and a space, and says where the cursor goes.
 * No second space is added if one already follows.
 */
export const insertMention = (
    text: string,
    range: { start: number; end: number },
    pick: MentionPick,
): { text: string; caret: number } => {
    const before = text.slice(0, range.start);
    const after = text.slice(range.end);
    const label = mentionLabel(pick);
    const spacer = /^\s/.test(after) ? '' : ' ';
    return { text: `${before}${label}${spacer}${after}`, caret: before.length + label.length + 1 };
};

const markOf = (pick: Exclude<MentionPick, { kind: 'everyone' }>): string =>
    pick.kind === 'user' ? `<@${pick.id}>` : `<@&${pick.id}>`;

/**
 * Turns the `@Name` of each pick into its mark, just before sending. A label only counts when it
 * starts a word and no word character follows (`@Ana` is not inside `@Anabel` nor in an email), and
 * the longest label wins, so `@Juan Pérez` is not read as `@Juan`. Every occurrence is encoded: two
 * mentions of the same person are one mention for the server. A pick whose text the user deleted
 * encodes nothing. `@everyone` is already its own mark. If two picks share a label, the first wins.
 */
export const encodeMentions = (text: string, picks: readonly MentionPick[]): string => {
    const named = picks
        .filter((pick): pick is Exclude<MentionPick, { kind: 'everyone' }> => pick.kind !== 'everyone' && pick.label !== '')
        .map((pick) => ({ pick, label: `@${pick.label}` }))
        .sort((a, b) => b.label.length - a.label.length);
    if (named.length === 0) return text;
    let out = '';
    let i = 0;
    while (i < text.length) {
        const startsWord = i === 0 || /\s/.test(text[i - 1]);
        const hit = text[i] === '@' && startsWord
            ? named.find(({ label }) => text.startsWith(label, i) && !isWordChar(text[i + label.length]))
            : undefined;
        if (hit) {
            out += markOf(hit.pick);
            i += hit.label.length;
        } else {
            out += text[i];
            i += 1;
        }
    }
    return out;
};

/**
 * The opposite of `encodeMentions`, for putting a message back in a text box (an edit, or a send the
 * server rejected): each mark whose name is known becomes `@Name` and a pick, so sending it again
 * encodes the same mark. A mark whose name is not known stays as it is, so it is not lost.
 */
export const decodeMentions = (
    content: string,
    names: { user: (id: string) => string | undefined; role: (id: string) => string | undefined },
): { text: string; picks: MentionPick[] } => {
    const picks: MentionPick[] = [];
    const seen = new Set<string>();
    let text = '';
    let cursor = 0;
    for (const { mark, start, end } of findMarks(content)) {
        if (mark.kind === 'everyone') continue;
        const label = mark.kind === 'user' ? names.user(mark.id) : names.role(mark.id);
        if (!label) continue;
        text += `${content.slice(cursor, start)}@${label}`;
        cursor = end;
        const key = `${mark.kind}:${mark.id}`;
        if (!seen.has(key)) {
            seen.add(key);
            picks.push({ kind: mark.kind, id: mark.id, label });
        }
    }
    return { text: text + content.slice(cursor), picks };
};

/**
 * Whether the content, already encoded, goes over the limits the server enforces: distinct users and
 * roles, counted before resolving them, the same way the server does.
 */
export const exceedsMentionLimits = (content: string): boolean => {
    const users = new Set<string>();
    const roles = new Set<string>();
    for (const { mark } of findMarks(content)) {
        if (mark.kind === 'user') users.add(mark.id);
        else if (mark.kind === 'role') roles.add(mark.id);
    }
    return users.size > MAX_MENTIONED_USERS || roles.size > MAX_MENTIONED_ROLES;
};

/** How a mention is shown when the name is not known: never the raw id. */
export const UNKNOWN_USER_MENTION = '@usuario-desconocido';
export const UNKNOWN_ROLE_MENTION = '@rol-desconocido';

/** The names the UI shows for the ids in the marks. undefined when it does not know one. */
export interface MentionNames {
    user: (id: string) => string | undefined;
    role: (id: string) => string | undefined;
}

/** The text a mark is shown as, with its `@`. Whether it stands out is the UI's call (`resolved`). */
export const mentionText = (segment: Exclude<MentionSegment, { kind: 'text' }>, names: MentionNames): string => {
    if (segment.kind === 'everyone') return EVERYONE_MARK;
    const name = segment.kind === 'user' ? names.user(segment.id) : names.role(segment.id);
    if (name) return `@${name}`;
    return segment.kind === 'user' ? UNKNOWN_USER_MENTION : UNKNOWN_ROLE_MENTION;
};

/** The users and roles the marks of `content` name, without repeats and in lower case. */
export const markedIds = (content: string): { userIds: string[]; roleIds: string[] } => {
    const userIds = new Set<string>();
    const roleIds = new Set<string>();
    for (const { mark } of findMarks(content)) {
        if (mark.kind === 'user') userIds.add(mark.id);
        else if (mark.kind === 'role') roleIds.add(mark.id);
    }
    return { userIds: [...userIds], roleIds: [...roleIds] };
};

/**
 * A message's content as plain text, with each mark shown as `@Name` (never the raw id). For a
 * message shown outside the chat, like a reported one: nothing stands out.
 */
export const mentionsAsText = (content: string, names: MentionNames): string =>
    splitMentions(content)
        .map((segment) => (segment.kind === 'text' ? segment.text : mentionText(segment, names)))
        .join('');

/** Someone or something that can be mentioned, with the name the suggestions show. */
export interface MentionCandidate {
    id: string;
    label: string;
}

export const MAX_MENTION_SUGGESTIONS = 8;

// Without accents or case: "pe" finds "Pérez".
const fold = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const startsAnyWord = (label: string, query: string): boolean => {
    if (query === '') return true;
    const q = fold(query);
    return fold(label).split(/\s+/).some((word) => word.startsWith(q));
};

/**
 * What the suggestions show for a query: members first, then roles and `@everyone`. Roles and
 * `@everyone` only with MENTION_EVERYONE, since without it the server leaves them as text (CA4). A
 * name matches when one of its words starts with the query, without accents or case. The members
 * leave room for the roles and `@everyone` that match, so typing "@ev" shows `@everyone` even in a
 * big server.
 */
export const suggestMentions = ({
    query,
    users,
    roles,
    canMentionEveryone,
    limit = MAX_MENTION_SUGGESTIONS,
}: {
    query: string;
    users: readonly MentionCandidate[];
    roles: readonly MentionCandidate[];
    canMentionEveryone: boolean;
    limit?: number;
}): MentionPick[] => {
    const special: MentionPick[] = canMentionEveryone
        ? [
              ...roles
                  .filter((role) => startsAnyWord(role.label, query))
                  .map((role): MentionPick => ({ kind: 'role', id: role.id, label: role.label })),
              ...(startsAnyWord('everyone', query) ? [{ kind: 'everyone' } as const] : []),
          ]
        : [];
    const shownSpecial = special.slice(0, Math.ceil(limit / 2));
    const members = users
        .filter((user) => startsAnyWord(user.label, query))
        .map((user): MentionPick => ({ kind: 'user', id: user.id, label: user.label }))
        .slice(0, limit - shownSpecial.length);
    return [...members, ...shownSpecial].slice(0, limit);
};
