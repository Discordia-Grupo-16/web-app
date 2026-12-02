import type { ReportGroups, UseReportListOptions } from './types';

/** The moderators' list of pending groups, joined with chat's snapshots. */
export const useReportGroups = (_options: UseReportListOptions): ReportGroups => ({
    groups: [],
    loading: false,
    failure: null,
    hasMore: false,
    loadingMore: false,
    loadMore: () => undefined,
    reload: () => undefined,
    review: async () => undefined,
    reviewing: new Set(),
    reviewFailure: null,
});
