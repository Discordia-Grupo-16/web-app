import { useLayoutEffect, useRef, type ChangeEvent, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import type { MentionInput, MentionPick } from '@discordia/core';

// Wires a <textarea> to a `useMentionInput` (SCRUM-47): the cursor it reports, the keys of the
// suggestions, and where the cursor goes after a pick.
export const useMentionTextarea = (input: MentionInput, ref: RefObject<HTMLTextAreaElement | null>) => {
    const nextCaret = useRef<number | null>(null);

    // The pick changes the value, and React puts the cursor at the end: move it to after the name.
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el || nextCaret.current === null) return;
        el.setSelectionRange(nextCaret.current, nextCaret.current);
        nextCaret.current = null;
    }, [input.text, ref]);

    const pick = (chosen?: MentionPick) => {
        const caret = input.pick(chosen);
        if (caret !== null) nextCaret.current = caret;
        ref.current?.focus();
    };

    /** True when the key was for the open suggestions, so the text box must not act on it. */
    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
        if (input.suggestions.length === 0 || e.nativeEvent.isComposing) return false;
        switch (e.key) {
            case 'ArrowDown':
            case 'ArrowUp':
                e.preventDefault();
                input.moveActive(e.key === 'ArrowDown' ? 1 : -1);
                return true;
            case 'Enter':
            case 'Tab':
                if (e.shiftKey) return false;
                e.preventDefault();
                pick();
                return true;
            case 'Escape':
                e.preventDefault();
                input.dismiss();
                return true;
            default:
                return false;
        }
    };

    const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => input.change(e.target.value, e.target.selectionStart);
    const onSelect = (e: SyntheticEvent<HTMLTextAreaElement>) => input.moveCaret(e.currentTarget.selectionStart);

    return { onKeyDown, onChange, onSelect, pick };
};
