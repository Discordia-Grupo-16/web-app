// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReportSource, ReportTarget } from './types';
import { useReportFlow } from './useReportFlow';

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });
const networkError = { isAxiosError: true, response: undefined };

const message: ReportTarget = {
    type: 'message',
    serverId: 'srv',
    channelId: 'c1',
    messageId: 'm1',
    authorId: 'author',
    content: 'Insulta a todos',
    createdAt: '2026-12-01T12:00:00Z',
    editedAt: null,
};
const user: ReportTarget = { type: 'user', serverId: 'srv', userId: 'u1' };

const fakeSource = (overrides: Partial<ReportSource> = {}): ReportSource => ({
    hasPendingReport: vi.fn(async () => false),
    createReport: vi.fn(async () => undefined),
    listReportGroups: vi.fn(),
    getPendingGroupCount: vi.fn(),
    reviewReportGroup: vi.fn(),
    getReportSnapshots: vi.fn(),
    ...overrides,
});

const render = (source: ReportSource, target: ReportTarget | null = message) => {
    let next = 0;
    const newClientReportId = vi.fn(() => `client-${++next}`);
    const onAccessLost = vi.fn();
    const hook = renderHook(
        (props: { target: ReportTarget | null }) =>
            useReportFlow({ source, target: props.target, newClientReportId, onAccessLost }),
        { initialProps: { target } },
    );
    return { ...hook, newClientReportId, onAccessLost };
};

const typeAndSend = async (result: { current: ReturnType<typeof useReportFlow> }, reason = 'Insulta a todos') => {
    await waitFor(() => expect(result.current.state.step).toBe('form'));
    act(() => result.current.setReason(reason));
    await act(async () => result.current.submit());
};

describe('useReportFlow', () => {
    it('pending report goes to already-reported', async () => {
        const source = fakeSource({ hasPendingReport: vi.fn(async () => true) });

        const { result } = render(source);

        await waitFor(() => expect(result.current.state.step).toBe('already-reported'));
        expect(source.hasPendingReport).toHaveBeenCalledWith('srv', 'message', 'm1');
    });

    it('sends and ends in sent', async () => {
        const source = fakeSource();
        const { result } = render(source);

        await typeAndSend(result, '  Insulta a todos  ');

        expect(result.current.state.step).toBe('sent');
        expect(source.createReport).toHaveBeenCalledWith('srv', {
            targetType: 'message',
            targetId: 'm1',
            channelId: 'c1',
            reason: 'Insulta a todos',
            clientReportId: 'client-1',
        });
    });

    it('sends a user report without a channel', async () => {
        const source = fakeSource();
        const { result } = render(source, user);

        await typeAndSend(result);

        expect(result.current.state.step).toBe('sent');
        expect(source.createReport).toHaveBeenCalledWith('srv', {
            targetType: 'user',
            targetId: 'u1',
            reason: 'Insulta a todos',
            clientReportId: 'client-1',
        });
    });

    it('retry reuses the clientReportId', async () => {
        const createReport = vi.fn().mockRejectedValueOnce(networkError).mockResolvedValueOnce(undefined);
        const { result } = render(fakeSource({ createReport }));

        await typeAndSend(result);
        expect(result.current.state).toEqual({ step: 'form', failure: 'network' });
        await act(async () => result.current.retry());

        expect(result.current.state.step).toBe('sent');
        expect(createReport.mock.calls.map(call => call[1].clientReportId)).toEqual(['client-1', 'client-1']);
    });

    it('failure keeps the reason', async () => {
        const { result } = render(fakeSource({ createReport: vi.fn(async () => Promise.reject(httpError(503))) }));

        await typeAndSend(result, 'Spam');

        expect(result.current.state).toEqual({ step: 'form', failure: 'service' });
        expect(result.current.reason).toBe('Spam');
    });

    it('409 on send goes to already-reported', async () => {
        const { result } = render(fakeSource({ createReport: vi.fn(async () => Promise.reject(httpError(409))) }));

        await typeAndSend(result);

        expect(result.current.state.step).toBe('already-reported');
    });

    it('403 calls onAccessLost', async () => {
        const { result, onAccessLost } = render(fakeSource({ createReport: vi.fn(async () => Promise.reject(httpError(403))) }));

        await typeAndSend(result);

        expect(result.current.state).toEqual({ step: 'form', failure: 'no-access' });
        expect(onAccessLost).toHaveBeenCalledTimes(1);
    });

    it('check failure still opens the form', async () => {
        const { result } = render(fakeSource({ hasPendingReport: vi.fn(async () => Promise.reject(networkError)) }));

        await waitFor(() => expect(result.current.state).toEqual({ step: 'form', failure: null }));
    });

    it('counts the reason like community and blocks an empty or too long one', async () => {
        const { result } = render(fakeSource());
        await waitFor(() => expect(result.current.state.step).toBe('form'));

        act(() => result.current.setReason('   '));
        expect(result.current.canSubmit).toBe(false);
        act(() => result.current.setReason(` ${'😀'.repeat(500)} `));
        expect(result.current.reasonLength).toBe(500);
        expect(result.current.canSubmit).toBe(true);
        act(() => result.current.setReason('😀'.repeat(501)));
        expect(result.current.canSubmit).toBe(false);
    });

    it('a new target starts a new form with a new clientReportId', async () => {
        const source = fakeSource();
        const { result, rerender } = render(source);
        await typeAndSend(result);

        rerender({ target: user });
        await waitFor(() => expect(result.current.state).toEqual({ step: 'form', failure: null }));
        expect(result.current.reason).toBe('');
        act(() => result.current.setReason('Otro'));
        await act(async () => result.current.submit());

        expect(vi.mocked(source.createReport).mock.calls.map(call => call[1].clientReportId)).toEqual(['client-1', 'client-2']);
    });

    it('asks for nothing without a target', () => {
        const source = fakeSource();

        render(source, null);

        expect(source.hasPendingReport).not.toHaveBeenCalled();
    });
});
