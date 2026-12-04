import { describe, expect, it } from 'vitest';
import type { MentionsDto } from '@discordia/api';
import {
    decodeMentions,
    encodeMentions,
    exceedsMentionLimits,
    insertMention,
    markedIds,
    MAX_MENTIONED_ROLES,
    MAX_MENTIONED_USERS,
    MAX_MENTION_SUGGESTIONS,
    mentionQuery,
    mentionsAsText,
    mentionsMe,
    mentionText,
    splitMentions,
    suggestMentions,
    UNKNOWN_ROLE_MENTION,
    UNKNOWN_USER_MENTION,
    type MentionPick,
} from './mentions';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const MODS = '33333333-3333-4333-8333-333333333333';

const mentions = (overrides: Partial<MentionsDto> = {}): MentionsDto => ({
    userIds: [],
    roleIds: [],
    everyone: false,
    ...overrides,
});

// n distinct UUIDs, all valid.
const ids = (n: number, prefix: string) =>
    Array.from({ length: n }, (_, i) => `${prefix}${String(i).padStart(7, '0')}-0000-4000-8000-000000000000`);

describe('splitMentions', () => {
    it('a text without marks is a single text segment', () => {
        expect(splitMentions('hola a todos', mentions())).toEqual([{ kind: 'text', text: 'hola a todos' }]);
    });

    it('an empty content has no segments', () => {
        expect(splitMentions('', mentions())).toEqual([]);
    });

    it('marks what the server resolved, and only that', () => {
        const content = `hola <@${ANA}> y <@${BETO}>, avisen a <@&${MODS}>`;

        expect(splitMentions(content, mentions({ userIds: [ANA], roleIds: [MODS] }))).toEqual([
            { kind: 'text', text: 'hola ' },
            { kind: 'user', id: ANA, resolved: true },
            { kind: 'text', text: ' y ' },
            // Not in mentions: the server did not take it (not a member, or cannot see the channel).
            { kind: 'user', id: BETO, resolved: false },
            { kind: 'text', text: ', avisen a ' },
            { kind: 'role', id: MODS, resolved: true },
        ]);
    });

    it('@everyone without the permission stays unresolved, so the UI shows it as text (CA4)', () => {
        expect(splitMentions('@everyone hola', mentions())).toEqual([
            { kind: 'everyone', resolved: false },
            { kind: 'text', text: ' hola' },
        ]);
        expect(splitMentions('@everyone hola', mentions({ everyone: true }))[0]).toEqual({ kind: 'everyone', resolved: true });
    });

    it('a mark glued to text is still a mark, as for the server', () => {
        expect(splitMentions(`hola<@${ANA}>!`, mentions({ userIds: [ANA] }))).toEqual([
            { kind: 'text', text: 'hola' },
            { kind: 'user', id: ANA, resolved: true },
            { kind: 'text', text: '!' },
        ]);
    });

    it('@everyone followed by a letter, a digit or _ is text, also with an accent', () => {
        for (const word of ['@everyoneX', '@everyone1', '@everyone_', '@everyoneá']) {
            expect(splitMentions(word, mentions({ everyone: true }))).toEqual([{ kind: 'text', text: word }]);
        }
        expect(splitMentions('@everyone,', mentions({ everyone: true }))[0]).toEqual({ kind: 'everyone', resolved: true });
    });

    it('a mark whose id is not a UUID is text, never a mention', () => {
        // The first one has the 36 characters the pattern takes, but no hyphens where a UUID has them.
        const content = `<@${'a'.repeat(36)}> <@&${'-'.repeat(36)}> <@123>`;
        expect(splitMentions(content, mentions())).toEqual([{ kind: 'text', text: content }]);
    });

    it('compares ids without case: the server stores them in lower case', () => {
        expect(splitMentions(`<@${ANA.toUpperCase()}>`, mentions({ userIds: [ANA] }))).toEqual([
            { kind: 'user', id: ANA, resolved: true },
        ]);
    });

    it('without mentions (a message from before SCRUM-47) nothing is resolved', () => {
        expect(splitMentions(`<@${ANA}> @everyone`, undefined)).toEqual([
            { kind: 'user', id: ANA, resolved: false },
            { kind: 'text', text: ' ' },
            { kind: 'everyone', resolved: false },
        ]);
    });
});

describe('mentionsMe', () => {
    const message = (m: Partial<MentionsDto>, authorId = BETO) => ({ authorId, mentions: mentions(m) });

    it('a direct mention, by a role of mine, or @everyone', () => {
        expect(mentionsMe(message({ userIds: [ANA] }), ANA)).toBe(true);
        expect(mentionsMe(message({ roleIds: [MODS] }), ANA, [MODS])).toBe(true);
        expect(mentionsMe(message({ everyone: true }), ANA)).toBe(true);
    });

    it('a role I do not have, someone else, or no mentions at all', () => {
        expect(mentionsMe(message({ roleIds: [MODS] }), ANA, [])).toBe(false);
        expect(mentionsMe(message({ userIds: [BETO] }), ANA)).toBe(false);
        expect(mentionsMe({ authorId: BETO }, ANA)).toBe(false);
    });

    it('never my own message, even when it mentions me or everyone', () => {
        expect(mentionsMe(message({ userIds: [ANA], everyone: true }, ANA), ANA)).toBe(false);
    });

    it('compares ids without case', () => {
        expect(mentionsMe(message({ userIds: [ANA] }), ANA.toUpperCase())).toBe(true);
        expect(mentionsMe(message({ roleIds: [MODS] }), ANA, [MODS.toUpperCase()])).toBe(true);
    });
});

describe('mentionQuery', () => {
    it('opens right after an @ that starts a word', () => {
        expect(mentionQuery('@', 1)).toEqual({ query: '', start: 0, end: 1 });
        expect(mentionQuery('hola @an', 8)).toEqual({ query: 'an', start: 5, end: 8 });
    });

    it('looks at what is before the cursor, not at the end of the text', () => {
        expect(mentionQuery('hola @an y chau', 8)).toEqual({ query: 'an', start: 5, end: 8 });
    });

    it('stays closed for an email, after a space, or without an @', () => {
        expect(mentionQuery('ana@mail', 8)).toBeNull();
        expect(mentionQuery('@ana hola', 9)).toBeNull();
        expect(mentionQuery('hola', 4)).toBeNull();
    });

    it('stays closed for a query that is too long to be a name', () => {
        expect(mentionQuery(`@${'a'.repeat(33)}`, 34)).toBeNull();
        expect(mentionQuery(`@${'a'.repeat(32)}`, 33)).not.toBeNull();
    });

    it('opens after a newline too', () => {
        expect(mentionQuery('hola\n@b', 7)).toEqual({ query: 'b', start: 5, end: 7 });
    });
});

describe('insertMention', () => {
    const ana: MentionPick = { kind: 'user', id: ANA, label: 'Ana María' };

    it('replaces the query with the label and a space, and puts the cursor after it', () => {
        const text = 'hola @an';
        const range = mentionQuery(text, text.length)!;

        expect(insertMention(text, range, ana)).toEqual({ text: 'hola @Ana María ', caret: 16 });
    });

    it('keeps what follows, without doubling the space, and the cursor goes past it', () => {
        expect(insertMention('hola @an y chau', { start: 5, end: 8 }, ana)).toEqual({
            text: 'hola @Ana María y chau',
            caret: 16,
        });
    });

    it('@everyone is inserted as itself', () => {
        expect(insertMention('@ev', { start: 0, end: 3 }, { kind: 'everyone' })).toEqual({ text: '@everyone ', caret: 10 });
    });
});

describe('encodeMentions', () => {
    const ana: MentionPick = { kind: 'user', id: ANA, label: 'Ana' };
    const juanPerez: MentionPick = { kind: 'user', id: BETO, label: 'Juan Pérez' };
    const mods: MentionPick = { kind: 'role', id: MODS, label: 'Moderador' };

    it('turns each picked name into its mark, so the user never sees an id', () => {
        expect(encodeMentions('hola @Ana, avisá a @Moderador', [ana, mods])).toBe(`hola <@${ANA}>, avisá a <@&${MODS}>`);
    });

    it('a name with spaces is one mention', () => {
        expect(encodeMentions('@Juan Pérez hola', [juanPerez])).toBe(`<@${BETO}> hola`);
    });

    it('two mentions of the same person are both encoded', () => {
        expect(encodeMentions('@Ana y @Ana', [ana])).toBe(`<@${ANA}> y <@${ANA}>`);
    });

    it('the longest name wins when one starts another', () => {
        const juan: MentionPick = { kind: 'user', id: ANA, label: 'Juan' };
        expect(encodeMentions('@Juan Pérez y @Juan', [juan, juanPerez])).toBe(`<@${BETO}> y <@${ANA}>`);
    });

    it('leaves alone a name inside a longer word or an email', () => {
        expect(encodeMentions('@Anabel y ana@Ana', [ana])).toBe('@Anabel y ana@Ana');
    });

    it('a pick whose text the user deleted encodes nothing, and @everyone stays as it is', () => {
        expect(encodeMentions('@everyone hola', [ana, { kind: 'everyone' }])).toBe('@everyone hola');
    });
});

describe('decodeMentions', () => {
    const names = {
        user: (id: string) => ({ [ANA]: 'Ana', [BETO]: 'Juan Pérez' })[id],
        role: (id: string) => ({ [MODS]: 'Moderador' })[id],
    };

    it('turns known marks into names and picks, and encoding gives back the same content', () => {
        const content = `hola <@${ANA}> y <@${ANA}>, <@&${MODS}> y <@${BETO}> @everyone`;

        const { text, picks } = decodeMentions(content, names);

        expect(text).toBe('hola @Ana y @Ana, @Moderador y @Juan Pérez @everyone');
        expect(picks).toEqual([
            { kind: 'user', id: ANA, label: 'Ana' },
            { kind: 'role', id: MODS, label: 'Moderador' },
            { kind: 'user', id: BETO, label: 'Juan Pérez' },
        ]);
        expect(encodeMentions(text, picks)).toBe(content);
    });

    it('keeps a mark whose name is not known, so the mention is not lost', () => {
        const unknown = '44444444-4444-4444-8444-444444444444';

        expect(decodeMentions(`hola <@${unknown}>`, names)).toEqual({ text: `hola <@${unknown}>`, picks: [] });
    });
});

describe('exceedsMentionLimits', () => {
    const users = (n: number) => ids(n, 'a').map((id) => `<@${id}>`).join(' ');
    const roles = (n: number) => ids(n, 'b').map((id) => `<@&${id}>`).join(' ');

    it('allows up to the limits and rejects one more, like the server', () => {
        expect(exceedsMentionLimits(users(MAX_MENTIONED_USERS))).toBe(false);
        expect(exceedsMentionLimits(users(MAX_MENTIONED_USERS + 1))).toBe(true);
        expect(exceedsMentionLimits(roles(MAX_MENTIONED_ROLES))).toBe(false);
        expect(exceedsMentionLimits(roles(MAX_MENTIONED_ROLES + 1))).toBe(true);
    });

    it('counts distinct ids, whatever their case: the same person twice is one', () => {
        const [id] = ids(1, 'a');
        const many = `${users(MAX_MENTIONED_USERS)} <@${id}> <@${id.toUpperCase()}>`;

        expect(exceedsMentionLimits(many)).toBe(false);
    });

    it('does not count @everyone or marks that are not mentions', () => {
        expect(exceedsMentionLimits(`${users(MAX_MENTIONED_USERS)} @everyone <@no>`)).toBe(false);
    });
});

describe('mentionText', () => {
    const names = {
        user: (id: string) => (id === ANA ? 'Ana' : undefined),
        role: (id: string) => (id === MODS ? 'Moderador' : undefined),
    };

    it('shows the name of a known user or role, resolved or not', () => {
        expect(mentionText({ kind: 'user', id: ANA, resolved: true }, names)).toBe('@Ana');
        expect(mentionText({ kind: 'user', id: ANA, resolved: false }, names)).toBe('@Ana');
        expect(mentionText({ kind: 'role', id: MODS, resolved: true }, names)).toBe('@Moderador');
        expect(mentionText({ kind: 'everyone', resolved: false }, names)).toBe('@everyone');
    });

    it('never the raw id: an unknown one is shown as unknown', () => {
        expect(mentionText({ kind: 'user', id: BETO, resolved: true }, names)).toBe(UNKNOWN_USER_MENTION);
        expect(mentionText({ kind: 'role', id: BETO, resolved: false }, names)).toBe(UNKNOWN_ROLE_MENTION);
    });
});

describe('suggestMentions', () => {
    const users = [
        { id: 'u1', label: 'Ana María' },
        { id: 'u2', label: 'Juan Pérez' },
        { id: 'u3', label: 'Evaristo' },
    ];
    const roles = [{ id: 'r1', label: 'Moderador' }, { id: 'r2', label: 'Equipo' }];

    it('filters by the start of any word of the name, without accents or case', () => {
        expect(suggestMentions({ query: 'pe', users, roles, canMentionEveryone: false })).toEqual([
            { kind: 'user', id: 'u2', label: 'Juan Pérez' },
        ]);
        expect(suggestMentions({ query: 'MAR', users, roles, canMentionEveryone: false })).toEqual([
            { kind: 'user', id: 'u1', label: 'Ana María' },
        ]);
    });

    it('without MENTION_EVERYONE it never offers roles or @everyone (CA4)', () => {
        expect(suggestMentions({ query: 'e', users, roles, canMentionEveryone: false })).toEqual([
            { kind: 'user', id: 'u3', label: 'Evaristo' },
        ]);
    });

    it('with it, members first and then the roles and @everyone that match', () => {
        expect(suggestMentions({ query: 'e', users, roles, canMentionEveryone: true })).toEqual([
            { kind: 'user', id: 'u3', label: 'Evaristo' },
            { kind: 'role', id: 'r2', label: 'Equipo' },
            { kind: 'everyone' },
        ]);
    });

    it('shows at most 8, and leaves room for @everyone in a big server', () => {
        const many = Array.from({ length: 20 }, (_, i) => ({ id: `u${i}`, label: `Eva ${i}` }));

        const shown = suggestMentions({ query: 'ev', users: many, roles: [], canMentionEveryone: true });

        expect(shown).toHaveLength(MAX_MENTION_SUGGESTIONS);
        expect(shown[shown.length - 1]).toEqual({ kind: 'everyone' });
    });

    it('an empty query offers everyone it can', () => {
        expect(suggestMentions({ query: '', users, roles: [], canMentionEveryone: false })).toHaveLength(3);
    });
});

describe('markedIds', () => {
    it('lists the users and roles of the marks, once each and in lower case', () => {
        const content = `<@${ANA.toUpperCase()}> y <@${ANA}>, <@&${MODS}> @everyone <@${BETO}>`;

        expect(markedIds(content)).toEqual({ userIds: [ANA, BETO], roleIds: [MODS] });
    });

    it('ignores what is not a mark', () => {
        expect(markedIds('<@no-es-un-id> @everyoneelse hola')).toEqual({ userIds: [], roleIds: [] });
    });
});

describe('mentionsAsText', () => {
    const names = {
        user: (id: string) => (id === ANA ? 'Ana' : undefined),
        role: (id: string) => (id === MODS ? 'Moderador' : undefined),
    };

    it('shows each mark as @Name, keeping the rest of the text', () => {
        expect(mentionsAsText(`<@${ANA}> holaaa, <@&${MODS}> @everyone`, names)).toBe('@Ana holaaa, @Moderador @everyone');
    });

    it('never shows the raw id of someone it does not know', () => {
        expect(mentionsAsText(`chau <@${BETO}>`, names)).toBe(`chau ${UNKNOWN_USER_MENTION}`);
    });

    it('leaves a text without marks as it is', () => {
        expect(mentionsAsText('<b>sin marcas</b>', names)).toBe('<b>sin marcas</b>');
    });
});
