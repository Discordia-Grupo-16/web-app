// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReportSource } from './types';
import { useReportSummary } from './useReportSummary';

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });

const fakeSource = (overrides: Partial<ReportSource> = {}): ReportSource => ({
    hasPendingReport: vi.fn(),
    createReport: vi.fn(),
    listReportGroups: vi.fn(),
    getPendingGroupCount: vi.fn(async () => 2),
    reviewReportGroup: vi.fn(),
    getReportSnapshots: vi.fn(),
    ...overrides,
});

describe('useReportSummary', () => {
    it('summary exposes pendingGroups', async () => {
        const source = fakeSource();

        const { result } = renderHook(() => useReportSummary({ source, serverId: 'srv', enabled: true }));

        await waitFor(() => expect(result.current.pendingGroups).toBe(2));
        expect(source.getPendingGroupCount).toHaveBeenCalledWith('srv');
    });

    it('disabled asks for nothing', () => {
        const source = fakeSource();

        const { result } = renderHook(() => useReportSummary({ source, serverId: 'srv', enabled: false }));

        expect(result.current.pendingGroups).toBeNull();
        expect(source.getPendingGroupCount).not.toHaveBeenCalled();
    });

    it('reload asks again', async () => {
        const source = fakeSource({ getPendingGroupCount: vi.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(1) });
        const { result } = renderHook(() => useReportSummary({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.pendingGroups).toBe(2));

        act(() => result.current.reload());

        await waitFor(() => expect(result.current.pendingGroups).toBe(1));
    });

    it('a 403 hides the counter', async () => {
        const source = fakeSource({ getPendingGroupCount: vi.fn().mockResolvedValueOnce(2).mockRejectedValueOnce(httpError(403)) });
        const { result } = renderHook(() => useReportSummary({ source, serverId: 'srv', enabled: true }));
        await waitFor(() => expect(result.current.pendingGroups).toBe(2));

        act(() => result.current.reload());

        await waitFor(() => expect(result.current.pendingGroups).toBeNull());
    });

    it('losing the permission clears the counter', async () => {
        const source = fakeSource();
        const { result, rerender } = renderHook(
            (props: { enabled: boolean }) => useReportSummary({ source, serverId: 'srv', enabled: props.enabled }),
            { initialProps: { enabled: true } },
        );
        await waitFor(() => expect(result.current.pendingGroups).toBe(2));

        rerender({ enabled: false });

        expect(result.current.pendingGroups).toBeNull();
    });
});
