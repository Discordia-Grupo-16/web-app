import { useMemo } from 'react';
import type { Role } from '@discordia/api';
import {
    REPORT_TEXTS,
    authorView,
    reportListFailureText,
    useAuth,
    useMentionNames,
    usePublicProfiles,
    type ReportGroups,
} from '@discordia/core';
import { ReportGroupCard, type ReportPerson } from './ReportGroupCard';

interface ReportsPageProps {
    reports: ReportGroups;
    /** The server's channels, to name the channel of each message. */
    channelNames: ReadonlyMap<string, string>;
    /** The server's roles, to name the role mentions in the reported messages. */
    roles?: readonly Pick<Role, 'id' | 'name'>[];
}

/**
 * The moderators' view of pending reports (Reportar mensaje o usuario). The data is core's
 * `useReportGroups`; the route owns it, so a notice reloads it.
 */
export const ReportsPage = ({ reports, channelNames, roles }: ReportsPageProps) => {
    const { user } = useAuth();
    const { groups, loading, failure, hasMore, loadingMore, loadMore, reload, review, reviewing, reviewFailure } = reports;

    const userIds = useMemo(
        () => [
            ...new Set(
                groups.flatMap(group =>
                    group.type === 'user'
                        ? [group.userId, ...group.reports.map(r => r.reporterId)]
                        : [
                              ...(group.authorId ? [group.authorId] : []),
                              ...group.versions.flatMap(v => v.reports.map(r => r.reporterId)),
                              ...group.notFound.map(r => r.reporterId),
                              ...group.uncaptured.map(r => r.reporterId),
                          ],
                ),
            ),
        ],
        [groups],
    );
    const profiles = usePublicProfiles(userIds);
    const contents = useMemo(
        () => groups.flatMap(group => (group.type === 'message' ? group.versions.map(version => version.content) : [])),
        [groups],
    );
    const mentionNames = useMentionNames(contents, roles, user);
    const personOf = (userId: string): ReportPerson => authorView(userId, user, profiles.get(userId));

    return (
        <div className="flex flex-col h-full w-full">
            <div className="flex items-center gap-2 px-6 py-3 shrink-0" style={{ borderBottom: '1px solid #202225' }}>
                <h1 className="font-bold text-sm text-white" style={{ fontFamily: 'Nunito, sans-serif' }}>
                    {REPORT_TEXTS.pageTitle}
                </h1>
                {!failure && <span className="text-xs" style={{ color: '#8e9297' }}>· {groups.length}</span>}
            </div>

            <div
                className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-4"
                onScroll={e => {
                    const el = e.currentTarget;
                    if (hasMore && !loadingMore && el.scrollHeight - el.scrollTop - el.clientHeight < 80) loadMore();
                }}
            >
                {failure === 'forbidden' && (
                    <p className="text-sm" style={{ color: '#99aab5' }}>
                        {REPORT_TEXTS.forbidden}
                    </p>
                )}

                {failure && failure !== 'forbidden' && (
                    <div role="alert" className="flex items-center gap-3 text-sm" style={{ color: '#ed4245' }}>
                        <span>{reportListFailureText(failure)}</span>
                        <button type="button" onClick={reload} className="font-semibold underline">
                            {REPORT_TEXTS.retry}
                        </button>
                    </div>
                )}

                {!failure && loading && groups.length === 0 && (
                    <p className="text-sm" style={{ color: '#99aab5' }}>
                        {REPORT_TEXTS.loading}
                    </p>
                )}

                {!failure && !loading && groups.length === 0 && (
                    <p className="text-sm" style={{ color: '#99aab5' }}>
                        {REPORT_TEXTS.empty}
                    </p>
                )}

                {failure !== 'forbidden' &&
                    groups.map(group => (
                        <ReportGroupCard
                            key={group.key}
                            group={group}
                            personOf={personOf}
                            mentionNames={mentionNames}
                            channelName={group.type === 'message' ? (channelNames.get(group.channelId) ?? null) : null}
                            reviewing={reviewing.has(group.key)}
                            reviewError={
                                reviewFailure?.key !== group.key
                                    ? null
                                    : reviewFailure.failure === 'service'
                                      ? REPORT_TEXTS.reviewService
                                      : reportListFailureText(reviewFailure.failure)
                            }
                            onReview={() => void review(group)}
                        />
                    ))}

                {hasMore && (
                    <button
                        type="button"
                        onClick={loadMore}
                        disabled={loadingMore}
                        className="self-center text-sm font-semibold underline"
                        style={{ color: '#b9bbbe' }}
                    >
                        {loadingMore ? REPORT_TEXTS.loading : REPORT_TEXTS.loadMore}
                    </button>
                )}
            </div>
        </div>
    );
};
