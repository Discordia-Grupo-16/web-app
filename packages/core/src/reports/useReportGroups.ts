import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReportGroup, ReportSnapshot } from '@discordia/api';
import { classifyReportListError } from './listErrors';
import type { ReportGroups, ReportGroupView, ReportListFailure, UseReportListOptions } from './types';
import { toReportGroupViews } from './views';

/** How long after a read the snapshots that did not arrive yet are asked again. */
export const SNAPSHOT_RETRY_DELAYS_MS = [2000, 5000];

const keyOf = (group: ReportGroup) => `${group.targetType}:${group.targetId}`;

/**
 * The moderators' list of pending groups (Reportar mensaje o usuario).
 *
 * The groups come from community and the content of the reported messages from chat, which may
 * not have saved a copy yet: those reports show the content as not available, and their copies
 * are asked again after 2 and 5 seconds, and then with the next notice or the backup refresh. A
 * chat failure is not a failure of the list.
 *
 * Reviewing sends the newest report the moderator had on the card, so a report that arrived later
 * stays pending and brings the group back. A 403 anywhere empties the list as forbidden.
 */
export const useReportGroups = ({ source, serverId, enabled }: UseReportListOptions): ReportGroups => {
    const [rawGroups, setRawGroups] = useState<ReportGroup[]>([]);
    const [snapshots, setSnapshots] = useState<ReadonlyMap<string, ReportSnapshot>>(new Map());
    const [nextCursor, setNextCursor] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [loadingMore, setLoadingMore] = useState(false);
    const [failure, setFailure] = useState<ReportListFailure | null>(null);
    const [reviewing, setReviewing] = useState<ReadonlySet<string>>(new Set());
    const [reviewFailure, setReviewFailure] = useState<ReportGroups['reviewFailure']>(null);

    const generation = useRef(0);
    const retries = useRef<ReturnType<typeof setTimeout>[]>([]);
    const groupsRef = useRef(rawGroups);
    groupsRef.current = rawGroups;
    const snapshotsRef = useRef(snapshots);
    snapshotsRef.current = snapshots;

    const clearRetries = () => {
        retries.current.forEach(clearTimeout);
        retries.current = [];
    };

    const forbid = useCallback(() => {
        clearRetries();
        setRawGroups([]);
        setNextCursor(null);
        setFailure('forbidden');
    }, []);

    // Asks chat for the copies of the messages that still have a report without one.
    const fetchMissing = useCallback(
        async (groups: ReportGroup[], mine: number) => {
            if (!serverId) return;
            const messageIds = groups
                .filter(g => g.targetType === 'message' && g.reports.some(r => !snapshotsRef.current.has(r.id)))
                .map(g => g.targetId);
            if (messageIds.length === 0) return;
            try {
                const found = await source.getReportSnapshots(serverId, messageIds);
                if (mine !== generation.current) return;
                setSnapshots(previous => {
                    const next = new Map(previous);
                    for (const s of found) next.set(s.reportId, s);
                    snapshotsRef.current = next;
                    return next;
                });
            } catch {
                // The cards say the content is not available yet; the retries ask again.
            }
        },
        [source, serverId],
    );

    const scheduleRetries = useCallback(
        (groups: ReportGroup[], mine: number) => {
            for (const delay of SNAPSHOT_RETRY_DELAYS_MS) {
                retries.current.push(
                    setTimeout(() => {
                        if (mine === generation.current) void fetchMissing(groups, mine);
                    }, delay),
                );
            }
        },
        [fetchMissing],
    );

    const load = useCallback(async () => {
        const mine = ++generation.current;
        clearRetries();
        setReviewFailure(null);
        if (!enabled || !serverId) {
            setRawGroups([]);
            setNextCursor(null);
            setFailure(null);
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const page = await source.listReportGroups(serverId);
            if (mine !== generation.current) return;
            setRawGroups(page.data);
            setNextCursor(page.meta.nextCursor);
            setFailure(null);
            setLoading(false);
            await fetchMissing(page.data, mine);
            scheduleRetries(page.data, mine);
        } catch (error) {
            if (mine !== generation.current) return;
            setLoading(false);
            const kind = classifyReportListError(error);
            if (kind === 'forbidden') forbid();
            else setFailure(kind);
        }
    }, [source, serverId, enabled, fetchMissing, scheduleRetries, forbid]);

    useEffect(() => {
        void load();
        return clearRetries;
    }, [load]);

    const reload = useCallback(() => {
        void load();
    }, [load]);

    const loadMore = useCallback(() => {
        if (!serverId || !nextCursor || loadingMore) return;
        const mine = generation.current;
        setLoadingMore(true);
        source.listReportGroups(serverId, nextCursor).then(
            page => {
                if (mine !== generation.current) return;
                const known = new Set(groupsRef.current.map(keyOf));
                const added = page.data.filter(g => !known.has(keyOf(g)));
                setRawGroups(previous => [...previous, ...added]);
                setNextCursor(page.meta.nextCursor);
                setLoadingMore(false);
                void fetchMissing(added, mine);
                scheduleRetries(added, mine);
            },
            error => {
                if (mine !== generation.current) return;
                setLoadingMore(false);
                const kind = classifyReportListError(error);
                if (kind === 'forbidden') forbid();
                else setFailure(kind);
            },
        );
    }, [source, serverId, nextCursor, loadingMore, fetchMissing, scheduleRetries, forbid]);

    const review = useCallback(
        async (group: ReportGroupView) => {
            if (!serverId) return;
            const targetId = group.type === 'message' ? group.messageId : group.userId;
            setReviewing(previous => new Set(previous).add(group.key));
            setReviewFailure(null);
            try {
                await source.reviewReportGroup(serverId, group.type, targetId, group.lastReportedAt);
                setRawGroups(previous => previous.filter(g => keyOf(g) !== group.key));
            } catch (error) {
                const kind = classifyReportListError(error);
                if (kind === 'forbidden') forbid();
                else setReviewFailure({ key: group.key, failure: kind });
            } finally {
                setReviewing(previous => {
                    const next = new Set(previous);
                    next.delete(group.key);
                    return next;
                });
            }
        },
        [source, serverId, forbid],
    );

    const groups = useMemo(
        () => toReportGroupViews({ data: rawGroups, meta: { nextCursor } }, [...snapshots.values()]),
        [rawGroups, nextCursor, snapshots],
    );

    return {
        groups,
        loading,
        failure,
        hasMore: nextCursor !== null,
        loadingMore,
        loadMore,
        reload,
        review,
        reviewing,
        reviewFailure,
    };
};
