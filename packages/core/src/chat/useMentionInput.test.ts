// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useMentionInput, type MentionInputOptions } from './useMentionInput';

const ANA = '11111111-1111-4111-8111-111111111111';
const MODS = '33333333-3333-4333-8333-333333333333';

const options = (overrides: Partial<MentionInputOptions> = {}): MentionInputOptions => ({
    users: [{ id: ANA, label: 'Ana María' }],
    roles: [{ id: MODS, label: 'Moderador' }],
    canMentionEveryone: true,
    names: { user: (id) => (id === ANA ? 'Ana María' : undefined), role: (id) => (id === MODS ? 'Moderador' : undefined) },
    ...overrides,
});

const render = (overrides: Partial<MentionInputOptions> = {}) =>
    renderHook((props: MentionInputOptions) => useMentionInput(props), { initialProps: options(overrides) });

describe('useMentionInput', () => {
    it('typing @ and a prefix opens the suggestions; picking inserts the name and sends the mark', () => {
        const { result } = render();

        act(() => result.current.change('hola @an'));
        expect(result.current.suggestions).toEqual([{ kind: 'user', id: ANA, label: 'Ana María' }]);

        let caret: number | null = null;
        act(() => {
            caret = result.current.pick();
        });

        expect(result.current.text).toBe('hola @Ana María ');
        expect(caret).toBe(16);
        expect(result.current.suggestions).toEqual([]);
        expect(result.current.content).toBe(`hola <@${ANA}> `);
    });

    it('the arrows move the highlighted suggestion, wrapping around, and pick takes that one', () => {
        const { result } = render();
        act(() => result.current.change('@'));
        expect(result.current.suggestions).toHaveLength(3);

        act(() => result.current.moveActive(-1));
        expect(result.current.activeIndex).toBe(2);
        act(() => {
            result.current.pick();
        });

        expect(result.current.content).toBe('@everyone ');
    });

    it('without MENTION_EVERYONE neither roles nor @everyone are offered', () => {
        const { result } = render({ canMentionEveryone: false });

        act(() => result.current.change('@'));

        expect(result.current.suggestions).toEqual([{ kind: 'user', id: ANA, label: 'Ana María' }]);
    });

    it('Escape closes them until another @ starts', () => {
        const { result } = render();
        act(() => result.current.change('@a'));
        act(() => result.current.dismiss());
        expect(result.current.suggestions).toEqual([]);

        act(() => result.current.change('@an'));
        expect(result.current.suggestions).toEqual([]);

        act(() => result.current.change('@an @'));
        expect(result.current.suggestions).not.toEqual([]);
    });

    it('looks at the cursor, not at the end of the text', () => {
        const { result } = render();
        act(() => result.current.change('@an y algo más', 3));
        expect(result.current.suggestions).toHaveLength(1);

        act(() => result.current.moveCaret(14));
        expect(result.current.suggestions).toEqual([]);
    });

    it('a name the user typed by hand without picking it is sent as text', () => {
        const { result } = render();

        act(() => result.current.change('hola @Ana María'));

        expect(result.current.content).toBe('hola @Ana María');
    });

    it('starts from a content with marks showing names, and sends the same marks back', () => {
        const { result } = render({ initialContent: `hola <@${ANA}> y <@&${MODS}>` });

        expect(result.current.text).toBe('hola @Ana María y @Moderador');
        expect(result.current.content).toBe(`hola <@${ANA}> y <@&${MODS}>`);
    });

    it('reset leaves it empty, or loads a message the server gave back with names', () => {
        const { result } = render();
        act(() => result.current.change('algo'));

        act(() => result.current.reset());
        expect(result.current.text).toBe('');

        act(() => result.current.reset(`<@${ANA}>`));
        expect(result.current.text).toBe('@Ana María');
        expect(result.current.content).toBe(`<@${ANA}>`);
    });

    it('pick does nothing when nothing is being looked up', () => {
        const { result } = render();
        act(() => result.current.change('hola'));

        let caret: number | null = 0;
        act(() => {
            caret = result.current.pick();
        });

        expect(caret).toBeNull();
        expect(result.current.text).toBe('hola');
    });
});
