import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
    EMPTY_MENTION_DIRECTORY,
    ERROR_TEXTS,
    editErrorText,
    exceedsMentionLimits,
    useMentionInput,
    type MentionDirectory,
} from '@discordia/core';
import { MentionSuggestions } from './MentionSuggestions';
import { useMentionTextarea } from './useMentionTextarea';

interface MessageEditorProps {
    /** The stored content, with the marks of its mentions. The editor shows names instead. */
    initialContent: string;
    maxLength: number;
    /** Rejects with the HTTP error if the server refuses; the editor stays open and says why. */
    onSave: (content: string) => Promise<void>;
    onCancel: () => void;
    mentionDirectory?: MentionDirectory;
    canMentionEveryone?: boolean;
}

const COUNTER_THRESHOLD = 0.8;

// Edits a message where it is: Enter saves, Esc cancels and Shift+Enter breaks the line, like the
// composer. With the suggestions open, Enter and Esc are for them first.
export const MessageEditor = ({
    initialContent,
    maxLength,
    onSave,
    onCancel,
    mentionDirectory = EMPTY_MENTION_DIRECTORY,
    canMentionEveryone = false,
}: MessageEditorProps) => {
    const input = useMentionInput({
        users: mentionDirectory.users,
        roles: mentionDirectory.roles,
        canMentionEveryone,
        names: mentionDirectory.names,
        initialContent,
    });
    const [error, setError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const mentionKeys = useMentionTextarea(input, textareaRef);

    // The server limit counts runes of what is saved, marks included: [...content], an emoji is 1.
    const length = [...input.content].length;
    const tooLong = length > maxLength;
    const canSave = input.text.trim() !== '' && !tooLong && !saving;

    useEffect(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
    }, []);

    const save = async () => {
        if (!canSave) return;
        // Nothing changed: there is nothing to tell the server, and it would not mark it as edited.
        if (input.content === initialContent) {
            onCancel();
            return;
        }
        if (exceedsMentionLimits(input.content)) {
            setError(ERROR_TEXTS.TOO_MANY_MENTIONS);
            return;
        }
        setSaving(true);
        setError(null);
        try {
            await onSave(input.content);
        } catch (err) {
            setError(editErrorText(err));
            setSaving(false);
        }
    };

    const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.nativeEvent.isComposing) return;
        if (mentionKeys.onKeyDown(e)) return;
        if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
            return;
        }
        if (e.key !== 'Enter' || e.shiftKey) return;
        e.preventDefault();
        void save();
    };

    return (
        <div className="mt-1">
            <div className="relative">
                <MentionSuggestions
                    suggestions={input.suggestions}
                    activeIndex={input.activeIndex}
                    onPick={mentionKeys.pick}
                />
                <textarea
                    ref={textareaRef}
                    rows={2}
                    value={input.text}
                    disabled={saving}
                    aria-label="Editar mensaje"
                    aria-autocomplete="list"
                    aria-expanded={input.suggestions.length > 0}
                    onChange={(e) => {
                        mentionKeys.onChange(e);
                        setError(null);
                    }}
                    onSelect={mentionKeys.onSelect}
                    onKeyDown={handleKeyDown}
                    className="w-full resize-none rounded px-3 py-2 text-sm leading-6 outline-none"
                    style={{ backgroundColor: '#40444b', color: '#dcddde' }}
                />
            </div>
            <div className="flex items-center gap-3 mt-1 text-xs" style={{ color: '#99aab5' }}>
                <span>Esc para cancelar · Enter para guardar</span>
                {length >= maxLength * COUNTER_THRESHOLD && (
                    <span style={{ color: tooLong ? '#ed4245' : '#99aab5' }}>{length}/{maxLength}</span>
                )}
                <button type="button" onClick={onCancel} disabled={saving} className="font-semibold hover:underline">
                    Cancelar
                </button>
                <button
                    type="button"
                    onClick={() => void save()}
                    disabled={!canSave}
                    className="font-semibold text-blurple hover:underline disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    Guardar
                </button>
            </div>
            {error && (
                <p role="alert" className="text-xs mt-1" style={{ color: '#ed4245' }}>{error}</p>
            )}
        </div>
    );
};
