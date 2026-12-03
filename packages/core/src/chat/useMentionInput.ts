import { useCallback, useMemo, useState } from 'react';
import {
    decodeMentions,
    encodeMentions,
    insertMention,
    mentionQuery,
    suggestMentions,
    type MentionCandidate,
    type MentionNames,
    type MentionPick,
} from './mentions';

export interface MentionInputOptions {
    users: readonly MentionCandidate[];
    roles: readonly MentionCandidate[];
    /** MENTION_EVERYONE: without it roles and `@everyone` are not suggested (CA4). */
    canMentionEveryone: boolean;
    /** Content with marks to start from (an edit). Shown with names, so the user never sees an id. */
    initialContent?: string;
    names?: MentionNames;
}

export interface MentionInput {
    /** What the text box shows: names, not marks. */
    text: string;
    /** Where the cursor is. The platform reports it; after a pick it says where to put it. */
    caret: number;
    /** What goes to the server: the text with each picked name turned into its mark. */
    content: string;
    /** The text box changed. `caret` is where the cursor ended up (the end if unknown). */
    change: (text: string, caret?: number) => void;
    /** The cursor moved without the text changing (a click, the arrows). */
    moveCaret: (caret: number) => void;
    /** Empty when nothing is being looked up. */
    suggestions: MentionPick[];
    activeIndex: number;
    /** Moves the highlighted suggestion, wrapping around. */
    moveActive: (delta: 1 | -1) => void;
    /** Inserts a suggestion (the highlighted one if none is given). Returns where the cursor goes. */
    pick: (pick?: MentionPick) => number | null;
    /** Closes the suggestions until the user starts another `@`. */
    dismiss: () => void;
    /** Replaces everything: after sending (empty) or when the server gave a message back. */
    reset: (content?: string) => void;
}

const decode = (content: string, names: MentionNames | undefined) =>
    names ? decodeMentions(content, names) : { text: content, picks: [] as MentionPick[] };

/**
 * The state of a text box with mentions (SCRUM-47), the same on web and mobile: the text with names,
 * the picks that turn them into marks, the cursor and the suggestions for the `@...` before it.
 * Each platform only wires its events (keys on the web, taps on mobile).
 */
export const useMentionInput = ({
    users,
    roles,
    canMentionEveryone,
    initialContent = '',
    names,
}: MentionInputOptions): MentionInput => {
    const [state, setState] = useState(() => {
        const { text, picks } = decode(initialContent, names);
        return { text, picks, caret: text.length };
    });
    const [active, setActive] = useState(0);
    // The `@` whose suggestions the user closed: they stay closed until another one starts.
    const [dismissedAt, setDismissedAt] = useState<number | null>(null);

    const query = mentionQuery(state.text, state.caret);
    const typed = query?.query ?? null;
    const typedAt = query?.start ?? null;
    const suggestions = useMemo(
        () =>
            typed !== null && typedAt !== dismissedAt
                ? suggestMentions({ query: typed, users, roles, canMentionEveryone })
                : [],
        [typed, typedAt, dismissedAt, users, roles, canMentionEveryone],
    );
    const activeIndex = suggestions.length === 0 ? 0 : Math.min(active, suggestions.length - 1);

    const change = useCallback((text: string, caret?: number) => {
        setState((current) => ({ ...current, text, caret: caret ?? text.length }));
        setActive(0);
    }, []);

    const moveCaret = useCallback((caret: number) => {
        setState((current) => (current.caret === caret ? current : { ...current, caret }));
    }, []);

    const moveActive = useCallback(
        (delta: 1 | -1) => {
            if (suggestions.length === 0) return;
            setActive((activeIndex + delta + suggestions.length) % suggestions.length);
        },
        [suggestions.length, activeIndex],
    );

    const pick = useCallback(
        (chosen?: MentionPick): number | null => {
            const target = chosen ?? suggestions[activeIndex];
            if (!target || !query) return null;
            const inserted = insertMention(state.text, query, target);
            setState({ text: inserted.text, caret: inserted.caret, picks: [...state.picks, target] });
            setActive(0);
            return inserted.caret;
        },
        [suggestions, activeIndex, query, state],
    );

    const dismiss = useCallback(() => {
        if (query) setDismissedAt(query.start);
    }, [query]);

    const reset = useCallback(
        (content = '') => {
            const { text, picks } = decode(content, names);
            setState({ text, picks, caret: text.length });
            setActive(0);
            setDismissedAt(null);
        },
        [names],
    );

    const content = useMemo(() => encodeMentions(state.text, state.picks), [state.text, state.picks]);

    return {
        text: state.text,
        caret: state.caret,
        content,
        change,
        moveCaret,
        suggestions,
        activeIndex,
        moveActive,
        pick,
        dismiss,
        reset,
    };
};
