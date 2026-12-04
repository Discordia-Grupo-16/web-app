import { useLayoutEffect, useRef } from 'react';
import { ScrollText } from 'lucide-react';
import { AUDIT_LOG_TEXTS, auditLogFailureText, type AuditLog } from '@discordia/core';
import { AuditLogEntryRow } from './AuditLogEntryRow';

/**
 * The moderation audit log of a server, in place of the chat. The data is core's `useAuditLog`;
 * the route owns it, so a notice refreshes it.
 *
 * New entries come in on top. Whoever is reading further down must not have the list moved under
 * them, so when the content grows above them the scroll is moved by as much as it grew. Whoever is
 * at the top sees them appear.
 */
export const AuditLogPage = ({ log }: { log: AuditLog }) => {
    const { entries, loading, failure, hasMore, loadingMore, loadMoreFailure, loadMore, retry } = log;
    const scroller = useRef<HTMLDivElement>(null);
    const previous = useRef<{ firstId: string | undefined; height: number }>({ firstId: undefined, height: 0 });

    useLayoutEffect(() => {
        const el = scroller.current;
        if (!el) return;
        const firstId = entries[0]?.id;
        const { firstId: oldFirstId, height } = previous.current;
        if (oldFirstId !== undefined && firstId !== oldFirstId && el.scrollTop > 0) {
            el.scrollTop += el.scrollHeight - height;
        }
        previous.current = { firstId, height: el.scrollHeight };
    }, [entries]);

    const blocking = failure !== null && entries.length === 0;

    return (
        <div className="flex flex-col h-full w-full">
            <div className="flex items-center gap-2 px-6 py-3 shrink-0" style={{ borderBottom: '1px solid #202225' }}>
                <ScrollText size={16} aria-hidden="true" style={{ color: '#8e9297' }} />
                <h1 className="font-bold text-sm text-white" style={{ fontFamily: 'Nunito, sans-serif' }}>
                    {AUDIT_LOG_TEXTS.title}
                </h1>
            </div>

            <div
                ref={scroller}
                data-testid="audit-log-scroller"
                className="flex-1 overflow-y-auto py-2"
                onScroll={e => {
                    const el = e.currentTarget;
                    if (hasMore && !loadingMore && !loadMoreFailure && el.scrollHeight - el.scrollTop - el.clientHeight < 80) {
                        loadMore();
                    }
                }}
            >
                {failure && (
                    <div role="alert" className="flex items-center gap-3 px-6 py-2 text-sm" style={{ color: '#ed4245' }}>
                        <span>{auditLogFailureText(failure)}</span>
                        {(failure === 'network' || failure === 'service') && (
                            <button type="button" onClick={retry} className="font-semibold underline">
                                {AUDIT_LOG_TEXTS.retry}
                            </button>
                        )}
                    </div>
                )}

                {!failure && loading && entries.length === 0 && (
                    <p className="px-6 py-2 text-sm" style={{ color: '#99aab5' }}>
                        {AUDIT_LOG_TEXTS.loading}
                    </p>
                )}

                {!failure && !loading && entries.length === 0 && (
                    <p className="px-6 py-2 text-sm" style={{ color: '#99aab5' }}>
                        {AUDIT_LOG_TEXTS.empty}
                    </p>
                )}

                {!blocking && entries.length > 0 && (
                    <ul>
                        {entries.map(entry => (
                            <AuditLogEntryRow key={entry.id} entry={entry} />
                        ))}
                    </ul>
                )}

                {loadingMore && (
                    <p className="px-6 py-3 text-sm text-center" style={{ color: '#99aab5' }}>
                        {AUDIT_LOG_TEXTS.loadingMore}
                    </p>
                )}

                {loadMoreFailure && (
                    <div role="alert" className="flex items-center justify-center gap-3 px-6 py-3 text-sm" style={{ color: '#ed4245' }}>
                        <span>{auditLogFailureText(loadMoreFailure)}</span>
                        <button type="button" onClick={retry} className="font-semibold underline">
                            {AUDIT_LOG_TEXTS.retry}
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};
