import type { ReportSummary, UseReportListOptions } from './types';

/** The moderators' counter of pending groups. */
export const useReportSummary = (_options: UseReportListOptions): ReportSummary => ({
    pendingGroups: null,
    reload: () => undefined,
});
