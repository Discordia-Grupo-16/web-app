import { describe, expect, it } from 'vitest';
import { classifyAuditLogError } from './errors';
import { AUDIT_LOG_TEXTS } from './texts';

const httpError = (status: number, detail?: string) => ({
    isAxiosError: true,
    response: { status, data: detail ? { detail } : {} },
});

describe('classifyAuditLogError', () => {
    it('403 is forbidden', () => {
        expect(classifyAuditLogError(httpError(403, AUDIT_LOG_TEXTS.forbidden))).toBe('forbidden');
    });

    it('403 suspended is suspended', () => {
        expect(classifyAuditLogError(httpError(403, AUDIT_LOG_TEXTS.suspended))).toBe('suspended');
    });

    it('404 is server-gone', () => {
        expect(classifyAuditLogError(httpError(404))).toBe('server-gone');
    });

    it('no response is network', () => {
        expect(classifyAuditLogError({ isAxiosError: true })).toBe('network');
    });

    it('anything else is service', () => {
        expect(classifyAuditLogError(httpError(500))).toBe('service');
        expect(classifyAuditLogError(httpError(422))).toBe('service');
        expect(classifyAuditLogError(new Error('boom'))).toBe('service');
    });
});
