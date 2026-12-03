import type { NotificationLevel, NotificationScope, NotificationSetting } from '@discordia/api';
import { DEFAULT_NOTIFICATION_LEVEL } from './highlight';

export interface NotificationSettingsState {
    /**
     * The settings the user saved, by `scopeKey`. A reset stays as an entry with `level: null` and
     * `muted: false`, which reads as the default: its `updatedAt` is what keeps an older frame from
     * bringing the setting back.
     */
    byScope: Record<string, NotificationSetting>;
    /**
     * What was applied since the last load started. The answer of that load can be older than any of
     * these, so they are applied again on top of it instead of being lost.
     */
    sinceLoad: Record<string, NotificationSetting>;
}

export type NotificationSettingsAction =
    | { type: 'loadStarted' }
    | { type: 'loaded'; items: NotificationSetting[] }
    /** A frame, or the answer of a `PUT`. Applied only if it is newer than what is held for its scope. */
    | { type: 'updated'; setting: NotificationSetting }
    | { type: 'reset' };

export const initialNotificationSettingsState: NotificationSettingsState = { byScope: {}, sinceLoad: {} };

export const scopeKey = (scopeType: NotificationScope, scopeId: string): string => `${scopeType}:${scopeId}`;

const keyOf = (s: NotificationSetting) => scopeKey(s.scopeType, s.scopeId);

/**
 * Whether `a` was saved after `b`. The dates are compared as instants and never as text: Go leaves
 * out the trailing zeros of the milliseconds, so `12:00:00Z` and `12:00:00.5Z` do not sort as strings.
 */
export const isNewerSetting = (a: NotificationSetting, b: NotificationSetting): boolean => {
    const diff = Date.parse(a.updatedAt) - Date.parse(b.updatedAt);
    return Number.isNaN(diff) ? a.updatedAt > b.updatedAt : diff > 0;
};

const apply = (byScope: Record<string, NotificationSetting>, setting: NotificationSetting) => {
    const current = byScope[keyOf(setting)];
    if (current && !isNewerSetting(setting, current)) return byScope;
    return { ...byScope, [keyOf(setting)]: setting };
};

export const notificationSettingsReducer = (
    state: NotificationSettingsState,
    action: NotificationSettingsAction,
): NotificationSettingsState => {
    switch (action.type) {
        case 'loadStarted':
            return { ...state, sinceLoad: {} };

        case 'loaded': {
            // The answer replaces what was held: a scope it does not list was reset, or belongs to a
            // server the user left (chat deletes those without a frame). Only what arrived after the
            // request went out can be newer than the answer.
            let byScope: Record<string, NotificationSetting> = {};
            for (const item of action.items) byScope = apply(byScope, item);
            for (const setting of Object.values(state.sinceLoad)) byScope = apply(byScope, setting);
            return { byScope, sinceLoad: {} };
        }

        case 'updated': {
            const byScope = apply(state.byScope, action.setting);
            if (byScope === state.byScope) return state;
            return { byScope, sinceLoad: { ...state.sinceLoad, [keyOf(action.setting)]: action.setting } };
        }

        case 'reset':
            return initialNotificationSettingsState;
    }
};

/**
 * What a `DELETE` leaves locally, since its `204` carries no `updatedAt`. Dated one millisecond after
 * the setting it removed (chat truncates to milliseconds, so the delete is at least that late): the
 * frames of that setting, or of older ones, arriving after the answer cannot bring it back, while
 * the delete's own frame, or a later save from another session, still applies.
 */
export const resetOf = (setting: NotificationSetting): NotificationSetting => ({
    ...setting,
    level: null,
    muted: false,
    // +1 and not +0: the store only applies a strictly newer setting, so a reset dated like the
    // setting it removes would be discarded and the old setting would stay.
    updatedAt: new Date(Date.parse(setting.updatedAt) + 1).toISOString(),
});

/** What the user chose for a scope: `level: null` inherits. Without a setting, the default. */
export interface ScopeChoice {
    level: NotificationLevel | null;
    muted: boolean;
}

const DEFAULT_CHOICE: ScopeChoice = { level: null, muted: false };

export const choiceOf = (
    state: NotificationSettingsState,
    scopeType: NotificationScope,
    scopeId: string,
): ScopeChoice => {
    const setting = state.byScope[scopeKey(scopeType, scopeId)];
    return setting ? { level: setting.level, muted: setting.muted } : DEFAULT_CHOICE;
};

/** Whether the scope differs from the default, which is when "Restablecer" has something to do. */
export const isCustomChoice = (choice: ScopeChoice): boolean => choice.level !== null || choice.muted;

/**
 * The level a channel inherits from its server when it chooses none, for the "Igual que el servidor"
 * label. It leaves the server's silence out on purpose: muting is shown apart, and unmuting returns
 * this same level (CA3 of SCRUM-77). What holds in the channel is `chat`'s, in `notificationLevel`.
 */
export const serverLevelOf = (state: NotificationSettingsState, serverId: string): NotificationLevel =>
    choiceOf(state, 'server', serverId).level ?? DEFAULT_NOTIFICATION_LEVEL;
