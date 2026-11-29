import { describe, expect, it } from 'vitest';
import type { NotificationLevel } from '@discordia/api';
import { highlightOf, shouldAlert, type Highlight } from './highlight';

describe('highlightOf', () => {
    // The whole table of the contract (`NotificationLevel` in chat.yaml): 3 levels, plus the unknown
    // one, by unread and by whether there are mentions.
    const cases: [NotificationLevel | undefined, boolean, number, Highlight][] = [
        ['all', false, 0, 'none'],
        ['all', true, 0, 'highlight'],
        ['all', false, 2, 'highlight'],
        ['all', true, 2, 'highlight'],
        ['mentions', false, 0, 'none'],
        ['mentions', true, 0, 'unread'],
        ['mentions', false, 2, 'highlight'],
        ['mentions', true, 2, 'highlight'],
        // Muted or "Nada": still unread (CA1 of SCRUM-77), never highlighted.
        ['none', false, 0, 'none'],
        ['none', true, 0, 'unread'],
        ['none', false, 2, 'none'],
        ['none', true, 2, 'unread'],
        // Not known yet: as none, so a channel of a muted server never lights for a moment.
        [undefined, true, 2, 'unread'],
        [undefined, false, 0, 'none'],
    ];

    it.each(cases)('level %s, unread %s, %i mentions → %s', (level, unread, mentionCount, expected) => {
        expect(highlightOf({ level, unread, mentionCount })).toBe(expected);
    });
});

describe('shouldAlert', () => {
    it('all notifies of every message and mention, mentions only of mentions, none and unknown of nothing', () => {
        expect(shouldAlert('all', 'message')).toBe(true);
        expect(shouldAlert('all', 'mention')).toBe(true);
        expect(shouldAlert('mentions', 'message')).toBe(false);
        expect(shouldAlert('mentions', 'mention')).toBe(true);
        expect(shouldAlert('none', 'message')).toBe(false);
        expect(shouldAlert('none', 'mention')).toBe(false);
        expect(shouldAlert(undefined, 'mention')).toBe(false);
    });
});
