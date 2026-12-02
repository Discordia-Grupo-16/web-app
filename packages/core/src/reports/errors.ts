import type { ReportFailure } from './types';

/** What a failed report means, by status and by the type that was sent. */
export const classifyReportError = (
    _error: unknown,
    _targetType: 'message' | 'user',
): ReportFailure | 'already-reported' => 'service';
