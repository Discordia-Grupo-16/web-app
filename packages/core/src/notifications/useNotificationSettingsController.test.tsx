// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InvalidateFrame, NotificationSetting, NotificationSettingsUpdatedFrame } from '@discordia/api';
import { RealtimeContext, type RealtimeContextValue } from '../chat/realtimeContext';
import { UnreadContext } from '../unread/unreadContext';
import { ACCESS_RELOAD_GROUP_MS } from '../unread/useUnreadController';
import { NotificationSettingsContext, type NotificationSettingsContextValue } from './notificationSettingsContext';
import { choiceOf } from './settingsStore';
import {
    useNotificationSettingsController,
    type NotificationSettingsControllerOptions,
} from './useNotificationSettingsController';
import { useChannelNotificationSetting, useServerNotificationSetting } from './useNotificationSettings';

const ME = 'me';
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

const deferred = <T,>() => {
    let resolve!: (value: T) => void;
    let reject!: (err: unknown) => void;
    const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
    });
    return { promise, resolve, reject };
};

// The realtime context with only what the controller reads, and a way to fire each event.
const createFakeRealtime = () => {
    const settings = new Set<(frame: NotificationSettingsUpdatedFrame) => void>();
    const reconnects = new Set<() => void>();
    const invalidates = new Set<(frame: InvalidateFrame) => void>();
    const value = {
        onNotificationSettingsUpdated: (h: (frame: NotificationSettingsUpdatedFrame) => void) => {
            settings.add(h);
            return () => void settings.delete(h);
        },
        onReconnect: (h: () => void) => {
            reconnects.add(h);
            return () => void reconnects.delete(h);
        },
        onInvalidate: (h: (frame: InvalidateFrame) => void) => {
            invalidates.add(h);
            return () => void invalidates.delete(h);
        },
    } as unknown as RealtimeContextValue;
    return {
        value,
        frame: (setting: NotificationSetting) =>
            act(() => settings.forEach((h) => h({ type: 'notification-settings.updated', setting }))),
        reconnect: () => act(() => reconnects.forEach((h) => h())),
        notice: (frame: Omit<InvalidateFrame, 'type'>) =>
            act(() => invalidates.forEach((h) => h({ type: 'invalidate', ...frame }))),
        subscribers: () => settings.size + reconnects.size + invalidates.size,
    };
};

describe('useNotificationSettingsController', () => {
    let realtime: ReturnType<typeof createFakeRealtime>;
    let service: {
        listNotificationSettings: ReturnType<typeof vi.fn>;
        putServerNotificationSetting: ReturnType<typeof vi.fn>;
        deleteServerNotificationSetting: ReturnType<typeof vi.fn>;
        putChannelNotificationSetting: ReturnType<typeof vi.fn>;
        deleteChannelNotificationSetting: ReturnType<typeof vi.fn>;
    };
    const logger = { error: vi.fn() };
    const reloadUnread = vi.fn();

    beforeEach(() => {
        vi.useFakeTimers();
        realtime = createFakeRealtime();
        logger.error.mockClear();
        reloadUnread.mockClear();
        service = {
            listNotificationSettings: vi.fn(async () => [server()]),
            putServerNotificationSetting: vi.fn(async (serverId: string, req: { level: null; muted: boolean }) =>
                server({ scopeId: serverId, serverId, ...req, updatedAt: at(10) }),
            ),
            deleteServerNotificationSetting: vi.fn(async () => undefined),
            putChannelNotificationSetting: vi.fn(async (channelId: string, req: { level: null; muted: boolean }) =>
                channel({ scopeId: channelId, ...req, updatedAt: at(10) }),
            ),
            deleteChannelNotificationSetting: vi.fn(async () => undefined),
        };
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    const unread = { state: { byChannel: {} }, setActiveChannel: vi.fn(), markAllRead: vi.fn(), reload: reloadUnread };
    const wrapper = ({ children }: { children: ReactNode }) => (
        <RealtimeContext.Provider value={realtime.value}>
            <UnreadContext.Provider value={unread}>{children}</UnreadContext.Provider>
        </RealtimeContext.Provider>
    );

    const asService = () => service as unknown as NotificationSettingsControllerOptions['service'];
    const setup = async (userId: string | null = ME) => {
        const hook = renderHook(
            (props: { userId: string | null }) =>
                useNotificationSettingsController({ service: asService(), userId: props.userId, logger }),
            { wrapper, initialProps: { userId } },
        );
        await act(async () => {});
        return hook;
    };
    type Hook = Awaited<ReturnType<typeof setup>>;
    const serverOf = (hook: Hook, id = 's1') => choiceOf(hook.result.current.state, 'server', id);
    const channelOf = (hook: Hook, id = 'c1') => choiceOf(hook.result.current.state, 'channel', id);
    const waitForReload = () =>
        act(async () => {
            vi.advanceTimersByTime(ACCESS_RELOAD_GROUP_MS);
        });

    describe('loading', () => {
        it('loads the settings when there is a session', async () => {
            const hook = await setup();

            expect(service.listNotificationSettings).toHaveBeenCalledTimes(1);
            expect(serverOf(hook)).toEqual({ level: 'all', muted: false });
        });

        it('loads nothing without a session, and forgets what it had when the session ends', async () => {
            const hook = await setup(null);
            expect(service.listNotificationSettings).not.toHaveBeenCalled();

            hook.rerender({ userId: ME });
            await act(async () => {});
            expect(serverOf(hook).level).toBe('all');

            hook.rerender({ userId: null });
            expect(hook.result.current.state.byScope).toEqual({});
        });

        it('a failed load is logged and leaves the defaults', async () => {
            service.listNotificationSettings.mockRejectedValueOnce(new Error('down'));
            const hook = await setup();

            expect(logger.error).toHaveBeenCalledWith('load notification settings failed', expect.any(Error));
            expect(serverOf(hook)).toEqual({ level: null, muted: false });
        });

        it('only the latest answer counts', async () => {
            const first = deferred<NotificationSetting[]>();
            service.listNotificationSettings.mockReturnValueOnce(first.promise);
            const hook = await setup();
            service.listNotificationSettings.mockResolvedValueOnce([server({ level: 'none', updatedAt: at(2) })]);

            realtime.reconnect();
            await act(async () => {});
            await act(async () => first.resolve([server({ level: 'all', updatedAt: at(1) })]));

            expect(serverOf(hook).level).toBe('none');
        });

        it('loads again when the socket comes back, because the frames in between were lost', async () => {
            await setup();

            realtime.reconnect();
            await act(async () => {});

            expect(service.listNotificationSettings).toHaveBeenCalledTimes(2);
        });

        // chat deletes the settings on member.left without a frame: leaving and joining again each
        // send a `servers` notice, and coming back must start from the defaults.
        it('loads again, once, with the notices that change the servers of the user', async () => {
            const hook = await setup();
            service.listNotificationSettings.mockResolvedValueOnce([]);

            realtime.notice({ resources: ['servers'] });
            realtime.notice({ serverId: 's1', resources: ['permissions'] });
            await waitForReload();

            expect(service.listNotificationSettings).toHaveBeenCalledTimes(2);
            expect(serverOf(hook)).toEqual({ level: null, muted: false });
        });

        // Decision 7 end to end: muted in this session, then left. The silence came by frame, before
        // the reload, so the empty answer has to win over it.
        it('a server left after muting it comes back with the defaults', async () => {
            const hook = await setup();
            realtime.frame(server({ muted: true, updatedAt: at(5) }));
            expect(serverOf(hook).muted).toBe(true);
            service.listNotificationSettings.mockResolvedValueOnce([]);

            realtime.notice({ resources: ['servers'] });
            await waitForReload();

            expect(serverOf(hook)).toEqual({ level: null, muted: false });
        });

        it('does not load again for notices that do not change the servers', async () => {
            await setup();

            realtime.notice({ serverId: 's1', resources: ['members', 'channels'] });
            await waitForReload();

            expect(service.listNotificationSettings).toHaveBeenCalledTimes(1);
        });

        it('a pending reload is dropped on unmount, and so are the subscriptions', async () => {
            const hook = await setup();
            expect(realtime.subscribers()).toBe(3);

            realtime.notice({ resources: ['servers'] });
            hook.unmount();
            await waitForReload();

            expect(service.listNotificationSettings).toHaveBeenCalledTimes(1);
            expect(realtime.subscribers()).toBe(0);
        });
    });

    describe('frames', () => {
        it('applies a newer frame and ignores an older one', async () => {
            const hook = await setup();

            realtime.frame(server({ muted: true, updatedAt: at(5) }));
            realtime.frame(server({ muted: false, updatedAt: at(4) }));

            expect(serverOf(hook)).toEqual({ level: 'all', muted: true });
        });

        it('keeps a frame that arrived while the load was on its way', async () => {
            const answer = deferred<NotificationSetting[]>();
            service.listNotificationSettings.mockReturnValueOnce(answer.promise);
            const hook = await setup();

            realtime.frame(channel({ muted: true, updatedAt: at(5) }));
            await act(async () => answer.resolve([]));

            expect(channelOf(hook).muted).toBe(true);
        });

        it('listens to nothing without a session', async () => {
            await setup(null);

            expect(realtime.subscribers()).toBe(0);
        });
    });

    describe('saving', () => {
        it('setServer sends the PUT and applies the answer, without changing anything before it', async () => {
            const answer = deferred<NotificationSetting>();
            service.putServerNotificationSetting.mockReturnValueOnce(answer.promise);
            const hook = await setup();

            let request!: Promise<void>;
            act(() => {
                request = hook.result.current.setServer('s1', { level: 'all', muted: true });
            });
            expect(service.putServerNotificationSetting).toHaveBeenCalledWith('s1', { level: 'all', muted: true });
            expect(serverOf(hook).muted).toBe(false);
            expect(hook.result.current.pending).toEqual({ 'server:s1': true });

            await act(async () => {
                answer.resolve(server({ muted: true, updatedAt: at(10) }));
                await request;
            });

            expect(serverOf(hook).muted).toBe(true);
            expect(hook.result.current.pending).toEqual({});
        });

        // The frame would also ask for it, but it is lost if chat fails to publish it.
        it('a save or a reset that went through asks for the unread state again, and a failed one does not', async () => {
            const hook = await setup();

            await act(() => hook.result.current.setServer('s1', { level: 'none', muted: false }));
            expect(reloadUnread).toHaveBeenCalledTimes(1);
            await act(() => hook.result.current.resetChannel('c7'));
            expect(reloadUnread).toHaveBeenCalledTimes(2);

            service.putChannelNotificationSetting.mockRejectedValueOnce(new Error('down'));
            await expect(act(() => hook.result.current.setChannel('c1', { level: 'all', muted: false }))).rejects.toThrow();
            expect(reloadUnread).toHaveBeenCalledTimes(2);
        });

        it('setChannel sends the PUT of the channel, level null included, and applies the answer', async () => {
            const hook = await setup();

            await act(() => hook.result.current.setChannel('c1', { level: null, muted: true }));

            expect(service.putChannelNotificationSetting).toHaveBeenCalledWith('c1', { level: null, muted: true });
            expect(channelOf(hook)).toEqual({ level: null, muted: true });
        });

        it('a second call for the same scope while one is in flight gets the same promise and sends nothing', async () => {
            const answer = deferred<NotificationSetting>();
            service.putServerNotificationSetting.mockReturnValueOnce(answer.promise);
            const hook = await setup();

            let first!: Promise<void>;
            let second!: Promise<void>;
            let other!: Promise<void>;
            act(() => {
                first = hook.result.current.setServer('s1', { level: 'none', muted: false });
                second = hook.result.current.resetServer('s1');
                other = hook.result.current.setServer('s2', { level: 'none', muted: false });
            });

            expect(second).toBe(first);
            expect(other).not.toBe(first);
            expect(service.putServerNotificationSetting).toHaveBeenCalledTimes(2);
            expect(service.deleteServerNotificationSetting).not.toHaveBeenCalled();
            await act(async () => {
                answer.resolve(server({ level: 'none', updatedAt: at(10) }));
                await Promise.all([first, other]);
            });
        });

        it('a failed save rejects with the HTTP error, changes nothing, and lets the scope be tried again', async () => {
            const forbidden = Object.assign(new Error('Forbidden'), { response: { status: 403 } });
            service.putChannelNotificationSetting.mockRejectedValueOnce(forbidden);
            const hook = await setup();

            await expect(act(() => hook.result.current.setChannel('c1', { level: 'all', muted: false }))).rejects.toBe(
                forbidden,
            );
            expect(channelOf(hook)).toEqual({ level: null, muted: false });
            expect(hook.result.current.pending).toEqual({});

            await act(() => hook.result.current.setChannel('c1', { level: 'all', muted: false }));
            expect(service.putChannelNotificationSetting).toHaveBeenCalledTimes(2);
        });

        it('an answer that arrives after the session ended is dropped', async () => {
            const answer = deferred<NotificationSetting>();
            service.putServerNotificationSetting.mockReturnValueOnce(answer.promise);
            const hook = await setup();

            let request!: Promise<void>;
            act(() => {
                request = hook.result.current.setServer('s9', { level: 'none', muted: true });
            });
            hook.rerender({ userId: null });
            await act(async () => {
                answer.resolve(server({ scopeId: 's9', serverId: 's9', muted: true, updatedAt: at(10) }));
                await request;
            });

            expect(hook.result.current.state.byScope).toEqual({});
            expect(reloadUnread).not.toHaveBeenCalled();
        });
    });

    describe('resetting', () => {
        it('resetServer sends the DELETE and leaves the default, which a late frame of the old setting does not undo', async () => {
            service.listNotificationSettings.mockResolvedValueOnce([server({ muted: true, updatedAt: at(3) })]);
            const hook = await setup();

            await act(() => hook.result.current.resetServer('s1'));
            expect(service.deleteServerNotificationSetting).toHaveBeenCalledWith('s1');
            expect(serverOf(hook)).toEqual({ level: null, muted: false });

            realtime.frame(server({ muted: true, updatedAt: at(3) }));
            expect(serverOf(hook)).toEqual({ level: null, muted: false });
        });

        it('a save from another session that arrives during the DELETE is not undone by it', async () => {
            const answer = deferred<void>();
            service.deleteChannelNotificationSetting.mockReturnValueOnce(answer.promise);
            service.listNotificationSettings.mockResolvedValueOnce([channel({ muted: true, updatedAt: at(3) })]);
            const hook = await setup();

            let request!: Promise<void>;
            act(() => {
                request = hook.result.current.resetChannel('c1');
            });
            realtime.frame(channel({ level: 'all', updatedAt: at(4) }));
            await act(async () => {
                answer.resolve();
                await request;
            });

            expect(service.deleteChannelNotificationSetting).toHaveBeenCalledWith('c1');
            expect(channelOf(hook)).toEqual({ level: 'all', muted: false });
        });

        it('resetting a scope it holds nothing for sends the DELETE and changes nothing', async () => {
            const hook = await setup();
            const before = hook.result.current.state;

            await act(() => hook.result.current.resetChannel('c7'));

            expect(service.deleteChannelNotificationSetting).toHaveBeenCalledWith('c7');
            expect(hook.result.current.state).toBe(before);
        });
    });
});

describe('notification settings hooks', () => {
    const at2 = at(2);
    const value = (overrides: Partial<NotificationSettingsContextValue> = {}): NotificationSettingsContextValue => ({
        state: {
            byScope: {
                'server:s1': server({ level: 'all', muted: true, updatedAt: at2 }),
                'channel:c1': channel({ level: null, muted: false, updatedAt: at2 }),
                'channel:c2': channel({ scopeId: 'c2', serverId: 's2', level: 'none', muted: true, updatedAt: at2 }),
            },
            sinceLoad: {},
        },
        pending: { 'channel:c2': true, 'server:s2': true },
        setServer: vi.fn(async () => {}),
        setChannel: vi.fn(async () => {}),
        resetServer: vi.fn(async () => {}),
        resetChannel: vi.fn(async () => {}),
        ...overrides,
    });
    const providerOf = (v: NotificationSettingsContextValue) =>
        function Provider({ children }: { children: ReactNode }) {
            return <NotificationSettingsContext.Provider value={v}>{children}</NotificationSettingsContext.Provider>;
        };

    it('useServerNotificationSetting reads the choice and sends the actions with its server', async () => {
        const v = value();
        const { result } = renderHook(() => useServerNotificationSetting('s1'), { wrapper: providerOf(v) });

        expect(result.current).toMatchObject({ level: 'all', muted: true, custom: true, pending: false });
        expect(renderHook(() => useServerNotificationSetting('s2'), { wrapper: providerOf(v) }).result.current.pending).toBe(true);
        await result.current.set({ level: 'none', muted: true });
        await result.current.reset();
        expect(v.setServer).toHaveBeenCalledWith('s1', { level: 'none', muted: true });
        expect(v.resetServer).toHaveBeenCalledWith('s1');
    });

    it('useChannelNotificationSetting says what inheriting means and whether its server silences it', () => {
        const { result } = renderHook(() => useChannelNotificationSetting('c1', 's1'), { wrapper: providerOf(value()) });

        expect(result.current).toMatchObject({
            level: null,
            muted: false,
            custom: false,
            pending: false,
            serverLevel: 'all',
            serverMuted: true,
            silenced: true,
        });
    });

    it('useChannelNotificationSetting: a muted channel of a server that is not muted is silenced, and pending shows', async () => {
        const v = value();
        const { result } = renderHook(() => useChannelNotificationSetting('c2', 's2'), { wrapper: providerOf(v) });

        expect(result.current).toMatchObject({
            level: 'none',
            muted: true,
            custom: true,
            pending: true,
            serverLevel: 'mentions',
            serverMuted: false,
            silenced: true,
        });
        await result.current.set({ level: 'all', muted: false });
        await result.current.reset();
        expect(v.setChannel).toHaveBeenCalledWith('c2', { level: 'all', muted: false });
        expect(v.resetChannel).toHaveBeenCalledWith('c2');
    });

    it('a channel with nothing saved in a server with nothing saved is the default', () => {
        const { result } = renderHook(() => useChannelNotificationSetting('c9', 's9'), { wrapper: providerOf(value()) });

        expect(result.current).toMatchObject({
            level: null,
            muted: false,
            custom: false,
            serverLevel: 'mentions',
            serverMuted: false,
            silenced: false,
        });
    });

    it('without a provider everything is the default, and saving rejects instead of doing nothing', async () => {
        const serverHook = renderHook(() => useServerNotificationSetting('s1'));
        const channelHook = renderHook(() => useChannelNotificationSetting('c1', 's1'));

        expect(serverHook.result.current).toMatchObject({ level: null, muted: false, custom: false, pending: false });
        expect(channelHook.result.current).toMatchObject({ serverLevel: 'mentions', silenced: false });
        await expect(serverHook.result.current.set({ level: 'all', muted: false })).rejects.toThrow('not mounted');
        await expect(serverHook.result.current.reset()).rejects.toThrow('not mounted');
        await expect(channelHook.result.current.set({ level: 'all', muted: false })).rejects.toThrow('not mounted');
        await expect(channelHook.result.current.reset()).rejects.toThrow('not mounted');
    });
});
