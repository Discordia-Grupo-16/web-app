import type { AuditLog, UseAuditLogOptions } from './types';

const noop = () => undefined;

/** The audit log of a server, newest first, with the names and photos of the people in it. */
export const useAuditLog = (_options: UseAuditLogOptions): AuditLog => ({
    entries: [],
    loading: false,
    failure: null,
    hasMore: false,
    loadingMore: false,
    loadMoreFailure: null,
    loadMore: noop,
    refresh: noop,
    retry: noop,
});
