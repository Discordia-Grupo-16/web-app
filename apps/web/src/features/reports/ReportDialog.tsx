import { useMemo } from 'react';
import { Check, Flag, Loader2, X } from 'lucide-react';
import type { Role } from '@discordia/api';
import {
    REPORT_REASON_MAX,
    REPORT_TEXTS,
    mentionsAsText,
    reportFailureText,
    useMentionNames,
    useReportFlow,
    type ReportSource,
    type ReportTarget,
} from '@discordia/core';
import { ReportAttachments } from './ReportAttachments';

interface ReportDialogProps {
    source: ReportSource;
    target: ReportTarget;
    /** The author of the message, or the reported member. */
    targetName: string;
    serverName: string;
    newClientReportId: () => string;
    onClose: () => void;
    /** A 403: the caller lost the server or the channel, the app reads the server again. */
    onAccessLost?: () => void;
    /** The server's roles, to name the role mentions of a reported message. */
    roles?: readonly Pick<Role, 'id' | 'name'>[];
}

const NO_CONTENTS: readonly string[] = [];

const formatTime = (date: string): string =>
    new Date(date).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });

/**
 * "Reportar" on a message or a member (Reportar mensaje o usuario). The steps, the texts and the
 * states are core's, the same as on mobile.
 */
export const ReportDialog = ({
    source,
    target,
    targetName,
    serverName,
    newClientReportId,
    onClose,
    onAccessLost,
    roles,
}: ReportDialogProps) => {
    const flow = useReportFlow({ source, target, newClientReportId, onAccessLost });
    const content = target.type === 'message' ? target.content : null;
    // The mentions as @Name, like in the chat, and never as the raw id.
    const contents = useMemo(() => (content === null ? NO_CONTENTS : [content]), [content]);
    const mentionNames = useMentionNames(contents, roles);
    const { state } = flow;
    const isMessage = target.type === 'message';
    const title = isMessage ? REPORT_TEXTS.titleMessage : REPORT_TEXTS.titleUser(targetName);
    const sending = state.step === 'sending';
    const failure = state.step === 'form' ? state.failure : null;
    const tooLong = flow.reasonLength > REPORT_REASON_MAX;

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.7)' }}
            onClick={sending ? undefined : onClose}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby="report-dialog-title"
                className="relative w-full max-w-md rounded-2xl p-8 shadow-2xl"
                style={{ background: '#36393f' }}
                onClick={e => e.stopPropagation()}
            >
                <button
                    onClick={onClose}
                    disabled={sending}
                    className="absolute top-4 right-4 transition-colors"
                    style={{ color: '#99aab5' }}
                    aria-label={REPORT_TEXTS.close}
                >
                    <X size={20} />
                </button>

                {state.step === 'checking' && (
                    <p className="text-sm" style={{ color: '#99aab5' }}>
                        {REPORT_TEXTS.checking}
                    </p>
                )}

                {state.step === 'already-reported' && (
                    <Outcome
                        icon={<Flag size={20} />}
                        color="#faa61a"
                        title={REPORT_TEXTS.alreadyTitle}
                        body={isMessage ? REPORT_TEXTS.alreadyMessage : REPORT_TEXTS.alreadyUser}
                        button={REPORT_TEXTS.understood}
                        onClose={onClose}
                    />
                )}

                {state.step === 'sent' && (
                    <Outcome
                        icon={<Check size={22} />}
                        color="#43b581"
                        title={REPORT_TEXTS.sentTitle}
                        body={REPORT_TEXTS.sentBody}
                        button={REPORT_TEXTS.done}
                        onClose={onClose}
                    />
                )}

                {(state.step === 'form' || state.step === 'sending') && (
                    <form
                        className="flex flex-col gap-4"
                        onSubmit={e => {
                            e.preventDefault();
                            void (failure ? flow.retry() : flow.submit());
                        }}
                    >
                        <div>
                            <h2
                                id="report-dialog-title"
                                className="text-xl font-black text-white mb-1"
                                style={{ fontFamily: 'Nunito, sans-serif' }}
                            >
                                {title}
                            </h2>
                            <p className="text-sm" style={{ color: '#99aab5' }}>
                                {isMessage
                                    ? REPORT_TEXTS.noticeMessage(serverName)
                                    : REPORT_TEXTS.noticeUser(serverName)}
                            </p>
                        </div>

                        <div className="rounded-lg p-3 text-sm" style={{ background: '#2f3136' }}>
                            <div>
                                <b className="text-white">{targetName}</b>
                                {target.type === 'message' && (
                                    <span style={{ color: '#8e9297' }}> · {formatTime(target.createdAt)}</span>
                                )}
                            </div>
                            {target.type === 'message' && target.content && (
                                /* Content comes from other users: always rendered as text, never as HTML. */
                                <p className="mt-1 whitespace-pre-wrap break-words" style={{ color: '#dcddde' }}>
                                    {mentionsAsText(target.content, mentionNames)}
                                </p>
                            )}
                            {target.type === 'message' && <ReportAttachments attachments={target.attachments} />}
                        </div>

                        <div className="flex flex-col gap-1">
                            <label
                                htmlFor="report-reason"
                                className="text-xs font-semibold uppercase tracking-wider"
                                style={{ color: '#b9bbbe' }}
                            >
                                {REPORT_TEXTS.reasonLabel}
                            </label>
                            <textarea
                                id="report-reason"
                                rows={4}
                                value={flow.reason}
                                disabled={sending}
                                placeholder={REPORT_TEXTS.reasonPlaceholder}
                                onChange={e => flow.setReason(e.target.value)}
                                className="w-full resize-none rounded-md p-2 text-sm outline-none"
                                style={{ background: '#202225', color: '#dcddde', border: '1px solid #202225' }}
                            />
                            <span
                                className="self-end text-xs"
                                style={{ color: tooLong ? '#ed4245' : '#8e9297' }}
                            >
                                {REPORT_TEXTS.reasonCounter(flow.reasonLength)}
                            </span>
                            {tooLong && (
                                <p className="text-xs" style={{ color: '#ed4245' }}>
                                    {REPORT_TEXTS.reasonTooLong}
                                </p>
                            )}
                        </div>

                        {failure && (
                            <p role="alert" className="text-sm" style={{ color: '#ed4245' }}>
                                {reportFailureText(failure, target.type)}
                            </p>
                        )}

                        <div className="flex justify-end gap-3">
                            <button
                                type="button"
                                onClick={onClose}
                                disabled={sending}
                                className="text-sm px-4 py-2 rounded"
                                style={{ color: '#b9bbbe' }}
                            >
                                {REPORT_TEXTS.cancel}
                            </button>
                            <button
                                type="submit"
                                disabled={sending || !flow.canSubmit}
                                className="flex items-center gap-2 text-sm font-semibold px-4 py-2 rounded text-white disabled:cursor-not-allowed"
                                style={{ background: '#7289da', opacity: sending || !flow.canSubmit ? 0.5 : 1 }}
                            >
                                {sending && <Loader2 size={14} className="animate-spin" />}
                                {sending ? REPORT_TEXTS.sending : failure ? REPORT_TEXTS.retry : REPORT_TEXTS.submit}
                            </button>
                        </div>
                    </form>
                )}
            </div>
        </div>
    );
};

interface OutcomeProps {
    icon: React.ReactNode;
    color: string;
    title: string;
    body: string;
    button: string;
    onClose: () => void;
}

const Outcome = ({ icon, color, title, body, button, onClose }: OutcomeProps) => (
    <div className="flex flex-col gap-3">
        <div
            className="w-11 h-11 rounded-full flex items-center justify-center"
            style={{ background: `${color}26`, color }}
        >
            {icon}
        </div>
        <h2 id="report-dialog-title" className="text-xl font-black text-white" style={{ fontFamily: 'Nunito, sans-serif' }}>
            {title}
        </h2>
        <p className="text-sm" style={{ color: '#b9bbbe' }}>
            {body}
        </p>
        <div className="flex justify-end">
            <button
                type="button"
                onClick={onClose}
                className="text-sm font-semibold px-4 py-2 rounded text-white"
                style={{ background: '#7289da' }}
            >
                {button}
            </button>
        </div>
    </div>
);
