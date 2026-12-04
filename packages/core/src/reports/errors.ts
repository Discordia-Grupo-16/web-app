import type { ReportFailure } from './types';

/**
 * What a failed report means. The gateway's errors bring no code of their own,
 * so it is decided by the status and by the type that was sent: a 404 on a
 * message is its channel being gone, and on a user, the user having left.
 */
export const classifyReportError = (
    error: unknown,
    targetType: 'message' | 'user',
): ReportFailure | 'already-reported' => {
    const axiosLike = error as { isAxiosError?: boolean; response?: { status?: number } } | null;
    if (!axiosLike?.isAxiosError) return 'service';
    const status = axiosLike.response?.status;
    // No response at all: the request never reached the gateway.
    if (status === undefined) return 'network';
    if (status === 409) return 'already-reported';
    if (status === 404) return targetType === 'message' ? 'channel-gone' : 'user-gone';
    if (status === 403) return 'no-access';
    if (status === 422) return 'invalid';
    return 'service';
};
