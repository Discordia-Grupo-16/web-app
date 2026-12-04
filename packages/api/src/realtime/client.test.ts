import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLOSE_ACCOUNT_SUSPENDED, createRealtimeClient, isTerminalCloseCode } from './client';
import type { WebSocketLike } from './client';

// Fake WebSocket implementing exactly WebSocketLike, with test-only helpers
// (open/message/remoteClose) to drive the client's handlers directly. Running
// under `environment: 'node'` (vitest.config.ts) with this fake instead of a
// real browser WebSocket is what proves the module stays DOM-free.
class FakeWebSocket implements WebSocketLike {
    static instances: FakeWebSocket[] = [];

    readyState = 0;
    sent: string[] = [];
    onopen: ((event: unknown) => void) | null = null;
    onmessage: ((event: { data: unknown }) => void) | null = null;
    onclose: ((event: { code: number; reason: string }) => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;

    constructor(public url: string) {
        FakeWebSocket.instances.push(this);
    }

    send(data: string): void {
        this.sent.push(data);
    }

    close(code = 1000, reason = ''): void {
        this.readyState = 3;
        this.onclose?.({ code, reason });
    }

    open(): void {
        this.readyState = 1;
        this.onopen?.({});
    }

    message(data: unknown): void {
        this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
    }

    remoteClose(code: number, reason = ''): void {
        this.readyState = 3;
        this.onclose?.({ code, reason });
    }
}

function latestSocket(): FakeWebSocket {
    const socket = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
    if (!socket) throw new Error('no FakeWebSocket instance was created');
    return socket;
}

// Timers are faked, but getTicket() resolves through the real microtask queue.
// advanceTimersByTimeAsync interleaves both, which is what lets a scheduled
// reconnect's getTicket().then(...) actually run within the same await.
async function flush(): Promise<void> {
    await vi.advanceTimersByTimeAsync(0);
}

function baseConfig(overrides: Record<string, unknown> = {}) {
    return {
        url: 'ws://localhost:8080/api/v1/ws',
        getTicket: vi.fn(async () => 'ticket-123'),
        webSocketImpl: FakeWebSocket,
        minBackoffMs: 100,
        maxBackoffMs: 800,
        ...overrides,
    };
}

const NO_MENTIONS = { userIds: [], roleIds: [], everyone: false };

const ACK_FRAME = {
    type: 'message.ack',
    clientMessageId: 'cm-1',
    messageId: 'm-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    mentions: NO_MENTIONS,
};

beforeEach(() => {
    vi.useFakeTimers();
    FakeWebSocket.instances = [];
});

afterEach(() => {
    vi.useRealTimers();
});

describe('connection and authentication', () => {
    it('connect() calls getTicket() and opens the socket at url?ticket=<token>, url-encoded', async () => {
        const getTicket = vi.fn(async () => 'a+b/c=');
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect();
        await flush();

        expect(getTicket).toHaveBeenCalledTimes(1);
        expect(latestSocket().url).toBe(
            'ws://localhost:8080/api/v1/ws?ticket=' + encodeURIComponent('a+b/c='),
        );
    });

    it('appends the token with & when the url already has a query', async () => {
        const client = createRealtimeClient(baseConfig({ url: 'ws://localhost:8080/api/v1/ws?foo=1' }));

        client.connect();
        await flush();

        expect(latestSocket().url).toBe('ws://localhost:8080/api/v1/ws?foo=1&ticket=ticket-123');
    });

    it('goes idle -> connecting -> open on onopen, emitting stateChange once per transition', async () => {
        const client = createRealtimeClient(baseConfig());
        const states: string[] = [];
        client.on('stateChange', (s) => states.push(s));

        expect(client.getState()).toBe('idle');
        client.connect();
        expect(client.getState()).toBe('connecting');
        await flush();
        latestSocket().open();

        expect(client.getState()).toBe('open');
        expect(states).toEqual(['connecting', 'open']);
    });

    it('connect() while connecting or open does not open a second socket', async () => {
        const client = createRealtimeClient(baseConfig());

        client.connect();
        client.connect();
        await flush();
        expect(FakeWebSocket.instances).toHaveLength(1);

        latestSocket().open();
        client.connect();
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('if getTicket() resolves null, does not open a socket, goes closed, and never reconnects on its own', async () => {
        const client = createRealtimeClient(baseConfig({ getTicket: vi.fn(async () => null) }));

        client.connect();
        await flush();

        expect(FakeWebSocket.instances).toHaveLength(0);
        expect(client.getState()).toBe('closed');

        await vi.advanceTimersByTimeAsync(10_000);
        expect(FakeWebSocket.instances).toHaveLength(0);
    });

    it('if getTicket() rejects, goes reconnecting and retries after the backoff', async () => {
        const getTicket = vi
            .fn()
            .mockRejectedValueOnce(new Error('network error'))
            .mockResolvedValueOnce('ticket-123');
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect();
        await flush();
        expect(client.getState()).toBe('reconnecting');
        expect(FakeWebSocket.instances).toHaveLength(0);

        await vi.advanceTimersByTimeAsync(100);
        expect(getTicket).toHaveBeenCalledTimes(2);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('throws a descriptive error when there is no WebSocket implementation available', () => {
        const original = (globalThis as { WebSocket?: unknown }).WebSocket;
        delete (globalThis as { WebSocket?: unknown }).WebSocket;

        try {
            expect(() => createRealtimeClient({ url: 'ws://x', getTicket: vi.fn() })).toThrow(
                /no WebSocket implementation available/,
            );
        } finally {
            (globalThis as { WebSocket?: unknown }).WebSocket = original;
        }
    });
});

describe('sending', () => {
    it('sendMessage() while open sends a single MessageSendFrame with the four fields', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();

        client.sendMessage({ channelId: 'c1', content: 'hola', clientMessageId: 'cm-1' });

        expect(latestSocket().sent).toEqual([
            JSON.stringify({
                type: 'message.send',
                channelId: 'c1',
                content: 'hola',
                clientMessageId: 'cm-1',
            }),
        ]);
    });

    it('sendMessage() throws and never calls send() unless the connection is open', async () => {
        const client = createRealtimeClient(baseConfig());
        const attempt = () =>
            client.sendMessage({ channelId: 'c', content: 'x', clientMessageId: '1' });

        expect(attempt).toThrow(); // idle
        client.connect();
        expect(attempt).toThrow(); // connecting
        await flush();

        latestSocket().remoteClose(1006);
        expect(client.getState()).toBe('reconnecting');
        expect(attempt).toThrow(); // reconnecting

        client.disconnect();
        expect(client.getState()).toBe('closed');
        expect(attempt).toThrow(); // closed

        expect(FakeWebSocket.instances.every((s) => s.sent.length === 0)).toBe(true);
    });

    it('sendMessage() does not validate content: empty or over 2000 chars is sent as-is', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();
        const longContent = 'a'.repeat(5000);

        client.sendMessage({ channelId: 'c1', content: '', clientMessageId: 'cm-1' });
        client.sendMessage({ channelId: 'c1', content: longContent, clientMessageId: 'cm-2' });

        expect(latestSocket().sent).toHaveLength(2);
        expect(JSON.parse(latestSocket().sent[0]).content).toBe('');
        expect(JSON.parse(latestSocket().sent[1]).content).toBe(longContent);
    });
});

describe('receiving', () => {
    async function openClient() {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        const socket = latestSocket();
        socket.open();
        return { client, socket };
    }

    it('emits ack with the parsed frame on message.ack', async () => {
        const { client, socket } = await openClient();
        const onAck = vi.fn();
        client.on('ack', onAck);

        socket.message(ACK_FRAME);

        expect(onAck).toHaveBeenCalledWith(ACK_FRAME);
    });

    it('emits messageCreated with the parsed frame on message.created', async () => {
        const { client, socket } = await openClient();
        const onCreated = vi.fn();
        client.on('messageCreated', onCreated);

        const frame = {
            type: 'message.created',
            messageId: 'm-1',
            channelId: 'c1',
            serverId: 's1',
            authorId: 'u1',
            content: 'hi <@b>',
            createdAt: '2026-01-01T00:00:00.000Z',
            clientMessageId: 'cm-1',
            mentions: { userIds: ['b'], roleIds: [], everyone: false },
        };
        socket.message(frame);

        expect(onCreated).toHaveBeenCalledWith(frame);
    });

    it.each([
        ['message.created', 'messageCreated', { channelId: 'c1', serverId: 's1', authorId: 'u1', content: 'hi', createdAt: '2026-01-01T00:00:00Z', clientMessageId: 'cm-1' }],
        ['message.updated', 'messageUpdated', { channelId: 'c1', serverId: 's1', authorId: 'u1', content: 'hi', editedAt: '2026-01-01T00:00:00Z' }],
        ['message.ack', 'ack', { clientMessageId: 'cm-1', createdAt: '2026-01-01T00:00:00Z' }],
    ] as const)('completes a %s without mentions with the empty value instead of dropping it: an older chat sends none', async (type, event, rest) => {
        const { client, socket } = await openClient();
        const handler = vi.fn();
        client.on(event, handler);

        socket.message({ type, messageId: 'm-1', ...rest });
        socket.message({ type, messageId: 'm-2', ...rest, mentions: { userIds: 'b' } });

        expect(handler).toHaveBeenCalledTimes(2);
        expect(handler).toHaveBeenNthCalledWith(1, { type, messageId: 'm-1', ...rest, mentions: NO_MENTIONS });
        // A malformed value is no better than a missing one: the UI would break on it.
        expect(handler).toHaveBeenNthCalledWith(2, { type, messageId: 'm-2', ...rest, mentions: NO_MENTIONS });
    });

    it('emits mention with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onMention = vi.fn();
        client.on('mention', onMention);

        const frame = {
            type: 'mention',
            messageId: 'm1',
            channelId: 'c1',
            serverId: 's1',
            authorId: 'u1',
            createdAt: '2026-11-28T12:00:00.123Z',
        };
        socket.message(frame);

        expect(onMention).toHaveBeenCalledTimes(1);
        expect(onMention).toHaveBeenCalledWith(frame);
    });

    it.each(['messageId', 'channelId', 'serverId', 'authorId', 'createdAt'])(
        'drops a mention without %s: it cannot be placed, deduplicated, ordered or told apart from the own',
        async (field) => {
            const { client, socket } = await openClient();
            const onMention = vi.fn();
            client.on('mention', onMention);
            const frame: Record<string, unknown> = {
                type: 'mention',
                messageId: 'm1',
                channelId: 'c1',
                serverId: 's1',
                authorId: 'u1',
                createdAt: '2026-11-28T12:00:00Z',
            };
            delete frame[field];

            expect(() => socket.message(frame)).not.toThrow();

            expect(onMention).not.toHaveBeenCalled();
        },
    );

    it('emits errorFrame on error, with and without details.maxLength', async () => {
        const { client, socket } = await openClient();
        const onError = vi.fn();
        client.on('errorFrame', onError);

        const withoutDetails = {
            type: 'error',
            error: { code: 'EMPTY_MESSAGE', message: 'vacio', correlationId: 'corr-1' },
        };
        const withDetails = {
            type: 'error',
            error: {
                code: 'MESSAGE_TOO_LONG',
                message: 'largo',
                correlationId: 'corr-2',
                details: { maxLength: 2000 },
            },
        };

        socket.message(withoutDetails);
        socket.message(withDetails);

        expect(onError).toHaveBeenNthCalledWith(1, withoutDetails);
        expect(onError).toHaveBeenNthCalledWith(2, withDetails);
    });

    it('emits invalidate with the parsed frame, with and without serverId and userId', async () => {
        const { client, socket } = await openClient();
        const onInvalidate = vi.fn();
        client.on('invalidate', onInvalidate);

        const ofAServer = { type: 'invalidate', serverId: 's1', resources: ['members', 'bans'] };
        const ofTheUser = { type: 'invalidate', resources: ['servers'] };
        const ofAProfile = { type: 'invalidate', serverId: 's1', resources: ['members'], userId: 'u1' };
        socket.message(ofAServer);
        socket.message(ofTheUser);
        socket.message(ofAProfile);

        expect(onInvalidate).toHaveBeenNthCalledWith(1, ofAServer);
        expect(onInvalidate).toHaveBeenNthCalledWith(2, ofTheUser);
        expect(onInvalidate).toHaveBeenNthCalledWith(3, ofAProfile);
    });

    it('emits messageUpdated with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onUpdated = vi.fn();
        client.on('messageUpdated', onUpdated);

        const frame = {
            type: 'message.updated',
            messageId: 'm1',
            channelId: 'c1',
            serverId: 's1',
            authorId: 'u1',
            content: 'corregido',
            editedAt: '2026-11-09T15:30:00.123Z',
            mentions: { userIds: [], roleIds: ['r1'], everyone: true },
        };
        socket.message(frame);

        expect(onUpdated).toHaveBeenCalledTimes(1);
        expect(onUpdated).toHaveBeenCalledWith(frame);
    });

    it.each([
        ['messageId', { channelId: 'c1', content: 'x', editedAt: '2026-11-09T15:30:00Z' }],
        ['channelId', { messageId: 'm1', content: 'x', editedAt: '2026-11-09T15:30:00Z' }],
        ['content', { messageId: 'm1', channelId: 'c1', editedAt: '2026-11-09T15:30:00Z' }],
        ['editedAt', { messageId: 'm1', channelId: 'c1', content: 'x' }],
    ])('drops a message.updated without %s: there is nothing to apply it to or to order it by', async (_field, rest) => {
        const { client, socket } = await openClient();
        const onUpdated = vi.fn();
        client.on('messageUpdated', onUpdated);

        expect(() => socket.message({ type: 'message.updated', serverId: 's1', authorId: 'u1', ...rest })).not.toThrow();

        expect(onUpdated).not.toHaveBeenCalled();
    });

    it('emits messageDeleted with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onDeleted = vi.fn();
        client.on('messageDeleted', onDeleted);

        const frame = { type: 'message.deleted', messageId: 'm1', channelId: 'c1', serverId: 's1', deletedAt: '2026-11-10T15:30:00Z' };
        socket.message(frame);

        expect(onDeleted).toHaveBeenCalledWith(frame);
    });

    it.each([
        ['messageId', { channelId: 'c1' }],
        ['channelId', { messageId: 'm1' }],
    ])('drops a message.deleted without %s: there is nothing to remove', async (_field, rest) => {
        const { client, socket } = await openClient();
        const onDeleted = vi.fn();
        client.on('messageDeleted', onDeleted);

        expect(() => socket.message({ type: 'message.deleted', serverId: 's1', deletedAt: '2026-11-10T15:30:00Z', ...rest })).not.toThrow();

        expect(onDeleted).not.toHaveBeenCalled();
    });

    it('emits messageReactions with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onReactions = vi.fn();
        client.on('messageReactions', onReactions);

        const frame = {
            type: 'message.reactions',
            messageId: 'm1',
            channelId: 'c1',
            serverId: 's1',
            reactions: [{ emoji: '👍', userIds: ['u1', 'u2'] }],
            reactionsVersion: 3,
        };
        socket.message(frame);

        expect(onReactions).toHaveBeenCalledTimes(1);
        expect(onReactions).toHaveBeenCalledWith(frame);
    });

    it.each([
        ['messageId', { channelId: 'c1', reactions: [], reactionsVersion: 1 }],
        ['channelId', { messageId: 'm1', reactions: [], reactionsVersion: 1 }],
        ['reactions', { messageId: 'm1', channelId: 'c1', reactionsVersion: 1 }],
        ['reactionsVersion', { messageId: 'm1', channelId: 'c1', reactions: [] }],
    ])('drops a message.reactions without %s: there is nothing to apply it to or to order it by', async (_field, rest) => {
        const { client, socket } = await openClient();
        const onReactions = vi.fn();
        client.on('messageReactions', onReactions);

        expect(() => socket.message({ type: 'message.reactions', serverId: 's1', ...rest })).not.toThrow();

        expect(onReactions).not.toHaveBeenCalled();
    });

    it('emits readStateUpdated with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onReadState = vi.fn();
        client.on('readStateUpdated', onReadState);

        const frame = {
            type: 'read-state.updated',
            userId: 'u1',
            states: [{ channelId: 'c1', serverId: 's1', lastReadMessageId: 'm1', lastReadAt: '2026-11-02T12:00:00Z' }],
        };
        socket.message(frame);

        expect(onReadState).toHaveBeenCalledTimes(1);
        expect(onReadState).toHaveBeenCalledWith(frame);
    });

    it('ignores a read-state.updated without a list of states: there is nothing to apply', async () => {
        const { client, socket } = await openClient();
        const onReadState = vi.fn();
        client.on('readStateUpdated', onReadState);

        expect(() => socket.message({ type: 'read-state.updated', userId: 'u1' })).not.toThrow();
        expect(() => socket.message({ type: 'read-state.updated', userId: 'u1', states: 'c1' })).not.toThrow();

        expect(onReadState).not.toHaveBeenCalled();
    });

    const SETTING = {
        scopeType: 'channel',
        scopeId: 'c1',
        serverId: 's1',
        level: 'all',
        muted: false,
        updatedAt: '2026-11-29T12:00:00.000Z',
    };

    it('emits notificationSettingsUpdated with the parsed frame', async () => {
        const { client, socket } = await openClient();
        const onSettings = vi.fn();
        client.on('notificationSettingsUpdated', onSettings);

        const frame = { type: 'notification-settings.updated', setting: SETTING };
        socket.message(frame);

        expect(onSettings).toHaveBeenCalledTimes(1);
        expect(onSettings).toHaveBeenCalledWith(frame);
    });

    it('emits a reset (level null, muted false) and a server setting: a DELETE is a setting too', async () => {
        const { client, socket } = await openClient();
        const onSettings = vi.fn();
        client.on('notificationSettingsUpdated', onSettings);

        const reset = { type: 'notification-settings.updated', setting: { ...SETTING, level: null } };
        const server = {
            type: 'notification-settings.updated',
            setting: { ...SETTING, scopeType: 'server', scopeId: 's1', level: 'none', muted: true },
        };
        socket.message(reset);
        socket.message(server);

        expect(onSettings.mock.calls).toEqual([[reset], [server]]);
    });

    // Each case breaks one thing the client needs: the scope to key it by, the server to drop it with,
    // the time to order it by, or the two values the highlight rule reads.
    it.each([
        ['no setting', undefined],
        ['a setting that is not an object', 'c1'],
        ['an unknown scopeType', { ...SETTING, scopeType: 'role' }],
        ['no scopeId', { ...SETTING, scopeId: undefined }],
        ['no serverId', { ...SETTING, serverId: undefined }],
        ['no updatedAt', { ...SETTING, updatedAt: undefined }],
        ['a muted that is not a boolean', { ...SETTING, muted: 'yes' }],
        ['a level it does not know', { ...SETTING, level: 'loud' }],
        ['no level (null is the value that inherits, a missing one is not)', { ...SETTING, level: undefined }],
    ])('ignores a notification-settings.updated with %s', async (_case, setting) => {
        const { client, socket } = await openClient();
        const onSettings = vi.fn();
        client.on('notificationSettingsUpdated', onSettings);

        expect(() => socket.message({ type: 'notification-settings.updated', setting })).not.toThrow();

        expect(onSettings).not.toHaveBeenCalled();
    });

    it('delivers an invalidate with a resource it does not know: filtering is the subscriber\'s job', async () => {
        const { client, socket } = await openClient();
        const onInvalidate = vi.fn();
        client.on('invalidate', onInvalidate);

        const frame = { type: 'invalidate', serverId: 's1', resources: ['channels', 'a-future-resource'] };
        socket.message(frame);

        expect(onInvalidate).toHaveBeenCalledWith(frame);
    });

    it('ignores an invalidate without a resource list: there is nothing to refetch', async () => {
        const { client, socket } = await openClient();
        const onInvalidate = vi.fn();
        client.on('invalidate', onInvalidate);

        expect(() => socket.message({ type: 'invalidate', serverId: 's1' })).not.toThrow();
        expect(() => socket.message({ type: 'invalidate', resources: 'members' })).not.toThrow();

        expect(onInvalidate).not.toHaveBeenCalled();
    });

    it('emits voiceParticipants with the parsed frame, also when the channel is empty', async () => {
        const { client, socket } = await openClient();
        const onVoice = vi.fn();
        client.on('voiceParticipants', onVoice);

        const withPeople = {
            type: 'voice-participants.updated',
            serverId: 's1',
            channelId: 'c1',
            participants: [{ userId: 'u1', joinedAt: '2026-11-05T10:00:00Z' }],
            syncedAt: '2026-11-05T10:00:05.5Z',
        };
        const empty = { ...withPeople, participants: [] };
        socket.message(withPeople);
        socket.message(empty);

        expect(onVoice).toHaveBeenNthCalledWith(1, withPeople);
        expect(onVoice).toHaveBeenNthCalledWith(2, empty);
    });

    it('ignores a voice-participants.updated that cannot be placed or compared', async () => {
        const { client, socket } = await openClient();
        const onVoice = vi.fn();
        client.on('voiceParticipants', onVoice);
        const whole = { type: 'voice-participants.updated', serverId: 's1', channelId: 'c1', participants: [], syncedAt: 'x' };

        expect(() => socket.message({ ...whole, serverId: undefined })).not.toThrow();
        socket.message({ ...whole, channelId: undefined });
        socket.message({ ...whole, syncedAt: undefined });
        socket.message({ ...whole, participants: 'u1' });

        expect(onVoice).not.toHaveBeenCalled();
    });

    it('ignores a frame with an unknown type without throwing or emitting', async () => {
        const { client, socket } = await openClient();
        const onAck = vi.fn();
        const onCreated = vi.fn();
        const onError = vi.fn();
        client.on('ack', onAck);
        client.on('messageCreated', onCreated);
        const onInvalidate = vi.fn();
        client.on('errorFrame', onError);
        client.on('invalidate', onInvalidate);

        expect(() => socket.message({ type: 'future.frame' })).not.toThrow();

        expect(onInvalidate).not.toHaveBeenCalled();
        expect(onAck).not.toHaveBeenCalled();
        expect(onCreated).not.toHaveBeenCalled();
        expect(onError).not.toHaveBeenCalled();
    });

    it('ignores invalid JSON without throwing and keeps the connection open', async () => {
        const { client, socket } = await openClient();

        expect(() => socket.message('not json{')).not.toThrow();
        expect(client.getState()).toBe('open');
    });

    it('a handler that throws does not stop the other handlers for the same event', async () => {
        const { client, socket } = await openClient();
        const throwing = vi.fn(() => {
            throw new Error('boom');
        });
        const ok = vi.fn();
        client.on('ack', throwing);
        client.on('ack', ok);

        expect(() => socket.message(ACK_FRAME)).not.toThrow();
        expect(ok).toHaveBeenCalledWith(ACK_FRAME);
    });
});

describe('presence', () => {
    const PRESENCE = { type: 'presence', userId: 'u1', status: 'idle', updatedAt: '2026-11-23T12:00:00Z' };

    async function openClient() {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();
        return client;
    }

    const sentFrames = () => latestSocket().sent.map((s) => JSON.parse(s));

    it('emits presence with the parsed frame', async () => {
        const client = await openClient();
        const onPresence = vi.fn();
        client.on('presence', onPresence);

        latestSocket().message(PRESENCE);

        expect(onPresence).toHaveBeenCalledWith(PRESENCE);
    });

    it.each(['userId', 'status', 'updatedAt'])('ignores a presence frame without %s', async (field) => {
        const client = await openClient();
        const onPresence = vi.fn();
        client.on('presence', onPresence);

        latestSocket().message({ ...PRESENCE, [field]: undefined });

        expect(onPresence).not.toHaveBeenCalled();
    });

    it('sendActivity sends the frame only when the value changes', async () => {
        const client = await openClient();

        client.sendActivity(false);
        client.sendActivity(true);
        client.sendActivity(true);
        client.sendActivity(false);

        expect(sentFrames()).toEqual([
            { type: 'presence.activity', idle: true },
            { type: 'presence.activity', idle: false },
        ]);
    });

    it('tells a new connection that the user is still idle', async () => {
        const client = await openClient();
        client.sendActivity(true);

        latestSocket().remoteClose(1006);
        await vi.advanceTimersByTimeAsync(100);
        latestSocket().open();

        expect(sentFrames()).toEqual([{ type: 'presence.activity', idle: true }]);
    });

    it('keeps a change made while the socket is down and sends it on open', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();

        expect(() => client.sendActivity(true)).not.toThrow();
        await flush();
        latestSocket().open();

        expect(sentFrames()).toEqual([{ type: 'presence.activity', idle: true }]);
    });

    it('forgets the idle mark on disconnect', async () => {
        const client = await openClient();
        client.sendActivity(true);

        client.disconnect();
        client.connect();
        await flush();
        latestSocket().open();

        expect(sentFrames()).toEqual([]);
    });
});

describe('reconnection', () => {
    it('an unrequested close (1006) goes reconnecting and reconnects after minBackoffMs, calling getTicket() again', async () => {
        const getTicket = vi.fn(async () => 'ticket-123');
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect();
        await flush();
        latestSocket().open();

        latestSocket().remoteClose(1006);
        expect(client.getState()).toBe('reconnecting');
        expect(getTicket).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(100);
        expect(getTicket).toHaveBeenCalledTimes(2);
        expect(FakeWebSocket.instances).toHaveLength(2);
    });

    it('backoff grows exponentially on consecutive failures and caps at maxBackoffMs', async () => {
        const client = createRealtimeClient(baseConfig());

        client.connect();
        await flush(); // attempt #1
        latestSocket().remoteClose(1006); // failure -> wait 100ms, backoff becomes 200

        await vi.advanceTimersByTimeAsync(100);
        expect(FakeWebSocket.instances).toHaveLength(2); // attempt #2
        latestSocket().remoteClose(1006); // -> wait 200ms, backoff becomes 400

        await vi.advanceTimersByTimeAsync(199);
        expect(FakeWebSocket.instances).toHaveLength(2); // not yet
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(3); // attempt #3
        latestSocket().remoteClose(1006); // -> wait 400ms, backoff becomes 800

        await vi.advanceTimersByTimeAsync(400);
        expect(FakeWebSocket.instances).toHaveLength(4); // attempt #4
        latestSocket().remoteClose(1006); // -> wait 800ms (capped), stays 800

        await vi.advanceTimersByTimeAsync(800);
        expect(FakeWebSocket.instances).toHaveLength(5); // attempt #5: proves the cap held at 800, not 1600
    });

    it('resets the backoff to minBackoffMs after a successful open', async () => {
        const client = createRealtimeClient(baseConfig());

        client.connect();
        await flush();
        latestSocket().remoteClose(1006); // -> wait 100ms, backoff becomes 200

        await vi.advanceTimersByTimeAsync(100);
        latestSocket().open(); // success resets backoff to 100

        latestSocket().remoteClose(1006); // should wait 100ms again, not 200ms
        await vi.advanceTimersByTimeAsync(99);
        expect(FakeWebSocket.instances).toHaveLength(2); // not yet at 99ms
        await vi.advanceTimersByTimeAsync(1);
        expect(FakeWebSocket.instances).toHaveLength(3); // fired at 100ms
    });

    it('calls getTicket() again on every retry and connects with whatever it returns', async () => {
        const getTicket = vi
            .fn()
            .mockResolvedValueOnce('token-1')
            .mockResolvedValueOnce('token-2');
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect();
        await flush();
        expect(latestSocket().url).toContain('ticket=token-1');

        latestSocket().remoteClose(1006);
        await vi.advanceTimersByTimeAsync(100);

        expect(getTicket).toHaveBeenCalledTimes(2);
        expect(latestSocket().url).toContain('ticket=token-2');
    });

    it.each([1001, 1011])('a close with code %i also triggers a reconnect', async (code) => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();

        latestSocket().remoteClose(code);
        expect(client.getState()).toBe('reconnecting');

        await vi.advanceTimersByTimeAsync(100);
        expect(FakeWebSocket.instances).toHaveLength(2);
    });
});

describe('terminal close codes (4400-4499)', () => {
    async function openClient() {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();
        return client;
    }

    it('4403 goes closed, emits terminated with code and reason, and never opens another socket', async () => {
        const client = await openClient();
        const onTerminated = vi.fn();
        client.on('terminated', onTerminated);

        latestSocket().remoteClose(CLOSE_ACCOUNT_SUSPENDED, 'account_suspended');

        expect(client.getState()).toBe('closed');
        expect(onTerminated).toHaveBeenCalledTimes(1);
        expect(onTerminated).toHaveBeenCalledWith({ code: 4403, reason: 'account_suspended' });

        await vi.advanceTimersByTimeAsync(10_000);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it.each([1001, 1006])('a close with code %i is not terminal: it reconnects and does not emit terminated', async (code) => {
        const client = await openClient();
        const onTerminated = vi.fn();
        client.on('terminated', onTerminated);

        latestSocket().remoteClose(code);
        expect(client.getState()).toBe('reconnecting');

        await vi.advanceTimersByTimeAsync(100);
        expect(FakeWebSocket.instances).toHaveLength(2);
        expect(onTerminated).not.toHaveBeenCalled();
    });

    it.each([
        [4399, false],
        [4400, true],
        [4499, true],
        [4500, false],
    ])('code %i: terminal = %s', async (code, terminal) => {
        expect(isTerminalCloseCode(code)).toBe(terminal);

        const client = await openClient();
        const onTerminated = vi.fn();
        client.on('terminated', onTerminated);

        latestSocket().remoteClose(code);
        expect(client.getState()).toBe(terminal ? 'closed' : 'reconnecting');

        await vi.advanceTimersByTimeAsync(100);
        expect(onTerminated).toHaveBeenCalledTimes(terminal ? 1 : 0);
        expect(FakeWebSocket.instances).toHaveLength(terminal ? 1 : 2);
    });

    it('a terminal close from a superseded attempt is ignored: no terminated, current socket unaffected', async () => {
        const client = await openClient();
        const staleSocket = latestSocket();
        const onTerminated = vi.fn();
        client.on('terminated', onTerminated);

        client.disconnect();
        client.connect();
        await flush();
        latestSocket().open();

        staleSocket.remoteClose(CLOSE_ACCOUNT_SUSPENDED, 'account_suspended');

        expect(onTerminated).not.toHaveBeenCalled();
        expect(client.getState()).toBe('open');
    });

    it('connect() after terminated opens a new socket (e.g. another login)', async () => {
        const client = await openClient();
        latestSocket().remoteClose(CLOSE_ACCOUNT_SUSPENDED, 'account_suspended');
        expect(client.getState()).toBe('closed');

        client.connect();
        await flush();

        expect(FakeWebSocket.instances).toHaveLength(2);
        latestSocket().open();
        expect(client.getState()).toBe('open');
    });
});

describe('deliberate close', () => {
    it('disconnect() while open closes with code 1000, goes closed, and the resulting onclose does not reconnect', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        const socket = latestSocket();
        socket.open();

        client.disconnect();

        expect(socket.readyState).toBe(3);
        expect(socket.sent).toEqual([]);
        expect(client.getState()).toBe('closed');

        await vi.advanceTimersByTimeAsync(10_000);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('disconnect() while reconnecting cancels the pending timer: no socket is created afterwards', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().remoteClose(1006); // now reconnecting, a timer is pending

        client.disconnect();
        expect(client.getState()).toBe('closed');

        await vi.advanceTimersByTimeAsync(10_000);
        expect(FakeWebSocket.instances).toHaveLength(1);
    });

    it('disconnect() while getTicket() is pending prevents opening a socket once it resolves', async () => {
        let resolveToken!: (token: string | null) => void;
        const getTicket = vi.fn(() => new Promise<string | null>((resolve) => (resolveToken = resolve)));
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect();
        client.disconnect();
        expect(client.getState()).toBe('closed');

        resolveToken('ticket-123');
        await flush();

        expect(FakeWebSocket.instances).toHaveLength(0);
        expect(client.getState()).toBe('closed');
    });

    it('connect() after disconnect() reconnects normally', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        latestSocket().open();

        client.disconnect();
        expect(client.getState()).toBe('closed');

        client.connect();
        await flush();
        expect(FakeWebSocket.instances).toHaveLength(2);

        latestSocket().open();
        expect(client.getState()).toBe('open');
    });
});

describe('stale attempt guards (races between superseded and current connections)', () => {
    it('a stale onopen from a superseded attempt does not touch state or reset backoff', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        const staleSocket = latestSocket();

        client.disconnect();
        client.connect();
        await flush();
        const currentSocket = latestSocket();
        expect(currentSocket).not.toBe(staleSocket);

        staleSocket.open(); // late onopen from the superseded attempt
        expect(client.getState()).toBe('connecting'); // unaffected

        currentSocket.open();
        expect(client.getState()).toBe('open');
    });

    it('a message from a superseded attempt is ignored', async () => {
        const client = createRealtimeClient(baseConfig());
        const onAck = vi.fn();
        client.on('ack', onAck);

        client.connect();
        await flush();
        const staleSocket = latestSocket();
        staleSocket.open();

        client.disconnect();
        client.connect();
        await flush();
        latestSocket().open();

        staleSocket.message(ACK_FRAME); // arrives late, from the superseded socket
        expect(onAck).not.toHaveBeenCalled();
    });

    it('a close from a superseded attempt does not clear the current socket or schedule a reconnect', async () => {
        const client = createRealtimeClient(baseConfig());
        client.connect();
        await flush();
        const staleSocket = latestSocket();

        client.disconnect();
        client.connect();
        await flush();
        latestSocket().open();

        staleSocket.remoteClose(1006); // late close from the superseded socket
        expect(client.getState()).toBe('open');

        await vi.advanceTimersByTimeAsync(10_000);
        expect(FakeWebSocket.instances).toHaveLength(2); // no extra reconnect triggered
    });

    it('a rejected getTicket() from a superseded attempt does not schedule a reconnect', async () => {
        let rejectToken!: (err: Error) => void;
        const getTicket = vi
            .fn()
            .mockImplementationOnce(() => new Promise((_resolve, reject) => (rejectToken = reject)))
            .mockResolvedValueOnce('ticket-123');
        const client = createRealtimeClient(baseConfig({ getTicket }));

        client.connect(); // attempt #1, getTicket() left pending
        client.disconnect();
        client.connect(); // attempt #2
        await flush();
        latestSocket().open();

        rejectToken(new Error('late failure')); // attempt #1's getTicket() rejects after being superseded
        await flush();

        expect(client.getState()).toBe('open');
        expect(FakeWebSocket.instances).toHaveLength(1);
    });
});

describe('subscriptions', () => {
    it('the function returned by on() unsubscribes that handler only', async () => {
        const client = createRealtimeClient(baseConfig());
        const first = vi.fn();
        const second = vi.fn();
        const unsubscribeFirst = client.on('ack', first);
        client.on('ack', second);

        client.connect();
        await flush();
        latestSocket().open();

        unsubscribeFirst();
        latestSocket().message(ACK_FRAME);

        expect(first).not.toHaveBeenCalled();
        expect(second).toHaveBeenCalledWith(ACK_FRAME);
    });
});
