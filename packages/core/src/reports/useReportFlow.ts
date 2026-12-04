import { useCallback, useEffect, useRef, useState } from 'react';
import type { CreateReportRequest } from '@discordia/api';
import { classifyReportError } from './errors';
import { REPORT_REASON_MAX, reportReasonLength } from './reason';
import type { ReportFlow, ReportFlowState, ReportTarget, UseReportFlowOptions } from './types';

const CHECKING: ReportFlowState = { step: 'checking' };

const targetKey = (target: ReportTarget | null): string | null =>
    target === null ? null : target.type === 'message' ? `message:${target.messageId}` : `user:${target.userId}`;

const toRequest = (target: ReportTarget, reason: string, clientReportId: string): CreateReportRequest =>
    target.type === 'message'
        ? { targetType: 'message', targetId: target.messageId, channelId: target.channelId, reason, clientReportId }
        : { targetType: 'user', targetId: target.userId, reason, clientReportId };

/**
 * The report dialog, from the first check to the confirmation (Reportar mensaje o usuario).
 *
 * Opening asks community whether the caller already has a pending report on it: if so, the form
 * never opens. If that question fails the form opens anyway, because sending checks again. The
 * `clientReportId` is generated once per target and reused on every retry, so a send that reached
 * community but whose answer was lost does not create a second report. The reason survives a
 * failure. A 403 means the caller lost the server or the channel: `onAccessLost` lets the app read
 * the server again, which runs the flows that already exist for that.
 */
export const useReportFlow = ({ source, target, newClientReportId, onAccessLost }: UseReportFlowOptions): ReportFlow => {
    const [state, setState] = useState<ReportFlowState>(CHECKING);
    const [reason, setReason] = useState('');
    const clientReportId = useRef<string | null>(null);
    const key = targetKey(target);
    const targetRef = useRef(target);
    targetRef.current = target;
    const onAccessLostRef = useRef(onAccessLost);
    onAccessLostRef.current = onAccessLost;

    useEffect(() => {
        setState(CHECKING);
        setReason('');
        clientReportId.current = null;
        const current = targetRef.current;
        if (current === null) return undefined;

        clientReportId.current = newClientReportId();
        let cancelled = false;
        const targetId = current.type === 'message' ? current.messageId : current.userId;
        source.hasPendingReport(current.serverId, current.type, targetId).then(
            pending => {
                if (!cancelled) setState(pending ? { step: 'already-reported' } : { step: 'form', failure: null });
            },
            () => {
                if (!cancelled) setState({ step: 'form', failure: null });
            },
        );
        return () => {
            cancelled = true;
        };
        // A new target is a new form; the source and the generator are stable per app.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);

    const reasonLength = reportReasonLength(reason);
    const canSubmit = state.step === 'form' && reasonLength > 0 && reasonLength <= REPORT_REASON_MAX;

    const send = useCallback(async () => {
        const current = targetRef.current;
        if (current === null || clientReportId.current === null) return;
        if (state.step !== 'form' || !canSubmit) return;

        setState({ step: 'sending' });
        try {
            await source.createReport(current.serverId, toRequest(current, reason.trim(), clientReportId.current));
            setState({ step: 'sent' });
        } catch (error) {
            const failure = classifyReportError(error, current.type);
            if (failure === 'already-reported') {
                setState({ step: 'already-reported' });
                return;
            }
            if (failure === 'no-access') onAccessLostRef.current?.();
            setState({ step: 'form', failure });
        }
    }, [source, state.step, canSubmit, reason]);

    return { state, reason, setReason, reasonLength, canSubmit, submit: send, retry: send };
};
