import { mentionLabel, type MentionPick } from '@discordia/core';

interface MentionSuggestionsProps {
    suggestions: MentionPick[];
    activeIndex: number;
    onPick: (pick: MentionPick) => void;
}

const keyOf = (pick: MentionPick) => (pick.kind === 'everyone' ? 'everyone' : `${pick.kind}:${pick.id}`);

const HINTS: Record<MentionPick['kind'], string> = {
    user: '',
    role: 'Rol',
    everyone: 'Avisa a todos los que ven el canal',
};

// The list that opens above a text box after an `@` (SCRUM-47). The text box keeps the focus: the
// arrows, Enter, Tab and Escape are handled there, and a click is taken on mousedown so it does not
// blur it.
export const MentionSuggestions = ({ suggestions, activeIndex, onPick }: MentionSuggestionsProps) => {
    if (suggestions.length === 0) return null;
    return (
        <ul
            role="listbox"
            aria-label="Sugerencias de menciones"
            className="absolute bottom-full left-0 right-0 mb-2 rounded-md py-1 shadow-lg z-10"
            style={{ backgroundColor: '#2f3136', border: '1px solid #202225' }}
        >
            {suggestions.map((pick, index) => (
                <li
                    key={keyOf(pick)}
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseDown={(e) => {
                        e.preventDefault();
                        onPick(pick);
                    }}
                    className="flex items-baseline gap-2 px-3 py-1.5 text-sm cursor-pointer"
                    style={{ backgroundColor: index === activeIndex ? '#40444b' : 'transparent', color: '#dcddde' }}
                >
                    <span className="font-medium">{mentionLabel(pick)}</span>
                    {HINTS[pick.kind] && <span className="text-xs" style={{ color: '#99aab5' }}>{HINTS[pick.kind]}</span>}
                </li>
            ))}
        </ul>
    );
};
