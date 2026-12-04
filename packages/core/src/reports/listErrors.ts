import type { ReportListFailure } from './types';

/** What a failed read or review of the moderators' list means. */
export const classifyReportListError = (error: unknown): ReportListFailure => {
    const axiosLike = error as { isAxiosError?: boolean; response?: { status?: number } } | null;
    if (!axiosLike?.isAxiosError) return 'service';
    const status = axiosLike.response?.status;
    if (status === undefined) return 'network';
    // A 404 is a server that no longer exists: for the list, the same as not being allowed.
    if (status === 403 || status === 404) return 'forbidden';
    return 'service';
};
