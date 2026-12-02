import type { ReportFlow, UseReportFlowOptions } from './types';

/** The report dialog, from the first check to the confirmation. */
export const useReportFlow = (_options: UseReportFlowOptions): ReportFlow => ({
    state: { step: 'checking' },
    reason: '',
    setReason: () => undefined,
    reasonLength: 0,
    canSubmit: false,
    submit: async () => undefined,
    retry: async () => undefined,
});
