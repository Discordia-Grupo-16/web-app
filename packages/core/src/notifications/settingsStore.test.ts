import { describe, expect, it } from 'vitest';
import type { NotificationSetting } from '@discordia/api';
import {
    choiceOf,
    initialNotificationSettingsState,
    isCustomChoice,
    isNewerSetting,
    notificationSettingsReducer,
    resetOf,
    scopeKey,
    serverLevelOf,
    type NotificationSettingsAction,
    type NotificationSettingsState,
} from './settingsStore';

const at = (n: number) => new Date(Date.UTC(2026, 10, 29, 12, n)).toISOString();

const server = (overrides: Partial<NotificationSetting> = {}): NotificationSetting => ({
    scopeType: 'server',
    scopeId: 's1',
    serverId: 's1',
    level: 'all',
    muted: false,
    updatedAt: at(1),
    ...overrides,
});

const channel = (overrides: Partial<NotificationSetting> = {}): NotificationSetting => ({
    scopeType: 'channel',
    scopeId: 'c1',
    serverId: 's1',
    level: 'none',
    muted: false,
    updatedAt: at(1),
    ...overrides,
});

const run = (...actions: NotificationSettingsAction[]): NotificationSettingsState =>
    actions.reduce(notificationSettingsReducer, initialNotificationSettingsState);

const updated = (setting: NotificationSetting): NotificationSettingsAction => ({ type: 'updated', setting });
const loaded = (...items: NotificationSetting[]): NotificationSettingsAction => ({ type: 'loaded', items });
const START: NotificationSettingsAction = { type: 'loadStarted' };

describe('isNewerSetting', () => {
    it('compares the dates as instants: Go omits the trailing zeros of the milliseconds', () => {
        // As text, '12:00:00.5Z' < '12:00:00Z'. As instants it is the opposite.
        const whole = server({ updatedAt: '2026-11-29T12:00:00Z' });
        const half = server({ updatedAt: '2026-11-29T12:00:00.5Z' });

        expect(isNewerSetting(half, whole)).toBe(true);
        expect(isNewerSetting(whole, half)).toBe(false);
        expect(isNewerSetting(whole, server({ updatedAt: '2026-11-29T12:00:00.000Z' }))).toBe(false);
    });

    it('falls back to the text when a date does not parse', () => {
        expect(isNewerSetting(server({ updatedAt: 'b' }), server({ updatedAt: 'a' }))).toBe(true);
        expect(isNewerSetting(server({ updatedAt: 'a' }), server({ updatedAt: 'b' }))).toBe(false);
    });
});

describe('notificationSettingsReducer', () => {
    it('loaded keeps each setting by scope, and the same id in another scope is another setting', () => {
        const state = run(START, loaded(server(), channel({ scopeId: 's1' })));

        expect(choiceOf(state, 'server', 's1')).toEqual({ level: 'all', muted: false });
        expect(choiceOf(state, 'channel', 's1')).toEqual({ level: 'none', muted: false });
    });

    it('a frame applies only if it is newer: an old or repeated one does not undo a new one', () => {
        const state = run(START, loaded(server({ level: 'all', updatedAt: at(5) })));

        const old = notificationSettingsReducer(state, updated(server({ level: 'none', updatedAt: at(3) })));
        const same = notificationSettingsReducer(state, updated(server({ level: 'none', updatedAt: at(5) })));
        const newer = notificationSettingsReducer(state, updated(server({ level: 'none', updatedAt: at(6) })));

        expect(old).toBe(state);
        expect(same).toBe(state);
        expect(choiceOf(newer, 'server', 's1').level).toBe('none');
    });

    it('a frame for a scope it did not have is applied', () => {
        const state = run(START, loaded(), updated(channel({ muted: true })));

        expect(choiceOf(state, 'channel', 'c1')).toEqual({ level: 'none', muted: true });
    });

    it('a DELETE (level null, muted false) reads as the default, and stops an older frame from coming back', () => {
        const state = run(
            START,
            loaded(channel({ muted: true, updatedAt: at(2) })),
            updated(channel({ level: null, muted: false, updatedAt: at(4) })),
            updated(channel({ muted: true, updatedAt: at(3) })),
        );

        expect(choiceOf(state, 'channel', 'c1')).toEqual({ level: null, muted: false });
        expect(isCustomChoice(choiceOf(state, 'channel', 'c1'))).toBe(false);
    });

    it('loaded drops what the answer does not list: reset elsewhere, or a server the user left', () => {
        const state = run(START, loaded(server(), channel()), START, loaded(channel()));

        expect(state.byScope[scopeKey('server', 's1')]).toBeUndefined();
        expect(choiceOf(state, 'server', 's1')).toEqual({ level: null, muted: false });
    });

    it('loaded keeps what arrived while the request was on its way, if it is newer than the answer', () => {
        const state = run(
            START,
            updated(server({ muted: true, updatedAt: at(5) })),
            updated(channel({ scopeId: 'c9', updatedAt: at(5) })),
            loaded(server({ muted: false, updatedAt: at(4) })),
        );

        expect(choiceOf(state, 'server', 's1').muted).toBe(true);
        expect(choiceOf(state, 'channel', 'c9').level).toBe('none');
    });

    it('loaded takes the answer over what arrived on the way when the answer is newer', () => {
        const state = run(START, updated(server({ muted: true, updatedAt: at(3) })), loaded(server({ updatedAt: at(4) })));

        expect(choiceOf(state, 'server', 's1').muted).toBe(false);
    });

    it('what arrived before the request went out is not kept over the answer', () => {
        // Saved before the load started, so the answer already knows whether it still holds.
        const state = run(START, loaded(), updated(server({ muted: true, updatedAt: at(5) })), START, loaded());

        expect(choiceOf(state, 'server', 's1').muted).toBe(false);
    });

    it('reset forgets everything', () => {
        expect(run(START, loaded(server()), { type: 'reset' })).toBe(initialNotificationSettingsState);
    });
});

describe('resetOf', () => {
    it('is the default, dated one millisecond after the setting it removed', () => {
        const removed = server({ level: 'none', muted: true, updatedAt: '2026-11-29T12:00:00Z' });

        expect(resetOf(removed)).toEqual({ ...removed, level: null, muted: false, updatedAt: '2026-11-29T12:00:00.001Z' });
        expect(isNewerSetting(resetOf(removed), removed)).toBe(true);
    });
});

describe('selectors', () => {
    it('a scope without a setting is the default', () => {
        expect(choiceOf(initialNotificationSettingsState, 'channel', 'c1')).toEqual({ level: null, muted: false });
    });

    it('a choice is custom with a level or with the silence', () => {
        expect(isCustomChoice({ level: null, muted: false })).toBe(false);
        expect(isCustomChoice({ level: 'mentions', muted: false })).toBe(true);
        expect(isCustomChoice({ level: null, muted: true })).toBe(true);
    });

    it('the level a channel inherits is the server one, or the default, and ignores the silence', () => {
        const state = run(START, loaded(server({ level: 'all', muted: true })));

        expect(serverLevelOf(state, 's1')).toBe('all');
        expect(serverLevelOf(state, 's2')).toBe('mentions');
        expect(serverLevelOf(run(START, loaded(server({ level: null }))), 's1')).toBe('mentions');
    });
});
