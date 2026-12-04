// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReportGroup, ReportGroupPage, ReportSnapshot } from '@discordia/api';
import type { ReportSource } from './types';
import { useReportGroups } from './useReportGroups';

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });

const messageGroup = (messageId: string, reportId: string, at: string): ReportGroup => ({
    targetType: 'message',
    targetId: messageId,
    channelId: 'c1',
    count: 1,
    lastReportedAt: at,
    reports: [{ id: reportId, reporterId: 'reporter', reason: 'Spam', createdAt: at }],
});

const userGroup = (userId: string, at: string): ReportGroup => ({
    targetType: 'user',
    targetId: userId,
    channelId: null,
    count: 1,
    lastReportedAt: at,
    reports: [{ id: `r-${userId}`, reporterId: 'reporter', reason: 'Spam', createdAt: at }],
});

const snapshot = (reportId: string, messageId: string): ReportSnapshot => ({
    reportId,
    messageId,
    channelId: 'c1',
    status: 'captured',
    authorId: 'author',
    content: 'Insulta a todos',
    attachments: [],
    createdAt: '2026-12-01T10:00:00Z',
    editedAt: null,
    deletedAt: null,
});

const pageOf = (data: ReportGroup[], nextCursor: string | null = null): ReportGroupPage => ({ data, meta: { nextCursor } });

const fakeSource = (overrides: Partial<ReportSource> = {}): ReportSource => ({
    hasPendingReport: vi.fn(),
    createReport: vi.fn(),
    listReportGroups: vi.fn(async () => pageOf([messageGroup('m1', 'r1', '2026-12-01T12:00:00.123456Z')])),
    getPendingGroupCount: vi.fn(),
    reviewReportGroup: vi.fn(async () => undefined),
    getReportSnapshots: vi.fn(async () => [snapshot('r1', 'm1')]),
    ...overrides,
});

afterEach(() => {
    vi.useRealTimers();
});

describe('useReportGroups', () => {
    it('lists the groups joined with their snapshots', async () => {
        const source = fakeSource();

        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));

        await waitFor(() => expect(result.current.groups).toHaveLength(1));
        const [group] = result.current.groups;
        if (group.type !== 'message') throw new Error('expected a message group');
        expect(group.versions[0].content).toBe('Insulta a todos');
        expect(source.getReportSnapshots).toHaveBeenCalledWith('srv', ['m1']);
        expect(result.current.loading).toBe(false);
        expect(result.current.failure).toBeNull();
    });

    it('disabled asks for nothing', () => {
        const source = fakeSource();

        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: false }));

        expect(result.current.groups).toEqual([]);
        expect(source.listReportGroups).not.toHaveBeenCalled();
        expect(source.getReportSnapshots).not.toHaveBeenCalled();
    });

    it('review sends upTo and removes the card', async () => {
        const source = fakeSource();
        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.groups).toHaveLength(1));

        await act(async () => result.current.review(result.current.groups[0]));

        expect(source.reviewReportGroup).toHaveBeenCalledWith('srv', 'message', 'm1', '2026-12-01T12:00:00.123456Z');
        expect(result.current.groups).toEqual([]);
        expect(result.current.reviewFailure).toBeNull();
    });

    it('a failed review keeps the card and says why', async () => {
        const source = fakeSource({ reviewReportGroup: vi.fn(async () => Promise.reject(httpError(503))) });
        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.groups).toHaveLength(1));

        await act(async () => result.current.review(result.current.groups[0]));

        expect(result.current.groups).toHaveLength(1);
        expect(result.current.reviewFailure).toEqual({ key: 'message:m1', failure: 'service' });
        expect(result.current.reviewing.size).toBe(0);
    });

    it('403 sets forbidden', async () => {
        const source = fakeSource({ listReportGroups: vi.fn(async () => Promise.reject(httpError(403))) });

        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));

        await waitFor(() => expect(result.current.failure).toBe('forbidden'));
        expect(result.current.groups).toEqual([]);
    });

    it('a 403 on review empties the list as forbidden', async () => {
        const source = fakeSource({ reviewReportGroup: vi.fn(async () => Promise.reject(httpError(403))) });
        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.groups).toHaveLength(1));

        await act(async () => result.current.review(result.current.groups[0]));

        expect(result.current.failure).toBe('forbidden');
        expect(result.current.groups).toEqual([]);
    });

    it('missing snapshots are asked again', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        const getReportSnapshots = vi
            .fn()
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([snapshot('r1', 'm1')]);
        const source = fakeSource({ getReportSnapshots });
        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.groups).toHaveLength(1));
        expect(getReportSnapshots).toHaveBeenCalledTimes(1);

        await act(async () => vi.advanceTimersByTimeAsync(2000));
        await act(async () => vi.advanceTimersByTimeAsync(3000));

        await waitFor(() => {
            const [group] = result.current.groups;
            if (group.type !== 'message') throw new Error('expected a message group');
            expect(group.versions).toHaveLength(1);
        });
        expect(getReportSnapshots).toHaveBeenCalledTimes(3);
    });

    it('a chat failure shows the content as not available', async () => {
        const source = fakeSource({ getReportSnapshots: vi.fn(async () => Promise.reject(httpError(503))) });

        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));

        await waitFor(() => expect(result.current.groups).toHaveLength(1));
        const [group] = result.current.groups;
        if (group.type !== 'message') throw new Error('expected a message group');
        expect(group.uncaptured).toHaveLength(1);
        expect(result.current.failure).toBeNull();
    });

    it('pages with the cursor and does not ask chat for user groups', async () => {
        const listReportGroups = vi
            .fn()
            .mockResolvedValueOnce(pageOf([userGroup('u1', '2026-12-01T12:00:00Z')], 'next'))
            .mockResolvedValueOnce(pageOf([userGroup('u2', '2026-12-01T11:00:00Z')]));
        const source = fakeSource({ listReportGroups });
        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.hasMore).toBe(true));

        act(() => result.current.loadMore());

        await waitFor(() => expect(result.current.groups.map(g => g.key)).toEqual(['user:u1', 'user:u2']));
        expect(listReportGroups).toHaveBeenLastCalledWith('srv', 'next');
        expect(result.current.hasMore).toBe(false);
        expect(source.getReportSnapshots).not.toHaveBeenCalled();
    });

    it('a network failure on the list says so', async () => {
        const source = fakeSource({ listReportGroups: vi.fn(async () => Promise.reject({ isAxiosError: true })) });

        const { result } = renderHook(() => useReportGroups({ source, serverId: 'srv', enabled: true }));

        await waitFor(() => expect(result.current.failure).toBe('network'));
    });
});
